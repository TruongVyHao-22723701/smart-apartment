import { createHash } from 'node:crypto';
import type { ReadStream } from 'node:fs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import {
  AppError,
  AuditService,
  Clock,
  IdempotencyService,
  TxRunner,
  type TxContext,
  normalizeEndpoint,
  requestHash,
} from '../platform';
import {
  FileAccessRegistry,
  type FileCaller,
  type FileRecord,
  FileReferenceRegistry,
  FileScopePort,
} from './file-registry';
import { type FilePurpose, PURPOSE_RULES, detectMime, scopeActionsFor } from './file-rules';
import { FileStorage } from './file-storage';

/** An uploaded file as multer's memory storage gives it (`@types/multer` is not installed). */
export interface UploadedBlob {
  buffer: Buffer;
  size: number;
}

export interface UploadInput {
  file: UploadedBlob | undefined;
  purpose: FilePurpose;
  buildingId?: string;
  idempotencyKey?: string;
  /** Method and URL of the request, for the idempotency binding. */
  method: string;
  url: string;
  requestId?: string;
}

/** `POST /files` answer (api-contract §8.15). Plain JSON, so it can be stored for replay. */
export interface FileView {
  id: string;
  purpose: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
}

export interface FileDownload {
  id: string;
  mimeType: string;
  sizeBytes: number;
  stream: ReadStream;
}

export interface FileClaimRequest {
  fileId: string;
  callerId: string;
  purpose: string;
  buildingId: string | null;
  /** Whole months to keep the content; omitted = keep (retention_until NULL). */
  retainMonths?: number;
}

/** FILES port for modules that store a `file_id` in their own tables (AF-014, NT-B7). */
export abstract class FileAttachPort {
  /**
   * Call inside the transaction that writes the consuming row, BEFORE that row is inserted.
   * Succeeds only if the file is the caller's own, has this purpose, is not deleted and is not
   * referenced yet; anything else is the same 404 (no hint which condition failed). The file row is
   * locked until the transaction ends, so two claims of one file run one after the other and the
   * second sees the first one's committed reference. `buildingId` (the target object's building)
   * must equal the file's building when the file has one (same scope, AF-014); pass `null` only
   * when the target object belongs to no building (explicit, never forgotten).
   * Needs READ COMMITTED (the TxRunner default): the reference check must see rows committed while
   * this transaction waited for the lock. Any other isolation level throws.
   * Clears retention_until under that same lock. The consumer must write its reference in this
   * transaction; rollback restores the upload deadline. Claimed documents are retained (D-127)
   * unless the owning module passes `retainMonths` (finite policy, e.g. meter photos, FR-AUD-06):
   * the file then expires that many calendar months (Vietnam time) after the claim.
   */
  abstract claim(tx: TxContext, request: FileClaimRequest): Promise<FileRecord>;
  /**
   * Starts the finite retention of files an owner already claimed (retention_until NULL): they may be
   * cleaned `days` × 24 h after now (Clock), on the first sweep day at or after that instant. Call in the
   * owner's transaction. Files that are deleted or already have a deadline are left alone.
   */
  abstract scheduleExpiry(
    tx: TxContext,
    request: { fileIds: readonly string[]; days: number },
  ): Promise<void>;
  /** Which of these files the retention sweep has already deleted, with the time it was marked. */
  abstract deletedAmong(tx: TxContext, fileIds: readonly string[]): Promise<Map<string, Date>>;
}

const BIGINT_ID = /^\d{1,18}$/;
const notFound = () => new AppError(404, 'NOT_FOUND', 'Không tìm thấy');

const COLUMNS = [
  'id',
  'building_id',
  'purpose',
  'uploaded_by',
  'mime_type',
  'size_bytes',
  'storage_key',
  'sha256',
  'created_at',
] as const;

@Injectable()
export class FileService extends FileAttachPort {
  private readonly log = new Logger('files');

  constructor(
    private readonly tx: TxRunner,
    private readonly clock: Clock,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly references: FileReferenceRegistry,
    private readonly access: FileAccessRegistry,
    @Inject(FileScopePort) private readonly scope: FileScopePort,
  ) {
    super();
  }

