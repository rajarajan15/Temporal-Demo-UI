// Shapes from frontend-context.md sections 4 and 5, including the physical card journeys (Milestone 4).

export const TENANTS = ['bank-a', 'bank-b'] as const;
export type Tenant = (typeof TENANTS)[number];

/** Physical debit and credit only. Virtual cards are switched off for this demo (they come back later). */
export const PRODUCT_CODES = [
  'PHYSICAL_DEBIT_STANDARD',
  'PHYSICAL_DEBIT_PREMIUM',
  'PHYSICAL_CREDIT_STANDARD',
  'PHYSICAL_CREDIT_PREMIUM',
] as const;
export type ProductCode = (typeof PRODUCT_CODES)[number];

export type FundingType = 'DEBIT' | 'CREDIT';
export type DecisionMode = 'ASK' | 'AUTOMATIC';
export type Journey = 'ISSUE' | 'REPLACE' | 'REISSUE' | 'RENEW' | 'RECOVERY' | 'RENEWAL_SWEEP';
export type Actor = 'CUSTOMER' | 'OPERATOR' | 'SYSTEM';
export type Channel = 'APP' | 'NET_BANKING' | 'BRANCH' | 'PHONE' | 'STAFF';
export type DeliveryMethod = 'COURIER' | 'POST' | 'BRANCH';
export type IncomeBand = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';

export type CardStatus =
  | 'REQUESTED'
  | 'KYC_PASSED'
  | 'CREATED'
  | 'UNDER_REVIEW'
  | 'ACTIVE'
  | 'REJECTED'
  | 'CANCELLED'
  | 'BLOCKED'
  | 'PERSONALIZED'
  | 'IN_PRODUCTION'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'TEMP_LOCKED'
  | 'REPLACED'
  | 'EXPIRED'
  | 'CLOSED'
  | 'PRODUCED'
  | 'PRODUCTION_FAILED'
  | 'RETURNED';

export type RequestStatus =
  | 'RECEIVED'
  | 'IN_CHECKS'
  | 'PENDING_CUSTOMER'
  | 'IN_REVIEW'
  | 'APPROVED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'CANCELLED';

export type StepState =
  | 'PENDING'
  | 'RUNNING'
  | 'WAITING'
  | 'PARKED'
  | 'DONE'
  | 'FAILED'
  | 'COMPENSATING'
  | 'COMPENSATED'
  | 'SKIPPED';

export interface Step {
  name: string;
  state: StepState;
  lastErrorCode: string | null;
  startedAtMillis: number | null;
  finishedAtMillis: number | null;
  /** Spec step ID ("12", "C4", "P10"). Null on the virtual flow. */
  specId?: string | null;
  stage?: string | null;
  parentSpecId?: string | null;
  attempt?: number | null;
  /** CUSTOMER, OPERATOR, BUREAU, COURIER, PROCESSOR or SYSTEM */
  waitingOn?: string | null;
  /** A short code or reference, never free text. */
  note?: string | null;
}

export const REVIEW_KINDS = [
  'KYC_REVIEW',
  'CONFIRMATION_TIMEOUT',
  'RETRIES_EXHAUSTED',
  'SANCTIONS_REVIEW',
  'FRAUD_REVIEW',
  'FRAUD_HOLD',
  'CREDIT_DECISION',
  'LIMIT_OFFER',
  'FINAL_DECISION',
  'MORE_INFO',
  'ELIGIBILITY_REVIEW',
  'BUREAU_REJECTED',
  'PRODUCTION_FAILING',
  'ACTIVATION',
  'OTP_ENTRY',
  'OTP_LOCKED',
  'PIN_ENTRY',
  'CONTROLS',
  'CREDIT_OTP_CONSENT',
  'RENEWAL_OFFER',
  'CASE_FOUND',
  'CASE_TRANSACTIONS',
  'CASE_CAPTURED',
  'CASE_NEXT',
] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

export type ReviewAction =
  | 'APPROVE'
  | 'REJECT'
  | 'RETRY'
  | 'CANCEL'
  | 'CLEAR'
  | 'HOLD'
  | 'APPROVE_LIMIT'
  | 'OFFER_LOWER_LIMIT'
  | 'REQUEST_INFO'
  | 'ACCEPT'
  | 'DECLINE'
  | 'PROVIDE_INFO'
  | 'START'
  | 'PIN_SET'
  | 'SAVE'
  | 'SKIP'
  | 'CONSENT'
  | 'CONTINUE'
  | 'FOUND'
  | 'NOT_FOUND'
  | 'ALL_MINE'
  | 'REPORT_UNKNOWN'
  | 'RETURN_TO_CUSTOMER'
  | 'DESTROY'
  | 'NOTHING'
  | 'REPLACEMENT'
  | 'REISSUE'
  | 'OTP_VERIFIED'
  | 'OTP_WRONG';

