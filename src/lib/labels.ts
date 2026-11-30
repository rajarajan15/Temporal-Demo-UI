import type { CardStatus, RequestStatus, ReviewAction, ReviewKind, StepState } from '../api/types';
import { SPEC_STEPS } from './steps';

/** Step names by code, for steps without a spec ID (undo steps) and the frozen virtual flow. */
export const STEP_LABELS: Record<string, string> = {
  validateRequest: 'Validate request',
  runKyc: 'KYC check',
  createCard: 'Create card',
  awaitConfirmation: 'Processor confirmation',
  setLimits: 'Set limits',
  activateCard: 'Activate card',
  sendNotification: 'Notify customer',
  cancelCard: 'Undo: cancel card',
  resetLimits: 'Undo: reset limits',
  deactivateCard: 'Undo: deactivate card',
  blockOldCard: 'Block old card',
  issueNewCard: 'Issue replacement card',
  linkCards: 'Link old and new card',
  releaseApplication: 'Undo: release the application',
  closeCardAccount: 'Undo: close the card account',
  reverseFee: 'Undo: reverse the fee',
  releaseCard: 'Undo: close the card record',
  findExpiringCards: 'Find cards nearing expiry',
  startRenewals: 'Start one renewal per card',
};

export const UNDO_STEPS = new Set([
  'cancelCard',
  'resetLimits',
  'deactivateCard',
  'releaseApplication',
  'closeCardAccount',
  'reverseFee',
  'releaseCard',
]);

/** A step's plain name: by spec ID when it has one, by code otherwise. */
export const stepLabel = (name: string, specId?: string | null) =>
  (specId && SPEC_STEPS[specId]?.name) || STEP_LABELS[name] || name;

export const STATUS_LABELS: Record<CardStatus, string> = {
  REQUESTED: 'Requested',
  KYC_PASSED: 'KYC passed',
  CREATED: 'Inactive',
  UNDER_REVIEW: 'Under review',
  ACTIVE: 'Active',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  BLOCKED: 'Hotlisted (permanently blocked)',
  PERSONALIZED: 'Personalised',
  IN_PRODUCTION: 'In production',
  SHIPPED: 'Dispatched',
  DELIVERED: 'Delivered',
  TEMP_LOCKED: 'Temporarily locked',
  REPLACED: 'Replaced',
  EXPIRED: 'Expired',
  CLOSED: 'Closed',
  PRODUCED: 'Produced',
  PRODUCTION_FAILED: 'Production failed',
  RETURNED: 'Returned',
};

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  RECEIVED: 'Received',
  IN_CHECKS: 'In checks',
  PENDING_CUSTOMER: 'Waiting for the customer',
  IN_REVIEW: 'In review',
  APPROVED: 'Approved',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
};

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function statusTone(status: string | undefined | null, finished?: boolean): Tone {
  switch (status) {
    case 'ACTIVE':
    case 'COMPLETED':
      return 'success';
    case 'REJECTED':
    case 'BLOCKED':
    case 'PRODUCTION_FAILED':
      return 'danger';
    case 'CANCELLED':
    case 'CLOSED':
    case 'REPLACED':
    case 'EXPIRED':
      return 'neutral';
    case 'TEMP_LOCKED':
    case 'RETURNED':
    case 'PENDING_CUSTOMER':
    case 'IN_REVIEW':
      return 'warning';
    case 'UNDER_REVIEW':
      // Final UNDER_REVIEW means COMPENSATION_FAILED / REPLACEMENT_FAILED.
      return finished ? 'danger' : 'warning';
    default:
      return 'info';
  }
}

export const STEP_STATE_TONE: Record<StepState, Tone> = {
  PENDING: 'neutral',
  RUNNING: 'info',
  WAITING: 'info',
  PARKED: 'warning',
  DONE: 'success',
  FAILED: 'danger',
  COMPENSATING: 'warning',
  COMPENSATED: 'neutral',
  SKIPPED: 'neutral',
};

