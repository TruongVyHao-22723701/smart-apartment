import { Injectable, type OnModuleInit } from '@nestjs/common';
import { FileReferenceRegistry } from '../../files';

/** The `file_object` column of MNT is a file column FILES must know is taken (AF-014, L9-02). */
@Injectable()
export class MaintenanceFileReferences implements OnModuleInit {
  constructor(private readonly registry: FileReferenceRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      name: 'checklist_result.photo_file_id',
      isReferenced: async (tx, fileId) =>
        (await tx.db
          .selectFrom('checklist_result')
          .select('id')
          .where('photo_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst()) !== undefined,
    });
  }
}
