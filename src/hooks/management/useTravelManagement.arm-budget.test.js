// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:48:33
/*
 * useTravelManagement — day-pool guard CYCLE across the arm/cancel seam
 * (re-maintained 2026-12-25: trimmed to the cycle's unique lane — the
 * press-#1 batch CENSUS and the budget VALUE law are owned by the siblings
 * named below, so this file no longer re-pins them; re-maintained
 * 2026-12-28: strengthened the re-press believed-position re-stamp with its
 * VALUE assertion and corrected the stale lane-map owners).
 *
 * The one flow NO sibling pins end-to-end: the documented "same-day re-press
 * after cancel." The arm batch's OWN budget stamp is the carry the next
 * press skips — hasRuntimeValue must read the store the batch wrote (not the
 * synthetic pre-seed weather-budget-init.test.js AC2 uses) — and the
 * day-pool key SURVIVES the trip exit, so a spent day is never re-derived.
 * quiet-cancel censuses the exit's WRITE face (batched mode/prose/owner +
 * the carried-key DELETEs); the budget's survival is pinned HERE as the
 * observable store/hook read.
 *
 * Lane map (sibling owners — do NOT re-pin here):
 * - arm batch CENSUS (one batch, exact key set, owner stamp, zero per-key
 *   writes): useTravelManagement.quiet-arming.test.js;
 * - budget VALUE law (weather modulation, arg precedence):
 *   useTravelManagement.first-roll-budget.test.js; the carried-key skip
 *   off a SYNTHETIC seed (reload-resume shape): weather-budget-init.test.js
 *   AC2 — this file's guard cycle is the same branch reached through the
 *   arm's OWN batch write surviving the cancel exit;
 * - cancel exit census (write face, carried-key DELETEs, idle-face park):
 *   useTravelManagement.quiet-cancel.test.js.
 *
 * Pinned contract (one flow, three seams):
 * - press #1 on a fresh store → the day's pool (base 4, no weather) lands
 *   in the store mirror the same tick;
 * - cancelTravel → the budget key survives the exit; the panel still reads it;
 * - press #2 → the guard sees press #1's own stamp: the batch is exactly
 *   [travel-mode, proposer stamp] with NO budget byte and ZERO per-key
 *   budget writes — store and panel still read 4 (a spent day stays spent).
 *
 * Same rig as useTravelManagement.first-roll-budget.test.js (module-level
 * store stand-ins; travelSession.js REAL, so the stamp bytes are genuine).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
// (Hex-crawl rework: calculatePath is GONE with the manual-step model; the
// road-cost lane is getHexMoveCost; generateRandomEvent was retired from the
// module graph — the fire lane's source is the pool picker.)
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
  campaignName: 'test-campaign',
  ...overrides,
});

const budgetWrites = () => setRuntimeValue.mock.calls.filter(
  ([who, key]) => who === 'campaign' && key === 'travel-dailyBudget',
);

const armWrites = () => setRuntimeObject.mock.calls.filter(
  ([who]) => who === 'campaign',
);

describe('useTravelManagement — day-pool guard cycle across the arm/cancel seam', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('same-day re-press after cancel: the arm batch\'s own budget stamp survives the exit and the guard skips re-deriving it', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));

    // --- press #1 on a fresh store: the fold rides the arm batch, so the
    // store mirror (the guard's read source) holds the day's pool — base 4,
    // no weather — the same tick. (The batch CENSUS and VALUE law are owned
    // by quiet-arming/first-roll-budget; this is the cycle's premise.)
    act(() => { result.current.startPlanning(); });
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);

    // --- cancel: the day-pool key SURVIVES the trip exit (day-state law —
    // quiet-cancel.test.js censuses the exit's write face; the budget's
    // survival is pinned here as the observable store/hook read).
    act(() => { result.current.cancelTravel(); });
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.dailyBudget).toBe(4);

    // --- press #2 (same day, after cancel): the guard sees press #1's OWN
    // batch write — the re-arm batch carries NO budget byte and ZERO per-key
    // budget writes, so a spent day is never re-derived. The believed position
    // DOES ride the re-arm (R5, Phase 2): the exit parked it on null, the
    // value-aware probe re-stamps it with the party's ACTUAL position — a new
    // march always re-orients (this is the only pin of that re-stamp's value;
    // quiet-cancel pins the exit's null park). (Mocks
    // cleared: the cancel's parked idle-face write must not pollute the
    // re-press census.)
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    const [, pressTwo] = armWrites()[0];
    expect(Object.keys(pressTwo).sort()).toEqual(['travel-believedPosition', 'travel-mode', TRIP_OWNER_KEY].sort());
    expect(pressTwo['travel-believedPosition']).toEqual({ col: 0, row: 0 });
    expect(budgetWrites()).toEqual([]);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.dailyBudget).toBe(4);
  });
});