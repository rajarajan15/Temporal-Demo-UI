import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { RequestKind } from '../api/client';
import { CancelPanel } from '../components/CancelPanel';
import { DemoPanel } from '../components/DemoPanel';
import { RequestCard } from '../components/PaymentCard';
import { PendingPanel } from '../components/PendingPanel';
import { ProgressBar } from '../components/ProgressSummary';
import { StageBar } from '../components/StageBar';
import { StatusHero } from '../components/StatusHero';
import { StepTimeline } from '../components/StepTimeline';
import { Callout, ErrorCallout, IdText, LiveIndicator, Spinner, StatusBadge, Switch } from '../components/ui';
import { useTour } from '../guide/TourProvider';
import { describeProgress } from '../lib/describe';
import { formatDateTime, formatMinor } from '../lib/format';
import { errorMessage, REQUEST_STATUS_LABELS, statusTone } from '../lib/labels';
import { JOURNEY_LABELS } from '../lib/steps';
import { tracked, useTrackedItem } from '../lib/store';
import { workflowUrl } from '../lib/temporal';
import { useTenant } from '../lib/tenant';
import { useProgress } from '../lib/useProgress';
import { useTechnical } from '../lib/useTechnical';
import { useView } from '../lib/view';

/** The decisive step before cancelling is refused (amendment A2). */
const atBureau = (state?: string) => !!state && state !== 'PENDING';

