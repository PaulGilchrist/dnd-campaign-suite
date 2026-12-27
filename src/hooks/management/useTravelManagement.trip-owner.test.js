// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useTravelManagement — trip-owner CANCEL-exit release lane (migrated
 * 2026-12-27 for the hex-crawl rework; backlog 2026-10-27 origin).
 *
 * HEX-CRAWL REWORK (owner ruling R1): ARRIVAL is GONE — travel ends only by
 * closing the panel (cancelTravel). The former arrival-release test (the
 * final-hex advance releasing the stamp through the shared releaseTripOwner
 * null-write) is DELETED with the feature; useTravelManagement no longer
 * imports releaseTripOwner at all. The owner release STILL EXISTS on the
 * cancel exit: cancelTravel's batched write carries the owner null byte (the
 * SAME payload the old releaseTripOwner lane wrote).
 *
 * Pinned contract (this file owns the OWNER-RELEASE contract on cancel):
 * - cancelTravel releases a claimed stamp — travel-started-by parks on null.
 *   The seed carries the claim so the release assertion is non-vacuous even
 *   if the claim lane regresses.
 *
 * Ownership map — do NOT re-add duplicates here:
 * - startPlanning claim (batched stamp + label):
 *   useTravelManagement.quiet-arming.test.js (+ arm-budget.test.js for the
 *   batch value law);
 * - cancel exit CENSUS (batched mode/prose/owner write, zero per-key POSTs,
 *   the carried-key DELETE + probe-first park): useTravelManagement.quiet-
 *   cancel.test.js — that file pins the batch's full SHAPE; this file pins the
 *   OWNER-RELEASE contract specifically (the claimed stamp is gone);
 * - re-claim after a trip: startPlanning's claim is UNCONDITIONAL
 *   (useTravelManagement.js — no branch on prior stamp), covered by the claim
 *   tests above;
 * - day-state keys (accruedCost/dailyBudget) surviving the exit:
 *   useTravelManagement.day-exhausted-init.test.js.
 *
 * travelSession.js is NOT mocked: the release rides the mocked runtime-store
 * lane below (same rig as useTravelManagement.null-echo.test.js), so the
 * observable store state IS the release mechanism.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { tripOwnerStamp, TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

// Real anchors: cost 1 per hex, budget 6 (same shape as the null-echo harness).
vi.mock('../../services/campaign/travelService.js', () => ({
  getDailyHexBudget: vi.fn(() => 6),
  getHexMoveCost: vi.fn(() => 1),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  applyExhaustionSpeedPenaltyToBudget: vi.fn((budget) => budget),
}));

vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: vi.fn(() => false),
}));

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

// Module-level stores/listeners stand in for the app's module-level runtime
// store (same rig as useTravelManagement.null-echo.test.js).
var _stores;
var _listeners;

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  return {
    getRuntimeValue: vi.fn(() => null),
    setRuntimeObject: vi.fn((characterKey, properties) => {
      if (!properties || typeof properties !== 'object') return;
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      const store = _stores.get(characterKey);
      Object.entries(properties).forEach(([k, v]) => store.set(k, v));
      const set = _listeners.get(characterKey);
      if (set) set.forEach(fn => fn());
    }),
    hasRuntimeValue: vi.fn((characterKey, propertyName) => {
      const store = _stores.get(characterKey);
      return !!store && store.has(propertyName);
    }),
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      _stores.get(characterKey).set(propertyName, value);
      const set = _listeners.get(characterKey);
      if (set) set.forEach(fn => fn());
    }),
    getStore: vi.fn((key) => {
      if (!_stores.has(key)) {
        _stores.set(key, new Map());
      }
      return _stores.get(key);
    }),
    listeners: _listeners,
  };
});

const { getStore } = await import('../runtime/useRuntimeState.js');

const DEST = { col: 1, row: 0 };

const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains' },
  partyPosition: { col: 0, row: 0 },
  onPartyMove: vi.fn(),
  weather: null,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign',
  ...overrides,
});

// A live trip owned by THIS tab (the owner stamp mirrors a startPlanning
// claim; the post-rework trip shape carries no path bytes).
const seedOwnedTrip = () => {
  const store = getStore('campaign');
  store.set('travel-mode', 'traveling');
  store.set('travel-destination', DEST);
  store.set('travel-accruedCost', 0);
  store.set('travel-dailyBudget', 6);
  store.set(TRIP_OWNER_KEY, tripOwnerStamp());
  return store;
};

describe('useTravelManagement — trip-owner cancel-exit release lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('cancelTravel releases the claimed owner stamp — travel-started-by parks on null', () => {
    const store = seedOwnedTrip();
    // The claim is live before the exit (non-vacuous: the seed carries it)…
    expect(store.get(TRIP_OWNER_KEY)).not.toBeNull();
    const { result } = renderHook(() => useTravelManagement(baseArgs()));

    act(() => { result.current.cancelTravel(); });

    // …and the cancel exit's batched write releases it: the claimed stamp is
    // gone, the key parks on null (the SAME null payload the old
    // releaseTripOwner lane wrote — arrival's separate release is GONE with
    // the feature). quiet-cancel.test.js censuses the batch's full shape; this
    // pins the OWNER-RELEASE contract specifically.
    expect(store.get(TRIP_OWNER_KEY)).toBeNull();
  });
});
