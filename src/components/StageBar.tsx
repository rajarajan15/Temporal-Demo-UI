import type { Progress } from '../api/types';
import { stageStates, STAGES } from '../lib/steps';

/** Request, checks, creation, production, delivery, activation. Stages a journey does not have are dimmed. */
export function StageBar({ progress }: { progress: Progress }) {
  const failedFinish = progress.finished && progress.requestStatus !== 'COMPLETED';
  const states = stageStates(progress.steps, progress.finished, failedFinish);
  return (
    <ol className="stage-bar" aria-label="Stages" data-tour="stages">
      {STAGES.map((s) => (
        <li key={s.id} className={`stage stage-${states[s.id]}`} aria-current={states[s.id] === 'current' ? 'step' : undefined}>
          <span className="stage-dot" aria-hidden>
            {states[s.id] === 'done' ? '✓' : states[s.id] === 'failed' ? '✕' : ''}
          </span>
          <span className="stage-label">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}
