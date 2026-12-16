// @maintained-by-ai 2026-12-13
/*
 * useTravelManagement — first-travel auto-roll lands INSIDE the arm batch
 * (bug-hex-first-roll-unseeded-budget; trimmed by improve 2026-12-13).
 *
 * History: on a fresh outdoor map with NO persisted weather, pressing the
 * travel tool armed planning and the auto-roll landed one render LATER; the
 * old mount weather-seed effect then paid a per-key POST /travel-dailyBudget
 * beside the arm batch (run-BA witness: the press was only HALF quiet). The
 * fold moves the stamp into the arm batch itself: useTravelToolSync rolls
 * the weather FIRST and hands it to startPlanning EXPLICITLY (setWeather is
 * invisible to the hook's weather closure this tick — same law as
 * camp-reroll-stale-weather-budget), so a forced storm roll (budgetMod 0.75)
 * arms on floor(4×0.75)=3, not the un-modded base 4. The seed effect is
 * REMOVED (no-legacy): the value law stands, the write lane is the batch.
 *
 * Pinned contract (this file's lanes only — see lane map):
 * - press with the auto-roll arg → the ONE arm batch carries the
 *   weather-modded budget (storm floor(4×0.75)=3) with ZERO standalone
 *   per-key writes, and the arg WINS over a stale closure weather
 *   (`rolledWeather ?? weather` — the stamp rides the weather the panel
 *   will show, not the pre-roll one);
 * - store-first carry guard: a travel-dailyBudget key that pre-exists in
 *   change-data (spent day / resume) makes the batch OMIT the key — the
 *   carried value rides untouched (spent day stays spent BY DESIGN);
 * - file trip (initialTravelState) keeps the adoption lane: the stamped
 *   budget is written once from the file, and later weather churn never
 *   re-derives it (camp / manual re-roll / pace seams own it — ff52b0907).
 *
 * Lane map (sibling owners — do NOT re-pin here):
 * - persisted-weather value table (wind 0.8→3 / clear 1.0→4), quiet mount,
 *   late weather arrival, pace/camp seams: weather-budget-init.test.js;
 * - arm batch census + the guard reading the batch's OWN write across the
 *   arm/cancel seam: arm-budget.test.js, quiet-arming.test.js.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
  getDailyHexBudget: vi.fn((paceId) => (paceId === 'slow' ? 2 : paceId === 'fast' ? 5 : 4)),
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
  generateRandomEvent: vi.fn(() => ({ type: 'encounter', title: 'Random Event' })),
}));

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

const { setRuntimeValue, setRuntimeObject, getStore } = await import('../runtime/useRuntimeState.js');

// Canonical storm / clear rows from weatherService.js WEATHER_EFFECTS
// (TRUST SOURCE TABLE: storm 0.75, clear 1.0). The wind row (0.8→3) rides
// the SAME effectiveBudgetForPace helper and is pinned through the
// persisted-weather lane in weather-budget-init.test.js — not re-tested here.
const STORM = { condition: 'storm', label: 'Storm', icon: 'bolt', moveCostMod: 1.5, budgetMod: 0.75 };
const CLEAR = { condition: 'clear', label: 'Clear', icon: 'sun', moveCostMod: 1.0, budgetMod: 1.0 };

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
  campaignName: 'test-campaign-first-roll',
  ...overrides,
});

const budgetWrites = () => setRuntimeValue.mock.calls.filter(
  ([who, key]) => who === 'campaign' && key === 'travel-dailyBudget',
);

const armWrites = () => setRuntimeObject.mock.calls.filter(
  ([who]) => who === 'campaign',
);

describe('useTravelManagement — first-travel auto-roll folds into the arm batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('the auto-roll arg rides the ONE arm batch: it modulates the base and WINS over a stale closure weather', () => {
    // ── Lane 1: fresh map, NO persisted weather — the exact
    // bug-hex-first-roll-unseeded-budget shape. The press (useTravelToolSync
    // rolls FIRST, then arms) stamps floor(4×0.75)=3 in the SAME tick;
    // pre-fold this lane needed the weather one render later plus a solo
    // per-key POST beside the batch.
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    // Fresh map, no travel keys: base 4 lazy, nothing written.
    expect(result.current.dailyBudget).toBe(4);
    expect(budgetWrites()).toEqual([]);

    act(() => { result.current.startPlanning(STORM); });

    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(budgetWrites()).toEqual([]); // ZERO standalone per-key writes
    // The armed panel reads the modded budget the SAME tick.
    expect(result.current.dailyBudget).toBe(3);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(3);

    // ── Lane 2: PRECEDENCE — a persisted storm closure with a CLEAR fresh
    // roll (`rolledWeather ?? weather`). The arg must win: the stamp is 4,
    // not the stale closure's 3. (HexMap's hex-click lane passes no arg and
    // legitimately rides the closure; this is the roll-before-arm lane.)
    _stores.clear();
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    const stale = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    act(() => { stale.result.current.startPlanning(CLEAR); });
    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(4);
    expect(stale.result.current.dailyBudget).toBe(4);
    expect(budgetWrites()).toEqual([]);
  });

  it('store-first on the press lane: a carried travel-dailyBudget survives the first roll untouched', () => {
    // Spent-day carry BY DESIGN: prior trips today left the budget key in
    // change-data; a fresh (no-weather) map press with a forced storm roll
    // must NOT re-derive it — the batch omits the key.
    getStore('campaign').set('travel-dailyBudget', 1);

    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(STORM); });

    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]).not.toHaveProperty('travel-dailyBudget');
    expect(result.current.dailyBudget).toBe(1);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(1);
    expect(budgetWrites()).toEqual([]);
  });

  it('file trip (initialTravelState) stays the adoption lane — the roll never overwrites the stamped budget', () => {
    const trip = {
      travelMode: 'traveling', travelPace: 'normal', destination: { col: 2, row: 0 },
      path: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }],
      pathIndex: 1, accruedCost: 1, dailyBudget: 6, dayExhausted: false, forcedMarchHours: 0,
    };
    const { rerender, result } = renderHook(
      ({ w }) => useTravelManagement(baseArgs({ weather: w, initialTravelState: trip })),
      { initialProps: { w: null } },
    );
    // Adoption materialized the file budget (6) through the synced lane.
    expect(result.current.dailyBudget).toBe(6);
    expect(budgetWrites()).toEqual([['campaign', 'travel-dailyBudget', 6, 'test-campaign-first-roll']]);
    setRuntimeValue.mockClear();

    act(() => { rerender({ w: STORM }); });
    // Nothing chases the weather: no seed lane survives the fold; the
    // camp/re-roll/pace seams write their own budget from their own rolls.
    expect(result.current.dailyBudget).toBe(6);
    expect(budgetWrites()).toEqual([]);
  });
});