// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:29:20
/**
 * Pending-OA trigger-marker tier law (bug-pending-oas-key-not-registered-echo-misroutes).
 *
 * `pendingOAs` holds the Opportunity-Attack trigger markers — one row per
 * DEFENDER ({defender, mover, promptId}). Its producer seam
 * (services/combat/pendingOpportunityAttacks.js, PENDING_OA_KEY) writes and
 * drain-evicts at characterKey='campaign', and both readers (CharReactions.jsx
 * sheet lane, useMonsterPendingOa.js monster-card lane) subscribe
 * campaign-level. But the live SSE dispatch (App.jsx handleChangeKeyEvent →
 * applyStoreUpdate) decides the destination tier purely from
 * isCampaignKey(storeKey). Unregistered, the marker OBJECT echo fell through
 * to replaceRuntimeObject('pendingOAs', …) — a ghost CHARACTER store no
 * consumer reads — so cross-client/curl marker writes never live-updated an
 * already-mounted tab (the sheet press silently fell to the legacy free-press
 * lane and the monster-card affordance never appeared until a reload
 * hydrated via the unfiltered seed pass), and the drain-to-evict null DELETE
 * echo was dropped as corrupt, so consumed/evicted markers lingered
 * per-client. The exact victory-stamp / Starry-Chalice misroute family
 * (bug-victory-stamp-not-sse-adopted-missing-campaign-key).
 *
 * This file pins the registration the dispatcher depends on — including the
 * producer-side bridge (PENDING_OA_KEY must BE the registered string; the
 * producer tests compare the constant against itself and pin no value, so a
 * rename that forgets the registry would pass every other test). The
 * end-to-end routing outcomes (object adopt + null evict) are pinned in
 * App.runtime-events.test.jsx (key-name-agnostic by design).
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';
import { PENDING_OA_KEY } from '../../combat/pendingOpportunityAttacks.js';

describe('campaignKeys — pending OA trigger-marker tier', () => {
  it('registers pendingOAs so the SSE echo mirrors into the campaign store', () => {
    expect(CAMPAIGN_KEYS.has('pendingOAs')).toBe(true);
    expect(isCampaignKey('pendingOAs')).toBe(true);
    // Producer-side bridge: every writer goes through PENDING_OA_KEY, and the
    // dispatcher adopts whatever string that constant holds. A rename of the
    // constant without the registry re-opens the ghost-store misroute; this
    // leg fails on exactly that (and stays green on a coordinated rename).
    expect(isCampaignKey(PENDING_OA_KEY)).toBe(true);
  });

  it('matches by exact registry membership — look-alike names stay on the character lane', () => {
    // The dispatcher routes by exact registry membership, not by prefix or
    // substring: a look-alike name must NOT pass, so a future broadened match
    // cannot silently re-introduce the ghost-store misroute behind a passing
    // test.
    expect(isCampaignKey('pendingOA')).toBe(false);
    expect(isCampaignKey('pendingOAses')).toBe(false);
  });
});
