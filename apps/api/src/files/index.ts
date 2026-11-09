// Public surface of FILES (data-model §6A). Other modules import from here only.
export {
  AttachmentPort,
  type AttachmentView,
  type AttachRequest,
  MAX_ATTACHMENTS,
} from './attachment.service';
export {
  FileAccessRegistry,
  type FileCaller,
  type FileReadResolver,
  type FileRecord,
  type FileReferenceChecker,
  FileReferenceRegistry,
  FileScopePort,
} from './file-registry';
export { FILE_PURPOSES, type FilePurpose } from './file-rules';
export { type FileConfig, fileConfigFromEnv } from './file-storage';
export { FileAttachPort, type FileView } from './file.service';
export { FilesModule, type FilesModuleOptions } from './files.module';
export { FileRetentionHandler } from './retention/file-retention';
