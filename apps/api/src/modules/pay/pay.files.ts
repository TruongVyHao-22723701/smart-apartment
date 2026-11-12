import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type Actor, PolicyPort } from '../../auth';
import { FileAccessRegistry, FileReferenceRegistry } from '../../files';

/** Every `file_object` column of PAY is a file column FILES must know is taken (AF-014, L9-02). */
@Injectable()
export class PayFileReferences implements OnModuleInit {
  constructor(
    private readonly registry: FileReferenceRegistry,
    private readonly access: FileAccessRegistry,
    private readonly policy: PolicyPort,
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
}
