import {
  Body,
  CallHandler,
  Controller,
  ExecutionContext,
  Get,
  Header,
  Headers,
  HttpCode,
  Injectable,
  NestInterceptor,
  Param,
  PayloadTooLargeException,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AppError, ApiProblemResponses, SessionOnly } from '../platform';
import type { FileCaller } from './file-registry';
import { EXTENSION, IMAGE_MIMES, DOCUMENT_MIMES, MAX_UPLOAD_BYTES } from './file-rules';
import { FileService, type UploadedBlob } from './file.service';
import { FileViewDto, UploadFileDto } from './files.dto';

/** The request as seen here: `actor` is set by the auth PolicyGuard (also for `@SessionOnly`). */
interface FileRequest {
  id?: unknown;
  method: string;
  originalUrl: string;
  actor?: { userId: string };
}

const ALLOWED_DECLARED = new Set<string>(DOCUMENT_MIMES.concat(IMAGE_MIMES));

const Multipart = FileInterceptor('file', {
  // No `storage`/`dest`: multer then keeps the file in memory (req.file.buffer); nothing touches disk here.
  // One file, never above the largest purpose limit; the per-purpose limit is checked in the service.
  limits: { files: 1, fileSize: MAX_UPLOAD_BYTES, fields: 5, fieldSize: 1024, parts: 8 },
  // Synchronous on purpose (D-091). Only a cheap early refusal on the DECLARED type; the real type
  // comes from the bytes in the service.
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_DECLARED.has(file.mimetype)) return cb(null, true);
    cb(
      new AppError(422, 'FILE_TYPE_NOT_ALLOWED', 'Loại tệp không được phép') as unknown as Error,
      false,
    );
  },
});

/** Multer's "file too large" is a 413 in Nest; the API contract answers 422 FILE_TOO_LARGE. */
@Injectable()
class UploadInterceptor implements NestInterceptor {
  private readonly inner = new Multipart();

  async intercept(context: ExecutionContext, next: CallHandler) {
    try {
      return await this.inner.intercept(context, next);
    } catch (err) {
      if (err instanceof PayloadTooLargeException) {
        throw new AppError(422, 'FILE_TOO_LARGE', 'Tệp vượt quá dung lượng cho phép');
      }
      throw err;
    }
  }
}

/**
 * api-contract §8.15. Both routes are `@SessionOnly()`: the route level only needs a live session
 * (upload: "session"; download: "by object"), and no catalogue action fits either. This is NOT
 * "own data only": the object check is in FileService (the guard cannot do it), and a download may
 * serve a file of another person when a consuming module's resolver allows it:
 * download is 404 unless a registered resolver or "uploader, not attached yet" allows it; an upload
 * with a building_id needs that building in the caller's Policy scope.
 */
@ApiTags('files')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FileService) {}

  @SessionOnly()
  @Post()
  @HttpCode(201)
  @UseInterceptors(UploadInterceptor)
  @ApiOperation({ summary: 'Tải tệp lên (kiểm loại bằng magic bytes và kích thước theo purpose)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'purpose'],
      properties: {
        file: { type: 'string', format: 'binary' },
        purpose: { type: 'string' },
        building_id: { type: 'string' },
      },
    },
  })
  @ApiCreatedResponse({ type: FileViewDto })
  @ApiProblemResponses(400, 401, 403, 404, 422)
  upload(
    @UploadedFile() file: UploadedBlob | undefined,
    @Body() body: UploadFileDto,
    @Req() req: FileRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    return this.files.upload(caller(req), {
      file,
      purpose: body.purpose,
      buildingId: body.building_id,
      idempotencyKey,
      method: req.method,
      url: req.originalUrl,
      requestId: req.id === undefined ? undefined : String(req.id),
    });
  }

  @SessionOnly()
  @Get(':id')
  @ApiOperation({ summary: 'Tải tệp xuống qua kiểm quyền đối tượng' })
  @ApiOkResponse({ description: 'Nội dung tệp (attachment)' })
  @ApiProblemResponses(401, 404)
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  // Defence in depth for a stored file opened in a browser: no script, no subresources.
  @Header('Content-Security-Policy', "sandbox; default-src 'none'")
  async download(@Param('id') id: string, @Req() req: FileRequest): Promise<StreamableFile> {
    const file = await this.files.download(caller(req), id);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      length: file.sizeBytes,
      // Generated name: the original name is never stored (it can carry PII).
      disposition: `attachment; filename="file-${file.id}.${EXTENSION[file.mimeType] ?? 'bin'}"`,
    }).setErrorHandler((_err, res) => {
      // A read error after the headers went out: cut the connection; never send err.message (it holds the path).
      (res as { destroy?: () => void }).destroy?.();
    });
  }
}

function caller(req: FileRequest): FileCaller {
  if (!req.actor)
    throw new AppError(401, 'UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn');
  // The actor travels opaque: only the scope adapter in the app wiring knows its shape.
  return { userId: req.actor.userId, actor: req.actor };
}
