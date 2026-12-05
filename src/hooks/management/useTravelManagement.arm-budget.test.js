// @maintained-by-ai 2026-12-05
/*
 * useTravelManagement — day-pool fold into the quiet arming batch (improve
 * 2026-12-05 run-BA backlog).
 *
 * Live witness (run BA): the Travel-mode press was only HALF quiet — ONE
 * batch-change-data POST for travel-mode + the proposer stamp, and beside it
 * a per-key POST /travel-dailyBudget {value:4} from the old mount/press weather
 * seed whenever the budget key did not pre-exist. The day-pool stamp now
 * RIDES the arm batch: press with the key absent ⇒ exactly one batched
 * campaign-bucket write carrying travel-mode + travel-started-by +
 * travel-dailyBudget; press with the key present ⇒ the existing-key skip law
 * stands and the batch is the original two-key record. The old per-key seed
 * effect is REMOVED (no-legacy): one canonical arm write path.
 *
 * Pinned contract:
 * - arm, key absent → ONE batch write whose value includes travel-dailyBudget
 *   (value = effectiveBudgetForPace, the SAME helper the pace/camp/FM seams
 *   use — base 4 for normal under no/clear weather, floor(4×0.75)=3 under the
 *   storm auto-roll passed explicitly, wind floor(4×0.8)=3) + ZERO standalone
 *   setRuntimeValue budget writes;
 * - arm, key present → batch value EXCLUDES travel-dailyBudget (spent day /
 *   resume authority survives untouched), zero standalone writes;
 * - the first-travel auto-roll rides the press as startPlanning's explicit
 *   weatherOverride (setWeather is invisible to this tick's closure —
 *   camp-reroll-stale-weather-budget idiom), so the stamped byte is the
 *   weather the panel will show;
 * - the store mirror picks the folded byte up in the same tick, so the
 *   panel's BUDGET/REMAINING reads it with no reload (AC5, local lane — the
 *   SSE frame for peers is the batch lane's proven per-key publish);
 * - a mount NEVER writes the budget key anymore (the seed lane is gone):
 *   weather on the loaded file simply modulates the arm stamp.
 *
 * Same rig as useTravelManagement.quiet-arming.test.js (module-level store
 * stand-ins; travelSession.js REAL).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { tripOwnerStamp, TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ q: 0, r: 0 }, { q: 1, r: 0 }]),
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
  getExhaustionMultiplierPercent: vi.fn((hours) => Math.round(Math.pow(5 / 6, hours) * 100)),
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

// Canonical storm / wind / clear rows from weatherService.js WEATHER_EFFECTS
// (TRUST SOURCE TABLE: storm 0.75, wind 0.8, clear 1.0).
const STORM = { condition: 'storm', label: 'Storm', icon: 'bolt', moveCostMod: 1.5, budgetMod: 0.75 };
const WIND = { condition: 'wind', label: 'High Wind', icon: 'wind', moveCostMod: 1.0, budgetMod: 0.8 };
const CLEAR = { condition: 'clear', label: 'Clear', icon: 'sun', moveCostMod: 1.0, budgetMod: 1.0 };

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

const budgetWrites = () => setRuntimeValue.mock.calls.filter(
  ([who, key]) => who === 'campaign' && key === 'travel-dailyBudget',
);

const armWrites = () => setRuntimeObject.mock.calls.filter(
  ([who]) => who === 'campaign',
);

describe('useTravelManagement — day-pool fold into the quiet arming batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('AC1: arm with NO travel-dailyBudget key → ONE batch carrying mode + owner + budget, ZERO per-key writes', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });

    expect(armWrites()).toHaveLength(1);
    const [, properties] = armWrites()[0];
    expect(Object.keys(properties).sort()).toEqual(
      ['travel-dailyBudget', 'travel-mode', TRIP_OWNER_KEY].sort(),
    );
    expect(properties['travel-mode']).toBe('planning');
    expect(properties[TRIP_OWNER_KEY]).toEqual(tripOwnerStamp());
    // AC3: un-modded base 4 (no weather known) — the exact byte the old
    // per-key seed committed when the first-travel roll was clear.
    expect(properties['travel-dailyBudget']).toBe(4);
    // AC1/AC7: nothing leaves per-key — no seed POST survives the fold.
    expect(budgetWrites()).toEqual([]);
    // AC5: the store mirror holds the folded byte the same tick, so the
    // panel's BUDGET/REMAINING reads it with no reload.
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.dailyBudget).toBe(4);
  });

  it('AC3: the first-travel storm auto-roll rides the press explicitly → batch budget floor(4×0.75)=3', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(STORM); });

    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(budgetWrites()).toEqual([]);
    expect(result.current.dailyBudget).toBe(3);
  });

  it('wind auto-roll fold stamps floor(4×0.8)=3; clear roll stamps the base 4', () => {
    const windy = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { windy.result.current.startPlanning(WIND); });
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);

    _stores.clear();
    setRuntimeObject.mockClear();
    const calm = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { calm.result.current.startPlanning(CLEAR); });
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(4);
    expect(budgetWrites()).toEqual([]);
  });

  it('AC2: arm WITH a pre-existing travel-dailyBudget key → batch excludes it (skip law unchanged)', () => {
    // Spent-day carry BY DESIGN: change-data holds the live budget (resume,
    // navigation-restore, or a same-day re-press after cancel).
    getStore('campaign').set('travel-dailyBudget', 1);

    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(STORM); });

    expect(armWrites()).toHaveLength(1);
    const [, properties] = armWrites()[0];
    expect(Object.keys(properties).sort()).toEqual(['travel-mode', TRIP_OWNER_KEY].sort());
    expect(properties).not.toHaveProperty('travel-dailyBudget');
    expect(budgetWrites()).toEqual([]);
    expect(result.current.dailyBudget).toBe(1);
  });

  it('AC7: a mount NEVER writes the budget key — persisted weather only modulates the arm stamp', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    // Old seed lane retired: opening a storm-seeded map posts NOTHING.
    expect(budgetWrites()).toEqual([]);
    expect(armWrites()).toHaveLength(0);
    expect(result.current.dailyBudget).toBe(4); // lazy base while idle

    // The press under the persisted storm closure weather stamps the modded
    // value into the ONE batch (no explicit roll needed).
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(budgetWrites()).toEqual([]);
  });

  it('day seams still write the budget per-key as before (only the ARM lane folded)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    act(() => { result.current.startPlanning(); });
    setRuntimeValue.mockClear();

    act(() => { result.current.changePace('slow'); });
    expect(budgetWrites()).toEqual([['campaign', 'travel-dailyBudget', 1, 'test-campaign']]);
    expect(result.current.dailyBudget).toBe(1); // floor(2×0.75)
  });
});
