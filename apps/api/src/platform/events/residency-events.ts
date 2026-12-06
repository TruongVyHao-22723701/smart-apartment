/**
 * Residency approval events (D-171): RES publishes them in its own transaction, NTF turns them into
 * personal notifications (RES, layer 2, may not import NTF). Ids and states only, no personal data;
 * `reason` is the rejection text staff are told not to put personal data in (D-022).
 */
export interface ResidencyRequestedPayload {
  residencyId: string;
  buildingId: string;
  actorUserId: string;
}

export interface ResidencyDecidedPayload {
  residencyId: string;
  personId: string;
  status: 'active' | 'rejected';
  createdByUserId: string;
  actorUserId: string;
  reason?: string;
}

export interface HouseholdRequestChangedPayload {
  requestId: string;
  buildingId: string;
  requesterUserId: string;
  status: 'submitted' | 'verified' | 'approved' | 'rejected';
  actorUserId: string;
}

/** A vehicle request was decided or a vehicle stopped (G1). The resident is told by residency; no plate in the event. */
export interface VehicleDecidedPayload {
  vehicleId: string;
  residencyId: string;
  status: 'approved' | 'rejected' | 'ended';
  actorUserId: string;
  reason?: string;
}

/** LC-03: staff issued, locked or marked lost a card of a relation. No card number in the event. */
export interface CardChangedPayload {
  cardId: string;
  residencyId: string;
  kind: string;
  status: 'issued' | 'locked' | 'lost';
  actorUserId: string;
}

declare module './event-bus' {
  interface DomainEvents {
    ResidencyRequested: ResidencyRequestedPayload;
    ResidencyDecided: ResidencyDecidedPayload;
    HouseholdRequestChanged: HouseholdRequestChangedPayload;
    VehicleDecided: VehicleDecidedPayload;
    CardChanged: CardChangedPayload;
  }
}
