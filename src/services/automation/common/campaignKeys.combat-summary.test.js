// CAMPAIGN_KEYS pin: 'combatSummary' is a campaign-level key (player-experience-
// polish P7, 2026-12-10). The board's first campaign-level READER (CharSummary's
// useOwnActiveTurn — the player-device sheet cue) subscribes it via
// useRuntimeValue('campaign', 'combatSummary'); UNREGISTERED, its OBJECT SSE
// echo misroutes to a ghost CHARACTER store and the cue never flips (the exact
// class the CAMPAIGN_KEYS law exists to prevent — live-caught 2026-12-10 on the
// LAN-visitor sheet, fixed by the registration).
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('combatSummary campaign-key registration', () => {
  it('isCampaignKey("combatSummary") is true (static member)', () => {
    expect(CAMPAIGN_KEYS.has('combatSummary')).toBe(true);
    expect(isCampaignKey('combatSummary')).toBe(true);
  });

  it('the board key is not mistaken for a character bucket key', () => {
    expect(isCampaignKey('War_Cleric')).toBe(false);
  });
});