import type { Journey, Step } from '../api/types';

/**
 * Plain-language names and business rules for every spec step, keyed by spec ID (PHYSICAL_CARD_SPEC.md).
 * The workflow records only IDs, stages and short codes, so wording lives here and can change freely.
 */
export const SPEC_STEPS: Record<string, { name: string; rule: string }> = {
  '1': { name: 'Customer asks for a card', rule: 'A card is issued only on the customer\'s request' },
  '2': { name: 'Identify the customer', rule: 'An existing customer is verified; a new one is onboarded first' },
  '3': { name: 'Show eligible cards', rule: 'Depends on account, segment, age and cards held' },
  '4': { name: 'Disclose fees and terms', rule: 'Shown before the customer agrees' },
  '5': { name: 'Capture details', rule: 'Name fits card rules; a changed address is verified' },
  '6': { name: 'Take consent', rule: 'Explicit, never assumed; version and time kept' },
  '7': { name: 'Collect documents', rule: 'Only what the product and customer type need' },
  '8': { name: 'Submit and acknowledge', rule: 'One reference number per request' },
  '9': { name: 'Completeness check', rule: 'All mandatory items present' },
  '10': { name: 'Duplicate and existing card check', rule: 'No second open request; cards-per-account policy' },
  '11': { name: 'Account check', rule: 'Debit: an eligible account, active and not frozen or dormant' },
  '12': { name: 'KYC check', rule: 'Verification is complete and current' },
  '13': { name: 'Sanctions and money laundering screening', rule: 'A possible match is reviewed by a person' },
  '14': { name: 'Fraud check', rule: 'Risk such as a recent mobile or address change' },
  '15': { name: 'Credit assessment', rule: 'Credit report, income and repayment capacity set the limit' },
  '16': { name: 'Manual review', rule: 'Whoever raises a sensitive request does not also approve it' },
  '17': { name: 'Decide and inform', rule: 'Approve or reject, with the decision and reasons recorded' },
  '18': { name: 'Set up the account link', rule: 'Debit links the account; credit gets a card account and billing cycle' },
  '19': { name: 'Decide charges', rule: 'Fee or waiver; reversed if no card is issued' },
  '20': { name: 'Generate card number', rule: 'From the right BIN range; unique; stays with the processor' },
  '21': { name: 'Set expiry and attributes', rule: 'Product validity and allowed usage' },
  '22': { name: 'Create security values', rule: 'Only the bank\'s HSM creates them (simulated)' },
  '23': { name: 'Create the card record', rule: 'Linked to the right customer and account; inactive' },
  '24': { name: 'Set default limits and controls', rule: 'Domestic ATM and shop use only until the customer enables more' },
  '25': { name: 'Set up green PIN', rule: 'The customer sets it digitally after delivery; no PIN is mailed' },
  '26': { name: 'Add to production batch', rule: 'Only approved, inactive cards; cut-off and priority' },
  '27': { name: 'Prepare chip and print data', rule: 'Matches the design and chip profile (heartbeating step)' },
  '28': { name: 'Send to card bureau', rule: 'Encrypted, counted, sent once. From here the request cannot be cancelled' },
  '29': { name: 'Bureau confirms receipt', rule: 'Counts match; rejects are listed' },
  '30': { name: 'Make the card', rule: 'Load chip, write stripe, print' },
  '31': { name: 'Quality check', rule: 'Faulty cards are destroyed, logged and remade' },
  '32': { name: 'Pack', rule: 'Card matches letter and address; no PIN included' },
  '33': { name: 'Reconcile', rule: 'Ordered = produced + failed' },
  '34': { name: 'Dispatch', rule: 'Verified address or branch; tracking for each card' },
  '35': { name: 'Tell the customer', rule: 'Tracking only; never the card number or PIN' },
  '36': { name: 'Track', rule: 'Status follows courier updates' },
  '37': { name: 'Hand over', rule: 'Recipient is verified and recorded' },
  '38': { name: 'Handle failed delivery', rule: 'Limited retries, then held and destroyed' },
  '39': { name: 'Customer starts activation', rule: 'The card belongs to them and is not closed or expired' },
  '40': { name: 'Verify the customer', rule: 'One-time password; limited attempts' },
  '41': { name: 'Set PIN', rule: 'On a secure screen; staff never see it (simulated green PIN)' },
  '42': { name: 'Activate', rule: 'Only after the required checks; repeating it changes nothing' },
  '43': { name: 'Update bank and network systems', rule: 'All systems agree on the card\'s status (simulated)' },
  '44': { name: 'Confirm and offer controls', rule: 'The customer can set limits and usage' },
  '45': { name: 'Follow up non-activation', rule: 'Reminders; at the deadline debit is blocked, credit needs OTP consent' },
  '46': { name: 'First use', rule: 'Approved only if status, security and limits pass (simulated)' },
  '47': { name: 'Close the request', rule: 'Fees settled, records complete, retention set' },
  C1: { name: 'Problem reported or detected', rule: 'Reporting is open at all times' },
  C2: { name: 'Verify the person', rule: 'Strong enough to stop impostors, never delaying a block' },
  C3: { name: 'Classify the problem', rule: 'An unclear case is treated as the riskier one' },
  C4: { name: 'Lock or block', rule: 'Misplaced: temporary lock. Lost, stolen, fraud: permanent block at once' },
  C5: { name: 'Update switch, network and wallets', rule: 'Every channel refuses the card (simulated)' },
  C6: { name: 'Confirm to the customer', rule: 'At once, with a reference' },
  C7: { name: 'Review recent transactions', rule: 'The customer can report ones they did not make' },
  C8: { name: 'Unlock a found card', rule: 'Only a temporary lock, after verification' },
  C9: { name: 'Recover the PIN', rule: 'Forgotten: new green PIN. Too many tries: verify first' },
  C10: { name: 'Handle a captured card', rule: 'Return only to the verified customer, or destroy' },
  C11: { name: 'Choose what follows', rule: 'Nothing, replacement or reissue, with consent' },
  C12: { name: 'Close the case', rule: 'Actions, times and evidence recorded' },
  P1: { name: 'Customer asks for a replacement', rule: 'The reason is recorded' },
  P2: { name: 'Verify the customer', rule: 'Same strength as other card changes' },
  P3: { name: 'Confirm the card is not at risk', rule: 'Still held or known destroyed; otherwise recovery' },
  P4: { name: 'Check eligibility', rule: 'Account and card in good standing; KYC current' },
  P5: { name: 'Confirm delivery address', rule: 'A changed address is verified first' },
  P6: { name: 'Disclose fee and take consent', rule: 'Waived if the fault is the bank\'s' },
  P7: { name: 'Create the new card record', rule: 'Same number, new expiry and sequence' },
  P8: { name: 'Security values and controls', rule: 'HSM only; current defaults' },
  P9: { name: 'Old card meanwhile', rule: 'Usable only if safe' },
  P10: { name: 'Production', rule: 'Steps 26 to 33' },
  P11: { name: 'Delivery', rule: 'Steps 34 to 38' },
  P12: { name: 'Activate', rule: 'Steps 39 to 44; the PIN carries over' },
  P13: { name: 'Retire the old card', rule: 'Old card replaced; customer told to destroy it' },
  P14: { name: 'Update linked services and close', rule: 'Wallets, automatic payments, fees, audit (simulated)' },
  I1: { name: 'Receive the trigger', rule: 'From recovery, the fraud team or a change request' },
  I2: { name: 'Verify the customer', rule: 'Stronger checks if contact details changed' },
  I3: { name: 'Confirm the old card\'s state', rule: 'An at-risk card is already permanently blocked' },
  I4: { name: 'Take consent', rule: 'Explicit consent before the new card is issued' },
  I5: { name: 'Check eligibility and fraud', rule: 'Account, KYC, repeated reissues, address changes' },
  I6: { name: 'Confirm address and details', rule: 'A new name needs proof; a new address is verified' },
  I7: { name: 'Decide charges', rule: 'Fee or waiver by reason' },
  I8: { name: 'Create the new card', rule: 'New number if at risk; new expiry and security values' },
  I9: { name: 'Link and carry over', rule: 'Same account; limits by policy' },
  I10: { name: 'Set controls', rule: 'Start from safe defaults' },
  I11: { name: 'Production', rule: 'Steps 26 to 33' },
  I12: { name: 'Delivery', rule: 'Steps 34 to 38, with extra care' },
  I13: { name: 'Activate and set PIN', rule: 'A new number needs a new green PIN' },
  I14: { name: 'Close the old card', rule: 'Network, switch, wallets, card updater (simulated)' },
  I15: { name: 'Close the request', rule: 'Linked to the original case' },
  N1: { name: 'Find cards nearing expiry', rule: 'Run regularly with a set lead time' },
  N2: { name: 'Check eligibility', rule: 'Account open, KYC current, no fraud flag; unused cards need a person' },
  N3: { name: 'Choose the product', rule: 'Same product' },
  N4: { name: 'Notify and offer to decline', rule: 'The customer can say no before dispatch' },
  N5: { name: 'Confirm address', rule: 'A changed address is verified' },
  N6: { name: 'Decide charges', rule: 'Fee or waiver under the disclosed terms' },
  N7: { name: 'Create the renewed card', rule: 'Same number; new expiry and chip data' },
  N8: { name: 'Set controls', rule: 'Current defaults and regulation' },
  N9: { name: 'Production', rule: 'Steps 26 to 33' },
  N10: { name: 'Delivery', rule: 'Steps 34 to 38' },
  N11: { name: 'Activate', rule: 'Steps 39 to 44; the PIN carries over' },
  N12: { name: 'Retire the old card', rule: 'On activation or expiry, whichever comes first' },
  N13: { name: 'Follow up', rule: 'Remind if undelivered or not activated' },
  N14: { name: 'Update linked services and close', rule: 'Wallets, automatic payments, fees, audit (simulated)' },
};