export interface PendingReview {
  kind: ReviewKind;
  step: string | null;
  reasonCode: string | null;
  sinceMillis: number | null;
  actor?: Actor;
  allowedActions?: ReviewAction[];
  recommendation?: string | null;
  rejectReasons?: string[];
  deadlineMillis?: number | null;
}

export interface Card {
  cardId: string;
  token: string | null;
}

export interface Progress {
  status: CardStatus;
  reasonCode: string | null;
  card: Card | null;
  steps: Step[];
  pendingReview: PendingReview | null;
  finished: boolean;
  requestStatus?: RequestStatus | null;
  journey?: Journey | null;
  facts?: Record<string, string> | null;
}

export interface Decision {
  action: ReviewAction;
  reviewer: string;
  role: Actor;
  reasonCode?: string;
  limitMinor?: number;
  controls?: string;
}

export interface CreatePhysicalBody {
  cardType: 'PHYSICAL';
  fundingType: FundingType;
  productCode: string;
  customerRef: string;
  accountRef: string;
  channel: Channel;
  raisedBy?: string;
  nameRef: string;
  addressRef: string;
  deliveryMethod: DeliveryMethod;
  incomeBand?: IncomeBand;
  requestedLimitMinor?: number;
  disclosureVersion: string;
  consentGiven: boolean;
  consentVersion: string;
  documentRefs: string[];
  decisionMode: DecisionMode;
  demoPaceSeconds: number;
}

export interface CreateCardReply {
  requestId: string;
  status: CardStatus;
  journey?: Journey;
}

export interface StartReply {
  requestId: string;
  journey: Journey;
  oldCardId?: string;
  status: string;
}

/** Current card state, owned by the processor for now (amendment A17). No card number. */
export interface CardState {
  cardId: string;
  status: CardStatus;
  fundingType: FundingType | null;
  productCode: string | null;
  customerRef: string | null;
  accountRef: string | null;
  originRequestId: string | null;
  expiresAtMillis: number | null;
  pinState: 'NONE' | 'PENDING' | 'SET' | 'BLOCKED' | null;
  replacedBy: string | null;
  replaces: string | null;
  used: boolean;
  controls: string | null;
  sequence: number;
  /** Last four digits of the card number. The rest never leaves the processor. */
  last4?: string | null;
}

export interface ListItem {
  requestId: string;
  journey: Journey;
  cardStatus: CardStatus;
  pendingActor: 'OPERATOR' | 'CUSTOMER' | 'NONE' | null;
  customerRef: string | null;
  cardId: string | null;
  workflowType: string;
  running: boolean;
  startedAtMillis: number;
  closedAtMillis: number | null;
}

export const PROBLEM_REASONS = [
  'MISPLACED',
  'LOST',
  'STOLEN',
  'FRAUD',
  'FORGOT_PIN',
  'PIN_ATTEMPTS_EXCEEDED',
  'DAMAGED',
  'NOT_RECEIVED',
  'CLOSE_REQUESTED',
] as const;
export type ProblemReason = (typeof PROBLEM_REASONS)[number] | 'CAPTURED_BY_ATM';

export interface NextEvent {
  type: string;
  source: 'BUREAU' | 'COURIER';
  ref: string;
  cardId: string | null;
}

export interface ProductionOrder {
  requestId: string;
  cardId: string | null;
  bureauRef: string | null;
  bureauState: string | null;
  courierRef: string | null;
  courierState: string | null;
  trackingRef: string | null;
  batchRef: string | null;
  ordered: number;
  produced: number;
  failed: number;
  dispatches: number;
}

export type DiscrepancyType = 'UNKNOWN_TO_PLATFORM' | 'MISSING_AT_PROCESSOR' | 'STATUS_MISMATCH';

export interface Discrepancy {
  cardId: string;
  type: DiscrepancyType;
  processorStatus: string | null;
  platformStatus: string | null;
}

export interface ReconReport {
  tenantId: string;
  businessDate: string;
  processorCards: number;
  platformCards: number;
  pagesRead: number;
  discrepancyCount: number;
  discrepancies: Discrepancy[];
}

export type ReconStatus = 'RUNNING' | 'COMPLETED' | 'FAILED';

export interface ReconResult {
  status: ReconStatus;
  report?: ReconReport;
}

export interface ReconStartReply {
  runId: string;
  status: 'RUNNING' | 'ALREADY_STARTED';
}

export interface ScheduleTriggerReply {
  scheduleId: string;
  result: string;
}
