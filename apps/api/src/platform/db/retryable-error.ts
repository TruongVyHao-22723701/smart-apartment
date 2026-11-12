export interface RetryableDatabaseFailure {
  status: 409 | 503;
  code: 'DB_BUSY' | 'DB_TIMEOUT';
  title: string;
}

/** Match stable SQLSTATEs; only node-pg's client timeout has no SQLSTATE. Never echo SQL/values. */
export function retryableDatabaseFailure(error: unknown): RetryableDatabaseFailure | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === '55P03' || code === '40P01' || code === '40001') {
    return { status: 409, code: 'DB_BUSY', title: 'Dữ liệu đang được xử lý, hãy thử lại' };
  }
  if (code === '57014' || (error instanceof Error && error.message === 'Query read timeout')) {
    return { status: 503, code: 'DB_TIMEOUT', title: 'Truy vấn tạm thời quá hạn, hãy thử lại' };
  }
  return undefined;
}