  async upload(caller: FileCaller, input: UploadInput): Promise<FileView> {
    const { file, purpose } = input;
    if (!file) {
      throw new AppError(400, 'BAD_REQUEST', 'Thiếu tệp tải lên', undefined, [
        { field: 'file', code: 'required' },
      ]);
    }
    // The building decides first, so a caller outside it learns nothing about the file rules.
    if (
      input.buildingId !== undefined &&
      !(await this.scope.buildingAllowed(caller, scopeActionsFor(purpose), input.buildingId))
    ) {
      throw notFound();
    }
    const rule = PURPOSE_RULES[purpose];
    if (file.size > rule.maxBytes) {
      throw new AppError(
        422,
        'FILE_TOO_LARGE',
        'Tệp vượt quá dung lượng cho phép',
        `Tối đa ${Math.floor(rule.maxBytes / (1024 * 1024))} MB cho loại tệp này.`,
      );
    }
    const mime = detectMime(file.buffer.subarray(0, 16));
    if (mime === undefined || !rule.mimes.includes(mime)) {
      throw new AppError(
        422,
        'FILE_TYPE_NOT_ALLOWED',
        'Loại tệp không được phép',
        'Chỉ nhận các định dạng được hỗ trợ cho mục đích này.',
      );
    }
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');

    let storedKey: string | undefined;
    try {
      return await this.tx.run(async (tx) => {
        if (input.idempotencyKey !== undefined) {
          const claim = await this.idempotency.claim(tx, {
            key: input.idempotencyKey,
            userId: caller.userId,
            endpoint: normalizeEndpoint(input.method, input.url),
            // The content enters the hash as its digest, not as bytes.
            requestHash: requestHash({
              purpose,
              building_id: input.buildingId ?? null,
              sha256,
            }),
          });
          if (claim.kind === 'replay') return claim.body as FileView;
        }
        storedKey = await this.storage.write(file.buffer);
        const row = await this.insert(tx, caller, {
          storageKey: storedKey,
          sha256,
          mime,
          size: file.size,
          purpose,
          buildingId: input.buildingId,
        });
        const view: FileView = {
          id: row.id,
          purpose,
          mime_type: mime,
          size_bytes: file.size,
          sha256,
          created_at: row.created_at.toISOString(),
        };
        await this.audit.record(tx, {
          actorUserId: caller.userId,
          action: 'file.upload',
          objectType: 'file_object',
          objectId: row.id,
          buildingId: input.buildingId,
          // Metadata only: no name (a file name can carry PII), no content.
          after: { purpose, mime_type: mime, size_bytes: file.size },
          correlationId: input.requestId,
        });
        if (input.idempotencyKey !== undefined) {
          await this.idempotency.complete(tx, input.idempotencyKey, 201, view);
        }
        return view;
      });
    } catch (err) {
      // The transaction rolled back: the content on disk would be an orphan.
      if (storedKey !== undefined) await this.storage.remove(storedKey);
      // building_id names no building: same answer as a building outside the caller's scope.
      if ((err as { code?: string }).code === '23503') throw notFound();
      throw err;
    }
  }

  private async insert(
    tx: TxContext,
    caller: FileCaller,
    v: {
      storageKey: string;
      sha256: string;
      mime: string;
      size: number;
      purpose: string;
      buildingId?: string;
    },
  ): Promise<{ id: string; created_at: Date }> {
    const row = await tx.db
      .insertInto('file_object')
      .values({
        building_id: v.buildingId ?? null,
        storage_key: v.storageKey,
        sha256: v.sha256,
        mime_type: v.mime,
        size_bytes: v.size,
        purpose: v.purpose,
        uploaded_by: caller.userId,
        // Q7/D-127: at least 24 hours unattached. A date is the FIRST cleanup day,
        // so round the 24-hour deadline UP to midnight in Vietnam (never down).
        retention_until: sql<Date>`((${this.clock.now()}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh' + interval '24 hours' - interval '1 microsecond')::date + 1)`,
      })
      .returning(['id', 'created_at'])
      .executeTakeFirstOrThrow();
    return { id: String(row.id), created_at: row.created_at };
  }

