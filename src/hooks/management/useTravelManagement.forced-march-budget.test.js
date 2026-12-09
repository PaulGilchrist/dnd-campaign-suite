// @maintained-by-ai 2026-10-26
// Regression: the exhaustion speed penalty must land on the day it is earned.
// forcedMarch()/forceCamp() write travel-forcedMarchHours in the SAME tick
// they write travel-dailyBudget — when the budget rode the memoized
// effectiveBudgetForPace closure (deps [forcedMarchHours]) it always saw the
// PRE-write hours: Forced March paid a full un-penalized budget (4 instead of
// floor(4×5/6)=3) and Camp's fresh day carried yesterday's penalty (3 instead
// of 4). The sibling useTravelManagement.test.js mocks the penalty as identity
// and cannot see this, so this suite uses the REAL budget-penalty formula.
// Owner law 2026-12-09 (FM-penalty escape hatch): changePace neither adds nor
// clears the stacks — it re-bakes the new pace×weather base ALREADY penalized
// by the STORED hours through the same (5/6)^stacks primitive.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }]),
  getDailyHexBudget: vi.fn((paceId) => (paceId === 'slow' ? 2 : paceId === 'fast' ? 6 : 4)),
  getHexMoveCostWithRoad: vi.fn(() => 1),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  // Faithful copy of travelService.js (EXHAUSTION_SPEED_MULTIPLIER = 5/6) —
  // must stay numerically identical so budget pins below are ground truth.
  applyExhaustionSpeedPenaltyToBudget: vi.fn((baseBudget, stacks) => {
    if (stacks <= 0) return baseBudget;
    return Math.floor(Math.pow(5 / 6, stacks) * baseBudget);
  }),
}));

vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: vi.fn(() => false),
  generateRandomEvent: vi.fn(() => ({ type: 'encounter', title: 'Random Event' })),
}));

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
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
    // File-resume seam (improve 2026-10-26-D): merged object write + key probe.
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
      if (!_stores.has(key)) _stores.set(key, new Map());
      return _stores.get(key);
    }),
    listeners: _listeners,
  };
});

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

const { getRuntimeValue } = await import('../runtime/useRuntimeState.js');

