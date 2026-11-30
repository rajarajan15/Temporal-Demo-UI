import { isSafeRef } from '../api/client';
import type { Channel, CreatePhysicalBody, DeliveryMethod, FundingType, IncomeBand } from '../api/types';
import type { CardInput } from '../lib/store';
import { Field } from './ui';

/** The apply wizard's values. References only: never a real name, address or card number. */
export interface CardFormValues {
  fundingType: FundingType;
  productCode: string;
  customerRef: string;
  accountRef: string;
  channel: Channel;
  raisedBy: string;
  nameRef: string;
  addressRef: string;
  deliveryMethod: DeliveryMethod;
  incomeBand: IncomeBand;
  requestedLimit: string;
  /** Spec step 4: the customer has seen the fees and terms. */
  disclosureSeen: boolean;
  /** Spec step 6: explicit, never assumed. Starts unticked. */
  consentGiven: boolean;
  documentRefs: string;
}

export const PRODUCTS: { code: string; funding: FundingType; name: string; text: string; feeMinor: number }[] = [
  { code: 'PHYSICAL_DEBIT_STANDARD', funding: 'DEBIT', name: 'Debit Standard', text: 'Everyday debit card', feeMinor: 49_900 },
  { code: 'PHYSICAL_DEBIT_PREMIUM', funding: 'DEBIT', name: 'Debit Premium', text: 'Higher limits, metal card', feeMinor: 49_900 },
  { code: 'PHYSICAL_CREDIT_STANDARD', funding: 'CREDIT', name: 'Credit Standard', text: 'Monthly billing cycle', feeMinor: 49_900 },
  { code: 'PHYSICAL_CREDIT_PREMIUM', funding: 'CREDIT', name: 'Credit Premium', text: 'Rewards and higher limits', feeMinor: 49_900 },
];

export const DISCLOSURE_VERSION = 'TERMS_2026_11';
export const KFS_VERSION = 'KFS_2026_11';
export const CONSENT_VERSION = 'CONSENT_2026_11';

export function toMinor(major: string): number | null {
  const m = /^\s*(\d+)(?:\.(\d{1,2}))?\s*$/.exec(major.replace(/,/g, ''));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'));
}

const STAFF: Channel[] = ['BRANCH', 'PHONE', 'STAFF'];
export const isStaffChannel = (c: Channel) => STAFF.includes(c);

export function toBody(v: CardFormValues, decisionMode: 'ASK' | 'AUTOMATIC', pace: number): CreatePhysicalBody {
  const credit = v.fundingType === 'CREDIT';
  return {
    cardType: 'PHYSICAL',
    fundingType: v.fundingType,
    productCode: v.productCode,
    customerRef: v.customerRef,
    accountRef: v.accountRef,
    channel: v.channel,
    raisedBy: isStaffChannel(v.channel) ? v.raisedBy : undefined,
    nameRef: v.nameRef,
    addressRef: v.addressRef,
    deliveryMethod: v.deliveryMethod,
    incomeBand: credit ? v.incomeBand : undefined,
    requestedLimitMinor: credit ? toMinor(v.requestedLimit) ?? undefined : undefined,
    disclosureVersion: credit ? KFS_VERSION : DISCLOSURE_VERSION,
    consentGiven: v.consentGiven,
    consentVersion: CONSENT_VERSION,
    documentRefs: v.documentRefs.split(',').map((d) => d.trim()).filter(Boolean),
    decisionMode,
    demoPaceSeconds: pace,
  };
}

export const toInput = (v: CardFormValues): CardInput => ({
  fundingType: v.fundingType,
  productCode: v.productCode,
  customerRef: v.customerRef,
  accountRef: v.accountRef,
  requestedLimitMinor: v.fundingType === 'CREDIT' ? toMinor(v.requestedLimit) ?? undefined : undefined,
});

export interface CardFormCheck {
  errors: Partial<Record<keyof CardFormValues, string>>;
  warnings: Partial<Record<keyof CardFormValues, string>>;
}

const REF_MSG = 'Use letters, digits, - or _ (up to 64). Card numbers aren\'t allowed.';

