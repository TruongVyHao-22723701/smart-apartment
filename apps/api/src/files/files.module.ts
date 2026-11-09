import { type DynamicModule, Module, type Provider } from '@nestjs/common';
import { AttachmentPort, AttachmentService } from './attachment.service';
import { FileAccessRegistry, FileReferenceRegistry, FileScopePort } from './file-registry';
import { FILE_CONFIG, type FileConfig, FileStorage } from './file-storage';
import { FileAttachPort, FileService } from './file.service';
import { FilesController } from './files.controller';
import { FileRetentionHandler } from './retention/file-retention';

export interface FilesModuleOptions {
  config: FileConfig;
  /** App enables the FILES handler when it also imports RetentionModule. */
  retention?: boolean;
  /** Modules that export what `scope` needs (the app wiring passes the AUTH module). */
  imports?: NonNullable<DynamicModule['imports']>;
  /** Implements FileScopePort; lives in the app wiring because FILES (L1) may not import AUTH (L1). */
  scope: { useFactory: (...deps: never[]) => FileScopePort; inject: NonNullable<unknown>[] };
}

/** FILES (layer L1, data-model §6A): upload, download, and the attach rule of AF-014. */
@Module({})
export class FilesModule {
  static forRoot(options: FilesModuleOptions): DynamicModule {
    return {
      module: FilesModule,
      imports: options.imports ?? [],
      controllers: [FilesController],
      providers: [
        { provide: FILE_CONFIG, useValue: options.config },
        { provide: FileScopePort, ...options.scope } as Provider,
        FileStorage,
        ...(options.retention ? [FileRetentionHandler] : []),
        FileReferenceRegistry,
        FileAccessRegistry,
        FileService,
        { provide: FileAttachPort, useExisting: FileService },
        AttachmentService,
        { provide: AttachmentPort, useExisting: AttachmentService },
      ],
      exports: [FileAttachPort, AttachmentPort, FileReferenceRegistry, FileAccessRegistry],
    };
  }
}
