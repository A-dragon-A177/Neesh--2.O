/**
 * Canonical copy constants for Signatures + Huddles v2.1 (PRD §12).
 * Keep feature nouns here so a rename (e.g., Huddle -> Sitdown) is a one-file change.
 */
export const HUDDLE_COPY = {
  helped: 'Helped',
  assist: 'Signature',
  assists: 'Signatures',
  huddle: 'Huddle',
  huddles: 'Huddles',
  closingNote: 'closing note',
  closingNoteTitle: 'Closing note',
  fixedPrice: 'Fixed price',
  fixedPriceOnly: 'Fixed price only',
  freeHuddles: 'Free Huddles',
  paidHuddles: 'Paid Huddles',
  inviteToHuddle: 'Invite to a Huddle',
  huddleAgain: 'Huddle again',
  myHuddles: 'My Huddles',
  proposeMyOwn: 'Propose my own',
} as const;
