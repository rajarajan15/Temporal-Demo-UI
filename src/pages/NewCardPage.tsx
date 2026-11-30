import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, isSafeRef, newKey } from '../api/client';
import {
  CardFields,
  checkCardForm,
  DISCLOSURE_VERSION,
  KFS_VERSION,
  PRODUCTS,
  toBody,
  toInput,
  type CardFormValues,
} from '../components/CardFields';
import { Callout, Field, Spinner } from '../components/ui';
import { formatMinor } from '../lib/format';
import { errorMessage } from '../lib/labels';
import { SCENARIOS, scenarioOf, suffix } from '../lib/scenarios';
import { isSimActive, useSim } from '../lib/simState';
import { tracked } from '../lib/store';
import { TENANT_NAMES, useTenant } from '../lib/tenant';
import { setView, useView } from '../lib/view';

/** Every field has a default, except consent: it is explicit, never assumed (spec step 6). */
export const DEFAULTS = (customerRef = `customer-${suffix()}`): CardFormValues => ({
  fundingType: 'DEBIT',
  productCode: 'PHYSICAL_DEBIT_STANDARD',
  customerRef,
  accountRef: 'account-1',
  channel: 'APP',
  raisedBy: 'staff-1',
  nameRef: 'name-1',
  addressRef: 'address-1',
  deliveryMethod: 'COURIER',
  incomeBand: 'HIGH',
  requestedLimit: '500.00',
  disclosureSeen: false,
  consentGiven: false,
  documentRefs: 'income-declaration-1',
});

const STEPS = ['Card', 'Fees and terms', 'Details', 'Consent', 'Documents', 'Review'] as const;

/** Which fields each wizard step checks before moving on. */
const CHECKS: (keyof CardFormValues)[][] = [
  ['productCode'],
  ['disclosureSeen'],
  ['customerRef', 'accountRef', 'nameRef', 'addressRef', 'raisedBy', 'requestedLimit'],
  ['consentGiven'],
  ['documentRefs'],
  [],
];

