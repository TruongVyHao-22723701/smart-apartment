import { Injectable, type OnModuleInit } from '@nestjs/common';
import { FileReferenceRegistry } from '../../files';

/**
 * The basis document of a change request (`config_change_request.basis_file_id`, D-062) is a file
 * column: FILES must know it is taken, so one file cannot be attached twice (AF-014, L9-02).
 */
@Injectable()
export class ConfigFileReferences implements OnModuleInit {
  constructor(private readonly registry: FileReferenceRegistry) {}

  onModuleInit(): void {
    this.registry.register({
      name: 'config_change_request.basis_file_id',
      isReferenced: async (tx, fileId) => {
        const row = await tx.db
          .selectFrom('config_change_request')
          .select('id')
          .where('basis_file_id', '=', fileId)
          .limit(1)
          .executeTakeFirst();
        return row !== undefined;
      },
    });
  }
}
