import { useState } from 'react';
import { Link } from 'react-router-dom';
import { prefs, useTracked } from '../lib/store';
import { useTenant } from '../lib/tenant';

/** Flags for tasks that leave no trace in tracked requests. */
export const markDone = (task: 'review' | 'simulate') => prefs.set(`did.${task}`, '1');

interface Task {
  id: string;
  title: string;
  text: string;
  done: boolean;
  to: string;
  cta: string;
}

export function useChecklist(): Task[] {
  const tenant = useTenant();
  const items = useTracked();
  const active = items.find((i) => i.tenant === tenant && i.kind === 'card' && i.lastStatus === 'ACTIVE' && i.cardId && !i.gone);
  const cardPage = active ? `/${tenant}/cards/${encodeURIComponent(active.cardId!)}` : `/${tenant}/apply?scenario=approved`;
  const cta = active ? 'Open your card' : 'Get a card first';

  return [
    {
      id: 'issue',
      title: 'Get a card to active',
      text: 'Apply, approve the checks, press the bureau and courier buttons, then activate.',
      done: items.some((i) => i.kind === 'card' && i.lastStatus === 'ACTIVE'),
      to: `/${tenant}/apply?scenario=approved`,
      cta: 'Apply',
    },
    {
      id: 'review',
      title: 'Decide as an operator',
      text: 'Switch to the Operator view and approve or reject a request.',
      done: prefs.get('did.review', '') === '1',
      to: `/${tenant}/ops`,
      cta: 'Open the queue',
    },
    {
      id: 'problem',
      title: 'Report a problem',
      text: 'Lose a card: it is blocked at once, then reissued.',
      done: items.some((i) => i.kind === 'case'),
      to: cardPage,
      cta,
    },
    {
      id: 'change',
      title: 'Replace or renew a card',
      text: 'Replace a damaged card, or make one expire soon and run the renewal check.',
      done: items.some((i) => i.journey === 'REPLACE' || i.journey === 'RENEW'),
      to: cardPage,
      cta,
    },
    {
      id: 'recon',
      title: 'Run a reconciliation',
      text: 'Compare the processor\'s cards with the platform\'s.',
      done: items.some((i) => i.kind === 'recon'),
      to: `/${tenant}/reconciliation`,
      cta: 'Reconcile',
    },
    {
      id: 'simulate',
      title: 'Make a partner fail',
      text: 'Take a partner offline and see how a request recovers.',
      done: prefs.get('did.simulate', '') === '1',
      to: `/${tenant}/demo`,
      cta: 'Open simulator',
    },
  ];
}

export function Checklist({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const tasks = useChecklist();
  const [hidden, setHidden] = useState(() => prefs.get('checklist.hidden', '') === '1');
  const done = tasks.filter((t) => t.done).length;
  const next = tasks.find((t) => !t.done);

  if (hidden && !compact) return null;

  return (
    <section className={`checklist${compact ? ' checklist-compact' : ' card'}`} data-tour={compact ? undefined : 'checklist'}>
      <div className="card-head">
        <div>
          <h2>Getting started</h2>
          <div className="muted small">
            {done === tasks.length ? 'All done. You know your way around!' : `${done} of ${tasks.length} done`}
          </div>
        </div>
        {!compact && (
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => {
              prefs.set('checklist.hidden', '1');
              setHidden(true);
            }}
          >
            Hide
          </button>
        )}
      </div>
      <div className="checklist-bar" aria-hidden>
        <div style={{ width: `${(done / tasks.length) * 100}%` }} />
      </div>
      <ol className="checklist-list">
        {tasks.map((t) => (
          <li key={t.id} className={`${t.done ? 'is-done' : ''}${t === next ? ' is-next' : ''}`}>
            <span className="check" aria-label={t.done ? 'Done' : 'Not done'}>
              {t.done ? '✓' : ''}
            </span>
            <div className="checklist-text">
              <div className="checklist-title">{t.title}</div>
              {!compact && <div className="muted small">{t.text}</div>}
            </div>
            {!t.done && (
              <Link to={t.to} className={`btn btn-sm ${t === next ? 'btn-primary' : 'btn-ghost'}`} onClick={onNavigate}>
                {t.cta}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
