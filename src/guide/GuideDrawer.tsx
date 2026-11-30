import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { StatusBadge } from '../components/ui';
import { useTenant } from '../lib/tenant';
import { Checklist } from './Checklist';
import { useTour } from './TourProvider';

interface Topic {
  id: string;
  title: string;
  /** Route section this topic is most relevant to (opened by default there). */
  section: string;
  body: (tenant: string, close: () => void) => ReactNode;
}

const TOPICS: Topic[] = [
  {
    id: 'issue',
    title: 'Get a card from start to finish',
    section: 'apply',
    body: (t, close) => (
      <>
        <ol>
          <li>
            In the <strong>Customer</strong> view press <strong>Apply</strong>. Values are filled in; tick the fees and the consent.
          </li>
          <li>
            Switch to <strong>Operator</strong> and approve each check (or choose Automatic before submitting).
          </li>
          <li>
            On the request page, press what the bureau and courier do next in <strong>Demo controls</strong>.
          </li>
          <li>
            Back in <strong>Customer</strong>: activate, enter the code shown on screen, set a PIN and choose controls.
          </li>
        </ol>
        <TryIt to={`/${t}/apply?scenario=approved`} onClick={close}>
          Apply for a card
        </TryIt>
      </>
    ),
  },
  {
    id: 'review',
    title: 'Decide on requests',
    section: 'ops',
    body: (t, close) => (
      <>
        <p>
          The <strong>Queue</strong> lists everything waiting for an operator. Each decision shows the check's result and only the choices that
          make sense. A rejection needs a reason, which the customer sees.
        </p>
        <p>
          If a branch or phone request was raised by you, someone else must approve it: change <strong>Acting as</strong> in the top bar.
        </p>
        <TryIt to={`/${t}/apply?scenario=review`} onClick={close}>
          Create a request that needs review
        </TryIt>
      </>
    ),
  },
  {
    id: 'cancel',
    title: 'Cancel a request',
    section: 'requests',
    body: () => (
      <>
        <p>A request can be cancelled until its order goes to the card bureau. Steps already done are undone in reverse.</p>
        <p className="muted">After that, close or block the card from its card page instead.</p>
      </>
    ),
  },
  {
    id: 'problem',
    title: 'Lost, stolen, damaged and other problems',
    section: 'cards',
    body: () => (
      <>
        <ol>
          <li>Open the card from Home or its request, and press what happened.</li>
          <li>Lost, stolen or misused cards are blocked for good at once. A misplaced card is only locked.</li>
          <li>The case then offers a replacement or a new card. Your consent is asked first.</li>
        </ol>
        <p className="muted">A permanently blocked card is never unblocked, even if it is found.</p>
      </>
    ),
  },
  {
    id: 'renew',
    title: 'Renewal',
    section: 'ops',
    body: (t, close) => (
      <>
        <p>
          On an active card press <strong>Make it expire soon</strong>, then run the renewal check. The customer can decline before the new card is
          sent.
        </p>
        <TryIt to={`/${t}/ops/renewals`} onClick={close}>
          Open renewals
        </TryIt>
      </>
    ),
  },
  {
    id: 'recon',
    title: 'Reconciliation',
    section: 'reconciliation',
    body: (t, close) => (
      <>
        <p>Compares the processor's card list with the platform's and reports three kinds of mismatch:</p>
        <ul>
          <li>
            <strong>Unknown to platform:</strong> the processor has a card the platform never issued.
          </li>
          <li>
            <strong>Missing at processor:</strong> the platform has a card the processor doesn't.
          </li>
          <li>
            <strong>Status mismatch:</strong> both have it, with different statuses.
          </li>
        </ul>
        <p className="muted">Tip: create an "orphan card" in the Simulator first to see a mismatch.</p>
        <TryIt to={`/${t}/reconciliation`} onClick={close}>
          Run a reconciliation
        </TryIt>
      </>
    ),
  },
  {
    id: 'simulate',
    title: 'Simulate failures',
    section: 'demo',
    body: (t, close) => (
      <>
        <ol>
          <li>
            Open the <strong>Simulator</strong> and pick a scenario, e.g. <em>Bureau offline</em>.
          </li>
          <li>Apply for a new card and watch the request page.</li>
          <li>
            Press <strong>Reset everything</strong> afterwards. Some scenarios stay on until you reset.
          </li>
        </ol>
        <TryIt to={`/${t}/demo`} onClick={close}>
          Open the simulator
        </TryIt>
      </>
    ),
  },
  {
    id: 'faq',
    title: 'Where did my request go?',
    section: '',
    body: () => (
      <>
        <p>
          Open requests come from the backend's list, so renewals and ATM cases the bank started appear too. Finished ones are remembered{' '}
          <strong>in this browser</strong>; others can be opened by their ID.
        </p>
        <p>Closed requests are deleted after 24 hours (Temporal retention). The card itself stays.</p>
      </>
    ),
  },
];