/** One page for every journey (kind "card") and recovery case (kind "case"), in both views. */
export function RequestDetailPage({ kind }: { kind: RequestKind }) {
  const tenant = useTenant();
  const navigate = useNavigate();
  const id = decodeURIComponent(useParams().id ?? '');
  const { view } = useView();
  const item = useTrackedItem(tenant, kind, id);
  const { data: p, error, transient, polling, refresh } = useProgress(tenant, kind, id);
  const [technical, setTechnical] = useTechnical();
  const { start, seen, active } = useTour();

  // First time on a request page: explain it.
  const loaded = !!p;
  useEffect(() => {
    if (loaded && !active && !seen('request')) {
      const t = setTimeout(() => start('request'), 800);
      return () => clearTimeout(t);
    }
  }, [loaded, active, seen, start]);

  const facts = p?.facts ?? {};
  const journey = p?.journey ?? item?.journey ?? (kind === 'case' ? 'RECOVERY' : 'ISSUE');
  const customer = facts.customerRef ?? item?.input?.customerRef;
  const ended = p?.finished && p.requestStatus !== 'COMPLETED';
  const submitted = atBureau(p?.steps.find((s) => s.name === 'submitToBureau')?.state);
  const canCancel = p && !p.finished && kind === 'card' && !submitted;
  const money = (v?: string) => (v ? formatMinor(Number(v)) : null);
  const nextPath = facts.nextRequestId
    ? `/${tenant}/${facts.nextJourney === 'RECOVERY' ? 'cases' : 'requests'}/${encodeURIComponent(facts.nextRequestId)}`
    : null;

  return (
    <div className="page">
      <div className="breadcrumbs">
        <Link to={`/${tenant}/requests`}>Requests</Link> <span aria-hidden>/</span> <span>{JOURNEY_LABELS[journey]}</span>
      </div>

      <div className="page-head">
        <div className="detail-title">
          <h1>
            {JOURNEY_LABELS[journey]}
            {facts.fundingType ? `: ${facts.fundingType === 'CREDIT' ? 'credit' : 'debit'} card` : ''}
          </h1>
          <span className="muted small">
            {customer ? `For ${customer} · ` : ''}reference {id}
          </span>
        </div>
        <div className="head-side">
          {p && <LiveIndicator polling={polling} transient={!!transient} />}
          <Switch checked={technical} onChange={setTechnical} label="Technical details" data-tour="tech-toggle" />
        </div>
      </div>

      {transient && (
        <Callout tone="warning" title={errorMessage(transient.code)}>
          Still trying. The request carries on in the background and this page catches up automatically.
        </Callout>
      )}

      {error && (
        <ErrorCallout
          error={error}
          title={error.status === 404 ? 'This request no longer exists' : undefined}
          actions={
            <>
              <button className="btn btn-ghost btn-sm" onClick={refresh}>
                Try again
              </button>
              {item && error.status === 404 && (
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    tracked.remove(tenant, kind, id);
                    navigate(`/${tenant}/requests`);
                  }}
                >
                  Remove from list
                </button>
              )}
            </>
          }
        />
      )}

      {!p && !error && (
        <div className="card loading-card">
          <Spinner /> Loading…
        </div>
      )}

      {p && (
        <>
          {kind === 'card' && <StageBar progress={p} />}

          <StatusHero desc={describeProgress(p, view)} live={!p.finished}>
            {p.pendingReview && !p.finished ? (
              <PendingPanel
                key={`${p.pendingReview.kind}-${p.pendingReview.sinceMillis}-${view}`}
                tenant={tenant}
                kind={kind}
                requestId={id}
                progress={p}
                onDecided={refresh}
              />
            ) : nextPath ? (
              <Link to={nextPath} className="btn btn-primary btn-sm">
                Follow the {JOURNEY_LABELS[(facts.nextJourney as 'REISSUE') ?? 'REISSUE'].toLowerCase()} →
              </Link>
            ) : p.finished ? (
              <div className="btn-row">
                {p.card && kind === 'card' && !ended && (
                  <Link to={`/${tenant}/cards/${encodeURIComponent(p.card.cardId)}`} className="btn btn-primary btn-sm">
                    Open the card
                  </Link>
                )}
                {ended && journey === 'ISSUE' && (
                  <Link to={`/${tenant}/apply?scenario=approved`} className="btn btn-primary btn-sm">
                    Apply again
                  </Link>
                )}
              </div>
            ) : null}
          </StatusHero>

          <div className="detail-grid">
            <section className="card" data-tour="timeline">
              <div className="card-head">
                <h2>Progress</h2>
              </div>
              <ProgressBar steps={p.steps} finished={p.finished} />
              <StepTimeline steps={p.steps} finished={p.finished} technical={technical} />
            </section>

            <aside className="detail-side">
              {p.card && <RequestCard key={p.card.cardId} tenant={tenant} cardId={p.card.cardId} />}
              {kind === 'card' && (
                <DemoPanel
                  tenant={tenant}
                  requestId={id}
                  cardId={p.card?.cardId ?? null}
                  cardActive={p.status === 'ACTIVE'}
                  finished={p.finished}
                  onChanged={refresh}
                />
              )}

              {!p.finished && kind === 'card' && (
                <section className="card" data-tour="actions">
                  <h2>Actions</h2>
                  {canCancel ? (
                    <CancelPanel tenant={tenant} requestId={id} onCancelled={refresh} />
                  ) : (
                    <p className="muted small">
                      The order is with the card bureau, so it can't be cancelled.{' '}
                      {p.card && <Link to={`/${tenant}/cards/${encodeURIComponent(p.card.cardId)}`}>Close or block the card instead →</Link>}
                    </p>
                  )}
                </section>
              )}

              <section className="card" data-tour="details">
                <h2>Details</h2>
                <dl className="kv">
                  <dt>Request</dt>
                  <dd>
                    {p.requestStatus ? (
                      <span className={`badge badge-${statusTone(p.requestStatus)}`} data-request-status={p.requestStatus}>
                        {REQUEST_STATUS_LABELS[p.requestStatus]}
                      </span>
                    ) : (
                      '—'
                    )}
                  </dd>
                  {(p.card || kind === 'case') && (
                    <>
                      <dt>Card</dt>
                      <dd>
                        <StatusBadge status={p.status} finished={p.finished} />
                      </dd>
                    </>
                  )}
                  <Row label="Account" value={item?.input?.accountRef} />
                  <Row label="Requested limit" value={money(facts.requestedLimitMinor)} />
                  <Row label="Approved limit" value={money(facts.approvedLimitMinor)} />
                  <Row label="Fee" value={facts.feeMinor === '0' ? 'Waived' : money(facts.feeMinor)} />
                  <Row label="Raised by" value={facts.raisedBy} />
                  <Row label="Batch" value={facts.batchRef} />
                  <Row label="Tracking" value={facts.trackingRef} />
                  <Row label="Faulty cards remade" value={facts.spoiledCards} />
                  <Row label="Reminders sent" value={facts.reminders} />
                  <Row label="Reason" value={facts.reason?.replace(/_/g, ' ').toLowerCase() ?? facts.problem?.replace(/_/g, ' ').toLowerCase()} />
                  <Row label="Dispute" value={facts.dispute ? 'Flagged' : undefined} />
                  <Row label="Old card status" value={facts.oldCardStatus?.replace(/_/g, ' ').toLowerCase()} />
                  {p.card && (
                    <>
                      <dt>Card ID</dt>
                      <dd>
                        <Link to={`/${tenant}/cards/${encodeURIComponent(p.card.cardId)}`}>
                          <code>{p.card.cardId}</code>
                        </Link>
                      </dd>
                    </>
                  )}
                  {facts.oldCardId && facts.oldCardId !== p.card?.cardId && (
                    <>
                      <dt>Old card</dt>
                      <dd>
                        <Link to={`/${tenant}/cards/${encodeURIComponent(facts.oldCardId)}`}>
                          <code>{facts.oldCardId}</code>
                        </Link>
                      </dd>
                    </>
                  )}
                  {facts.originCaseId && (
                    <>
                      <dt>From case</dt>
                      <dd>
                        <Link to={`/${tenant}/cases/${encodeURIComponent(facts.originCaseId)}`}>{facts.originCaseId}</Link>
                      </dd>
                    </>
                  )}
                  {technical && (
                    <>
                      <dt>Reference</dt>
                      <dd>
                        <IdText value={id} />
                      </dd>
                      <dt>Decisions</dt>
                      <dd>{facts.decisionMode === 'AUTOMATIC' ? 'Automatic' : 'Ask me'}</dd>
                      <dt>Status code</dt>
                      <dd>
                        <code>{p.status}</code>
                        {p.reasonCode && (
                          <>
                            {' '}
                            · <code>{p.reasonCode}</code>
                          </>
                        )}
                      </dd>
                      {item && (
                        <>
                          <dt>Created</dt>
                          <dd className="small">{formatDateTime(item.createdAt)}</dd>
                        </>
                      )}
                      <dt>Workflow</dt>
                      <dd>
                        <a href={workflowUrl(kind, tenant, id)} target="_blank" rel="noreferrer">
                          Open in Temporal ↗
                        </a>
                      </dd>
                    </>
                  )}
                </dl>
                <p className="muted small">Closed requests are deleted after 24 hours (Temporal retention). The card itself stays.</p>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}
