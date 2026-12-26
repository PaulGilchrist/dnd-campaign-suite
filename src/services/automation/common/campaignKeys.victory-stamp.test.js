// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * Victory-stamp tier law (bug-victory-stamp-not-sse-adopted-missing-campaign-key).
 *
 * `lastCombatResult` is the victory/TV banner's shared combat-clear stamp.
 * Its ONLY producer (createCreatureHandlers.handleClear) and its ONLY reader
 * (useTvPresentation) both use characterKey='campaign', but the live SSE
 * dispatch (App.jsx handleChangeKeyEvent → applyStoreUpdate) decides the
 * destination tier purely from isCampaignKey(storeKey). Unregistered, the
 * stamp's OBJECT echo fell through to setRuntimeObject('lastCombatResult', …)
 * — a ghost CHARACTER store — so every already-mounted client silently never
 * showed the banner while a reload hydrated it fine (hydrateCampaignRuntimeData
 * adopts all top-level keys unfiltered).
 *
 * This file pins the registration the dispatcher depends on. The end-to-end
 * routing outcome is pinned in App.runtime-events.test.jsx (real registry —
 * the echo-mirrors row fails if the registration is ever dropped). The
 * look-alike negative leg (isCampaignKey is exact registry membership) is
 * pinned in the sibling campaignKeys.*.test.js tier files — no duplicate here.
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — victory banner stamp tier', () => {
  it('registers lastCombatResult so the SSE echo mirrors into the campaign store', () => {
    expect(CAMPAIGN_KEYS.has('lastCombatResult')).toBe(true);
    expect(isCampaignKey('lastCombatResult')).toBe(true);
  });
});
