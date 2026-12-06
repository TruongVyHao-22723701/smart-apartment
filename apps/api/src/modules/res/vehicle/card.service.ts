import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../../auth';
import {
  AppError,
  AuditService,
  Clock,
  EventBus,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../../platform';
import { type RequestInfo, badField, conflict, invalid, notFound, pgCode } from './vehicle.common';
import {
  type CardDto,
  type CardKind,
  type CardRequestDto,
  type CardStatus,
  type CreateCardDto,
  ID,
  type UpdateCardDto,
} from './vehicle.dto';

interface CardRow {
  id: string;
  residency_id: string;
  vehicle_id: string | null;
  unit_id: string;
  building_id: string;
  kind: CardKind;
  status: CardStatus;
  card_no: string;
  replaces_card_id: string | null;
  created_at: Date;
}

/** Where a new card hangs: its relation, unit, building and (for a vehicle card) the vehicle. */
interface Holder {
  residencyId: string;
  vehicleId: string | null;
  unitId: string;
  buildingId: string;
}

const taken = () =>
  new AppError(409, 'CARD_NO_TAKEN', 'Số thẻ đã tồn tại hoặc thẻ đã có bản ghi cấp lại');

/**
 * RES / card (FR-RES-12, BR-604, BR-609; T08-S03-2). A card is only a record: Cấp (`issued`), Khóa
 * (`locked`), Mất (`lost`) or Hết hiệu lực (`expired`); nothing here calls any gate device. A lost card
 * leads to a new record linked to the old one (`replaces_card_id`). Hành chính and the BQL head issue
 * and change cards (`card.issue`). A resident asking for a card (`card.request`) leaves an audited
 * request only: the DBML has no "requested" state, so no row is created (brief S03 Q3).
 */
@Injectable()
export class CardService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly events: EventBus,
  ) {}

  /** `POST /cards`: staff issue a card; a resident only files a request. */
  async create(
    actor: Actor,
    input: CreateCardDto,
    req: RequestInfo,
  ): Promise<CardDto | CardRequestDto> {
    const issuing = (await this.enforcer.scopeFor(actor, 'card.issue')).kind !== 'none';
    if (!issuing) {
      // 403 for a role that neither issues nor requests (guard, accountant); a resident goes on.
      await this.enforcer.authorizeAction(actor, 'card.request', req.requestId);
      return this.request(actor, input, req);
    }
    if (input.card_no === undefined) throw badField('card_no', 'required');
    const cardNo = input.card_no;
    let holder: Holder | undefined;
    await this.enforcer.authorizeObject(
      actor,
      'card.issue',
      async () => {
        holder = await this.holderRef(input);
        return holder && this.resource(holder);
      },
      req.requestId,
    );
    const target = holder as Holder;
    try {
      const row = await this.tx.run(async (tx) => {
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash({ ...input, card_no: cardNo }),
          });
          if (claim.kind === 'replay') return this.load(tx, (claim.body as { id: string }).id);
        }
        await this.requireHolderOpen(tx, input.kind, target);
        const liveQuery = tx.db
          .selectFrom('card')
          .select('id')
          .where('status', 'in', ['issued', 'locked'])
          .where('kind', '=', input.kind);
        const live = await (
          input.kind === 'vehicle_card'
            ? liveQuery.where('vehicle_id', '=', target.vehicleId as string)
            : liveQuery.where('residency_id', '=', target.residencyId)
        )
          .limit(1)
          .executeTakeFirst();
        if (live) {
          throw conflict(
            'Đã có thẻ còn hiệu lực',
            'Dùng báo mất hoặc cấp lại thay vì cấp thẻ mới.',
          );
        }
        const row = await this.insert(tx, input.kind, target, cardNo, null);
        await this.recordAudit(tx, actor, 'card.issue', row, undefined, req);
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: row.id });
        }
        return row;
      });
      return view(row);
    } catch (err) {
      throw this.mapDbError(err);
    }
  }

  /**
   * `PATCH /cards/{id}`: `lock` (Cấp → Khóa), `lost` (Cấp/Khóa → Mất; with `new_card_no` also a new record
   * linked to this one) and `reissue` (a Khóa/Mất card gets a linked new record). Returns the new record when
   * one was created, otherwise the changed card.
   */
  async update(actor: Actor, id: string, input: UpdateCardDto, req: RequestInfo): Promise<CardDto> {
    if (input.action === 'reissue' && input.new_card_no === undefined) {
      throw badField('new_card_no', 'required');
    }
    await this.enforcer.authorizeObject(actor, 'card.issue', () => this.cardRef(id), req.requestId);
    try {
      const row = await this.tx.run(async (tx) => {
        const before = await this.load(tx, id, true);
        if (input.action === 'lock') {
          if (before.status !== 'issued') {
            throw conflict('Chỉ thẻ đang cấp mới khóa được', `trạng thái ${before.status}`);
          }
          await this.setStatus(tx, id, 'locked');
          const after = await this.load(tx, id);
          await this.recordAudit(tx, actor, 'card.lock', after, before.status, req);
          return after;
        }
        if (input.action === 'lost') {
          if (before.status !== 'issued' && before.status !== 'locked') {
            throw conflict(
              'Chỉ thẻ đang cấp hoặc đã khóa mới báo mất được',
              `trạng thái ${before.status}`,
            );
          }
          await this.setStatus(tx, id, 'lost');
          const lost = await this.load(tx, id);
          await this.recordAudit(tx, actor, 'card.lost', lost, before.status, req);
          if (input.new_card_no === undefined) return lost;
          return this.replace(tx, actor, lost, input.new_card_no, req);
        }
        if (before.status !== 'locked' && before.status !== 'lost') {
          throw conflict(
            'Chỉ thẻ đã khóa hoặc đã mất mới cấp lại được',
            `trạng thái ${before.status}`,
          );
        }
        return this.replace(tx, actor, before, input.new_card_no as string, req);
      });
      return view(row);
    } catch (err) {
      throw this.mapDbError(err);
    }
  }

  /** A new record linked to `old` (FR-RES-12). The relation (and the vehicle) must still be in force. */
  private async replace(
    tx: TxContext,
    actor: Actor,
    old: CardRow,
    cardNo: string,
    req: RequestInfo,
  ): Promise<CardRow> {
    const holder: Holder = {
      residencyId: old.residency_id,
      vehicleId: old.vehicle_id,
      unitId: old.unit_id,
      buildingId: old.building_id,
    };
    await this.requireHolderOpen(tx, old.kind, holder);
    const row = await this.insert(tx, old.kind, holder, cardNo, old.id);
    await this.recordAudit(tx, actor, 'card.reissue', row, undefined, req);
    return row;
  }

  /** `card.request` by a resident of the unit: an audited request, no row (brief S03 Q3). */
  private async request(
    actor: Actor,
    input: CreateCardDto,
    req: RequestInfo,
  ): Promise<CardRequestDto> {
    if (input.unit_id === undefined) throw badField('unit_id', 'required');
    const unitId = input.unit_id;
    const unit = await this.enforcer.authorizeObject(
      actor,
      'card.request',
      () => this.unitRef(unitId),
      req.requestId,
    );
    await this.tx.run(async (tx) => {
      if (input.vehicle_id !== undefined) {
        // The vehicle must be one of this unit's, otherwise the request names something the caller cannot see.
        const own = await tx.db
          .selectFrom('vehicle')
          .select('id')
          .where('id', '=', input.vehicle_id)
          .where('unit_id', '=', unitId)
          .executeTakeFirst();
        if (!own) throw notFound();
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: 'card.request',
        objectType: 'unit',
        objectId: unitId,
        buildingId: unit.buildingId as string,
        after: { kind: input.kind, vehicle_id: input.vehicle_id ?? null },
        correlationId: req.requestId,
      });
    });
    return { status: 'requested' };
  }

  /** A vehicle card needs an active vehicle, a resident card an effective relation (BR-604, BR-609). */
  private async requireHolderOpen(tx: TxContext, kind: CardKind, h: Holder): Promise<void> {
    const today = this.clock.today();
    if (kind === 'vehicle_card') {
      const v = await tx.db
        .selectFrom('vehicle')
        .select('status')
        .where('id', '=', h.vehicleId as string)
        .forUpdate()
        .executeTakeFirst();
      if (!v) throw notFound();
      if (v.status !== 'active')
        throw conflict('Chỉ xe đang hiệu lực mới có thẻ', `trạng thái ${v.status}`);
      return;
    }
    const r = await tx.db
      .selectFrom('residency')
      .select('id')
      .where('id', '=', h.residencyId)
      .where('status', '=', 'active')
      .where('valid_from', '<=', today as unknown as Date)
      .where((eb) =>
        eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', today as unknown as Date)]),
      )
      .forUpdate()
      .executeTakeFirst();
    if (!r) throw conflict('Quan hệ cư trú không còn hiệu lực');
  }

  private async insert(
    tx: TxContext,
    kind: CardKind,
    h: Holder,
    cardNo: string,
    replaces: string | null,
  ): Promise<CardRow> {
    const row = await tx.db
      .insertInto('card')
      .values({
        residency_id: h.residencyId,
        vehicle_id: kind === 'vehicle_card' ? h.vehicleId : null,
        unit_id: h.unitId,
        building_id: h.buildingId,
        kind,
        status: 'issued',
        card_no: cardNo,
        replaces_card_id: replaces,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return this.load(tx, row.id);
  }

  private async setStatus(tx: TxContext, id: string, status: CardStatus): Promise<void> {
    await tx.db.updateTable('card').set({ status }).where('id', '=', id).execute();
  }

  private async recordAudit(
    tx: TxContext,
    actor: Actor,
    action: string,
    row: CardRow,
    fromStatus: CardStatus | undefined,
    req: RequestInfo,
  ): Promise<void> {
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action,
      objectType: 'card',
      objectId: row.id,
      buildingId: row.building_id,
      before: fromStatus === undefined ? undefined : { status: fromStatus },
      after: { status: row.status, kind: row.kind, replaces_card_id: row.replaces_card_id },
      correlationId: req.requestId,
    });
    // LC-03: the resident of the relation is told in the same transaction (NTF subscribes); no card number.
    if (row.status === 'issued' || row.status === 'locked' || row.status === 'lost') {
      await this.events.publish(tx, 'CardChanged', {
        cardId: row.id,
        residencyId: row.residency_id,
        kind: row.kind,
        status: row.status,
        actorUserId: actor.userId,
      });
    }
  }

  /** What the new card hangs on, read from the stored vehicle or relation (never from the body, NT-B5). */
  private async holderRef(input: CreateCardDto): Promise<Holder | undefined> {
    if (input.kind === 'vehicle_card') {
      if (input.vehicle_id === undefined || !ID.test(input.vehicle_id)) {
        throw badField('vehicle_id', 'required');
      }
      const id = input.vehicle_id;
      const v = await this.tx.run(({ db }) =>
        db
          .selectFrom('vehicle')
          .select(['id', 'residency_id', 'unit_id', 'building_id'])
          .where('id', '=', id)
          .executeTakeFirst(),
      );
      return (
        v && {
          residencyId: v.residency_id,
          vehicleId: v.id,
          unitId: v.unit_id,
          buildingId: v.building_id,
        }
      );
    }
    if (input.residency_id === undefined || !ID.test(input.residency_id)) {
      throw badField('residency_id', 'required');
    }
    const id = input.residency_id;
    const r = await this.tx.run(({ db }) =>
      db
        .selectFrom('residency')
        .select(['id', 'unit_id', 'building_id'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return (
      r && { residencyId: r.id, vehicleId: null, unitId: r.unit_id, buildingId: r.building_id }
    );
  }

  private resource(h: Holder): Resource {
    return { type: 'card', buildingId: h.buildingId, unitId: h.unitId };
  }

  private async unitRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db.selectFrom('unit').select(['id', 'building_id']).where('id', '=', id).executeTakeFirst(),
    );
    return row && { type: 'unit', id: row.id, buildingId: row.building_id, unitId: row.id };
  }

  private async cardRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db
        .selectFrom('card')
        .select(['id', 'building_id', 'unit_id'])
        .where('id', '=', id)
        .executeTakeFirst(),
    );
    return row && { type: 'card', id: row.id, buildingId: row.building_id, unitId: row.unit_id };
  }

  private async load(tx: TxContext, id: string, lock = false): Promise<CardRow> {
    let q = tx.db
      .selectFrom('card')
      .select([
        'id',
        'residency_id',
        'vehicle_id',
        'unit_id',
        'building_id',
        'kind',
        'status',
        'card_no',
        'replaces_card_id',
        'created_at',
      ])
      .where('id', '=', id);
    if (lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw notFound();
    return row;
  }

  private mapDbError(err: unknown): unknown {
    switch (pgCode(err)) {
      case '23505':
        return taken();
      case '23503':
        return notFound();
      case '23514':
        return invalid('body', 'CONSTRAINT');
      default:
        return err;
    }
  }
}

function view(row: CardRow): CardDto {
  return {
    id: row.id,
    residency_id: row.residency_id,
    vehicle_id: row.vehicle_id,
    unit_id: row.unit_id,
    building_id: row.building_id,
    kind: row.kind,
    status: row.status,
    card_no: row.card_no,
    replaces_card_id: row.replaces_card_id,
    created_at: row.created_at.toISOString(),
  };
}
