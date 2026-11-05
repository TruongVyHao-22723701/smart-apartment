import { Injectable, OnModuleInit } from '@nestjs/common';
import { AppError, type TxContext } from '../platform';
import { FileReferenceRegistry } from './file-registry';
import { FileAttachPort } from './file.service';

export interface AttachmentView {
  attachmentId: string;
  fileId: string;
  role: string | null;
  mimeType: string;
  sizeBytes: number;
}

export interface AttachRequest {
  ownerType: string;
  ownerId: string;
  /** The user who uploaded the files (a file can be attached only by its uploader, AF-014). */
  callerId: string;
  /** `file_object.purpose` every file must have. */
  purpose: string;
  /** Building of the owner object; `null` only when the owner belongs to no building. */
  buildingId: string | null;
  fileIds: readonly string[];
  role?: string;
}

export const MAX_ATTACHMENTS = 5;

/**
 * FILES port for the polymorphic `attachment` table (FR-NTF-07, FR-TKT-01). The owning module calls
 * `attach` in the transaction that writes the owner row, after the owner row exists.
 */
export abstract class AttachmentPort {
  /** Claims every file (AF-014) and links it to the owner. Fails with 404 when any file is not claimable. */
  abstract attach(tx: TxContext, request: AttachRequest): Promise<void>;
  /** Files of one owner, oldest first. */
  abstract list(tx: TxContext, ownerType: string, ownerId: string): Promise<AttachmentView[]>;
  /** Files of many owners at once, by owner id. */
  abstract listMany(
    tx: TxContext,
    ownerType: string,
    ownerIds: readonly string[],
  ): Promise<Map<string, AttachmentView[]>>;
  /** Which owner a file is attached to, for the download check of the owning module. */
  abstract ownerOf(
    tx: TxContext,
    fileId: string,
    ownerType: string,
  ): Promise<{ ownerId: string } | undefined>;
}

@Injectable()
export class AttachmentService extends AttachmentPort implements OnModuleInit {
  constructor(
    private readonly files: FileAttachPort,
    private readonly references: FileReferenceRegistry,
  ) {
    super();
  }

  onModuleInit(): void {
    // The foreign key attachment.file_id → file_object needs its checker (see FileReferenceChecker).
    this.references.register({
      name: 'attachment.file_id',
      isReferenced: async (tx, fileId) => {
        const row = await tx.db
          .selectFrom('attachment')
          .select('id')
          .where('file_id', '=', fileId)
          .executeTakeFirst();
        return row !== undefined;
      },
    });
  }

  async attach(tx: TxContext, request: AttachRequest): Promise<void> {
    const ids = [...new Set(request.fileIds)];
    if (ids.length > MAX_ATTACHMENTS) {
      throw new AppError(422, 'TOO_MANY_ATTACHMENTS', 'Quá nhiều tệp đính kèm', undefined, [
        { field: 'attachment_file_ids', code: 'max_items' },
      ]);
    }
    // Sorted so two requests that share files lock them in the same order (no deadlock).
    ids.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
    for (const fileId of ids) {
      await this.files.claim(tx, {
        fileId,
        callerId: request.callerId,
        purpose: request.purpose,
        buildingId: request.buildingId,
      });
      await tx.db
        .insertInto('attachment')
        .values({
          owner_type: request.ownerType,
          owner_id: request.ownerId,
          file_id: fileId,
          role: request.role ?? null,
        })
        .execute();
    }
  }

  async list(tx: TxContext, ownerType: string, ownerId: string): Promise<AttachmentView[]> {
    return (await this.listMany(tx, ownerType, [ownerId])).get(ownerId) ?? [];
  }

  async listMany(
    tx: TxContext,
    ownerType: string,
    ownerIds: readonly string[],
  ): Promise<Map<string, AttachmentView[]>> {
    const out = new Map<string, AttachmentView[]>();
    if (ownerIds.length === 0) return out;
    const rows = await tx.db
      .selectFrom('attachment as a')
      .innerJoin('file_object as f', 'f.id', 'a.file_id')
      .select(['a.id', 'a.owner_id', 'a.file_id', 'a.role', 'f.mime_type', 'f.size_bytes'])
      .where('a.owner_type', '=', ownerType)
      .where('a.owner_id', 'in', [...ownerIds])
      .where('f.deleted_at', 'is', null)
      .orderBy('a.id')
      .execute();
    for (const r of rows) {
      const key = String(r.owner_id);
      const list = out.get(key) ?? [];
      list.push({
        attachmentId: String(r.id),
        fileId: String(r.file_id),
        role: r.role,
        mimeType: r.mime_type,
        sizeBytes: Number(r.size_bytes),
      });
      out.set(key, list);
    }
    return out;
  }

  async ownerOf(
    tx: TxContext,
    fileId: string,
    ownerType: string,
  ): Promise<{ ownerId: string } | undefined> {
    const row = await tx.db
      .selectFrom('attachment')
      .select('owner_id')
      .where('file_id', '=', fileId)
      .where('owner_type', '=', ownerType)
      .executeTakeFirst();
    return row ? { ownerId: String(row.owner_id) } : undefined;
  }
}
