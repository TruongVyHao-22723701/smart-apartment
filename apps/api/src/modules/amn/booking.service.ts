import { Injectable } from '@nestjs/common';
import { type Selectable, sql } from 'kysely';
import { type Actor, PolicyEnforcer, PolicyPort, ResidencyReader } from '../../auth';
import {
  AppError,
  AuditService,
  Clock,
  DebtSummaryReader,
  IdempotencyService,
  TxRunner,
  type DB,
  type TxContext,
} from '../../platform';
import { NotificationPort } from '../ntf';
import { UnitAreaReader, UnitCodeReader } from '../res';
import {
  type RequestInfo,
  addDays,
  conflict,
  invalid,
  isEffectiveResidency,
  localDate,
  lockUnitQuota,
  minuteOfDay,
  quarterOf,
  notFound,
  pgCode,
  quotaWindow,
  releaseSeats,
  seats,
  timeMinutes,
} from './amn.common';
import {
  type BookingDto,
  type BookingListDto,
  type BookingStatus,
  type CreateBookingDto,
  type CreateBookingResultDto,
  DEFAULT_LIMIT,
  ID,
  type ListBookingsQuery,
} from './amn.dto';
import { idempotent } from './amn.idempotency';
import { type RuleRow, ruleOn } from './amn.rules';
import { AmenityService } from './amenity.service';

type BookingRow = Selectable<DB['amenity_booking']>;

const OWNER = 'amenity_booking';
/** FR-AMN-05 "(3 lần/quý)" when the rule leaves `noshow_threshold` empty. */
const DEFAULT_NOSHOW_THRESHOLD = 3;
const iso = (d: Date | null) => (d === null ? null : d.toISOString());
const encodeCursor = (id: string) => Buffer.from(`b:${id}`).toString('base64url');
function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString();
  const id = text.startsWith('b:') ? text.slice(2) : '';
  if (!ID.test(id)) {
    throw new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ', undefined, [
      { field: 'cursor', code: 'invalid' },
    ]);
  }
  return id;
}

// The detail is what the screen shows, so it says why (ui-flows §6, QA-35).
const TAKEN = 'Khung giờ vừa được đặt, chọn khung khác';
const slotTaken = () => new AppError(409, 'SLOT_TAKEN', 'Khung giờ này đã có người đặt', TAKEN);
const capacityFull = () => new AppError(409, 'CAPACITY_FULL', 'Khung giờ này đã hết chỗ', TAKEN);

/**
 * AMN / bookings (FR-AMN-02…07; seq-02, sequence §2 #02). One transaction per request, READ
 * COMMITTED, no SERIALIZABLE: overlapping slots are refused by the `EXCLUDE` constraint, a capacity
 * slot by a conditional `UPDATE` of `amenity_slot_load`, quota by counting under a per-unit advisory
 * lock. There is no fee, deposit or debt gate (FR-AMN-06): a unit in debt only raises a staff alert.
 * No door or device is called (FR-AMN-09).
 */
