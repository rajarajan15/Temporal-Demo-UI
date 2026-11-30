import type {
  CardState,
  CreateCardReply,
  CreatePhysicalBody,
  DecisionMode,
  Decision,
  ListItem,
  NextEvent,
  ProblemReason,
  ProductionOrder,
  Progress,
  ReconResult,
  ReconStartReply,
  ScheduleTriggerReply,
  StartReply,
  Tenant,
} from './types';

/** Every non-2xx reply. `code` comes from the `{"code": "..."}` body. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly retryAfterSeconds: number | null = null,
  ) {
    super(`${status} ${code}`);
  }

  /** 503s mean "try again shortly"; the backend may still apply the action later. */
  get isUnavailable() {
    return this.status === 503;
  }
}

/** Network failure (proxy up, backend down, or no proxy at all). */
export const NETWORK_ERROR = 'NETWORK_ERROR';

interface CallOptions {
  tenant?: Tenant;
  idempotencyKey?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export interface Reply<T> {
  status: number;
  data: T;
}

async function call<T>(method: string, path: string, opts: CallOptions = {}): Promise<Reply<T>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.tenant) headers['X-Tenant-Id'] = opts.tenant;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, NETWORK_ERROR);
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const code =
      data && typeof data === 'object' && 'code' in data && typeof (data as { code: unknown }).code === 'string'
        ? (data as { code: string }).code
        : // The Vite proxy answers a plain-text 500 (other proxies 502-504) when the backend is down.
          // The backend's own errors always carry a JSON code, so a bare 5xx means unreachable.
          res.status >= 500
          ? 'BACKEND_UNREACHABLE'
          : `HTTP_${res.status}`;
    const retryAfter = res.headers.get('Retry-After');
    throw new ApiError(res.status, code, retryAfter ? Number(retryAfter) || null : null);
  }

  return { status: res.status, data: data as T };
}

/**
 * Client-chosen request ID: 1-64 of letters, digits, `_` and `-`.
 * The backend runs keys through its card-number guard too, and about 2% of random UUIDs
 * contain 13+ digits separated only by dashes, which it rejects as INVALID_REQUEST.
 * Draw again until the key is safe.
 */
export function newKey(): string {
  let key: string;
  do key = crypto.randomUUID();
  while (CARD_NUMBER_IN_REF.test(key));
  return key;
}

export const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const REF_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/** Mirrors ApiResponses.java: the API refuses anything that could be a card number (13+ digits). */
export const CARD_NUMBER_IN_REF = /\d(?:[_-]?\d){12,}/;
export const CARD_NUMBER_IN_TEXT = /\d(?:[\s._-]?\d){12,}/;

/** A reference (customerRef, accountRef, reviewer) the API will accept. */
export const isSafeRef = (v: string) => REF_PATTERN.test(v) && !CARD_NUMBER_IN_REF.test(v);

/** Card requests (every physical journey) and recovery cases have the same calls under different paths. */
export type RequestKind = 'card' | 'case';
const base = (kind: RequestKind) => (kind === 'case' ? '/v1/cases' : '/v1/card-requests');

