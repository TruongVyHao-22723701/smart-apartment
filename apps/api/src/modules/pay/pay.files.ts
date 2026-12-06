import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../auth';
import { FileAccessRegistry, FileReferenceRegistry } from '../../files';
import { ApprovalPort, AuditService, Clock, type TxContext } from '../../platform';
import { ResidencyHistoryReader } from '../res';
import { claimVisible, householdWindow } from './claim.visibility';

const ADJUSTMENT_SUBJECT = 'adjustment';

/** Every `file_object` column of PAY is a file column FILES must know is taken (AF-014, L9-02). */
@Injectable()
export class PayFileReferences implements OnModuleInit {
  constructor(
    private readonly registry: FileReferenceRegistry,
    private readonly access: FileAccessRegistry,
    private readonly policy: PolicyPort,
    private readonly approvals: ApprovalPort,
    private readonly audit: AuditService,
    private readonly residencies: ResidencyHistoryReader,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    // Evidence of a payer link (review RV-02): whoever may read the link (its requester, the BQL of the building) or
    // record payments there; without this only the uploader opens it and the verifier cannot see the document.
    this.access.register(['evidence'], async ({ tx, caller, file }) => {
      const actor = caller.actor as Actor | undefined;
      if (!actor) return false;
      const link = await tx.db
        .selectFrom('payment_payer_link as l')
        .innerJoin('payment_txn as t', 't.id', 'l.txn_id')
        .select(['l.id', 'l.requested_by', 't.building_id'])
        .where('l.evidence_file_id', '=', file.id)
        .executeTakeFirst();
      if (!link) return false;
      const res = {
        type: 'payment_payer_link',
        id: String(link.id),
        buildingId: String(link.building_id),
      };
      if ((await this.policy.decide(actor, 'payment.payer_verify', res)).effect === 'allow')
        return true;
      return (
        String(link.requested_by) === actor.userId &&
        (await this.policy.decide(actor, 'payment.payer_link_read', res)).effect === 'allow'
      );
    });
    // Evidence of an adjustment / refund / reversal and of the assignment of an unidentified receipt (#164): bank
    // slips and statements can carry personal data, so only the roles that decide on the object read it, inside its
    // building, and every read is audited (requester included) (D-022, FR-AUD-01).
    this.access.register(['evidence'], async ({ tx, caller, file }) => {
      const actor = caller.actor as Actor | undefined;
      if (!actor) return false;
      const adj = await tx.db
        .selectFrom('adjustment')
        .select(['id', 'building_id', 'unit_id', 'requested_by'])
        .where('evidence_file_id', '=', file.id)
        .executeTakeFirst();
      if (adj) {
        const res = {
          type: 'adjustment',
          id: String(adj.id),
          buildingId: String(adj.building_id),
          unitId: String(adj.unit_id),
        };
        const allowed =
          (await this.holds(actor, 'adjustment.approve', res)) ||
          (String(adj.requested_by) === actor.userId &&
            (await this.holds(actor, 'adjustment.request', res))) ||
          ((await this.reachedBqt(tx, res.id)) &&
            ((await this.holds(actor, 'adjustment.approve_bqt', res)) ||
              (await this.holds(actor, 'adjustment.read_for_approval', res))));
        if (allowed) await this.logRead(tx, actor, file.id, 'adjustment', res.id, res.buildingId);
        return allowed;
      }
      const assign = await tx.db
        .selectFrom('payment_assignment as a')
        .innerJoin('payment_txn as t', 't.id', 'a.txn_id')
        .select(['a.id', 't.building_id'])
        .where('a.evidence_file_id', '=', file.id)
        .executeTakeFirst();
      if (!assign) return false;
      const res = {
        type: 'payment_assignment',
        id: String(assign.id),
        buildingId: String(assign.building_id),
      };
      const allowed = await this.holds(actor, 'payment.assign', res);
      if (allowed) {
        await this.logRead(tx, actor, file.id, 'payment_assignment', res.id, res.buildingId);
      }
      return allowed;
    });
    // Proof of a transfer a resident reported (P0-5, D-171): the household of the unit (residents with
    // receivable.read_own there) and the accountant/treasurer of the building; staff reads are audited (D-022).
    this.access.register(['evidence'], async ({ tx, caller, file }) => {
      const actor = caller.actor as Actor | undefined;
      if (!actor) return false;
      const claim = await tx.db
        .selectFrom('payment_claim')
        .select(['id', 'unit_id', 'building_id', 'created_by', 'created_at'])
        .where('evidence_file_id', '=', file.id)
        .executeTakeFirst();
      if (!claim) return false;
      const res = {
        type: 'payment_claim',
        id: String(claim.id),
        buildingId: String(claim.building_id),
        unitId: String(claim.unit_id),
      };
      if (await this.holds(actor, 'payment.record', res)) {
        await this.logRead(tx, actor, file.id, 'payment_claim', res.id, res.buildingId);
        return true;
      }
      const household = await this.holds(actor, 'receivable.read_own', {
        type: 'payment_unit',
        id: res.unitId,
        unitId: res.unitId,
        buildingId: res.buildingId,
      });
      if (!household) return false;
      // A household that moved in later does not open the previous household's bank slip (review M2, D-022).
      const w = await householdWindow(this.residencies, tx, actor, res.unitId, this.clock.today());
      return claimVisible(w, String(claim.created_by), claim.created_at);
    });
    this.registry.register({
      name: 'payment_claim.evidence_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('payment_claim')
          .select('id')
          .where('evidence_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'payment_assignment.evidence_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('payment_assignment')
          .select('id')
          .where('evidence_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'adjustment.evidence_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('adjustment')
          .select('id')
          .where('evidence_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'payment_payer_link.evidence_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('payment_payer_link')
          .select('id')
          .where('evidence_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'statement_import.file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('statement_import')
          .select('id')
          .where('file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
  }

  private async holds(actor: Actor, action: string, res: Record<string, string>): Promise<boolean> {
    return (await this.policy.decide(actor, action, res)).effect === 'allow';
  }

  /** The BQT sees an adjustment only once step 1 approved it and step 2 is open or decided. */
  private async reachedBqt(tx: TxContext, adjustmentId: string): Promise<boolean> {
    const steps = await this.approvals.listForSubject(tx, {
      subjectType: ADJUSTMENT_SUBJECT,
      subjectId: adjustmentId,
    });
    return steps.some((st) => st.step === 2);
  }

  /** Reading evidence of an object is logged with the object, never with the file content. */
  private async logRead(
    tx: TxContext,
    actor: Actor,
    fileId: string,
    source: string,
    sourceId: string,
    buildingId: string,
  ): Promise<void> {
    await this.audit.record(tx, {
      actorUserId: actor.userId,
      action: 'payment.evidence_read',
      objectType: 'evidence_file',
      objectId: fileId,
      buildingId,
      after: { source, source_id: sourceId },
    });
  }
}
