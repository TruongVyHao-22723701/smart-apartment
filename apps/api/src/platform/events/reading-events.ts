/**
 * `ReadingsLocked` (DATA-2): MTR publishes it in the transaction that completes the lock approval of a
 * period (FR-MTR-07). The AI module turns it into a background job (A3 on the period just locked), so
 * MTR needs no import of AI. Ids and the period code only, no personal data (D-022).
 */
export interface ReadingsLockedPayload {
  periodId: string;
  /** `YYYY-MM`. */
  periodCode: string;
  actorUserId: string;
}

declare module './event-bus' {
  interface DomainEvents {
    ReadingsLocked: ReadingsLockedPayload;
  }
}