/** Spec steps 1 to 8, in order. The workflow records them from what is submitted here. */
export function NewCardPage() {
  const tenant = useTenant();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { mode, pace, customerRef } = useView();
  const [values, setValues] = useState<CardFormValues>(() => {
    const start = DEFAULTS(customerRef || undefined);
    const s = SCENARIOS.find((x) => x.id === params.get('scenario'));
    return s ? s.apply(start) : start;
  });
  useEffect(() => {
    const s = SCENARIOS.find((x) => x.id === params.get('scenario'));
    if (s) setValues((v) => s.apply(v));
  }, [params]);

  const [at, setAt] = useState(0);
  // One key per new request, kept across transient failures so a retry can't create a duplicate.
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const simState = useSim(tenant);
  const check = checkCardForm(values);
  const scenario = SCENARIOS.find((s) => s.id === scenarioOf(values))!;
  const credit = values.fundingType === 'CREDIT';
  const product = PRODUCTS.find((p) => p.code === values.productCode);
  const stepErrors = CHECKS[at].filter((k) => check.errors[k]);
  const allOk = Object.keys(check.errors).length === 0 && isSafeRef(key);

  function next() {
    setTried(true);
    if (stepErrors.length > 0) return;
    setTried(false);
    setAt((n) => Math.min(n + 1, STEPS.length - 1));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (at < STEPS.length - 1) {
      next();
      return;
    }
    if (!allOk) {
      setTried(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createCard(tenant, key, toBody(values, mode, pace));
      tracked.upsert({ id: key, tenant, kind: 'card', journey: 'ISSUE', input: toInput(values), lastStatus: 'REQUESTED' });
      setView({ customerRef: values.customerRef });
      navigate(`/${tenant}/requests/${encodeURIComponent(key)}`);
    } catch (err) {
      const apiErr = err as ApiError;
      setError(apiErr);
      // A 4xx means nothing was created; use a fresh key next time.
      if (apiErr.status >= 400 && apiErr.status < 500) setKey(newKey());
    } finally {
      setBusy(false);
    }
  }

  const transient = error && (error.isUnavailable || error.status === 0 || error.code === 'BACKEND_UNREACHABLE');
  const set = (patch: Partial<CardFormValues>) => setValues((v) => ({ ...v, ...patch }));

  return (
    <form className="page" onSubmit={(e) => void submit(e)} noValidate>
      <div className="page-head">
        <div>
          <h1>Apply for a card</h1>
          <p className="page-sub">A physical debit or credit card. Test values are already filled in; only your consent is not.</p>
        </div>
      </div>

      <ol className="wizard-steps" aria-label="Application steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i === at ? 'is-current' : i < at ? 'is-done' : ''} aria-current={i === at ? 'step' : undefined}>
            <button type="button" disabled={i > at} onClick={() => setAt(i)}>
              <span className="wizard-num">{i < at ? '✓' : i + 1}</span> {s}
            </button>
          </li>
        ))}
      </ol>

      <div className="new-grid">
        <div className="new-main">
          {at === 0 && (
            <>
              <section className="card" data-tour="scenarios">
                <div className="step-head">
                  <div>
                    <h2>What should happen?</h2>
                    <p className="muted small">This is a test environment, so you choose what the checks will find.</p>
                  </div>
                </div>
                <div className="scenario-pick" role="radiogroup" aria-label="Outcome">
                  {SCENARIOS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={scenario.id === s.id}
                      data-scenario={s.id}
                      className={`pick pick-${s.id}${scenario.id === s.id ? ' selected' : ''}`}
                      onClick={() => setValues(s.apply(values))}
                    >
                      <span className="pick-icon" aria-hidden>
                        {s.icon}
                      </span>
                      <span className="pick-title">{s.title}</span>
                      <span className="pick-text">{s.text}</span>
                    </button>
                  ))}
                </div>
              </section>
              <section className="card" data-tour="card-details">
                <h2>Card</h2>
                <div className="segmented" role="radiogroup" aria-label="Card type">
                  {(['DEBIT', 'CREDIT'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      role="radio"
                      aria-checked={values.fundingType === f}
                      className={values.fundingType === f ? 'selected' : ''}
                      onClick={() => set({ fundingType: f, productCode: `PHYSICAL_${f}_STANDARD` })}
                    >
                      {f === 'DEBIT' ? 'Debit' : 'Credit'}
                    </button>
                  ))}
                </div>
                <div className="choice-row" role="radiogroup" aria-label="Product">
                  {PRODUCTS.filter((p) => p.funding === values.fundingType).map((p) => (
                    <button
                      key={p.code}
                      type="button"
                      role="radio"
                      aria-checked={values.productCode === p.code}
                      className={`choice${values.productCode === p.code ? ' selected' : ''}`}
                      onClick={() => set({ productCode: p.code })}
                    >
                      <span className="choice-radio" aria-hidden />
                      <span>
                        <span className="choice-title">{p.name}</span>
                        <span className="choice-text">{p.text}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </>
          )}

          {at === 1 && (
            <section className="card">
              <h2>{credit ? 'Key Fact Statement' : 'Fees and terms'}</h2>
              <dl className="kv">
                <dt>Card</dt>
                <dd>{product?.name}</dd>
                <dt>Issue fee</dt>
                <dd>{formatMinor(product?.feeMinor ?? 0)} · reversed if no card is issued</dd>
                <dt>Replacement fee</dt>
                <dd>199.00 · waived if the fault is the bank's</dd>
                {credit && (
                  <>
                    <dt>Billing</dt>
                    <dd>Monthly cycle. The limit depends on the credit assessment.</dd>
                    <dt>Activation</dt>
                    <dd>If you don't activate in time we ask for your consent by OTP; otherwise the card is closed at no cost.</dd>
                  </>
                )}
                <dt>Where it works</dt>
                <dd>ATMs and shops in India only, until you switch on more</dd>
                <dt>Version</dt>
                <dd>
                  <code>{credit ? KFS_VERSION : DISCLOSURE_VERSION}</code>
                </dd>
              </dl>
              <label className="check-row">
                <input
                  id="disclosure"
                  type="checkbox"
                  checked={values.disclosureSeen}
                  onChange={(e) => set({ disclosureSeen: e.target.checked })}
                />{' '}
                I have seen the fees and terms.
              </label>
              {tried && check.errors.disclosureSeen && <p className="text-danger small">{check.errors.disclosureSeen}</p>}
            </section>
          )}

          {at === 2 && (
            <section className="card">
              <h2>Details</h2>
              <p className="muted small">References only. Never a real name, address or card number.</p>
              <CardFields values={values} onChange={setValues} check={check} showErrors={tried} />
            </section>
          )}

          {at === 3 && (
            <section className="card">
              <h2>Your consent</h2>
              <p>A card is issued only on your request, and only with your explicit consent. We keep the version and time.</p>
              <label className="check-row">
                <input
                  id="consent"
                  type="checkbox"
                  checked={values.consentGiven}
                  onChange={(e) => set({ consentGiven: e.target.checked })}
                />{' '}
                I agree to the fees and terms and ask the bank to issue this card.
              </label>
              {tried && check.errors.consentGiven && <p className="text-danger small">{check.errors.consentGiven}</p>}
            </section>
          )}

          {at === 4 && (
            <section className="card">
              <h2>Documents and declarations</h2>
              {credit ? (
                <Field
                  label="Income declaration (reference)"
                  htmlFor="documentRefs"
                  error={check.errors.documentRefs}
                  hint={check.warnings.documentRefs ?? 'References, separated by commas. Nothing is uploaded in this demo.'}
                >
                  <input
                    id="documentRefs"
                    value={values.documentRefs}
                    onChange={(e) => set({ documentRefs: e.target.value })}
                    autoComplete="off"
                  />
                </Field>
              ) : (
                <p className="muted">A debit card for an existing, verified customer needs no documents.</p>
              )}
            </section>
          )}

          {at === 5 && (
            <section className="card">
              <h2>Review and submit</h2>
              <dl className="kv">
                <dt>Card</dt>
                <dd>{product?.name}</dd>
                <dt>Customer</dt>
                <dd>{values.customerRef}</dd>
                <dt>Account</dt>
                <dd>{values.accountRef}</dd>
                <dt>Deliver to</dt>
                <dd>
                  {values.addressRef} by {values.deliveryMethod.toLowerCase()}
                </dd>
                {credit && (
                  <>
                    <dt>Requested limit</dt>
                    <dd>{values.requestedLimit}</dd>
                  </>
                )}
                <dt>Consent</dt>
                <dd>{values.consentGiven ? 'Given' : 'Not given'}</dd>
              </dl>
              <Field label="Decisions" htmlFor="mode" hint="Ask me: parks at every check. Automatic: clean checks pass, only exceptions park.">
                <select id="mode" value={mode} onChange={(e) => setView({ mode: e.target.value === 'AUTOMATIC' ? 'AUTOMATIC' : 'ASK' })}>
                  <option value="ASK">Ask me at every decision</option>
                  <option value="AUTOMATIC">Automatic</option>
                </select>
              </Field>
              <details className="advanced">
                <summary>Advanced: request ID</summary>
                <Field
                  label="Request ID (Idempotency-Key)"
                  htmlFor="idem"
                  error={isSafeRef(key) && key.length <= 48 ? null : 'Use 1 to 48 letters, digits, - or _, without long runs of digits.'}
                  hint="Generated for you. Using an existing ID opens that request instead of creating a new one."
                >
                  <div className="input-combo">
                    <input id="idem" value={key} onChange={(e) => setKey(e.target.value.trim())} className="mono" />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setKey(newKey())}>
                      Regenerate
                    </button>
                  </div>
                </Field>
              </details>
            </section>
          )}

          <div className="btn-row wizard-nav">
            {at > 0 && (
              <button type="button" className="btn btn-ghost" onClick={() => setAt(at - 1)}>
                Back
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-lg" disabled={busy} data-tour="wizard-next">
              {busy && <Spinner />} {at < STEPS.length - 1 ? 'Continue' : transient ? 'Try again' : 'Submit request'}
            </button>
          </div>
        </div>

        <aside className="new-side">
          <section className="card summary" data-tour="summary">
            <h2>Summary</h2>
            <dl className="summary-list">
              <div>
                <dt>Bank</dt>
                <dd>{TENANT_NAMES[tenant]}</dd>
              </div>
              <div>
                <dt>Card</dt>
                <dd>{product?.name ?? '—'}</dd>
              </div>
              <div>
                <dt>Customer</dt>
                <dd className="mono">{values.customerRef || '—'}</dd>
              </div>
              <div>
                <dt>Decisions</dt>
                <dd>{mode === 'ASK' ? 'Ask me' : 'Automatic'}</dd>
              </div>
            </dl>
            <div className={`expect expect-${scenario.id}`}>
              <strong>What to expect</strong>
              <span>{scenario.expect}</span>
            </div>
            {isSimActive(simState) && (
              <Callout tone="warning" title="Simulator is on">
                The outcome may differ from the above. <Link to={`/${tenant}/demo`}>See what's on</Link>
              </Callout>
            )}
            {error && (
              <Callout tone={transient ? 'warning' : 'danger'} title={errorMessage(error.code)}>
                {transient ? 'Press Submit again. It\'s safe: the same request ID is reused.' : <code>{error.code}</code>}
              </Callout>
            )}
            {tried && at === STEPS.length - 1 && !allOk && <Callout tone="danger">Something is missing. Go back through the steps.</Callout>}
          </section>
        </aside>
      </div>
    </form>
  );
}
