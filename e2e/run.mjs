/**
 * End-to-end scenarios against the real backend, driven through the UI in Chrome.
 *
 * Needs: the backend running (infra\scripts\start-all.cmd in the backend repo) and
 * the UI dev server (npm run dev). Then: npm run test:e2e [-- scenario-name ...]
 *
 * Env: BASE_URL (default http://localhost:5173), CHROME_PATH, HEADED=1.
 * Screenshots of each scenario's final state go to e2e/screenshots/.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const CHROME =
  process.env.CHROME_PATH ??
  (process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    : process.platform === 'darwin'
      ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : '/usr/bin/google-chrome');
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Check extends Error {}
function expect(cond, msg) {
  if (!cond) throw new Check(msg);
}

async function mock(method, path, body) {
  const res = await fetch(`${BASE}/mock-admin${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`mock-admin ${method} ${path} -> ${res.status}`);
}

/** Page helpers. Waits poll on an interval: rAF polling stalls in background headless tabs. */
function helpers(page) {
  const text = (sel) => page.$eval(sel, (e) => e.textContent?.trim() ?? '').catch(() => '');
  const waitFor = (fn, arg, timeout = 15000) => page.waitForFunction(fn, { polling: 250, timeout }, arg);
  const waitText = (sel, re, timeout) =>
    waitFor(
      ([s, src]) => new RegExp(src, 'i').test(document.querySelector(s)?.textContent ?? ''),
      [sel, re.source],
      timeout,
    ).catch(async () => {
      throw new Check(`timed out waiting for ${sel} to match ${re}; it says: "${await text(sel)}"`);
    });
  /** Clicks the first visible element matching `sel` whose text contains `label`. */
  const clickText = async (sel, label, timeout = 15000) => {
    const handle = await waitFor(
      ([s, l]) =>
        [...document.querySelectorAll(s)].find(
          (e) => e.textContent?.includes(l) && e.getClientRects().length > 0 && !e.disabled,
        ),
      [sel, label],
      timeout,
    ).catch(() => {
      throw new Check(`no clickable ${sel} with text "${label}"`);
    });
    await handle.asElement().click();
  };
  const exists = async (sel, label) =>
    page.evaluate(([s, l]) => [...document.querySelectorAll(s)].some((e) => !l || e.textContent?.includes(l)), [sel, label]);
  return { text, waitFor, waitText, clickText, exists };
}

/** Switches between the Customer and Operator views in the top bar. */
async function view(page, h, name) {
  await h.clickText('.view-switch button', name);
  await h.waitFor((v) => document.querySelector(`.app.view-${v}`), name.toLowerCase());
}

/** Applies for a card through the wizard, as the customer, and returns the request ID. */
async function apply(page, h, { tenant = 'bank-a', scenario = 'approved', auto = true, details } = {}) {
  await page.goto(`${BASE}/${tenant}/apply?scenario=${scenario}`, { waitUntil: 'networkidle0' });
  const next = () => page.click('[data-tour=wizard-next]');
  await h.waitText('.pick.selected', /./);
  await next(); // card -> fees
  await page.waitForSelector('#disclosure');
  await page.click('#disclosure');
  await next();
  await page.waitForSelector('#customerRef');
  if (details) await details();
  await next();
  await page.waitForSelector('#consent');
  expect(!(await page.$eval('#consent', (e) => e.checked)), 'consent must start unticked');
  await page.click('#consent');
  await next();
  await h.waitText('h2', /Documents/);
  await next();
  await page.waitForSelector('#mode');
  await page.select('#mode', auto ? 'AUTOMATIC' : 'ASK');
  await next();
  await h.waitFor(() => location.pathname.includes('/requests/'), null, 15000);
  return decodeURIComponent(page.url().split('/requests/')[1]);
}

/** Presses a decision button in the panel, once the panel shows this title. */
async function decide(page, h, title, button, timeout = 20000) {
  await h.waitText('.hero-title', title, timeout);
  await h.clickText('.review button', button, timeout);
}