const GLOSSARY: { status: string; finished?: boolean; text: string }[] = [
  { status: 'CREATED', text: 'The card record exists but can\'t be used.' },
  { status: 'IN_PRODUCTION', text: 'With the card bureau. The request can\'t be cancelled any more.' },
  { status: 'PRODUCED', text: 'Made, checked and packed.' },
  { status: 'SHIPPED', text: 'On its way with the courier.' },
  { status: 'DELIVERED', text: 'With the customer, waiting to be activated.' },
  { status: 'ACTIVE', finished: true, text: 'Ready to use.' },
  { status: 'TEMP_LOCKED', text: 'Paused. Can be unlocked after verification.' },
  { status: 'BLOCKED', finished: true, text: 'Blocked for good. Never unblocked.' },
  { status: 'RETURNED', text: 'Came back. Held, then destroyed.' },
  { status: 'REPLACED', finished: true, text: 'A newer card has taken over.' },
  { status: 'EXPIRED', finished: true, text: 'Past its expiry date.' },
  { status: 'CLOSED', finished: true, text: 'Ended.' },
];

function TryIt({ to, children, onClick }: { to: string; children: ReactNode; onClick: () => void }) {
  return (
    <Link to={to} className="btn btn-secondary btn-sm try-it" onClick={onClick}>
      {children} →
    </Link>
  );
}

export function GuideDrawer() {
  const { guideOpen, setGuideOpen, start } = useTour();
  const tenant = useTenant();
  const { pathname } = useLocation();
  const section = pathname.split('/')[2] ?? '';
  const onRequestPage = section === 'requests' && !!pathname.split('/')[3];
  const [open, setOpen] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setGuideOpen(false);

  // Open the topic that matches the current page.
  useEffect(() => {
    if (guideOpen) {
      setOpen(TOPICS.find((t) => t.section === section)?.id ?? null);
      panelRef.current?.focus();
    }
  }, [guideOpen, section]);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setGuideOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [guideOpen, setGuideOpen]);

  if (!guideOpen) return null;

  return (
    <div className="drawer-wrap">
      <div className="drawer-scrim" onClick={close} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Guide" ref={panelRef} tabIndex={-1}>
        <div className="drawer-head">
          <h2>Guide</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={close} aria-label="Close guide">
            ✕
          </button>
        </div>

        <div className="drawer-body">
          <div className="tour-cards">
            <button type="button" className="tour-card" onClick={() => start('main')}>
              <span className="tour-card-icon" aria-hidden>
                ▶
              </span>
              <span>
                <strong>Take the tour</strong>
                <span className="muted small">A 1-minute walk through the console</span>
              </span>
            </button>
            {onRequestPage && (
              <button type="button" className="tour-card" onClick={() => start('request')}>
                <span className="tour-card-icon" aria-hidden>
                  ◎
                </span>
                <span>
                  <strong>Explain this page</strong>
                  <span className="muted small">What each part of a request shows</span>
                </span>
              </button>
            )}
          </div>

          <Checklist compact onNavigate={close} />

          <div>
            <h3 className="drawer-section">How to</h3>
            <div className="accordion">
              {TOPICS.map((t) => (
                <div key={t.id} className={`acc-item${open === t.id ? ' open' : ''}`}>
                  <button type="button" className="acc-head" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
                    {t.title}
                    <span className="acc-chev" aria-hidden>
                      ›
                    </span>
                  </button>
                  {open === t.id && <div className="acc-body">{t.body(tenant, close)}</div>}
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="drawer-section">What the statuses mean</h3>
            <dl className="glossary">
              {GLOSSARY.map((g) => (
                <div key={g.status}>
                  <dt>
                    <StatusBadge status={g.status} finished={g.finished ?? false} />
                  </dt>
                  <dd>{g.text}</dd>
                </div>
              ))}
            </dl>
          </div>

          <p className="muted small">
            Press <kbd>?</kbd> anywhere to open or close this guide.
          </p>
        </div>
      </aside>
    </div>
  );
}
