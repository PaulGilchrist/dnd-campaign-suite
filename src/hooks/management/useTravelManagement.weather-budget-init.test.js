// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:09:38
/*
 * useTravelManagement — persisted (map-file) weather under the day-pool fold
 * (improve 2026-10-26-E, reforged by the run-BA fold of 2026-12-05, trimmed
 * 2026-12-13, re-trimmed 2026-12-25, re-maintained 2026-12-28: no trims —
 * every surviving test owns a unique branch per the lane map; the
 * arrival-press lane gained its one-batch census pin).
 *
 * History: a storm-seeded map used to show the un-modded base 4 until the
 * first pace/camp/reroll seam re-derived it, so a mount weather-seed effect
 * POSTed the modified budget per-key. The fold retires that effect (no-
 * legacy): a mount now writes NOTHING (a quiet board open is fully silent),
 * and the persisted weather modulates the ARM stamp instead — the press's
 * ONE batch carries effectiveBudgetForPace(travelPace, rolledWeather ??
 * weather), the same helper the seams use. HexMap's tool-press over persisted
 * weather passes a NULL roll, so `?? ` rides the closure — the argless press
 * below IS that production lane. The panel only ever displays the budget
 * while a trip is armed, so arming is the first moment the value is read.
 *
 * Lane map after the trim: the roll-override arm lane and the arg-wins-over-
 * stale-closure precedence live in first-roll-budget.test.js; the arm batch
 * census and the cancel/re-press guard cycle live in quiet-arming.test.js /
 * arm-budget.test.js. The clear-weather base 4 needs no row here: the CLEAR
 * arg lane stamps it in first-roll-budget.test.js and the no-weather base in
 * arm-budget.test.js — the closure+explicit-1.0 combination has no branch of
 * its own (re-trim 2026-12-25 dropped the each-table's clear row). What ONLY
 * this file pins is the persisted-weather CLOSURE lane:
 *
 * Pinned contract:
 * - quiet mount under persisted storm/wind weather: ZERO writes of any
 *   lane (no per-key POST, no batch); the lazy base shows while idle and no
 *   budget key materializes;
 * - the argless press under that weather folds the MODDED budget into the
 *   single arm batch: storm floor(4×0.75)=3, wind floor(4×0.8)=3 — and the
 *   armed panel reads it with no reload;
 * - change-data authority (AC2 of the original): a stored travel-dailyBudget
 *   (live/resumed day) survives mount AND the press untouched — the press
 *   batch omits the key (the navigation-restore lane from 9f7114eff stands);
 * - late weather arrival (async file load) never writes on its own; the next
 *   press stamps the ARRIVED weather, not the mount-time closure;
 * - the pace-chip seam still re-bakes per-key through the weather helper
 *   (storm slow = floor(2×0.75) = 1);
 * - a file trip (initialTravelState) is the adoption lane (pinned in
 *   first-roll-budget.test.js).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
vi.mock('../../services/campaign/travelService.js', () => ({
  getDailyHexBudget: vi.fn((paceId) => (paceId === 'slow' ? 2 : paceId === 'fast' ? 5 : 4)),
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

// Canonical storm / wind rows from weatherService.js WEATHER_EFFECTS
// (TRUST SOURCE TABLE: storm 0.75, wind 0.8; clear 1.0 rides the sibling
// lanes named in the lane map above).
const STORM = { condition: 'storm', label: 'Storm', icon: 'bolt', moveCostMod: 1.5, budgetMod: 0.75 };
const WIND = { condition: 'wind', label: 'High Wind', icon: 'wind', moveCostMod: 1.0, budgetMod: 0.8 };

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

  it.each([
    ['storm', STORM, 3],
    ['wind', WIND, 3],
  ])('quiet mount under persisted %s weather; the argless press folds the modded budget into the ONE arm batch',
    (_label, weather, expected) => {
      const { result } = renderHook(() => useTravelManagement(baseArgs({ weather })));

      // Quiet open (seed lane retired): ZERO writes of any lane; the lazy
      // base shows while idle and no budget key materializes.
      expect(budgetWrites()).toEqual([]);
      expect(armWrites()).toEqual([]);
      expect(result.current.dailyBudget).toBe(4);
      expect(getStore('campaign').has('travel-dailyBudget')).toBe(false);

      // The press (no roll arg — rides the persisted closure, exactly what
      // HexMap's tool-press does) stamps the modded budget in the ONE batch,
      // and the armed panel reads it with no reload.
      act(() => { result.current.startPlanning(); });
      expect(armWrites()).toHaveLength(1);
      expect(armWrites()[0][1]['travel-dailyBudget']).toBe(expected);
      expect(budgetWrites()).toEqual([]);
      expect(result.current.dailyBudget).toBe(expected);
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
    expect(armWrites()).toEqual([]);

    // A re-press rides its batch lane but omits the budget key entirely.
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]).not.toHaveProperty('travel-dailyBudget');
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
    // Arrival writes nothing on its own — not even a silent re-derivation of
    // the displayed value: the lazy base 4 stands until a press stamps.
    expect(result.current.dailyBudget).toBe(4);
    expect(budgetWrites()).toEqual([]);
    expect(armWrites()).toEqual([]);

    // The press reads the ARRIVED weather, not the mount-time closure —
    // and it is STILL the one-batch lane (census: a stray second batch
    // must not let the [0] index below pass silently).
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    expect(armWrites()[0][1]['travel-dailyBudget']).toBe(3);
    expect(result.current.dailyBudget).toBe(3);
  });

  it('pace-chip toggle under storm still re-bakes per-key through the weather helper', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs({ weather: STORM })));
    // Realistic premise: chips live on an ARMED trip, so the arm batch has
    // already stamped the folded base (that value law is the each-table above).
    act(() => { result.current.startPlanning(); });

    setRuntimeValue.mockClear();
    act(() => { result.current.changePace('slow'); });
    expect(result.current.dailyBudget).toBe(1); // floor(2×0.75), seam unchanged
    expect(budgetWrites()).toEqual([['campaign', 'travel-dailyBudget', 1, 'test-campaign-wx-seed']]);

    // Toggling back re-bakes on EVERY chip press, not just the first.
    setRuntimeValue.mockClear();
    act(() => { result.current.changePace('normal'); });
    expect(result.current.dailyBudget).toBe(3);
    expect(budgetWrites()).toEqual([['campaign', 'travel-dailyBudget', 3, 'test-campaign-wx-seed']]);
  });
});
