// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:23:17
// PP173/#402 Wave 19 — disengage-action event source tier registration law:
// lastDisengageAction is stamped campaign-level by EVERY producer lane that
// grants the Disengage action (common/disengageEvent.js stampDisengageActionEvent
// — the base-action seam plus the bonus-action/handler lanes; producer side is
// pinned in disengageEvent.test.js) and is read campaign-level by the 2024
// Sentinel Guardian disjunct gate (reactionDamageHandler.js
// gateGuardianAllyDefense; consumer side is pinned in
// reactionDamageHandler.test.js). Unregistered, its OBJECT echo fails
// isCampaignKey in applyStoreUpdate (App.jsx) and misroutes to a ghost
// CHARACTER store — the disengaging creature's tab writes, but the Guardian
// holder's tab (where the reaction is pressed) never adopts the event live
// (reload hydration only), so the cross-device blind spot this key closes
// would persist (the PP169/#398 lastSpellCast sibling tier file is the exact
// idiom).
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — disengage-action event source tier (PP173/#402 Wave 19)', () => {
  it('registers lastDisengageAction campaign-level and rejects look-alikes (exact registry membership)', () => {
    // Registration: BOTH consumer surfaces must adopt the disengage echo —
    // the Set (direct readers) and the predicate (applyStoreUpdate's
    // campaign-adoption branch).
    expect(CAMPAIGN_KEYS.has('lastDisengageAction')).toBe(true);
    expect(isCampaignKey('lastDisengageAction')).toBe(true);
    // Exactness: near-miss names must NOT resolve, so a future over-broad
    // entry or prefix cannot hijack unrelated disengage-shaped keys.
    expect(isCampaignKey('lastDisengage')).toBe(false);
    expect(isCampaignKey('disengageAction')).toBe(false);
    expect(isCampaignKey('lastDisengageActionRecord')).toBe(false);
  });
});