/** Presses a partner event in the demo panel. */
async function event(page, type, timeout = 25000) {
  const sel = `[data-event=${type}]:not([disabled])`;
  await page.waitForSelector(sel, { timeout }).catch(() => {
    throw new Check(`partner event ${type} never became possible`);
  });
  await page.$eval(sel, (e) => e.click());
}

async function fulfil(page) {
  for (const type of ['BUREAU_ACCEPTED', 'CARD_PRODUCED', 'DISPATCHED', 'DELIVERED']) await event(page, type);
}

async function enterOtp(page, h, code) {
  await h.waitText('.hero-title', /one-time password/, 20000);
  await page.waitForSelector('#otp');
  if (!code) {
    await h.waitText('.otp-row .field-hint', /\d{6}/);
    code = /\d{6}/.exec(await h.text('.otp-row .field-hint'))[0];
  }
  await page.type('#otp', code);
  await h.clickText('.review button', 'Verify');
  return code;
}

async function activate(page, h, { pin = true } = {}) {
  await decide(page, h, /card has arrived/, 'Activate card');
  const code = await enterOtp(page, h);
  if (pin) {
    await h.waitText('.hero-title', /set your pin/);
    await page.type('#pin', '4826');
    await page.type('#pin-again', '4826');
    await h.clickText('.review button', 'Set PIN');
  }
  await decide(page, h, /card controls/, 'Keep defaults');
  return code;
}

/** An active card through the UI, in automatic mode. Returns the request ID; the page stays on it. */
async function activeCard(page, h, opts) {
  const id = await apply(page, h, opts);
  await fulfil(page);
  await activate(page, h);
  await h.waitText('.hero-title', /card is active/, 30000);
  return id;
}

async function openCard(page, h) {
  await h.clickText('.hero-actions a', 'Open the card');
  await page.waitForSelector('[data-card-status]');
  return page.url();
}

const cardStatus = (h, status, timeout) =>
  h.waitFor((s) => document.querySelector('[data-card-status]')?.getAttribute('data-card-status') === s, status, timeout).catch(() => {
    throw new Check(`card never became ${status}`);
  });

const stepClass = (page, name) => page.$eval(`[data-step=${name}]`, (e) => e.className).catch(() => '');

