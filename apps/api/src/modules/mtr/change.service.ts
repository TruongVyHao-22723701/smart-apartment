import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer } from '../../auth';
import { ProjectReader, UnitAreaReader } from '../res';
import {
  ApprovalPort,
  AuditService,
  Clock,
  IdempotencyService,
  MasterDataChangeService,
  type MasterDataChange,
  SeparationOfDutiesError,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import {
  type ApproveMeterChangeDto,
  type ListMeterChangesQuery,
  type MeterChangeDto,
  type MeterChangeListDto,
  type RequestMeterChangeDto,
} from './change.dto';
import {
  badField,
  conflict,
  decodeCursor,
  DEFAULT_LIMIT,
  encodeCursor,
  ID,
  notFound,
  type RequestInfo,
  UNIT_KIND,
} from './mtr.common';

const SUBJECT = 'meter_change';
const A = { request: 'meter.request', read: 'meter.change_read', approve: 'meter.approve' };
const view = (c: MasterDataChange): MeterChangeDto => ({
  id: c.id,
  meter_id: c.objectId,
  building_id: c.buildingId,
  action: c.action,
  proposed: c.proposed,
  status: c.status,
  requested_by: c.requestedBy,
  created_at: c.createdAt.toISOString(),
});

/** FR-MTR-05 / AF-021: platform stores requests; MTR alone applies approved meter changes. */
@Injectable()
export class MeterChangeService {
  constructor(
    private readonly tx: TxRunner,
    private readonly policy: PolicyEnforcer,
    private readonly changes: MasterDataChangeService,
    private readonly approvals: ApprovalPort,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly clock: Clock,
    private readonly projects: ProjectReader,
    private readonly units: UnitAreaReader,
  ) {}

  private load(tx: TxContext, id: string, lock = false) {
    let q = tx.db.selectFrom('meter').selectAll().where('id', '=', id);
    if (lock) q = q.forUpdate();
    return q.executeTakeFirst();
  }

  private async once<T>(
    tx: TxContext,
    actor: Actor,
    req: RequestInfo,
    input: unknown,
    status: number,
    work: () => Promise<T>,
  ): Promise<T> {
    if (req.idempotencyKey !== undefined) {
      const claim = await this.idempotency.claim(tx, {
        key: req.idempotencyKey,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash(input),
      });
      if (claim.kind === 'replay') return claim.body as T;
    }
    const result = await work();
    if (req.idempotencyKey !== undefined)
      await this.idempotency.complete(tx, req.idempotencyKey, status, result);
    return result;
  }

  async request(
    actor: Actor,
    input: RequestMeterChangeDto,
    req: RequestInfo,
  ): Promise<MeterChangeDto> {
    await this.policy.authorizeAction(actor, A.request, req.requestId);
    let buildingId: string;
    let meterId: string | null = null;
    const proposed: Record<string, unknown> = {};
    if (input.action === 'create') {
      if (input.building_id === undefined) throw badField('building_id', 'required');
      if (input.kind === undefined) throw badField('kind', 'required');
      if (input.meter_id !== undefined) throw badField('meter_id', 'not_allowed');
      if (input.kind === UNIT_KIND && input.unit_id === undefined)
        throw badField('unit_id', 'required');
      if (input.kind !== UNIT_KIND && input.unit_id !== undefined)
        throw badField('unit_id', 'not_allowed');
      buildingId = input.building_id;
      Object.assign(proposed, {
        kind: input.kind,
        unit_id: input.unit_id ?? null,
        serial_no: input.serial_no ?? null,
        digits: input.digits ?? 6,
      });
    } else {
      if (input.meter_id === undefined) throw badField('meter_id', 'required');
      const meter = await this.tx.run((tx) => this.load(tx, input.meter_id!));
      if (!meter) throw notFound();
      buildingId = meter.building_id;
      meterId = meter.id;
      await this.policy.authorize(
        actor,
        A.request,
        { type: 'meter', id: meter.id, buildingId },
        req.requestId,
      );
      // Scope anchors cannot be reassigned: historical readings must keep their original unit/kind.
      for (const field of ['building_id', 'kind', 'unit_id'] as const)
        if (input[field] !== undefined) throw badField(field, 'immutable');
      if (input.action === 'update') {
        if (input.serial_no === undefined && input.digits === undefined)
          throw badField('serial_no', 'nothing_to_change');
        if (input.serial_no !== undefined) proposed.serial_no = input.serial_no;
        if (input.digits !== undefined) proposed.digits = input.digits;
      } else if (input.serial_no !== undefined || input.digits !== undefined)
        throw badField('action', 'unexpected_fields');
    }
    await this.policy.authorize(
      actor,
      A.request,
      { type: 'meter', id: meterId ?? '0', buildingId },
      req.requestId,
    );
    return this.tx.run((tx) =>
      this.once(tx, actor, req, input, 201, async () => {
        if (!(await this.projects.projectOfBuilding(tx, buildingId))) throw notFound();
        if (input.action === 'create' && input.unit_id !== undefined) {
          const unit = await this.units.get(tx, input.unit_id);
          if (unit?.buildingId !== buildingId) throw notFound();
        }
        if (meterId !== null && !(await this.load(tx, meterId, true))?.active)
          throw conflict('METER_ENDED', 'Đồng hồ đã ngừng hiệu lực');
        const change = await this.changes.create(tx, {
          objectType: 'meter',
          objectId: meterId,
          buildingId,
          action: input.action,
          proposed,
          requestedBy: actor.userId,
        });
        await this.approvals.create(tx, {
          subjectType: SUBJECT,
          subjectId: change.id,
          buildingId,
          stepRole: 'BQL_HEAD',
          requestedBy: actor.userId,
        });
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: `${SUBJECT}.request`,
          objectType: SUBJECT,
          objectId: change.id,
          buildingId,
          after: { action: input.action, meter_id: meterId },
          correlationId: req.requestId,
        });
        return view(change);
      }),
    );
  }

  async list(
    actor: Actor,
    query: ListMeterChangesQuery,
    requestId?: string,
  ): Promise<MeterChangeListDto> {
    await this.policy.authorizeAction(actor, A.read, requestId);
    const readScope = await this.policy.scopeFor(actor, A.read);
    const approveScope = await this.policy.scopeFor(actor, A.approve);
    const readable =
      readScope.kind === 'all' ? undefined : readScope.kind === 'buildings' ? readScope.ids : [];
    const approvable =
      approveScope.kind === 'all'
        ? readable
        : approveScope.kind === 'buildings'
          ? approveScope.ids.filter((id) => readable === undefined || readable.includes(id))
          : [];
    const limit = query.limit ?? DEFAULT_LIMIT;
    const afterId = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      const own = await this.changes.list(tx, {
        objectType: 'meter',
        requestedBy: actor.userId,
        buildingIds: readable,
        status: query.status,
        afterId,
        limit: limit + 1,
      });
      const pending =
        query.status === undefined || query.status === 'pending'
          ? await this.changes.list(tx, {
              objectType: 'meter',
              buildingIds: approvable,
              status: 'pending',
              afterId,
              limit: limit + 1,
            })
          : [];
      const rows = [...new Map([...own, ...pending].map((c) => [c.id, c])).values()].sort((a, b) =>
        BigInt(a.id) > BigInt(b.id) ? -1 : 1,
      );
      const page = rows.slice(0, limit);
      return {
        items: page.map(view),
        next_cursor: rows.length > limit ? encodeCursor(page.at(-1)!.id) : null,
      };
    });
  }

  async approve(
    actor: Actor,
    id: string,
    input: ApproveMeterChangeDto,
    req: RequestInfo,
  ): Promise<MeterChangeDto> {
    await this.policy.authorizeObject(
      actor,
      A.approve,
      async () => {
        if (!ID.test(id)) return undefined;
        const c = await this.tx.run((tx) => this.changes.get(tx, id, 'meter'));
        return c && { type: SUBJECT, id: c.id, buildingId: c.buildingId };
      },
      req.requestId,
    );
    return this.tx.run((tx) =>
      this.once(tx, actor, req, { id, ...input }, 200, async () => {
        const c = await this.changes.get(tx, id, 'meter', true);
        if (!c) throw notFound();
        if (c.status !== 'pending')
          throw conflict('CHANGE_NOT_PENDING', 'Đề nghị không còn chờ duyệt');
        // Always on for this workflow, even if the general separation flag is off (user 10/11).
        if (c.requestedBy === actor.userId) throw new SeparationOfDutiesError();
        const step = (
          await this.approvals.listForSubject(tx, { subjectType: SUBJECT, subjectId: c.id })
        ).find((s) => s.step === 1 && s.status === 'pending');
        if (!step) throw conflict('APPROVAL_NOT_PENDING', 'Không có bước duyệt đang chờ');
        const roles = actor.assignments
          .filter((a) => a.scope === 'global' || a.buildingId === c.buildingId)
          .map((a) => a.role);
        const result = await this.approvals.decide(tx, {
          approvalId: step.id,
          decision: 'approved',
          actor: { userId: actor.userId, roles },
          reason: input.reason,
        });
        // D-077: BQL alone approves catalogues; no meter.approve_bqt action exists.
        if (!result.chainApproved)
          await this.approvals.cancelPending(
            tx,
            { subjectType: SUBJECT, subjectId: c.id },
            { userId: actor.userId, reason: 'Danh mục đồng hồ do Trưởng/phó BQL duyệt theo D-077' },
          );
        const meterId = await this.apply(tx, c);
        await this.changes.setStatus(tx, c.id, 'approved', meterId);
        await this.audit.record(tx, {
          actorUserId: actor.userId,
          action: `${SUBJECT}.approve`,
          objectType: SUBJECT,
          objectId: c.id,
          buildingId: c.buildingId,
          after: { action: c.action, meter_id: meterId },
          correlationId: req.requestId,
        });
        return view({ ...c, objectId: meterId, status: 'approved' });
      }),
    );
  }

  private async apply(tx: TxContext, c: MasterDataChange): Promise<string> {
    const p = c.proposed as {
      kind: keyof { master: true; unit: true };
      unit_id: string | null;
      serial_no?: string | null;
      digits?: number;
    };
    if (c.action === 'create') {
      if (p.unit_id !== null && (await this.units.get(tx, p.unit_id))?.buildingId !== c.buildingId)
        throw notFound();
      const row = await tx.db
        .insertInto('meter')
        .values({
          building_id: c.buildingId,
          unit_id: p.unit_id,
          kind: p.kind,
          serial_no: p.serial_no ?? null,
          digits: p.digits ?? 6,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return row.id;
    }
    const meter = await this.load(tx, c.objectId!, true);
    if (!meter?.active) throw conflict('METER_ENDED', 'Đồng hồ đã ngừng hiệu lực');
    await tx.db
      .updateTable('meter')
      .set(
        c.action === 'end'
          ? { active: false, ended_on: this.clock.today() }
          : {
              ...(p.serial_no === undefined ? {} : { serial_no: p.serial_no }),
              ...(p.digits === undefined ? {} : { digits: p.digits }),
            },
      )
      .where('id', '=', meter.id)
      .execute();
    return meter.id;
  }
}
