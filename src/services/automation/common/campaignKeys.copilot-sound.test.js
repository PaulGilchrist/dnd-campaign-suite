// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 11:14:37
/**
 * Copilot + Sound-owner tier law (learnability plan Phases 1/5).
 *
 * `gmCopilot` (useGmCopilot GM_COPILOT_KEY — settled one-time tips) and
 * `soundOwner` (soundOwner.js SOUND_OWNER_KEY — the one-speaker claim) are
 * both written at characterKey='campaign' and read campaign-level by every
 * tab. The live SSE dispatch (App.jsx handleChangeKeyEvent →
 * applyStoreUpdate) decides the destination tier purely from
 * isCampaignKey(storeKey) — unregistered, their OBJECT echoes would fall
 * through to ghost CHARACTER stores (bug-victory-stamp-not-sse-adopted-
 * missing-campaign-key family): a tip dismissed on one GM browser would
 * resurface there while never clearing on another, and a sound claim made
 * on the GM screen would leave every other tab's mute chip and cue gate
 * stale until reload. Live-witnessed 2026-11-22: the sound claim echo
 * reached the visitor tab over SSE but never applied — registration fixed
 * the routing.
 *
 * Server-side recognition of both keys is pinned beside it in
 * server/utils/changeDataKeys.js SPECIAL_TOP_LEVEL_KEYS (Admin census).
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — copilot + sound-owner tier', () => {
  it.each(['gmCopilot', 'soundOwner'])(
    'registers %s so its campaign-level writes mirror across tabs live',
    (key) => {
      // Both legs: the registry member is the law; isCampaignKey is the
      // actual routing gate applyStoreUpdate (App.jsx) consults.
      expect(CAMPAIGN_KEYS.has(key), key).toBe(true);
      expect(isCampaignKey(key), key).toBe(true);
    },
  );

  it('treats look-alikes as character stores (the guard is exact membership, not prefix)', () => {
    // gmCopilotDismissed (suffix) and soundOwners (plural) would BOTH pass
    // a prefix-matching registry check — they fail only by exact membership.
    expect(isCampaignKey('gmCopilotDismissed')).toBe(false);
    expect(isCampaignKey('soundOwners')).toBe(false);
  });
});