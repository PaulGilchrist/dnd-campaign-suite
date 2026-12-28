// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:55:19
// Regression (bug-forced-march-budget-dedupe-zero-penalty): forcedMarch() must
// penalize THE DAY's stored travel-dailyBudget one ×5/6 floor step per press —
// never re-bake from the CURRENT weather's base. The old recompute
// floor(getDailyHexBudget(pace) × budgetMod(now-weather) × (5/6)^hours) could
// COLLIDE with the stored byte (witnessed live: storm-baked day budget 3 + a
// budgetMod-1.0 trip weather → floor(4×1.0×5/6)=3 == stored 3); the same-value
// write dedupes in useSyncedState, ZERO POST fired, the enforced budget stayed
// 3, and the panel advertised "Daily budget reduced to 83%" while 14 party
// members paid +1 exhaustionLevel for nothing. This suite uses the REAL
// budget-penalty formula (identity mocks cannot see the collision) and a
// storm-baked budget of 3 under a Cloudy (budgetMod 1.0) trip weather.
//
// Lane map (trimmed 2026-12-25): this file owns the FM day-budget PRESS law —
// each press steps the DAY's budget (collision + stacking in one sequential
// test) and the refusal-at-0 guard. Removed as duplicates of stronger pins:
// - lazy-default resolve (FM off an unbaked day reads a numeric budget):
//   useTravelManagement.test.js "adds exhaustion through the runtime store,
//   re-pays the budget, and tells the stored-budget story" — same lazy-getter
//   path with the real formula, stronger outcome (exact message + exhaustion
//   store writes + 6→5).
// - camp clears the FM debt / pace-press keeps it: forced-march-budget sibling.
// - FM clears the mount-flagged day: day-exhausted-init AC4 (+ map-writeback
//   publish lane).
// Audit 2026-12-28: both pins re-verified against all four FM-touching
// siblings — unique coverage confirmed, nothing to add or remove; the fast
// pace mock corrected to travelService ground truth (5, was 6).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  // Ground-truth values: floor(hexesPerHour × 8) from the real TRAVEL_PACES
  // (slow 1/3 → 2, normal 1/2 → 4, fast 2/3 → 5) — keep numerically honest
  // (audit 2026-12-28: was 6 for fast; inert here but a trap for future pins).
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
  // must stay numerically identical so budget pins below are ground truth.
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

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
  });

  it('each press steps THE DAY\'s stored budget one 5/6 floor (3→2→1) — never re-basing from the current weather', () => {
    // The witnessed collision state: the day's arm baked the budget under
    // Storm (floor(4 × 0.75) = 3) and the budget key pre-exists all day, while
    // THIS trip rides budgetMod-1.0 weather.
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      initialTravelState: {
        travelMode: 'traveling',
        travelPace: 'normal',
        forcedMarchHours: 0,
        dailyBudget: 3,
        accruedCost: 3,
        dayExhausted: true,
      },
    }));
    expect(result.current.dailyBudget).toBe(3);

    let first;
    act(() => { first = result.current.forcedMarch(); });

    expect(first).toBe(true);
    expect(result.current.forcedMarchHours).toBe(1);
    // The exact live-witnessed failure: the old current-weather recompute
    // wrote floor(4 × 1.0 × 5/6) = 3 — same as the stored byte, so the
    // identity-guarded write deduped, zero POST fired, and the enforced
    // budget stayed 3. Penalizing the DAY's budget lands floor(3 × 5/6) = 2 —
    // a value DISTINCT from the stored byte, so the write cannot dedupe.
    expect(result.current.dailyBudget).toBe(2);
    expect(result.current.lastMessage).toContain('Daily budget reduced from 3 to 2 hexes');

    let second;
    act(() => { second = result.current.forcedMarch(); });

    // Stacking law: the second press steps off the DAY's penalized budget
    // (floor(2 × 5/6) = 1) — the old re-derivation floor(4 × (5/6)²) = 2
    // would leave the budget un-shrunk; the singular copy matches the byte.
    expect(second).toBe(true);
    expect(result.current.forcedMarchHours).toBe(2);
    expect(result.current.dailyBudget).toBe(1);
    expect(result.current.lastMessage).toContain('Daily budget reduced from 2 to 1 hex.');
  });

  it('FM refuses (returns false, zero exhaustion writes) when the day budget is already 0 — the one value the 5/6 step cannot reduce', () => {
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      campaignName: 'test-campaign-fm-day-budget-0',
      initialTravelState: {
        travelMode: 'traveling',
        travelPace: 'normal',
        forcedMarchHours: 3,
        dailyBudget: 0,
        accruedCost: 0,
        dayExhausted: true,
      },
    }));

    let returned;
    act(() => { returned = result.current.forcedMarch(); });

    expect(returned).toBe(false);
    expect(result.current.forcedMarchHours).toBe(3);
    expect(result.current.dailyBudget).toBe(0);
    expect(setRuntimeValue.mock.calls.filter(([, prop]) => prop === 'exhaustionLevel')).toHaveLength(0);
    expect(result.current.lastMessage).toBe('Cannot forced march — the day\'s travel budget is already spent to zero.');
  });
});