const scenarios = {
  async 'debit-ask-every-decision'(page, h) {
    await apply(page, h, { auto: false });
    await h.waitText('.hero-title', /waiting for the bank/);
    expect(!(await h.exists('.review button', 'Approve')), 'the customer must not see approval buttons');
    await view(page, h, 'Operator');
    await decide(page, h, /KYC review/, 'Approve');
    await decide(page, h, /sanctions/, 'Clear');
    await decide(page, h, /fraud check/, 'Clear');
    await decide(page, h, /final decision/, 'Approve');
    await fulfil(page);
    await h.waitText('.hero-title', /waiting for the customer/, 20000);
    await view(page, h, 'Customer');
    await activate(page, h);
    await h.waitText('.hero-title', /card is active/, 30000);
    const ids = await page.$$eval('.tl-spec', (els) => els.map((e) => e.textContent));
    expect(ids.length === 47 && ids[0] === '1' && ids[46] === '47', `all 47 spec steps should be listed, saw ${ids.length}`);
    expect((await page.$$('.stage-done')).length === 6, 'all six stages should be done');
    expect((await stepClass(page, 'assessCredit')).includes('skipped'), 'credit assessment is not needed for debit');
    await openCard(page, h);
    await cardStatus(h, 'ACTIVE');
  },

  async 'card-design'(page, h) {
    const replies = [];
    page.on('response', async (r) => {
      if (r.url().includes('/v1/')) replies.push(await r.text().catch(() => ''));
    });
    await apply(page, h);
    await page.waitForSelector('[data-request-card] .pay-coming', { timeout: 20000 });
    await fulfil(page);
    await activate(page, h);
    await h.waitText('.hero-title', /card is active/, 30000);
    await page.waitForSelector('[data-request-card] .pay-live', { timeout: 10000 });
    await openCard(page, h);
    await cardStatus(h, 'ACTIVE');
    const number = await page.$eval('[data-card-number]', (e) => e.textContent);
    expect(/^•••• •••• •••• \d{4}$/.test(number), `the number should be masked to its last four, saw ${number}`);
    expect((await page.$eval('.pay-number', (e) => e.textContent)) === number, 'the card shows the same number');
    expect(/^(0[1-9]|1[0-2])\/\d\d$/.test(await page.$eval('.pay-bottom .pay-field:last-child', (e) => e.lastChild.textContent)), 'expiry as MM/YY');
    await h.clickText('button', 'Show back');
    expect(await h.exists('.pay-cvv', '•••'), 'the CVV stays hidden');
    expect((await page.$eval('.pay', (e) => e.dataset.side)) === 'back', 'the card should flip');
    const leaks = replies.flatMap((t) => t.match(/9999(10|11|20|21|99)\d{10}/g) ?? []);
    expect(replies.length > 0 && leaks.length === 0, 'no reply may hold a full card number');
    await page.goto(`${BASE}/bank-a`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('.card-wallet .pay-live');
    // Locked, then shown as locked.
    await h.clickText('.card-wallet a', number.slice(-4));
    await page.waitForSelector('[data-problem=MISPLACED]');
    const card = page.url();
    await page.click('[data-problem=MISPLACED]');
    await h.waitFor(() => location.pathname.includes('/cases/'));
    await page.goto(card, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'TEMP_LOCKED', 15000);
    expect(await h.exists('.pay-ribbon', 'Locked'), 'the card should say it is locked');
  },

  async 'pin-and-otp-never-leave-the-page'(page, h) {
    const bodies = [];
    page.on('request', (r) => bodies.push(`${r.url()} ${r.postData() ?? ''}`));
    await apply(page, h);
    await fulfil(page);
    const code = await activate(page, h);
    await h.waitText('.hero-title', /card is active/, 30000);
    expect(!bodies.some((b) => b.includes('4826')), 'the PIN must not be sent anywhere');
    const withCode = bodies.filter((b) => b.includes(code));
    expect(withCode.length === 1 && withCode[0].includes('/otp'), 'the code goes only to the OTP endpoint');
  },

  async 'credit-lower-offer'(page, h) {
    await apply(page, h, { scenario: 'credit-offer', auto: false });
    await view(page, h, 'Operator');
    await decide(page, h, /KYC review/, 'Approve');
    await decide(page, h, /sanctions/, 'Clear');
    await decide(page, h, /fraud check/, 'Clear');
    await decide(page, h, /credit decision/, 'Offer lower limit');
    await h.waitText('.hero-title', /waiting for the customer/);
    await view(page, h, 'Customer');
    await h.waitText('.review-hint', /250\.00/);
    await decide(page, h, /lower limit is offered/, 'Accept');
    await view(page, h, 'Operator');
    await decide(page, h, /final decision/, 'Approve');
    await page.waitForSelector('[data-event=BUREAU_ACCEPTED]', { timeout: 25000 });
    await h.waitText('[data-tour=details]', /approved limit250\.00/i);
    await h.waitText('[data-tour=actions]', /can't be cancelled/);
  },

  async 'kyc-rejected-with-reason'(page, h) {
    await apply(page, h, { scenario: 'review' });
    await view(page, h, 'Operator');
    await h.waitText('.hero-title', /KYC review/);
    expect(await page.$$eval('.review button', (b) => b.find((x) => x.textContent.includes('Reject')).disabled), 'reject needs a reason first');
    await page.select('#reject-reason', 'KYC_DOCUMENTS_INVALID');
    await h.clickText('.review button', 'Reject');
    await h.waitText('.hero-title', /request rejected/);
    await view(page, h, 'Customer');
    await h.waitText('.hero-text', /documents could not be accepted.*undone/);
  },

  async 'missing-document'(page, h) {
    await apply(page, h, { scenario: 'missing-docs' });
    await decide(page, h, /more information needed/, 'Send the information');
    await view(page, h, 'Operator');
    await decide(page, h, /final decision/, 'Approve');
    await page.waitForSelector('[data-event=BUREAU_ACCEPTED]', { timeout: 25000 });
  },

  async 'fraud-hold'(page, h) {
    await apply(page, h, { scenario: 'fraud' });
    await view(page, h, 'Operator');
    await decide(page, h, /fraud check/, 'Hold');
    await decide(page, h, /on fraud hold/, 'Clear');
    await decide(page, h, /final decision/, 'Approve');
    await page.waitForSelector('[data-event=BUREAU_ACCEPTED]', { timeout: 25000 });
  },

  async 'raiser-cannot-approve'(page, h) {
    await apply(page, h, {
      details: async () => {
        await page.select('#channel', 'BRANCH');
        await page.waitForSelector('#raisedBy');
        await page.$eval('#raisedBy', (e) => e.select());
        await page.type('#raisedBy', 'ops-1');
      },
    });
    await view(page, h, 'Operator');
    await h.waitText('.hero-title', /final decision/, 20000);
    await h.clickText('.review button', 'Approve');
    await h.waitText('.review .callout-danger', /cannot approve/);
    await page.$eval('[aria-label="Acting as"]', (e) => e.select());
    await page.type('[aria-label="Acting as"]', 'ops-9');
    await h.clickText('.review button', 'Approve');
    await page.waitForSelector('[data-event=BUREAU_ACCEPTED]', { timeout: 25000 });
  },

  async 'frozen-account'(page, h) {
    await apply(page, h, { scenario: 'frozen' });
    await h.waitText('.hero-title', /request rejected/, 20000);
    await h.waitText('.hero-text', /frozen, dormant or closed/);
  },

  async 'cancel-before-the-bureau'(page, h) {
    await apply(page, h, { auto: false });
    await h.waitText('.hero-title', /waiting for the bank/);
    await h.clickText('[data-tour=actions] button', 'Cancel request');
    await h.clickText('.panel-danger button', 'Cancel request');
    await h.waitText('.hero-title', /request ended/, 20000);
    expect(await h.exists('.tl-divider', 'Undoing'), 'undo steps should be shown');
    expect(!(await h.exists('.timeline .badge', 'Waiting for decision')), 'nothing should look live on a cancelled request');
  },

  async 'retries-exhausted-then-retry'(page, h) {
    await mock('PUT', '/failures/bank-a/core-banking/setUpCardAccount', { mode: 'OFFLINE', times: -1 });
    await apply(page, h);
    await view(page, h, 'Operator');
    await h.waitText('.hero-title', /a step needs you/, 90000);
    await mock('PUT', '/failures/bank-a/core-banking/setUpCardAccount', { mode: 'OFFLINE', times: 0 });
    await h.clickText('.review button', 'Retry');
    await page.waitForSelector('[data-event=BUREAU_ACCEPTED]', { timeout: 30000 });
  },

  async 'creation-declined-rolls-back'(page, h) {
    await mock('PUT', '/failures/bank-a/processor/createPhysicalCard', { mode: 'BUSINESS_ERROR', times: -1, code: 'CREATION_DECLINED' });
    await apply(page, h);
    await h.waitText('.hero-title', /request rejected/, 20000);
    expect((await page.$$('.tl-state-compensated')).length >= 3, 'fee, account and application should be undone');
  },

  async 'bureau-reject-then-remake'(page, h) {
    await apply(page, h);
    await event(page, 'BUREAU_REJECTED');
    await view(page, h, 'Operator');
    await decide(page, h, /bureau rejected/, 'Retry');
    await event(page, 'BUREAU_ACCEPTED');
    await event(page, 'QC_FAILED');
    await event(page, 'BUREAU_ACCEPTED');
    await event(page, 'CARD_PRODUCED');
    await page.waitForSelector('[data-event=DISPATCHED]', { timeout: 25000 });
    await h.waitText('[data-tour=details]', /faulty cards remade1/i);
  },

  async 'failed-delivery-destroyed'(page, h) {
    await apply(page, h);
    for (const type of ['BUREAU_ACCEPTED', 'CARD_PRODUCED', 'DISPATCHED', 'DELIVERY_FAILED', 'DISPATCHED', 'DELIVERY_FAILED']) await event(page, type);
    await h.waitText('.hero-title', /request ended/, 60000);
    await h.waitText('.hero-text', /could not be delivered.*undone/);
  },

  async 'otp-lockout'(page, h) {
    await apply(page, h);
    await fulfil(page);
    await decide(page, h, /card has arrived/, 'Activate card');
    for (const left of [2, 1]) {
      await enterOtp(page, h, '000000');
      await h.waitText('.otp-row .field-hint', new RegExp(`${left} attempt`));
    }
    await enterOtp(page, h, '000000');
    await h.waitText('.hero-title', /waiting for the bank/);
    await view(page, h, 'Operator');
    await decide(page, h, /locked after wrong codes/, 'Retry');
    await view(page, h, 'Customer');
    await enterOtp(page, h);
    await h.waitText('.hero-title', /set your pin/);
  },

  async 'lost-card-reissued'(page, h) {
    await activeCard(page, h);
    const oldCard = await openCard(page, h);
    await page.click('[data-problem=LOST]');
    await h.waitFor(() => location.pathname.includes('/cases/'));
    await decide(page, h, /recent transactions/, 'All are mine');
    await h.waitText('.hero-title', /what next/);
    expect(await page.$$eval('.review button', (b) => b.find((x) => x.textContent.includes('Send a new card')).disabled), 'a new card needs consent');
    await page.click('#next-consent');
    await h.clickText('.review button', 'Send a new card');
    await h.waitText('.hero-title', /case closed/);
    await h.clickText('.hero-actions a', 'Follow the reissue');
    await fulfil(page);
    await activate(page, h);
    await h.waitText('.hero-title', /card is active/, 30000);
    await page.goto(oldCard, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'CLOSED');
    expect(!(await page.$('[data-problem]')), 'nothing can be reported for a closed card');
  },

  async 'misplaced-then-found'(page, h) {
    await activeCard(page, h);
    const card = await openCard(page, h);
    await page.click('[data-problem=MISPLACED]');
    await decide(page, h, /recent transactions/, 'All are mine');
    await decide(page, h, /did you find/, 'I found it');
    await enterOtp(page, h);
    await h.waitText('.hero-title', /case closed/);
    await page.goto(card, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'ACTIVE');
  },

  async 'close-card'(page, h) {
    await activeCard(page, h);
    const card = await openCard(page, h);
    await page.click('[data-problem=CLOSE_REQUESTED]');
    await h.waitText('.hero-title', /case closed/, 20000);
    await page.goto(card, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'CLOSED');
  },

  async 'damaged-card-replaced'(page, h) {
    await activeCard(page, h);
    const oldCard = await openCard(page, h);
    await page.click('#change-consent');
    await h.clickText('button', 'Replace a damaged card');
    await h.waitFor(() => location.pathname.includes('/requests/'));
    await enterOtp(page, h);
    await fulfil(page);
    await activate(page, h, { pin: false });
    await h.waitText('.hero-title', /card is active/, 30000);
    expect((await stepClass(page, 'setPin')).includes('skipped'), 'the PIN carries over');
    await page.goto(oldCard, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'REPLACED');
  },

  async renewal(page, h) {
    await activeCard(page, h);
    const oldCard = await openCard(page, h);
    await h.clickText('.demo-panel button', 'Make a purchase');
    await h.waitText('.demo-panel .callout', /approved/);
    await h.clickText('.demo-panel button', 'Make it expire soon');
    await h.waitText('.demo-panel .callout', /expires in 4 minutes/);
    await view(page, h, 'Operator');
    await page.goto(`${BASE}/bank-a/ops/renewals`, { waitUntil: 'networkidle0' });
    await h.clickText('button', 'Run renewal check');
    await h.waitText('.callout-success', /1 renewal\(s\) started/, 20000);
    // Earlier runs leave renewals in the list, so open this customer's.
    const customer = await page.evaluate(() => localStorage.getItem('card-console.pref.customerRef'));
    await h.clickText('[data-renewals] a', customer);
    await h.waitText('.hero-title', /waiting for the customer/, 20000);
    await view(page, h, 'Customer');
    await decide(page, h, /being renewed/, 'Send me the new card');
    await fulfil(page);
    await activate(page, h, { pin: false });
    await h.waitText('.hero-title', /card is active/, 30000);
    await page.goto(oldCard, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'CLOSED');
  },

  async 'atm-capture-in-the-queue'(page, h) {
    await activeCard(page, h);
    const card = await openCard(page, h);
    await h.clickText('.demo-panel button', 'ATM keeps the card');
    // Started by the bank, so it can only be found through the list endpoint.
    await view(page, h, 'Operator');
    await page.goto(`${BASE}/bank-a/ops`, { waitUntil: 'networkidle0' });
    await h.clickText('[data-tour=queue] .req-main', 'Problem case', 20000);
    await decide(page, h, /captured by an ATM/, 'Destroy');
    await view(page, h, 'Customer');
    await decide(page, h, /what next/, 'Nothing for now');
    await h.waitText('.hero-title', /case closed/);
    await page.goto(card, { waitUntil: 'networkidle0' });
    await cardStatus(h, 'BLOCKED');
  },

  async 'virtual-is-refused'(page, h) {
    await page.goto(`${BASE}/bank-a/apply`, { waitUntil: 'networkidle0' });
    expect(!(await h.exists('body', 'irtual')), 'the UI should not mention virtual cards');
    const code = await page.evaluate(async () => {
      const r = await fetch('/v1/card-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': 'bank-a', 'Idempotency-Key': 'e2e-virtual' },
        body: JSON.stringify({ cardType: 'VIRTUAL', productCode: 'VIRTUAL_STANDARD', customerRef: 'c', accountRef: 'a', spendLimitMinor: 100 }),
      });
      return `${r.status} ${(await r.json()).code}`;
    });
    expect(code === '400 UNSUPPORTED_CARD_TYPE', `expected a refusal, got ${code}`);
  },

  async 'bank-b'(page, h) {
    await page.goto(`${BASE}/bank-a/apply`, { waitUntil: 'networkidle0' });
    await page.select('[data-tour=bank] select', 'bank-b');
    await h.waitFor(() => location.pathname === '/bank-b/apply');
    const id = await apply(page, h, { tenant: 'bank-b' });
    expect(page.url().includes('/bank-b/'), 'the request belongs to bank B');
    await page.goto(`${BASE}/bank-a/requests/${id}`, { waitUntil: 'networkidle0' });
    await h.waitText('.callout-danger', /no longer exists/);
  },

  async 'production-board'(page, h) {
    const id = await apply(page, h);
    await view(page, h, 'Operator');
    await page.goto(`${BASE}/bank-a/ops/production`, { waitUntil: 'networkidle0' });
    await h.waitText('.table', new RegExp(id.slice(0, 8)), 20000);
    await event(page, 'BUREAU_ACCEPTED');
    await h.waitText('.table', /accepted, being made/);
  },

  async 'simulator-state'(page, h) {
    await page.goto(`${BASE}/bank-a/demo`, { waitUntil: 'networkidle0' });
    await h.waitText('[data-tour=sim-active]', /no scenarios are on/);
    await h.clickText('.scenario', 'Core banking offline');
    await h.waitText('[data-tour=sim-active]', /Core banking offline.*every call/);
    await page.goto(`${BASE}/bank-a`, { waitUntil: 'networkidle0' });
    await h.waitText('.sim-banner', /Core banking offline/);
    await page.goto(`${BASE}/bank-a/demo`, { waitUntil: 'networkidle0' });
    await h.clickText('.active-rules button', 'Switch off');
    await h.waitText('[data-tour=sim-active]', /no scenarios are on/);
  },

  async reconciliation(page, h) {
    await mock('POST', '/cards/bank-a/orphan');
    await page.goto(`${BASE}/bank-a/reconciliation`, { waitUntil: 'networkidle0' });
    await h.clickText('button', 'Start reconciliation');
    await h.waitFor(() => location.pathname.includes('/reconciliation/'), null, 10000);
    await h.waitText('.stats', /Discrepancies/, 20000);
    expect(await h.exists('.badge', 'Unknown to platform'), 'the orphan card should be reported');
  },
};

