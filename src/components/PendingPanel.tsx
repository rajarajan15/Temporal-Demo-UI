import { useEffect, useState } from 'react';
import { api, ApiError, newKey, type RequestKind } from '../api/client';
import type { Decision, PendingReview, Progress, ReviewAction, Tenant } from '../api/types';
import { markDone } from '../guide/Checklist';
import { pendingSide } from '../lib/describe';
import { formatDateTime, formatMinor, timeAgo } from '../lib/format';
import { ACTION, errorMessage, reasonLabel } from '../lib/labels';
import { setView, useView } from '../lib/view';
import { toMinor } from './CardFields';
import { Callout, Field, Spinner } from './ui';

const CONTROLS: { code: string; label: string }[] = [
  { code: 'DOMESTIC_ATM', label: 'ATMs in India' },
  { code: 'DOMESTIC_POS', label: 'Shops in India' },
  { code: 'ONLINE', label: 'Online' },
  { code: 'INTERNATIONAL', label: 'International' },
  { code: 'CONTACTLESS', label: 'Contactless' },
];

const ITEMS: Record<string, string> = {
  INCOME_DECLARATION: 'an income declaration',
  ADDRESS_PROOF: 'proof of the new address',
  MORE_INFORMATION: 'more information about this request',
};

/** Extra input an action needs before it can be sent. Null means it is not ready. */
type Extra = Pick<Decision, 'reasonCode' | 'limitMinor' | 'controls'>;

/** The one place a paused request is answered, by the operator or the customer. */
export function PendingPanel({
  tenant,
  kind,
  requestId,
  progress,
  onDecided,
}: {
  tenant: Tenant;
  kind: RequestKind;
  requestId: string;
  progress: Progress;
  onDecided: () => void;
}) {
  const { view, actingAs } = useView();
  const review = progress.pendingReview!;
  const side = pendingSide(progress);
  const myTurn = (side === 'OPERATOR') === (view === 'operator');

  if (!myTurn) {
    const other = side === 'OPERATOR' ? 'operator' : 'customer';
    return (
      <div className="review" data-tour="review">
        <button type="button" className="btn btn-secondary" onClick={() => setView({ view: other })}>
          Switch to the {other === 'operator' ? 'Operator' : 'Customer'} view
        </button>
      </div>
    );
  }
  if (review.kind === 'OTP_ENTRY') {
    return <OtpForm tenant={tenant} kind={kind} requestId={requestId} attemptsLeft={progress.facts?.otpAttemptsLeft} onDone={onDecided} />;
  }
  return (
    <DecisionForm
      tenant={tenant}
      kind={kind}
      requestId={requestId}
      review={review}
      facts={progress.facts ?? {}}
      role={side === 'OPERATOR' ? 'OPERATOR' : 'CUSTOMER'}
      reviewer={side === 'OPERATOR' ? actingAs : progress.facts?.customerRef ?? 'customer'}
      onDecided={onDecided}
    />
  );
}

