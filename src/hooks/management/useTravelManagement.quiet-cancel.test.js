// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useTravelManagement — quiet cancel exit (improve 2026-12-05 run-AZ backlog;
 * re-maintained 2026-12-13: 5 tests → 3, the two census halves consolidated;
 * re-maintained 2026-12-25: the convergence test's cancel half was a verbatim
 * duplicate of the census test — trimmed to the arrival-side exit census this
 * file uniquely owns, sharing the retired-route-face constant with the census
 * test so the two pins cannot drift).
 *
 * The Cancel press used to fire the six-POST storm the quiet-arming press had
 * just retired: one wildcard POST per travel byte (mode/destination/path/
 * pathIndex/lastMessage/started-by), six SSE frames, and `key: null` ghosts
 * where the route had lived — asymmetric with arrival's proven key-removal
 * trio.
 *
 * Pinned contract — this file owns the CANCEL exit census and the arrival
 * exit's DELETE trio (the sibling ownership maps name it as owner):
 * - cancelTravel issues EXACTLY ONE posting campaign-bucket write carrying the
 *   mode retire + prose null + owner release (the SAME setRuntimeObject batch
 *   lane quiet arming rides), ZERO per-key setRuntimeValue POSTs, and its ONLY
 *   network traffic is the DELETE trio — the route keys ride the shared
 *   proven removal lane, and arrival's exit pins the SAME trio + retired face,
 *   so Cancel and Arrival converge on one trip-key face;
 * - the local store parks on ONE skipSync idle-face record (no POST), so the
 *   panel retires and a reload sees no stale route;
 * - an arm-only Cancel (route keys never committed) probes the mirrored store
 *   and DELETEs nothing — the server honestly 404s absent-key DELETEs
 *   (changedata honesty fix 2026-10-30-AO).
 *
 * Ownership map — do NOT re-add duplicates here:
 * - the cancel retirement FACE (hook + store bytes: mode/destination/path/
 *   pathIndex/lastMessage/owner): useTravelManagement.quiet-arming.test.js
 *   "cancel still fully retires the armed+planned state" (this file's former
 *   store-face test was its duplicate and was removed 2026-12-13; the unique
 *   isTravelActive line moved into the census test below);
 * - session-phase restore on cancel: useTravelManagement.session-phase.test.js;
 * - committed-route DELETE lane (travel-route key, both exits):
 *   useTravelManagement.travel-route.test.js;
 * - arrival's owner release: useTravelManagement.trip-owner.test.js;
 * - arrival's behavioral contract (return shape/prose/hook state):
 *   useTravelManagement.test.js.
 *
 * Same rig as the trip-owner/quiet-arming siblings (module-level store
 * stand-ins; travelSession.js REAL).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }]),
  getDailyHexBudget: vi.fn(() => 6),
  getHexMoveCostWithRoad: vi.fn(() => 1),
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

const { getStore, setRuntimeValue, setRuntimeObject } = await import('../runtime/useRuntimeState.js');

const ROUTE_KEYS = ['travel-destination', 'travel-path', 'travel-pathIndex'];
const TRIO_DELETES = ROUTE_KEYS.map((key) => `DELETE /api/campaigns/test-campaign/${key}`);
// The retired route face BOTH exits park: shared so the cancel census and the
// arrival census pin byte-identical expectations (the convergence contract).
const RETIRED_ROUTE_FACE = { 'travel-destination': null, 'travel-path': [], 'travel-pathIndex': 0 };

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

  it('Cancel is a quiet exit: one batched write, zero per-key POSTs, exactly the DELETE trio', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ col: 1, row: 0 }); });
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
    // …and the ONLY network traffic is arrival's DELETE trio (the route keys
    // ride the shared proven removal lane; nothing else leaks out).
    expect(fetchCensus()).toEqual(TRIO_DELETES);
    // The route trio plus the probe-first route/challenge/shift keys park on
    // the idle face in ONE skipSync record — local retirement, no POST.
    const parks = parkedBucketWrites();
    expect(parks).toHaveLength(1);
    expect(parks[0][1]).toEqual({
      ...RETIRED_ROUTE_FACE,
      'travel-route': null,
      'travel-activeChallenge': null,
      'travel-eventModShift': null,
    });
    // The panel face retires with it.
    expect(result.current.travelMode).toBe('inactive');
    expect(result.current.isTravelActive).toBe(false);
  });

  it('arm-only Cancel (route keys never committed) probes first: one batch, zero DELETEs', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    global.fetch.mockClear();

    act(() => { result.current.cancelTravel(); });

    // Quiet arming deferred the route keys, so the present-only probe finds
    // nothing to remove: exactly one batch write + one idle-face park, ZERO
    // fetches (an absent-key DELETE would be honest 404 noise — changedata
    // honesty fix 2026-10-30-AO).
    expect(postingBucketWrites()).toHaveLength(1);
    expect(parkedBucketWrites()).toHaveLength(1);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('arrival exit rides the same proven lanes: the DELETE trio, the same retired face, prose kept', () => {
    // Full UI flow: plan then arrive (the 2-hex path arrives on the final
    // advance). This file uniquely owns arrival's exit CENSUS — trip-owner
    // ("arrival's DELETE trio via the UI-flow convergence test") and
    // useTravelManagement.test.js ("the arrival EXIT's disk face") both defer
    // it here. The census and the retired route face are byte-identical to
    // the cancel census above (shared constants) — the exits converge on one
    // disk face. (The arrival return shape/prose constants: owned by
    // useTravelManagement.test.js; the owner release lane: trip-owner.)
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ col: 1, row: 0 }); });
    global.fetch.mockClear();

    act(() => { result.current.advanceOneHex(); });

    expect(fetchCensus()).toEqual(TRIO_DELETES);
    const store = getStore('campaign');
    expect(store.get('travel-mode')).toBe('inactive');
    ROUTE_KEYS.forEach((key) => {
      // Deep-compare: the parked [] path is a fresh array per exit.
      expect(store.get(key)).toEqual(RETIRED_ROUTE_FACE[key]);
    });
    // The prose differs honestly from cancel's: arrival KEEPS the arrival
    // sentence (the observer echo notice reads it by design).
    expect(store.get('travel-lastMessage')).not.toBeNull();
  });
});