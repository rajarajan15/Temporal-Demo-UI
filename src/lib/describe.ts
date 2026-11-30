import type { Progress } from '../api/types';
import type { Tone } from './labels';
import { REQUEST_STATUS_LABELS, REVIEW_KIND, reasonLabel, stepLabel, STATUS_LABELS, UNDO_STEPS } from './labels';
import { JOURNEY_LABELS, WAITING_ON } from './steps';
import type { TrackedItem } from './store';
import type { View } from './view';

export const plainReason = (code: string | null | undefined) => (code ? reasonLabel(code) : '');

export interface Description {
  tone: Tone;
  icon: string;
  title: string;
  text: string;
}

/** Who must act now, from the pending decision: the customer, an operator (OTP entry is the customer's). */
export function pendingSide(p: Progress): 'CUSTOMER' | 'OPERATOR' | null {
  if (p.finished || !p.pendingReview) return null;
  const who = REVIEW_KIND[p.pendingReview.kind]?.who ?? p.pendingReview.actor;
  return who === 'OPERATOR' ? 'OPERATOR' : 'CUSTOMER';
}

export function describeProgress(p: Progress, view: View = 'operator'): Description {
  const journey = p.journey ? JOURNEY_LABELS[p.journey] : 'Request';
  if (!p.finished && p.pendingReview) {
    const kind = REVIEW_KIND[p.pendingReview.kind];
    const side = pendingSide(p);
    const mine = (side === 'OPERATOR') === (view === 'operator');
    return {
      tone: 'warning',
      icon: '!',
      title: mine ? kind?.title ?? 'Waiting for a decision' : side === 'OPERATOR' ? 'Waiting for the bank' : 'Waiting for the customer',
      text: mine
        ? kind?.help ?? ''
        : side === 'OPERATOR'
          ? `${kind?.title ?? 'A decision'}: an operator is looking at it. Switch to the Operator view to decide.`
          : `${kind?.title ?? 'A customer action'}: switch to the Customer view to act as the customer.`,
    };
  }
  if (!p.finished) {
    const undoing = p.steps.some((s) => (UNDO_STEPS.has(s.name) || s.stage === 'UNDO') && s.state !== 'PENDING');
    if (undoing) return { tone: 'warning', icon: '↺', title: 'Undoing completed steps…', text: 'The request is being rolled back.' };
    const current = p.steps.find((s) => ['RUNNING', 'WAITING', 'PARKED'].includes(s.state) && !s.parentSpecId?.length)
      ?? p.steps.find((s) => ['RUNNING', 'WAITING', 'PARKED'].includes(s.state));
    const who = current?.waitingOn ? WAITING_ON[current.waitingOn] : null;
    return {
      tone: 'info',
      icon: '',
      title: `${journey} in progress`,
      text: current
        ? `${current.specId ? `Step ${current.specId}: ` : ''}${stepLabel(current.name, current.specId)}${who ? `. ${who}.` : '.'}`
        : 'Starting up…',
    };
  }
  const reason = plainReason(p.reasonCode);
  switch (p.requestStatus ?? (p.status === 'ACTIVE' ? 'COMPLETED' : p.status)) {
    case 'COMPLETED':
      return {
        tone: p.status === 'ACTIVE' || p.journey === 'RECOVERY' || p.journey === 'RENEWAL_SWEEP' ? 'success' : 'neutral',
        icon: '✓',
        title: p.journey === 'RECOVERY' ? 'Case closed' : p.journey === 'RENEWAL_SWEEP' ? 'Renewal check finished'
          : p.status === 'ACTIVE' ? 'Card is active' : `${journey} finished`,
        text: reason || (p.card ? `Card status: ${STATUS_LABELS[p.status] ?? p.status}.` : ''),
      };
    case 'REJECTED':
      return { tone: 'danger', icon: '✕', title: 'Request rejected', text: withUndo(reason, p) };
    case 'EXPIRED':
      return { tone: 'neutral', icon: '⏱', title: 'Request expired', text: withUndo(reason, p) };
    case 'CANCELLED':
      return { tone: 'neutral', icon: '–', title: 'Request ended', text: withUndo(reason, p) };
    case 'IN_REVIEW':
    case 'UNDER_REVIEW':
      return { tone: 'danger', icon: '!', title: 'Needs manual clean-up', text: reason };
    default:
      return { tone: 'neutral', icon: '', title: REQUEST_STATUS_LABELS[p.requestStatus ?? 'COMPLETED'] ?? p.status, text: reason };
  }
}

function withUndo(text: string, p: Progress) {
  return p.steps.some((s) => (UNDO_STEPS.has(s.name) || s.stage === 'UNDO') && s.state === 'COMPENSATED')
    ? `${text} Everything already done has been undone.`
    : text;
}

/** One-line summary for list rows. */
export function describeItem(i: TrackedItem): string {
  if (i.gone) return 'Removed by the backend after 24 hours (Temporal retention)';
  if (i.parked && !i.finished) return i.pendingActor === 'CUSTOMER' ? 'Waiting for the customer' : 'Waiting for an operator';
  if (!i.finished) return 'In progress…';
  if (i.lastStatus === 'ACTIVE' && i.journey !== 'RECOVERY') return 'Card is active';
  return plainReason(i.reasonCode) || (i.requestStatus ? REQUEST_STATUS_LABELS[i.requestStatus] : 'Finished');
}

/** Needs someone in this view: an operator decision, or a customer action. */
export const needsDecision = (i: TrackedItem, view: View = 'operator') =>
  !i.gone &&
  ((i.parked && !i.finished && (view === 'operator' ? i.pendingActor === 'OPERATOR' : i.pendingActor !== 'OPERATOR')) ||
    (view === 'operator' && i.finished && i.lastStatus === 'UNDER_REVIEW'));
