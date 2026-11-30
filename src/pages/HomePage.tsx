import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { CardState } from '../api/types';
import { PaymentCard } from '../components/PaymentCard';
import { RequestItem } from '../components/RequestItem';
import { Checklist } from '../guide/Checklist';
import { useTour } from '../guide/TourProvider';
import { hasEnded, sortCards } from '../lib/cardFace';
import { needsDecision } from '../lib/describe';
import { useTracked } from '../lib/store';
import { useBackgroundRefresh, useListSync } from '../lib/sync';
import { TENANT_NAMES, useTenant } from '../lib/tenant';
import { useView } from '../lib/view';

/** Customer home: my cards and requests, and what is waiting for me. Operators land on the queue. */
export function HomePage() {
  const tenant = useTenant();
  const { start } = useTour();
  const { view, customerRef } = useView();
  const all = useTracked();
  useListSync(tenant, { open: true });
  const items = useMemo(
    () => all.filter((i) => i.tenant === tenant && i.kind !== 'recon').sort((a, b) => b.createdAt - a.createdAt),
    [all, tenant],
  );
  useBackgroundRefresh(tenant, items);
  const cards = sortCards(useMyCards(tenant, customerRef));
  const past = cards.filter(hasEnded);

  const waiting = items.filter((i) => needsDecision(i, view));
  const inProgress = items.filter((i) => !i.finished && !i.gone);
  const operator = view === 'operator';

  return (
    <div className="page">
      <div className="home-hero">
        <div>
          <div className="eyebrow eyebrow-muted">
            {TENANT_NAMES[tenant]} · {operator ? 'Operator' : 'Customer'} view
          </div>
          <h1>{operator ? 'What needs a decision?' : 'What would you like to do?'}</h1>
          <p className="page-sub">
            {operator
              ? 'Decide on requests, follow production and delivery, and run the renewal check.'
              : 'Apply for a debit or credit card, follow it to your door, activate it, and get help if something goes wrong.'}
          </p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => start('main')}>
          ▶ Take the tour
        </button>
      </div>

      <div className="action-tiles">
        {operator ? (
          <>
            <Link to={`/${tenant}/ops`} className={`action-tile${waiting.length ? ' action-warn' : ' action-primary'}`}>
              <span className="action-icon" aria-hidden>
                {waiting.length || '✓'}
              </span>
              <span className="action-title">Decision queue</span>
              <span className="action-text">{waiting.length ? `${waiting.length} waiting` : 'Nothing is waiting'}</span>
            </Link>
            <Link to={`/${tenant}/ops/production`} className="action-tile">
              <span className="action-icon" aria-hidden>
                ⚙
              </span>
              <span className="action-title">Production and delivery</span>
              <span className="action-text">Cards at the bureau and with the courier</span>
            </Link>
            <Link to={`/${tenant}/ops/renewals`} className="action-tile">
              <span className="action-icon" aria-hidden>
                ↻
              </span>
              <span className="action-title">Renewal check</span>
              <span className="action-text">Find cards nearing expiry</span>
            </Link>
          </>
        ) : (
          <>
            <Link to={`/${tenant}/apply`} className="action-tile action-primary">
              <span className="action-icon" aria-hidden>
                +
              </span>
              <span className="action-title">Apply for a card</span>
              <span className="action-text">Debit or credit, in six short steps</span>
            </Link>
            <Link to={`/${tenant}/requests${waiting.length ? '?filter=action' : ''}`} className={`action-tile${waiting.length ? ' action-warn' : ''}`}>
              <span className="action-icon" aria-hidden>
                {waiting.length || '✓'}
              </span>
              <span className="action-title">{waiting.length ? 'Waiting for you' : 'Nothing is waiting for you'}</span>
              <span className="action-text">{inProgress.length} in progress</span>
            </Link>
          </>
        )}
      </div>

      <div className="home-grid">
        <div className="home-main">
          <section className="card" data-tour="attention">
            <div className="card-head">
              <h2>{operator ? 'Waiting for an operator' : 'Waiting for you'}</h2>
              {waiting.length > 0 && <span className="badge badge-warning">{waiting.length}</span>}
            </div>
            {waiting.length === 0 ? (
              <div className="soft-empty">
                <p>Nothing is waiting right now.</p>
                <p className="muted small">
                  <Link to={`/${tenant}/apply?scenario=approved`}>Apply for a card →</Link>
                </p>
              </div>
            ) : (
              <ul className="req-list">
                {waiting.map((i) => (
                  <RequestItem key={`${i.kind}:${i.id}`} item={i} />
                ))}
              </ul>
            )}
          </section>

          {!operator && (
            <section className="card" data-tour="my-cards">
              <div className="card-head">
                <h2>My cards</h2>
                {customerRef && <span className="muted small">{customerRef}</span>}
              </div>
              {cards.length === 0 ? (
                <p className="muted small">No cards yet.</p>
              ) : (
                <>
                  <Wallet cards={cards.filter((c) => !hasEnded(c))} />
                  {past.length > 0 && (
                    <details className="card-past" open={past.length === cards.length}>
                      <summary>Past cards ({past.length})</summary>
                      <Wallet cards={past} />
                    </details>
                  )}
                </>
              )}
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2>Recent requests</h2>
              {items.length > 0 && <Link to={`/${tenant}/requests`}>View all ({items.length}) →</Link>}
            </div>
            {items.length === 0 ? (
              <div className="soft-empty">
                <p>No requests yet.</p>
                <Link to={`/${tenant}/apply`} className="btn btn-primary btn-sm">
                  Apply for your first card
                </Link>
              </div>
            ) : (
              <ul className="req-list">
                {items.slice(0, 5).map((i) => (
                  <RequestItem key={`${i.kind}:${i.id}`} item={i} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="home-side">
          <Checklist />
        </aside>
      </div>
    </div>
  );
}

function Wallet({ cards }: { cards: CardState[] }) {
  const tenant = useTenant();
  return (
    <ul className="card-wallet">
      {cards.map((c) => (
        <li key={c.cardId}>
          <Link to={`/${tenant}/cards/${encodeURIComponent(c.cardId)}`}>
            <PaymentCard tenant={tenant} card={c} flippable={false} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function useMyCards(tenant: ReturnType<typeof useTenant>, customerRef: string): CardState[] {
  const [cards, setCards] = useState<CardState[]>([]);
  useEffect(() => {
    let stopped = false;
    setCards([]);
    if (!customerRef) return;
    const load = () =>
      api
        .customerCards(tenant, customerRef)
        .then((r) => !stopped && setCards(r.data.cards))
        .catch(() => undefined);
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [tenant, customerRef]);
  return cards;
}
