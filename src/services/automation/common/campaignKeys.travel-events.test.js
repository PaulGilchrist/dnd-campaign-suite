// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:30:17
/**
 * Travel-events-expansion key tier law (travel-events-expansion plan, 2026-12-10).
 *
 * Four campaign-level keys must be REGISTERED so the live SSE dispatch
 * (App.jsx handleChangeKeyEvent → applyStoreUpdate) adopts their echoes into
 * the campaign store. UNREGISTERED, they misroute to ghost CHARACTER stores —
 * the bug-victory-stamp-not-sse-adopted-missing-campaign-key family:
 *   - travel-activeChallenge (OBJECT) — the open skill challenge; the modal's
 *     source on every device;
 *   - travel-eventsUsed (ARRAY) — the dedupe ledger; the char-bucket replace
 *     path rejects arrays, so every ledger write logged a live console error;
 *   - travel-eventModShift (OBJECT) — the trip-scoped encounter-chance shift
 *     a challenge outcome grants;
 *   - travel-route (OBJECT) — a route-choices DRIFT FIX (it shipped
 *     unregistered); the journeyChallenge slot interlock reads/writes it.
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — travel-events-expansion tier', () => {
  it.each([
    'travel-activeChallenge',
    'travel-eventsUsed',
    'travel-eventModShift',
    'travel-route',
  ])('registers %s so the SSE echo adopts into the campaign store', (key) => {
    expect(CAMPAIGN_KEYS.has(key)).toBe(true);
    expect(isCampaignKey(key)).toBe(true);
  });

  it('treats look-alikes as character stores (the guard is exact membership, not prefix)', () => {
    expect(isCampaignKey('travel-activeChallengeX')).toBe(false);
    expect(isCampaignKey('travel-eventsUsedList')).toBe(false);
    expect(isCampaignKey('travel-route-s')).toBe(false);
  });
});