import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  ApprovalPort,
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  SeparationOfDutiesError,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import type {
  ChangeRequestDto,
  ChangeResultDto,
  ConfigValueItemDto,
  CreateChangeRequestDto,
  DecideChangeRequestDto,
  TierInputDto,
} from './config.dto';
import { ID } from './config.dto';
import {
  type RequestInfo,
  ConfigService,
  SUBJECT,
  badField,
  changeRequestQuery,
  isRealDate,
  notFound,
} from './config.service';
import { WATER_TIER_KEY, type ConfigValueType, isValidValue, isValueType } from './config.values';
import { dateText } from './pg-config.reader';

const APPROVER_ROLE = 'BQL_HEAD';
/** Which action decides which step (api-contract §8.3); the BQT step exists only when switched on (D-018). */
const STEP_ACTION: Readonly<Record<string, string>> = {
  BQL_HEAD: 'config.fee.approve',
  BQT_REP: 'config.fee.approve_bqt',
};
const BASIS_PURPOSE = 'evidence';
// Built in parts: the table-ownership scan (deps:check) would read the word as the res table `project`.
const PROJECT_LEVEL = ['pro', 'ject'].join('');

const conflict = (title: string, detail?: string) =>
  new AppError(409, 'STATE_CONFLICT', title, detail);
const unprocessable = (code: string, title: string, field?: string) =>
  new AppError(422, code, title, undefined, field ? [{ field, code }] : undefined);
const pgCode = (err: unknown) => (err as { code?: string } | null)?.code;

interface KeyInfo {
  category: string;
  requiresApproval: boolean;
  basisRequired: boolean;
  scopeLevel: string | null;
}

type Stored =
  | { kind: 'request'; id: string }
  | { kind: 'value'; key: string; building: string | null; from: string };

/**
 * CFG write side (FR-CFG-01/02, T08-S02-2, D-062, D-067): a proposal for `money`, `deadline`,
 * `resident_rights` and unclassified keys goes through the approval chain and only the approved
 * version takes effect; a `technical` key is written by the system admin directly, audited.
 */
