import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, PolicyPort, ResidencyReader } from '../../auth';
import { AuditService, Clock, IdempotencyService, TxRunner, type TxContext } from '../../platform';
import { KIND_GENERAL, NotificationPort, noticeScope } from '../ntf';
import { ProjectReader } from '../res';
import {
  type RequestInfo,
  addDays,
  conflict,
  invalid,
  isEffectiveResidency,
  notFound,
  pgCode,
  releaseSeats,
  startOfDay,
  timeMinutes,
} from './amn.common';
import {
  type AmenityDto,
  type AmenityListDto,
  type AvailabilityDto,
  type AvailabilitySlotDto,
  type CreateAmenityDto,
  type CreateAmenityRuleDto,
  ID,
  type MaintenanceCloseDto,
  type MaintenanceCloseResultDto,
  type OpenState,
} from './amn.dto';
import { idempotent } from './amn.idempotency';
import { type RuleRow, ruleDto, ruleOn, rulesAfter, rulesOn } from './amn.rules';

const OWNER = 'amenity';

interface AmenityRow {
  id: string;
  project_id: string;
  building_id: string | null;
  name: string;
  open_state: string;
}

/**
 * AMN / amenity catalogue and rule versions (FR-AMN-01), maintenance closing (FR-AMN-08) and the
 * availability view (FR-AMN-02). The catalogue starts empty (SR-08). A rule version is append-only
 * and starts today or later, so an old booking keeps the rule it was made under (`rule_id`).
 */
