import { Injectable } from '@nestjs/common';
import { ConfigMissingError, ConfigReader } from '../cfg';
import { type TxContext, businessDate } from '../../platform';

/**
 * Shift windows of "đúng ca" (AF-012, FR-QR-02): `config_value` key `shift.<code>`, text `HH:MM-HH:MM` in Vietnam
 * local time; an end not after the start means the shift ends the next day. When no version is in force the fallback
 * below is used so a fresh database still works (ASSUMPTION: the SRS gives no hours). A task without a shift code may
 * be scanned during the whole day. A code with neither a value nor a fallback opens nothing.
 *
 * PROPOSAL (reading of D-081): "đúng ca" is the hours of the shift, not a date. An overdue task may be scanned in the
 * shift hours of any day after its due day (it keeps its overdue flag); nothing opens before the due day.
 */
export const SHIFT_FALLBACK: Readonly<Record<string, string>> = {
  morning: '06:00-14:00',
  afternoon: '14:00-22:00',
  night: '22:00-06:00',
};
const WHOLE_DAY = '00:00-00:00';
const WINDOW = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MS = 86_400_000;

/** The window of `text` on `date` (YYYY-MM-DD, UTC+7, no daylight saving); `[from, to)`. */
export function shiftWindow(date: string, text: string): { from: Date; to: Date } | undefined {
  const m = WINDOW.exec(text.trim());
  if (!m) return undefined;
  const at = (h: string, min: string) => new Date(`${date}T${h}:${min}:00+07:00`);
  const from = at(m[1]!, m[2]!);
  let to = at(m[3]!, m[4]!);
  if (to <= from) to = new Date(to.getTime() + DAY_MS);
  return { from, to };
}

@Injectable()
export class ShiftSettings {
  constructor(private readonly config: ConfigReader) {}

  /** Is `now` inside a window of shift `code` that starts on `dueDate` or later? */
  async isInShift(
    tx: TxContext,
    code: string | null,
    dueDate: string,
    buildingId: string,
    now: Date,
  ): Promise<boolean> {
    // A window lasts at most a day, so only one starting on the Vietnam day of `now` or the day before can hold it.
    for (const date of [businessDate(now), businessDate(new Date(now.getTime() - DAY_MS))]) {
      if (date < dueDate) continue;
      const text = code === null ? WHOLE_DAY : await this.hours(tx, code, date, buildingId);
      const window = text === undefined ? undefined : shiftWindow(date, text);
      if (window !== undefined && window.from <= now && now < window.to) return true;
    }
    return false;
  }

  private async hours(
    tx: TxContext,
    code: string,
    date: string,
    buildingId: string,
  ): Promise<string | undefined> {
    try {
      return await this.config.text(tx, `shift.${code}`, date, buildingId);
    } catch (err) {
      if (err instanceof ConfigMissingError) return SHIFT_FALLBACK[code];
      throw err;
    }
  }
}
