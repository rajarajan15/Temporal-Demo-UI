
# Card Issuance Console

Web UI for the card issuance backend in `../Temporal`. A customer applies for a physical debit or credit card, follows it to the door, activates it and gets help; an operator decides, follows production and delivery, and runs renewals and reconciliation. Everything can be done and watched here. To use it, read the [user guide](../Temporal/docs/USER_GUIDE.md). To present it, follow the [demo script](../Temporal/docs/DEMO.md).

The API contract is in [frontend-context.md](frontend-context.md).

## Run

1. Start the backend from the backend repo: `infra\scripts\restart-all.cmd` (or `start-all.cmd` if it's already built).
2. Start the UI:

   ```bash
   npm install
   npm run dev
   ```

3. Open http://localhost:5173.

The backend sends no CORS headers, so the Vite dev server proxies `/v1` to `:8080` and `/mock-admin` to `:8091` (see [vite.config.ts](vite.config.ts)). `npm run build` followed by `npm run preview` uses the same proxy.

To change the Temporal Web UI links, copy `.env.example` to `.env.local` and edit it.

## Screens

| Route | View | Screen |
|---|---|---|
| `/:tenant` | Both | What is waiting, my cards, recent requests, checklist |
| `/:tenant/apply` | Customer | Six-step wizard: card, fees and terms, details, consent (starts unticked), documents, review |
| `/:tenant/requests` | Both | All requests and cases, plus Open by ID |
| `/:tenant/requests/:id` | Both | Any journey: stage bar, what is needed and from whom, every step, demo controls, cancel |
| `/:tenant/cases/:id` | Both | A problem case |
| `/:tenant/cards/:cardId` | Both | A card's current state; report a problem, replace, reissue (operator), close |
| `/:tenant/ops` | Operator | Decision queue |
| `/:tenant/ops/production` | Operator | Production and delivery board |
| `/:tenant/ops/renewals` | Operator | Run renewal check |
| `/:tenant/reconciliation`, `/:runId` | Operator | Reconciliation runs and reports |
| `/:tenant/demo` | Operator | Simulator: failing partners, automatic events, processor cards, reset |

The **view** (Customer or Operator), **Acting as**, **Pace** and the decision mode are remembered in the browser. There is no login.

The tenant (`bank-a` or `bank-b`, shown as "Bank") is part of the URL, so a link always uses the bank that owns the request.

## In-app guide

- **Guided tour.** It starts on the first visit and walks through the main areas in 9 steps, spotlighting each one. A shorter tour explains the request page the first time one opens. Replay either from the guide.
- **Guide panel.** Open it with the **Guide** button or the <kbd>?</kbd> key. It holds the tours, the getting-started checklist, how-to topics (the one for the current page opens first) with "Try it" links, and a glossary of statuses.
- **Technical details switch.** Request pages start in plain language. Turn the switch on to see step codes, timings, error codes, IDs and Temporal links. The setting is remembered.

Tours are defined in [src/guide/tours.ts](src/guide/tours.ts). Elements are targeted with `data-tour="..."` attributes.

## How it deals with backend gaps

- **The list endpoint is small.** Open requests come from `GET /v1/card-requests`, so renewals and ATM cases the bank started appear. Finished ones are remembered in `localStorage`.
- **Polling only.** Detail pages poll every second until `finished`. They keep polling through 503s and while the backend is unreachable, honouring `Retry-After`, and pause while the tab is hidden.
- **Idempotency.** New requests, cases and reconciliations get a key from `newKey()`. After a 503 or a network error, the same key is kept so that a retry can't create a duplicate. Review and cancel retries after a 503 also reuse their key.
- **Card numbers.** Client-side validation uses the same digit-run rules as the backend's `ApiResponses.java`.

## Tests

```bash
npm test            # unit tests (Vitest): form, scenarios, wording, stages, and guards that compare with ../Temporal
npm run test:e2e    # end-to-end scenarios through the UI, against the real backend
npm run test:e2e -- lost-card-reissued renewal   # run only some scenarios
```

The end-to-end suite needs the backend and `npm run dev` running. It drives the installed Chrome through `puppeteer-core`; set `CHROME_PATH` if Chrome is elsewhere, and `HEADED=1` to watch it. It resets the mocks before each scenario and saves a screenshot of each final state to `e2e/screenshots/`. Start the API with `FIRST_USE_WAIT_SECONDS=3`, because most scenarios wait for a request to finish (the default wait for a first purchase is 2 minutes). It covers the tours; a debit card with every decision; the card design and its masked number; that the PIN and OTP are sent nowhere they shouldn't be; a lower credit offer; rejection, missing document, fraud hold and a frozen account; the raiser not approving; cancel and roll-back; retries; bureau rejection and remake; failed delivery; OTP lockout; lost, misplaced, damaged and closed cards; renewal; an ATM case found through the queue; virtual cards refused; Bank B; the production board; the simulator; and reconciliation. A full run takes about 9 minutes. It expects the dev server to proxy `/v1` and `/mock-admin`; set `BASE_URL` for another port.

## Notes on backend behaviour

- **Request IDs.** The backend applies its card-number guard to `Idempotency-Key` too. About 2% of random UUIDs contain 13 or more dash-separated digits and are rejected as `INVALID_REQUEST`, so `newKey()` draws again until the key is safe. (`frontend-context.md` suggests plain `crypto.randomUUID()`, which hits this.)
- **PIN and OTP.** The PIN is checked and discarded in `PendingPanel.tsx`; only `PIN_SET` is sent. The OTP goes only to the OTP endpoint.
- **Simulator state.** The mock admin can't report which rules are on, so the UI remembers what it switched on, prunes "N calls" rules using the call counters, and shows a banner on every page while anything is on. A rule is switched off by setting it with `times: 0`.
- **Interrupted steps.** A cancelled or rejected request can leave a step in `WAITING` or `RUNNING`. The UI shows these as "Stopped" once the request has finished.

## Project layout

```
src/
  api/        client.ts (fetch wrapper, ApiError, validation patterns), types.ts
  lib/        view (customer/operator), steps (spec names, rules, stages), labels, describe, store, sync, polling, scenarios
  components/ StageBar, StepTimeline, PendingPanel (every decision, OTP, PIN, controls), DemoPanel, CardFields, shared UI
  guide/      tour engine, tour steps, guide panel, checklist
  pages/      NewCardPage (wizard), RequestDetailPage, CardPage, OpsPages, HomePage, RequestsPage, Recon*, DemoPage
e2e/          end-to-end scenarios (npm run test:e2e)
```
