/**
 * `ResidencyEnded` (data-model §4.1, §6A mechanism B): RES publishes it in the transaction that sets a
 * relation to `ended`; QR, AMN and the vehicle module subscribe (in later slices) to revoke what hangs
 * on the relation. Ids and dates only, no personal data. Handlers must be idempotent, must not lock
 * against the order, and must not call back into the publisher.
 */
export interface ResidencyEndedPayload {
  residencyId: string;
  personId: string;
  unitId: string;
  buildingId: string;
  /** Last day of the relation, `YYYY-MM-DD`. */
  validTo: string;
  /** true when `validTo` was already in the past on the day of the request (FR-RES-10). */
  retroactive: boolean;
}

declare module './event-bus' {
  interface DomainEvents {
    ResidencyEnded: ResidencyEndedPayload;
  }
}
