/** One `errors[]` item of a problem response (api-contract §3). */
export interface FieldError {
  field: string;
  code: string;
}

/**
 * A business or request error with a stable `code` (api-contract §3). The problem filter turns it
 * into `application/problem+json`; `detail` is shown to the user, so it must hold no PII of others.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly title: string,
    readonly detail?: string,
    readonly errors?: readonly FieldError[],
  ) {
    super(`${code}: ${title}`);
    this.name = 'AppError';
  }
}