describe('useTravelManagement forced-march budget math (stale-closure regression)', () => {
  // Cloudy weather: budgetMod 1.0 (weatherService.js ground truth) so the
  // budget is pure pace × exhaustion math: Normal base 4, floor(4×5/6)=3.
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '1,0': 'plains', '2,0': 'plains' },
    partyPosition: { q: 0, r: 0 },
    onPartyMove: vi.fn(),
    weather: { label: 'Cloudy', moveCostMod: 1.0, budgetMod: 1.0 },
    monsters: [],
    playerLevels: [1, 1, 1],
    roads: [],
    characters: [{ name: 'Hero' }],
    campaignName: 'test-campaign-fm-budget',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
  });

  it('Forced March from hours=0 applies the 1-stack penalty to the SAME day budget (4 → 3)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    expect(result.current.dailyBudget).toBe(4);

    let returned;
    act(() => { returned = result.current.forcedMarch(); });

    expect(returned).toBe(true);
    expect(result.current.forcedMarchHours).toBe(1);
    expect(result.current.dailyBudget).toBe(3); // floor(4 × 5/6), NOT 4
    expect(result.current.lastMessage).toContain('Daily budget reduced from 4 to 3 hexes');
  });

  it('second Forced March stacks the penalty on the day budget (hours 1 → 2, budget floor(3×5/6)=2)', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-2',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 1, dailyBudget: 3 },
    }));

    act(() => { result.current.forcedMarch(); });

    expect(result.current.forcedMarchHours).toBe(2);
    expect(result.current.dailyBudget).toBe(2); // floor(3 × 5/6) off the day's penalized budget
    expect(result.current.lastMessage).toContain('Daily budget reduced from 3 to 2 hexes');
  });

  it('Camp from hours=1 clears the penalty on the fresh day (budget → un-penalized 4)', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-camp',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 1, dailyBudget: 3, accruedCost: 3, dayExhausted: true },
    }));
    expect(result.current.dailyBudget).toBe(3);

    act(() => { result.current.forceCamp(); });

    expect(result.current.forcedMarchHours).toBe(0);
    expect(result.current.dailyBudget).toBe(4); // refreshed UN-penalized, NOT 3
    expect(result.current.accruedCost).toBe(0);
    expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
  });

  it('changePace from hours=2 KEEPS the stacks and re-bakes the new pace base already penalized', () => {
    // Owner law 2026-12-09: a pace chip press must not erase the day's FM
    // debt. Fast base 6 at hours=2 → floor(6 × (5/6)²) = 4, NOT the full 6.
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-pace',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 2, dayExhausted: true },
    }));

    act(() => { result.current.changePace('fast'); });

    expect(result.current.travelPace).toBe('fast');
    expect(result.current.forcedMarchHours).toBe(2); // stacks survive the press
    expect(result.current.dailyBudget).toBe(4); // floor(6 × (5/6)²), not the full base
  });

  it('changePace to Slow at hours=2 re-bakes floor(2 × (5/6)²)=1 (live escape-hatch repro)', () => {
    // The lived face: budget-0 day after 2 forced marches → one Slow chip
    // press used to write the full Slow base (2) and zero the hours. Now the
    // re-bake keeps the debt: Slow base 2, Cloudy mod 1.0 → 1 hex.
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-pace-slow',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 2, dailyBudget: 0, accruedCost: 0, dayExhausted: true },
    }));

    act(() => { result.current.changePace('slow'); });

    expect(result.current.travelPace).toBe('slow');
    expect(result.current.forcedMarchHours).toBe(2);
    expect(result.current.dailyBudget).toBe(1); // floor(2 × 25/36), NOT the full 2
  });

  it('changePace with a weather override still keeps the stacks (manual re-roll seam parity)', () => {
    // HexMap's weather re-roll and weatherChange-accept lanes call
    // changePace(currentPace, newWeather): the FM debt rides through them too
    // — only Camp clears it. Normal base 4 under Storm (0.75) = 3, then the
    // stored 1-stack penalty: floor(3 × 5/6) = 2.
    const storm = { label: 'Storm', moveCostMod: 1.5, budgetMod: 0.75 };
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-pace-reroll',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 1, dailyBudget: 3, accruedCost: 3, dayExhausted: true },
    }));

    act(() => { result.current.changePace('normal', storm); });

    expect(result.current.forcedMarchHours).toBe(1);
    expect(result.current.dailyBudget).toBe(2); // floor(floor(4 × 0.75) × 5/6)
  });

  it('changePace at hours=0 writes the full new pace base (penalty is a no-op with no debt)', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-pace-clean',
      initialTravelState: { travelMode: 'traveling' },
    }));

    act(() => { result.current.changePace('fast'); });

    expect(result.current.forcedMarchHours).toBe(0);
    expect(result.current.dailyBudget).toBe(6); // un-debt day keeps the full base
  });

  // ── weather-regen seams (camp-reroll-stale-weather-budget regression) ──
  // The hook's `weather` closure is the PRE-roll value whenever a regen seam
  // (camp / manual re-roll / weatherChange event) rolls fresh weather in the
  // same tick. Budgets must be computed from the passed override, not the
  // stale closure — otherwise the new day runs one weather-generation stale.
  describe('weatherOverride param (stale pre-roll weather regression)', () => {
    const storm = { label: 'Storm', moveCostMod: 1.5, budgetMod: 0.75 };
    const cloudy = { label: 'Cloudy', moveCostMod: 1.0, budgetMod: 1.0 };

    it('forceCamp(STORM) over a closure Cloudy day writes 3 (=floor(4×0.75)), not the closure 4', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        campaignName: 'test-campaign-wx-budget-camp',
        initialTravelState: { travelMode: 'traveling', accruedCost: 4, dayExhausted: true },
      }));

      act(() => { result.current.forceCamp(storm); });

      // Closure weather is Cloudy (mod 1.0) — the pre-fix budget. The fresh
      // Storm roll must own the new day: floor(4 × 0.75) = 3.
      expect(result.current.dailyBudget).toBe(3);
    });

    it('forceCamp without override keeps the current closure weather (pace-tick parity)', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        campaignName: 'test-campaign-wx-budget-camp-stale',
        initialTravelState: { travelMode: 'traveling', accruedCost: 4, dayExhausted: true },
      }));

      act(() => { result.current.forceCamp(); });

      expect(result.current.dailyBudget).toBe(4); // Cloudy mod 1.0 — unchanged lane
    });

    it('changePace(NORMAL, STORM) writes 3 while the closure weather stays Cloudy (manual re-roll lane)', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        campaignName: 'test-campaign-wx-budget-reroll',
        initialTravelState: { travelMode: 'traveling', travelPace: 'slow', dailyBudget: 2 },
      }));

      act(() => { result.current.changePace('normal', storm); });

      expect(result.current.travelPace).toBe('normal');
      expect(result.current.dailyBudget).toBe(3); // floor(4 × 0.75), NOT closure-Cloudy 4
    });

    it('changePace(NORMAL, CLOUDY) after a stale-storm closure still honors the explicit override (4)', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        campaignName: 'test-campaign-wx-budget-reroll-back',
        weather: storm, // pre-roll Storm closure
        initialTravelState: { travelMode: 'traveling', travelPace: 'slow', dailyBudget: 1 },
      }));

      act(() => { result.current.changePace('normal', cloudy); });

      expect(result.current.dailyBudget).toBe(4); // override Cloudy wins over storm closure
    });
  });
});
