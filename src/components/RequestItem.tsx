import { Link } from 'react-router-dom';
import { describeItem, needsDecision } from '../lib/describe';
import { formatDateTime, formatMinor, shortId, timeAgo } from '../lib/format';
import { REQUEST_STATUS_LABELS, statusTone } from '../lib/labels';
import { JOURNEY_LABELS } from '../lib/steps';
import type { TrackedItem } from '../lib/store';
import { useView } from '../lib/view';
import { Badge, StatusBadge } from './ui';

export const itemHref = (i: TrackedItem) => `/${i.tenant}/${i.kind === 'case' ? 'cases' : 'requests'}/${encodeURIComponent(i.id)}`;

export function itemTitle(i: TrackedItem): string {
  const journey = JOURNEY_LABELS[i.journey ?? (i.kind === 'case' ? 'RECOVERY' : 'ISSUE')];
  const reason = i.reason ? ` (${i.reason.replace(/_/g, ' ').toLowerCase()})` : '';
  const who = i.input ? `${i.input.fundingType === 'CREDIT' ? 'credit' : 'debit'} · ${i.input.customerRef}` : shortId(i.id);
  return `${journey}${reason} · ${who}`;
}

/** A readable row: what it is, what's happening, and the one action that matters. */
export function RequestItem({ item: i, onForget }: { item: TrackedItem; onForget?: () => void }) {
  const { view } = useView();
  const act = needsDecision(i, view);
  return (
    <li className={`req-item${act ? ' req-attention' : ''}`}>
      <Link to={itemHref(i)} className="req-main">
        <div className="req-title">{itemTitle(i)}</div>
        <div className="req-sub">
          {describeItem(i)}
          {i.input?.requestedLimitMinor && <span className="muted"> · asked for {formatMinor(i.input.requestedLimitMinor)}</span>}
        </div>
      </Link>
      <div className="req-side">
        {i.finished && i.requestStatus && i.requestStatus !== 'COMPLETED' ? (
          <Badge tone={statusTone(i.requestStatus)}>{REQUEST_STATUS_LABELS[i.requestStatus]}</Badge>
        ) : (
          <StatusBadge status={i.lastStatus} finished={i.finished} gone={i.gone} />
        )}
        <span className="muted small" title={formatDateTime(i.createdAt)}>
          {timeAgo(i.createdAt)}
        </span>
        {act ? (
          <Link to={itemHref(i)} className="btn btn-primary btn-sm">
            {view === 'operator' ? 'Decide' : 'Open'}
          </Link>
        ) : onForget ? (
          <button type="button" className="btn btn-ghost btn-xs req-forget" onClick={onForget} title="Remove from this list">
            Remove
          </button>
        ) : null}
      </div>
    </li>
  );
}