function DecisionForm({
  tenant,
  kind,
  requestId,
  review,
  facts,
  role,
  reviewer,
  onDecided,
}: {
  tenant: Tenant;
  kind: RequestKind;
  requestId: string;
  review: PendingReview;
  facts: Record<string, string>;
  role: 'OPERATOR' | 'CUSTOMER';
  reviewer: string;
  onDecided: () => void;
}) {
  const actions = review.allowedActions ?? [];
  const [busy, setBusy] = useState<ReviewAction | null>(null);
  // Kept after a 503 so the retry reuses the same Idempotency-Key.
  const [attempt, setAttempt] = useState<{ action: ReviewAction; key: string } | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);
  const [reason, setReason] = useState('');
  const suggested = Number(review.recommendation?.split(':')[1] ?? 0);
  const [limit, setLimit] = useState(() => ((suggested > 0 ? suggested : 100_000) / 100).toFixed(2));
  const [controls, setControls] = useState<string[]>(['DOMESTIC_ATM', 'DOMESTIC_POS']);
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [consent, setConsent] = useState(false);

  const rejectReasons = review.rejectReasons ?? [];
  const canReject = actions.includes('REJECT') && rejectReasons.length > 0;
  const newCard = actions.includes('REISSUE') || actions.includes('REPLACEMENT');
  const limitMinor = toMinor(limit);
  const pinOk = /^\d{4}$/.test(pin) && pin === pinAgain;
  const ownRequest = role === 'OPERATOR' && !!facts.raisedBy && facts.raisedBy.toLowerCase() === reviewer.toLowerCase();

  function blocked(a: ReviewAction): boolean {
    if (a === 'REJECT' && canReject) return !reason;
    if (a === 'OFFER_LOWER_LIMIT') return !limitMinor;
    if (a === 'SAVE') return controls.length === 0;
    if (a === 'PIN_SET') return !pinOk;
    if (a === 'REISSUE' || a === 'REPLACEMENT') return !consent;
    return false;
  }

  async function decide(action: ReviewAction) {
    const key = attempt?.action === action ? attempt.key : newKey();
    const extra: Extra = {};
    if (action === 'REJECT' && reason) extra.reasonCode = reason;
    if (action === 'OFFER_LOWER_LIMIT' && limitMinor) extra.limitMinor = limitMinor;
    if (action === 'SAVE') extra.controls = controls.join(',');
    // The PIN stays in this browser: it is checked here, then discarded. Only "PIN set" is sent.
    setPin('');
    setPinAgain('');
    setAttempt({ action, key });
    setBusy(action);
    setResult(null);
    try {
      await api.decide(tenant, kind, requestId, key, { action, reviewer, role, ...extra });
      setAttempt(null);
      if (role === 'OPERATOR') markDone('review');
      setResult({ tone: 'success', text: ACTION[action].done });
      onDecided();
    } catch (e) {
      const err = e as ApiError;
      if (err.isUnavailable) {
        setResult({ tone: 'warning', text: `${errorMessage(err.code)} Press the button again to retry safely.` });
      } else {
        setAttempt(null);
        setResult({ tone: 'danger', text: errorMessage(err.code) });
        onDecided(); // someone else may have decided; show the latest state
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="review" data-tour="review">
      {role === 'OPERATOR' && review.recommendation && (
        <p className="review-hint">
          Check result: <strong>{review.recommendation.split(/[,:]/).filter((x) => !/^\d+$/.test(x) && x !== 'null').join(', ').replace(/_/g, ' ').toLowerCase()}</strong>
          {suggested > 0 && <> · supported limit {formatMinor(suggested)}</>}
        </p>
      )}
      {review.kind === 'LIMIT_OFFER' && (
        <p className="review-hint">
          You asked for {formatMinor(Number(facts.requestedLimitMinor ?? 0))}. The bank can offer <strong>{formatMinor(suggested)}</strong>.
        </p>
      )}
      {review.kind === 'MORE_INFO' && (
        <p className="review-hint">
          Please send {(review.recommendation ?? '').split(',').map((i) => ITEMS[i] ?? i.replace(/_/g, ' ').toLowerCase()).join(', ')}. (In this demo
          the document is a reference; nothing is uploaded.)
        </p>
      )}
      {ownRequest && <Callout tone="warning">You raised this request, so you can't approve it. Change "Acting as" in the top bar.</Callout>}

      {actions.includes('OFFER_LOWER_LIMIT') && (
        <Field label="Limit to offer" htmlFor="offer-limit" error={limitMinor ? null : 'Enter an amount.'}>
          <input id="offer-limit" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} />
        </Field>
      )}
      {canReject && (
        <Field label="Reason, if you reject" htmlFor="reject-reason" hint="Shown to the customer">
          <select id="reject-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Choose a reason…</option>
            {rejectReasons.map((r) => (
              <option key={r} value={r}>
                {reasonLabel(r)}
              </option>
            ))}
          </select>
        </Field>
      )}
      {review.kind === 'CONTROLS' && (
        <div className="chips" role="group" aria-label="Where the card can be used">
          {CONTROLS.map((c) => (
            <button
              key={c.code}
              type="button"
              aria-pressed={controls.includes(c.code)}
              className={`chip${controls.includes(c.code) ? ' selected' : ''}`}
              onClick={() => setControls((v) => (v.includes(c.code) ? v.filter((x) => x !== c.code) : [...v, c.code]))}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {review.kind === 'PIN_ENTRY' && (
        <div className="form-grid">
          <Field label="New 4-digit PIN" htmlFor="pin" hint="Simulation: checked here and discarded. It never leaves this page.">
            <input
              id="pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label="PIN again" htmlFor="pin-again" error={pinAgain.length === 4 && pin !== pinAgain ? 'The PINs differ.' : null}>
            <input
              id="pin-again"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={pinAgain}
              onChange={(e) => setPinAgain(e.target.value.replace(/\D/g, ''))}
            />
          </Field>
        </div>
      )}
      {newCard && (
        <label className="check-row">
          <input id="next-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to a new card being
          issued.
        </label>
      )}

      <div className="btn-row">
        {actions.map((a) => (
          <button
            key={a}
            type="button"
            className={`btn ${ACTION[a].style}`}
            disabled={!!busy || blocked(a)}
            title={blocked(a) && a === 'REJECT' ? 'Choose a reason first' : undefined}
            onClick={() => void decide(a)}
          >
            {busy === a && <Spinner />}
            {ACTION[a].label}
          </button>
        ))}
      </div>
      <div className="review-meta muted small">
        {role === 'OPERATOR' && (
          <>
            Deciding as <strong>{reviewer}</strong>
            {' · '}
          </>
        )}
        {review.sinceMillis && <span title={formatDateTime(review.sinceMillis)}>waiting {timeAgo(review.sinceMillis).replace(' ago', '')}</span>}
        {review.deadlineMillis && <span> · until {new Date(review.deadlineMillis).toLocaleTimeString(undefined, { hour12: false })}</span>}
      </div>
      {result && <Callout tone={result.tone}>{result.text}</Callout>}
    </div>
  );
}

/** The code goes to the API and the OTP service only. The demo code is shown on screen. */
function OtpForm({
  tenant,
  kind,
  requestId,
  attemptsLeft,
  onDone,
}: {
  tenant: Tenant;
  kind: RequestKind;
  requestId: string;
  attemptsLeft?: string;
  onDone: () => void;
}) {
  const [code, setCode] = useState('');
  const [demo, setDemo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    let stopped = false;
    api.demoOtp().then((r) => !stopped && setDemo(r.data.code)).catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return;
    setBusy(true);
    setMsg(null);
    try {
      const { data } = await api.otp(tenant, kind, requestId, newKey(), code);
      setCode('');
      if (data.verified) setMsg({ tone: 'success', text: 'Verified.' });
      else if (data.locked) setMsg({ tone: 'danger', text: 'Too many wrong codes. An operator must verify the customer before trying again.' });
      else setMsg({ tone: 'warning', text: `Wrong code. ${data.attemptsLeft} attempt(s) left.` });
      onDone();
    } catch (err) {
      setMsg({ tone: 'danger', text: errorMessage((err as ApiError).code) });
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="review" data-tour="review" onSubmit={(e) => void submit(e)}>
      <div className="otp-row">
        <Field
          label="One-time password"
          htmlFor="otp"
          hint={
            <>
              Demo code: <strong className="mono">{demo ?? '…'}</strong>
              {attemptsLeft && <> · {attemptsLeft} attempt(s) left</>}
            </>
          }
        >
          <input
            id="otp"
            className="mono"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}>
          {busy && <Spinner />} Verify
        </button>
      </div>
      {msg && <Callout tone={msg.tone}>{msg.text}</Callout>}
    </form>
  );
}
