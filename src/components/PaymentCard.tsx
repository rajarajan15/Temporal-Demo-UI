import { useState } from 'react';
import { api } from '../api/client';
import type { CardState, Tenant } from '../api/types';
import { demoName, expiryOnCard, faceOf, maskedNumber } from '../lib/cardFace';
import { STATUS_LABELS } from '../lib/labels';
import { TENANT_NAMES } from '../lib/tenant';
import { usePoll } from '../lib/usePoll';
import { PRODUCTS } from './CardFields';

const productName = (c: CardState) =>
  PRODUCTS.find((p) => p.code === c.productCode)?.name ?? (c.fundingType === 'CREDIT' ? 'Credit' : 'Debit');

/**
 * The card as it looks in the hand, showing its state. The number is masked to its last four digits
 * and the CVV is always hidden: neither the full number nor a CVV exists in the browser.
 */
export function PaymentCard({ tenant, card, flippable = true }: { tenant: Tenant; card: CardState; flippable?: boolean }) {
  const [back, setBack] = useState(false);
  const { tone, ribbon } = faceOf(card.status);
  const credit = card.fundingType === 'CREDIT';
  const premium = !!card.productCode?.endsWith('_PREMIUM');
  const name = demoName(card.customerRef);
  const summary =
    `${TENANT_NAMES[tenant]} ${productName(card)} card` +
    `${card.last4 ? ` ending ${card.last4.split('').join(' ')}` : ''}, ${name}, ` +
    `expires ${expiryOnCard(card.expiresAtMillis)}, ${STATUS_LABELS[card.status] ?? card.status}`;

  return (
    <div className="pay-wrap">
      <div
        className={`pay pay-${tenant} pay-${credit ? 'credit' : 'debit'} pay-${tone}${premium ? ' pay-premium' : ''}${back ? ' pay-flipped' : ''}`}
        role="img"
        aria-label={summary}
        data-pay-card={card.cardId}
        data-side={back ? 'back' : 'front'}
      >
        <div className="pay-inner" aria-hidden>
          <div className="pay-face pay-front">
            <div className="pay-top">
              <span className="pay-bank">{TENANT_NAMES[tenant]}</span>
              <span className="pay-kind">
                {credit ? 'Credit' : 'Debit'}
                {premium && <em>Premium</em>}
              </span>
            </div>
            <div className="pay-chip-row">
              <Chip />
              <Contactless />
            </div>
            <div className="pay-number">{maskedNumber(card.last4)}</div>
            <div className="pay-bottom">
              <span className="pay-field pay-name">
                <small>Card holder</small>
                {name}
              </span>
              <span className="pay-field">
                <small>Valid thru</small>
                {expiryOnCard(card.expiresAtMillis)}
              </span>
            </div>
            {ribbon && <span className="pay-ribbon">{ribbon}</span>}
          </div>

          <div className="pay-face pay-back">
            <div className="pay-stripe" />
            <div className="pay-sign-row">
              <span className="pay-sign">{name}</span>
              <span className="pay-cvv">
                <small>CVV</small>•••
              </span>
            </div>
            <p className="pay-small">
              {productName(card)} · card sequence {card.sequence}. Report a lost card at once. This is a demo card and can't be used for payments.
            </p>
          </div>
        </div>
      </div>
      {flippable && (
        <button type="button" className="link-btn pay-flip" onClick={() => setBack(!back)}>
          {back ? 'Show front' : 'Show back'}
        </button>
      )}
    </div>
  );
}

/** A request's card, from the time it exists. Shows nothing until then, or if it can't be read. */
export function RequestCard({ tenant, cardId }: { tenant: Tenant; cardId: string }) {
  const { data: card } = usePoll<CardState>({
    key: `${tenant}:request-card:${cardId}`,
    fetcher: (signal) => api.getCard(tenant, cardId, signal).then((r) => r.data),
    isDone: (c) => c.status === 'CLOSED',
    intervalMs: 2000,
  });
  if (!card) return null;
  return (
    <section className="card" data-request-card>
      <h2>Card</h2>
      <PaymentCard tenant={tenant} card={card} />
    </section>
  );
}

function Chip() {
  return (
    <svg className="pay-chip" viewBox="0 0 46 36">
      <rect x="0.5" y="0.5" width="45" height="35" rx="6" fill="#e6c877" stroke="#a8873a" />
      <path d="M0 12h15v12H0M46 12H31v12h15M15 0v36M31 0v36M15 18h16" fill="none" stroke="#a8873a" strokeWidth="1.2" />
    </svg>
  );
}

function Contactless() {
  return (
    <svg className="pay-nfc" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 9a6 6 0 0 1 0 6M10 6.5a10 10 0 0 1 0 11M14 4a14 14 0 0 1 0 16" />
    </svg>
  );
}
