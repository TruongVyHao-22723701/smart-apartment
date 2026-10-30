import { AppError } from '../errors/app-error';

/** A job payload: ids and small counters only (D-022, DBML job_queue note). */
export type JobPayload = Record<string, number | string | readonly (number | string)[]>;

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const ID = /^(?:[0-9]{1,19}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
/** ISO-like slot of a scheduled job, for example `2026-11-02T00:00`. */
const SLOT = /^[0-9]{4}-[0-9]{2}-[0-9]{2}(?:T[0-9]{2}:[0-9]{2})?$/;
const MAX_KEYS = 20;
const MAX_IDS = 1000;

const isId = (value: unknown): boolean =>
  (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) ||
  (typeof value === 'string' && ID.test(value));

/**
 * Allowed shapes, decided by the key so free text cannot slip in:
 * `*_id` an id, `*_ids` an array of ids, `version`/`chunk` a non-negative integer, `slot` a date slot.
 * Anything else (names, phone numbers, notes) is rejected: that is a programming error, not user input.
 */
export function assertIdOnlyPayload(payload: unknown): asserts payload is JobPayload {
  const bad = (reason: string): never => {
    throw new AppError(500, 'JOB_PAYLOAD_INVALID', 'Payload của job không hợp lệ', reason);
  };
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return bad('payload must be an object');
  }
  const entries = Object.entries(payload);
  if (entries.length > MAX_KEYS) bad('too many keys');
  for (const [key, value] of entries) {
    if (!KEY.test(key)) bad(`key "${key}" is not snake_case`);
    if (key === 'slot') {
      if (typeof value !== 'string' || !SLOT.test(value)) bad('slot must be a date slot');
    } else if (key === 'version' || key === 'chunk') {
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
        bad(`${key} must be a non-negative integer`);
      }
    } else if (key.endsWith('_ids')) {
      if (!Array.isArray(value) || value.length > MAX_IDS || !value.every(isId)) {
        bad(`${key} must be an array of ids`);
      }
    } else if (key.endsWith('_id') || key === 'requested_by') {
      if (!isId(value)) bad(`${key} must be an id`);
    } else {
      bad(`key "${key}" is not an id field`);
    }
  }
}
