import { Injectable, type OnModuleInit } from '@nestjs/common';
import { FileReferenceRegistry } from '../../files';

/**
 * Every `file_object` column of MTR is a file column FILES must know is taken (AF-014, L9-02): the
 * meter photo, the evidence of a correction, and the reconciliation report of a period (written by S08, registered here with its table).
 */
@Injectable()
export class MeterFileReferences implements OnModuleInit {
  constructor(private readonly registry: FileReferenceRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      name: 'meter_reading.photo_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('meter_reading')
          .select('id')
          .where('photo_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'meter_reading_correction.evidence_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('meter_reading_correction')
          .select('id')
          .where('evidence_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'billing_period.reconciliation_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('billing_period')
          .select('id')
          .where('reconciliation_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
  }
}
