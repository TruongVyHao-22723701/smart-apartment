import { AppError } from '../errors/app-error';
import type { TxContext } from '../tx/tx-context';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

/** Role code of the BQT step (security-design §2: BQT_REP). PROPOSAL: the BQT step is decided by it. */
export const BQT_STEP_ROLE = 'BQT_REP';

/**
 * The person acting, as plain values so `platform` does not import `auth` (layering). The caller takes
 * them from the verified session; `roles` are the role codes the user holds in the request's scope.
 */
export interface ApprovalActor {
  userId: string;
  roles: readonly string[];
}

/**
 * Switches read at decision time (D-018, FR-AUTH-04). Config is not built yet (slice L1), so the
 * default implementation is fixed: separation ON, BQT step OFF. Replaced by a config-backed one later.
 */
export abstract class ApprovalSettingsPort {
  abstract separationOfDuties(tx: TxContext, buildingId: string | null): Promise<boolean>;
  abstract bqtStepEnabled(tx: TxContext, buildingId: string | null): Promise<boolean>;
}

export interface CreateApprovalRequest {
  /** For example `adjustment`, `fee_batch` (DBML list, at most 40 characters). */
  subjectType: string;
  subjectId: string;
  buildingId?: string;
  /** Default 1; a resubmission after a rejection uses the previous round + 1 (D-075). */
  round?: number;
  /** Role that decides step 1 (for example `BQL_HEAD`). */
  stepRole: string;
  /** The maker. */
  requestedBy: string;
  /**
   * Only flows whose BQT_REP has a `*_bqt` action may get a step 2 when the BQT switch is on (D-134).
   * Default false: any other subject would be left with a step nobody can decide.
   */
  bqtEligible?: boolean;
}

export interface ApprovalView {
  id: string;
  subjectType: string;
  subjectId: string;
  buildingId: string | null;
  step: 1 | 2;
  round: number;
  stepRole: string;
  status: ApprovalStatus;
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  reason: string | null;
}

export interface DecideRequest {
  approvalId: string;
  decision: 'approved' | 'rejected';
  actor: ApprovalActor;
  /**
   * Required (non-blank) when rejecting; at most 500 characters. Stored in `approval_request` and in the
   * append-only `audit_log`: it must not contain personal data (D-022); UIs should say so.
   */
  reason?: string;
}

export interface DecideResult {
  approval: ApprovalView;
  /** true when this decision completed the chain (the last required step is approved). */
  chainApproved: boolean;
  /** true when the decider is the maker and separation is configured off (audited). */
  separationWaived: boolean;
}

export class SeparationOfDutiesError extends AppError {
  constructor() {
    super(
      403,
      'SEPARATION_OF_DUTIES',
      'Người duyệt phải khác người đề nghị',
      'Tách lập/duyệt đang bật (FR-AUTH-04)',
    );
    this.name = 'SeparationOfDutiesError';
  }
}

/**
 * Shared approval service (D-082). Every method runs in the caller's transaction, so the decision,
 * its audit rows and the business effect commit or roll back together. Port + `PgApprovalService`.
 */
export abstract class ApprovalPort {
  /**
   * Creates the pending step 1 row, and the pending step 2 (BQT) row when the BQT step is on.
   * 409 `APPROVAL_PENDING` while any round of the subject is pending (PROPOSAL, advisory lock); 409
   * `APPROVAL_DUPLICATE` when an explicit round already exists. Default round = last round + 1.
   */
  abstract create(tx: TxContext, request: CreateApprovalRequest): Promise<ApprovalView[]>;

  /**
   * Approves or rejects one pending step; locks all rows of the round in step order. The service does
   * not know buildings: the caller must first authorize the action on the loaded row (`get`, with its
   * `buildingId`) through Policy, and pass only the roles the user holds in that building (L7-07).
   * While separation is on, the maker cannot approve or reject (withdraw with `cancelPending`), and a
   * later step cannot be decided by someone who decided an earlier step of the round. With separation
   * off these are allowed and audited as `separation_disabled`. Errors: 404 `APPROVAL_NOT_FOUND`,
   * 409 `APPROVAL_NOT_PENDING` (no double decision), 409 `APPROVAL_STEP_ORDER` (step 2 before step 1),
   * 403 `FORBIDDEN` (actor lacks the step role), 403 `SEPARATION_OF_DUTIES`, 422 `VALIDATION` (no reason).
   * Rejecting step 1 cancels a pending step 2.
   */
  abstract decide(tx: TxContext, request: DecideRequest): Promise<DecideResult>;

  /**
   * Cancels every pending step of a subject (a maker's withdrawal, or the residency ended). `actor` null =
   * system. `reason` is required (non-blank, at most 500 characters, no personal data).
   * Returns the number of cancelled rows.
   */
  abstract cancelPending(
    tx: TxContext,
    subject: { subjectType: string; subjectId: string },
    actor: { userId: string | null; reason: string },
  ): Promise<number>;

  abstract get(tx: TxContext, approvalId: string): Promise<ApprovalView | null>;

  abstract listForSubject(
    tx: TxContext,
    subject: { subjectType: string; subjectId: string },
  ): Promise<ApprovalView[]>;
}