@Injectable()
export class AmenityService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly residencies: ResidencyReader,
    private readonly projects: ProjectReader,
    private readonly notify: NotificationPort,
    private readonly clock: Clock,
  ) {}

  // ---------------------------------------------------------------- catalogue

  async list(actor: Actor, requestId?: string): Promise<AmenityListDto> {
    const visible = await this.listedBuildings(actor);
    if (visible === undefined) {
      await this.enforcer.authorizeAction(actor, 'amenity_booking.read_own', requestId);
      return { items: [] };
    }
    const today = this.clock.today();
    return this.tx.run(async (tx) => {
      let q = tx.db.selectFrom('amenity').selectAll().orderBy('name').orderBy('id');
      if (visible !== 'all') {
        q = q.where((eb) =>
          eb.or([
            eb('building_id', 'is', null),
            eb('building_id', 'in', visible.length ? visible : ['0']),
          ]),
        );
      }
      const rows = await q.execute();
      const ids = rows.map((r) => r.id);
      const [current, upcoming] = await Promise.all([
        rulesOn(tx, ids, today),
        rulesAfter(tx, ids, today),
      ]);
      const next = new Map<string, RuleRow>();
      for (const r of upcoming) if (!next.has(r.amenity_id)) next.set(r.amenity_id, r);
      return { items: rows.map((r) => this.dto(r, current.get(r.id), next.get(r.id))) };
    });
  }

  async create(actor: Actor, input: CreateAmenityDto, req: RequestInfo): Promise<AmenityDto> {
    await this.enforcer.authorizeAction(actor, 'amenity.configure', req.requestId);
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, input, 201, async () => {
        let projectId: string | undefined;
        if (input.building_id !== undefined) {
          projectId = await this.projects.projectOfBuilding(tx, input.building_id);
          if (!projectId) throw notFound();
        } else {
          projectId = await this.projects.onlyProject(tx);
          if (!projectId) throw conflict('Chưa có dự án');
        }
        let row: AmenityRow;
        try {
          row = await tx.db
            .insertInto('amenity')
            .values({
              project_id: projectId,
              building_id: input.building_id ?? null,
              name: input.name,
            })
            .returning(['id', 'project_id', 'building_id', 'name', 'open_state'])
            .executeTakeFirstOrThrow();
        } catch (err) {
          if (pgCode(err) === '23505') throw conflict('Đã có tiện ích cùng tên');
          throw err;
        }
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'amenity.create',
          objectType: OWNER,
          objectId: row.id,
          buildingId: row.building_id ?? undefined,
          after: { name: row.name, building_id: row.building_id },
          correlationId: req.requestId,
        });
        return this.dto(row, undefined, undefined);
      }),
    );
  }

  async addRule(
    actor: Actor,
    id: string,
    input: CreateAmenityRuleDto,
    req: RequestInfo,
  ): Promise<AmenityDto> {
    await this.enforcer.authorizeAction(actor, 'amenity.configure', req.requestId);
    if (!ID.test(id)) throw notFound();
    this.validateRule(input);
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id, ...input }, 201, async () => {
        const amenity = await this.load(tx, id, 'share');
        try {
          const created = await tx.db
            .insertInto('amenity_rule')
            .values({
              amenity_id: id,
              effective_from: input.effective_from,
              mode: input.mode,
              open_time: input.open_time ?? null,
              close_time: input.close_time ?? null,
              slot_minutes: input.slot_minutes ?? null,
              capacity: input.capacity ?? null,
              quota_count: input.quota_count ?? null,
              quota_period: input.quota_period ?? null,
              buffer_minutes: input.buffer_minutes ?? 0,
              requires_approval: input.requires_approval ?? false,
              cancel_before_minutes: input.cancel_before_minutes ?? null,
              noshow_threshold: input.noshow_threshold ?? null,
              rules_text: input.rules_text ?? null,
              created_by: actor.userId,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'amenity.rule_add',
            objectType: OWNER,
            objectId: id,
            buildingId: amenity.building_id ?? undefined,
            after: {
              rule_id: created.id,
              effective_from: input.effective_from,
              mode: input.mode,
              capacity: input.capacity ?? null,
              quota_count: input.quota_count ?? null,
              quota_period: input.quota_period ?? null,
              requires_approval: input.requires_approval ?? false,
            },
            correlationId: req.requestId,
          });
        } catch (err) {
          if (pgCode(err) === '23505')
            throw conflict('Đã có phiên bản cấu hình cùng ngày hiệu lực');
          throw err;
        }
        const today = this.clock.today();
        const [current, upcoming] = await Promise.all([
          ruleOn(tx, id, today),
          rulesAfter(tx, [id], today),
        ]);
        return this.dto(amenity, current, upcoming[0]);
      }),
    );
  }

  // ---------------------------------------------------------------- maintenance

  /**
   * BQL closes or reopens an amenity (FR-AMN-08, D-073). Closing cancels every future booking in one
   * transaction, gives their seats back, frees the quota (the booking row no longer consumes it) and
   * tells each affected unit. The amenity row is locked `FOR UPDATE`; a booking holds it `FOR SHARE`,
   * so no booking slips in between the sweep and the new state.
   */
  async maintenanceClose(
    actor: Actor,
    id: string,
    input: MaintenanceCloseDto,
    req: RequestInfo,
  ): Promise<MaintenanceCloseResultDto> {
    await this.enforcer.authorizeAction(actor, 'amenity.close_for_maintenance', req.requestId);
    if (!ID.test(id)) throw notFound();
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'amenity.close_for_maintenance',
      {
        type: OWNER,
        id,
        ...(found.building_id === null ? {} : { buildingId: found.building_id }),
      },
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id, ...input }, 200, async () => {
        const amenity = await this.load(tx, id, 'update');
        const target: OpenState = input.closed ? 'maintenance' : 'open';
        let cancelled = 0;
        if (amenity.open_state !== target) {
          await tx.db
            .updateTable('amenity')
            .set({ open_state: target })
            .where('id', '=', id)
            .execute();
        }
        if (input.closed) cancelled = await this.cancelFuture(tx, actor, amenity, input.reason);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: input.closed ? 'amenity.close' : 'amenity.reopen',
          objectType: OWNER,
          objectId: id,
          buildingId: amenity.building_id ?? undefined,
          before: { open_state: amenity.open_state },
          after: { open_state: target, cancelled_bookings: cancelled },
          correlationId: req.requestId,
        });
        return { id, open_state: target, cancelled_bookings: cancelled };
      }),
    );
  }

  private async cancelFuture(
    tx: TxContext,
    actor: Actor,
    amenity: AmenityRow,
    reason: string | undefined,
  ): Promise<number> {
    const now = this.clock.now();
    const rows = await tx.db
      .updateTable('amenity_booking')
      .set({
        status: 'cancelled',
        cancelled_at: now,
        quota_consumed: false,
        cancel_reason: 'maintenance',
      })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('amenity_booking')
          .select('id')
          .where('amenity_id', '=', amenity.id)
          .where('start_at', '>', now)
          .where('status', 'in', ['requested', 'confirmed'])
          .orderBy('id')
          .forUpdate(),
      )
      .where('status', 'in', ['requested', 'confirmed'])
      .returning(['id', 'amenity_id', 'unit_id', 'guests', 'slot_exclusive', 'slot_start'])
      .execute();
    await releaseSeats(tx, rows);
    const units = [...new Set(rows.map((r) => r.unit_id))].sort((a, b) =>
      Number(BigInt(a) - BigInt(b)),
    );
    for (const unitId of units) {
      await this.notify.announce(tx, {
        kind: KIND_GENERAL,
        scope: noticeScope.unit(unitId),
        title: 'Tiện ích đóng để bảo trì',
        body: `${amenity.name} tạm đóng để bảo trì${reason ? `: ${reason}` : ''}. Các lượt đặt sắp tới của căn đã được hủy.`,
        createdBy: actor.userId,
      });
    }
    return rows.length;
  }

  // ---------------------------------------------------------------- availability

  async availability(
    actor: Actor,
    id: string,
    date: string,
    requestId?: string,
  ): Promise<AvailabilityDto> {
    await this.enforcer.authorizeAction(actor, 'amenity_booking.read_own', requestId);
    if (!ID.test(id)) throw notFound();
    const visible = await this.visibleBuildings(actor);
    if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) {
      throw invalid('date', 'invalid');
    }
    return this.tx.run(async (tx) => {
      const amenity = await this.load(tx, id);
      if (
        visible === undefined ||
        (visible !== 'all' &&
          amenity.building_id !== null &&
          !visible.includes(amenity.building_id))
      ) {
        throw notFound();
      }
      const open = amenity.open_state as OpenState;
      const rule = await ruleOn(tx, id, date);
      const base = { amenity_id: id, date, open_state: open };
      if (!rule || rule.mode === 'none' || open === 'maintenance') {
        return { ...base, mode: rule?.mode ?? null, slots: [] };
      }
      const from = timeMinutes(rule.open_time as string);
      const to = timeMinutes(rule.close_time as string);
      const step = rule.slot_minutes as number;
      const dayStart = startOfDay(date);
      const dayEnd = startOfDay(addDays(date, 1));
      const now = this.clock.now();
      const slots: AvailabilitySlotDto[] = [];
      const starts: number[] = [];
      // Slot mode keeps the buffer on both sides of a booking, so slots sit `slot + 2 × buffer` apart.
      const pitch = rule.mode === 'slot' ? step + 2 * rule.buffer_minutes : step;
      for (let m = from; m + step <= to; m += pitch) starts.push(m);
      if (rule.mode === 'slot') {
        const buffer = rule.buffer_minutes * 60_000;
        const busy = await tx.db
          .selectFrom('amenity_booking')
          .select([
            sql<Date>`lower(blocked_range)`.as('lo'),
            sql<Date>`upper(blocked_range)`.as('hi'),
          ])
          .where('amenity_id', '=', id)
          .where('slot_exclusive', '=', true)
          .where('status', 'in', ['requested', 'confirmed'])
          .where(
            sql<boolean>`blocked_range && tstzrange(${new Date(dayStart.getTime() - buffer)}, ${new Date(dayEnd.getTime() + buffer)}, '[)')`,
          )
          .execute();
        for (const m of starts) {
          const s = new Date(dayStart.getTime() + m * 60_000);
          const e = new Date(s.getTime() + step * 60_000);
          const lo = s.getTime() - buffer;
          const hi = e.getTime() + buffer;
          const taken = busy.some(
            (b) => new Date(b.lo).getTime() < hi && new Date(b.hi).getTime() > lo,
          );
          slots.push({
            start_at: s.toISOString(),
            end_at: e.toISOString(),
            available: !taken && s > now,
            remaining: null,
          });
        }
      } else {
        const loads = await tx.db
          .selectFrom('amenity_slot_load')
          .select(['slot_start', 'booked', 'capacity'])
          .where('amenity_id', '=', id)
          .where('slot_start', '>=', dayStart)
          .where('slot_start', '<', dayEnd)
          .execute();
        const byStart = new Map(loads.map((l) => [new Date(l.slot_start).getTime(), l]));
        for (const m of starts) {
          const s = new Date(dayStart.getTime() + m * 60_000);
          const e = new Date(s.getTime() + step * 60_000);
          const load = byStart.get(s.getTime());
          const remaining = (rule.capacity as number) - (load?.booked ?? 0);
          slots.push({
            start_at: s.toISOString(),
            end_at: e.toISOString(),
            available: remaining > 0 && s > now,
            remaining: Math.max(0, remaining),
          });
        }
      }
      return { ...base, mode: rule.mode, slots };
    });
  }

  // ---------------------------------------------------------------- helpers

  /**
   * Catalogue listing only: what `visibleBuildings` gives, plus the buildings of a `amenity.read` grant (QA-34,
   * Trưởng BQL, read only; project-wide amenities included). `availability` does not use this.
   */
  private async listedBuildings(actor: Actor): Promise<'all' | string[] | undefined> {
    const [own, staff] = await Promise.all([
      this.visibleBuildings(actor),
      this.enforcer.scopeFor(actor, 'amenity.read'),
    ]);
    if (own === 'all' || staff.kind === 'all') return 'all';
    if (staff.kind !== 'buildings') return own;
    return [...new Set([...(own ?? []), ...staff.ids])];
  }

  /**
   * Buildings whose amenities the caller may see: `'all'` for the configurer, the buildings of the
   * caller's effective relations for a resident, `undefined` when neither applies (project-wide
   * amenities, `building_id` null, are visible to every resident).
   */
  private async visibleBuildings(actor: Actor): Promise<'all' | string[] | undefined> {
    if ((await this.policy.decide(actor, 'amenity.configure')).effect === 'allow') return 'all';
    if ((await this.policy.decide(actor, 'amenity_booking.read_own')).effect !== 'allow')
      return undefined;
    if (actor.personId === undefined) return [];
    const today = this.clock.today();
    const rows = await this.residencies.forPerson(actor.personId);
    return [
      ...new Set(rows.filter((r) => isEffectiveResidency(r, today)).map((r) => r.buildingId)),
    ];
  }

  async load(tx: TxContext, id: string, lock?: 'share' | 'update'): Promise<AmenityRow> {
    let q = tx.db
      .selectFrom('amenity')
      .select(['id', 'project_id', 'building_id', 'name', 'open_state'])
      .where('id', '=', id);
    if (lock === 'share') q = q.forShare();
    else if (lock === 'update') q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private validateRule(r: CreateAmenityRuleDto): void {
    const today = this.clock.today();
    if (new Date(`${r.effective_from}T00:00:00Z`).toISOString().slice(0, 10) !== r.effective_from) {
      throw invalid('effective_from', 'invalid');
    }
    if (r.effective_from < today) throw invalid('effective_from', 'in_the_past');
    if ((r.quota_count === undefined) !== (r.quota_period === undefined)) {
      throw invalid('quota_period', 'quota_pair_required');
    }
    if (r.mode === 'none') return;
    if (r.open_time === undefined) throw invalid('open_time', 'required');
    if (r.close_time === undefined) throw invalid('close_time', 'required');
    if (r.slot_minutes === undefined) throw invalid('slot_minutes', 'required');
    if (timeMinutes(r.close_time) <= timeMinutes(r.open_time))
      throw invalid('close_time', 'before_open');
    if (timeMinutes(r.close_time) - timeMinutes(r.open_time) < r.slot_minutes) {
      throw invalid('slot_minutes', 'longer_than_opening_hours');
    }
    if (r.mode === 'capacity' && r.capacity === undefined) throw invalid('capacity', 'required');
  }

  private dto(a: AmenityRow, rule: RuleRow | undefined, next: RuleRow | undefined): AmenityDto {
    return {
      id: a.id,
      name: a.name,
      building_id: a.building_id,
      open_state: a.open_state as OpenState,
      rule: rule ? ruleDto(rule) : null,
      next_rule: next ? ruleDto(next) : null,
    };
  }
}
