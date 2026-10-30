import { type ValidationError, ValidationPipe } from '@nestjs/common';
import { AppError, type FieldError } from './app-error';

/** class-validator constraint key (`isString`, `maxLength`) to the snake_case code of api §3. */
const FIELD_CODE: Record<string, string> = {
  whitelistValidation: 'not_allowed',
  isNotEmpty: 'required',
  isDefined: 'required',
};
const fieldCode = (constraint: string): string =>
  FIELD_CODE[constraint] ?? constraint.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/**
 * Flattens class-validator errors to `errors[]` items. Only the field path and a constraint code
 * leave the server: class-validator messages can quote the submitted value, so they are dropped.
 */
export function toFieldErrors(errors: readonly ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((error) => {
    const field = parent === '' ? error.property : `${parent}.${error.property}`;
    return [
      ...Object.keys(error.constraints ?? {}).map((constraint) => ({
        field,
        code: fieldCode(constraint),
      })),
      ...toFieldErrors(error.children ?? [], field),
    ];
  });
}

/**
 * The global validation pipe (T08-L0A-8, api-contract §3): unknown fields are rejected, types are
 * converted, and any failure becomes a 422 `VALIDATION_FAILED` with a field-level `errors[]`.
 */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    // One code per field: the first failed constraint (decorators run bottom-up).
    stopAtFirstError: true,
    exceptionFactory: (errors) =>
      new AppError(
        422,
        'VALIDATION_FAILED',
        'Dữ liệu gửi lên không hợp lệ',
        undefined,
        toFieldErrors(errors),
      ),
  });
}
