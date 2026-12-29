// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:39:06
/**
 * Starry Chalice heal-handoff tier law (sibling-key audit of
 * bug-victory-stamp-not-sse-adopted-missing-campaign-key).
 *
 * `pendingStarryChaliceHeal` is the post-cast ally-heal handoff stamped by
 * postCastHealService.triggerPostCastAllyHeals (characterKey='campaign') and
 * read campaign-level by applyStarryChaliceHeal and spellCastService's
 * runGenericHealPath modal arm. The live SSE dispatch (App.jsx
 * handleChangeKeyEvent → applyStoreUpdate) decides the destination tier
 * purely from isCampaignKey(storeKey). Unregistered, the handoff's OBJECT
 * echo fell through to a ghost CHARACTER store named
 * "pendingStarryChaliceHeal" on every mounted client and its null-clear echo
 * was dropped (stale nulls lingering) — the exact victory-stamp misroute
 * family.
 *
 * This file pins the registration the dispatcher depends on. The look-alike
 * negative leg (isCampaignKey routes by exact registry membership, not
 * prefix/substring) is pinned in the sibling campaignKeys.pendingOas tier
 * file — no duplicate here, matching the campaignKeys.victory-stamp
 * convention.
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — Starry Chalice heal handoff tier', () => {
  it('registers pendingStarryChaliceHeal so the SSE echo mirrors into the campaign store', () => {
    expect(CAMPAIGN_KEYS.has('pendingStarryChaliceHeal')).toBe(true);
    expect(isCampaignKey('pendingStarryChaliceHeal')).toBe(true);
  });
});
