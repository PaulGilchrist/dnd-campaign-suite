// @maintained-by-ai 2026-12-08
// Regression (bug-forced-march-budget-dedupe-zero-penalty): forcedMarch() must
// penalize THE DAY's stored travel-dailyBudget one ×5/6 floor step per press —
// never re-bake from the CURRENT weather's base. The old recompute
// floor(getDailyHexBudget(pace) × budgetMod(now-weather) × (5/6)^hours) could
// COLLIDE with the stored byte (witnessed live: storm-baked day budget 3 + a
// budgetMod-1.0 trip weather → floor(4×1.0×5/6)=3 == stored 3); the same-value
// write dedupes in setRuntimeValue, ZERO POST fired, the enforced budget stayed
// 3, and the panel advertised "Daily budget reduced to 83%" while 14 party
// members paid +1 exhaustionLevel for nothing. This suite uses the REAL
// budget-penalty formula (identity mocks cannot see the collision) and a
// storm-baked budget of 3 under a Cloudy (budgetMod 1.0) trip weather.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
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

const { getRuntimeValue, setRuntimeValue } = await import('../runtime/useRuntimeState.js');

describe('useTravelManagement forced-march day-budget penalty (dedupe-collision regression)', () => {
  // Cloudy weather: budgetMod 1.0 (weatherService.js ground truth) — the leg
  // that made the old current-weather recompute floor(4 × 1.0 × 5/6) = 3
  // COLLIDE with the storm-baked day budget of 3.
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
    campaignName: 'test-campaign-fm-day-budget',
  };
  // The witnessed collision state: the day's arm baked the budget under
  // Storm (floor(4 × 0.75) = 3) and the budget key pre-exists all day, while
  // THIS trip rides budgetMod-1.0 weather.
  const stormBakedDay = (over = {}) => ({
    travelMode: 'traveling',
    travelPace: 'normal',
    forcedMarchHours: 0,
    dailyBudget: 3,
    accruedCost: 3,
    dayExhausted: true,
    ...over,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
  });

  it('FM on a storm-baked day under budgetMod-1.0 weather lands floor(3×5/6)=2 — a value DISTINCT from the stored 3, so the write cannot dedupe', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      initialTravelState: stormBakedDay(),
    }));
    expect(result.current.dailyBudget).toBe(3);

    let returned;
    act(() => { returned = result.current.forcedMarch(); });

    expect(returned).toBe(true);
    expect(result.current.forcedMarchHours).toBe(1);
    // The exact live-witnessed failure: old code wrote
    // floor(4 × 1.0 × 5/6) = 3 — same as the stored byte → zero POST,
    // un-penalized 3. The fix penalizes the DAY's budget: floor(3 × 5/6) = 2.
    expect(result.current.dailyBudget).toBe(2);
    // FM's budget write carries a value DISTINCT from the byte the day rides
    // (3) — so the real (deduping) setRuntimeValue lane must POST, never
    // silently swallow the penalty. (Mount-time resume adopts the stored 3
    // first; the FM press is the last write.)
    const budgetWrites = setRuntimeValue.mock.calls.filter(
      ([key, prop]) => key === 'campaign' && prop === 'travel-dailyBudget');
    expect(budgetWrites.at(-1)[2]).toBe(2);
    expect(new Set(budgetWrites.map(([, , v]) => v))).toEqual(new Set([3, 2]));
    expect(result.current.lastMessage).toContain('Daily budget reduced from 3 to 2 hexes');
  });

  it('second FM stacks off the day budget again (2 → floor(2×5/6)=1), never re-bases from the current weather (old law re-derived floor(4×(5/6)²)=2 and collided)', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-day-budget-2',
      initialTravelState: stormBakedDay({ forcedMarchHours: 1, dailyBudget: 2, accruedCost: 2 }),
    }));

    act(() => { result.current.forcedMarch(); });

    expect(result.current.forcedMarchHours).toBe(2);
    expect(result.current.dailyBudget).toBe(1);
    expect(result.current.lastMessage).toContain('Daily budget reduced from 2 to 1 hex.');
  });

  it('FM refuses (returns false, zero exhaustion writes) when the day budget is already 0 — the one value the 5/6 step cannot reduce', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-day-budget-0',
      initialTravelState: stormBakedDay({ forcedMarchHours: 3, dailyBudget: 0, accruedCost: 0 }),
    }));

    let returned;
    act(() => { returned = result.current.forcedMarch(); });

    expect(returned).toBe(false);
    expect(result.current.forcedMarchHours).toBe(3);
    expect(result.current.dailyBudget).toBe(0);
    expect(setRuntimeValue.mock.calls.filter(([, prop]) => prop === 'exhaustionLevel')).toHaveLength(0);
    expect(result.current.lastMessage).toBe('Cannot forced march — the day\'s travel budget is already spent to zero.');
  });

  it('FM with no baked budget yet (lazy default) penalizes the resolved base, not the getter function', () => {
    // No initialTravelState.dailyBudget → resolveInitialTravelState parks the
    // lazy getter on the INIT object; the synced value is numeric at mount
    // (React's useState unwraps the function default) and the adoption effect
    // resolves the init copy — so the FM arithmetic reads a number (B7-A #47
    // trace removed the former function-defense here).
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-day-budget-lazy',
      initialTravelState: { travelMode: 'traveling', accruedCost: 4, dayExhausted: true },
    }));

    act(() => { result.current.forcedMarch(); });

    expect(result.current.dailyBudget).toBe(3); // floor(4 × 5/6)
    expect(Number.isInteger(result.current.dailyBudget)).toBe(true);
  });
});
