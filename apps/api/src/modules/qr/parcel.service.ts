import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type Selectable } from 'kysely';
import { type Actor, PolicyEnforcer } from '../../auth';
import { AuditService, Clock, TxRunner, type DB, type TxContext } from '../../platform';
import { KIND_GENERAL, NotificationPort, noticeScope } from '../ntf';
import { UnitAreaReader, UnitCodeReader } from '../res';
import type {
  DeliverParcelDto,
  ListParcelsQuery,
  ParcelDto,
  ParcelListDto,
  RecordParcelDto,
} from './parcel.dto';
import { conflict, invalid, notFound, type RequestInfo } from './qr.common';

type ParcelRow = Selectable<DB['parcel']>;
const OWNER = 'parcel';
const DEFAULT_LIMIT = 30;
/** A parcel is reminded again once it has waited this long since the last notice. */
export const REMIND_AFTER_DAYS = 3;
const DAY_MS = 86_400_000;

const code = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * Parcels at the lobby (G8, D-175). Hành chính or the guard records a parcel for a unit; the unit's residents are told
 * with a pickup code; the guard hands it over against the code and notes who came. Only residents of the unit read the
 * code (it is never put in the notice, which staff with announcement.write can list). The audit never carries the code or the receiver name.
 */
@Injectable()
export class ParcelService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly units: UnitAreaReader,
    private readonly unitCodes: UnitCodeReader,
    private readonly notify: NotificationPort,
    private readonly clock: Clock,
  ) {}

  async record(actor: Actor, input: RecordParcelDto, req: RequestInfo): Promise<ParcelDto> {
    await this.enforcer.authorizeAction(actor, 'parcel.record', req.requestId);
    const unit = await this.tx.run((tx) => this.units.get(tx, input.unit_id));
    if (!unit) throw notFound();
    await this.enforcer.authorize(
      actor,
      'parcel.record',
      { type: 'apartment', id: unit.unitId, buildingId: unit.buildingId, unitId: unit.unitId },
      req.requestId,
    );
    return this.tx.run(async (tx) => {
      const now = this.clock.now();
      let row: ParcelRow | undefined;
      for (let attempt = 0; attempt < 5 && !row; attempt += 1) {
        row = await tx.db
          .insertInto('parcel')
          .values({
            building_id: unit.buildingId,
            unit_id: unit.unitId,
            description: input.description,
            pickup_code: code(),
            received_by: actor.userId,
            received_at: now,
          })
          .onConflict((oc) => oc.doNothing())
          .returningAll()
          .executeTakeFirst();
      }
      if (!row) throw conflict('Không cấp được mã nhận, thử lại');
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'parcel.record',
        objectType: OWNER,
        objectId: row.id,
        buildingId: unit.buildingId,
        after: { unit_id: unit.unitId },
        correlationId: req.requestId,
      });
      await this.tell(tx, row, actor.userId, 'Có bưu phẩm chờ nhận tại sảnh');
      return this.dto(tx, row, 'staff');
    });
  }

  async deliver(
    actor: Actor,
    id: string,
    input: DeliverParcelDto,
    req: RequestInfo,
  ): Promise<ParcelDto> {
    await this.enforcer.authorizeAction(actor, 'parcel.deliver', req.requestId);
    return this.tx.run(async (tx) => {
      const row = await tx.db
        .selectFrom('parcel')
        .selectAll()
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!row) throw notFound();
      await this.enforcer.authorize(
        actor,
        'parcel.deliver',
        { type: 'apartment', id: row.unit_id, buildingId: row.building_id, unitId: row.unit_id },
        req.requestId,
      );
      if (row.status !== 'waiting') throw conflict('Bưu phẩm đã được giao');
      if (row.pickup_code !== input.pickup_code) throw invalid('pickup_code', 'mismatch');
      const now = this.clock.now();
      const done = await tx.db
        .updateTable('parcel')
        .set({
          status: 'delivered',
          delivered_by: actor.userId,
          delivered_at: now,
          receiver_name: input.receiver_name,
        })
        .where('id', '=', id)
        .where('status', '=', 'waiting')
        .returningAll()
        .executeTakeFirstOrThrow();
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'parcel.deliver',
        objectType: OWNER,
        objectId: id,
        buildingId: row.building_id,
        after: { status: 'delivered' },
        correlationId: req.requestId,
      });
      return this.dto(tx, done, 'staff');
    });
  }

  /** Staff (`parcel.read`) see the parcels of their buildings; a resident sees those of their own units, with the code. */
  async list(actor: Actor, query: ListParcelsQuery, requestId?: string): Promise<ParcelListDto> {
    const [staff, own] = await Promise.all([
      this.enforcer.scopeFor(actor, 'parcel.read'),
      this.enforcer.scopeFor(actor, 'parcel.read_own'),
    ]);
    const staffAll = staff.kind === 'all';
    const staffIds = staff.kind === 'buildings' ? staff.ids : [];
    const unitIds =
      own.kind === 'units' ? own.ids : own.kind === 'buildings' ? (own.unitIds ?? []) : [];
    if (!staffAll && staffIds.length === 0 && unitIds.length === 0) {
      const resident = await this.enforcer.actsAsResident(actor);
      await this.enforcer.authorizeAction(
        actor,
        resident ? 'parcel.read_own' : 'parcel.read',
        requestId,
      );
      return { items: [], next_cursor: null };
    }
    const limit = query.limit ?? DEFAULT_LIMIT;
    return this.tx.run(async (tx) => {
      let q = tx.db
        .selectFrom('parcel')
        .selectAll()
        .orderBy('id', 'desc')
        .limit(limit + 1);
      q = q.where((eb) =>
        eb.or([
          ...(staffAll ? [eb.val(true)] : []),
          ...(staffIds.length > 0 ? [eb('building_id', 'in', staffIds)] : []),
          ...(unitIds.length > 0 ? [eb('unit_id', 'in', unitIds)] : []),
        ]),
      );
      if (query.status !== undefined) q = q.where('status', '=', query.status);
      if (query.unit_id !== undefined) q = q.where('unit_id', '=', query.unit_id);
      if (query.building_id !== undefined) q = q.where('building_id', '=', query.building_id);
      if (query.cursor !== undefined) q = q.where('id', '<', query.cursor);
      const rows = await q.execute();
      const page = rows.slice(0, limit);
      const codes =
        page.length === 0
          ? new Map<string, string>()
          : await this.unitCodes.codesOf(tx, [...new Set(page.map((r) => r.unit_id))]);
      const mine = new Set(unitIds);
      return {
        items: page.map((r) => ({
          ...this.shape(r, mine.has(r.unit_id) ? 'resident' : 'staff'),
          unit_label: codes.get(r.unit_id) ?? null,
        })),
        next_cursor: rows.length > limit && page.length > 0 ? page[page.length - 1]!.id : null,
      };
    });
  }

  /** Daily job: parcels that waited REMIND_AFTER_DAYS since arrival or the last notice are announced again. */
  async remindOverdue(tx: TxContext): Promise<number> {
    const now = this.clock.now();
    const before = new Date(now.getTime() - REMIND_AFTER_DAYS * DAY_MS);
    const due = await tx.db
      .updateTable('parcel')
      .set({ last_reminded_at: now })
      .where('id', 'in', (eb) =>
        eb
          .selectFrom('parcel')
          .select('id')
          .where('status', '=', 'waiting')
          .where('received_at', '<=', before)
          .where((w) =>
            w.or([w('last_reminded_at', 'is', null), w('last_reminded_at', '<=', before)]),
          )
          .orderBy('id')
          .limit(200)
          .forUpdate()
          .skipLocked(),
      )
      .returningAll()
      .execute();
    for (const row of due) await this.tell(tx, row, null, 'Bưu phẩm vẫn đang chờ bạn nhận');
    return due.length;
  }

  private async tell(tx: TxContext, row: ParcelRow, actorUserId: string | null, title: string) {
    await this.notify.announce(tx, {
      kind: KIND_GENERAL,
      scope: noticeScope.unit(row.unit_id),
      title,
      body: 'Có bưu phẩm đang chờ tại sảnh. Mở mục Bưu phẩm để xem mã nhận và đưa mã này cho bảo vệ khi nhận.',
      createdBy: actorUserId ?? row.received_by,
    });
  }

  private shape(r: ParcelRow, view: 'staff' | 'resident'): Omit<ParcelDto, 'unit_label'> {
    return {
      id: r.id,
      building_id: r.building_id,
      unit_id: r.unit_id,
      description: r.description,
      status: r.status as ParcelDto['status'],
      received_at: r.received_at.toISOString(),
      delivered_at: r.delivered_at === null ? null : r.delivered_at.toISOString(),
      receiver_name: r.receiver_name,
      pickup_code: view === 'resident' && r.status === 'waiting' ? r.pickup_code : null,
    };
  }

  private async dto(tx: TxContext, r: ParcelRow, view: 'staff' | 'resident'): Promise<ParcelDto> {
    const codes = await this.unitCodes.codesOf(tx, [r.unit_id]);
    return { ...this.shape(r, view), unit_label: codes.get(r.unit_id) ?? null };
  }
}
