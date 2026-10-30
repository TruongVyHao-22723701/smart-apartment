/** Time zone of every business date (Asia/Ho_Chi_Minh, UTC+7, no daylight saving). */
export const BUSINESS_TZ = 'Asia/Ho_Chi_Minh';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar date `YYYY-MM-DD` of an instant in Vietnam. */
export const businessDate = (instant: Date): string => dateFormat.format(instant);

/**
 * Port for "now". Code asks the clock instead of calling `new Date()`, so tests can move time,
 * for example across 00:00 Vietnam time.
 */
export abstract class Clock {
  abstract now(): Date;

  /** Today's date in Vietnam. */
  today(): string {
    return businessDate(this.now());
  }
}

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}

/** Test clock: stands still until set or advanced. */
export class FixedClock extends Clock {
  constructor(private instant: Date) {
    super();
  }

  now(): Date {
    return new Date(this.instant);
  }

  set(instant: Date): void {
    this.instant = new Date(instant);
  }

  advance(ms: number): void {
    this.instant = new Date(this.instant.getTime() + ms);
  }
}
