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

declare module './event-bus' {
  interface DomainEvents {
    ResidencyRequested: ResidencyRequestedPayload;
    ResidencyDecided: ResidencyDecidedPayload;
    HouseholdRequestChanged: HouseholdRequestChangedPayload;
  }
}
