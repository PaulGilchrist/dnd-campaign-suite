// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/*
 * useTravelManagement — map-file write-back publisher (improve 2026-10-26-D,
 * trimmed 2026-12-12, re-maintained 2026-12-25: 6 → 5 tests — the standalone
 * byte-identical-churn test consolidated into the mutation-discipline test;
 * the final isEqual guard stays independently pinned by
 * quiet-adopt-reconcile.test.js's quiet-resume settle lane).
 *
 * The server-first refactor (4497e99ad) moved live travel state to the
 * change-data keys but dropped the old onTravelStateChange publisher, so the
 * map file's travelState stayed null all trip while buildTravelInit still
 * reads it back as the reload-resume source. These tests pin the restored
 * publisher contract:
 * - a quiet idle mount publishes NOTHING — the loader's dirty-gate baseline
 *   stays byte-equal, so open+back emits zero PUTs;
 * - every committed travel mutation publishes EXACTLY ONE snapshot with the
 *   exact buildTravelInit round-trip shape (null = no-trip), day-state flags
 *   included (over-budget flag, forced-march reset) so a reload resumes the
 *   same day economics — and value churn that produces identical bytes (SSE
 *   echoes re-rendering with new array identities) never re-publishes;
 * - BOTH trip exits (arrival, cancel) clear the map file to null;
 * - a late-arriving file trip is adopted into a WORKING trip (advance refs
 *   repopulated) exactly ONCE — later travelInit churn never re-adopts over
 *   live progress.
 * Lane map: change-data key writes are owned by useTravelManagement.test.js;
 * store-vs-file settle reconciliation + per-field adoption materialization +
 * quiet-resume silence by useTravelManagement.quiet-adopt-reconcile.test.js;
 * the never-adopt-over-live-keys authority guard and reload-resume ref
 * seeding by useTravelManagement.navigation-restore.test.js.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]),
  getDailyHexBudget: vi.fn(() => 6),
  getHexMoveCostWithRoad: vi.fn(() => 1),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  applyExhaustionSpeedPenaltyToBudget: vi.fn((budget, stacks) => (
    stacks <= 0 ? budget : Math.floor(Math.pow(5 / 6, stacks) * budget)
  )),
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
      if (!_stores.has(key)) {
        _stores.set(key, new Map());
      }
      return _stores.get(key);
    }),
    listeners: _listeners,
  };
});

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

const { calculatePath, getDailyHexBudget, getHexMoveCostWithRoad } = await import('../../services/campaign/travelService.js');
const { shouldTriggerEvent } = await import('../../services/campaign/randomEventService.js');
const { setRuntimeValue, getStore } = await import('../runtime/useRuntimeState.js');

const baseArgs = {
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
};

// Full-budget normal day under the mocks: cost 1/hex, budget 6.
const snapshot = (overrides = {}) => ({
  travelMode: 'planning',
  travelPace: 'normal',
  destination: null,
  path: [],
  pathIndex: 0,
  accruedCost: 0,
  dailyBudget: 6,
  dayExhausted: false,
  forcedMarchHours: 0,
  ...overrides,
});

const renderPublishing = (extraArgs = {}) => {
  const onTravelStateChange = vi.fn();
  const { result } = renderHook(() =>
    useTravelManagement({ ...baseArgs, ...extraArgs, onTravelStateChange })
  );
  return { result, onTravelStateChange };
};

