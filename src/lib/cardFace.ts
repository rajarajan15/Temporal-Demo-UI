import type { CardState, CardStatus } from '../api/types';

/** What is printed on a card. Of the card number, the UI only ever has the last four digits. */

const FIRST = ['Asha', 'Ravi', 'Meera', 'Arjun', 'Kavya', 'Nikhil', 'Divya', 'Rohan', 'Leela', 'Vikram', 'Anita', 'Sanjay'];
const LAST = ['Menon', 'Iyer', 'Kapoor', 'Das', 'Nair', 'Reddy', 'Shah', 'Bose', 'Rao', 'Pillai', 'Verma', 'Joshi'];

/**
 * A made-up name, always the same for one customer reference. The platform holds only a reference to
 * the verified name, so the real one never reaches this page.
 */
export function demoName(customerRef: string | null | undefined): string {
  if (!customerRef) return 'Card holder';
  let h = 2166136261;
  for (let i = 0; i < customerRef.length; i++) h = Math.imul(h ^ customerRef.charCodeAt(i), 16777619) >>> 0;
  return `${FIRST[h % FIRST.length]} ${LAST[Math.floor(h / FIRST.length) % LAST.length]}`;
}

/** "•••• •••• •••• 1234", or all masked when the last four are not known. */
export const maskedNumber = (last4?: string | null) => `•••• •••• •••• ${/^\d{4}$/.test(last4 ?? '') ? last4 : '••••'}`;

/** Expiry as printed on a card: MM/YY. */
export function expiryOnCard(millis: number | null | undefined): string {
  if (!millis) return '––/––';
  const d = new Date(millis);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear() % 100).padStart(2, '0')}`;
}

export type FaceTone = 'live' | 'coming' | 'locked' | 'ended';

/** How the card looks in each status, and the ribbon across it (none when it simply works). */
export function faceOf(status: CardStatus): { tone: FaceTone; ribbon: string | null } {
  switch (status) {
    case 'ACTIVE':
      return { tone: 'live', ribbon: null };
    case 'TEMP_LOCKED':
      return { tone: 'locked', ribbon: 'Locked' };
    case 'BLOCKED':
      return { tone: 'ended', ribbon: 'Blocked for good' };
    case 'REPLACED':
      return { tone: 'ended', ribbon: 'Replaced' };
    case 'EXPIRED':
      return { tone: 'ended', ribbon: 'Expired' };
    case 'CLOSED':
    case 'CANCELLED':
    case 'REJECTED':
      return { tone: 'ended', ribbon: 'Closed' };
    case 'SHIPPED':
      return { tone: 'coming', ribbon: 'On its way' };
    case 'DELIVERED':
      return { tone: 'coming', ribbon: 'Ready to activate' };
    case 'RETURNED':
      return { tone: 'coming', ribbon: 'Returned' };
    case 'PRODUCTION_FAILED':
      return { tone: 'coming', ribbon: 'Being remade' };
    default:
      return { tone: 'coming', ribbon: 'Being made' };
  }
}

export const hasEnded = (c: Pick<CardState, 'status'>) => faceOf(c.status).tone === 'ended';

/** Cards someone can use or will get first, ended ones last; the server's order otherwise. */
export const sortCards = (cards: CardState[]) => {
  const order: FaceTone[] = ['live', 'locked', 'coming', 'ended'];
  return [...cards].sort((a, b) => order.indexOf(faceOf(a.status).tone) - order.indexOf(faceOf(b.status).tone));
};
