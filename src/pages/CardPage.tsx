import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, newKey } from '../api/client';
import type { CardState, ProblemReason } from '../api/types';
import { CardDemoButtons } from '../components/DemoPanel';
import { PaymentCard } from '../components/PaymentCard';
import { Callout, ErrorCallout, IdText, Spinner, StatusBadge } from '../components/ui';
import { demoName, expiryOnCard, maskedNumber } from '../lib/cardFace';
import { formatDateTime } from '../lib/format';
import { errorMessage } from '../lib/labels';
import { tracked } from '../lib/store';
import { useTenant } from '../lib/tenant';
import { usePoll } from '../lib/usePoll';
import { useView } from '../lib/view';

const PROBLEMS: { reason: ProblemReason; label: string; help: string; needs: string[] }[] = [
  { reason: 'MISPLACED', label: 'I can\'t find it', help: 'Locked for now; unlock it when found', needs: ['ACTIVE'] },
  { reason: 'LOST', label: 'Lost', help: 'Blocked for good at once', needs: ['ACTIVE', 'TEMP_LOCKED'] },
  { reason: 'STOLEN', label: 'Stolen', help: 'Blocked for good at once', needs: ['ACTIVE', 'TEMP_LOCKED'] },
  { reason: 'FRAUD', label: 'Used by someone else', help: 'Blocked for good at once', needs: ['ACTIVE', 'TEMP_LOCKED'] },
  { reason: 'FORGOT_PIN', label: 'Forgot PIN', help: 'Set a new green PIN', needs: ['ACTIVE'] },
  { reason: 'PIN_ATTEMPTS_EXCEEDED', label: 'PIN locked', help: 'Verify, then set a new PIN', needs: ['ACTIVE'] },
  { reason: 'DAMAGED', label: 'Damaged', help: 'Get a replacement', needs: ['ACTIVE', 'TEMP_LOCKED'] },
  { reason: 'NOT_RECEIVED', label: 'Not received', help: 'Blocked; a new card is offered', needs: ['SHIPPED', 'DELIVERED', 'RETURNED'] },
  {
    reason: 'CLOSE_REQUESTED',
    label: 'Close this card',
    help: 'Ends it. A request still running stops.',
    needs: ['IN_PRODUCTION', 'PRODUCTION_FAILED', 'PRODUCED', 'SHIPPED', 'DELIVERED', 'RETURNED', 'ACTIVE', 'TEMP_LOCKED', 'BLOCKED'],
  },
];

const REISSUE_REASONS = [
  { reason: 'DETAILS_CHANGED', label: 'Details changed (same number)' },
  { reason: 'STOLEN', label: 'Stolen (new number)' },
  { reason: 'FRAUD', label: 'Fraud decision (new number)' },
];