/** The guided tours run in a context without the "seen" flags. */
async function tours(page, h) {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  for (let i = 0; i < 9; i++) {
    await page.waitForSelector('.tour-pop h3', { timeout: 8000 });
    await sleep(450);
    expect((await h.text('.tour-step')).includes(`${i + 1} of 9`), `main tour should be on step ${i + 1}`);
    await page.click('.tour-actions .btn-primary');
    await sleep(150);
  }
  await sleep(400);
  expect(!(await page.$('.tour')), 'main tour should close after the last step');
  await apply(page, h, { auto: false });
  await page.waitForSelector('.tour', { timeout: 8000 }).catch(() => {
    throw new Check('the request tour should start on the first request page');
  });
  let steps = 0;
  while (await page.$('.tour')) {
    await page.waitForSelector('.tour-pop h3', { timeout: 8000 });
    await sleep(450);
    steps++;
    await page.click('.tour-actions .btn-primary');
    await sleep(200);
  }
  expect(steps === 6, `request tour should have 6 steps with a decision pending, had ${steps}`);
}

async function main() {
  const only = process.argv.slice(2);
  const all = { tours, ...scenarios };
  const names = only.length ? only : Object.keys(all);
  const unknown = names.filter((n) => !all[n]);
  if (unknown.length) {
    console.error(`Unknown scenario(s): ${unknown.join(', ')}\nAvailable: ${Object.keys(all).join(', ')}`);
    process.exit(2);
  }

  try {
    await fetch(`${BASE}/mock-admin/counters/bank-a`).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
    });
  } catch {
    console.error(`Can't reach the UI and mock admin at ${BASE}. Start the backend and \`npm run dev\` first.`);
    process.exit(2);
  }

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: !process.env.HEADED,
    args: ['--window-size=1366,900'],
  });
  const results = [];
  for (const name of names) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 1366, height: 900 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (name !== 'tours') {
      await page.evaluateOnNewDocument(() => {
        localStorage.setItem('card-console.pref.tour.main.seen', '1');
        localStorage.setItem('card-console.pref.tour.request.seen', '1');
      });
    }
    const h = helpers(page);
    const started = Date.now();
    process.stdout.write(`  ${name} … `);
    try {
      await mock('POST', '/reset');
      await all[name](page, h);
      expect(errors.length === 0, `page errors: ${errors.join('; ')}`);
      results.push({ name, ok: true });
      console.log(`ok (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    } catch (e) {
      results.push({ name, ok: false });
      console.log(`FAILED\n      ${e instanceof Check ? e.message : e.stack}`);
    } finally {
      await page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
      await context.close();
    }
  }
  await mock('POST', '/reset').catch(() => {});
  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed. Screenshots: ${SHOTS}`);
  process.exit(failed.length ? 1 : 0);
}

main();
