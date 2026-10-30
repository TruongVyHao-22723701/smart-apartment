import { BUSINESS_TZ } from '../clock/clock';

export type SlotUnit = 'minute' | 'hour' | 'day';

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Slot label of an instant in Vietnam time, for example `2026-11-02T07:30` (minute). */
export function cronSlot(instant: Date, unit: SlotUnit): string {
  const p = Object.fromEntries(parts.formatToParts(instant).map((x) => [x.type, x.value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  if (unit === 'day') return day;
  return unit === 'hour' ? `${day}T${p.hour}:00` : `${day}T${p.hour}:${p.minute}`;
}

/**
 * `dedupe_key` of a scheduled job: `cron:<kind>:<slot>` (SEQ-F5). A second tick in the same slot, or
 * a second instance, finds the key taken and enqueues nothing. A stopped machine catches up on the
 * latest slot only.
 */
export function cronDedupeKey(kind: string, instant: Date, unit: SlotUnit): string {
  return `cron:${kind}:${cronSlot(instant, unit)}`;
}