/** Current state of one card, and everything that can be started from it. */
export function CardPage() {
  const tenant = useTenant();
  const navigate = useNavigate();
  const cardId = decodeURIComponent(useParams().cardId ?? '');
  const { mode, pace, view, actingAs } = useView();
  const { data: card, error, refresh } = usePoll<CardState>({
    key: `${tenant}:card-state:${cardId}`,
    fetcher: (signal) => api.getCard(tenant, cardId, signal).then((r) => r.data),
    isDone: (c) => c.status === 'CLOSED',
    intervalMs: 2000,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [held, setHeld] = useState(true);
  const [reissueReason, setReissueReason] = useState('DETAILS_CHANGED');
  // Kept across a 503, so pressing again cannot start the same thing twice.
  const [keys, setKeys] = useState<Record<string, string>>({});

  async function start(id: string, go: (key: string) => Promise<unknown>, path: (key: string) => string, record: (key: string) => void) {
    const key = keys[id] ?? newKey();
    setKeys((k) => ({ ...k, [id]: key }));
    setBusy(id);
    setFailure(null);
    try {
      await go(key);
      record(key);
      navigate(path(key));
    } catch (e) {
      const err = e as ApiError;
      if (!err.isUnavailable) setKeys((k) => ({ ...k, [id]: newKey() }));
      setFailure(err.code);
    } finally {
      setBusy(null);
    }
  }

  const report = (reason: ProblemReason) =>
    start(
      reason,
      (key) => api.reportProblem(tenant, cardId, key, reason, mode, pace),
      (key) => `/${tenant}/cases/${encodeURIComponent(key)}`,
      (key) => tracked.upsert({ id: key, tenant, kind: 'case', journey: 'RECOVERY', oldCardId: cardId, reason }),
    );

  const change = { consentGiven: true, consentVersion: 'CONSENT_2026_11', decisionMode: mode, demoPaceSeconds: pace };
  const replace = () =>
    start(
      'replace',
      (key) => api.replace(tenant, cardId, key, { reason: 'DAMAGED', stillHeld: held, ...change }),
      (key) => `/${tenant}/requests/${encodeURIComponent(key)}`,
      (key) => tracked.upsert({ id: key, tenant, kind: 'card', journey: 'REPLACE', oldCardId: cardId, reason: 'DAMAGED' }),
    );
  const reissue = () =>
    start(
      'reissue',
      (key) =>
        api.reissue(tenant, cardId, key, {
          reason: reissueReason,
          ...change,
          raisedBy: view === 'operator' ? actingAs : undefined,
        }),
      (key) => `/${tenant}/requests/${encodeURIComponent(key)}`,
      (key) => tracked.upsert({ id: key, tenant, kind: 'card', journey: 'REISSUE', oldCardId: cardId, reason: reissueReason }),
    );

  if (error) {
    return (
      <div className="page">
        <ErrorCallout error={error} actions={<button className="btn btn-ghost btn-sm" onClick={refresh}>Try again</button>} />
      </div>
    );
  }
  if (!card) {
    return (
      <div className="page">
        <div className="card loading-card">
          <Spinner /> Loading…
        </div>
      </div>
    );
  }

  const problems = PROBLEMS.filter((p) => p.needs.includes(card.status));
  const canReplace = ['ACTIVE', 'TEMP_LOCKED'].includes(card.status) && !card.replacedBy;
  const canReissue = ['ACTIVE', 'TEMP_LOCKED', 'BLOCKED', 'CLOSED'].includes(card.status) && !card.replacedBy;

  return (
    <div className="page">
      <div className="breadcrumbs">
        <Link to={`/${tenant}`}>Home</Link> <span aria-hidden>/</span> <span>Card</span>
      </div>
      <div className="page-head">
        <div className="detail-title">
          <h1>{card.fundingType === 'CREDIT' ? 'Credit card' : 'Debit card'}</h1>
          <span className="muted small">For {card.customerRef}</span>
        </div>
        <span data-card-status={card.status}>
          <StatusBadge status={card.status} finished />
        </span>
      </div>

      {failure && <Callout tone="danger" title={errorMessage(failure)} />}
      {card.status === 'BLOCKED' && (
        <Callout tone="danger" title="Permanently blocked">
          A permanently blocked card is never unblocked, even if it is found.
        </Callout>
      )}

      <section className="card card-hero" data-tour="card-hero">
        <PaymentCard tenant={tenant} card={card} />
        <dl className="kv">
          <dt>Name</dt>
          <dd>
            {demoName(card.customerRef)} <span className="muted small">(demo name)</span>
          </dd>
          <dt>Number</dt>
          <dd className="card-number-text" data-card-number>
            {maskedNumber(card.last4)}
          </dd>
          <dt>Valid thru</dt>
          <dd title={card.expiresAtMillis ? formatDateTime(card.expiresAtMillis) : undefined}>{expiryOnCard(card.expiresAtMillis)}</dd>
          <dt>CVV</dt>
          <dd>••• <span className="muted small">(never shown)</span></dd>
          <dt>PIN</dt>
          <dd>{card.pinState === 'SET' ? 'Set' : card.pinState === 'PENDING' ? 'Not set yet' : card.pinState ?? '—'}</dd>
          <dt>Works for</dt>
          <dd>{card.controls ? card.controls.split(',').join(', ').replace(/_/g, ' ').toLowerCase() : '—'}</dd>
          {card.replacedBy && (
            <>
              <dt>Replaced by</dt>
              <dd>
                <Link to={`/${tenant}/cards/${card.replacedBy}`}>Open the new card →</Link>
              </dd>
            </>
          )}
        </dl>
      </section>

      <div className="detail-grid">
        <div className="detail-main">
          <section className="card">
            <h2>Report a problem</h2>
            {problems.length === 0 ? (
              <p className="muted">Nothing can be reported for a card in this state.</p>
            ) : (
              <div className="problem-grid">
                {problems.map((p) => (
                  <button
                    key={p.reason}
                    type="button"
                    data-problem={p.reason}
                    className="problem"
                    disabled={!!busy}
                    onClick={() => void report(p.reason)}
                  >
                    <span className="choice-title">
                      {busy === p.reason && <Spinner />} {p.label}
                    </span>
                    <span className="choice-text">{p.help}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {(canReplace || canReissue) && (
            <section className="card">
              <h2>Get a new card</h2>
              <label className="check-row">
                <input id="change-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree to a new card
                being issued and to any fee.
              </label>
              {canReplace && (
                <div className="change-row">
                  <label className="check-row">
                    <input id="still-held" type="checkbox" checked={held} onChange={(e) => setHeld(e.target.checked)} /> I still have the damaged card
                  </label>
                  <button type="button" className="btn btn-primary" disabled={!consent || !!busy} onClick={() => void replace()}>
                    {busy === 'replace' && <Spinner />} Replace a damaged card
                  </button>
                </div>
              )}
              {canReissue && view === 'operator' && (
                <div className="change-row">
                  <select aria-label="Reissue reason" value={reissueReason} onChange={(e) => setReissueReason(e.target.value)}>
                    {REISSUE_REASONS.map((r) => (
                      <option key={r.reason} value={r.reason}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-secondary" disabled={!consent || !!busy} onClick={() => void reissue()}>
                    {busy === 'reissue' && <Spinner />} Reissue this card
                  </button>
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="detail-side">
          <section className="card">
            <h2>Records</h2>
            <dl className="kv">
              <dt>Card ID</dt>
              <dd>
                <IdText value={card.cardId} />
              </dd>
              {card.expiresAtMillis && (
                <>
                  <dt>Expires on</dt>
                  <dd>{formatDateTime(card.expiresAtMillis)}</dd>
                </>
              )}
              <dt>Used</dt>
              <dd>{card.used ? 'Yes' : 'Not yet'}</dd>
              <dt>Sequence</dt>
              <dd>{card.sequence}</dd>
              {card.replaces && (
                <>
                  <dt>Replaces</dt>
                  <dd>
                    <Link to={`/${tenant}/cards/${card.replaces}`}>
                      <code>{card.replaces}</code>
                    </Link>
                  </dd>
                </>
              )}
              {card.replacedBy && (
                <>
                  <dt>Replaced by</dt>
                  <dd>
                    <Link to={`/${tenant}/cards/${card.replacedBy}`}>
                      <code>{card.replacedBy}</code>
                    </Link>
                  </dd>
                </>
              )}
              {card.originRequestId && (
                <>
                  <dt>Request</dt>
                  <dd>
                    <Link to={`/${tenant}/requests/${encodeURIComponent(card.originRequestId)}`}>{card.originRequestId}</Link>
                  </dd>
                </>
              )}
            </dl>
          </section>
          {card.status === 'ACTIVE' && (
            <section className="card demo-panel">
              <h2>Demo controls</h2>
              <CardDemoButtons tenant={tenant} cardId={cardId} onDone={refresh} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
