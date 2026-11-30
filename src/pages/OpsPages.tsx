import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, newKey } from '../api/client';
import type { ListItem, ProductionOrder, Progress } from '../api/types';
import { EventButtons } from '../components/DemoPanel';
import { RequestItem } from '../components/RequestItem';
import { Callout, Empty, Spinner, StatusBadge } from '../components/ui';
import { needsDecision } from '../lib/describe';
import { timeAgo } from '../lib/format';
import { errorMessage } from '../lib/labels';
import { JOURNEY_LABELS } from '../lib/steps';
import { useTracked } from '../lib/store';
import { recordListed, useBackgroundRefresh, useListSync } from '../lib/sync';
import { scheduleUrl } from '../lib/temporal';
import { useTenant } from '../lib/tenant';
import { useView } from '../lib/view';

/** One queue for every decision, from the list endpoint, with local memory as the fallback. */
export function OpsQueuePage() {
  const tenant = useTenant();
  const all = useTracked();
  useListSync(tenant, { open: true }, 2500);
  const items = useMemo(() => all.filter((i) => i.tenant === tenant && i.kind !== 'recon'), [all, tenant]);
  useBackgroundRefresh(tenant, items);
  const mine = items.filter((i) => needsDecision(i, 'operator')).sort((a, b) => a.createdAt - b.createdAt);
  const customer = items.filter((i) => !i.gone && !i.finished && i.parked && i.pendingActor !== 'OPERATOR');

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Decision queue</h1>
          <p className="page-sub">Everything waiting for an operator, oldest first. It includes what the bank started: renewals and ATM cases.</p>
        </div>
      </div>
      <div className="card card-flush" data-tour="queue">
        {mine.length === 0 ? (
          <Empty title="Nothing is waiting for an operator">New decisions appear here within a few seconds.</Empty>
        ) : (
          <ul className="req-list">
            {mine.map((i) => (
              <RequestItem key={`${i.kind}:${i.id}`} item={i} />
            ))}
          </ul>
        )}
      </div>
      {customer.length > 0 && (
        <section className="card">
          <h2>Waiting for the customer</h2>
          <ul className="req-list">
            {customer.map((i) => (
              <RequestItem key={`${i.kind}:${i.id}`} item={i} />
            ))}
          </ul>
        </section>
      )}
      <p className="muted small">Closed requests are deleted after 24 hours (Temporal retention).</p>
    </div>
  );
}

const BUREAU: Record<string, string> = {
  SUBMITTED: 'Sent to bureau',
  ACCEPTED: 'Accepted, being made',
  REJECTED: 'Rejected',
  QC_FAILED: 'Failed quality check',
  PRODUCED: 'Produced',
};
const COURIER: Record<string, string> = {
  ORDERED: 'Waiting for pick-up',
  DISPATCHED: 'On the way',
  DELIVERED: 'Delivered',
  FAILED: 'Delivery failed',
  RETURNED: 'Returned',
  DESTROYED: 'Destroyed',
};

