import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import type { NextEvent, Tenant } from '../api/types';
import { errorMessage } from '../lib/labels';
import { Callout, Spinner } from './ui';

export const EVENT_LABELS: Record<string, { label: string; failure?: boolean }> = {
  BUREAU_ACCEPTED: { label: 'Bureau accepts the order' },
  BUREAU_REJECTED: { label: 'Bureau rejects the order', failure: true },
  CARD_PRODUCED: { label: 'Card is made and passes' },
  QC_FAILED: { label: 'Quality check fails', failure: true },
  DISPATCHED: { label: 'Courier picks it up' },
  DELIVERED: { label: 'Delivered, recipient verified' },
  DELIVERY_FAILED: { label: 'Delivery attempt fails', failure: true },
  RETURNED: { label: 'Returned to sender', failure: true },
};

/** Buttons for the partner events possible now: UI → mock → webhook → API → workflow signal. */
export function EventButtons({ tenant, requestId, onSent, live }: { tenant: Tenant; requestId: string; onSent?: () => void; live: boolean }) {
  const [events, setEvents] = useState<NextEvent[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.nextEvents(tenant, requestId);
      setEvents(data.events);
      setError(null);
    } catch (e) {
      setError((e as ApiError).code);
    }
  }, [tenant, requestId]);

  useEffect(() => {
    void load();
    if (!live) return;
    const t = setInterval(() => void load(), 1500);
    return () => clearInterval(t);
  }, [load, live]);

  async function send(type: string) {
    setBusy(type);
    try {
      await api.sendEvent(tenant, requestId, type);
      setEvents([]);
      onSent?.();
    } catch (e) {
      setError((e as ApiError).code);
    } finally {
      setBusy(null);
      setTimeout(() => void load(), 400);
    }
  }

  if (error) return <p className="muted small">{errorMessage(error)}</p>;
  if (events.length === 0) return <p className="muted small">No partner event is possible right now.</p>;
  return (
    <div className="event-buttons">
      {events.map((e) => {
        const info = EVENT_LABELS[e.type] ?? { label: e.type };
        return (
          <button
            key={e.type}
            type="button"
            data-event={e.type}
            className={`btn btn-sm ${info.failure ? 'btn-danger-ghost' : 'btn-primary'}`}
            disabled={!!busy}
            onClick={() => void send(e.type)}
          >
            {busy === e.type && <Spinner />}
            {info.label}
          </button>
        );
      })}
    </div>
  );
}

/** Things that happen to the card itself: a first purchase, an ATM keeping it, its expiry coming close. */
export function CardDemoButtons({ tenant, cardId, onDone }: { tenant: Tenant; cardId: string; onDone?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string } | null>(null);

  async function run(action: 'atm-capture' | 'first-use' | 'expire-soon') {
    setBusy(action);
    setMsg(null);
    try {
      const { data } = await api.cardDemo(tenant, cardId, action);
      if (action === 'first-use') {
        setMsg(
          data.approved
            ? { tone: 'success', text: 'Purchase approved.' }
            : { tone: 'warning', text: `Purchase declined: ${String(data.reason).replace(/_/g, ' ').toLowerCase()}.` },
        );
      } else if (action === 'atm-capture') {
        setMsg({ tone: 'success', text: 'The ATM reported the card. The bank opens a case: see the operator queue.' });
      } else {
        setMsg({ tone: 'success', text: 'The card now expires in 4 minutes. Run the renewal check.' });
      }
      onDone?.();
    } catch (e) {
      setMsg({ tone: 'danger', text: errorMessage((e as ApiError).code) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="event-buttons">
        <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => void run('first-use')}>
          {busy === 'first-use' && <Spinner />} Make a purchase
        </button>
        <button type="button" className="btn btn-danger-ghost btn-sm" disabled={!!busy} onClick={() => void run('atm-capture')}>
          {busy === 'atm-capture' && <Spinner />} ATM keeps the card
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => void run('expire-soon')}>
          {busy === 'expire-soon' && <Spinner />} Make it expire soon
        </button>
      </div>
      {msg && <Callout tone={msg.tone}>{msg.text}</Callout>}
    </>
  );
}

/** Everything a presenter needs to move the outside world along, without leaving the request page. */
export function DemoPanel({
  tenant,
  requestId,
  cardId,
  cardActive,
  finished,
  onChanged,
}: {
  tenant: Tenant;
  requestId: string;
  cardId: string | null;
  cardActive: boolean;
  finished: boolean;
  onChanged: () => void;
}) {
  return (
    <section className="card demo-panel" data-tour="demo-panel">
      <div className="card-head">
        <h2>Demo controls</h2>
        <Link to={`/${tenant}/demo`} className="small">
          Simulator →
        </Link>
      </div>
      {!finished && (
        <>
          <p className="muted small">What the card bureau or courier does next:</p>
          <EventButtons tenant={tenant} requestId={requestId} live onSent={onChanged} />
        </>
      )}
      {cardId && cardActive && (
        <>
          <p className="muted small">What happens to the card:</p>
          <CardDemoButtons tenant={tenant} cardId={cardId} onDone={onChanged} />
        </>
      )}
      {finished && !cardActive && <p className="muted small">This request has finished.</p>}
    </section>
  );
}
