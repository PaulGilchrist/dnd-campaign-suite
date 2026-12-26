// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// useTravelManagement × travel-route (travel-route-choices plan §3): the
// committed-route lane — commitRoute's ONE batched campaign-bucket write
// (the route identity { id, name, archetype, danger, knowledge,
// journeyChallenge } rides the trip's lifetime; the generator's ephemeral
// fields stay out), the synced travelRoute read, rollRouteKnowledge's
// one-roll-per-hook stamp through the canonical dice lane, the archetype
// bias feeding the advance/reroll event rolls (null when no route — the
// journeyChoices-off face), and BOTH trip exits retiring travel-route
// probe-first (a committed route DELETEs with the trio; an arm-only trip
// never 404s a fourth key).
//
// Same rig as the quiet-cancel/quiet-arming siblings (module-level store
// stand-ins; travelSession.js REAL; diceRoller mocked for determinism).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  // THREE hexes: a two-hex mocked path would make the FIRST advance an
  // arrival (the event-roll assertions need a mid-route step).
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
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

const shouldTriggerEvent = vi.fn(() => false);
const pickTravelEvent = vi.fn(() => ({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false }));
vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: (...args) => shouldTriggerEvent(...args),
  EVENT_FREQUENCIES: {
    none: { label: 'None', chance: 0 },
    sparse: { label: 'Sparse', chance: 0.05 },
    normal: { label: 'Normal', chance: 0.12 },
    frequent: { label: 'Frequent', chance: 0.25 },
  },
  eventChanceBreakdown: vi.fn(() => ({ base: 0, terrainMod: 0, weatherMod: 0, routeMod: 0, modShift: 0, total: 0 })),
}));

// Travel-events-expansion: the fire lane's event SOURCE is the pool picker
// (pickTravelEvent); delegate to the module-level spy (everything else in
// travelEventPool stays REAL). The dataLoader mock keeps the lanes hook's
// mount pool warm-up from fetching (the "writes ONE batch" census asserts a
// fetch-free commit).
vi.mock('../../services/campaign/travelEventPool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    pickTravelEvent: (...args) => pickTravelEvent(...args),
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

const rollD20 = vi.fn(() => 14);
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: (...args) => rollD20(...args),
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

var _stores;
var _listeners;

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  function notify(characterKey) {
    const set = _listeners.get(characterKey);
    if (set) set.forEach(fn => fn());
  }
  return {
    getRuntimeValue: vi.fn(() => null),
    setRuntimeObject: vi.fn((characterKey, properties) => {
      if (!properties || typeof properties !== 'object') return;
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      const store = _stores.get(characterKey);
      Object.entries(properties).forEach(([k, v]) => store.set(k, v));
      notify(characterKey);
    }),
    hasRuntimeValue: vi.fn((characterKey, propertyName) => {
      const store = _stores.get(characterKey);
      return !!store && store.has(propertyName);
    }),
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      _stores.get(characterKey).set(propertyName, value);
      notify(characterKey);
    }),
    getStore: vi.fn((key) => {
      if (!_stores.has(key)) _stores.set(key, new Map());
      return _stores.get(key);
    }),
    listeners: _listeners,
  };
});

const { getStore } = await import('../runtime/useRuntimeState.js');
const { TRIP_ARRIVAL_MESSAGE } = await import('../../services/maps/travelSession.js');

const baseArgs = {
  hexCols: 10,
  hexRows: 10,
  terrain: { '2,4': 'plains', '3,4': 'plains', '4,4': 'plains' },
  partyPosition: { col: 1, row: 4 },
  onPartyMove: vi.fn(),
  weather: null,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign',
};

const ARCHETYPE = {
  id: 'infiltration', label: 'Enemy Territory', description: 'watched',
  eventChanceBias: 0.03, eventWeights: { combat: 1.8 },
};

const makeRoute = (overrides = {}) => ({
  id: 'wary',
  kind: 'wary',
  name: 'Shadowed Marches',
  archetype: ARCHETYPE,
  danger: 3,
  hexes: [
    { col: 1, row: 4 }, { col: 2, row: 4 }, { col: 3, row: 4 }, { col: 4, row: 4 },
  ],
  estHours: 9,
  knowledge: [
    { id: 'k1', ability: 'History', dc: 13, revelation: 'Lore.', roll: null, success: null },
  ],
  journeyChallenge: null,
  ...overrides,
});

