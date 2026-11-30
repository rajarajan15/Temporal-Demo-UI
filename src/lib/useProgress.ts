import { api, type RequestKind } from '../api/client';
import type { Progress, Tenant } from '../api/types';
import { recordGone, recordProgress } from './sync';
import { usePoll } from './usePoll';

/** Polls a card request or recovery case until finished, mirroring results into local memory. */
export function useProgress(tenant: Tenant, kind: RequestKind, id: string) {
  return usePoll<Progress>({
    key: `${tenant}:${kind}:${id}`,
    fetcher: (signal) => api.getProgress(tenant, kind, id, signal).then((r) => r.data),
    isDone: (p) => p.finished,
    onData: (p) => recordProgress(tenant, kind, id, p),
    onError: (e) => {
      if (e.status === 404) recordGone(tenant, kind, id);
    },
  });
}
