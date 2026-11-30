import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_NUMBER_IN_REF, CARD_NUMBER_IN_TEXT, isSafeRef, KEY_PATTERN, newKey } from '../api/client';
import { REVIEW_KINDS, type CardState, type CardStatus, type Progress, type Step } from '../api/types';
import { checkCardForm, toBody, toMinor, type CardFormValues } from '../components/CardFields';
import { DEFAULTS } from '../pages/NewCardPage';
import { demoName, expiryOnCard, faceOf, maskedNumber, sortCards } from './cardFace';
import { describeItem, describeProgress, needsDecision, pendingSide, plainReason } from './describe';
import { ACTION, REASON_LABELS, REVIEW_KIND, STATUS_LABELS } from './labels';
import { SCENARIOS, scenarioOf } from './scenarios';
import { remainingCalls, type ActiveRule } from './simState';
import { SPEC_STEPS, stageStates } from './steps';
import type { TrackedItem } from './store';

const form = (o: Partial<CardFormValues> = {}): CardFormValues => ({
  ...DEFAULTS('customer-1'),
  disclosureSeen: true,
  consentGiven: true,
  ...o,
});

const step = (name: string, state: Step['state'], extra: Partial<Step> = {}): Step => ({
  name,
  state,
  lastErrorCode: null,
  startedAtMillis: null,
  finishedAtMillis: null,
  ...extra,
});

const progress = (o: Partial<Progress> = {}): Progress => ({
  status: 'REQUESTED',
  reasonCode: null,
  card: null,
  steps: [],
  pendingReview: null,
  finished: false,
  journey: 'ISSUE',
  requestStatus: 'IN_CHECKS',
  facts: {},
  ...o,
});

describe('toMinor', () => {
  it.each([
    ['500', 50000],
    ['500.5', 50050],
    ['500.05', 50005],
    ['1,000.00', 100000],
    [' 0.01 ', 1],
  ])('%s -> %d', (input, expected) => expect(toMinor(input)).toBe(expected));

  it.each(['', 'abc', '1.234', '-5', '5.'])('rejects %j', (input) => expect(toMinor(input)).toBeNull());
});

describe('card-number guards mirror ApiResponses.java', () => {
  it('flags 13+ digits in references, allowing _ and - separators', () => {
    expect(CARD_NUMBER_IN_REF.test('4111111111111')).toBe(true);
    expect(CARD_NUMBER_IN_REF.test('4111-1111-1111-1111')).toBe(true);
    expect(CARD_NUMBER_IN_REF.test('customer-123456789012')).toBe(false); // 12 digits
  });
  it('also allows spaces and dots in free text', () => {
    expect(CARD_NUMBER_IN_TEXT.test('card 4111 1111 1111 1111 lost')).toBe(true);
    expect(CARD_NUMBER_IN_TEXT.test('4111.1111.1111.1')).toBe(true);
    expect(CARD_NUMBER_IN_TEXT.test('customer-request')).toBe(false);
  });
  it('isSafeRef applies the pattern and the guard', () => {
    expect(isSafeRef('ops-1')).toBe(true);
    expect(isSafeRef('has space')).toBe(false);
    expect(isSafeRef('x'.repeat(65))).toBe(false);
    expect(isSafeRef('acct-4111111111111111')).toBe(false);
  });
  it('generated request keys always pass the backend guard', () => {
    // ~2% of raw UUIDs fail it, so 20k draws would almost surely catch a regression.
    for (let i = 0; i < 20000; i++) {
      const k = newKey();
      expect(KEY_PATTERN.test(k) && isSafeRef(k)).toBe(true);
    }
  });
  it('a raw UUID can fail the guard (why newKey redraws)', () => {
    expect(isSafeRef('1b4e28ba-2fa1-4111-1111-111111111111')).toBe(false);
  });
});

