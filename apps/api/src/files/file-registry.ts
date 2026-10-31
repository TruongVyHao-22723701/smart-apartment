import { Injectable } from '@nestjs/common';
import type { TxContext } from '../platform';

/** The caller as FILES needs it. Structurally an auth `Actor`; FILES (L1) may not import AUTH (L1). */
export interface FileCaller {
  userId: string;
}

export interface FileRecord {
  id: string;
  buildingId: string | null;
  purpose: string;
  uploadedBy: string;
  mimeType: string;
  sizeBytes: number;
}

/**
 * A consuming module tells FILES whether one of its rows still points at a file. It is how "not
 * attached yet" (AF-014, NT-B7) is decided without a column in `file_object`: the DBML has none, and
 * the rule "one file, one place" is enforced by the consumer with a UNIQUE index on its `*_file_id`.
 */
export interface FileReferenceChecker {
  readonly name: string;
  isReferenced(tx: TxContext, fileId: string): Promise<boolean>;
}

/** Decides if the caller may download a file of the registered purposes (object-level check). */
export type FileReadResolver = (ctx: {
  tx: TxContext;
  caller: FileCaller;
  file: FileRecord;
}) => boolean | Promise<boolean>;

/** Filled by consuming modules in `onModuleInit` (L0A: both registries are empty). */
@Injectable()
export class FileReferenceRegistry {
  private readonly checkers: FileReferenceChecker[] = [];

  register(checker: FileReferenceChecker): void {
    this.checkers.push(checker);
  }

  async isReferenced(tx: TxContext, fileId: string): Promise<boolean> {
    for (const checker of this.checkers) {
      if (await checker.isReferenced(tx, fileId)) return true;
    }
    return false;
  }
}

/** Per purpose, who may read an attached file; no resolver means only the uploader (see FileService). */
@Injectable()
export class FileAccessRegistry {
  private readonly resolvers = new Map<string, FileReadResolver[]>();

  register(purposes: readonly string[], resolver: FileReadResolver): void {
    for (const purpose of purposes) {
      this.resolvers.set(purpose, [...(this.resolvers.get(purpose) ?? []), resolver]);
    }
  }

  async mayRead(ctx: Parameters<FileReadResolver>[0]): Promise<boolean> {
    for (const resolver of this.resolvers.get(ctx.file.purpose) ?? []) {
      if (await resolver(ctx)) return true;
    }
    return false;
  }
}

/** Building scope of the caller for an upload (implemented in app wiring on top of PolicyPort). */
export abstract class FileScopePort {
  abstract buildingAllowed(
    caller: FileCaller,
    actions: readonly string[],
    buildingId: string,
  ): Promise<boolean>;
}