@Injectable()
export class BookingService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly policy: PolicyPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly residencies: ResidencyReader,
    private readonly units: UnitAreaReader,
    private readonly unitCodes: UnitCodeReader,
    private readonly debts: DebtSummaryReader,
    private readonly notify: NotificationPort,
    private readonly amenities: AmenityService,
    private readonly clock: Clock,
  ) {}

  // ---------------------------------------------------------------- book

  async book(
    actor: Actor,
    input: CreateBookingDto,
    req: RequestInfo,
  ): Promise<CreateBookingResultDto> {
    await this.enforcer.authorizeAction(actor, 'amenity_booking.create', req.requestId);
    const unit = await this.tx.run((tx) => this.units.get(tx, input.unit_id));
    if (!unit) throw notFound();
    await this.enforcer.authorize(
      actor,
      'amenity_booking.create',
      { type: 'apartment', id: unit.unitId, buildingId: unit.buildingId, unitId: unit.unitId },
      req.requestId,
    );
    const start = new Date(input.start_at);
    const end = new Date(input.end_at);
    const guests = input.guests ?? 0;
    return this.tx.run((tx) =>
      idempotent(
        this.idempotency,
        tx,
        actor,
        req,
        input,
        201,
        () => this.bookIn(tx, actor, input, unit, start, end, guests, req),
        true,
      ),
    );
  }

  private async bookIn(
    tx: TxContext,
    actor: Actor,
    input: CreateBookingDto,
    unit: { unitId: string; buildingId: string },
    start: Date,
    end: Date,
    guests: number,
    req: RequestInfo,
  ): Promise<CreateBookingResultDto> {
    // Shared lock on the amenity: a maintenance closing (FOR UPDATE) cannot interleave with a booking.
    const amenity = await this.amenities.load(tx, input.amenity_id, 'share');
    if (amenity.building_id !== null && amenity.building_id !== unit.buildingId) throw notFound();
    if (amenity.open_state !== 'open') {
      throw new AppError(409, 'AMENITY_CLOSED', 'Tiện ích đang đóng để bảo trì');
    }
    const now = this.clock.now();
    if (start <= now) throw invalid('start_at', 'in_the_past');
    const rule = await ruleOn(tx, amenity.id, localDate(start));
    if (!rule) throw new AppError(422, 'NO_RULE', 'Tiện ích chưa có cấu hình đặt chỗ');
    if (rule.mode === 'none') {
      throw new AppError(422, 'BOOKING_NOT_REQUIRED', 'Tiện ích này không cần đặt chỗ');
    }
    this.checkWindow(rule, start, end);
    const need = seats(guests);
    if (rule.capacity !== null && need > rule.capacity) {
      if (rule.mode === 'capacity') throw capacityFull();
      throw invalid('guests', 'exceeds_capacity');
    }

    // Per-unit lock: orders parallel bookings of one unit (quota) and the `ResidencyEnded` sweep
    // (which takes it too). After it the relation is read again, so a relation that ended in the
    // meantime is seen and no booking is left on it.
    await lockUnitQuota(tx, unit.unitId);
    const residencyId = await this.residencyOf(
      actor,
      unit.unitId,
      localDate(start),
      input.residency_id,
    );
    if (rule.quota_count !== null && rule.quota_period !== null) {
      const window = quotaWindow(rule.quota_period as 'week' | 'month', localDate(start));
      const used = await tx.db
        .selectFrom('amenity_booking')
        .select((eb) => eb.fn.countAll<string>().as('n'))
        .where('unit_id', '=', unit.unitId)
        .where('amenity_id', '=', amenity.id)
        .where('quota_consumed', '=', true)
        .where('start_at', '>=', window.from)
        .where('start_at', '<', window.to)
        .executeTakeFirstOrThrow();
      if (Number(used.n) >= rule.quota_count) {
        throw new AppError(
          422,
          'QUOTA_EXCEEDED',
          'Đã hết lượt đặt trong kỳ',
          `Căn được đặt tối đa ${rule.quota_count} lượt mỗi ${rule.quota_period === 'week' ? 'tuần' : 'tháng'}`,
        );
      }
    }

    const buffer = rule.buffer_minutes * 60_000;
    const blocked = sql<string>`tstzrange(${new Date(start.getTime() - buffer)}, ${new Date(end.getTime() + buffer)}, '[)')`;
    const status: BookingStatus = rule.requires_approval ? 'requested' : 'confirmed';
    const slotExclusive = rule.mode === 'slot';
    if (!slotExclusive) {
      // Capacity mode: create the slot row once, then take the seats only while they fit.
      await tx.db
        .insertInto('amenity_slot_load')
        .values({
          amenity_id: amenity.id,
          slot_start: start,
          booked: 0,
          capacity: rule.capacity as number,
        })
        .onConflict((oc) => oc.columns(['amenity_id', 'slot_start']).doNothing())
        .execute();
      const taken = await tx.db
        .updateTable('amenity_slot_load')
        .set({ booked: sql`booked + ${need}` })
        .where('amenity_id', '=', amenity.id)
        .where('slot_start', '=', start)
        .where(sql<boolean>`booked + ${need} <= least(capacity, ${rule.capacity as number})`)
        .returning('booked')
        .executeTakeFirst();
      if (!taken) throw capacityFull();
    }
    let id: string;
    try {
      const row = await tx.db
        .insertInto('amenity_booking')
        .values({
          amenity_id: amenity.id,
          residency_id: residencyId,
          unit_id: unit.unitId,
          building_id: unit.buildingId,
          start_at: start,
          end_at: end,
          slot_exclusive: slotExclusive,
          blocked_range: blocked,
          guests,
          status,
          quota_consumed: true,
          rule_id: rule.id,
          slot_start: start,
          created_by: actor.userId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      id = row.id;
    } catch (err) {
      if (pgCode(err) === '23P01') throw slotTaken();
      throw err;
    }
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'amenity.book',
      objectType: OWNER,
      objectId: id,
      buildingId: unit.buildingId,
      after: { amenity_id: amenity.id, unit_id: unit.unitId, status, guests },
      correlationId: req.requestId,
    });
    // A unit in debt is not refused (FR-AMN-06); the BQL head sees an alert once per booking.
    const debt = (await this.debts.summary(tx, [unit.unitId], this.clock.today())).get(unit.unitId);
    if ((debt?.outstandingVnd ?? 0) > 0) {
      await this.notify.raiseStaffAlert(tx, {
        kind: 'booking_debt_warning',
        objectType: OWNER,
        objectId: id,
        buildingId: unit.buildingId,
        roles: ['BQL_HEAD'],
        slot: id,
      });
    }
    return { id, status };
  }

  /** Opening hours, grid and length of one slot (rule `open_time`, `close_time`, `slot_minutes`). */
  private checkWindow(rule: RuleRow, start: Date, end: Date): void {
    const step = rule.slot_minutes as number;
    const open = timeMinutes(rule.open_time as string);
    const close = timeMinutes(rule.close_time as string);
    if (start.getTime() % 60_000 !== 0 || end.getTime() % 60_000 !== 0) {
      throw invalid('start_at', 'not_whole_minute');
    }
    if ((end.getTime() - start.getTime()) / 60_000 !== step)
      throw invalid('end_at', 'wrong_length');
    if (localDate(start) !== localDate(new Date(end.getTime() - 1))) {
      throw invalid('end_at', 'crosses_midnight');
    }
    const from = minuteOfDay(start);
    if (from < open || from + step > close) throw invalid('start_at', 'outside_opening_hours');
    // The buffer is kept on both sides of a booking (DBML), so slots sit `slot + 2 × buffer` apart (AMN-03).
    const pitch = rule.mode === 'slot' ? step + 2 * rule.buffer_minutes : step;
    if ((from - open) % pitch !== 0) throw invalid('start_at', 'not_on_slot_grid');
  }

  /**
   * The caller's relation on the unit that is effective today and still covers the day of the booking
   * (a relation with a known `valid_to` cannot book beyond it). Several matches need `residency_id`.
   */
  private async residencyOf(
    actor: Actor,
    unitId: string,
    day: string,
    wanted?: string,
  ): Promise<string> {
    if (actor.personId === undefined) throw notFound();
    const today = this.clock.today();
    const rows = (await this.residencies.forPerson(actor.personId)).filter(
      (r) => r.unitId === unitId && isEffectiveResidency(r, today) && isEffectiveResidency(r, day),
    );
    if (wanted !== undefined) {
      const hit = rows.find((r) => r.id === wanted);
      if (!hit) throw notFound();
      return hit.id;
    }
    if (rows.length === 0) throw notFound();
    if (rows.length > 1) {
      throw new AppError(
        422,
        'RESIDENCY_AMBIGUOUS',
        'Có nhiều quan hệ cư trú hiệu lực trên căn này',
        'Gửi residency_id',
      );
    }
    return (rows[0] as { id: string }).id;
  }

  // ---------------------------------------------------------------- approve

  /** Hành chính confirms a booking of an amenity configured for manual approval (FR-AMN-03). */
  async approve(actor: Actor, id: string, req: RequestInfo): Promise<BookingDto> {
    await this.enforcer.authorizeAction(actor, 'amenity_booking.approve', req.requestId);
    if (!ID.test(id)) throw notFound();
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'amenity_booking.approve',
      this.resource(found),
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id }, 200, async () => {
        const now = this.clock.now();
        const done = await tx.db
          .updateTable('amenity_booking')
          .set({ status: 'confirmed' })
          .where('id', '=', id)
          .where('status', '=', 'requested')
          .where('start_at', '>', now)
          .returning('id')
          .executeTakeFirst();
        if (!done) throw conflict('Lượt đặt không còn ở trạng thái chờ duyệt');
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'amenity.approve',
          objectType: OWNER,
          objectId: id,
          buildingId: found.building_id,
          before: { status: 'requested' },
          after: { status: 'confirmed' },
          correlationId: req.requestId,
        });
        // G3: tell the resident, generic text (D-022).
        await this.notify.notifyUser(tx, {
          residencyId: String(found.residency_id),
          kind: 'amenity_booking_decision',
          title: 'Lượt đặt tiện ích đã được duyệt',
          body: 'Ban quản lý đã xác nhận lượt đặt của bạn.',
          link: '/amenities',
          actorUserId: actor.userId,
        });
        return this.dto(await this.load(tx, id));
      }),
    );
  }

  // ---------------------------------------------------------------- reject, no-show (CR-007)

  /**
   * Hành chính refuses a booking that still waits for approval (CR-007). Same compare-and-set and seat
   * release as a resident cancel; the quota is given back because the row stops consuming it.
   */
  async reject(actor: Actor, id: string, req: RequestInfo): Promise<BookingDto> {
    await this.enforcer.authorizeAction(actor, 'amenity_booking.reject', req.requestId);
    if (!ID.test(id)) throw notFound();
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'amenity_booking.reject',
      this.resource(found),
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id }, 200, async () => {
        const done = await tx.db
          .updateTable('amenity_booking')
          .set({
            status: 'rejected',
            cancelled_at: this.clock.now(),
            quota_consumed: false,
            cancel_reason: 'rejected',
          })
          .where('id', '=', id)
          .where('status', '=', 'requested')
          .returning(['guests', 'slot_exclusive', 'amenity_id', 'slot_start'])
          .executeTakeFirst();
        if (!done) throw conflict('Lượt đặt không còn ở trạng thái chờ duyệt');
        await releaseSeats(tx, [done]);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'amenity.reject',
          objectType: OWNER,
          objectId: id,
          buildingId: found.building_id,
          before: { status: 'requested' },
          after: { status: 'rejected' },
          correlationId: req.requestId,
        });
        await this.notify.notifyUser(tx, {
          residencyId: String(found.residency_id),
          kind: 'amenity_booking_decision',
          title: 'Lượt đặt tiện ích bị từ chối',
          body: 'Ban quản lý đã từ chối lượt đặt của bạn. Mở trang Tiện ích để đặt lại.',
          link: '/amenities',
          actorUserId: actor.userId,
        });
        return this.dto(await this.load(tx, id));
      }),
    );
  }

  /**
   * Hành chính records that the resident did not show up (FR-AMN-05, CR-007). Only a booking that was
   * confirmed (or already completed by the job) and whose start has passed. The quota stays used and
   * no seat moves: the time is gone. No lock on the account (FR-AMN-05).
   */
  async markNoShow(actor: Actor, id: string, req: RequestInfo): Promise<BookingDto> {
    await this.enforcer.authorizeAction(actor, 'amenity_booking.mark_no_show', req.requestId);
    if (!ID.test(id)) throw notFound();
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'amenity_booking.mark_no_show',
      this.resource(found),
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id }, 200, async () => {
        const done = await tx.db
          .updateTable('amenity_booking')
          .set({ status: 'no_show' })
          .where('id', '=', id)
          .where('status', 'in', ['confirmed', 'completed'])
          .where('start_at', '<=', this.clock.now())
          .returning('status')
          .executeTakeFirst();
        if (!done) throw conflict('Lượt đặt chưa tới giờ hoặc không ở trạng thái đã xác nhận');
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'amenity.no_show',
          objectType: OWNER,
          objectId: id,
          buildingId: found.building_id,
          before: { status: found.status },
          after: { status: 'no_show' },
          correlationId: req.requestId,
        });
        await this.remindNoShows(tx, found);
        return this.dto(await this.load(tx, id));
      }),
    );
  }

  /**
   * FR-AMN-05: once a unit's no-shows on one amenity reach the threshold of the rule the booking was
   * made under (default 3) within the calendar quarter, Hành chính of the building gets one alert per
   * unit, amenity and quarter. It only reminds: nothing is locked and no resident is told.
   */
  private async remindNoShows(tx: TxContext, b: BookingRow): Promise<void> {
    const rule = await tx.db
      .selectFrom('amenity_rule')
      .select('noshow_threshold')
      .where('id', '=', b.rule_id)
      .executeTakeFirstOrThrow();
    const threshold = rule.noshow_threshold ?? DEFAULT_NOSHOW_THRESHOLD;
    const quarter = quarterOf(localDate(b.start_at));
    const count = await tx.db
      .selectFrom('amenity_booking')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('unit_id', '=', b.unit_id)
      .where('amenity_id', '=', b.amenity_id)
      .where('status', '=', 'no_show')
      .where('start_at', '>=', quarter.from)
      .where('start_at', '<', quarter.to)
      .executeTakeFirstOrThrow();
    if (Number(count.n) < threshold) return;
    await this.notify.raiseStaffAlert(tx, {
      kind: 'amenity_noshow_threshold',
      objectType: 'amenity',
      objectId: b.amenity_id,
      buildingId: b.building_id,
      roles: ['ADMIN_CSKH'],
      slot: `${b.unit_id}:${quarter.key}`,
    });
  }

  // ---------------------------------------------------------------- cancel

  /**
   * The resident cancels before the cut-off of the rule the booking was made under (FR-AMN-05). The
   * status change is a compare-and-set, and seats go back only when it succeeds, so a repeated or
   * concurrent cancel returns them once. Quota frees because the row stops consuming it.
   */
  async cancel(actor: Actor, id: string, req: RequestInfo): Promise<BookingDto> {
    await this.enforcer.authorizeAction(actor, 'amenity_booking.cancel_own', req.requestId);
    if (!ID.test(id)) throw notFound();
    const found = await this.tx.run((tx) => this.load(tx, id));
    await this.enforcer.authorize(
      actor,
      'amenity_booking.cancel_own',
      this.resource(found),
      req.requestId,
    );
    return this.tx.run((tx) =>
      idempotent(this.idempotency, tx, actor, req, { id }, 200, async () => {
        const booking = await this.load(tx, id);
        const rule = await tx.db
          .selectFrom('amenity_rule')
          .select('cancel_before_minutes')
          .where('id', '=', booking.rule_id)
          .executeTakeFirstOrThrow();
        const now = this.clock.now();
        const cutoff = booking.start_at.getTime() - (rule.cancel_before_minutes ?? 0) * 60_000;
        if (now.getTime() > cutoff && ['requested', 'confirmed'].includes(booking.status)) {
          throw new AppError(422, 'CANCEL_WINDOW_PASSED', 'Đã quá hạn hủy lượt đặt');
        }
        const done = await tx.db
          .updateTable('amenity_booking')
          .set({
            status: 'cancelled',
            cancelled_at: now,
            quota_consumed: false,
            cancel_reason: 'resident',
          })
          .where('id', '=', id)
          .where('status', 'in', ['requested', 'confirmed'])
          .returning(['guests', 'slot_exclusive', 'amenity_id', 'slot_start'])
          .executeTakeFirst();
        if (!done) return this.dto(booking); // already cancelled or over: nothing to give back
        await releaseSeats(tx, [done]);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: 'amenity.cancel',
          objectType: OWNER,
          objectId: id,
          buildingId: booking.building_id,
          before: { status: booking.status },
          after: { status: 'cancelled' },
          correlationId: req.requestId,
        });
        return this.dto(await this.load(tx, id));
      }),
    );
  }

  // ---------------------------------------------------------------- list

  async list(actor: Actor, query: ListBookingsQuery, requestId?: string): Promise<BookingListDto> {
    const [staff, pending, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'amenity_booking.read'),
      this.enforcer.scopeFor(actor, 'amenity_booking.read_pending'),
      this.enforcer.scopeFor(actor, 'amenity_booking.read_own'),
    ]);
    const staffAll = staff.kind === 'all';
    const staffIds = staff.kind === 'buildings' ? staff.ids : [];
    const pendingAll = pending.kind === 'all';
    const pendingIds = pending.kind === 'buildings' ? pending.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    if (
      !staffAll &&
      staffIds.length === 0 &&
      !pendingAll &&
      pendingIds.length === 0 &&
      unitIds.length === 0
    ) {
      const roles = actor.assignments.map((a) => a.role);
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident
          ? 'amenity_booking.read_own'
          : roles.includes('ADMIN_CSKH')
            ? 'amenity_booking.read_pending'
            : 'amenity_booking.read',
        requestId,
      );
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const showDebt = staffAll || staffIds.length > 0;
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('amenity_booking as b')
        .selectAll('b')
        .orderBy('b.id', 'desc')
        .limit(limit + 1);
      q = q.where((eb) =>
        eb.or([
          ...(staffAll ? [eb.val(true)] : []),
          ...(staffIds.length > 0 ? [eb('b.building_id', 'in', staffIds)] : []),
          ...(pendingAll ? [eb('b.status', '=', 'requested')] : []),
          ...(pendingIds.length > 0
            ? [eb.and([eb('b.building_id', 'in', pendingIds), eb('b.status', '=', 'requested')])]
            : []),
          ...(unitIds.length > 0 ? [eb('b.unit_id', 'in', unitIds)] : []),
        ]),
      );
      if (query.amenity_id !== undefined) q = q.where('b.amenity_id', '=', query.amenity_id);
      if (query.unit_id !== undefined) q = q.where('b.unit_id', '=', query.unit_id);
      if (query.building_id !== undefined) q = q.where('b.building_id', '=', query.building_id);
      if (query.status !== undefined) q = q.where('b.status', '=', query.status);
      if (query.from !== undefined) {
        q = q.where('b.start_at', '>=', new Date(`${query.from}T00:00:00+07:00`));
      }
      if (query.to !== undefined) {
        q = q.where('b.start_at', '<', new Date(`${addDays(query.to, 1)}T00:00:00+07:00`));
      }
      if (after !== undefined) q = q.where('b.id', '<', after);
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      let indebted = new Set<string>();
      if (showDebt && page.length > 0) {
        const units = [...new Set(page.map((r) => r.unit_id))];
        const sums = await this.debts.summary(tx, units, this.clock.today());
        indebted = new Set(units.filter((u) => (sums.get(u)?.outstandingVnd ?? 0) > 0));
      }
      // The printed code of each flat, for the screen (QA-34); only flats already in the caller's page.
      const codes = await this.unitCodes.codesOf(tx, [...new Set(page.map((r) => r.unit_id))]);
      return {
        items: page.map((r) => ({
          ...this.dto(r),
          unit_code: codes.get(r.unit_id),
          ...(showDebt ? { debt_warning: indebted.has(r.unit_id) } : {}),
        })),
        next_cursor:
          rows.length > limit ? encodeCursor((page[page.length - 1] as BookingRow).id) : null,
      };
    });
  }

  // ---------------------------------------------------------------- helpers

  private async load(tx: TxContext, id: string): Promise<BookingRow> {
    const row = await tx.db
      .selectFrom('amenity_booking')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private resource(b: BookingRow) {
    return { type: OWNER, id: b.id, buildingId: b.building_id, unitId: b.unit_id };
  }

  private dto(b: BookingRow): BookingDto {
    return {
      id: b.id,
      amenity_id: b.amenity_id,
      unit_id: b.unit_id,
      building_id: b.building_id,
      start_at: b.start_at.toISOString(),
      end_at: b.end_at.toISOString(),
      guests: b.guests,
      status: b.status,
      cancelled_at: iso(b.cancelled_at),
    };
  }
}
