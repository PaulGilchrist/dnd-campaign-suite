// @maintained-by-ai 2026-12-13
/*
 * useTravelManagement — the day-pool guard CYCLE across the arm/cancel seam
 * (improve 2026-12-13 trim; the fold itself is improve 2026-12-05 run-BA).
 *
 * Lane map after the trim: the fold's VALUE derivations live in the siblings —
 * roll-override math + the synthetic carry guard (first-roll-budget.test.js),
 * persisted-weather mount law + the pace/camp seams (weather-budget-init.test.
 * js), the arm batch census (quiet-arming.test.js). What NO sibling pins is the
 * cycle that makes the key-presence law real: the arm batch's OWN stamp is the
 * carry the next press skips — the hasRuntimeValue guard reads the store the
 * batch wrote, not a synthetic seed — and the day-pool key SURVIVES a trip
 * exit (quiet-cancel.test.js pins the route/prose/owner exit face only), so
 * the documented "same-day re-press after cancel" flow never re-derives the
 * budget (a spent day stays spent).
 *
 * Pinned contract (one flow, three seams):
 * - press #1, key absent → ONE batch of exactly [travel-mode, proposer stamp,
 *   travel-dailyBudget] with the REAL base 4 (no weather known), the store
 *   mirror holds it the same tick, ZERO per-key writes;
 * - cancelTravel → the budget key survives the exit untouched (day-state law);
 * - press #2 → the guard sees press #1's own stamp: the batch is exactly
 *   [travel-mode, proposer stamp] with NO budget byte, store and panel still
 *   read 4, still ZERO per-key writes.
 *
 * Same rig as useTravelManagement.quiet-arming.test.js (module-level store
 * stand-ins; travelSession.js REAL, so the stamp bytes are genuine).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { tripOwnerStamp, TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }]),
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

  it('press #1 stamps the budget into the batch, cancel keeps it, re-press skips the key (guard reads its own write)', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));

    // --- press #1: key absent → the fold rides the ONE arm batch.
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    const [, pressOne] = armWrites()[0];
    expect(Object.keys(pressOne).sort()).toEqual(
      ['travel-dailyBudget', 'travel-mode', TRIP_OWNER_KEY].sort(),
    );
    expect(pressOne['travel-mode']).toBe('planning');
    expect(pressOne[TRIP_OWNER_KEY]).toEqual(tripOwnerStamp());
    // Real base 4 (no weather known) — the same effectiveBudgetForPace byte
    // the pace/camp seams use; the store mirror holds it the same tick.
    expect(pressOne['travel-dailyBudget']).toBe(4);
    expect(budgetWrites()).toEqual([]);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.dailyBudget).toBe(4);

    // --- cancel: the day-pool key SURVIVES the trip exit (day-state law —
    // quiet-cancel pins the route/prose/owner face, not the budget).
    act(() => { result.current.cancelTravel(); });
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.dailyBudget).toBe(4);

    // --- press #2 (same day, after cancel): the guard sees press #1's own
    // stamp — the batch is the two-key record with NO budget byte, so a spent
    // day is never re-derived. (Mocks cleared: the cancel's parked idle-face
    // write must not pollute the re-press census.)
    setRuntimeObject.mockClear();
    setRuntimeValue.mockClear();
    act(() => { result.current.startPlanning(); });
    expect(armWrites()).toHaveLength(1);
    const [, pressTwo] = armWrites()[0];
    expect(Object.keys(pressTwo).sort()).toEqual(['travel-mode', TRIP_OWNER_KEY].sort());
    expect(pressTwo).not.toHaveProperty('travel-dailyBudget');
    expect(budgetWrites()).toEqual([]);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
    expect(result.current.dailyBudget).toBe(4);
  });
});
