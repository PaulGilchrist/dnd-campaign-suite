// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:06:12
/*
 * useTravelManagement — quiet cancel exit (improve 2026-12-05 run-AZ backlog;
 * re-maintained 2026-12-13: 5 tests → 3, the two census halves consolidated;
 * re-maintained 2026-12-27 for the hex-crawl rework: the ARRIVAL exit is GONE
 * (owner ruling R1 — travel ends only by closing the panel), so this file now
 * owns the CANCEL exit census as the SOLE trip-exit census. The arrival-side
 * exit test is deleted with the feature.)
 *
 * The Cancel press used to fire the six-POST storm the quiet-arming press had
 * just retired: one wildcard POST per travel byte, six SSE frames, and
 * `key: null` ghosts where the route had lived.
 *
 * HEX-CRAWL REWORK (owner ruling 2026-12-27): the travel-path/travel-pathIndex
 * DELETEs are gone with the path lane, leaving COMPLETED_TRIP_KEYS =
 * `travel-destination` + `travel-believedPosition` (R5's arm stamp). The
 * batched park writes both nulls + the three probe-first keys (route identity,
 * the open challenge, the event-mod shift); the DELETE census is the carried
 * completed-trip keys plus any probe-first key the store carries a LIVE value
 * for.
 *
 * Pinned contract — this file owns the CANCEL exit census (the sole trip exit
 * now):
 * - cancelTravel issues EXACTLY ONE posting campaign-bucket write carrying the
 *   mode retire + prose null + owner release (the SAME setRuntimeObject batch
 *   lane quiet arming rides), ZERO per-key setRuntimeValue POSTs, and its ONLY
 *   network traffic is the carried-key DELETE(s) — the route keys ride the
 *   shared proven removal lane;
 * - the local store parks on ONE skipSync idle-face record (no POST), so the
 *   panel retires and a reload sees no stale route;
 * - an arm-only Cancel (route keys never committed) probes the mirrored store
 *   and DELETEs nothing — the server honestly 404s absent-key DELETEs
 *   (changedata honesty fix 2026-10-30-AO).
 *
 * Ownership map — do NOT re-add duplicates here:
 * - the cancel retirement FACE (hook + store bytes: mode/destination/
 *   lastMessage/owner): useTravelManagement.quiet-arming.test.js
 *   "cancel retires the armed+planned trip on the hook face too" (this file's
 *   former store-face test was its duplicate and was removed 2026-12-13; the
 *   unique isTravelActive line moved into the census test below);
 * - session-phase restore on cancel: useTravelManagement.session-phase.test.js;
 * - committed-route DELETE lane (travel-route key): useTravelManagement.
 *   travel-route.test.js;
 * - trip-owner release on cancel: useTravelManagement.trip-owner.test.js.
 *
 * Same rig as the trip-owner/quiet-arming siblings (module-level store
 * stand-ins; travelSession.js REAL).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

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

// Travel-events-expansion: the lanes hook's mount pool warm-up is kept
// fetch-free (this suite censuses the cancel exit's fetches) and the fire
// lane's event source (pickTravelEvent) is stubbed to the legacy fixture.
vi.mock('../../services/campaign/travelEventPool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    pickTravelEvent: vi.fn(() => ({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false })),
  };
});

vi.mock('../../services/ui/dataLoader.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadTravelEvents: vi.fn(() => Promise.resolve([])),
    loadTravelChallenges: vi.fn(() => Promise.resolve([])),
  };
});

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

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

const { setRuntimeValue, setRuntimeObject } = await import('../runtime/useRuntimeState.js');

// COMPLETED_TRIP_KEYS = travel-destination + travel-believedPosition (the
// manual-step model retired travel-path/travel-pathIndex; R5 Phase 2 added the
// arm-stamped believed position). A planned trip carries both, so the cancel
// exit's DELETE census is exactly those two keys; the probe-first keys
// (route/challenge/shift) DELETE only when the store carries a LIVE value (a
// plain arm+plan commit carries none).
const CARRIED_DELETES = [
  'DELETE /api/campaigns/test-campaign/travel-destination',
  'DELETE /api/campaigns/test-campaign/travel-believedPosition',
];
// The idle face the batched park writes on EVERY trip exit: the retired
// destination + the believed position + the three probe-first keys, all null
// (one skipSync record). The believed null park is what keeps the NEXT arm's
// value-aware stamp honest (a stale {col,row} would survive the exit).
const RETIRED_IDLE_FACE = {
  'travel-destination': null,
  'travel-believedPosition': null,
  'travel-route': null,
  'travel-activeChallenge': null,
  'travel-eventModShift': null,
};

const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains', '2,0': 'plains' },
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

// Every app POST to change-data rides either setRuntimeValue (per-key) or a
// NON-skipSync setRuntimeObject (the batch bucket lane); direct fetches from
// this hook are the DELETE trio only. Census helpers:
const postingBucketWrites = () =>
  setRuntimeObject.mock.calls.filter(([, , , skipSync]) => skipSync !== true);
const parkedBucketWrites = () =>
  setRuntimeObject.mock.calls.filter(([, , , skipSync]) => skipSync === true);
const fetchCensus = () =>
  global.fetch.mock.calls.map(([url, init]) => `${init?.method || 'GET'} ${decodeURIComponent(url)}`);

describe('useTravelManagement — quiet cancel exit (run-AZ backlog)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('Cancel is a quiet exit: one batched write, zero per-key POSTs, exactly the carried-key DELETE', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestination({ col: 1, row: 0 }); });
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    global.fetch.mockClear();

    act(() => { result.current.cancelTravel(); });

    // ONE posting campaign-bucket record retires the mode, the prose, and the
    // ownership stamp — the old six-POST storm stays dead…
    const posts = postingBucketWrites();
    expect(posts).toHaveLength(1);
    const [who, properties, campaign] = posts[0];
    expect(who).toBe('campaign');
    expect(campaign).toBe('test-campaign');
    expect(properties).toEqual({
      'travel-mode': 'inactive',
      'travel-lastMessage': null,
      [TRIP_OWNER_KEY]: null,
    });
    // …no per-key setRuntimeValue POSTs at all…
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // …and the ONLY network traffic is the carried completed-trip keys'
    // DELETEs (travel-destination + the arm-stamped travel-believedPosition —
    // the path-lane DELETEs are GONE with the path lane, and the probe-first
    // keys were never committed, so nothing else leaks out).
    expect(fetchCensus()).toEqual(CARRIED_DELETES);
    // The retired destination + believed position + the three probe-first keys
    // park on the idle face in ONE skipSync record — local retirement, no POST.
    const parks = parkedBucketWrites();
    expect(parks).toHaveLength(1);
    expect(parks[0][1]).toEqual(RETIRED_IDLE_FACE);
    // The panel face retires with it.
    expect(result.current.travelMode).toBe('inactive');
    expect(result.current.isTravelActive).toBe(false);
  });

  it('arm-only Cancel probes first: the deferred route keys stay silent, the arm-stamped believed position retires', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    global.fetch.mockClear();

    act(() => { result.current.cancelTravel(); });

    // Quiet arming deferred the route keys, so the present-only probe finds
    // nothing among THEM to remove (an absent-key DELETE would be honest 404
    // noise — changedata honesty fix 2026-10-30-AO). The ONE key the arm DID
    // stamp (R5's believed position — every armed trip carries it) retires
    // with the trip through the same probe lane.
    expect(postingBucketWrites()).toHaveLength(1);
    // The SAME idle face parks on EVERY trip exit (the contract the census
    // test above pins byte-for-byte): the arm-only exit must not park a
    // thinner face — the stale believed {col,row} would survive the exit.
    const parks = parkedBucketWrites();
    expect(parks).toHaveLength(1);
    expect(parks[0][1]).toEqual(RETIRED_IDLE_FACE);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(fetchCensus()).toEqual([
      'DELETE /api/campaigns/test-campaign/travel-believedPosition',
    ]);
  });
});