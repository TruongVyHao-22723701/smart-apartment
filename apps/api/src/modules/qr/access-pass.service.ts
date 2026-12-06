import { Inject, Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { type Actor, PolicyEnforcer, ResidencyReader } from '../../auth';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type DB,
  type TxContext,
} from '../../platform';
import { UnitAreaReader } from '../res';
import {
  type RequestInfo,
  addHours,
  featureOff,
  hashToken,
  invalid,
  lockUnitPasses,
  notFound,
  passToken,
  residentWindows,
  resolveResidency,
} from './qr.common';
import { QR_HASH_KEY } from './qr.module-tokens';
import {
  type AccessPassDto,
  type AccessPassListDto,
  type CreateAccessPassDto,
  type CreateAccessPassResultDto,
  DEFAULT_LIMIT,
  ID,
  type ListAccessPassesQuery,
  type PassStatus,
  type RevokeAccessPassDto,
} from './qr.dto';
import { idempotent } from './qr.idempotency';
import { QrSettings } from './qr.settings';

type PassRow = Selectable<DB['access_pass']>;

const OWNER = 'access_pass';
const iso = (d: Date | null) => (d === null ? null : d.toISOString());
const encodeCursor = (id: string) => Buffer.from(`p:${id}`).toString('base64url');
function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('p:') ? text.slice(2) : '';
  if (!ID.test(id)) {
    throw new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [
      { field: 'cursor', code: 'invalid' },
    ]);
  }
  return id;
}

/**
 * Status a reader sees now (AF-025): revoked wins, then no uses left, then past `valid_until`. The stored status
 * is only ever `active` or `revoked` in S14-1; the other two are derived from `Clock`, never from `now()` in SQL.
 */
export function effectiveStatus(
  p: Pick<PassRow, 'status' | 'remaining_uses' | 'valid_until'>,
  now: Date,
): PassStatus {
  if (p.status === 'revoked') return 'revoked';
  if (p.status === 'pending') return 'pending';
  if (p.remaining_uses <= 0) return 'exhausted';
  if (p.valid_until.getTime() <= now.getTime()) return 'expired';
  return 'active';
}

/**
 * QR / access passes (FR-QR-04, FR-QR-06, BR-741/744/745/748). One transaction per request, READ COMMITTED. The
 * per-unit limit is counted under a per-unit advisory lock, so two parallel creates cannot both see "one left"
 * (AF-025: pass counts while `valid_until > Clock.now() AND remaining_uses > 0 AND status = active`). The code is 128
 * bits (an HMAC, see `passToken`); only its SHA-256 is stored, and the Idempotency-Key table keeps the response without it: a replay of the
 * same key rebuilds the same code from the app hash key (`passToken`). No door or device is called (D-010).
 */