/** Reasons a request ended, in plain words for the customer and the operator. */
export const REASON_LABELS: Record<string, string> = {
  INVALID_REQUEST: 'The request was invalid.',
  INVALID_PRODUCT: 'That product is not offered for this card type.',
  LIMIT_EXCEEDS_POLICY: 'The requested limit is above policy.',
  KYC_REJECTED: 'The identity check failed.',
  KYC_NEEDS_REVIEW: 'The identity check needs a person.',
  CONFIRMATION_TIMEOUT: 'The processor did not confirm the card in time.',
  RETRIES_EXHAUSTED: 'A step kept failing and retries ran out.',
  REJECTED_BY_REVIEWER: 'An operator rejected the request.',
  CANCELLED_BY_REQUEST: 'Cancelled at the customer\'s request.',
  CANCELLED_BY_OPERATOR: 'An operator cancelled it.',
  COMPENSATION_FAILED: 'Undoing failed. Manual clean-up is needed.',
  REPLACEMENT_FAILED: 'The replacement could not be started.',
  CARD_NOT_FOUND: 'The card does not exist.',
  ACCOUNT_INELIGIBLE: 'The account is not eligible for a debit card (frozen, dormant or closed).',
  DUPLICATE_REQUEST: 'There is already an open request for this account and product.',
  KYC_INCOMPLETE: 'Identity verification is not complete.',
  KYC_DOCUMENTS_INVALID: 'The identity documents could not be accepted.',
  KYC_OUTDATED: 'Identity verification is out of date.',
  SANCTIONS_MATCH: 'Screening found a match that could not be cleared.',
  SCREENING_UNRESOLVED: 'Screening could not be completed.',
  FRAUD_RISK: 'The request was declined for security reasons.',
  IDENTITY_MISMATCH: 'The identity details did not match.',
  INSUFFICIENT_INCOME: 'Income does not support a credit limit.',
  POOR_REPAYMENT_HISTORY: 'The repayment history does not meet policy.',
  CREDIT_POLICY_NOT_MET: 'Credit policy was not met.',
  POLICY_NOT_MET: 'The bank\'s card policy was not met.',
  DOCUMENTS_INVALID: 'The documents could not be accepted.',
  ACCOUNT_NOT_IN_GOOD_STANDING: 'The account is not in good standing.',
  TOO_MANY_REISSUES: 'Too many replacement cards in a short time.',
  INFO_NOT_PROVIDED: 'The information asked for did not arrive in time.',
  OFFER_DECLINED: 'The customer declined the offered limit.',
  OFFER_NOT_ANSWERED: 'The offer was not answered in time.',
  BUREAU_REJECTED: 'The card bureau rejected the order.',
  PRODUCTION_FAILED: 'The card could not be produced. It was closed and the fee reversed.',
  DELIVERY_FAILED: 'The card could not be delivered. It was destroyed and the fee reversed.',
  OTP_LOCKED: 'Too many wrong one-time passwords.',
  NOT_ACTIVATED: 'The card was not activated in time, so it was blocked.',
  NOT_ACTIVATED_NO_CONSENT: 'The credit card was not activated and consent was not given, so it was closed at no cost.',
  SUPERSEDED_BY_RECOVERY: 'A problem case for this card took over.',
  INVALID_CARD_STATE: 'The card is not in a state that allows this.',
  MOVED_TO_RECOVERY: 'The card is not held, so it was treated as lost and a problem case was opened.',
  RENEWAL_DECLINED: 'The customer declined the renewal. The card ends at its expiry.',
  MISSING_ITEMS: 'Some items are missing.',
};

export const reasonLabel = (code: string) => REASON_LABELS[code] ?? `Refused by a partner (${code}).`;

export interface KindInfo {
  title: string;
  help: string;
  /** Who acts. SYSTEM kinds are answered through the OTP screen. */
  who: 'OPERATOR' | 'CUSTOMER' | 'SYSTEM';
}

