// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
/**
 * Travel-events-expansion key tier law (travel-events-expansion plan, 2026-12-10).
 *
 * Three campaign-level keys ride the shared runtime store (useTravelChallengeLanes
 * writes them at characterKey='campaign'; the challenge modal + TravelPanel read
 * them campaign-level):
 *   - `travel-activeChallenge` — the OPEN skill challenge (object|null), the
 *     modal's source on EVERY device;
 *   - `travel-eventsUsed`      — the per-campaign dedupe LEDGER (array of fired
 *     event/challenge ids);
 *   - `travel-eventModShift`   — the trip-scoped encounter-chance shift
 *     ({ shift, hexes }|null) a challenge outcome grants.
 *
 * The live SSE dispatch (App.jsx handleChangeKeyEvent → applyStoreUpdate) picks
 * the destination tier purely from isCampaignKey(storeKey). UNREGISTERED, their
 * echoes misroute to ghost CHARACTER stores — the exact victory-stamp /
 * pendingOAs family (bug-victory-stamp-not-sse-adopted-missing-campaign-key):
 *   - travel-eventsUsed is an ARRAY — the char-bucket replace path
 *     (replaceRuntimeObject) rejects arrays outright, so EVERY ledger write
 *     logged a live console error and the echo never mirrored;
 *   - travel-activeChallenge / travel-eventModShift are OBJECTs — misrouted to
 *     ghost stores, so a visitor's campaign store never received them and the
 *     two-device challenge modal (the plan's verification matrix) never rendered.
 *
 * `travel-route` is registered in the same edit as a DRIFT FIX: the
 * route-choices plan shipped it unregistered (its OBJECT echo misrouted to a
 * ghost store; cross-device route-card sync only landed on reload hydration),
 * and the events-expansion journeyChallenge slot reads/writes it.
 *
 * This file pins the registration the dispatcher depends on.
 */
import { describe, it, expect } from 'vitest';
import { CAMPAIGN_KEYS, isCampaignKey } from './campaignKeys.js';

describe('campaignKeys — travel-events-expansion tier', () => {
  it.each([
    'travel-activeChallenge',
    'travel-eventsUsed',
    'travel-eventModShift',
  ])('registers %s so the SSE echo mirrors into the campaign store', (key) => {
    expect(CAMPAIGN_KEYS.has(key)).toBe(true);
    expect(isCampaignKey(key)).toBe(true);
  });

  it('registers travel-route (route-choices drift fix — the slot interlock reads it)', () => {
    expect(CAMPAIGN_KEYS.has('travel-route')).toBe(true);
    expect(isCampaignKey('travel-route')).toBe(true);
  });

  it('still treats a look-alike as a character store (the guard is exact membership)', () => {
    expect(isCampaignKey('travel-activeChallengeX')).toBe(false);
    expect(isCampaignKey('travel-eventsUsedList')).toBe(false);
    expect(isCampaignKey('travel-route-s')).toBe(false);
  });
});
