import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import {
  ApprovalPort,
  AppError,
  AuditService,
  Clock,
  TxRunner,
  type TxContext,
} from '../../platform';
import {
  type ChangeRequestDto,
  type ChangeRequestListDto,
  type ConfigValueItemDto,
  type ConfigValueListDto,
  DEFAULT_LIMIT,
  DATE,
  type FeeTypeDto,
  ID,
  type ListChangeRequestsQuery,
  type ListConfigValuesQuery,
  MAX_HISTORY,
  type WaterTierSetDto,
  type WaterTiersDto,
} from './config.dto';
import { ConfigReader } from './config.reader';
import { dateText } from './pg-config.reader';

/** What the controller passes on from the request (idempotency binding, correlation id). */
export interface RequestInfo {
  method: string;
  url: string;
  requestId?: string;
  idempotencyKey?: string;
}

/** The change request is the subject of its approval chain (`approval_request.subject_type`). */
export const SUBJECT = 'config_change_request';
/** The actions that read configuration (api-contract §8.3). Any one of them is enough. */
const READ_ACTIONS = ['config.fee.write', 'config.fee.read', 'config.system'] as const;

export const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');
export const badField = (field: string, code: string) =>
  new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [{ field, code }]);

/** `YYYY-MM-DD` that is a real calendar day (2026-02-30 is not). */
export function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Opaque to the client (api-contract §4); inside it is the last id of the page. */
const encodeCursor = (id: string) => Buffer.from(`u:${id}`).toString('base64url');
function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('u:') ? text.slice(2) : '';
  if (!ID.test(id)) throw badField('cursor', 'invalid');
  return id;
}

/** Which buildings a caller may read: everything, or these buildings plus project-wide rows. */
interface ReadScope {
  all: boolean;
  ids: string[];
}

/**
 * CFG read side (FR-CFG-01/02, T08-S02-1): effective values with history, water tiers, change
 * requests with their drafts and approval steps, and the fee-type catalogue. The write side
 * (proposal, approval) is in `ChangeRequestService`.
 */
