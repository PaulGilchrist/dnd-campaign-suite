// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 00:30:46
// useTravelManagement × travel-route (travel-route-choices plan §3): the
// committed-route lane — commitRoute's ONE batched campaign-bucket write (the
// route identity { id, name, archetype, danger, knowledge, journeyChallenge }
// rides the trip's lifetime; the generator's ephemeral fields AND the corridor
// hexes stay out — the manual-step model writes NO path bytes) and its synced
// read, the refusal guards, the plain-commit retire/quiet faces,
// rollRouteKnowledge's stamp legs + nothing-to-roll guards, the archetype bias
// feeding the STEP event rolls (null when no route — the journeyChoices-off
// face), and the CANCEL exit's committed-route DELETE census (probe-first: a
// committed route DELETEs alongside the carried destination; a route-less trip
// never 404s a second key).
//
// HEX-CRAWL REWORK (owner ruling 2026-12-27): ARRIVAL is GONE — travel ends
// only by closing the panel. The arrival-exit census test is deleted with the
// feature; the cancel exit is the sole trip exit. COMPLETED_TRIP_KEYS is now
// just travel-destination (the travel-path/travel-pathIndex DELETEs are gone),
// so the cancel census is the carried destination + any live probe-first key.
//
// Ownership map — do NOT re-add duplicates here:
// - the cancel census for destination-only trips + the parked idle faces:
//   useTravelManagement.quiet-cancel.test.js.
//
// Same rig as the quiet-cancel/quiet-arming siblings (module-level store
// stand-ins; travelSession.js REAL; diceRoller mocked for determinism).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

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

// Rations stash lane (owner report 2026-12-28): the travel hook's mount
// party-inventory read is neutralized EXACTLY like the lanes hook's pool
// warm-up above — the commitRoute census asserts a fetch-free commit, and
// the stash's value law is owned by useTravelManagement.test.js.
vi.mock('../../services/campaign/inventoryService.js', () => ({
  loadInventory: vi.fn(() => Promise.resolve({ currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: [] })),
  normalizeInventory: vi.fn((raw) => raw),
}));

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

// COMPLETED_TRIP_KEYS is now just travel-destination (the path-lane DELETEs
// are GONE). A committed route rides as a probe-first key (DELETE only when
// the store carries a LIVE value).
const DESTINATION_DELETE = 'DELETE /api/campaigns/test-campaign/travel-destination';
const BELIEVED_DELETE = 'DELETE /api/campaigns/test-campaign/travel-believedPosition';
const ROUTE_DELETE = 'DELETE /api/campaigns/test-campaign/travel-route';

describe('useTravelManagement — commitRoute', () => {
  it('writes ONE batch carrying the trip bytes + the plan-shaped route identity, exposed through the synced state', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    expect(result.current.travelRoute).toBeNull();
    let ok;
    act(() => { ok = result.current.commitRoute(makeRoute()); });
    expect(ok).toBe(true);
    // The synced read reflects the commit in this render.
    expect(result.current.travelRoute.name).toBe('Shadowed Marches');
    expect(result.current.travelRoute.danger).toBe(3);

    const store = getStore('campaign');
    expect(store.get('travel-mode')).toBe('planning');
    expect(store.get('travel-destination')).toEqual({ col: 4, row: 4 });
    expect(store.get('travel-lastMessage')).toBeNull();
    // The persisted identity is EXACTLY the plan's shape — the generator's
    // ephemeral fields (kind/estHours) and the corridor hexes stay out of the
    // key (the manual-step model writes NO path bytes).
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
    // No path bytes ride the commit.
    expect(store.has('travel-path')).toBe(false);
    expect(store.has('travel-pathIndex')).toBe(false);
    // One batch write for the whole commit (no per-key POST storm, no DELETE).
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a plain (feature-off) plan commit retires a stale route identity (park + DELETE)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    expect(getStore('campaign').get('travel-route').name).toBe('Shadowed Marches');
    fetchSpy.mockClear();
    // The journeyChoices-off face commits the advisor target — the previous
    // trip's identity must not survive beside a destination it does not
    // describe: the DELETE lane retires it on the server, a skipSync park
    // hides the card/bias in this commit (no echo flicker).
    act(() => { result.current.setDestination({ col: 2, row: 4 }); });
    expect(getStore('campaign').get('travel-route')).toBeNull();
    expect(result.current.travelRoute).toBeNull();
    expect(deleteCensus()).toEqual([ROUTE_DELETE]);
  });

  it('a plain plan commit with NO prior route writes nothing extra (the quiet face)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestination({ col: 2, row: 4 }); });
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
  it.each([
    [14, true],  // ≥ dc 13 → success
    [4, false],  // < dc 13 → an honest failure stamp
  ])('a d20 of %i stamps success %s into travel-route and returns the audit legs', (roll, expected) => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    rollD20.mockReturnValue(roll);

    let stamped;
    act(() => { stamped = result.current.rollRouteKnowledge(0); });
    expect(stamped.hook.ability).toBe('History');
    expect(stamped.roll).toBe(roll);
    expect(stamped.success).toBe(expected);
    const stored = getStore('campaign').get('travel-route');
    expect(stored.knowledge[0].roll).toBe(roll);
    expect(stored.knowledge[0].success).toBe(expected);
    // The rest of the identity rides untouched.
    expect(stored.name).toBe('Shadowed Marches');
  });

  it('null when there is nothing to roll — no route, unknown index, or an already-rolled hook', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    // No committed route yet.
    expect(result.current.rollRouteKnowledge(0)).toBeNull();
    act(() => { result.current.commitRoute(makeRoute()); });
    // Unknown hook index.
    expect(result.current.rollRouteKnowledge(7)).toBeNull();
    // First press stamps the hook…
    act(() => { result.current.rollRouteKnowledge(0); });
    const before = getStore('campaign').get('travel-route');
    const callsBefore = rollD20.mock.calls.length;
    // …and a second press changes NOTHING — a failed check stays failed;
    // re-rolling a revealed hook would let the table farm revelations.
    let second;
    act(() => { second = result.current.rollRouteKnowledge(0); });
    expect(second).toBeNull();
    expect(rollD20.mock.calls.length).toBe(callsBefore);
    expect(getStore('campaign').get('travel-route')).toEqual(before);
  });
});