describe('useTravelManagement — map-file write-back publisher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    calculatePath.mockReturnValue([{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }]);
    getDailyHexBudget.mockReturnValue(6);
    getHexMoveCostWithRoad.mockReturnValue(1);
    shouldTriggerEvent.mockReturnValue(false);
  });

  it('publishes NOTHING on a quiet idle mount', () => {
    const { onTravelStateChange } = renderPublishing();
    expect(onTravelStateChange).not.toHaveBeenCalled();
  });

  it('publishes planning and each advance exactly once with the exact snapshot shape — identical-byte churn adds nothing', () => {
    const { result, onTravelStateChange } = renderPublishing();

    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(1);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(snapshot({
      destination: { col: 2, row: 0 },
      path: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }],
    }));

    // Same bytes, new array/object identities — exactly what an SSE echo
    // round-trip through the store produces. The isEqual guard against the
    // last-published snapshot must swallow it (quiet-adopt-reconcile pins the
    // same guard on the settle lane; this is the mutation-churn lane).
    act(() => {
      result.current.setDestinationAndPath({ col: 2, row: 0 });
    });
    expect(onTravelStateChange).toHaveBeenCalledTimes(1);

    act(() => { result.current.advanceOneHex(); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(2);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(snapshot({
      travelMode: 'traveling',
      destination: { col: 2, row: 0 },
      path: [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }],
      pathIndex: 1,
      accruedCost: 1,
    }));
  });

  it('clears the map file to null on BOTH trip exits — cancel and arrival', () => {
    const { result, onTravelStateChange } = renderPublishing();
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
    act(() => { result.current.advanceOneHex(); });

    // Cancel exit: the completed-trip keys park on idle bytes, so
    // buildPublishSnapshot's null-gate fires — one null publish, nothing else.
    act(() => { result.current.cancelTravel(); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(3);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(null);

    // Arrival exit: a re-planned trip walked to its final hex sheds the
    // finished trip from the map file exactly like change-data does.
    onTravelStateChange.mockClear();
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
    act(() => { result.current.advanceOneHex(); });
    onTravelStateChange.mockClear();

    act(() => { result.current.advanceOneHex(); });   // final hex → arrived

    expect(onTravelStateChange).toHaveBeenCalledTimes(1);
    expect(onTravelStateChange).toHaveBeenCalledWith(null);
  });

  it('publishes the over-budget flag and the forced-march reset in the snapshot', () => {
    getDailyHexBudget.mockReturnValue(2);
    calculatePath.mockReturnValue([
      { col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }, { col: 3, row: 0 },
    ]);
    const { result, onTravelStateChange } = renderPublishing();
    act(() => { result.current.setDestinationAndPath({ col: 3, row: 0 }); });
    act(() => { result.current.advanceOneHex(); });
    act(() => { result.current.advanceOneHex(); });   // spends the day's budget (2)
    // No legal move remains today, so the day flags — and the flag rides in
    // the published bytes: a reload resumes an exhausted day instead of
    // re-granting the budget.
    expect(onTravelStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ dayExhausted: true }));

    // A rejected advance adds NO new bytes (the flag is already on the file).
    onTravelStateChange.mockClear();
    act(() => { result.current.advanceOneHex(); });
    expect(onTravelStateChange).not.toHaveBeenCalled();

    // Forced march resets the day — flag cleared, hours banked, accrual
    // zeroed — in exactly one publish carrying all three.
    act(() => { result.current.forcedMarch(); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(1);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(expect.objectContaining({
      dayExhausted: false,
      forcedMarchHours: 1,
      accruedCost: 0,
    }));
  });

  it('adopts a late file trip into a working trip and never re-adopts churn', () => {
    const trip = {
      travelMode: 'traveling', travelPace: 'normal', destination: { col: 16, row: 10 },
      path: [{ col: 20, row: 10 }, { col: 19, row: 10 }, { col: 18, row: 10 }, { col: 17, row: 10 }, { col: 16, row: 10 }],
      pathIndex: 2, accruedCost: 1.5, dailyBudget: 4, dayExhausted: false, forcedMarchHours: 0,
    };
    const { rerender, result } = renderHook(
      ({ t }) => useTravelManagement({ ...baseArgs, initialTravelState: t }),
      { initialProps: { t: null } },
    );

    rerender({ t: trip });

    // The adopted trip must be actionable: advanceOneHex reads the internal
    // refs, so adoption has to repopulate them (live finding: without
    // this every post-resume advance silently no-opped).
    let moveRes;
    act(() => { moveRes = result.current.advanceOneHex(); });
    expect(moveRes.moved).toBe(true);
    expect(getStore('campaign').get('travel-pathIndex')).toBe(3);

    // One-shot: further travelInit churn (an SSE echo carrying the file's
    // STALE bytes, new identity) never re-adopts — a re-adoption would
    // clobber live progress back to the file's pathIndex 2.
    setRuntimeValue.mockClear();
    rerender({ t: { ...trip } });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(getStore('campaign').get('travel-pathIndex')).toBe(3);
  });
});