@Injectable()
export class AccessPassService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly residencies: ResidencyReader,
    private readonly units: UnitAreaReader,
    private readonly settings: QrSettings,
    private readonly clock: Clock,
    @Inject(QR_HASH_KEY) private readonly key: Buffer,
  ) {}

  // ---------------------------------------------------------------- create

  async create(
    actor: Actor,
    input: CreateAccessPassDto,
    req: RequestInfo,
  ): Promise<CreateAccessPassResultDto> {
    await this.enforcer.authorizeAction(actor, 'access_pass.create', req.requestId);
    const unit = await this.tx.run((tx) => this.units.get(tx, input.unit_id));
    if (!unit) throw notFound();
    await this.enforcer.authorize(
      actor,
      'access_pass.create',
      { type: 'apartment', id: unit.unitId, buildingId: unit.buildingId, unitId: unit.unitId },
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(
        this.idempotency,
        tx,
        actor,
        req,
        input,
        201,
        () => this.createIn(tx, actor, input, unit, req),
        true,
        {
          // The kept response has no code (a leaked table must not hold live codes); a replay rebuilds it.
          strip: (result) => {
            const kept: Partial<CreateAccessPassResultDto> = { ...result };
            delete kept.token;
            return kept;
          },
          restore: (stored) => {
            const pass = stored as Omit<CreateAccessPassResultDto, 'token'>;
            return {
              ...pass,
              token: passToken(this.key, actor.userId, req.idempotencyKey ?? '', pass.valid_from),
            };
          },
        },
      ),
    );
  }

  private async createIn(
    tx: TxContext,
    actor: Actor,
    input: CreateAccessPassDto,
    unit: { unitId: string; buildingId: string },
    req: RequestInfo,
  ): Promise<CreateAccessPassResultDto> {
    const today = this.clock.today();
    if (!(await this.settings.enabled(tx, today, unit.buildingId))) throw featureOff();
    const cfg = await this.settings.pass(tx, today, unit.buildingId);
    const hours = input.valid_hours ?? cfg.defaultValidHours;
    if (hours > cfg.maxValidHours) throw invalid('valid_hours', 'exceeds_max');
    // BR-744: a shipper pass is one use; a guest pass uses the configured default unless asked.
    const uses = input.kind === 'shipper' ? 1 : (input.uses ?? cfg.defaultUses);
    if (input.kind === 'shipper' && input.uses !== undefined && input.uses !== 1) {
      throw invalid('uses', 'shipper_single_use');
    }
    if (uses > cfg.maxUses) throw invalid('uses', 'exceeds_max');
    if (input.gate_id !== undefined) {
      const gate = await tx.db
        .selectFrom('gate')
        .select('id')
        .where('id', '=', input.gate_id)
        .where('building_id', '=', unit.buildingId)
        .where('active', '=', true)
        .executeTakeFirst();
      if (!gate) throw invalid('gate_id', 'unknown_gate');
    }

    // Per-unit lock: orders parallel creates of one unit (limit) and the `ResidencyEnded` sweep. After it the
    // relation is read again, so a relation that ended in the meantime is seen and no pass is left on it.
    await lockUnitPasses(tx, unit.unitId);
    const residencyId = await this.residencyOf(actor, unit.unitId, input.residency_id);
    const now = this.clock.now();
    const live = await tx.db
      .selectFrom('access_pass')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('unit_id', '=', unit.unitId)
      .where('kind', 'in', ['guest', 'shipper'])
      .where('status', '=', 'active')
      .where('valid_until', '>', now)
      .where('remaining_uses', '>', 0)
      .executeTakeFirstOrThrow();
    if (Number(live.n) >= cfg.maxActivePerUnit) {
      throw new AppError(
        422,
        'PASS_LIMIT_REACHED',
        'Căn đã đạt số QR còn hiệu lực tối đa',
        `Mỗi căn có tối đa ${cfg.maxActivePerUnit} QR còn hiệu lực; thu hồi hoặc chờ một QR hết hạn`,
      );
    }

    const token = passToken(this.key, actor.userId, req.idempotencyKey ?? '', now.toISOString());
    const row = await tx.db
      .insertInto('access_pass')
      .values({
        unit_id: unit.unitId,
        building_id: unit.buildingId,
        creator_residency_id: residencyId,
        created_at: now,
        kind: input.kind,
        token_hash: hashToken(token),
        guest_label:
          input.guest_label === undefined || input.guest_label === '' ? null : input.guest_label,
        guest_count: input.guest_count ?? null,
        guest_plate: input.guest_plate ? input.guest_plate.toUpperCase() : null,
        visit_purpose: input.visit_purpose ? input.visit_purpose : null,
        valid_from: now,
        valid_until: addHours(now, hours),
        max_uses: uses,
        remaining_uses: uses,
        gate_id: input.gate_id ?? null,
        status: 'active',
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    // Audit never carries the code or the guest name (PII).
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'access_pass.create',
      objectType: OWNER,
      objectId: row.id,
      buildingId: unit.buildingId,
      after: { unit_id: unit.unitId, kind: row.kind, max_uses: uses, gate_id: row.gate_id },
      correlationId: req.requestId,
    });
    return { ...this.dto(row, now), token };
  }

  private residencyOf(actor: Actor, unitId: string, wanted?: string): Promise<string> {
    return resolveResidency(this.residencies, this.clock.today(), actor, unitId, wanted);
  }

  // ---------------------------------------------------------------- revoke

  /**
   * FR-QR-06: the creator (any relation of the person that made it) or the building's BQL head revokes, effective
   * at once. A compare-and-set on the status; a second revoke changes nothing and is not audited twice. Revoking
   * somebody else's pass needs a reason (ui-flows §3 rule 3). Allowed even when the QR feature is off.
   */
  async revoke(
    actor: Actor,
    id: string,
    input: RevokeAccessPassDto,
    req: RequestInfo,
  ): Promise<AccessPassDto> {
    if (!ID.test(id)) throw notFound();
    const found = await this.tx.run((tx) => this.load(tx, id));
    const resource = {
      type: OWNER,
      id: found.id,
      buildingId: found.building_id,
      unitId: found.unit_id,
    };
    const own = await this.isCreator(actor, found.creator_residency_id);
    const action = own ? 'access_pass.revoke_own' : 'access_pass.revoke';
    // Someone who is neither the creator nor staff must not learn that the pass exists (FR-AUTH-03).
    if (!own && (await this.enforcer.scopeFor(actor, action)).kind === 'none') throw notFound();
    await this.enforcer.authorizeAction(actor, action, req.requestId);
    await this.enforcer.authorize(actor, action, resource, req.requestId);
    const reason = input.reason?.trim() ?? '';
    if (!own && reason === '') {
      throw new AppError(
        422,
        'REASON_REQUIRED',
        'Cần ghi lý do thu hồi QR của người khác',
        undefined,
        [{ field: 'reason', code: 'required' }],
      );
    }
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id, ...input }, 200, async () => {
        const now = this.clock.now();
        await lockUnitPasses(tx, found.unit_id);
        const done = await tx.db
          .updateTable('access_pass')
          .set({
            status: 'revoked',
            revoked_at: now,
            revoked_by: actor.userId,
            revoke_reason: reason === '' ? 'by_creator' : reason,
          })
          .where('id', '=', id)
          .where('status', 'in', ['pending', 'active'])
          .returning('id')
          .executeTakeFirst();
        if (done) {
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'access_pass.revoke',
            objectType: OWNER,
            objectId: id,
            buildingId: found.building_id,
            before: { status: found.status },
            after: { status: 'revoked' },
            reason: reason === '' ? undefined : reason,
            correlationId: req.requestId,
          });
        }
        return this.dto(await this.load(tx, id), now);
      }),
    );
  }

  private async isCreator(actor: Actor, creatorResidencyId: string): Promise<boolean> {
    if (actor.personId === undefined) return false;
    return (await this.residencies.forPerson(actor.personId)).some(
      (r) => r.id === creatorResidencyId,
    );
  }

  // ---------------------------------------------------------------- list

  async list(
    actor: Actor,
    query: ListAccessPassesQuery,
    requestId?: string,
  ): Promise<AccessPassListDto> {
    const [staff, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'access_pass.read'),
      this.enforcer.scopeFor(actor, 'access_pass.read_own'),
    ]);
    const staffAll = staff.kind === 'all';
    const staffIds = staff.kind === 'buildings' ? staff.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    const now = this.clock.now();
    const enabled = await this.tx.run((tx) => this.settings.enabled(tx, this.clock.today()));
    if (!staffAll && staffIds.length === 0 && unitIds.length === 0) {
      // Nothing in scope: a role without the action (the guard) is refused; a resident with no relation sees none.
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident ? 'access_pass.read_own' : 'access_pass.read',
        requestId,
      );
      return { enabled, items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const windows = await residentWindows(this.residencies, actor, unitIds);
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('access_pass as p')
        .selectAll('p')
        .orderBy('p.id', 'desc')
        .limit(limit + 1);
      q = q.where((eb) =>
        eb.or([
          ...(staffAll ? [eb.val(true)] : []),
          ...(staffIds.length > 0 ? [eb('p.building_id', 'in', staffIds)] : []),
          ...windows.map((w) =>
            eb.and([
              eb('p.unit_id', '=', w.unitId),
              eb('p.created_at', '>=', w.from),
              ...(w.before === null ? [] : [eb('p.created_at', '<', w.before)]),
            ]),
          ),
        ]),
      );
      if (query.unit_id !== undefined) q = q.where('p.unit_id', '=', query.unit_id);
      if (query.building_id !== undefined) q = q.where('p.building_id', '=', query.building_id);
      if (query.status !== undefined) {
        // Same rule as `effectiveStatus`, written as SQL over the instant taken from Clock.
        const s = query.status;
        q = q.where(
          s === 'revoked'
            ? sql<boolean>`p.status = 'revoked'`
            : s === 'exhausted'
              ? sql<boolean>`p.status NOT IN ('revoked', 'pending') AND p.remaining_uses <= 0`
              : s === 'expired'
                ? sql<boolean>`p.status NOT IN ('revoked', 'pending') AND p.remaining_uses > 0 AND p.valid_until <= ${now}`
                : s === 'active'
                  ? sql<boolean>`p.status = 'active' AND p.remaining_uses > 0 AND p.valid_until > ${now}`
                  : sql<boolean>`p.status = 'pending'`,
        );
      }
      if (after !== undefined) q = q.where('p.id', '<', after);
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      return {
        enabled,
        items: page.map((r) => this.dto(r, now)),
        next_cursor:
          rows.length > limit ? encodeCursor((page[page.length - 1] as PassRow).id) : null,
      };
    });
  }

  // ---------------------------------------------------------------- helpers

  private async load(tx: TxContext, id: string): Promise<PassRow> {
    const row = await tx.db
      .selectFrom('access_pass')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private dto(p: PassRow, now: Date): AccessPassDto {
    return {
      id: p.id,
      unit_id: p.unit_id,
      building_id: p.building_id,
      kind: p.kind,
      guest_label: p.guest_label,
      guest_count: p.guest_count,
      guest_plate: p.guest_plate,
      visit_purpose: p.visit_purpose,
      valid_from: p.valid_from.toISOString(),
      valid_until: p.valid_until.toISOString(),
      max_uses: p.max_uses,
      remaining_uses: p.remaining_uses,
      gate_id: p.gate_id,
      status: effectiveStatus(p, now),
      revoked_at: iso(p.revoked_at),
      revoke_reason: p.revoke_reason,
    };
  }
}