/** The stage bar: six stages for card journeys, one for a recovery case. */
export const STAGES: { id: string; label: string }[] = [
  { id: 'REQUEST', label: 'Request' },
  { id: 'CHECKS', label: 'Checks' },
  { id: 'CREATION', label: 'Creation' },
  { id: 'PRODUCTION', label: 'Production' },
  { id: 'DELIVERY', label: 'Delivery' },
  { id: 'ACTIVATION', label: 'Activation' },
];

/** Journey-level stages count as their nearest card stage. */
const STAGE_ALIAS: Record<string, string> = { CHANGE: 'CHECKS', CASE: 'CHECKS', SWEEP: 'CHECKS' };

export type StageState = 'done' | 'current' | 'todo' | 'failed' | 'skipped';

const active = (s: Step) => ['RUNNING', 'WAITING', 'PARKED'].includes(s.state);

export function stageStates(steps: Step[], finished: boolean, failedFinish: boolean): Record<string, StageState> {
  const result: Record<string, StageState> = {};
  const byStage = (id: string) => steps.filter((s) => (STAGE_ALIAS[s.stage ?? ''] ?? s.stage) === id);
  let currentFound = false;
  for (const stage of STAGES) {
    const list = byStage(stage.id);
    if (list.length === 0) {
      result[stage.id] = 'skipped';
      continue;
    }
    const failed = list.some((s) => s.state === 'FAILED');
    const allDone = list.every((s) => ['DONE', 'SKIPPED'].includes(s.state));
    if (allDone) result[stage.id] = 'done';
    else if (list.some(active) || (failed && !finished)) {
      result[stage.id] = 'current';
      currentFound = true;
    } else if (finished && failedFinish && !currentFound && list.some((s) => s.state !== 'PENDING')) {
      result[stage.id] = 'failed';
      currentFound = true;
    } else result[stage.id] = 'todo';
  }
  return result;
}

export const isUndoStep = (s: Step) => s.stage === 'UNDO';

export const JOURNEY_LABELS: Record<Journey, string> = {
  ISSUE: 'New card',
  REPLACE: 'Replacement',
  REISSUE: 'Reissue',
  RENEW: 'Renewal',
  RECOVERY: 'Problem case',
  RENEWAL_SWEEP: 'Renewal check',
};

export const WAITING_ON: Record<string, string> = {
  CUSTOMER: 'Waiting for the customer',
  OPERATOR: 'Waiting for an operator',
  BUREAU: 'Waiting for the card bureau',
  COURIER: 'Waiting for the courier',
  PROCESSOR: 'Waiting for the processor',
  SYSTEM: 'Waiting for the platform',
};
