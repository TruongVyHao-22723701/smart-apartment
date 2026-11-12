import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  type LoggerService,
} from '@nestjs/common';
import { AppError, type FieldError } from './app-error';
import { retryableDatabaseFailure } from '../db/retryable-error';

const TYPE_BASE = 'https://smart-apartment.local/errors/';

/** Default code and title per HTTP status for errors that carry no code of their own (api §3). */
const BY_STATUS: Record<number, [code: string, title: string]> = {
  400: ['BAD_REQUEST', 'Yêu cầu không hợp lệ'],
  401: ['UNAUTHENTICATED', 'Chưa đăng nhập hoặc phiên đã hết hạn'],
  403: ['FORBIDDEN', 'Không có quyền thực hiện thao tác này'],
  404: ['NOT_FOUND', 'Không tìm thấy'],
  405: ['METHOD_NOT_ALLOWED', 'Thao tác không được phép'],
  409: ['STATE_CONFLICT', 'Xung đột trạng thái'],
  412: ['VERSION_MISMATCH', 'Dữ liệu đã thay đổi, hãy tải lại'],
  413: ['BAD_REQUEST', 'Nội dung quá lớn'],
  415: ['BAD_REQUEST', 'Kiểu nội dung không được hỗ trợ'],
  422: ['UNPROCESSABLE', 'Dữ liệu không hợp lệ theo quy tắc nghiệp vụ'],
  429: ['RATE_LIMITED', 'Quá nhiều yêu cầu, hãy thử lại sau'],
  503: ['INTERNAL', 'Hệ thống tạm thời chưa sẵn sàng'],
};
const FALLBACK: [string, string] = ['BAD_REQUEST', 'Yêu cầu không hợp lệ'];
const INTERNAL: [string, string] = ['INTERNAL', 'Lỗi hệ thống'];

/** The parts of the Express request/response the filter uses (no @types/express needed). */
interface HttpRequest {
  id?: unknown;
}
interface HttpResponse {
  setHeader(name: string, value: string): void;
  status(code: number): HttpResponse;
  type(contentType: string): HttpResponse;
  json(body: unknown): unknown;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  request_id?: string;
  errors?: readonly FieldError[];
  [extension: string]: unknown;
}

/**
 * Every error leaves the API as `application/problem+json` (RFC 9457, api-contract §3). Nothing
 * about the cause of a 5xx (stack, SQL, table names) reaches the client; it goes to the log only.
 */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  constructor(private readonly logger: LoggerService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<HttpRequest>();
    const res = http.getResponse<HttpResponse>();
    const problem = this.toProblem(exception);
    if (problem.code === 'DB_BUSY' || problem.code === 'DB_TIMEOUT')
      res.setHeader('Retry-After', '1');
    if (req.id !== undefined) problem.request_id = String(req.id);
    res.status(problem.status).type('application/problem+json').json(problem);
  }

  private toProblem(exception: unknown): Problem {
    if (exception instanceof AppError && exception.status >= 500) {
      // A 5xx AppError may wrap an internal cause: keep its status, never its title/detail/errors.
      this.logger.error({ err: { name: 'AppError', code: exception.code } }, 'server error');
      const [code, title] = BY_STATUS[exception.status] ?? INTERNAL;
      return { type: TYPE_BASE + slug(code), title, status: exception.status, code };
    }
    if (exception instanceof AppError) {
      return {
        type: TYPE_BASE + slug(exception.code),
        title: exception.title,
        status: exception.status,
        code: exception.code,
        ...(exception.detail === undefined ? {} : { detail: exception.detail }),
        ...(exception.errors === undefined ? {} : { errors: exception.errors }),
        ...(exception.extensions ?? {}),
      };
    }
    if (exception instanceof HttpException) {
      // A deliberate 5xx (e.g. /ready while the DB is down) keeps its status, coded INTERNAL.
      const status = exception.getStatus();
      const [code, title] = BY_STATUS[status] ?? (status >= 500 ? INTERNAL : FALLBACK);
      return { type: TYPE_BASE + slug(code), title, status, code };
    }
    const retryable = retryableDatabaseFailure(exception);
    if (retryable) {
      this.logger.warn(
        { err: { code: (exception as { code?: unknown }).code ?? 'QUERY_TIMEOUT' } },
        'retryable database error',
      );
      return { type: TYPE_BASE + slug(retryable.code), ...retryable };
    }
    // Name and SQLSTATE only: driver messages can quote row values.
    const err = exception as { name?: unknown; code?: unknown };
    this.logger.error(
      { err: { name: String(err?.name ?? typeof exception), code: err?.code } },
      'unhandled error',
    );
    const [code, title] = INTERNAL;
    return { type: TYPE_BASE + slug(code), title, status: 500, code };
  }
}

const slug = (code: string) => code.toLowerCase().replaceAll('_', '-');
