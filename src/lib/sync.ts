import { useEffect, useRef } from 'react';
import { api, ApiError, type RequestKind } from '../api/client';
import type { ListItem, Progress, Tenant } from '../api/types';
import { tracked, type TrackedItem } from './store';

/** Records the latest progress in local memory, adding the item if it was opened by ID. */
export function recordProgress(tenant: Tenant, kind: RequestKind, id: string, p: Progress) {
  const patch: Partial<TrackedItem> = {
    lastStatus: p.status,
    reasonCode: p.reasonCode,
    finished: p.finished,
    parked: !!p.pendingReview,
    pendingActor: p.pendingReview?.actor ?? null,
    requestStatus: p.requestStatus ?? null,
    journey: p.journey ?? null,
    gone: false,
    cardId: p.card?.cardId ?? null,
  };
  if (p.facts?.oldCardId) patch.oldCardId = p.facts.oldCardId;
  if (tracked.get(tenant, kind, id)) tracked.patch(tenant, kind, id, patch);
  else tracked.upsert({ id, tenant, kind, ...patch });
}

/** A request found through the list endpoint, for example a renewal the bank started. */
export function recordListed(tenant: Tenant, item: ListItem) {
  const kind: RequestKind = item.journey === 'RECOVERY' ? 'case' : 'card';
  const patch: Partial<TrackedItem> = {
    lastStatus: item.cardStatus,
    journey: item.journey,
    finished: !item.running,
    parked: item.running && !!item.pendingActor && item.pendingActor !== 'NONE',
    pendingActor: item.pendingActor === 'NONE' ? null : item.pendingActor,
    cardId: item.cardId,
  };
  if (tracked.get(tenant, kind, item.requestId)) tracked.patch(tenant, kind, item.requestId, patch);
  else tracked.upsert({ id: item.requestId, tenant, kind, createdAt: item.startedAtMillis, ...patch });
}

export function recordGone(tenant: Tenant, kind: TrackedItem['kind'], id: string) {
  tracked.patch(tenant, kind, id, { gone: true });
}

/** Keeps unfinished requests for a tenant up to date while a list is on screen. */
export function useBackgroundRefresh(tenant: Tenant, items: TrackedItem[], everyMs = 3000) {
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const unfinishedKey = items
    .filter((i) => !i.finished && !i.gone && i.kind !== 'recon')
    .map((i) => i.id)
    .join(',');
  useEffect(() => {
    if (!unfinishedKey) return;
    let inFlight = false;
    const tick = async () => {
      if (document.hidden || inFlight) return;
      inFlight = true;
      await refreshItems(itemsRef.current.filter((i) => !i.finished && !i.gone));
      inFlight = false;
    };
    void tick();
    const t = setInterval(() => void tick(), everyMs);
    return () => clearInterval(t);
  }, [unfinishedKey, tenant, everyMs]);
}

/** Pulls requests from the list endpoint into local memory, so bank-started ones appear too. */
export function useListSync(tenant: Tenant, filter: Parameters<typeof api.listRequests>[1], everyMs = 4000) {
  const key = JSON.stringify(filter);
  useEffect(() => {
    let stopped = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const { data } = await api.listRequests(tenant, filter);
        if (!stopped) data.items.forEach((i) => recordListed(tenant, i));
      } catch {
        /* the list is a convenience; local memory still works */
      }
    };
    void tick();
    const t = setInterval(() => void tick(), everyMs);
    return () => {
      stopped = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, key, everyMs]);
}

/** Re-fetches tracked requests, a few at a time. */
export async function refreshItems(items: TrackedItem[], concurrency = 4): Promise<void> {
  const queue = items.filter((i) => i.kind !== 'recon');
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        const kind = item.kind as RequestKind;
        const { data } = await api.getProgress(item.tenant, kind, item.id);
        recordProgress(item.tenant, kind, item.id, data);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) recordGone(item.tenant, item.kind, item.id);
        // Transient errors: leave the last known state.
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
}
