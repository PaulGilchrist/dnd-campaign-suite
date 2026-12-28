// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:48:20
/*
 * useTravelManagement — cross-client shared-trip adoption keeps the day's
 * budget in lockstep with the SYNCED store (migrated 2026-12-27 for the
 * hex-crawl rework).
 *
 * THE OLD BUG CLASS IS DEAD: pre-rework this file pinned the advance refs
 * (pathRef/pathIndexRef) staying in lockstep with the SSE-echoed
 * travel-path/travel-pathIndex — a desync made Tab A's next advanceOneHex
 * REPLAY the already-traversed hex (phantom budget charge + duplicate log
 * row). The manual-step model (owner ruling R1) deleted the path lane
 * entirely: no path/pathIndex state, no advanceOneHex, no arrival, no refs
 * to backfill — replay is structurally impossible (the GM clicks the hex).
 * The old test 2 ("external path replacement is adopted") pinned exactly
 * that deleted state and is DELETED with it.
 *
 * THE SURVIVING LANE: an external (echo-simulated) charge composed by
 * another client lands in BOTH halves of the lockstep — the store listener
 * mirrors it into THIS hook's synced state (the adoption half), and the step
 * reads the STORE synchronously (same-tick arm+step contract), so each press
 * charges exactly ONE hex on top of the store byte, never a phantom replay of
 * a visitor's step. No sibling file simulates an external mid-trip store write.
 *
 * Lane map: mount/resume seeding is owned by navigation-restore.test.js,
 * the map-file adoption by map-writeback.test.js, cleared-key null echoes
 * by null-echo.test.js; this file owns the SSE-echo budget-lane.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  getDailyHexBudget: vi.fn(() => 6),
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

// Module-level store stand-in, same idiom as navigation-restore.test.js:
// writes notify the useSyncedState listeners exactly like the real store does
// when an SSE echo lands — that is the lane under test.
var _stores;
var _listeners;

function _valuesEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' && typeof b === 'string') return a === Number(b);
  if (typeof a === 'string' && typeof b === 'number') return Number(a) === Number(b);
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(k => _valuesEqual(a[k], b[k]));
  }
  return false;
}

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  function notify(characterKey) {
    const set = _listeners.get(characterKey);
    if (set) {
      set.forEach(fn => fn());
    }
  }
  return {
    getRuntimeValue: vi.fn(() => null),
    setRuntimeObject: vi.fn((characterKey, properties) => {
      if (!properties || typeof properties !== 'object') return;
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      const store = _stores.get(characterKey);
      Object.entries(properties).forEach(([k, v]) => store.set(k, v));
      notify(characterKey);
    }),
    hasRuntimeValue: vi.fn((characterKey, propertyName) => {
      const store = _stores.get(characterKey);
      return !!store && store.has(propertyName);
    }),
    // Echo-shaped setter: STORE WRITE always lands (valuesEqual only skips
    // the re-notify), matching useSyncedState's own short-circuit semantics.
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      const store = _stores.get(characterKey);
      const existing = store.get(propertyName);
      store.set(propertyName, value);
      if (_valuesEqual(existing, value)) return;
      notify(characterKey);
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

const { setRuntimeValue, getStore } = await import('../runtime/useRuntimeState.js');

const baseArgs = (partyPosition) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains', '2,0': 'plains', '3,0': 'plains' },
  partyPosition,
  onPartyMove: vi.fn(),
  weather: null,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign',
});

// Simulate the SSE echo of the OTHER client's write: the store lands the
// bytes and notifies; useSyncedState mirrors them into this hook's state.
const externalWrite = (key, value) => {
  act(() => { setRuntimeValue('campaign', key, value, 'test-campaign'); });
};

describe('useTravelManagement — cross-client echo adoption keeps the day budget in lockstep', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('an external accruedCost echo composes into the next steps: each press charges exactly ONE hex on top of the store byte — no phantom replay', () => {
    const args = baseArgs({ col: 0, row: 0 });
    const { result } = renderHook(() => useTravelManagement(args));
    act(() => { result.current.startPlanning(); });
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(6);

    // Tab B adopts the trip via the echo and steps one hex: server truth
    // becomes accruedCost 1 while Tab A sits idle.
    externalWrite('travel-accruedCost', 1);

    // ADOPTION half of the lockstep: the echoed byte lands in the SYNCED
    // store AND the listener mirrors it into this hook's state (the panel
    // and derived gates read the hook value). Without this pin the whole
    // listener path could be broken and the step lane (store-direct) would
    // still pass.
    expect(result.current.accruedCost).toBe(1);

    // Tab A steps: the step reads the STORE synchronously, so the charge
    // composes ON TOP of the visitor's byte (a stale synced value would
    // under-charge) — and moves ONCE, onto the hex the GM clicked.
    let res;
    act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });

    expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
    expect(args.onPartyMove).toHaveBeenCalledTimes(1);
    expect(args.onPartyMove).toHaveBeenCalledWith({ col: 1, row: 0 });
    expect(getStore('campaign').get('travel-accruedCost')).toBe(2);

    // The next press charges exactly one more hex on top — the whole-day
    // accounting never replays or resets an external step (the old phantom
    // fourth charge is structurally impossible without a path to walk). The
    // step walks ON (the ring advanced with the believed position — a re-
    // press on the same hex is no longer adjacent; production moves the
    // position prop through onPartyMove).
    let res2;
    act(() => { res2 = result.current.stepToHex({ col: 2, row: 0 }); });
    expect(res2).toEqual({ moved: true, actual: { col: 2, row: 0 } });
    expect(args.onPartyMove).toHaveBeenCalledTimes(2);
    expect(getStore('campaign').get('travel-accruedCost')).toBe(3);
  });
});