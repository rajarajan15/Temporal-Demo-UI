import type { CardFormValues } from '../components/CardFields';

export const suffix = () => Math.random().toString(36).slice(2, 6);

export type ScenarioId =
  | 'approved'
  | 'review'
  | 'rejected'
  | 'sanctions'
  | 'fraud'
  | 'frozen'
  | 'credit-approved'
  | 'credit-offer'
  | 'credit-decline'
  | 'missing-docs';

export interface Scenario {
  id: ScenarioId;
  icon: string;
  title: string;
  text: string;
  expect: string;
  apply: (v: CardFormValues) => CardFormValues;
}

/**
 * Words in references steer the test partners: "review" or "reject" for KYC, "match" for sanctions,
 * "recentchange" for fraud, "frozen" for the account. The income band steers credit.
 */
const STEER = /^(review|reject|match|recentchange)-?/i;
const baseCustomer = (ref: string) => ref.replace(STEER, '').replace(/^customer-?/i, '') || suffix();
const baseAccount = (ref: string) => (ref.replace(/^frozen-?/i, '') || 'account-1');

const debit = (v: CardFormValues): CardFormValues => ({
  ...v,
  fundingType: 'DEBIT',
  productCode: v.productCode.includes('DEBIT') ? v.productCode : 'PHYSICAL_DEBIT_STANDARD',
  accountRef: baseAccount(v.accountRef),
});
const credit = (v: CardFormValues, incomeBand: CardFormValues['incomeBand'], documents = 'income-declaration-1'): CardFormValues => ({
  ...v,
  fundingType: 'CREDIT',
  productCode: v.productCode.includes('CREDIT') ? v.productCode : 'PHYSICAL_CREDIT_STANDARD',
  accountRef: baseAccount(v.accountRef),
  customerRef: `customer-${baseCustomer(v.customerRef)}`,
  incomeBand,
  documentRefs: documents,
});

export const SCENARIOS: Scenario[] = [
  {
    id: 'approved',
    icon: '✓',
    title: 'Debit, all clear',
    text: 'Every check passes',
    expect: 'In "ask me" mode you approve each check; then the card goes to the bureau and courier (demo panel buttons).',
    apply: (v) => ({ ...debit(v), customerRef: `customer-${baseCustomer(v.customerRef)}` }),
  },
  {
    id: 'review',
    icon: '?',
    title: 'KYC needs review',
    text: 'Identity check can\'t decide',
    expect: 'Parks for an operator even in automatic mode.',
    apply: (v) => ({ ...debit(v), customerRef: `review-${baseCustomer(v.customerRef)}` }),
  },
  {
    id: 'rejected',
    icon: '✕',
    title: 'KYC rejects',
    text: 'Identity check fails',
    expect: 'Rejected with the reason shown to the customer.',
    apply: (v) => ({ ...debit(v), customerRef: `reject-${baseCustomer(v.customerRef)}` }),
  },
  {
    id: 'sanctions',
    icon: '⚑',
    title: 'Sanctions match',
    text: 'A possible screening match',
    expect: 'A person must clear or reject it.',
    apply: (v) => ({ ...debit(v), customerRef: `match-${baseCustomer(v.customerRef)}` }),
  },
  {
    id: 'fraud',
    icon: '⚠',
    title: 'Fraud signal',
    text: 'Recent mobile change',
    expect: 'Clear, hold or reject. Held requests wait for a second look.',
    apply: (v) => ({ ...debit(v), customerRef: `recentchange-${baseCustomer(v.customerRef)}` }),
  },
  {
    id: 'frozen',
    icon: '❄',
    title: 'Frozen account',
    text: 'Debit account not eligible',
    expect: 'Rejected at the account check.',
    apply: (v) => ({ ...debit(v), customerRef: `customer-${baseCustomer(v.customerRef)}`, accountRef: `frozen-${baseAccount(v.accountRef)}` }),
  },
  {
    id: 'credit-approved',
    icon: '₹',
    title: 'Credit, approved',
    text: 'High income',
    expect: 'The requested limit is approved.',
    apply: (v) => credit(v, 'HIGH'),
  },
  {
    id: 'credit-offer',
    icon: '↓',
    title: 'Credit, lower offer',
    text: 'Low income',
    expect: 'A lower limit is offered; the customer accepts or declines it.',
    apply: (v) => credit(v, 'LOW'),
  },
  {
    id: 'credit-decline',
    icon: '✕',
    title: 'Credit, declined',
    text: 'No income',
    expect: 'Rejected, with the reason in writing.',
    apply: (v) => credit(v, 'NONE'),
  },
  {
    id: 'missing-docs',
    icon: '📄',
    title: 'Missing document',
    text: 'No income declaration',
    expect: 'Waits for the customer; expires if it never arrives.',
    apply: (v) => credit(v, 'HIGH', ''),
  },
];

/** The scenario is derived from the values, so editing a field never leaves a stale selection. */
export function scenarioOf(v: CardFormValues): ScenarioId {
  const ref = v.customerRef.toLowerCase();
  if (v.fundingType === 'CREDIT') {
    if (!v.documentRefs.trim()) return 'missing-docs';
    if (v.incomeBand === 'LOW') return 'credit-offer';
    if (v.incomeBand === 'NONE') return 'credit-decline';
    return 'credit-approved';
  }
  if (ref.startsWith('reject')) return 'rejected';
  if (ref.startsWith('review')) return 'review';
  if (ref.startsWith('match')) return 'sanctions';
  if (ref.startsWith('recentchange')) return 'fraud';
  if (v.accountRef.toLowerCase().startsWith('frozen')) return 'frozen';
  return 'approved';
}