/** Every pause a request can make. A unit test keeps this in step with the backend's ReviewKind. */
export const REVIEW_KIND: Record<ReviewKind, KindInfo> = {
  KYC_REVIEW: { who: 'OPERATOR', title: 'KYC review', help: 'Is the customer\'s identity verified and current?' },
  CONFIRMATION_TIMEOUT: { who: 'OPERATOR', title: 'Confirmation timeout', help: 'The processor did not confirm in time.' },
  RETRIES_EXHAUSTED: { who: 'OPERATOR', title: 'A step needs you', help: 'A step kept failing, or a partner went quiet. Retry, or cancel and undo.' },
  SANCTIONS_REVIEW: { who: 'OPERATOR', title: 'Sanctions screening', help: 'A possible match must be reviewed by a person.' },
  FRAUD_REVIEW: { who: 'OPERATOR', title: 'Fraud check', help: 'Look for risk such as a recent mobile or address change.' },
  FRAUD_HOLD: { who: 'OPERATOR', title: 'On fraud hold', help: 'Held for review. Clear or reject when you are sure.' },
  CREDIT_DECISION: { who: 'OPERATOR', title: 'Credit decision', help: 'Approve the limit, offer a lower one, or reject.' },
  LIMIT_OFFER: { who: 'CUSTOMER', title: 'A lower limit is offered', help: 'Accept the offered limit, or decline it.' },
  FINAL_DECISION: { who: 'OPERATOR', title: 'Final decision', help: 'Approve, reject, or ask the customer for more information. You cannot approve a request you raised.' },
  MORE_INFO: { who: 'CUSTOMER', title: 'More information needed', help: 'The bank needs something more before it can continue.' },
  ELIGIBILITY_REVIEW: { who: 'OPERATOR', title: 'Eligibility', help: 'Account and card in good standing, KYC current, no fraud flag.' },
  BUREAU_REJECTED: { who: 'OPERATOR', title: 'Bureau rejected the order', help: 'Correct and resend, or cancel (the card is closed and the fee reversed).' },
  PRODUCTION_FAILING: { who: 'OPERATOR', title: 'Production keeps failing', help: 'Remake once more, or cancel (the card is closed and the fee reversed).' },
  ACTIVATION: { who: 'CUSTOMER', title: 'Your card has arrived', help: 'Activate it in the app.' },
  OTP_ENTRY: { who: 'SYSTEM', title: 'Enter the one-time password', help: 'We sent a code to your phone.' },
  OTP_LOCKED: { who: 'OPERATOR', title: 'Locked after wrong codes', help: 'Verify the customer more strongly, then reset, or cancel.' },
  PIN_ENTRY: { who: 'CUSTOMER', title: 'Set your PIN', help: 'Choose a 4-digit PIN.' },
  CONTROLS: { who: 'CUSTOMER', title: 'Card controls', help: 'Choose where the card can be used, or keep the safe defaults.' },
  CREDIT_OTP_CONSENT: { who: 'CUSTOMER', title: 'Keep your credit card?', help: 'It was not activated in time. Consent with a one-time password to keep it; otherwise it is closed at no cost.' },
  RENEWAL_OFFER: { who: 'CUSTOMER', title: 'Your card is being renewed', help: 'A new card is on its way. You can decline before it is sent.' },
  CASE_FOUND: { who: 'CUSTOMER', title: 'Did you find the card?', help: 'It is temporarily locked.' },
  CASE_TRANSACTIONS: { who: 'CUSTOMER', title: 'Recent transactions', help: 'Do you recognise every recent transaction?' },
  CASE_CAPTURED: { who: 'OPERATOR', title: 'Card captured by an ATM', help: 'Return it to the verified customer, or destroy it.' },
  CASE_NEXT: { who: 'CUSTOMER', title: 'What next?', help: 'Choose a new card, or nothing. Choosing a new card is your consent to issue it.' },
};

