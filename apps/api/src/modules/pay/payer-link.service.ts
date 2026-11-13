import { Injectable } from '@nestjs/common';
import { type Actor, PolicyEnforcer, type Resource } from '../../auth';
import { FileAttachPort } from '../../files';
import {
  ApprovalPort,
  AuditService,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../../platform';
import { ResidencyHistoryReader } from '../res';
import {
  DEFAULT_LIMIT,
  ID,
  type RequestInfo,
  badField,
  conflict,
  dateText,
  decodeCursor,
  encodeCursor,
  notFound,
  pgConstraint,
  unprocessable,
} from './pay.common';
import type {
  CreatePayerLinkDto,
  ListPayerLinksQuery,
  PayerLinkDto,
  PayerLinkListDto,
  VerifyPayerLinkDto,
} from './payer-link.dto';

export const PAYER_LINK_SUBJECT = 'payment_payer_link';
/** Verification is decided by the head/deputy of the management board (FR-RES-16, D-070). */
export const PAYER_LINK_APPROVER_ROLE = 'BQL_HEAD';

export const PL = {
  request: 'payment.payer_link_request',
  read: 'payment.payer_link_read',
  verify: 'payment.payer_verify',
} as const;

type LinkRow = {
  id: string;
  txn_id: string;
  person_id: string;
  evidence_file_id: string;
  method: string;
  status: string;
  requested_by: string;
  created_at: Date;
  building_id: string;
  unit_id: string | null;
  receipt_no: string;
  amount_vnd: string;
  received_date: string;
};

type Scoped = Resource & { buildingId: string };

const rolesIn = (actor: Actor, buildingId: string): string[] => [
  ...new Set(
    actor.assignments
      .filter((a) => a.scope === 'global' || a.buildingId === buildingId)
      .map((a) => a.role as string),
  ),
];

/**
 * Payer links (FR-RES-16, FR-AUTH-04; CR-001, D-070, D-077). KT/TQ propose that a person paid a receipt, with a
 * document; the head/deputy of the management board verifies. An approved row is the only thing that makes a
 * receipt a "verified direct contact" of that person for the read-own history (`history.read_own`); matching the
 * name or typing a payer code is not enough. A link never changes the receipt or the ledger: it moves no money.
 * The maker never verifies (the shared approval service, FR-AUTH-04).
 */
@Injectable()
export class PayerLinkService {
  constructor(
    private readonly tx: TxRunner,
    private readonly enforcer: PolicyEnforcer,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly approvals: ApprovalPort,
    private readonly files: FileAttachPort,
    private readonly people: ResidencyHistoryReader,
  ) {}

  // ---------------------------------------------------------------- request
  async request(
    actor: Actor,
    txnId: string,
    input: CreatePayerLinkDto,
    req: RequestInfo,
  ): Promise<PayerLinkDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    if (!ID.test(txnId)) throw notFound();
    const scope = await this.enforcer.authorizeObject(
      actor,
      PL.request,
      async (): Promise<Scoped | undefined> => {
        const t = await this.tx.run((tx) => this.receipt(tx, txnId));
        return t ? { type: 'payment_payer_link', buildingId: t.building_id } : undefined;
      },
      req.requestId,
    );
    const key = req.idempotencyKey;
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({
          txn_id: txnId,
          person_id: input.person_id,
          evidence_file_id: input.evidence_file_id,
        }),
      });
      if (claim.kind === 'replay') return claim.body as PayerLinkDto;
      const t = await this.receipt(tx, txnId);
      if (!t || t.building_id !== scope.buildingId) throw notFound();
      if (!(await this.people.personExists(tx, input.person_id))) {
        throw unprocessable('PERSON_NOT_FOUND', 'Không tìm thấy người nộp', 'person_id');
      }
      await this.files.claim(tx, {
        fileId: input.evidence_file_id,
        callerId: actor.userId,
        purpose: 'evidence',
        buildingId: t.building_id,
      });
      const reversed = await tx.db
        .selectFrom('payment_txn')
        .select('id')
        .where('reverses_txn_id', '=', txnId)
        .limit(1)
        .executeTakeFirst();
      if (reversed) {
        throw conflict(
          'PAYMENT_ALREADY_REVERSED',
          'Giao dịch đã được đảo, không liên kết người nộp',
        );
      }
      let id: string;
      try {
        const row = await tx.db
          .insertInto('payment_payer_link')
          .values({
            txn_id: txnId,
            person_id: input.person_id,
            evidence_file_id: input.evidence_file_id,
            method: 'staff_evidence',
            requested_by: actor.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        id = String(row.id);
      } catch (err) {
        if (pgConstraint(err) === 'payment_payer_link_open_key') {
          throw conflict(
            'PAYER_LINK_EXISTS',
            'Đã có đề nghị liên kết đang chờ hoặc đã xác minh cho giao dịch và người này',
          );
        }
        throw err;
      }
      await this.approvals.create(tx, {
        subjectType: PAYER_LINK_SUBJECT,
        subjectId: id,
        buildingId: t.building_id,
        stepRole: PAYER_LINK_APPROVER_ROLE,
        requestedBy: actor.userId,
      });
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: PL.request,
        objectType: 'payment_payer_link',
        objectId: id,
        buildingId: t.building_id,
        after: { txn_id: txnId, person_id: input.person_id },
        correlationId: req.requestId,
      });
      const dto = await this.view(tx, await this.load(tx, id));
      await this.idempotency.complete(tx, key, 201, dto);
      return dto;
    });
  }

  // ---------------------------------------------------------------- verify
  async verify(
    actor: Actor,
    id: string,
    input: VerifyPayerLinkDto,
    req: RequestInfo,
  ): Promise<PayerLinkDto> {
    if (req.idempotencyKey === undefined) throw badField('Idempotency-Key', 'required');
    const reason = (input.reason ?? '').trim();
    if (input.decision === 'rejected' && reason === '') {
      throw unprocessable('REASON_REQUIRED', 'Cần lý do từ chối', 'reason');
    }
    const ref = await this.enforcer.authorizeObject(
      actor,
      PL.verify,
      () => this.ref(id),
      req.requestId,
    );
    const key = req.idempotencyKey;
    return this.tx.run(async (tx) => {
      const claim = await this.idempotency.claim(tx, {
        key,
        userId: actor.userId,
        endpoint: normalizeEndpoint(req.method, req.url),
        requestHash: requestHash({ id, decision: input.decision, reason }),
      });
      if (claim.kind === 'replay') return claim.body as PayerLinkDto;
      await tx.db
        .selectFrom('payment_payer_link')
        .select('id')
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const steps = await this.approvals.listForSubject(tx, {
        subjectType: PAYER_LINK_SUBJECT,
        subjectId: id,
      });
      const pending = steps
        .filter((s) => s.status === 'pending')
        .sort((a, b) => a.step - b.step)[0];
      if (!pending) {
        throw conflict('PAYER_LINK_NOT_PENDING', 'Đề nghị không còn chờ xác minh');
      }
      const result = await this.approvals.decide(tx, {
        approvalId: pending.id,
        decision: input.decision,
        actor: { userId: actor.userId, roles: rolesIn(actor, ref.buildingId) },
        ...(input.decision === 'rejected' ? { reason } : {}),
      });
      // approved becomes final with the last step of the chain; a rejection is final at once.
      // Payer links are verified by the BQL head alone (no payment.payer_verify_bqt): a BQT step the switch
      // added is withdrawn with a reason instead of leaving the request pending for good (review RV-01).
      if (input.decision === 'approved' && !result.chainApproved) {
        await this.approvals.cancelPending(
          tx,
          { subjectType: PAYER_LINK_SUBJECT, subjectId: id },
          { userId: actor.userId, reason: 'Liên kết người nộp do BQL xác minh, không qua BQT' },
        );
      }
      const final = input.decision;
      try {
        await tx.db
          .updateTable('payment_payer_link')
          .set({ status: final })
          .where('id', '=', id)
          .execute();
      } catch (err) {
        // RV-04: one verified payer per receipt (default; business rule not confirmed otherwise).
        if (pgConstraint(err) === 'payment_payer_link_approved_key') {
          throw conflict('PAYER_ALREADY_VERIFIED', 'Giao dịch đã có người nộp được xác minh');
        }
        throw err;
      }
      await this.audit.record(tx, {
        actorUserId: actor.userId,
        action: PL.verify,
        objectType: 'payment_payer_link',
        objectId: id,
        buildingId: ref.buildingId,
        after: {
          decision: input.decision,
          completed: true,
          separation_waived: result.separationWaived,
        },
        ...(input.decision === 'rejected' ? { reason } : {}),
        correlationId: req.requestId,
      });
      const dto = await this.view(tx, await this.load(tx, id));
      await this.idempotency.complete(tx, key, 200, dto);
      return dto;
    });
  }

  // ---------------------------------------------------------------- reads
  /**
   * Which links the actor reads in which buildings: the verifier of a building (BQL) reads them all; KT/TQ read the
   * ones they requested. Same filter for the list and the single read (api §8.6).
   */
  private async visibility(actor: Actor, requestId?: string) {
    const read = await this.enforcer.scopeFor(actor, PL.read);
    const verify = await this.enforcer.scopeFor(actor, PL.verify);
    if (read.kind !== 'all' && read.kind !== 'buildings') {
      await this.enforcer.authorizeAction(actor, PL.read, requestId);
    }
    const inScope = (s: typeof read, buildingId: string) =>
      s.kind === 'all' || (s.kind === 'buildings' && s.ids.includes(buildingId));
    return {
      readAll: read.kind === 'all',
      readIds: read.kind === 'buildings' ? [...read.ids] : [],
      verifyAll: verify.kind === 'all',
      verifyIds: verify.kind === 'buildings' ? [...verify.ids] : [],
      mayRead: (row: { building_id: string; requested_by: string }) =>
        inScope(read, String(row.building_id)) &&
        (inScope(verify, String(row.building_id)) || String(row.requested_by) === actor.userId),
    };
  }

  async get(actor: Actor, id: string, requestId?: string): Promise<PayerLinkDto> {
    const vis = await this.visibility(actor, requestId);
    if (!ID.test(id)) throw notFound();
    return this.tx.run(async (tx) => {
      const row = await this.load(tx, id).catch(() => undefined);
      // Missing and out of scope answer alike (api §3).
      if (!row || !vis.mayRead(row)) throw notFound();
      return this.view(tx, row);
    });
  }

  async list(
    actor: Actor,
    query: ListPayerLinksQuery,
    requestId?: string,
  ): Promise<PayerLinkListDto> {
    const vis = await this.visibility(actor, requestId);
    const limit = query.limit ?? DEFAULT_LIMIT;
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.tx.run(async (tx) => {
      let q = this.baseQuery(tx)
        .orderBy('l.id', 'desc')
        .limit(limit + 1);
      if (after !== undefined) q = q.where('l.id', '<', after);
      if (query.status !== undefined) q = q.where('l.status', '=', query.status);
      if (query.txn_id !== undefined) q = q.where('l.txn_id', '=', query.txn_id);
      if (query.building_id !== undefined) q = q.where('t.building_id', '=', query.building_id);
      // Building filter in SQL, then the same per-row rule as the single read.
      if (!vis.readAll) {
        q =
          vis.readIds.length === 0
            ? q.where('l.id', '<', '0')
            : q.where('t.building_id', 'in', vis.readIds);
      }
      // Not a verifier of the building: only the links the caller requested (in SQL, so pages stay full).
      if (!vis.verifyAll) {
        q = q.where((eb) =>
          vis.verifyIds.length === 0
            ? eb('l.requested_by', '=', actor.userId)
            : eb.or([
                eb('l.requested_by', '=', actor.userId),
                eb('t.building_id', 'in', vis.verifyIds),
              ]),
        );
      }
      const rows = (await q.execute()) as unknown as LinkRow[];
      const page = rows.slice(0, limit);
      const items: PayerLinkDto[] = [];
      for (const r of page) {
        if (vis.mayRead(r)) items.push(await this.view(tx, r));
      }
      const last = page[page.length - 1];
      return {
        items,
        next_cursor: rows.length > limit && last ? encodeCursor(String(last.id)) : null,
      };
    });
  }

  // ---------------------------------------------------------------- internals
  private baseQuery(tx: TxContext) {
    return tx.db
      .selectFrom('payment_payer_link as l')
      .innerJoin('payment_txn as t', 't.id', 'l.txn_id')
      .select([
        'l.id',
        'l.txn_id',
        'l.person_id',
        'l.evidence_file_id',
        'l.method',
        'l.status',
        'l.requested_by',
        'l.created_at',
        't.building_id',
        't.unit_id',
        't.receipt_no',
        't.amount_vnd',
        dateText('t.received_date').as('received_date'),
      ]);
  }

  private async load(tx: TxContext, id: string): Promise<LinkRow> {
    const row = await this.baseQuery(tx).where('l.id', '=', id).executeTakeFirst();
    if (!row) throw notFound();
    return row as unknown as LinkRow;
  }

  private async receipt(tx: TxContext, txnId: string) {
    const r = await tx.db
      .selectFrom('payment_txn')
      .select(['id', 'building_id'])
      .where('id', '=', txnId)
      .where('kind', '=', 'receipt')
      .executeTakeFirst();
    return r ? { id: String(r.id), building_id: String(r.building_id) } : undefined;
  }

  private async ref(id: string): Promise<Scoped | undefined> {
    if (!ID.test(id)) return undefined;
    const row = await this.tx.run((tx) => this.load(tx, id).catch(() => undefined));
    return row
      ? { type: 'payment_payer_link', id, buildingId: String(row.building_id) }
      : undefined;
  }

  private async view(tx: TxContext, r: LinkRow): Promise<PayerLinkDto> {
    const steps = await this.approvals.listForSubject(tx, {
      subjectType: PAYER_LINK_SUBJECT,
      subjectId: String(r.id),
    });
    const decided = steps
      .filter((s) => s.decidedBy !== null && (s.status === 'approved' || s.status === 'rejected'))
      .sort((a, b) => b.step - a.step)[0];
    return {
      id: String(r.id),
      txn_id: String(r.txn_id),
      receipt_no: r.receipt_no,
      amount_vnd: Number(r.amount_vnd),
      received_date: r.received_date,
      building_id: String(r.building_id),
      unit_id: r.unit_id === null ? null : String(r.unit_id),
      person_id: String(r.person_id),
      evidence_file_id: String(r.evidence_file_id),
      method: r.method,
      status: r.status,
      requested_by: String(r.requested_by),
      created_at: new Date(r.created_at).toISOString(),
      decided_by: decided?.decidedBy ?? null,
      decided_at: decided?.decidedAt ? new Date(decided.decidedAt).toISOString() : null,
      decision_reason: decided?.status === 'rejected' ? (decided.reason ?? null) : null,
    };
  }
}
