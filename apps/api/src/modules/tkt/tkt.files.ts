import { Injectable, type OnModuleInit } from '@nestjs/common';
import { FileReferenceRegistry } from '../../files';

/** Every `file_object` column of TKT is a file column FILES must know is taken (AF-014, L9-02). */
@Injectable()
export class TicketFileReferences implements OnModuleInit {
  constructor(private readonly registry: FileReferenceRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      name: 'work_order.before_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('work_order')
          .select('id')
          .where('before_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'work_order.after_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('work_order')
          .select('id')
          .where('after_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'contractor_record.report_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('contractor_record')
          .select('id')
          .where('report_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'incident_log.evidence_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('incident_log')
          .select('id')
          .where('evidence_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
    this.registry.register({
      name: 'incident.clearance_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('incident')
          .select('id')
          .where('clearance_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
  }
}