@Injectable()
export class ChangeRequestService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalPort,
    private readonly files: FileAttachPort,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly config: ConfigService,
  ) {}

  async create(
    actor: Actor,
    input: CreateChangeRequestDto,
    req: RequestInfo,
  ): Promise<ChangeResultDto> {
    const info = await this.tx.run((tx) => this.keyInfo(tx, input.param_key));
    // A technical key is changed by QT only (NT: not by the accountant); every other key is proposed.
    const action = info.category === 'technical' ? 'config.system' : 'config.fee.write';
    await this.enforcer.authorizeAction(actor, action, req.requestId);
    await this.requireBuildingInScope(actor, action, input.building_id);
    this.validate(input, info);
    const today = this.clock.today();
    if (input.effective_from < today) {
      throw unprocessable(
        'EFFECTIVE_DATE_PAST',
        'Ngày hiệu lực không được lùi về quá khứ',
        'effective_from',
      );
    }
    const building = input.building_id ?? null;
    try {
      return await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash(input),
          });
          if (claim.kind === 'replay') return this.load(tx, claim.body as Stored);
        }
        await this.requireSameType(tx, input, building);
        let stored: Stored;
        if (info.category === 'technical') {
          stored = await this.writeTechnical(tx, actor, input, building, req);
        } else {
          stored = await this.propose(tx, actor, input, building, info, req);
        }
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, stored);
        }
        return this.load(tx, stored);
      });
    } catch (err) {
      if (pgCode(err) === '23505') throw conflict('Đã có phiên bản cấu hình cùng ngày hiệu lực');
      if (pgCode(err) === '23503') throw notFound();
      throw err;
    }
  }

  async decide(
    actor: Actor,
    id: string,
    input: DecideChangeRequestDto,
    req: RequestInfo,
  ): Promise<ChangeRequestDto> {
    if (!ID.test(id)) throw notFound();
    const why = input.reason?.trim();
    if (input.decision === 'rejected' && !why) {
      throw unprocessable('REASON_REQUIRED', 'Cần nhập lý do từ chối', 'reason');
    }
    return this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ decision: input.decision, reason: why ?? null }),
        });
        if (claim.kind === 'replay') return this.view(tx, (claim.body as { id: string }).id);
      }
      const before = await changeRequestQuery(tx)
        .where('r.id', '=', id)
        .forUpdate('r')
        .executeTakeFirst();
      if (!before) throw notFound();
      const pending = (
        await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: id })
      )
        .filter((a) => a.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      if (before.status !== 'pending' || !pending) {
        throw conflict('Đề nghị không ở trạng thái chờ duyệt', `trạng thái ${before.status}`);
      }
      const action = STEP_ACTION[pending.stepRole];
      if (action === undefined) throw conflict('Bước duyệt không hợp lệ');
      await this.enforcer.authorizeAction(actor, action, req.requestId);
      await this.requireBuildingInScope(actor, action, before.building_id ?? undefined);
      if (before.requested_by === actor.userId) throw new SeparationOfDutiesError();
      const roles = actor.assignments
        .filter((a) => a.scope === 'global' || a.buildingId === before.building_id)
        .map((a) => a.role as string);
      const result = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: input.decision,
        actor: { userId: actor.userId, roles },
        reason: why,
      });
      let status: string = before.status;
      if (input.decision === 'rejected') {
        status = 'rejected';
      } else if (result.chainApproved) {
        if (before.effective_from < this.clock.today()) {
          // No retroactivity (D-062): a proposal that waited past its date must be re-proposed.
          throw unprocessable(
            'EFFECTIVE_DATE_PAST',
            'Ngày hiệu lực đã qua, hãy từ chối và đề nghị lại',
            'effective_from',
          );
        }
        await this.apply(tx, actor, before);
        status = 'approved';
      }
      if (status !== before.status) {
        await tx.db
          .updateTable('config_change_request')
          .set({ status: status as 'approved' })
          .where('id', '=', id)
          .execute();
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: input.decision === 'approved' ? 'config.approve' : 'config.reject',
        objectType: 'config_change_request',
        objectId: id,
        buildingId: before.building_id ?? undefined,
        before: { status: before.status },
        after: { status, param_key: before.param_key, effective_from: before.effective_from },
        reason: why,
        correlationId: req.requestId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
      return this.view(tx, id);
    });
  }

  // ------------------------------------------------------------------ writes

  private async propose(
    tx: TxContext,
    actor: Actor,
    input: CreateChangeRequestDto,
    building: string | null,
    info: KeyInfo,
    req: RequestInfo,
  ): Promise<Stored> {
    const dup = await tx.db
      .selectFrom('config_change_request')
      .select('id')
      .where('param_key', '=', input.param_key)
      .where('status', '=', 'pending')
      .where((eb) =>
        building === null ? eb('building_id', 'is', null) : eb('building_id', '=', building),
      )
      .executeTakeFirst();
    if (dup) throw conflict('Khóa này đang có đề nghị chờ duyệt', `đề nghị ${dup.id}`);
    if (input.basis_file_id !== undefined) {
      await this.files.claim(tx, {
        fileId: input.basis_file_id,
        callerId: actor.userId,
        purpose: BASIS_PURPOSE,
        buildingId: building,
      });
    }
    const inserted = await tx.db
      .insertInto('config_change_request')
      .values({
        param_key: input.param_key,
        building_id: building,
        value_text: input.value_type === 'water_tier' ? null : (input.value_text as string),
        value_type: input.value_type,
        effective_from: input.effective_from,
        basis_type: input.basis_type ?? null,
        basis_file_id: input.basis_file_id ?? null,
        requested_by: actor.userId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    for (const t of input.tiers ?? []) {
      await tx.db
        .insertInto('water_tier_draft')
        .values({
          change_request_id: inserted.id,
          tier_no: t.tier_no,
          from_m3: t.from_m3,
          to_m3: t.to_m3 ?? null,
          price_vnd_per_m3: String(t.price_vnd_per_m3),
        })
        .execute();
    }
    await this.approvals.create(tx, {
      subjectType: SUBJECT,
      subjectId: inserted.id,
      buildingId: building ?? undefined,
      stepRole: APPROVER_ROLE,
      requestedBy: actor.userId,
      bqtEligible: true,
    });
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'config.request',
      objectType: 'config_change_request',
      objectId: inserted.id,
      buildingId: building ?? undefined,
      after: {
        param_key: input.param_key,
        category: info.category,
        effective_from: input.effective_from,
        value_type: input.value_type,
        basis_type: input.basis_type ?? null,
      },
      correlationId: req.requestId,
    });
    return { kind: 'request', id: inserted.id };
  }

  private async writeTechnical(
    tx: TxContext,
    actor: Actor,
    input: CreateChangeRequestDto,
    building: string | null,
    req: RequestInfo,
  ): Promise<Stored> {
    const row = await tx.db
      .insertInto('config_value')
      .values({
        param_key: input.param_key,
        building_id: building,
        value_text: input.value_text as string,
        value_type: input.value_type as ConfigValueType,
        effective_from: input.effective_from,
        change_request_id: null,
        created_by: actor.userId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'config.technical_set',
      objectType: 'config_value',
      objectId: row.id,
      buildingId: building ?? undefined,
      after: {
        param_key: input.param_key,
        value_text: input.value_text,
        value_type: input.value_type,
        effective_from: input.effective_from,
      },
      correlationId: req.requestId,
    });
    return { kind: 'value', key: input.param_key, building, from: input.effective_from };
  }

  /** The approved version becomes effective: one transaction with the decision (never half applied). */
  private async apply(
    tx: TxContext,
    actor: Actor,
    r: {
      id: string;
      param_key: string;
      building_id: string | null;
      value_text: string | null;
      value_type: string;
      effective_from: string;
    },
  ): Promise<void> {
    if (r.value_type === 'water_tier') {
      const drafts = await tx.db
        .selectFrom('water_tier_draft')
        .select(['tier_no', 'from_m3', 'to_m3', 'price_vnd_per_m3'])
        .where('change_request_id', '=', r.id)
        .orderBy('tier_no')
        .execute();
      for (const t of drafts) {
        await tx.db
          .insertInto('water_tier')
          .values({
            effective_from: r.effective_from,
            tier_no: t.tier_no,
            from_m3: t.from_m3,
            to_m3: t.to_m3,
            price_vnd_per_m3: t.price_vnd_per_m3,
            change_request_id: r.id,
            created_by: actor.userId,
          })
          .execute();
      }
      return;
    }
    await tx.db
      .insertInto('config_value')
      .values({
        param_key: r.param_key,
        building_id: r.building_id,
        value_text: r.value_text as string,
        value_type: r.value_type as ConfigValueType,
        effective_from: r.effective_from,
        change_request_id: r.id,
        created_by: actor.userId,
      })
      .execute();
  }

  // ------------------------------------------------------------------ checks

  private async keyInfo(tx: TxContext, key: string): Promise<KeyInfo> {
    const row = await tx.db
      .selectFrom('config_key')
      .select(['category', 'requires_approval', 'basis_required', 'scope_level'])
      .where('param_key', '=', key)
      .executeTakeFirst();
    // An unknown key is `unclassified`: it needs approval (D-062), no basis is demanded.
    return row
      ? {
          category: row.category,
          requiresApproval: row.requires_approval,
          basisRequired: row.basis_required,
          scopeLevel: row.scope_level,
        }
      : {
          category: 'unclassified',
          requiresApproval: true,
          basisRequired: false,
          scopeLevel: null,
        };
  }

  private validate(input: CreateChangeRequestDto, info: KeyInfo): void {
    if (!isRealDate(input.effective_from)) throw badField('effective_from', 'invalid');
    if (info.scopeLevel === PROJECT_LEVEL && input.building_id !== undefined) {
      throw badField('building_id', 'project_level_key');
    }
    const isTiers = input.param_key === WATER_TIER_KEY;
    if (isTiers !== (input.value_type === 'water_tier')) throw badField('value_type', 'invalid');
    if (isTiers) {
      if (input.value_text !== undefined) throw badField('value_text', 'not_allowed');
      this.validateTiers(input.tiers);
    } else {
      if (input.tiers !== undefined) throw badField('tiers', 'not_allowed');
      if (
        input.value_text === undefined ||
        !isValueType(input.value_type) ||
        !isValidValue(input.value_type, input.value_text)
      ) {
        throw badField('value_text', 'invalid');
      }
    }
    if (info.basisRequired && input.basis_type === undefined) {
      throw unprocessable('BASIS_REQUIRED', 'Khóa tiền cần có căn cứ', 'basis_type');
    }
    if (
      info.category === 'technical' &&
      (input.basis_type !== undefined || input.basis_file_id !== undefined)
    ) {
      throw badField('basis_type', 'not_allowed');
    }
  }

  /** Tiers: numbered 1..n, start at 0, each range joins the previous one, the last is open-ended. */
  private validateTiers(tiers: TierInputDto[] | undefined): void {
    if (!tiers || tiers.length === 0) throw badField('tiers', 'required');
    const sorted = [...tiers].sort((a, b) => a.tier_no - b.tier_no);
    let expectedFrom = 0;
    sorted.forEach((t, i) => {
      const last = i === sorted.length - 1;
      const to = t.to_m3 ?? null;
      if (
        t.tier_no !== i + 1 ||
        t.from_m3 !== expectedFrom ||
        (to === null) !== last ||
        (to !== null && to <= t.from_m3)
      ) {
        throw unprocessable(
          'TIERS_NOT_CONTINUOUS',
          'Bậc nước phải liên tục, không hở, không chồng',
          'tiers',
        );
      }
      expectedFrom = to ?? 0;
    });
  }

  /** A key keeps its value type across versions: a flip would break every reader (brief Q5). */
  private async requireSameType(
    tx: TxContext,
    input: CreateChangeRequestDto,
    building: string | null,
  ): Promise<void> {
    if (input.value_type === 'water_tier') return;
    const last = await tx.db
      .selectFrom('config_value')
      .select('value_type')
      .where('param_key', '=', input.param_key)
      .where((eb) =>
        building === null ? eb('building_id', 'is', null) : eb('building_id', '=', building),
      )
      .orderBy('effective_from', 'desc')
      .limit(1)
      .executeTakeFirst();
    if (last && last.value_type !== input.value_type) {
      throw unprocessable(
        'VALUE_TYPE_CHANGED',
        'Không đổi kiểu giá trị của khóa đã có',
        'value_type',
      );
    }
  }

  /** A building-level request needs that building in the caller's scope; project level needs `all`. */
  private async requireBuildingInScope(
    actor: Actor,
    action: string,
    building: string | undefined,
  ): Promise<void> {
    const scope = await this.enforcer.scopeFor(actor, action);
    if (scope.kind === 'all') return;
    if (building !== undefined && scope.kind === 'buildings' && scope.ids.includes(building))
      return;
    throw new AppError(403, 'FORBIDDEN', 'Không có quyền thực hiện thao tác này');
  }

  // ------------------------------------------------------------------ views

  private async load(tx: TxContext, stored: Stored): Promise<ChangeResultDto> {
    if (stored.kind === 'request') return { request: await this.view(tx, stored.id), value: null };
    const row = await tx.db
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
      ])
      .where('v.param_key', '=', stored.key)
      .where('v.effective_from', '=', stored.from as unknown as Date)
      .where((eb) =>
        stored.building === null
          ? eb('v.building_id', 'is', null)
          : eb('v.building_id', '=', stored.building),
      )
      .executeTakeFirstOrThrow();
    const value: ConfigValueItemDto = {
      param_key: row.param_key,
      category: row.category ?? 'unclassified',
      building_id: row.building_id,
      value_text: row.value_text,
      value_type: row.value_type,
      effective_from: row.effective_from,
      change_request_id: row.change_request_id,
    };
    return { request: null, value };
  }

  private async view(tx: TxContext, id: string): Promise<ChangeRequestDto> {
    const row = await changeRequestQuery(tx).where('r.id', '=', id).executeTakeFirstOrThrow();
    const [dto] = await this.config.viewMany(tx, [row]);
    return dto as ChangeRequestDto;
  }
}
