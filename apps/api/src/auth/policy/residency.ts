import { Injectable } from '@nestjs/common';
import { type DateText, ResidencyReader, type ResidencyView } from './types';

/** `from <= day` and (`to` is open or `day <= to`): both ends included (D-093, FR-RES-05). */
export function dayInRange(day: DateText, from: DateText, to: DateText | null): boolean {
  // Text comparison is right only for plain dates. A Date or ISO timestamp from a reader would
  // move a boundary by a day without any error (L6-09), so refuse anything else.
  for (const d of [day, from, to]) {
    if (d !== null && !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      throw new Error(`not a YYYY-MM-DD date: ${String(d)}`);
    }
  }
  return from <= day && (to === null || day <= to);
}

/**
 * A relation that gives rights on `today`: status `active` and today inside [valid_from, valid_to].
 * `today` is the Vietnam business date, so the rights end at 00:00 the day after `valid_to`.
 */
export const isEffective = (r: ResidencyView, today: DateText): boolean =>
  r.status === 'active' && dayInRange(today, r.validFrom, r.validTo);

/** Stub for L0A (tests) until the RES module brings the real reader in S01-2. */
@Injectable()
export class InMemoryResidencyReader extends ResidencyReader {
  constructor(private readonly rows: ResidencyView[] = []) {
    super();
  }

  add(...rows: ResidencyView[]): this {
    this.rows.push(...rows);
    return this;
  }

  forPerson(personId: string): Promise<readonly ResidencyView[]> {
    return Promise.resolve(this.rows.filter((r) => r.personId === personId));
  }
}

/** Default binding before S01-2: nobody has a residency, so residents are denied (fail closed). */
@Injectable()
export class NoResidencyReader extends ResidencyReader {
  forPerson(): Promise<readonly ResidencyView[]> {
    return Promise.resolve([]);
  }
}