describe('the apply form', () => {
  it('has a default for every field except consent and the fees, which are never assumed', () => {
    const c = checkCardForm(DEFAULTS());
    expect(Object.keys(c.errors).sort()).toEqual(['consentGiven', 'disclosureSeen']);
    expect(DEFAULTS().consentGiven).toBe(false);
    expect(DEFAULTS()).toMatchObject({ accountRef: 'account-1', addressRef: 'address-1', deliveryMethod: 'COURIER', channel: 'APP', productCode: 'PHYSICAL_DEBIT_STANDARD', requestedLimit: '500.00' });
    expect(DEFAULTS().customerRef).toMatch(/^customer-/);
  });
  it('accepts a complete form', () => expect(checkCardForm(form()).errors).toEqual({}));
  it('blocks what the API would refuse', () => {
    const c = checkCardForm(form({ customerRef: '', accountRef: 'a b', addressRef: '4111111111111111', channel: 'BRANCH', raisedBy: '' }));
    expect(Object.keys(c.errors).sort()).toEqual(['accountRef', 'addressRef', 'customerRef', 'raisedBy']);
  });
  it('sends staff and credit fields only when they apply', () => {
    const debit = toBody(form(), 'ASK', 0);
    expect(debit).toMatchObject({ cardType: 'PHYSICAL', fundingType: 'DEBIT', consentGiven: true });
    expect([debit.raisedBy, debit.incomeBand, debit.requestedLimitMinor]).toEqual([undefined, undefined, undefined]);
    const credit = toBody(form({ fundingType: 'CREDIT', productCode: 'PHYSICAL_CREDIT_STANDARD', channel: 'BRANCH' }), 'AUTOMATIC', 3);
    expect(credit).toMatchObject({ incomeBand: 'HIGH', requestedLimitMinor: 50000, raisedBy: 'staff-1', decisionMode: 'AUTOMATIC', demoPaceSeconds: 3 });
  });
  it('never sends a PIN, name or address field', () => {
    expect(Object.keys(toBody(form(), 'ASK', 0)).filter((k) => /pin|cvv|name$|address$/i.test(k))).toEqual([]);
  });
});

describe('scenarios', () => {
  it('each scenario produces values detected as that scenario', () => {
    for (const s of SCENARIOS) expect(scenarioOf(s.apply(form()))).toBe(s.id);
  });
  it('switching scenarios keeps the customer suffix and clears the account', () => {
    const review = SCENARIOS.find((s) => s.id === 'review')!.apply(form({ customerRef: 'customer-ab12' }));
    expect(review.customerRef).toBe('review-ab12');
    const back = SCENARIOS.find((s) => s.id === 'approved')!.apply(review);
    expect(back.customerRef).toBe('customer-ab12');
    const frozen = SCENARIOS.find((s) => s.id === 'frozen')!.apply(back);
    expect(SCENARIOS[0].apply(frozen).accountRef).toBe('account-1');
  });
});

