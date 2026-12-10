// @maintained-by-ai 2026-12-05
/*
 * useTravelManagement — quiet cancel exit (improve 2026-12-05 run-AZ backlog).
 * The Cancel press used to fire the six-POST storm the quiet-arming press had
 * just retired: one wildcard POST per travel byte (mode/destination/path/
 * pathIndex/lastMessage/started-by), six SSE frames, and `key: null` ghosts
 * where the route had lived — asymmetric with arrival's proven key-removal
 * trio.
 *
 * Pinned contract (mirrors useTravelManagement.quiet-arming.test.js, which
 * owns the ARM leg of the same lane):
 * - cancelTravel issues EXACTLY ONE posting campaign-bucket write (the SAME
 *   setRuntimeObject batch lane quiet arming rides) carrying the mode
 *   retire + prose null + owner release, and ZERO setRuntimeValue per-key
 *   POSTs (the releaseTripOwner null byte now rides the batch, same value);
 * - the route trio (destination/path/pathIndex) leaves through arrival's
 *   DELETE lane — Cancel and Arrival converge on the same trip-key face;
 * - an arm-only Cancel (route never committed) DELETEs nothing: the server
 *   honestly 404s absent-key DELETEs (changedata honesty fix 2026-10-30-AO),
 *   so the exit probes the mirrored store and keeps its census at exactly
 *   one batch POST;
 * - the local store parks on the same idle bytes as before (panel retires,
 *   reload sees no stale route).
 *
 * Same rig as the trip-owner/quiet-arming siblings (module-level store
 * stand-ins; travelSession.js REAL).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ q: 0, r: 0 }, { q: 1, r: 0 }]),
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

const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains', '2,0': 'plains' },
  partyPosition: { q: 0, r: 0 },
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

  it('Cancel after arm+plan issues EXACTLY ONE posting batch write covering the retired keys', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ q: 1, r: 0 }); });
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    global.fetch.mockClear();

    act(() => { result.current.cancelTravel(); });

    // ONE posting bucket write on the shared batch lane…
    const posts = postingBucketWrites();
    expect(posts).toHaveLength(1);
    const [who, properties, campaign] = posts[0];
    expect(who).toBe('campaign');
    expect(campaign).toBe('test-campaign');
    // …retiring the mode, the prose, and the ownership stamp in one record.
    expect(Object.keys(properties).sort()).toEqual(
      ['travel-mode', 'travel-lastMessage', TRIP_OWNER_KEY].sort(),
    );
    expect(properties['travel-mode']).toBe('inactive');
    expect(properties['travel-lastMessage']).toBeNull();
    expect(properties[TRIP_OWNER_KEY]).toBeNull();
    // The route trio rides the SKIP_SYNC park (no POST) — the DELETEs below
    // are its only server writes. The probe-first trip-scoped keys (route
    // identity, the open challenge, the encounter-mod shift) park in the same
    // batch but DELETE PROBE-FIRST (a journeyChoices-off trip never wrote the
    // route; no challenge/shift is live here — this test commits no route, so
    // the trio stands).
    const parks = parkedBucketWrites();
    expect(parks).toHaveLength(1);
    expect(parks[0][1]).toEqual({
      'travel-destination': null,
      'travel-path': [],
      'travel-pathIndex': 0,
      'travel-route': null,
      'travel-activeChallenge': null,
      'travel-eventModShift': null,
    });
    // Batch partial + park together cover EVERY retired travel key.
    expect([...Object.keys(properties), ...Object.keys(parks[0][1])].sort())
      .toEqual([...ROUTE_KEYS, 'travel-route', 'travel-activeChallenge', 'travel-eventModShift', 'travel-lastMessage', 'travel-mode', TRIP_OWNER_KEY].sort());
  });

  it('Cancel writes ZERO per-key POSTs and fetches exactly arrival\'s DELETE trio', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ q: 1, r: 0 }); });
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    global.fetch.mockClear();

    act(() => { result.current.cancelTravel(); });

    // The old six-POST storm is dead: no per-key setRuntimeValue POSTs…
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // …and the ONLY network requests are the three route-key DELETEs.
    expect(fetchCensus()).toEqual(TRIO_DELETES);
  });

  it('arm-only Cancel (route never committed) writes one batch and DELETEs nothing', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    global.fetch.mockClear();

    act(() => { result.current.cancelTravel(); });

    // Exactly one posting write, zero fetches: quiet arming deferred the
    // route keys, so the present-only gate finds nothing to remove.
    expect(postingBucketWrites()).toHaveLength(1);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('Cancel and arrival converge on the same trip-key exit face', () => {
    // Exit 1: plan then Cancel.
    const cancelled = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { cancelled.result.current.startPlanning(); });
    act(() => { cancelled.result.current.setDestinationAndPath({ q: 1, r: 0 }); });
    setRuntimeObject.mockClear();
    global.fetch.mockClear();
    act(() => { cancelled.result.current.cancelTravel(); });
    const cancelDeletes = fetchCensus();
    const cancelStore = getStore('campaign');

    // Exit 2: fresh trip, plan then arrive (the 2-hex path arrives on the
    // final advance).
    _stores.clear();
    const arriving = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { arriving.result.current.startPlanning(); });
    act(() => { arriving.result.current.setDestinationAndPath({ q: 1, r: 0 }); });
    global.fetch.mockClear();
    let res;
    act(() => { res = arriving.result.current.advanceOneHex(); });
    expect(res).toEqual({ moved: true, arrived: true });
    const arrivalDeletes = fetchCensus();
    const arrivalStore = getStore('campaign');

    // Byte-identical removal lanes…
    expect(cancelDeletes).toEqual(TRIO_DELETES);
    expect(arrivalDeletes).toEqual(TRIO_DELETES);
    // …and the same parked idle face: mode inactive, route trio retired,
    // ownership released on both exits.
    expect(cancelStore.get('travel-mode')).toBe('inactive');
    expect(arrivalStore.get('travel-mode')).toBe('inactive');
    ROUTE_KEYS.forEach((key) => {
      // Deep-compare: the parked [] path is a fresh array per exit.
      expect(cancelStore.get(key)).toEqual(arrivalStore.get(key));
    });
    expect(cancelStore.get(TRIP_OWNER_KEY)).toBeNull();
    expect(arrivalStore.get(TRIP_OWNER_KEY)).toBeNull();
    // Only the prose differs honestly: Cancel nulls it, arrival keeps the
    // arrival sentence (the observer echo notice reads it by design).
    expect(cancelStore.get('travel-lastMessage')).toBeNull();
    expect(arrivalStore.get('travel-lastMessage')).not.toBeNull();
  });

  it('the local store retires: panel state inactive, route null/[]/0, owner released', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ q: 1, r: 0 }); });

    act(() => { result.current.cancelTravel(); });

    const store = getStore('campaign');
    expect(result.current.travelMode).toBe('inactive');
    expect(result.current.isTravelActive).toBe(false);
    expect(result.current.destination).toBeNull();
    expect(result.current.path).toEqual([]);
    expect(result.current.pathIndex).toBe(0);
    expect(result.current.lastMessage).toBeNull();
    expect(store.get('travel-destination')).toBeNull();
    expect(store.get('travel-path')).toEqual([]);
    expect(store.get(TRIP_OWNER_KEY)).toBeNull();
  });
});
