// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * lastAttack tier law + campaign-key audit sweep
 * (bug-lastattack-not-a-campaign-key-celebrates-clears-silently).
 *
 * `lastAttack` is written campaign-level by every attack/save/roll lane
 * (attackPostProcessing.js, saveProcessing.js, useLoggedDiceRollAttack.js,
 * handlePlainDamage.js, executeActionManeuvers.js, …) and read campaign-level
 * by 10+ consumers — chief among them the Clear-seam victory bank
 * (createCreatureHandlers.js reads it to compute `attackEvidence`/
 * `celebrated`). Unregistered in CAMPAIGN_KEYS, the `change-<c>-lastAttack`
 * OBJECT echo failed isCampaignKey in applyStoreUpdate (App.jsx) and fell
 * through to a ghost CHARACTER store named "lastAttack", so a mounted
 * non-attacking tab (tracker/TV) cleared with attackEvidence:null and the
 * victory banner was silently suppressed everywhere. Live-witnessed
 * 2026-11-24.
 *
 * The same-file guards pin the rest of the audit sweep done alongside the
 * fix: every setRuntimeValue('campaign', …) / useSyncedState('campaign', …)
 * store-lane key found missing is now a member (static registrations) or
 * covered by a prefix rule (per-instance `_…_` families). Intentionally
 * excluded: the `*Prompt-*` families (dedicated prefix SSE subscriptions,
 * not store-lane reads) and character-name buckets — registering them would
 * move their echoes out of the store their real consumers read.
 *
 * Division of labor across the campaignKeys.* test family:
 *  - the other tiers' static keys are pinned in their sibling tier files
 *    (victory-stamp, combat-summary, copilot-sound, pending-heal, pendingOas,
 *    travel-events);
 *  - exact-membership look-alike negatives are pinned in the sibling tier
 *    files (copilot-sound, pending-heal, pendingOas, travel-events) — no
 *    duplicate here;
 *  - the end-to-end routing outcomes (echo mirrors into the campaign store,
 *    null evict) are pinned against the real registry in
 *    App.runtime-events.test.jsx.
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — lastAttack tier + 2026-11-24 audit sweep', () => {
  it.each([
    // The bug this file is named for: the Clear-seam victory evidence lane.
    'lastAttack',
    // Tactical Master modal scratch (CharActions.jsx setter writes it,
    // useCharActionsCleave.js reads it campaign-level).
    'tacticalMasterPending',
    // Leading Evasion chooser stamps (evasionUtils.js LEADING_EVASION_KEY,
    // SavePromptModal subscribes it campaign-level).
    'leadingEvasionSelections',
    // Cover-shot round stamp (coverService.js COVER_SHOT_KEY, read campaign-
    // level during target-AC computation).
    '_cover_shot',
  ])('registers %s so its SSE echo mirrors into the campaign store', (key) => {
    expect(CAMPAIGN_KEYS.has(key), key).toBe(true);
    expect(isCampaignKey(key), key).toBe(true);
  });

  it('adopts every per-instance underscore family via prefix rules', () => {
    // One assertion per dynamic rule in isCampaignKey — all seven carry
    // production campaign-tier writers/readers (the invisibility latches,
    // friendsService's charm-end key, the weapon-mastery `_…_appliedTarget`
    // latches, the per-target save-tracking keys). The Animal-Friendship
    // per-target prefix rule was DELETED 2026-12-04 with its zero-reader
    // dead-write trio — nothing left to adopt (grep-zero hygiene lock).
    expect(isCampaignKey('_activeInvisibility_Goblin')).toBe(true);
    expect(isCampaignKey('_activeFriends_Wizard')).toBe(true);
    expect(isCampaignKey('_Vex_appliedTarget')).toBe(true);
    expect(isCampaignKey('_activeGreaterInvisibility_Goblin')).toBe(true);
    expect(isCampaignKey('_fleshToStone_Goblin')).toBe(true);
    expect(isCampaignKey('_prismaticSprayIndigo_Goblin')).toBe(true);
    expect(isCampaignKey('_prismaticSprayViolet_Thug_1')).toBe(true);
  });

  it('leaves the prompt families and character buckets unregistered (intentional)', () => {
    // These ride dedicated prefix SSE subscriptions (SavePromptModal et al.)
    // or the character-bucket replace lane — registering them would move
    // their echoes out of the store their real consumers read. (combatSummary
    // JOINED the registered set 2026-12-10 — its registration leg is pinned
    // in campaignKeys.combat-summary.test.js, not here.)
    expect(isCampaignKey('savePrompt-Goblin-abc123')).toBe(false);
    expect(isCampaignKey('deathSavePrompt-Goblin-abc123')).toBe(false);
    expect(isCampaignKey('concentrationPrompt-Goblin-abc123')).toBe(false);
    expect(isCampaignKey('fleshToStonePrompt-Goblin-abc123')).toBe(false);
    expect(isCampaignKey('ElderPaladin')).toBe(false);
  });
});