export function checkCardForm(v: CardFormValues): CardFormCheck {
  const errors: CardFormCheck['errors'] = {};
  const warnings: CardFormCheck['warnings'] = {};
  for (const k of ['customerRef', 'accountRef', 'nameRef', 'addressRef'] as const) {
    if (!isSafeRef(v[k])) errors[k] = REF_MSG;
  }
  if (isStaffChannel(v.channel) && !isSafeRef(v.raisedBy)) errors.raisedBy = 'A staff-assisted request names the staff member.';
  if (!PRODUCTS.some((p) => p.code === v.productCode && p.funding === v.fundingType)) errors.productCode = 'Choose a product.';
  if (!v.disclosureSeen) errors.disclosureSeen = 'Read the fees and terms first.';
  if (!v.consentGiven) errors.consentGiven = 'Tick to agree. Consent is never assumed.';
  if (v.documentRefs.split(',').some((d) => d.trim() && !isSafeRef(d.trim()))) errors.documentRefs = REF_MSG;
  if (v.fundingType === 'CREDIT') {
    const minor = toMinor(v.requestedLimit);
    if (minor === null || minor <= 0) errors.requestedLimit = 'Enter an amount, e.g. 3000.00.';
    else if (minor > 5_000_000) warnings.requestedLimit = 'Above the 50,000.00 policy maximum: the request will be rejected.';
    if (!v.documentRefs.trim()) warnings.documentRefs = 'No income declaration: the bank will ask for it (pending customer).';
  }
  return { errors, warnings };
}

/** Name on card, delivery address and method, and income for credit (spec steps 5 and 7). */
export function CardFields({
  values,
  onChange,
  check,
  showErrors,
}: {
  values: CardFormValues;
  onChange: (v: CardFormValues) => void;
  check: CardFormCheck;
  showErrors: boolean;
}) {
  const set = (k: keyof CardFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...values, [k]: e.target.value });
  const err = (k: keyof CardFormValues) => (showErrors || values[k] ? check.errors[k] : undefined) ?? null;
  const credit = values.fundingType === 'CREDIT';

  return (
    <div className="card-fields">
      <div className="form-grid">
        <Field label="Customer ID" htmlFor="customerRef" error={err('customerRef')} hint="An existing customer (identified, spec step 2)">
          <input id="customerRef" value={values.customerRef} onChange={set('customerRef')} autoComplete="off" />
        </Field>
        <Field label="Account ID" htmlFor="accountRef" error={err('accountRef')} hint={credit ? 'The relationship account' : 'The savings or current account'}>
          <input id="accountRef" value={values.accountRef} onChange={set('accountRef')} autoComplete="off" />
        </Field>
        <Field label="Name on card (reference)" htmlFor="nameRef" error={err('nameRef')} hint="A reference to the verified name, never the name itself">
          <input id="nameRef" value={values.nameRef} onChange={set('nameRef')} autoComplete="off" />
        </Field>
        <Field label="Delivery address (reference)" htmlFor="addressRef" error={err('addressRef')} hint="A verified address on file">
          <input id="addressRef" value={values.addressRef} onChange={set('addressRef')} autoComplete="off" />
        </Field>
        <Field label="Delivery method" htmlFor="deliveryMethod">
          <select id="deliveryMethod" value={values.deliveryMethod} onChange={set('deliveryMethod')}>
            <option value="COURIER">Courier</option>
            <option value="POST">Post</option>
            <option value="BRANCH">Collect at branch</option>
          </select>
        </Field>
        <Field label="Channel" htmlFor="channel" hint="Branch, phone and staff requests are staff-assisted">
          <select id="channel" value={values.channel} onChange={set('channel')}>
            <option value="APP">App</option>
            <option value="NET_BANKING">Net banking</option>
            <option value="BRANCH">Branch</option>
            <option value="PHONE">Phone</option>
            <option value="STAFF">Staff</option>
          </select>
        </Field>
        {isStaffChannel(values.channel) && (
          <Field label="Raised by (staff ID)" htmlFor="raisedBy" error={err('raisedBy')} hint="This person may not approve the request">
            <input id="raisedBy" value={values.raisedBy} onChange={set('raisedBy')} autoComplete="off" />
          </Field>
        )}
        {credit && (
          <>
            <Field label="Income band" htmlFor="incomeBand" hint="Sets the credit decision in this demo">
              <select id="incomeBand" value={values.incomeBand} onChange={set('incomeBand')}>
                <option value="HIGH">High: limit approved</option>
                <option value="MEDIUM">Medium: up to 2,000.00</option>
                <option value="LOW">Low: a lower limit is offered</option>
                <option value="NONE">None: declined</option>
              </select>
            </Field>
            <Field label="Requested limit" htmlFor="requestedLimit" error={err('requestedLimit')} hint={check.warnings.requestedLimit}>
              <input id="requestedLimit" inputMode="decimal" value={values.requestedLimit} onChange={set('requestedLimit')} />
            </Field>
          </>
        )}
      </div>
    </div>
  );
}
