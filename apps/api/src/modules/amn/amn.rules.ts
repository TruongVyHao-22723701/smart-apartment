import { type Selectable, sql } from 'kysely';
import type { DB, TxContext } from '../../platform';
import type { AmenityRuleDto, BookingMode } from './amn.dto';

/** A DATE column as plain `YYYY-MM-DD` (never a JS Date: a time zone must not move the day). */
const dateText = (column: string) => sql<string>`to_char(${sql.ref(column)}, 'YYYY-MM-DD')`;

export type RuleRow = Omit<Selectable<DB['amenity_rule']>, 'effective_from' | 'mode'> & {
  effective_from: string;
  mode: BookingMode;
};

const COLUMNS = [
  'id',
  'amenity_id',
  'mode',
  'open_time',
  'close_time',
  'slot_minutes',
  'capacity',
  'quota_count',
  'quota_period',
  'buffer_minutes',
  'requires_approval',
  'cancel_before_minutes',
  'noshow_threshold',
  'rules_text',
  'created_by',
  'created_at',
] as const;

/** The rule version in force on a local date: the latest `effective_from` not after it (FR-CFG-01). */
export async function ruleOn(
  tx: TxContext,
  amenityId: string,
  localDate: string,
): Promise<RuleRow | undefined> {
  return tx.db
    .selectFrom('amenity_rule')
    .select(COLUMNS)
    .select(dateText('effective_from').as('effective_from'))
    .where('amenity_id', '=', amenityId)
    .where(sql<boolean>`effective_from <= ${localDate}::date`)
    .orderBy('effective_from', 'desc')
    .limit(1)
    .executeTakeFirst() as Promise<RuleRow | undefined>;
}

/** Rule versions of the given amenities that start after `localDate`, earliest first per amenity. */
export async function rulesAfter(
  tx: TxContext,
  amenityIds: readonly string[],
  localDate: string,
): Promise<RuleRow[]> {
  if (amenityIds.length === 0) return [];
  return tx.db
    .selectFrom('amenity_rule')
    .select(COLUMNS)
    .select(dateText('effective_from').as('effective_from'))
    .where('amenity_id', 'in', [...amenityIds])
    .where(sql<boolean>`effective_from > ${localDate}::date`)
    .orderBy('effective_from')
    .execute() as Promise<RuleRow[]>;
}

/** Rule versions in force on a local date, for several amenities (one query). */
export async function rulesOn(
  tx: TxContext,
  amenityIds: readonly string[],
  localDate: string,
): Promise<Map<string, RuleRow>> {
  const out = new Map<string, RuleRow>();
  if (amenityIds.length === 0) return out;
  const rows = (await tx.db
    .selectFrom('amenity_rule')
    .select(COLUMNS)
    .select(dateText('effective_from').as('effective_from'))
    .where('amenity_id', 'in', [...amenityIds])
    .where(sql<boolean>`effective_from <= ${localDate}::date`)
    .orderBy('effective_from')
    .execute()) as RuleRow[];
  for (const r of rows) out.set(r.amenity_id, r); // ascending: the last one per amenity wins
  return out;
}

const hhmm = (t: string | null) => (t === null ? null : t.slice(0, 5));

export const ruleDto = (r: RuleRow): AmenityRuleDto => ({
  id: r.id,
  effective_from: r.effective_from,
  mode: r.mode,
  open_time: hhmm(r.open_time),
  close_time: hhmm(r.close_time),
  slot_minutes: r.slot_minutes,
  capacity: r.capacity,
  quota_count: r.quota_count,
  quota_period: r.quota_period,
  buffer_minutes: r.buffer_minutes,
  requires_approval: r.requires_approval,
  cancel_before_minutes: r.cancel_before_minutes,
  noshow_threshold: r.noshow_threshold,
  rules_text: r.rules_text,
});