/** Cards at the bureau and with the courier, with the next partner event as a button. */
export function ProductionPage() {
  const tenant = useTenant();
  const [orders, setOrders] = useState<ProductionOrder[] | null>(null);
  const [totals, setTotals] = useState<{ ordered: number; produced: number; spoiled: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.production(tenant);
      setOrders(data.orders);
      setTotals(data.totals);
      setError(null);
    } catch (e) {
      setError((e as ApiError).code);
    }
  }, [tenant]);
  useEffect(() => {
    void load();
    api.autoEvents(tenant).then((r) => setAuto(!!r.data.autoEvents)).catch(() => undefined);
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [load, tenant]);

  const rows = [...(orders ?? [])].reverse();
  const balanced = totals && totals.ordered >= totals.produced + totals.spoiled;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Production and delivery</h1>
          <p className="page-sub">Every card order, from the bureau to the customer's hands.</p>
        </div>
        <label className="check-row">
          <input
            id="auto-events"
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              setAuto(e.target.checked);
              void api.setAutoEvents(tenant, e.target.checked).catch((err: ApiError) => setError(err.code));
            }}
          />{' '}
          Clean orders run by themselves
        </label>
      </div>
      {error && <Callout tone="danger" title={errorMessage(error)} />}
      {totals && (
        <div className="stats">
          <Stat label="Ordered" value={totals.ordered} />
          <Stat label="Produced" value={totals.produced} />
          <Stat label="Faulty, destroyed" value={totals.spoiled} />
          <Stat label="Being made" value={Math.max(0, totals.ordered - totals.produced - totals.spoiled)} warn={!balanced} />
        </div>
      )}
      {!orders && !error && <Spinner />}
      {orders && rows.length === 0 && <Empty title="No card orders yet">Approved requests appear here once they reach the bureau.</Empty>}
      {rows.length > 0 && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Request</th>
                <th>Batch</th>
                <th>Bureau</th>
                <th>Courier</th>
                <th>Next event (demo)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.requestId}>
                  <td>
                    <Link to={`/${tenant}/requests/${encodeURIComponent(o.requestId)}`}>{o.requestId.slice(0, 18)}</Link>
                    {o.failed > 0 && <div className="muted small">{o.failed} remade</div>}
                  </td>
                  <td className="small mono">{o.batchRef ?? '—'}</td>
                  <td className="small">{o.bureauState ? BUREAU[o.bureauState] ?? o.bureauState : 'Preparing'}</td>
                  <td className="small">
                    {o.courierState ? COURIER[o.courierState] ?? o.courierState : '—'}
                    {o.trackingRef && <div className="muted mono">{o.trackingRef}</div>}
                  </td>
                  <td>
                    <EventButtons tenant={tenant} requestId={o.requestId} live={false} key={`${o.bureauState}-${o.courierState}-${o.ordered}-${o.dispatches}`} onSent={() => void load()} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className={`stat${warn ? ' stat-warning' : ''}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

/** "Run renewal check": finds cards nearing expiry and starts one renewal each. */
export function RenewalsPage() {
  const tenant = useTenant();
  const { mode, pace } = useView();
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<Progress | null>(null);
  const [renewals, setRenewals] = useState<ListItem[]>([]);

  const load = useCallback(async () => {
    try {
      const { data } = await api.listRequests(tenant, { journey: 'RENEW' });
      setRenewals(data.items);
      data.items.forEach((i) => recordListed(tenant, i));
    } catch {
      /* shown on the next successful load */
    }
  }, [tenant]);
  useEffect(() => {
    setRun(null);
    void load();
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [load]);

  async function check() {
    setBusy(true);
    setError(null);
    try {
      await api.renewalCheck(tenant, key, mode, pace);
      for (let i = 0; i < 40; i++) {
        const { data } = await api.getRenewalRun(tenant, key);
        setRun(data);
        if (data.finished) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      setKey(newKey());
      void load();
    } catch (e) {
      const err = e as ApiError;
      if (!err.isUnavailable) setKey(newKey());
      setError(err.code);
    } finally {
      setBusy(false);
    }
  }

  const f = run?.facts ?? {};
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Renewals</h1>
          <p className="page-sub">Finds usable cards expiring within 30 days that are not being replaced already.</p>
        </div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void check()}>
          {busy && <Spinner />} Run renewal check
        </button>
      </div>
      {error && <Callout tone="danger" title={errorMessage(error)} />}
      {run?.finished && (
        <Callout tone="success" title={`${f.found ?? 0} card(s) found, ${f.started ?? 0} renewal(s) started`}>
          {Number(f.alreadyRenewing ?? 0) > 0 && `${f.alreadyRenewing} already being renewed. `}
          {Number(f.found ?? 0) === 0 && 'Open an active card and press "Make it expire soon" to see a renewal.'}
        </Callout>
      )}
      <p className="muted small">
        A schedule for regular checks exists, created paused:{' '}
        <a href={scheduleUrl(`renewal-check-${tenant}`)} target="_blank" rel="noreferrer">
          renewal-check-{tenant} ↗
        </a>
      </p>
      <section className="card">
        <h2>Renewals</h2>
        {renewals.length === 0 ? (
          <p className="muted">None yet.</p>
        ) : (
          <ul className="req-list" data-renewals>
            {renewals.map((r) => (
              <li key={r.requestId} className="req-item">
                <Link to={`/${tenant}/requests/${encodeURIComponent(r.requestId)}`} className="req-main">
                  <div className="req-title">
                    {JOURNEY_LABELS.RENEW} · {r.customerRef}
                  </div>
                  <div className="req-sub">
                    {r.running
                      ? r.pendingActor === 'OPERATOR'
                        ? 'Waiting for an operator'
                        : r.pendingActor === 'CUSTOMER'
                          ? 'Waiting for the customer'
                          : 'In progress'
                      : 'Finished'}
                  </div>
                </Link>
                <div className="req-side">
                  <StatusBadge status={r.cardStatus} finished={!r.running} />
                  <span className="muted small">{timeAgo(r.startedAtMillis)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
