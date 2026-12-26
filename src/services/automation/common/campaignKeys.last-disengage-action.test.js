// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-19
// PP173/#402 Wave 19 — disengage-action event source tier registration law:
// lastDisengageAction is written campaign-level by EVERY producer lane that
// grants the Disengage action (common/disengageEvent.js
// stampDisengageActionEvent — the base-action seam's click handler + the
// bonus-action lanes ALONGSIDE their state writes) and read campaign-level by
// the 2024 Sentinel Guardian disjunct gate (reactionDamageHandler.js
// gateGuardianAllyDefense — creature_disengages_or_hits_other_within_5ft).
// Unregistered, its OBJECT echo fails isCampaignKey in applyStoreUpdate
// (App.jsx) and misroutes to a ghost CHARACTER store — the disengaging
// creature's tab writes, the Guardian holder's tab (where the reaction is
// pressed) never adopts the event live (reload hydration only), so the
// disengage blind spot this key closes would persist cross-device (the
// PP169/#398 lastSpellCast sibling tier file — campaignKeys.last-spell-cast
// .test.js — is the exact idiom).
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — disengage-action event source tier (PP173/#402 Wave 19)', () => {
  it('registers lastDisengageAction so the disengage echo adopts campaign-level on every mounted tab', () => {
    expect(CAMPAIGN_KEYS.has('lastDisengageAction')).toBe(true);
    expect(isCampaignKey('lastDisengageAction')).toBe(true);
  });

  it('look-alike negatives stay unregistered (exact registry membership)', () => {
    expect(isCampaignKey('lastDisengage')).toBe(false);
    expect(isCampaignKey('disengageAction')).toBe(false);
    expect(isCampaignKey('lastDisengageActionRecord')).toBe(false);
  });
});