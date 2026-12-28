// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:52:53
/*
 * useTravelManagement — extreme-weather prompt copy (bug 2026-10-27-G).
 *
 * Live defect: the cost-null advance reject wrote "Extreme extreme makes
 * travel impossible. Camp and wait it out." — the template prepended a hard
 * "Extreme" to `weather.label?.toLowerCase()` while the production extreme
 * label IS "Extreme" (weatherService.js), doubling the word.
 *
 * Pinned contract:
 * - blocked step (weather.moveCostMod null) rejects honestly (no move, no
 *   accrual, no dayExhausted flag — the banner lane stays the budget lane)
 *   and writes the prompt off weather.label verbatim: the standard "Extreme"
 *   face is the bug-2026-10-27-G byte (no doubled word); the custom-label
 *   face keeps the hook prompt and the panel banner from drifting on the
 *   noun (backlog 2026-10-27-H — the panel half is pinned in
 *   TravelPanel.extreme-weather-camp.test.jsx);
 * - forceCamp from the blocked state re-derives the day budget off the NEW
 *   roll the panel camp row passes explicitly (EXTREME-baked 0 → CLOUDY 4).
 *   This is the ONLY pin where the override must beat BOTH failure modes —
 *   the stale closure weather and the stored blocked budget both land 0
 *   here, so only the override path reaches 4 (forced-march-budget.test.js
 *   delegates this seam here).
 *
 * Lane map: the camp affordance render is pinned by TravelPanel.extreme-
 * weather-camp.test.jsx; the extreme_weather log row + stale-message clear by
 * HexMap.extreme-weather.test.jsx; the arm-bake budget lane by
 * useTravelManagement.arm-budget.test.js; camp's flag/hours resets from a
 * dirty day by useTravelManagement.forced-march-budget.test.js.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  getDailyHexBudget: vi.fn(() => 4),
  // Base cost is never consulted under a null moveCostMod, but keep it real.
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

// shouldTriggerEvent is consumed by useTravelChallengeLanes (the hook's
// lanes sub-hook); generateRandomEvent was retired from the module graph.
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

const { getStore } = await import('../runtime/useRuntimeState.js');

// weatherService.js production "extreme" row verbatim.
const EXTREME = {
  condition: 'extreme',
  label: 'Extreme',
  icon: 'triangle-exclamation',
  moveCostMod: null,
  budgetMod: 0,
};
const CLOUDY = { label: 'Cloudy', moveCostMod: 1, budgetMod: 1 };

const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains', '2,0': 'plains' },
  partyPosition: { col: 0, row: 0 },
  onPartyMove: vi.fn(),
  weather: EXTREME,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign-extreme-copy',
  ...overrides,
});

describe('useTravelManagement — extreme-weather prompt copy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  // The prompt derives from weather.label: the standard "Extreme" face is the
  // bug-2026-10-27-G verbatim byte (the old template doubled the word); the
  // custom-label face is the hook half of the drift contract — a future
  // non-"Extreme" moveCostMod:null weather must not split the prompt noun
  // from the panel banner noun (TravelPanel.extreme-weather-camp.test.jsx).
  it.each([
    {
      case: 'standard Extreme label reads exactly once (bug 2026-10-27-G)',
      weather: EXTREME,
      copy: 'Extreme weather makes travel impossible. Camp and wait it out.',
    },
    {
      case: 'custom label surfaces verbatim (drift-proofing)',
      weather: { ...EXTREME, label: 'Blizzard' },
      copy: 'Blizzard weather makes travel impossible. Camp and wait it out.',
    },
  ])('blocked step — $case', ({ weather, copy }) => {
    const args = baseArgs({ weather });
    const { result } = renderHook(() => useTravelManagement(args));

    // The step's cost gate fires BEFORE the budget gate, so the weather
    // reject needs no armed day — moveCostMod null nulls every neighbor.
    let res;
    act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });

    expect(res).toEqual({ moved: false, reason: 'extreme_weather' });
    expect(result.current.lastMessage).toBe(copy);
    // Server-first: the prompt reaches every client through the synced lane.
    expect(getStore('campaign').get('travel-lastMessage')).toBe(copy);
    // Reject-honest: no move, no accrual, and the budget banner lane is NOT
    // flagged (dayExhausted stays the budget lane — the camp affordance here
    // keys off the weather itself, TravelPanel.extreme-weather-camp.test.jsx).
    expect(args.onPartyMove).not.toHaveBeenCalled();
    expect(result.current.accruedCost).toBe(0);
    expect(result.current.dayExhausted).toBe(false);
  });

  it('forceCamp from the blocked state re-derives the budget off the NEW roll (EXTREME 0 → CLOUDY 4)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    // The first press under the EXTREME closure bakes the blocked day:
    // floor(4 × budgetMod 0) = 0 (the bake lane itself is arm-budget's).
    act(() => { result.current.startPlanning(); });

    let rejected;
    act(() => { rejected = result.current.stepToHex({ col: 1, row: 0 }); });
    expect(rejected).toEqual({ moved: false, reason: 'extreme_weather' });
    expect(result.current.dailyBudget).toBe(0);

    // The panel camp row hands forceCamp the NEW day's roll explicitly.
    act(() => { result.current.forceCamp(CLOUDY); });

    // Ignoring the override (stale EXTREME closure) or keeping the stored
    // blocked budget both land 0 — only the override path reaches 4. The
    // store mirror is pinned too: the refreshed budget must reach every
    // client through the synced lane, not just this tab's hook state.
    expect(result.current.dailyBudget).toBe(4);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
  });
});