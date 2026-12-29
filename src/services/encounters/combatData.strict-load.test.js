// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:03:40
// Regression: bug-eb-join-swallowed-network-fail-phantom-row — READ side.
// loadCombatSummary conflated "fetch failed" with "no combat" (always null),
// so addMonstersToInitiative normalized a possibly-live board to
// { round: 1, creatures: [] } after a GET blip; a then-successful POST would
// silently REPLACE the live initiative board for every player. New contract:
// { strict: true } (the EB Join lane) THROWS the genuine transport fault on
// failure — network rejection or not-ok HTTP — while an ok response with an
// absent key still resolves null (key absence is NOT a failure). Lenient
// default bytes and the success-path cache publish are unchanged (both pinned
// in sibling combatData.test.js; strict has NO success-path branch of its own
// — combatData.js reads `strict` only in the catch — so no strict-mode
// duplicate lives here).

import { describe, it, expect, vi, afterEach } from 'vitest';
import * as combatData from './combatData.js';

const CAMPAIGN = 'test-campaign';

function stubFetch(payload, ok = true) {
  const fetchMock = vi.fn().mockResolvedValue(
    ok
      ? { ok: true, status: 200, statusText: 'OK', json: async () => ({ combatSummary: payload }) }
      : { ok: false, status: 500, statusText: 'Internal Server Error', json: async () => ({}) }
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function stubFetchReject() {
  const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('loadCombatSummary strict read (EB Join lane)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    combatData.setCombatSummaryCache(null, CAMPAIGN);
  });

  it.each([
    ['fetch rejects', () => stubFetchReject(), /Failed to fetch/],
    ['HTTP 500', () => stubFetch(null, false), /500/],
  ])('%s: strict rethrows the GENUINE transport fault, cache untouched, failure loudly logged', async (_label, stub, faultRe) => {
    const previous = { round: 2, creatures: [{ name: 'Goblin', type: 'npc' }] };
    combatData.setCombatSummaryCache(previous, CAMPAIGN);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    stub();

    // The rethrow must carry the real transport error (not a synthesized
    // "load failed" wrapper) so the EB Join caller sees the honest fault.
    await expect(
      combatData.loadCombatSummary(CAMPAIGN, { strict: true })
    ).rejects.toThrow(faultRe);

    // The failed strict read never writes: the previous live board survives
    // (this is the phantom-row regression — a null readout would let a later
    // POST normalize the live board away).
    expect(combatData.getCombatSummary(CAMPAIGN)).toBe(previous);
    expect(errorSpy).toHaveBeenCalled(); // failure stays loudly logged
  });

  it('ok response with absent combatSummary still resolves null — key absence is NOT a failure', async () => {
    stubFetch(null);
    await expect(
      combatData.loadCombatSummary(CAMPAIGN, { strict: true })
    ).resolves.toBeNull();
  });
});