let fetchSpy;

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks keeps implementations — re-pin the roll faces explicitly so
  // a bias test's mockReturnValue(true) can never leak into the exit tests.
  shouldTriggerEvent.mockReturnValue(false);
  pickTravelEvent.mockReturnValue({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false });
  _stores.clear();
  _listeners.clear();
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) });
  rollD20.mockReturnValue(14);
});

afterEach(() => {
  fetchSpy.mockRestore();
});

const deleteCensus = () => fetchSpy.mock.calls
  .map(([url, opts]) => `${opts?.method || 'GET'} ${decodeURIComponent(url)}`)
  .filter((line) => line.startsWith('DELETE '));

describe('useTravelManagement — commitRoute', () => {
  it('writes ONE batch carrying the trip bytes + the plan-shaped route identity', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    let ok;
    act(() => { ok = result.current.commitRoute(makeRoute()); });
    expect(ok).toBe(true);

    const store = getStore('campaign');
    expect(store.get('travel-mode')).toBe('planning');
    expect(store.get('travel-destination')).toEqual({ col: 4, row: 4 });
    expect(store.get('travel-path')).toEqual(makeRoute().hexes);
    expect(store.get('travel-pathIndex')).toBe(0);
    expect(store.get('travel-lastMessage')).toBeNull();
    // The persisted identity is EXACTLY the plan's shape — the generator's
    // ephemeral fields (kind/estHours) and the hexes (travel-path owns them)
    // stay out of the key.
    expect(store.get('travel-route')).toEqual({
      id: 'wary',
      name: 'Shadowed Marches',
      archetype: ARCHETYPE,
      danger: 3,
      knowledge: makeRoute().knowledge,
      journeyChallenge: null,
    });
    expect(Object.keys(store.get('travel-route'))).toEqual(
      ['id', 'name', 'archetype', 'danger', 'knowledge', 'journeyChallenge'],
    );
    // One batch write for the whole commit (no per-key POST storm).
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('exposes the committed route through the synced state', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    expect(result.current.travelRoute).toBeNull();
    act(() => { result.current.commitRoute(makeRoute()); });
    expect(result.current.travelRoute.name).toBe('Shadowed Marches');
    expect(result.current.travelRoute.danger).toBe(3);
  });

  it('a plain (feature-off) plan commit retires a stale route identity (park + DELETE)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    expect(getStore('campaign').get('travel-route').name).toBe('Shadowed Marches');
    fetchSpy.mockClear();
    // The journeyChoices-off face commits the single A* path — the previous
    // trip's identity must not survive beside a path it does not describe:
    // the DELETE lane retires it on the server, a skipSync park hides the
    // card/bias in this commit (no echo flicker).
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 4 }); });
    expect(getStore('campaign').get('travel-route')).toBeNull();
    expect(result.current.travelRoute).toBeNull();
    expect(deleteCensus()).toEqual(['DELETE /api/campaigns/test-campaign/travel-route']);
  });

  it('a plain plan commit with NO prior route writes nothing extra (the quiet face)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 4 }); });
    expect(deleteCensus()).toEqual([]);
    expect(getStore('campaign').has('travel-route')).toBe(false);
  });

  it.each([
    ['null', null],
    ['a non-object', 'shadowed-marches'],
    ['hexes missing', { id: 'direct', name: 'X', archetype: ARCHETYPE, danger: 2 }],
    ['hexes too short', { ...makeRoute(), hexes: [{ col: 1, row: 4 }] }],
  ])('refuses %s with false and writes nothing', (_label, route) => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    let ok;
    act(() => { ok = result.current.commitRoute(route); });
    expect(ok).toBe(false);
    expect(getStore('campaign').has('travel-route')).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('useTravelManagement — rollRouteKnowledge', () => {
  it('stamps the hook (d20 ≥ dc) into travel-route and returns the audit legs', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    rollD20.mockReturnValue(14); // ≥ 13 → success

    let stamped;
    act(() => { stamped = result.current.rollRouteKnowledge(0); });
    expect(stamped.hook.ability).toBe('History');
    expect(stamped.roll).toBe(14);
    expect(stamped.success).toBe(true);
    const stored = getStore('campaign').get('travel-route');
    expect(stored.knowledge[0].roll).toBe(14);
    expect(stored.knowledge[0].success).toBe(true);
    // The rest of the identity rides untouched.
    expect(stored.name).toBe('Shadowed Marches');
  });

  it('a failure stamps honestly (success false)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    rollD20.mockReturnValue(4); // < 13 → failure

    let stamped;
    act(() => { stamped = result.current.rollRouteKnowledge(0); });
    expect(stamped.success).toBe(false);
    expect(getStore('campaign').get('travel-route').knowledge[0].success).toBe(false);
  });

  it('one roll per hook: a second press returns null and changes nothing', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    act(() => { result.current.rollRouteKnowledge(0); });
    const before = getStore('campaign').get('travel-route');
    const callsBefore = rollD20.mock.calls.length;

    let second;
    act(() => { second = result.current.rollRouteKnowledge(0); });
    expect(second).toBeNull();
    expect(rollD20.mock.calls.length).toBe(callsBefore);
    expect(getStore('campaign').get('travel-route')).toEqual(before);
  });

  it('unknown index / no committed route → null (nothing to roll)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    expect(result.current.rollRouteKnowledge(0)).toBeNull();
    act(() => { result.current.commitRoute(makeRoute()); });
    expect(result.current.rollRouteKnowledge(7)).toBeNull();
  });
});

