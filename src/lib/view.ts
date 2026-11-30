import { useSyncExternalStore } from 'react';
import { isSafeRef } from '../api/client';
import type { DecisionMode } from '../api/types';
import { prefs } from './store';

/**
 * Customer or Operator view, switched in the top bar. There is no login: the operator acts under an
 * "Acting as" name, which the backend uses for separation of duties (an honour system, amendment A22).
 */
export type View = 'customer' | 'operator';

export interface ViewState {
  view: View;
  actingAs: string;
  customerRef: string;
  pace: 0 | 1 | 3;
  mode: DecisionMode;
}

const PACES = [0, 1, 3] as const;

function read(): ViewState {
  const pace = Number(prefs.get('pace', '0'));
  const acting = prefs.get('reviewer', 'ops-1');
  const customer = prefs.get('customerRef', '');
  return {
    view: prefs.get('view', 'customer') === 'operator' ? 'operator' : 'customer',
    actingAs: isSafeRef(acting) ? acting : 'ops-1',
    customerRef: isSafeRef(customer) ? customer : '',
    pace: (PACES as readonly number[]).includes(pace) ? (pace as 0 | 1 | 3) : 0,
    mode: prefs.get('mode', 'ASK') === 'AUTOMATIC' ? 'AUTOMATIC' : 'ASK',
  };
}

let state = read();
const listeners = new Set<() => void>();

export function setView(patch: Partial<ViewState>) {
  state = { ...state, ...patch };
  prefs.set('view', state.view);
  prefs.set('reviewer', state.actingAs);
  prefs.set('customerRef', state.customerRef);
  prefs.set('pace', String(state.pace));
  prefs.set('mode', state.mode);
  listeners.forEach((l) => l());
}

export function useView(): ViewState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export const viewState = () => state;