describe('describeProgress', () => {
  const pending = (kind: (typeof REVIEW_KINDS)[number], actor: 'OPERATOR' | 'CUSTOMER' | 'SYSTEM') =>
    progress({ pendingReview: { kind, actor, step: null, reasonCode: null, sinceMillis: 1 } });

  it('names the step and who it waits for', () => {
    const d = describeProgress(progress({ steps: [step('awaitBureauReceipt', 'WAITING', { specId: '29', waitingOn: 'BUREAU' })] }));
    expect(d.text).toContain('Step 29');
    expect(d.text).toContain('card bureau');
  });
  it('tells each view whose turn it is', () => {
    expect(describeProgress(pending('KYC_REVIEW', 'OPERATOR'), 'operator').title).toBe('KYC review');
    expect(describeProgress(pending('KYC_REVIEW', 'OPERATOR'), 'customer').title).toBe('Waiting for the bank');
    expect(describeProgress(pending('LIMIT_OFFER', 'CUSTOMER'), 'operator').title).toBe('Waiting for the customer');
    expect(pendingSide(pending('OTP_ENTRY', 'SYSTEM'))).toBe('CUSTOMER');
  });
  it('shows the rejection reason and that steps were undone', () => {
    const d = describeProgress(
      progress({ finished: true, requestStatus: 'REJECTED', status: 'REJECTED', reasonCode: 'KYC_INCOMPLETE', steps: [step('releaseApplication', 'COMPENSATED', { stage: 'UNDO' })] }),
    );
    expect(d.tone).toBe('danger');
    expect(d.text).toContain('Identity verification');
    expect(d.text).toContain('undone');
  });
  it('covers the other endings', () => {
    expect(describeProgress(progress({ finished: true, requestStatus: 'COMPLETED', status: 'ACTIVE' })).title).toBe('Card is active');
    expect(describeProgress(progress({ finished: true, requestStatus: 'EXPIRED', reasonCode: 'NOT_ACTIVATED' })).text).toContain('blocked');
    expect(describeProgress(progress({ finished: true, requestStatus: 'IN_REVIEW', reasonCode: 'COMPENSATION_FAILED' })).title).toBe('Needs manual clean-up');
    expect(describeProgress(progress({ finished: true, journey: 'RECOVERY', requestStatus: 'COMPLETED', status: 'BLOCKED' })).title).toBe('Case closed');
  });
  it('falls back for unknown partner codes', () => expect(plainReason('SOMETHING_NEW')).toContain('SOMETHING_NEW'));
});

describe('stages', () => {
  const at = (stage: string, state: Step['state']) => step(stage, state, { stage });
  it('marks done, current and not started', () => {
    const s = stageStates([at('REQUEST', 'DONE'), at('CHECKS', 'PARKED'), at('CREATION', 'PENDING')], false, false);
    expect(s).toMatchObject({ REQUEST: 'done', CHECKS: 'current', CREATION: 'todo', DELIVERY: 'skipped' });
  });
  it('marks where a request ended early', () => {
    const s = stageStates([at('REQUEST', 'DONE'), at('CHECKS', 'FAILED'), at('CREATION', 'PENDING')], true, true);
    expect(s).toMatchObject({ CHECKS: 'failed', CREATION: 'todo' });
  });
});

describe('list helpers', () => {
  const item = (o: Partial<TrackedItem>): TrackedItem => ({ id: 'r1', tenant: 'bank-a', kind: 'card', createdAt: 0, updatedAt: 0, ...o });
  it('needsDecision follows the view', () => {
    expect(needsDecision(item({ parked: true, pendingActor: 'OPERATOR' }), 'operator')).toBe(true);
    expect(needsDecision(item({ parked: true, pendingActor: 'OPERATOR' }), 'customer')).toBe(false);
    expect(needsDecision(item({ parked: true, pendingActor: 'SYSTEM' }), 'customer')).toBe(true);
    expect(needsDecision(item({ finished: true, lastStatus: 'UNDER_REVIEW' }), 'operator')).toBe(true);
    expect(needsDecision(item({ parked: true, pendingActor: 'OPERATOR', gone: true }), 'operator')).toBe(false);
  });
  it('describeItem explains expiry', () => expect(describeItem(item({ gone: true }))).toContain('24 hours'));
});

// The backend is a sibling folder. These guards fail when it gains something the UI does not know.
const BACKEND = resolve(__dirname, '../../../Temporal');
const contract = (name: string) =>
  readFileSync(resolve(BACKEND, `contracts/src/main/java/com/occlet/issuance/contracts/${name}.java`), 'utf8');
