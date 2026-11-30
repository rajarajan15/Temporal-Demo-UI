import { useEffect, useState } from 'react';
import type { Step, StepState } from '../api/types';
import { formatDuration, formatTime } from '../lib/format';
import { reasonLabel, STEP_STATE_TONE, stepLabel, UNDO_STEPS } from '../lib/labels';
import { SPEC_STEPS, STAGES, WAITING_ON } from '../lib/steps';
import { Badge } from './ui';

const ICONS: Record<string, string> = {
  DONE: '✓',
  FAILED: '✕',
  PARKED: '❚❚',
  WAITING: '…',
  RUNNING: '',
  PENDING: '',
  COMPENSATING: '↺',
  COMPENSATED: '↺',
  SKIPPED: '–',
};

const PLAIN_STATE: Record<StepState, string> = {
  PENDING: 'Not started',
  RUNNING: 'In progress',
  WAITING: 'Waiting',
  PARKED: 'Waiting for decision',
  DONE: 'Done',
  FAILED: 'Failed',
  COMPENSATING: 'Undoing',
  COMPENSATED: 'Undone',
  SKIPPED: 'Not needed',
};

const LIVE: StepState[] = ['RUNNING', 'WAITING', 'PARKED', 'COMPENSATING'];
const isUndo = (s: Step) => s.stage === 'UNDO' || UNDO_STEPS.has(s.name);
const stageName = (id?: string | null) => STAGES.find((s) => s.id === id)?.label;

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** Every step with its spec ID, plain name, business rule, status, who is being waited on, and time. */
export function StepTimeline({ steps, finished, technical = false }: { steps: Step[]; finished: boolean; technical?: boolean }) {
  const anyActive = !finished && steps.some((s) => s.startedAtMillis && !s.finishedAtMillis);
  const now = useNow(anyActive);

  if (steps.length === 0) {
    return (
      <p className="muted small">
        Step details aren't available right now (the worker may be restarting). The status above is still accurate.
      </p>
    );
  }

  const firstUndo = steps.findIndex(isUndo);
  let lastStage: string | undefined;

  return (
    <ol className={`timeline${technical ? '' : ' timeline-simple'}`}>
      {steps.map((raw, i) => {
        // A request that ended (cancelled, rejected) can leave an interrupted step in a live state.
        const stopped = finished && LIVE.includes(raw.state);
        const s = stopped ? { ...raw, finishedAtMillis: raw.finishedAtMillis ?? raw.startedAtMillis } : raw;
        const current = !finished && LIVE.includes(s.state);
        const tone = stopped ? 'neutral' : (STEP_STATE_TONE[s.state] ?? 'neutral');
        const end = s.finishedAtMillis ?? (s.startedAtMillis ? now : null);
        const duration = s.startedAtMillis && end ? end - s.startedAtMillis : null;
        const rule = s.specId ? SPEC_STEPS[s.specId]?.rule : undefined;
        const waiting = current && s.waitingOn && s.waitingOn !== 'SYSTEM' ? WAITING_ON[s.waitingOn] : null;
        const stage = isUndo(s) ? undefined : stageName(s.stage);
        const heading = stage && stage !== lastStage ? stage : null;
        if (stage) lastStage = stage;
        return (
          <li
            key={`${s.name}-${i}`}
            data-step={s.name}
            aria-current={current ? 'step' : undefined}
            className={`tl-item tl-${tone} tl-state-${stopped ? 'stopped' : s.state.toLowerCase()}${current ? ' tl-current' : ''}${s.parentSpecId ? ' tl-child' : ''}`}
          >
            {i === firstUndo && <div className="tl-divider">Undoing completed steps</div>}
            {heading && <div className="tl-stage">{heading}</div>}
            <div className="tl-marker" aria-hidden>
              {stopped ? '–' : s.state === 'RUNNING' ? <span className="tl-spin" /> : ICONS[s.state]}
            </div>
            <div className="tl-content">
              <div className="tl-head">
                {s.specId && <span className="tl-spec">{s.specId}</span>}
                <span className="tl-name">{stepLabel(s.name, s.specId)}</span>
                {stopped ? (
                  <Badge tone="neutral">Stopped</Badge>
                ) : (
                  s.state !== 'PENDING' && s.state !== 'DONE' && <Badge tone={tone}>{waiting ?? PLAIN_STATE[s.state] ?? s.state}</Badge>
                )}
                {!!s.attempt && s.attempt > 1 && <Badge tone="warning">Attempt {s.attempt}</Badge>}
                {s.startedAtMillis && (
                  <span className="tl-dur">
                    {formatTime(s.startedAtMillis).slice(0, 8)}
                    {duration !== null && s.state === 'DONE' && duration >= 100 ? ` · ${formatDuration(duration)}` : ''}
                  </span>
                )}
              </div>
              {rule && <div className="tl-rule">{rule}</div>}
              {technical && (
                <div className="tl-meta">
                  <code className="tl-code">{s.name}</code>
                  <span>{s.state}</span>
                  {s.note && <code>{s.note}</code>}
                  {duration !== null && !stopped && (
                    <span>
                      {s.finishedAtMillis ? 'took' : 'running for'} {formatDuration(duration)}
                    </span>
                  )}
                </div>
              )}
              {s.lastErrorCode && (technical || s.state === 'FAILED') && (
                <div className={s.state === 'FAILED' ? 'tl-error' : 'tl-note'}>
                  {s.state === 'FAILED' ? reasonLabel(s.lastErrorCode) : 'Last code'} <code>{s.lastErrorCode}</code>
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
