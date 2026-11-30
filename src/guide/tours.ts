import type { Tenant } from '../api/types';

export interface TourStep {
  /** Route to show for this step. Omit to stay on the current page. */
  route?: (tenant: Tenant) => string;
  /** `data-tour` value of the element to spotlight. Omit for a centred message. */
  target?: string;
  title: string;
  body: string;
  /** Skip the step quietly if its target isn't on the page (e.g. no review pending). */
  optional?: boolean;
}

export type TourId = 'main' | 'request';

export const TOURS: Record<TourId, { name: string; steps: TourStep[] }> = {
  main: {
    name: 'Getting around',
    steps: [
      {
        route: (t) => `/${t}`,
        title: 'Welcome to the Card Issuance demo',
        body: 'Apply for a physical debit or credit card, follow it from the checks to the customer\'s door, and handle everything that can go wrong.',
      },
      {
        target: 'view',
        title: 'Two views, one app',
        body: 'Be the customer or the bank\'s operator. Switch here at any time; there is no login.',
      },
      {
        target: 'bank',
        title: 'Pick the bank',
        body: 'Everything you see and create belongs to the selected bank.',
      },
      {
        target: 'checklist',
        optional: true,
        title: 'Your checklist',
        body: 'Short tasks that cover what the demo does. Each has a button that takes you there.',
      },
      {
        route: (t) => `/${t}/apply`,
        target: 'scenarios',
        title: 'Choose what should happen',
        body: 'This is a test environment, so you decide what the checks will find: all clear, a KYC review, a sanctions match, a lower credit offer and more.',
      },
      {
        target: 'card-details',
        title: 'Debit or credit',
        body: 'Every field has a test value already. Only your consent has to be given by hand.',
      },
      {
        target: 'summary',
        title: 'What to expect',
        body: 'The summary says what will happen. After submitting you go straight to the live progress.',
      },
      {
        route: (t) => `/${t}`,
        target: 'attention',
        title: 'What is waiting',
        body: 'Requests that need you appear here: customer actions in the Customer view, decisions in the Operator view.',
      },
      {
        target: 'guide-button',
        title: 'Help is always here',
        body: 'Open the guide for how-tos and the meaning of each status. Shortcut: press ?.',
      },
    ],
  },
  request: {
    name: 'This request page',
    steps: [
      {
        target: 'stages',
        optional: true,
        title: 'Where the request is',
        body: 'Request, checks, creation, production, delivery, activation.',
      },
      {
        target: 'status-hero',
        title: 'What\'s happening now',
        body: 'The current state in plain words, and what, if anything, someone needs to do.',
      },
      {
        target: 'review',
        optional: true,
        title: 'Act here',
        body: 'Decisions, offers, the one-time password, the PIN and card controls are all answered in this panel.',
      },
      {
        target: 'timeline',
        title: 'Every step',
        body: 'Each step with its number, business rule, status, who it waits for, and time. Undo steps appear at the bottom.',
      },
      {
        target: 'demo-panel',
        optional: true,
        title: 'Move the outside world along',
        body: 'Press what the card bureau or courier does next, or make it fail. You never have to leave this page.',
      },
      {
        target: 'tech-toggle',
        title: 'Technical details',
        body: 'Turn this on for step codes, notes, timings and a link to the workflow in Temporal.',
      },
    ],
  },
};