const enumNames = (name: string) => [...contract(name).matchAll(/^ {4}([A-Z][A-Z_]+)(?=[(,;]|$)/gm)].map((m) => m[1]);

describe.skipIf(!existsSync(BACKEND))('in step with the backend', () => {
  it('every review kind has a title, help and the same actor', () => {
    const kinds = [...contract('ReviewKind').matchAll(/^ {4}([A-Z_]+)\(Actor\.([A-Z]+)/gm)].map((m) => [m[1], m[2]]);
    expect(kinds.length).toBeGreaterThan(20);
    expect(kinds.map(([k]) => k).sort()).toEqual([...REVIEW_KINDS].sort());
    for (const [k, actor] of kinds) expect(REVIEW_KIND[k as keyof typeof REVIEW_KIND].who, k).toBe(actor);
  });
  it('every action and card status has a label', () => {
    expect(enumNames('ReviewAction').filter((a) => !(a in ACTION))).toEqual([]);
    expect(enumNames('CardStatus').filter((a) => !(a in STATUS_LABELS))).toEqual([]);
  });
  it('every rejection reason has plain words', () => {
    const reasons = [...contract('RejectReasons').matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]);
    expect(reasons.filter((r) => !(r in REASON_LABELS))).toEqual([]);
  });
  it('every spec step has a name and a rule', () => {
    const spec = readFileSync(resolve(BACKEND, 'docs/PHYSICAL_CARD_SPEC.md'), 'utf8');
    const ids = [...spec.matchAll(/^\| ([CPIN]?\d{1,2}) \|/gm)].map((m) => m[1]);
    expect(ids.length).toBe(47 + 12 + 14 + 15 + 14);
    expect(ids.filter((id) => !SPEC_STEPS[id]?.rule)).toEqual([]);
  });
});

describe('remainingCalls', () => {
  const rule = (o: Partial<ActiveRule>): ActiveRule => ({
    mock: 'processor',
    op: 'createCard',
    title: 't',
    rule: {},
    times: 2,
    baseCalls: 5,
    at: 0,
    ...o,
  });
  it('counts down from the calls seen since the rule was set', () => {
    expect(remainingCalls(rule({}), { calls: { 'processor/createCard': 6 } })).toBe(1);
    expect(remainingCalls(rule({}), { calls: { 'processor/createCard': 9 } })).toBe(0);
  });
  it('is unknown for every-call rules or missing counters', () => {
    expect(remainingCalls(rule({ times: -1 }), { calls: {} })).toBeNull();
    expect(remainingCalls(rule({ baseCalls: null }), { calls: {} })).toBeNull();
    expect(remainingCalls(rule({}), null)).toBeNull();
  });
});

describe('card face', () => {
  it('shows only the last four digits, and nothing that is not four digits', () => {
    expect(maskedNumber('0042')).toBe('•••• •••• •••• 0042');
    expect(maskedNumber(undefined)).toBe('•••• •••• •••• ••••');
    expect(maskedNumber('9999100000000042')).toBe('•••• •••• •••• ••••');
  });

  it('prints the expiry as MM/YY', () => {
    expect(expiryOnCard(new Date(2029, 0, 15).getTime())).toBe('01/29');
    expect(expiryOnCard(null)).toBe('––/––');
  });

  it('gives a customer the same demo name every time', () => {
    expect(demoName('customer-1')).toBe(demoName('customer-1'));
    expect(demoName('customer-1')).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(new Set(Array.from({ length: 20 }, (_, i) => demoName(`customer-${i}`))).size).toBeGreaterThan(10);
  });

  it('marks every status but active, in words', () => {
    for (const status of Object.keys(STATUS_LABELS) as CardStatus[]) {
      expect(faceOf(status).ribbon === null, status).toBe(status === 'ACTIVE');
    }
    expect(faceOf('BLOCKED').tone).toBe('ended');
    expect(faceOf('TEMP_LOCKED').tone).toBe('locked');
  });

  it('lists usable cards first and ended ones last', () => {
    const cards = (['CLOSED', 'SHIPPED', 'ACTIVE'] as CardStatus[]).map((status) => ({ status }) as CardState);
    expect(sortCards(cards).map((c) => c.status)).toEqual(['ACTIVE', 'SHIPPED', 'CLOSED']);
  });
});
