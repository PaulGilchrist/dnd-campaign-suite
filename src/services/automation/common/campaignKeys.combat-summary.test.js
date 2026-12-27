// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:36:55
/**
 * combatSummary campaign-key registration (player-experience-polish P7,
 * 2026-12-10). The board's first campaign-level READER (CharSummary's
 * useOwnActiveTurn — the player-device sheet cue) subscribes it via
 * useRuntimeValue('campaign', 'combatSummary'); unregistered, its OBJECT
 * SSE echo misroutes to a ghost CHARACTER store (the CAMPAIGN_KEYS-law
 * family) and the cue never flips.
 *
 * This file pins the REGISTRATION leg (campaignKeys.last-attack.test.js
 * delegates it here). The end-to-end routing outcome — the echo landing in
 * the campaign store and the combatData cache, never replaceRuntimeObject —
 * is pinned in App.combat-summary-cache.test.jsx. The character-name
 * negative lane (isCampaignKey('ElderPaladin') etc.) is pinned in
 * campaignKeys.last-attack.test.js; look-alike negatives live in the
 * sibling campaignKeys.*.test.js tier files — no duplicate here.
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('combatSummary campaign-key registration', () => {
  it('is a static campaign key so the board SSE echo adopts into the campaign store', () => {
    expect(CAMPAIGN_KEYS.has('combatSummary')).toBe(true);
    expect(isCampaignKey('combatSummary')).toBe(true);
  });
});