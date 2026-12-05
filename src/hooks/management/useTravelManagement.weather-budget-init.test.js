// @maintained-by-ai 2026-12-05
/*
 * useTravelManagement — persisted (map-file) weather under the day-pool fold
 * (improve 2026-10-26-E, reforged by the run-BA fold of 2026-12-05).
 *
 * History: a storm-seeded map used to show the un-modded base 4 until the
 * first pace/camp/reroll seam re-derived it, so a mount weather-seed effect
 * POSTed the modified budget per-key. The fold retires that effect (no-
 * legacy): a mount now writes NOTHING (a quiet board open is fully silent),
 * and the persisted weather modulates the ARM stamp instead — the press's
 * ONE batch carries effectiveBudgetForPace(travelPace, closureWeather, 0),
 * the same helper the seams use. The panel only ever displays the budget
 * while a trip is armed, so arming is the first moment the value is read —
 * modified from the press onward, identical bytes to the retired seed.
 *
 * Pinned contract:
 * - fresh mount under persisted storm/wind/clear weather: ZERO writes of any
 *   lane (no per-key POST, no batch) — the lazy base shows while idle;
 * - the press under that weather folds the MODDED budget into the single
 *   arm batch: storm floor(4×0.75)=3, wind floor(4×0.8)=3, clear base 4;
 * - change-data authority (AC2 of the original): a stored travel-dailyBudget
 *   (live/resumed day) survives mount AND the press untouched — no write
 *   rides either lane (the navigation-restore lane from 9f7114eff stands);
 * - a file trip (initialTravelState) is the adoption lane (pinned in
 *   first-roll-budget.test.js);
 * - the pace-chip seam still re-derives per-key exactly as before.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }]),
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
  campaignName: 'test-campaign-wx-seed',
  ...overrides,
});

const budgetWrites = () => setRuntimeValue.mock.calls.filter(
  ([who, key]) => who === 'campaign' && key === 'travel-dailyBudget',
);

const armWrites = () => setRuntimeObject.mock.calls.filter(
  ([who]) => who === 'campaign',
);

describe('useTravelManagement — persisted weather under the day-pool fold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('mount under persisted storm weather writes NOTHING (seed lane retired; quiet open stays quiet)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    expect(budgetWrites()).toEqual([]);
    expect(armWrites()).toHaveLength(0);
    // Lazy base while idle — the panel never shows a budget before arming.
    expect(result.current.dailyBudget).toBe(4);
    expect(getStore('campaign').has('travel-dailyBudget')).toBe(false);
  });

  it('the press under persisted storm weather folds floor(4×0.75)=3 into the one arm batch', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(budgetWrites()).toEqual([]);
    // AC5: the armed panel reads the modded budget with no reload.
    expect(result.current.dailyBudget).toBe(3);
  });

  it('persisted wind folds floor(4×0.8)=3; persisted clear keeps the base 4 (no downgrade)', () => {
    const windy = renderHook(() => useTravelManagement(baseArgs({ weather: WIND })));
    act(() => { windy.result.current.startPlanning(); });
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(windy.result.current.dailyBudget).toBe(3);

    _stores.clear();
    setRuntimeObject.mockClear();
    const calm = renderHook(() => useTravelManagement(baseArgs({ weather: CLEAR })));
    act(() => { calm.result.current.startPlanning(); });
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(4);
    expect(calm.result.current.dailyBudget).toBe(4);
    expect(budgetWrites()).toEqual([]);
  });

  it('AC2: a stored travel-dailyBudget (live mid-day trip) survives a storm mount AND the press untouched', () => {
    // Reload-resume shape: change-data hydration put the LIVE day bytes into
    // the store before the map editor mounts (App.jsx campaign-select seed).
    const store = getStore('campaign');
    store.set('travel-mode', 'traveling');
    store.set('travel-dailyBudget', 7);

    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));

    // change-data is authority: the distinctive 7 stands, not re-derived 3.
    expect(result.current.dailyBudget).toBe(7);
    expect(store.get('travel-dailyBudget')).toBe(7);
    expect(budgetWrites()).toEqual([]);
    expect(armWrites()).toHaveLength(0);

    // A re-press must not touch it either — the batch omits the key.
    act(() => { result.current.startPlanning(STORM); });
    if (armWrites().length) {
      expect(armWrites()[0][1]).not.toHaveProperty('travel-dailyBudget');
    }
    expect(store.get('travel-dailyBudget')).toBe(7);
    expect(budgetWrites()).toEqual([]);
  });

  it('late weather arrival (async file load) never writes on its own — only a press stamps', () => {
    const { rerender, result } = renderHook(
      ({ w }) => useTravelManagement(baseArgs({ weather: w })),
      { initialProps: { w: null } },
    );
    expect(result.current.dailyBudget).toBe(4); // lazy base while weather unknown
    expect(budgetWrites()).toEqual([]);

    act(() => { rerender({ w: STORM }); });
    expect(budgetWrites()).toEqual([]);
    expect(armWrites()).toHaveLength(0);

    act(() => { result.current.startPlanning(); });
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(result.current.dailyBudget).toBe(3);
  });

  it('pace-chip toggle under storm still recomputes per-key exactly as before', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    act(() => { result.current.startPlanning(); });
    expect(result.current.dailyBudget).toBe(3); // folded arm stamp

    setRuntimeValue.mockClear();
    act(() => { result.current.changePace('slow'); });
    expect(result.current.dailyBudget).toBe(1); // floor(2×0.75), seam unchanged
    expect(budgetWrites()).toEqual([['campaign', 'travel-dailyBudget', 1, 'test-campaign-wx-seed']]);

    act(() => { result.current.changePace('normal'); });
    expect(result.current.dailyBudget).toBe(3);
  });
});
