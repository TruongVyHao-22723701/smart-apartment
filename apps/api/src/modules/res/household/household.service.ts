import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { type Actor, PolicyEnforcer, type Resource, presentPii } from '../../../auth';
import { FileAttachPort } from '../../../files';
import {
  AppError,
  AuditService,
  Clock,
  EventBus,
  IdempotencyService,
  SeparationOfDutiesError,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../../platform';
import {
  type RequestInfo,
  badField,
  dateText,
  decodeCursor,
  encodeCursor,
  isRealDate,
  notFound,
  pgCode,
} from '../people/people.common';
import { DEFAULT_LIMIT, ID } from '../people/people.dto';
import {
  type CreateHouseholdRequestDto,
  type Gender,
  type HouseholdMemberDto,
  type HouseholdMemberInput,
  type HouseholdRelation,
  type HouseholdRequestDto,
  type HouseholdRequestPageDto,
  type HouseholdStatus,
  type HouseholdUnitListDto,
  ID_CARD_AGE,
  type ListHouseholdRequestsQuery,
  type RegistrationType,
} from './household.dto';

const OBJECT = 'household_request';
/** User decision 06/12/2026: images of a rejected request are deleted this many days after the rejection. */
export const REJECTED_IMAGE_RETENTION_DAYS = 30;
export const PARTY_TO_REQUEST = 'PARTY_TO_REQUEST';

/** Who in a request the checking staff member is (matched by person, not only by login). */
type PartyRelation = 'requester' | 'member' | 'resident';

/** 403: the staff member is the declarant, a listed member or lives in the unit; audited by the caller. */
class PartyToRequestError extends AppError {
  constructor(
    readonly relation: PartyRelation,
    readonly buildingId: string,
  ) {
    super(
      403,
      PARTY_TO_REQUEST,
      'Bạn có liên quan đến hồ sơ này nên không được kiểm hoặc duyệt',
      'Người khai, thành viên trong hồ sơ hoặc người đang cư trú ở căn này không xử lý hồ sơ (D-072).',
    );
    this.name = 'PartyToRequestError';
  }
}

interface RequestRow {
  id: string;
  unit_id: string;
  building_id: string;
  unit_code: string;
  requester_person_id: string;
  status: HouseholdStatus;
  created_by: string;
  created_at: Date;
  verified_by: string | null;
  verified_at: Date | null;
  decided_at: Date | null;
  reject_reason: string | null;
}

interface MemberRow {
  id: string;
  request_id: string;
  relation: HouseholdRelation;
  full_name: string;
  birth_date: string;
  gender: Gender;
  national_id: string;
  hometown: string;
  registration_type: RegistrationType;
  valid_from: string;
  valid_to: string | null;
  id_front_file_id: string | null;
  id_back_file_id: string | null;
  person_id: string | null;
  id_images_deleted_at: Date | null;
}

/** How the caller sees one request: staff, the declarant, or a member who only sees their own line. */
type Lens = 'staff' | 'requester' | 'member';

const conflict = (title: string, detail?: string, code = 'STATE_CONFLICT') =>
  new AppError(409, code, title, detail);

const invalid = (field: string, code: string, detail?: string) =>
  new AppError(422, 'VALIDATION', 'Dữ liệu không hợp lệ', detail, [{ field, code }]);

/** Full years between two `YYYY-MM-DD` days. */
export function ageOn(birth: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  return today.slice(5) < birth.slice(5) ? years - 1 : years;
}

const sameName = (a: string, b: string) =>
  a.normalize('NFC').trim().toLocaleLowerCase('vi') ===
  b.normalize('NFC').trim().toLocaleLowerCase('vi');

/**
 * RES / household declaration (D-171, P0-4 and P0-8). Only the resident whose relation to the unit is
 * `owner` and in force today declares the household. Customer care checks (`submitted` → `verified`),
 * the BQL head approves or rejects; approval creates or completes `person` rows and active
 * `residency` rows. Nobody checks or approves their own declaration and the checker never approves
 * (D-072, also CHECKed in the database). Citizen ids are returned masked; audit rows hold none.
 */
@Injectable()
export class HouseholdService {
  private readonly log = new Logger('household');

  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly files: FileAttachPort,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  /** The units the caller may declare a household for: empty for a member who is not the owner. */
  async myUnits(actor: Actor): Promise<HouseholdUnitListDto> {
    const personId = actor.personId;
    if (personId === undefined) return { items: [] };
    const today = this.clock.today();
    const rows = await this.tx.run((tx) =>
      this.ownerRelations(tx, personId, today)
        .innerJoin('unit', 'unit.id', 'residency.unit_id')
        .select(['unit.id as unit_id', 'unit.code as unit_code'])
        .distinct()
        .orderBy('unit.code')
        .execute(),
    );
    return {
      items: rows.map((r) => ({ unit_id: String(r.unit_id), unit_code: r.unit_code })),
    };
  }

  async create(
    actor: Actor,
    input: CreateHouseholdRequestDto,
    req: RequestInfo,
  ): Promise<HouseholdRequestDto> {
    const unit = await this.enforcer.authorizeObject(
      actor,
      'household_request.create',
      () => this.unitRef(input.unit_id),
      req.requestId,
    );
    const today = this.clock.today();
    this.checkMembers(input.members, today);
    const buildingId = unit.buildingId as string;
    try {
      const id = await this.tx.run(async (tx) => {
        const personId = actor.personId;
        const owner =
          personId !== undefined &&
          (await this.ownerRelations(tx, personId, today)
            .where('residency.unit_id', '=', input.unit_id)
            .select('residency.id')
            .executeTakeFirst()) !== undefined;
        if (personId === undefined || !owner) {
          throw new AppError(403, 'NOT_UNIT_OWNER', 'Chỉ chủ hộ được khai báo và sửa hồ sơ hộ');
        }
        if (req.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: req.idempotencyKey,
            userId: actor.userId,
            endpoint: normalizeEndpoint(req.method, req.url),
            requestHash: requestHash({ unit_id: input.unit_id, members: input.members }),
          });
          if (claim.kind === 'replay') return (claim.body as { id: string }).id;
        }
        await this.checkNationalIds(tx, personId, input.members);
        const created = await tx.db
          .insertInto('household_request')
          .values({
            unit_id: input.unit_id,
            building_id: buildingId,
            requester_person_id: personId,
            created_by: actor.userId,
            created_at: this.clock.now(),
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        const requestId = String(created.id);
        for (const m of input.members) {
          for (const fileId of [m.id_front_file_id, m.id_back_file_id]) {
            if (fileId === undefined || fileId === null) continue;
            await this.files.claim(tx, {
              fileId,
              callerId: actor.userId,
              purpose: 'identity_document',
              buildingId,
            });
          }
          await tx.db
            .insertInto('household_request_member')
            .values({
              request_id: requestId,
              relation: m.relation,
              full_name: m.full_name,
              birth_date: m.birth_date,
              gender: m.gender,
              national_id: m.national_id,
              hometown: m.hometown,
              registration_type: m.registration_type,
              valid_from: m.valid_from,
              valid_to: m.valid_to ?? null,
              id_front_file_id: m.id_front_file_id ?? null,
              id_back_file_id: m.id_back_file_id ?? null,
            })
            .execute();
        }
        await this.record(tx, actor, 'submit', requestId, buildingId, undefined, req, {
          unit_id: input.unit_id,
          status: 'submitted',
          member_count: input.members.length,
        });
        await this.events.publish(tx, 'HouseholdRequestChanged', {
          requestId,
          buildingId,
          requesterUserId: actor.userId,
          status: 'submitted',
          actorUserId: actor.userId,
        });
        if (req.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, req.idempotencyKey, 201, { id: requestId });
        }
        return requestId;
      });
      return this.view(id, 'requester', actor);
    } catch (err) {
      throw this.mapDbError(err);
    }
  }

  /** Staff see the requests of their buildings; a resident their own and the ones naming them. */
  async list(
    actor: Actor,
    query: ListHouseholdRequestsQuery,
    requestId?: string,
  ): Promise<HouseholdRequestPageDto> {
    const staff = await this.enforcer.scopeFor(actor, 'household_request.read');
    const all = staff.kind === 'all';
    const buildingIds = staff.kind === 'buildings' ? staff.ids : [];
    const asStaff = all || buildingIds.length > 0;
    if (!asStaff) await this.requireResidentReader(actor, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = this.select(tx)
        .orderBy('r.id', 'desc')
        .limit(limit + 1);
      if (!asStaff) {
        const personId = actor.personId;
        q = q.where((eb) =>
          eb.or([
            eb('r.created_by', '=', actor.userId),
            ...(personId === undefined
              ? []
              : [
                  eb.exists(
                    eb
                      .selectFrom('household_request_member as mine')
                      .select('mine.id')
                      .whereRef('mine.request_id', '=', 'r.id')
                      .where('mine.person_id', '=', personId),
                  ),
                ]),
          ]),
        );
      } else if (!all) {
        q = q.where('r.building_id', 'in', buildingIds);
      }
      if (query.status !== undefined) q = q.where('r.status', '=', query.status);
      if (after !== undefined) q = q.where('r.id', '<', after);
      const rows = (await q.execute()) as unknown as RequestRow[];
      const page = rows.slice(0, limit);
      const members = await this.members(
        tx,
        page.map((r) => String(r.id)),
      );
      const last = page.at(-1);
      return {
        items: page.map((row) =>
          this.present(
            actor,
            row,
            members.get(String(row.id)) ?? [],
            asStaff ? 'staff' : this.lensOf(actor, row),
          ),
        ),
        next_cursor: rows.length > limit && last ? encodeCursor(String(last.id)) : null,
      };
    });
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<HouseholdRequestDto> {
    const staff = await this.enforcer.scopeFor(actor, 'household_request.read');
    const asStaff = staff.kind === 'all' || (staff.kind === 'buildings' && staff.ids.length > 0);
    if (!asStaff) await this.requireResidentReader(actor, requestId);
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      const row = await this.find(tx, id);
      if (!row) throw notFound();
      const members = (await this.members(tx, [id])).get(id) ?? [];
      if (asStaff) {
        const inScope =
          staff.kind === 'all' ||
          (staff.kind === 'buildings' && staff.ids.includes(String(row.building_id)));
        if (!inScope) throw notFound();
        return this.present(actor, row, members, 'staff');
      }
      const mine =
        String(row.created_by) === actor.userId ||
        members.some((m) => m.person_id !== null && String(m.person_id) === actor.personId);
      if (!mine) throw notFound();
      return this.present(actor, row, members, this.lensOf(actor, row));
    });
  }

  async verify(actor: Actor, id: string, req: RequestInfo): Promise<HouseholdRequestDto> {
    await this.authorizeOn(actor, 'household_request.verify', id, req);
    await this.transition(actor, id, 'verify', req, async (tx, row) => {
      if (row.status !== 'submitted') throw conflict('Hồ sơ không ở trạng thái chờ kiểm');
      if (String(row.created_by) === actor.userId) throw new SeparationOfDutiesError();
      await tx.db
        .updateTable('household_request')
        .set({ status: 'verified', verified_by: actor.userId, verified_at: this.clock.now() })
        .where('id', '=', id)
        .execute();
      return 'verified';
    });
    return this.view(id, 'staff', actor);
  }

  async approve(actor: Actor, id: string, req: RequestInfo): Promise<HouseholdRequestDto> {
    await this.authorizeOn(actor, 'household_request.approve', id, req);
    try {
      await this.transition(actor, id, 'approve', req, async (tx, row) => {
        if (row.status !== 'verified') {
          throw conflict('Chỉ duyệt hồ sơ đã được CSKH kiểm');
        }
        if (String(row.created_by) === actor.userId || String(row.verified_by) === actor.userId) {
          throw new SeparationOfDutiesError();
        }
        await this.apply(tx, actor, row, req);
        await tx.db
          .updateTable('household_request')
          .set({ status: 'approved', decided_by: actor.userId, decided_at: this.clock.now() })
          .where('id', '=', id)
          .execute();
        return 'approved';
      });
    } catch (err) {
      throw this.mapDbError(err);
    }
    return this.view(id, 'staff', actor);
  }

  /** Customer care sends back a submitted request; the BQL head refuses a checked one. */
  async reject(
    actor: Actor,
    id: string,
    reason: string | undefined,
    req: RequestInfo,
  ): Promise<HouseholdRequestDto> {
    const ref = await this.authorizeOn(actor, 'household_request.reject', id, req);
    const why = reason?.trim();
    if (!why) {
      throw new AppError(422, 'REASON_REQUIRED', 'Cần nhập lý do từ chối', undefined, [
        { field: 'reason', code: 'REQUIRED' },
      ]);
    }
    await this.transition(
      actor,
      id,
      'reject',
      req,
      async (tx, row) => {
        if (row.status !== 'submitted' && row.status !== 'verified') {
          throw conflict('Hồ sơ đã được quyết định');
        }
        // The step decides who may refuse: the checker at "submitted", the approver afterwards.
        const step =
          row.status === 'submitted' ? 'household_request.verify' : 'household_request.approve';
        await this.enforcer.authorizeObject(actor, step, async () => ref, req.requestId);
        if (String(row.created_by) === actor.userId) throw new SeparationOfDutiesError();
        await tx.db
          .updateTable('household_request')
          .set({
            status: 'rejected',
            reject_reason: why,
            decided_by: actor.userId,
            decided_at: this.clock.now(),
          })
          .where('id', '=', id)
          .execute();
        // The row, the reason and the audit stay; the citizen id images go after the retention period.
        const images = ((await this.members(tx, [id])).get(id) ?? []).flatMap((m) =>
          [m.id_front_file_id, m.id_back_file_id].filter((f): f is string => f !== null),
        );
        await this.files.scheduleExpiry(tx, {
          fileIds: images,
          days: REJECTED_IMAGE_RETENTION_DAYS,
        });
        return 'rejected';
      },
      why,
    );
    return this.view(id, 'staff', actor);
  }

  /** Building scope of the stored request; a missing one and one outside the scope are the same 404. */
  private authorizeOn(
    actor: Actor,
    action: string,
    id: string,
    req: RequestInfo,
  ): Promise<Resource> {
    return this.enforcer.authorizeObject(
      actor,
      action,
      async (): Promise<Resource | undefined> => {
        if (!ID.test(id)) return undefined;
        const row = await this.tx.run((tx) => this.find(tx, id));
        return (
          row && {
            type: OBJECT,
            id,
            buildingId: String(row.building_id),
            unitId: String(row.unit_id),
          }
        );
      },
      req.requestId,
    );
  }

  /** One locked state change: idempotency, the change itself, audit and the event. */
  private async transition(
    actor: Actor,
    id: string,
    verb: 'verify' | 'approve' | 'reject',
    req: RequestInfo,
    change: (tx: TxContext, row: RequestRow) => Promise<HouseholdStatus>,
    reason?: string,
  ): Promise<void> {
    try {
      await this.runTransition(actor, id, verb, req, change, reason);
    } catch (err) {
      // The refusal rolled the transaction back, so its audit row is written on its own.
      if (err instanceof PartyToRequestError) await this.auditParty(actor, id, verb, req, err);
      throw err;
    }
  }

  private async auditParty(
    actor: Actor,
    id: string,
    verb: string,
    req: RequestInfo,
    err: PartyToRequestError,
  ): Promise<void> {
    try {
      await this.tx.run((tx) =>
        this.audit.record(tx, {
          actorUserId: actor.userId,
          action: `${OBJECT}.party_denied`,
          objectType: OBJECT,
          objectId: id,
          buildingId: err.buildingId,
          after: { attempted: verb, relation: err.relation },
          correlationId: req.requestId,
        }),
      );
    } catch (auditErr) {
      // A broken audit write must not turn the refusal into a 500.
      this.log.error(`${OBJECT}.party_denied audit failed: ${(auditErr as Error).message}`);
    }
  }

  private async runTransition(
    actor: Actor,
    id: string,
    verb: 'verify' | 'approve' | 'reject',
    req: RequestInfo,
    change: (tx: TxContext, row: RequestRow) => Promise<HouseholdStatus>,
    reason?: string,
  ): Promise<void> {
    await this.tx.run(async (tx) => {
      if (req.idempotencyKey !== undefined) {
        const claim = await this.idempotency.claim(tx, {
          key: req.idempotencyKey,
          userId: actor.userId,
          endpoint: normalizeEndpoint(req.method, req.url),
          requestHash: requestHash({ verb, reason: reason ?? null }),
        });
        if (claim.kind === 'replay') return;
      }
      await tx.db
        .selectFrom('household_request')
        .select('id')
        .where('id', '=', id)
        .forUpdate()
        .execute();
      const row = await this.find(tx, id);
      if (!row) throw notFound();
      await this.assertNotParty(tx, actor, row);
      const status = await change(tx, row);
      await this.record(
        tx,
        actor,
        verb,
        id,
        String(row.building_id),
        { status: row.status },
        req,
        { status },
        reason,
      );
      await this.events.publish(tx, 'HouseholdRequestChanged', {
        requestId: id,
        buildingId: String(row.building_id),
        requesterUserId: String(row.created_by),
        status,
        actorUserId: actor.userId,
      });
      if (req.idempotencyKey !== undefined) {
        await this.idempotency.complete(tx, req.idempotencyKey, 200, { id });
      }
    });
  }

  /**
   * Customer care and the BQL head never handle a request they are part of. Compared by person: the
   * declarant, a listed member (by person once approved, by citizen id before) and anyone with a
   * pending or active relation to the unit (D-072). Limit: one login per person (`user_account.person_id` is
   * UNIQUE), so a staff member who also holds a separate resident account has two persons and is caught
   * only through a citizen id on both; documented as a residual risk (D-174).
   */
  private async assertNotParty(tx: TxContext, actor: Actor, row: RequestRow): Promise<void> {
    const personId = actor.personId;
    if (personId === undefined) return;
    const relation = await this.partyRelation(tx, personId, row);
    if (relation !== null) throw new PartyToRequestError(relation, String(row.building_id));
  }

  private async partyRelation(
    tx: TxContext,
    personId: string,
    row: RequestRow,
  ): Promise<PartyRelation | null> {
    if (String(row.requester_person_id) === personId) return 'requester';
    const own = await tx.db
      .selectFrom('person')
      .select('national_id')
      .where('id', '=', personId)
      .executeTakeFirst();
    const members = (await this.members(tx, [String(row.id)])).get(String(row.id)) ?? [];
    const nationalId = own?.national_id ?? null;
    if (
      members.some(
        (m) =>
          (m.person_id !== null && String(m.person_id) === personId) ||
          (nationalId !== null && m.national_id === nationalId),
      )
    ) {
      return 'member';
    }
    const today = this.clock.today();
    const lives = await tx.db
      .selectFrom('residency')
      .select('id')
      .where('person_id', '=', personId)
      .where('unit_id', '=', String(row.unit_id))
      .where('status', 'in', ['pending', 'active'])
      .where((eb) =>
        eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', sql<Date>`${today}::date`)]),
      )
      .executeTakeFirst();
    return lives ? 'resident' : null;
  }

  /** Turns an approved declaration into persons and active relations. */
  private async apply(
    tx: TxContext,
    actor: Actor,
    request: RequestRow,
    req: RequestInfo,
  ): Promise<void> {
    const unitId = String(request.unit_id);
    const buildingId = String(request.building_id);
    const today = this.clock.today();
    // Same lock order as ResidencyService: the unit row serialises changes to its relations.
    await tx.db.selectFrom('unit').select('id').where('id', '=', unitId).forUpdate().execute();
    const members = (await this.members(tx, [String(request.id)])).get(String(request.id)) ?? [];
    for (const m of members) {
      const personId = await this.upsertPerson(tx, actor, request, m, req);
      let residencyId: string | null = null;
      if (m.relation !== 'self') {
        const existing = await tx.db
          .selectFrom('residency')
          .select('id')
          .where('person_id', '=', personId)
          .where('unit_id', '=', unitId)
          .where('status', 'in', ['pending', 'active'])
          .where((eb) =>
            eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', sql<Date>`${today}::date`)]),
          )
          .executeTakeFirst();
        if (existing) {
          residencyId = String(existing.id);
        } else {
          const type = m.relation === 'tenant' ? 'tenant' : 'cohabitant';
          const inserted = await tx.db
            .insertInto('residency')
            .values({
              person_id: personId,
              unit_id: unitId,
              building_id: buildingId,
              type,
              status: 'active',
              valid_from: m.valid_from,
              valid_to: m.valid_to,
              created_by: String(request.created_by),
              approved_by: actor.userId,
              approved_at: this.clock.now(),
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          residencyId = String(inserted.id);
          await this.audit.record(tx, {
            actorUserId: actor.userId,
            action: 'residency.create',
            objectType: 'residency',
            objectId: residencyId,
            buildingId,
            after: {
              person_id: personId,
              unit_id: unitId,
              type,
              status: 'active',
              household_request_id: String(request.id),
            },
            correlationId: req.requestId,
          });
        }
      }
      await tx.db
        .updateTable('household_request_member')
        .set({ person_id: personId, residency_id: residencyId })
        .where('id', '=', m.id)
        .execute();
    }
  }

  /**
   * `self` completes the declarant's own person. Another member is matched by citizen id: the name and
   * birth date on file must agree (else 409, staff sort it out), and only empty columns are filled.
   */
  private async upsertPerson(
    tx: TxContext,
    actor: Actor,
    request: RequestRow,
    m: MemberRow,
    req: RequestInfo,
  ): Promise<string> {
    const profile = {
      birth_date: m.birth_date,
      gender: m.gender,
      national_id: m.national_id,
      hometown: m.hometown,
    };
    if (m.relation === 'self') {
      const id = String(request.requester_person_id);
      const before = await tx.db
        .selectFrom('person')
        .select([
          'full_name',
          'gender',
          'hometown',
          'national_id',
          dateText('birth_date').as('birth_date'),
        ])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (
        (before.national_id !== null && before.national_id !== m.national_id) ||
        (before.birth_date !== null && before.birth_date !== m.birth_date)
      ) {
        throw conflict(
          'Thông tin chủ hộ khác hồ sơ cá nhân đã có',
          'Từ chối hồ sơ kèm lý do để chủ hộ kiểm tra lại, hoặc sửa hồ sơ cá nhân trước.',
          'NATIONAL_ID_MISMATCH',
        );
      }
      // Only empty columns are filled; the name on file is changed through the person screen.
      const filled = {
        birth_date: before.birth_date ?? m.birth_date,
        gender: before.gender ?? m.gender,
        hometown: before.hometown ?? m.hometown,
        national_id: before.national_id ?? m.national_id,
      };
      await tx.db.updateTable('person').set(filled).where('id', '=', id).execute();
      await this.recordPerson(tx, actor, req, 'person.update', id, before, filled);
      return id;
    }
    const found = await tx.db
      .selectFrom('person')
      .select(['id', 'full_name', 'gender', 'hometown', dateText('birth_date').as('birth_date')])
      .where('national_id', '=', m.national_id)
      .forUpdate()
      .executeTakeFirst();
    if (!found) {
      const created = await tx.db
        .insertInto('person')
        .values({ full_name: m.full_name, ...profile, created_by: String(request.created_by) })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.recordPerson(tx, actor, req, 'person.create', String(created.id), undefined, {
        full_name: m.full_name,
        ...profile,
      });
      return String(created.id);
    }
    if (
      !sameName(found.full_name, m.full_name) ||
      (found.birth_date !== null && found.birth_date !== m.birth_date)
    ) {
      throw conflict(
        'Số CCCD đã thuộc một hồ sơ khác họ tên hoặc ngày sinh',
        'Từ chối hồ sơ kèm lý do để cư dân kiểm tra lại số CCCD.',
        'NATIONAL_ID_MISMATCH',
      );
    }
    const filled = {
      birth_date: found.birth_date ?? m.birth_date,
      gender: found.gender ?? m.gender,
      hometown: found.hometown ?? m.hometown,
    };
    await tx.db.updateTable('person').set(filled).where('id', '=', found.id).execute();
    await this.recordPerson(
      tx,
      actor,
      req,
      'person.update',
      String(found.id),
      { birth_date: found.birth_date, gender: found.gender, hometown: found.hometown },
      filled,
    );
    return String(found.id);
  }

  /** Same audit shape as the person service: personal fields keep only that they changed. */
  private recordPerson(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    action: 'person.create' | 'person.update',
    id: string,
    before: Record<string, unknown> | undefined,
    after: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorUserId: actor.userId,
      action,
      objectType: 'person',
      objectId: id,
      before,
      after,
      pii: ['full_name', 'birth_date', 'gender', 'national_id', 'hometown'],
      correlationId: req.requestId,
    });
  }

  private checkMembers(members: readonly HouseholdMemberInput[], today: string): void {
    const seen = new Set<string>();
    const fileIds = new Set<string>();
    let self = 0;
    members.forEach((m, i) => {
      const at = (field: string) => `members.${i}.${field}`;
      for (const field of ['birth_date', 'valid_from'] as const) {
        if (!isRealDate(m[field])) throw badField(at(field), 'invalid');
      }
      if (m.birth_date > today || m.birth_date < '1900-01-01') {
        throw invalid(at('birth_date'), 'OUT_OF_RANGE', 'Ngày sinh không hợp lệ');
      }
      if (m.valid_to !== undefined && m.valid_to !== null) {
        if (!isRealDate(m.valid_to)) throw badField(at('valid_to'), 'invalid');
        if (m.valid_to < m.valid_from) throw invalid(at('valid_to'), 'BEFORE_VALID_FROM');
        if (m.valid_to < today) throw invalid(at('valid_to'), 'IN_THE_PAST');
      } else if (m.registration_type === 'temporary') {
        throw invalid(at('valid_to'), 'REQUIRED', 'Tạm trú cần ngày kết thúc');
      }
      if (seen.has(m.national_id)) {
        throw invalid(at('national_id'), 'DUPLICATE', 'Hai thành viên trùng số CCCD');
      }
      seen.add(m.national_id);
      if (m.relation === 'self') self += 1;
      const images = [m.id_front_file_id, m.id_back_file_id].filter(
        (f): f is string => f !== undefined && f !== null,
      );
      if (ageOn(m.birth_date, today) >= ID_CARD_AGE && images.length < 2) {
        throw invalid(at('id_front_file_id'), 'REQUIRED', 'Người từ 14 tuổi cần ảnh CCCD hai mặt');
      }
      for (const fileId of images) {
        if (fileIds.has(fileId)) throw invalid(at('id_front_file_id'), 'DUPLICATE');
        fileIds.add(fileId);
      }
    });
    if (self > 1) throw invalid('members', 'DUPLICATE_SELF', 'Chỉ một dòng là chủ hộ');
  }

  /**
   * Compares only with the declarant's own record, so a resident cannot probe whether another person's
   * citizen id exists. A clash with someone else is found at approval (staff, 409), not here.
   */
  private async checkNationalIds(
    tx: TxContext,
    requesterPersonId: string,
    members: readonly HouseholdMemberInput[],
  ): Promise<void> {
    const own = await tx.db
      .selectFrom('person')
      .select('national_id')
      .where('id', '=', requesterPersonId)
      .executeTakeFirst();
    const ownId = own?.national_id ?? null;
    for (const [i, m] of members.entries()) {
      const isOwn = ownId !== null && m.national_id === ownId;
      if (m.relation === 'self' ? ownId !== null && !isOwn : isOwn) {
        throw invalid(`members.${i}.national_id`, 'TAKEN', 'Số CCCD không khớp hồ sơ của bạn');
      }
    }
  }

  private ownerRelations(tx: TxContext, personId: string, today: string) {
    return tx.db
      .selectFrom('residency')
      .where('residency.person_id', '=', personId)
      .where('residency.type', '=', 'owner')
      .where('residency.status', '=', 'active')
      .where('residency.valid_from', '<=', sql<Date>`${today}::date`)
      .where((eb) =>
        eb.or([
          eb('residency.valid_to', 'is', null),
          eb('residency.valid_to', '>=', sql<Date>`${today}::date`),
        ]),
      );
  }

  private async requireResidentReader(actor: Actor, requestId?: string): Promise<void> {
    if (!(await this.enforcer.actsAsResident(actor))) {
      await this.enforcer.authorizeAction(actor, 'household_request.read', requestId);
    } else {
      await this.enforcer.authorizeAction(actor, 'household_request.read_own', requestId);
    }
  }

  private lensOf(actor: Actor, row: RequestRow): Lens {
    return String(row.created_by) === actor.userId ? 'requester' : 'member';
  }

  private select(tx: TxContext) {
    return tx.db
      .selectFrom('household_request as r')
      .innerJoin('unit', 'unit.id', 'r.unit_id')
      .select([
        'r.id',
        'r.unit_id',
        'r.building_id',
        'unit.code as unit_code',
        'r.requester_person_id',
        'r.status',
        'r.created_by',
        'r.created_at',
        'r.verified_by',
        'r.verified_at',
        'r.decided_at',
        'r.reject_reason',
      ]);
  }

  private async find(tx: TxContext, id: string): Promise<RequestRow | undefined> {
    return (await this.select(tx).where('r.id', '=', id).executeTakeFirst()) as unknown as
      RequestRow | undefined;
  }

  private async members(tx: TxContext, ids: string[]): Promise<Map<string, MemberRow[]>> {
    const out = new Map<string, MemberRow[]>();
    if (ids.length === 0) return out;
    const rows = (await tx.db
      .selectFrom('household_request_member')
      .select([
        'id',
        'request_id',
        'relation',
        'full_name',
        dateText('birth_date').as('birth_date'),
        'gender',
        'national_id',
        'hometown',
        'registration_type',
        dateText('valid_from').as('valid_from'),
        dateText('valid_to').as('valid_to'),
        'id_front_file_id',
        'id_back_file_id',
        'person_id',
        'id_images_deleted_at',
      ])
      .where('request_id', 'in', ids)
      .orderBy('id')
      .execute()) as unknown as MemberRow[];
    for (const row of rows) {
      const key = String(row.request_id);
      out.set(key, [...(out.get(key) ?? []), row]);
    }
    return out;
  }

  private async view(id: string, lens: Lens, actor: Actor): Promise<HouseholdRequestDto> {
    return this.tx.run(async (tx) => {
      const row = await this.find(tx, id);
      if (!row) throw notFound();
      return this.present(actor, row, (await this.members(tx, [id])).get(id) ?? [], lens);
    });
  }

  private present(
    actor: Actor,
    row: RequestRow,
    members: MemberRow[],
    lens: Lens,
  ): HouseholdRequestDto {
    const visible =
      lens === 'member'
        ? members.filter((m) => m.person_id !== null && String(m.person_id) === actor.personId)
        : members;
    return {
      id: String(row.id),
      unit_id: String(row.unit_id),
      unit_code: row.unit_code,
      building_id: String(row.building_id),
      status: row.status,
      created_at: row.created_at.toISOString(),
      verified_at: row.verified_at?.toISOString() ?? null,
      decided_at: row.decided_at?.toISOString() ?? null,
      reject_reason: lens === 'member' ? null : row.reject_reason,
      members: visible.map((m): HouseholdMemberDto => {
        // Once the retention period removed the images the ids stay in the row but lead nowhere.
        const gone = m.id_images_deleted_at !== null;
        const front = m.id_front_file_id === null || gone ? null : String(m.id_front_file_id);
        const back = m.id_back_file_id === null || gone ? null : String(m.id_back_file_id);
        return {
          id: String(m.id),
          relation: m.relation,
          full_name: m.full_name,
          birth_date: m.birth_date,
          gender: m.gender,
          national_id_masked:
            presentPii(['RESIDENT'], 'national_id', m.national_id, { self: true }) ?? '***',
          hometown: m.hometown,
          registration_type: m.registration_type,
          valid_from: m.valid_from,
          valid_to: m.valid_to,
          has_id_images: front !== null || back !== null,
          id_images_deleted_at: m.id_images_deleted_at?.toISOString() ?? null,
          id_front_file_id: lens === 'staff' ? front : null,
          id_back_file_id: lens === 'staff' ? back : null,
        };
      }),
    };
  }

  private async unitRef(id: string): Promise<Resource | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run(({ db }) =>
      db.selectFrom('unit').select(['id', 'building_id']).where('id', '=', id).executeTakeFirst(),
    );
    return (
      row && {
        type: 'unit',
        id: String(row.id),
        buildingId: String(row.building_id),
        unitId: String(row.id),
      }
    );
  }

  /** Never a name, date of birth or citizen id: ids, states and counts only. */
  private record(
    tx: TxContext,
    actor: Actor,
    verb: string,
    id: string,
    buildingId: string,
    before: Record<string, unknown> | undefined,
    req: RequestInfo,
    after: Record<string, unknown>,
    reason?: string,
  ): Promise<void> {
    return this.audit.record(tx, {
      actorUserId: actor.userId,
      action: `${OBJECT}.${verb}`,
      objectType: OBJECT,
      objectId: id,
      buildingId,
      before,
      after,
      reason,
      correlationId: req.requestId,
    });
  }

  private mapDbError(err: unknown): unknown {
    if (pgCode(err) !== '23505') return err;
    const constraint = (err as { constraint?: string }).constraint ?? '';
    if (constraint === 'household_request_open_key') {
      return conflict('Căn này đang có một hồ sơ khai báo chờ xử lý');
    }
    if (constraint === 'person_national_id_key') {
      return conflict('Số CCCD đã thuộc hồ sơ khác', undefined, 'NATIONAL_ID_MISMATCH');
    }
    if (constraint === 'household_member_front_key' || constraint === 'household_member_back_key') {
      return notFound(); // a file already attached to another declaration
    }
    return conflict('Dữ liệu trùng với bản ghi đã có');
  }
}
