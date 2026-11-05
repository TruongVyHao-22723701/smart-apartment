// Pure helpers of CFG: value types and their text form. No database, no Nest.

/** `config_value.value_type` (DBML). A tier set is `water_tier` on a request only (never in config_value). */
export const VALUE_TYPES = ['int', 'decimal', 'bool', 'text', 'duration'] as const;
export type ConfigValueType = (typeof VALUE_TYPES)[number];
export const REQUEST_VALUE_TYPES = [...VALUE_TYPES, 'water_tier'] as const;
export type RequestValueType = (typeof REQUEST_VALUE_TYPES)[number];

/** `config_key.category` (DBML enum `config_category`). */
export const CATEGORIES = [
  'money',
  'deadline',
  'resident_rights',
  'technical',
  'unclassified',
] as const;
export type ConfigCategory = (typeof CATEGORIES)[number];

/** Key of the water tier set in the catalogue; its value lives in `water_tier`, not `config_value`. */
export const WATER_TIER_KEY = 'fee.water.tiers';

const INT = /^-?\d{1,15}$/;
const DECIMAL = /^-?\d{1,12}(\.\d{1,6})?$/;
/** ISO-8601 subset (PROPOSAL, S02 Q4): `P7D`, `PT30M`, `P1DT12H`, `PT90S`; at least one component. */
const DURATION = /^P(?:(\d{1,6})D)?(?:T(?:(\d{1,6})H)?(?:(\d{1,6})M)?(?:(\d{1,6})S)?)?$/;
const MAX_TEXT = 500;

/** Seconds in an ISO-8601 subset duration, or `undefined` when the text is not one. */
export function parseDuration(text: string): number | undefined {
  const m = DURATION.exec(text);
  if (
    !m ||
    (m[1] === undefined && m[2] === undefined && m[3] === undefined && m[4] === undefined)
  ) {
    return undefined;
  }
  if (text.endsWith('T')) return undefined;
  const n = (v: string | undefined) => (v === undefined ? 0 : Number(v));
  return n(m[1]) * 86_400 + n(m[2]) * 3_600 + n(m[3]) * 60 + n(m[4]);
}

/** `true` when `text` is a well-formed value of `type` (the service refuses anything else). */
export function isValidValue(type: ConfigValueType, text: string): boolean {
  switch (type) {
    case 'int':
      return INT.test(text) && Number.isSafeInteger(Number(text));
    case 'decimal':
      return DECIMAL.test(text);
    case 'bool':
      return text === 'true' || text === 'false';
    case 'text':
      return text.trim().length > 0 && text.length <= MAX_TEXT;
    case 'duration':
      return parseDuration(text) !== undefined;
  }
}

export const isValueType = (v: string): v is ConfigValueType =>
  (VALUE_TYPES as readonly string[]).includes(v);