@Injectable()
export class ConfigService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly reader: ConfigReader,
    private readonly clock: Clock,
  ) {}

  /** Union of the scopes of the three read actions; 403 (and authz.denied) when the caller has none. */
  async readScope(actor: Actor, requestId?: string): Promise<ReadScope> {
    const scopes = await Promise.all(READ_ACTIONS.map((a) => this.enforcer.scopeFor(actor, a)));
    const ids = new Set<string>();
    for (const s of scopes) {
      if (s.kind === 'all') return { all: true, ids: [] };
      if (s.kind === 'buildings') for (const id of s.ids) ids.add(id);
    }
    if (ids.size === 0) {
      await this.enforcer.authorizeAction(actor, 'config.fee.read', requestId);
    }
    return { all: false, ids: [...ids] };
  }

  async listValues(
    actor: Actor,
    query: ListConfigValuesQuery,
    requestId?: string,
  ): Promise<ConfigValueListDto> {
    const scope = await this.readScope(actor, requestId);
    const at = query.at ?? this.clock.today();
    if (!isRealDate(at)) throw badField('at', 'invalid');
    const history = query.history === 'true';
    const rows = await this.tx.run(({ db }) => {
      let q = db
        .selectFrom('config_value as v')
        .leftJoin('config_key as k', 'k.param_key', 'v.param_key')
        .select([
          'v.param_key',
          'k.category',
          'v.building_id',
          'v.value_text',
          'v.value_type',
          dateText('v.effective_from').as('effective_from'),
          'v.change_request_id',
        ]);
      if (query.key !== undefined) q = q.where('v.param_key', '=', query.key);
      // Narrow, never widen: a building outside the scope simply returns the project-wide rows.
      const wanted = query.building_id;
      q = q.where((eb) =>
        wanted === undefined
          ? eb('v.building_id', 'is', null)
          : eb.or([eb('v.building_id', 'is', null), eb('v.building_id', '=', wanted)]),
      );
      if (!scope.all) {
        q = q.where((eb) =>
          eb.or([
            eb('v.building_id', 'is', null),
            ...(scope.ids.length > 0 ? [eb('v.building_id', 'in', scope.ids)] : []),
          ]),
        );
      }
      if (history) {
        return q
          .orderBy('v.param_key')
          .orderBy('v.effective_from', 'desc')
          .orderBy('v.id', 'desc')
          .limit(MAX_HISTORY)
          .execute();
      }
      // The version in force at `at` per key: a building-level row first, else project-wide (§3).
      return q
        .where(sql<boolean>`v.effective_from <= ${at}::date`)
        .distinctOn('v.param_key')
        .orderBy('v.param_key')
        .orderBy(sql`(v.building_id is not null)`, 'desc')
        .orderBy('v.effective_from', 'desc')
        .execute();
    });
    return {
      items: rows.map((r): ConfigValueItemDto => ({
        param_key: r.param_key,
        category: r.category ?? 'unclassified',
        building_id: r.building_id,
        value_text: r.value_text,
        value_type: r.value_type,
        effective_from: r.effective_from,
        change_request_id: r.change_request_id,
      })),
    };
  }

  async waterTiers(at: string | undefined): Promise<WaterTiersDto> {
    const date = at ?? this.clock.today();
    if (!isRealDate(date)) throw badField('at', 'invalid');
    return this.tx.run(async (tx) => {
      const rows = await tx.db
        .selectFrom('water_tier')
        .select([
          dateText('effective_from').as('effective_from'),
          'tier_no',
          'from_m3',
          'to_m3',
          'price_vnd_per_m3',
          'norm_basis',
          'change_request_id',
        ])
        .orderBy('effective_from', 'desc')
        .orderBy('tier_no')
        .execute();
      const sets = new Map<string, WaterTierSetDto>();
      for (const r of rows) {
        let set = sets.get(r.effective_from);
        if (!set) {
          set = {
            effective_from: r.effective_from,
            norm_basis: r.norm_basis,
            change_request_id: r.change_request_id,
            tiers: [],
          };
          sets.set(r.effective_from, set);
        }
        set.tiers.push({
          tier_no: r.tier_no,
          from_m3: r.from_m3,
          to_m3: r.to_m3,
          price_vnd_per_m3: Number(r.price_vnd_per_m3),
        });
      }
      const current = await this.reader.waterTiers(tx, date);
      return {
        current: current ? (sets.get(current.effectiveFrom) ?? null) : null,
        items: [...sets.values()],
      };
    });
  }

  async listChangeRequests(
    actor: Actor,
    query: ListChangeRequestsQuery,
    requestId?: string,
  ): Promise<ChangeRequestListDto> {
    const scope = await this.readScope(actor, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = changeRequestQuery(tx)
        .orderBy('r.id', 'desc')
        .limit(limit + 1);
      if (query.status !== undefined) q = q.where('r.status', '=', query.status as 'pending');
      if (query.param_key !== undefined) q = q.where('r.param_key', '=', query.param_key);
      if (after !== undefined) q = q.where('r.id', '<', after);
      if (!scope.all) {
        q = q.where((eb) =>
          eb.or([
            eb('r.building_id', 'is', null),
            ...(scope.ids.length > 0 ? [eb('r.building_id', 'in', scope.ids)] : []),
          ]),
        );
      }
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      const items = await this.viewMany(tx, page);
      const last = page.at(-1);
      return {
        items,
        next_cursor: rows.length > limit && last ? encodeCursor(last.id) : null,
      };
    });
  }

  /** Request rows to DTOs, with the draft tiers and approval steps (one query each per page). */
  async viewMany(tx: TxContext, rows: RequestRow[]): Promise<ChangeRequestDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const tiers = await tx.db
      .selectFrom('water_tier_draft')
      .select(['change_request_id', 'tier_no', 'from_m3', 'to_m3', 'price_vnd_per_m3'])
      .where('change_request_id', 'in', ids)
      .orderBy('tier_no')
      .execute();
    const out: ChangeRequestDto[] = [];
    for (const r of rows) {
      const steps = (
        await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: r.id })
      ).sort((a, b) => a.round - b.round || a.step - b.step);
      out.push({
        id: r.id,
        param_key: r.param_key,
        category: r.category ?? 'unclassified',
        building_id: r.building_id,
        value_text: r.value_text,
        value_type: r.value_type,
        effective_from: r.effective_from,
        basis_type: r.basis_type,
        basis_file_id: r.basis_file_id,
        status: r.status,
        requested_by: r.requested_by,
        created_at: r.created_at.toISOString(),
        tiers: tiers
          .filter((t) => t.change_request_id === r.id)
          .map((t) => ({
            tier_no: t.tier_no,
            from_m3: t.from_m3,
            to_m3: t.to_m3,
            price_vnd_per_m3: Number(t.price_vnd_per_m3),
          })),
        approvals: steps.map((s) => ({
          step: s.step,
          step_role: s.stepRole,
          status: s.status,
          decided_by: s.decidedBy,
          decided_at: s.decidedAt === null ? null : s.decidedAt.toISOString(),
          reason: s.reason,
        })),
      });
    }
    return out;
  }

  async listFeeTypes(): Promise<{ items: FeeTypeDto[] }> {
    const rows = await this.tx.run((tx) => this.reader.feeTypes(tx));
    return {
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        enabled: r.enabled,
        alloc_priority: r.allocPriority,
      })),
    };
  }

  /** QT-04: enable or disable a fee type (FR-FEE-01). Project-level, system admin only. */
  async setFeeTypeEnabled(
    actor: Actor,
    id: string,
    enabled: boolean,
    req: RequestInfo,
  ): Promise<FeeTypeDto> {
    await this.enforcer.authorizeAction(actor, 'config.system', req.requestId);
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async ({ db }) => {
      const before = await db
        .selectFrom('fee_type')
        .select(['id', 'code', 'name', 'enabled', 'alloc_priority'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!before) throw notFound();
      if (before.enabled !== enabled) {
        await db.updateTable('fee_type').set({ enabled }).where('id', '=', id).execute();
        await this.audit.record(
          { db },
          {
            actorUserId: actor.userId,
            action: 'fee_type.update',
            objectType: 'fee_type',
            objectId: id,
            before: { code: before.code, enabled: before.enabled },
            after: { code: before.code, enabled },
            correlationId: req.requestId,
          },
        );
      }
      return {
        id: before.id,
        code: before.code,
        name: before.name,
        enabled,
        alloc_priority: before.alloc_priority,
      };
    });
  }
}

export interface RequestRow {
  id: string;
  param_key: string;
  category: string | null;
  building_id: string | null;
  value_text: string | null;
  value_type: string;
  effective_from: string;
  basis_type: string | null;
  basis_file_id: string | null;
  status: string;
  requested_by: string;
  created_at: Date;
}

/** `config_change_request` joined with its catalogue entry; the shared SELECT of reads and writes. */
export function changeRequestQuery(tx: TxContext) {
  return tx.db
    .selectFrom('config_change_request as r')
    .leftJoin('config_key as k', 'k.param_key', 'r.param_key')
    .select([
      'r.id',
      'r.param_key',
      'k.category',
      'r.building_id',
      'r.value_text',
      'r.value_type',
      dateText('r.effective_from').as('effective_from'),
      'r.basis_type',
      'r.basis_file_id',
      'r.status',
      'r.requested_by',
      'r.created_at',
    ]);
}