export const api = {
  createCard: (tenant: Tenant, key: string, body: CreatePhysicalBody) =>
    call<CreateCardReply | Progress>('POST', '/v1/card-requests', { tenant, idempotencyKey: key, body }),

  getProgress: (tenant: Tenant, kind: RequestKind, id: string, signal?: AbortSignal) =>
    call<Progress>('GET', `${base(kind)}/${encodeURIComponent(id)}`, { tenant, signal }),

  getCardRequest: (tenant: Tenant, id: string, signal?: AbortSignal) =>
    call<Progress>('GET', `/v1/card-requests/${encodeURIComponent(id)}`, { tenant, signal }),

  /** Requests and cases from Temporal visibility (eventually consistent: a new one can take a second). */
  listRequests: (tenant: Tenant, filter: { journey?: string; pendingActor?: string; customerRef?: string; open?: boolean } = {}) => {
    const q = new URLSearchParams();
    Object.entries(filter).forEach(([k, v]) => v !== undefined && v !== '' && q.set(k, String(v)));
    return call<{ items: ListItem[]; retentionHours: number }>('GET', `/v1/card-requests${q.toString() ? `?${q.toString()}` : ''}`, { tenant });
  },

  decide: (tenant: Tenant, kind: RequestKind, id: string, key: string, decision: Decision) =>
    call<{ kind: string; action: string }>('POST', `${base(kind)}/${encodeURIComponent(id)}/approvals`, {
      tenant,
      idempotencyKey: key,
      body: decision,
    }),

  /** The code goes to the API and the OTP service only; the workflow receives just the result (A18). */
  otp: (tenant: Tenant, kind: RequestKind, id: string, key: string, code: string) =>
    call<{ verified: boolean; attemptsLeft: number; locked: boolean }>('POST', `${base(kind)}/${encodeURIComponent(id)}/otp`, {
      tenant,
      idempotencyKey: key,
      body: { code },
    }),

  cancel: (tenant: Tenant, id: string, key: string, reason?: string) =>
    call<{ accepted: boolean }>('POST', `/v1/card-requests/${encodeURIComponent(id)}/cancel`, {
      tenant,
      idempotencyKey: key,
      body: reason ? { reason } : undefined,
    }),

  getCard: (tenant: Tenant, cardId: string, signal?: AbortSignal) =>
    call<CardState>('GET', `/v1/cards/${encodeURIComponent(cardId)}`, { tenant, signal }),

  customerCards: (tenant: Tenant, customerRef: string) =>
    call<{ cards: CardState[] }>('GET', `/v1/cards?customerRef=${encodeURIComponent(customerRef)}`, { tenant }),

  replace: (tenant: Tenant, cardId: string, key: string, body: Record<string, unknown>) =>
    call<StartReply | Progress>('POST', `/v1/cards/${encodeURIComponent(cardId)}/replacement`, { tenant, idempotencyKey: key, body }),

  reissue: (tenant: Tenant, cardId: string, key: string, body: Record<string, unknown>) =>
    call<StartReply | Progress>('POST', `/v1/cards/${encodeURIComponent(cardId)}/reissue`, { tenant, idempotencyKey: key, body }),

  reportProblem: (tenant: Tenant, cardId: string, key: string, reason: ProblemReason, decisionMode: DecisionMode, demoPaceSeconds: number) =>
    call<StartReply | Progress>('POST', `/v1/cards/${encodeURIComponent(cardId)}/problems`, {
      tenant,
      idempotencyKey: key,
      body: { reason, channel: 'APP', decisionMode, demoPaceSeconds },
    }),

  renewalCheck: (tenant: Tenant, key: string, decisionMode: DecisionMode, demoPaceSeconds: number) =>
    call<{ runId: string; status: string; scheduleId: string }>('POST', '/v1/renewals/check', {
      tenant,
      idempotencyKey: key,
      body: { decisionMode, demoPaceSeconds },
    }),

  getRenewalRun: (tenant: Tenant, runId: string, signal?: AbortSignal) =>
    call<Progress>('GET', `/v1/renewals/${encodeURIComponent(runId)}`, { tenant, signal }),

  startRecon: (tenant: Tenant, key: string, pageSize?: number) =>
    call<ReconStartReply>('POST', '/v1/reconciliations', {
      tenant,
      idempotencyKey: key,
      body: pageSize ? { pageSize } : undefined,
    }),

  getRecon: (tenant: Tenant, runId: string, signal?: AbortSignal) =>
    call<ReconResult>('GET', `/v1/reconciliations/${encodeURIComponent(runId)}`, { tenant, signal }),

  triggerSchedule: (tenant: Tenant) =>
    call<ScheduleTriggerReply>('POST', '/v1/reconciliations/schedule/trigger', { tenant }),

  /** Mock admin (development only). Bodies are free-form JSON. */
  mockAdmin: (method: string, path: string, body?: unknown) => call<unknown>(method, `/mock-admin${path}`, { body }),

  /** Demo panel: partner events possible now for a request, and sending one (UI -> mock -> webhook -> API -> signal). */
  nextEvents: (tenant: Tenant, requestId: string) =>
    call<{ events: NextEvent[] }>('GET', `/mock-admin/events/${tenant}/${encodeURIComponent(requestId)}/next`),
  sendEvent: (tenant: Tenant, requestId: string, type: string) =>
    call<{ eventId: string }>('POST', `/mock-admin/events/${tenant}/${encodeURIComponent(requestId)}`, { body: { type } }),
  production: (tenant: Tenant) =>
    call<{ orders: ProductionOrder[]; totals: { ordered: number; produced: number; spoiled: number } }>(
      'GET',
      `/mock-admin/production/${tenant}`,
    ),
  cardDemo: (tenant: Tenant, cardId: string, action: 'atm-capture' | 'first-use' | 'expire-soon') =>
    call<Record<string, unknown>>('POST', `/mock-admin/cards/${tenant}/${encodeURIComponent(cardId)}/${action}`, {
      body: action === 'expire-soon' ? { inSeconds: 240 } : undefined,
    }),
  autoEvents: (tenant: Tenant) => call<{ autoEvents: boolean; delayMs: number }>('GET', `/mock-admin/partners/${tenant}`),
  setAutoEvents: (tenant: Tenant, autoEvents: boolean) =>
    call<unknown>('PUT', `/mock-admin/partners/${tenant}`, { body: { autoEvents, delayMs: 1500 } }),
  demoOtp: () => call<{ code: string }>('GET', '/mock-admin/otp'),
};
