// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:22:48
// PP169/#398 Wave 19 (a) — cast-event source tier registration law:
// lastSpellCast is written campaign-level by the central PC cast seam
// (spellCastService/execution/index.js executeSpellCast) and read
// campaign-level by the creature_within_5ft_casts_spell trigger gate
// (reactionDamageHandler.js gateNearbySpellCast — the Mage Slayer face).
// Unregistered, its OBJECT echo fails isCampaignKey in applyStoreUpdate
// (App.jsx) and misroutes to a ghost CHARACTER store — the casting PC's tab
// writes, the holder's tab (where the reaction is pressed) never adopts the
// cast live (reload hydration only), so the utility-cast blind spot this key
// closes would persist cross-device (the bug-victory-stamp-not-sse-adopted-
// missing-campaign-key family). Scope: this file pins ONLY lastSpellCast's
// registration + exact-membership look-alike negatives; the cast seam's
// record shape/round source lives in spellCastService/execution/
// castEventSource.test.js, the App-side echo-mirror law in
// App.runtime-events.test.jsx, and the other tiers' keys in their sibling
// campaignKeys.*.test.js files (one per key family).
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — cast-event source tier (PP169/#398 Wave 19)', () => {
  it('registers lastSpellCast so the cast echo adopts campaign-level on every mounted tab', () => {
    expect(CAMPAIGN_KEYS.has('lastSpellCast')).toBe(true);
    expect(isCampaignKey('lastSpellCast')).toBe(true);
  });

  it('look-alike negatives stay unregistered (exact registry membership)', () => {
    expect(isCampaignKey('lastSpellCastRecord')).toBe(false);
    expect(isCampaignKey('lastSpell')).toBe(false);
    expect(isCampaignKey('spellCastEvent')).toBe(false);
  });
});