  /**
   * Object-level check of `GET /files/{id}` (security §4). Readable when (a) a resolver registered
   * by a consuming module for this purpose says so, or (b) the caller uploaded it and nothing refers
   * to it yet. Missing, deleted and "not yours" are one 404.
   */
  async download(caller: FileCaller, id: string): Promise<FileDownload> {
    if (!BIGINT_ID.test(id)) throw notFound();
    const found = await this.tx.run(async (tx) => {
      const row = await tx.db
        .selectFrom('file_object')
        .select([...COLUMNS])
        .where('id', '=', id)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!row) return undefined;
      const file = toRecord(row);
      const allowed =
        (await this.access.mayRead({ tx, caller, file })) ||
        (file.uploadedBy === caller.userId && !(await this.references.isReferenced(tx, file.id)));
      return allowed ? { file, storageKey: row.storage_key } : undefined;
    });
    if (!found) throw notFound();
    // Opened here, not in the controller: a row whose content is gone must not reach the client as
    // a stream error carrying the server path (L9-01).
    const stream = await this.storage.open(found.storageKey);
    if (!stream) {
      this.log.error(`file content missing for file_object ${found.file.id}`);
      throw new AppError(500, 'FILE_UNAVAILABLE', 'Tệp tạm thời không đọc được');
    }
    return {
      id: found.file.id,
      mimeType: found.file.mimeType,
      sizeBytes: found.file.sizeBytes,
      stream,
    };
  }

  async claim(tx: TxContext, request: FileClaimRequest): Promise<FileRecord> {
    if (!BIGINT_ID.test(request.fileId)) throw notFound();
    // Under REPEATABLE READ or stricter the snapshot predates the wait, so the reference check
    // below could miss a just-committed attach (L9-03): refuse instead of attaching twice.
    const level = await sql<{
      level: string;
    }>`SELECT current_setting('transaction_isolation') AS level`.execute(tx.db);
    if (level.rows[0]?.level !== 'read committed') {
      throw new Error('FileAttachPort.claim needs READ COMMITTED');
    }
    // FOR UPDATE: a second claim of the same file waits here until the first transaction ends.
    const row = await tx.db
      .selectFrom('file_object')
      .select([...COLUMNS])
      .where('id', '=', request.fileId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    const file = row && toRecord(row);
    if (
      !file ||
      file.uploadedBy !== request.callerId ||
      file.purpose !== request.purpose ||
      (file.buildingId !== null && file.buildingId !== request.buildingId) ||
      (await this.references.isReferenced(tx, file.id))
    ) {
      throw notFound();
    }
    // Keep the row lock through the consuming insert and COMMIT. A sweep either skips
    // this transaction or sees NULL afterwards; a rollback restores the old deadline.
    // Claimed documents are retained unless the owner asks for a finite period. retention_until is
    // the first day cleanup is allowed (D-127).
    if (
      request.retainMonths !== undefined &&
      (!Number.isInteger(request.retainMonths) || request.retainMonths < 1)
    ) {
      throw new Error('retainMonths must be a positive whole number');
    }
    const retentionUntil =
      request.retainMonths === undefined
        ? null
        : sql<Date>`((${this.clock.now()}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh' + make_interval(months => ${request.retainMonths}::int) - interval '1 microsecond')::date + 1)`;
    await tx.db
      .updateTable('file_object')
      .set({ retention_until: retentionUntil })
      .where('id', '=', file.id)
      .execute();
    return file;
  }

  async scheduleExpiry(
    tx: TxContext,
    request: { fileIds: readonly string[]; days: number },
  ): Promise<void> {
    if (!Number.isInteger(request.days) || request.days < 1) {
      throw new Error('days must be a positive whole number');
    }
    const ids = [...new Set(request.fileIds)].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
    if (ids.length === 0) return;
    // Locked in id order, like claim: the sweep skips locked rows and sees the deadline afterwards.
    await tx.db
      .selectFrom('file_object')
      .select('id')
      .where('id', 'in', ids)
      .orderBy('id')
      .forUpdate()
      .execute();
    await tx.db
      .updateTable('file_object')
      .set({
        retention_until: sql<Date>`((${this.clock.now()}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh' + make_interval(days => ${request.days}::int) - interval '1 microsecond')::date + 1)`,
      })
      .where('id', 'in', ids)
      .where('deleted_at', 'is', null)
      .where('retention_until', 'is', null)
      .execute();
  }

  async deletedAmong(tx: TxContext, fileIds: readonly string[]): Promise<Map<string, Date>> {
    const out = new Map<string, Date>();
    if (fileIds.length === 0) return out;
    const rows = await tx.db
      .selectFrom('file_object')
      .select(['id', 'deleted_at'])
      .where('id', 'in', [...fileIds])
      .where('deleted_at', 'is not', null)
      .execute();
    for (const r of rows) if (r.deleted_at) out.set(String(r.id), r.deleted_at);
    return out;
  }
}

function toRecord(row: {
  id: string;
  building_id: string | null;
  purpose: string;
  uploaded_by: string;
  mime_type: string;
  size_bytes: string;
}): FileRecord {
  return {
    id: String(row.id),
    buildingId: row.building_id === null ? null : String(row.building_id),
    purpose: row.purpose,
    uploadedBy: String(row.uploaded_by),
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
  };
}
