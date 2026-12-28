// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:52:49
// Scope (trimmed 2026-12-25): this suite owns the two forced-march-debt
// budget seams that no other useTravelManagement sibling pins with the REAL
// penalty formula:
//
// 1. Camp is the ONLY clearer of FM debt — the fresh day's budget is the
//    un-penalized pace×weather base. The main state-machine suite asserts
//    camp's flag/accrued/message resets but never the budget byte; the
//    day-exhausted-init sibling camps a debt-free day.
// 2. changePace is the debt SURVIVOR through a weather override — the
//    manual re-roll / weatherChange-accept lane (owner law 2026-12-09: a
//    pace press neither adds nor clears the stacks; the new pace×weather
//    base re-bakes ALREADY penalized by the STORED hours through the same
//    (5/6)^stacks primitive). No sibling calls changePace with an override
//    (the main suite pins the no-override closure-weather fallback).
//
// Lane map — the stronger version of each removed pin lives elsewhere:
// - FM day-budget penalty math (4→3, stacking, refusal-at-0, lazy-default
//   resolve, dedupe write lane): forced-march-day-budget.test.js; also
//   day-exhausted-init AC4 (FM from a flagged day) and the main suite
//   (exhaustion store writes + message contract).
// - changePace re-bake KEEPS the day penalties (closure-weather lane):
//   useTravelManagement.test.js "…KEEPS the day penalties".
// - forceCamp(weatherOverride) derives the budget from the override, not
//   the stale closure: extreme-weather-copy.test.js (EXTREME→CLOUDY).
// - clean-day pace-chip re-derivation: weather-budget-init.test.js.
//
// The REAL budget-penalty formula mock (floor(base × (5/6)^stacks), a
// faithful copy of travelService.js) is MANDATORY here — the identity
// mocks the sibling suites use cannot see these pins.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  // Ground-truth values: floor(hexesPerHour × 8) from the real TRAVEL_PACES
  // (slow 1/3 → 2, normal 1/2 → 4, fast 2/3 → 5) — keep numerically honest.
  getDailyHexBudget: vi.fn((paceId) => (paceId === 'slow' ? 2 : paceId === 'fast' ? 5 : 4)),
  getHexMoveCost: vi.fn(() => 1),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  // Faithful copy of travelService.js (EXHAUSTION_SPEED_MULTIPLIER = 5/6) —
  // must stay numerically identical so the budget pins below are ground truth.
  applyExhaustionSpeedPenaltyToBudget: vi.fn((baseBudget, stacks) => {
    if (stacks <= 0) return baseBudget;
    return Math.floor(Math.pow(5 / 6, stacks) * baseBudget);
  }),
}));

// shouldTriggerEvent is consumed by useTravelChallengeLanes (the hook's
// lanes sub-hook); generateRandomEvent was retired from the module graph.
vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: vi.fn(() => false),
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

describe('useTravelManagement FM-day-debt seams (camp clears, pace-press keeps)', () => {
  // Cloudy weather: budgetMod 1.0 (weatherService.js ground truth) so the
  // budget is pure pace × exhaustion math: Normal base 4, floor(4×5/6)=3.
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '1,0': 'plains', '2,0': 'plains' },
    partyPosition: { col: 0, row: 0 },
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

  it('Camp from hours=1 clears the penalty on the fresh day (budget → un-penalized 4)', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-camp',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 1, dailyBudget: 3, accruedCost: 3, dayExhausted: true },
    }));
    // The mount carries yesterday's penalized bake (floor(4 × 5/6) = 3)…
    expect(result.current.dailyBudget).toBe(3);

    act(() => { result.current.forceCamp(); });

    // …and Camp is the ONLY seam that clears the debt: the fresh day's
    // budget re-bakes UN-penalized (4, not 3). (accruedCost/lastMessage
    // resets are pinned by the main suite's forceCamp block.)
    expect(result.current.forcedMarchHours).toBe(0);
    expect(result.current.dailyBudget).toBe(4);
  });

  it('changePace with a weather override still keeps the stacks (manual re-roll seam parity)', () => {
    // The HexMap weather re-roll / weatherChange-accept lanes call
    // changePace(currentPace, newWeather): the FM debt rides through them
    // too — only Camp clears it. Normal base 4 under Storm (0.75) = 3, then
    // the stored 1-stack penalty: floor(3 × 5/6) = 2. Both escape-hatch
    // failures land 3 here and fail: ignoring the override (closure Cloudy
    // base 4 penalized) and clearing the debt (un-penalized Storm base 3).
    const storm = { label: 'Storm', moveCostMod: 1.5, budgetMod: 0.75 };
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-budget-pace-reroll',
      initialTravelState: { travelMode: 'traveling', forcedMarchHours: 1, dailyBudget: 3, accruedCost: 3, dayExhausted: true },
    }));

    act(() => { result.current.changePace('normal', storm); });

    expect(result.current.travelPace).toBe('normal');
    expect(result.current.forcedMarchHours).toBe(1);
    expect(result.current.dailyBudget).toBe(2); // floor(floor(4 × 0.75) × 5/6)
  });
});