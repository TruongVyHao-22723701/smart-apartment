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
    // Unknown keys are client-chosen text: cap their length so the answer stays small.
    const field = (parent === '' ? error.property : `${parent}.${error.property}`).slice(0, 64);
    // A missing value fails its type check first; report it as `required`, not `is_string`.
    const missing = error.value === undefined && !error.constraints?.whitelistValidation;
    return [
      ...Object.keys(error.constraints ?? {}).map((constraint) => ({
        field,
        code: missing ? 'required' : fieldCode(constraint),
      })),
      ...toFieldErrors(error.children ?? [], field),
    ];
  });
}

/** At most this many field errors are returned (review L8-05). */
const MAX_FIELD_ERRORS = 20;

/**
 * The global validation pipe (T08-L0A-8, api-contract §3): unknown fields are rejected, types are
 * converted, and any failure becomes a 400 `BAD_REQUEST` with a field-level `errors[]`: api-contract
 * §3 keeps 400 for malformed input and 422 for business rules (`REASON_REQUIRED`, …), which
 * services throw themselves; ui-flows §5 shows field errors from a 400.
 * Nested objects need `@ValidateNested()` + `@Type()`, otherwise their keys are not checked.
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
        400,
        'BAD_REQUEST',
        'Dữ liệu gửi lên không hợp lệ',
        undefined,
        toFieldErrors(errors).slice(0, MAX_FIELD_ERRORS),
      ),
  });
}
