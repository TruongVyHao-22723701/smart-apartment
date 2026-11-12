import { Injectable, type OnModuleInit } from '@nestjs/common';
import { FileReferenceRegistry } from '../../files';

/** Every `file_object` column of PAY is a file column FILES must know is taken (AF-014, L9-02). */
@Injectable()
export class PayFileReferences implements OnModuleInit {
  constructor(private readonly registry: FileReferenceRegistry) {}

  onModuleInit(): void {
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