describe('useTravelManagement — the archetype bias reaches the rolls', () => {
  it.each([
    ['a committed route feeds its archetype', (r) => { r.startPlanning(); r.commitRoute(makeRoute()); }, ARCHETYPE],
    ['no route (the journeyChoices-off face) rolls with null', (r) => { r.startPlanning(); r.setDestination({ col: 2, row: 4 }); }, null],
  ])('%s', (_label, setup, expectedArchetype) => {
    shouldTriggerEvent.mockReturnValue(true);
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { setup(result.current); });
    // The step reads the day's budget from the STORE (startPlanning baked it);
    // {2,4} is adjacent to the party's {1,4} — a mid-route step where the
    // fire lane runs.
    act(() => { result.current.stepToHex({ col: 2, row: 4 }); });
    // The roll reads the shared formula (freq + terrain + weather + archetype
    // + the live event-mod shift — 0 with no shift key — + the quiet-hex
    // pressure climb, 0 on the first step), and the pool picker receives the
    // same archetype.
    expect(shouldTriggerEvent).toHaveBeenCalledWith('plains', null, 'normal', {
      routeArchetype: expectedArchetype,
      eventModShift: 0,
      pressureQuietHexes: 0,
    });
    expect(pickTravelEvent).toHaveBeenCalledWith(expect.objectContaining({
      terrain: 'plains', routeArchetype: expectedArchetype,
    }));
  });
});

describe('useTravelManagement — trip exits retire travel-route', () => {
  // The CANCEL exit is the SOLE trip exit now (arrival is GONE — its census
  // test is deleted with the feature). These pins are the committed-route exit
  // CENSUSES (the destination-only face + the parked idle face live in
  // quiet-cancel.test.js).

  it('cancel with a committed route DELETEs travel-route alongside the carried destination (exact order)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.commitRoute(makeRoute()); });
    fetchSpy.mockClear();

    act(() => { result.current.cancelTravel(); });

    // The carried completed-trip key (travel-destination) first, then the
    // probe-first route identity (a LIVE value → it rides the DELETE).
    expect(deleteCensus()).toEqual([DESTINATION_DELETE, ROUTE_DELETE]);
    // The local store parks the idle face (travel-route null until the
    // DELETE echo removes the key).
    expect(getStore('campaign').get('travel-route')).toBeNull();
  });

  it('a route-less trip (destination committed, route never) — cancel DELETEs the carried keys but never travel-route (no 404 noise)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestination({ col: 2, row: 4 }); });
    fetchSpy.mockClear();

    act(() => { result.current.cancelTravel(); });

    // The exit's probe is VALUE-aware: an absent travel-route key must not
    // mint a DELETE (changedata honesty law 2026-10-30-AO). The carried keys
    // are the destination AND the arm-stamped believed position (R5, Phase 2
    // — every armed trip carries it, so it retires with the trip).
    expect(deleteCensus()).toEqual([DESTINATION_DELETE, BELIEVED_DELETE]);
  });
});