/** Button labels and styles per action. */
export const ACTION: Record<ReviewAction, { label: string; style: string; done: string }> = {
  APPROVE: { label: 'Approve', style: 'btn-primary', done: 'Approved.' },
  REJECT: { label: 'Reject', style: 'btn-danger-ghost', done: 'Rejected.' },
  RETRY: { label: 'Retry', style: 'btn-primary', done: 'Retrying.' },
  CANCEL: { label: 'Cancel and undo', style: 'btn-danger-ghost', done: 'Cancelling and undoing.' },
  CLEAR: { label: 'Clear', style: 'btn-primary', done: 'Cleared.' },
  HOLD: { label: 'Hold for review', style: 'btn-secondary', done: 'On hold.' },
  APPROVE_LIMIT: { label: 'Approve limit', style: 'btn-primary', done: 'Limit approved.' },
  OFFER_LOWER_LIMIT: { label: 'Offer lower limit', style: 'btn-secondary', done: 'Lower limit offered to the customer.' },
  REQUEST_INFO: { label: 'Ask for more information', style: 'btn-secondary', done: 'The customer has been asked.' },
  ACCEPT: { label: 'Accept', style: 'btn-primary', done: 'Accepted.' },
  DECLINE: { label: 'Decline', style: 'btn-danger-ghost', done: 'Declined.' },
  PROVIDE_INFO: { label: 'Send the information', style: 'btn-primary', done: 'Sent.' },
  START: { label: 'Activate card', style: 'btn-primary', done: 'Activation started.' },
  PIN_SET: { label: 'Set PIN', style: 'btn-primary', done: 'PIN set.' },
  SAVE: { label: 'Save controls', style: 'btn-primary', done: 'Controls saved.' },
  SKIP: { label: 'Keep defaults', style: 'btn-secondary', done: 'Defaults kept.' },
  CONSENT: { label: 'Keep my card', style: 'btn-primary', done: 'Consent given.' },
  CONTINUE: { label: 'Send me the new card', style: 'btn-primary', done: 'The renewal continues.' },
  FOUND: { label: 'I found it', style: 'btn-primary', done: 'Unlocking after verification.' },
  NOT_FOUND: { label: 'Still missing', style: 'btn-danger-ghost', done: 'The card will be blocked for good.' },
  ALL_MINE: { label: 'All are mine', style: 'btn-primary', done: 'Thanks.' },
  REPORT_UNKNOWN: { label: 'Some are not mine', style: 'btn-danger-ghost', done: 'A dispute has been flagged.' },
  RETURN_TO_CUSTOMER: { label: 'Return to customer', style: 'btn-primary', done: 'Returning after verification.' },
  DESTROY: { label: 'Destroy', style: 'btn-danger-ghost', done: 'Destroyed and blocked.' },
  NOTHING: { label: 'Nothing for now', style: 'btn-secondary', done: 'No new card.' },
  REPLACEMENT: { label: 'Send a replacement', style: 'btn-primary', done: 'Replacement started.' },
  REISSUE: { label: 'Send a new card', style: 'btn-primary', done: 'Reissue started.' },
  OTP_VERIFIED: { label: 'Verified', style: 'btn-primary', done: 'Verified.' },
  OTP_WRONG: { label: 'Wrong code', style: 'btn-danger-ghost', done: 'Wrong code.' },
};

/** Human messages for error codes returned by the API. */
export const ERROR_MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Could not reach the dev server.',
  BACKEND_UNREACHABLE: 'The backend is not reachable. Is it running (infra\\scripts\\restart-all.cmd)?',
  UNKNOWN_TENANT: 'Unknown bank.',
  INVALID_REQUEST: 'The backend rejected the request as invalid.',
  UNSUPPORTED_CARD_TYPE: 'Only physical debit and credit cards are supported here.',
  CONSENT_REQUIRED: 'Consent must be given explicitly.',
  ENGINE_UNAVAILABLE: 'The workflow engine (Temporal) is unavailable. Try again shortly.',
  WORKER_UNAVAILABLE: 'The worker is unavailable. The decision may still be applied later. Retry with the same key.',
  PROGRESS_UNAVAILABLE: 'The worker is down. The request continues when it returns.',
  PARTNER_UNAVAILABLE: 'The partner services (mocks) are not reachable.',
  NOT_FOUND: 'Not found for this bank. Closed requests are deleted after 24 hours (Temporal retention).',
  CARD_NOT_FOUND: 'That card does not exist for this bank.',
  WORKFLOW_FAILED: 'Backend defect: the workflow failed.',
  NO_REVIEW_PENDING: 'Nothing to decide. Someone may already have decided.',
  NO_OTP_PENDING: 'No code is expected right now.',
  NO_OTP_SENT: 'No code has been sent yet.',
  ACTION_NOT_ALLOWED: 'That action is not allowed here.',
  ROLE_NOT_ALLOWED: 'This decision belongs to the other side (customer or operator). Switch view in the top bar.',
  REASON_REQUIRED: 'Choose a reason for the rejection.',
  LIMIT_REQUIRED: 'Enter the limit to offer.',
  SELF_APPROVAL_NOT_ALLOWED: 'You raised this request, so you cannot approve it. Change "Acting as" to another operator.',
  ALREADY_FINISHED: 'The request has already finished.',
  CANNOT_CANCEL: 'The card is already with the card bureau, so the request cannot be cancelled. Close or block the card from its card page instead.',
  EVENT_NOT_POSSIBLE_NOW: 'That event is not possible right now.',
  RESULT_UNAVAILABLE: 'The result is temporarily unavailable.',
  SCHEDULE_UNAVAILABLE: 'The schedule is unavailable.',
};

export const errorMessage = (code: string) => ERROR_MESSAGES[code] ?? code;