describe('useTravelManagement — the archetype bias reaches the rolls', () => {
  it('advance passes the committed archetype to the event roll + picker', () => {
    shouldTriggerEvent.mockReturnValue(true);
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    // First advance moves to hex[1] (no event on the arrival-adjacent step
    // depends on the table — shouldTriggerEvent true fires on ANY moved step).
    act(() => { result.current.advanceOneHex(); });
    // The roll reads the shared formula (freq + terrain + weather + archetype
    // + the live event-mod shift — 0 with no shift key).
    expect(shouldTriggerEvent).toHaveBeenCalledWith('plains', null, 'normal', ARCHETYPE, 0);
    expect(pickTravelEvent).toHaveBeenCalledWith(expect.objectContaining({
      terrain: 'plains', routeArchetype: ARCHETYPE,
    }));
  });

  it('no committed route → the roll runs with a null archetype (the journeyChoices-off face)', () => {
    shouldTriggerEvent.mockReturnValue(true);
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 4 }); });
    act(() => { result.current.advanceOneHex(); });
    expect(shouldTriggerEvent).toHaveBeenCalledWith('plains', null, 'normal', null, 0);
    expect(pickTravelEvent).toHaveBeenCalledWith(expect.objectContaining({
      terrain: 'plains', routeArchetype: null,
    }));
  });
});

describe('useTravelManagement — trip exits retire travel-route', () => {
  it('arrival with a committed route DELETEs the trio + travel-route', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    fetchSpy.mockClear();

    // Walk the 4-hex committed route to arrival (3 advances; cost 1/hex,
    // budget 6 — no day exhaustion in the way).
    act(() => { result.current.advanceOneHex(); });
    act(() => { result.current.advanceOneHex(); });
    let res;
    act(() => { res = result.current.advanceOneHex(); });
    expect(res).toEqual({ moved: true, arrived: true });
    expect(result.current.lastMessage).toBe(TRIP_ARRIVAL_MESSAGE);

    const census = deleteCensus();
    expect(census).toEqual([
      'DELETE /api/campaigns/test-campaign/travel-destination',
      'DELETE /api/campaigns/test-campaign/travel-path',
      'DELETE /api/campaigns/test-campaign/travel-pathIndex',
      'DELETE /api/campaigns/test-campaign/travel-route',
    ]);
    // The local store parks the idle face (travel-route null until the
    // DELETE echo removes the key).
    expect(getStore('campaign').get('travel-route')).toBeNull();
  });

  it('cancel with a committed route DELETEs travel-route alongside the carried trio', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    fetchSpy.mockClear();

    act(() => { result.current.cancelTravel(); });

    const census = deleteCensus();
    expect(census).toContain('DELETE /api/campaigns/test-campaign/travel-route');
    expect(census).toHaveLength(4);
  });

  it('an arm-only trip (no route ever committed) never DELETEs travel-route (no 404 noise)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 4 }); });
    fetchSpy.mockClear();

    act(() => { result.current.cancelTravel(); });

    const census = deleteCensus();
    expect(census).not.toContain('DELETE /api/campaigns/test-campaign/travel-route');
    expect(census).toHaveLength(3);
  });
});