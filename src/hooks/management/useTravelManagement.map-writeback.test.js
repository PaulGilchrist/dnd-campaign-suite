// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:54:42
/*
 * useTravelManagement — map-file write-back publisher (improve 2026-10-26-D,
 * trimmed 2026-12-12, re-maintained 2026-12-25: 6 → 5 tests — the standalone
 * byte-identical-churn test consolidated into the mutation-discipline test;
 * the final isEqual guard stays independently pinned by
 * quiet-adopt-reconcile.test.js's quiet-resume settle lane).
 * Re-maintained 2026-12-28: 5 → 4 tests — the standalone quiet-idle-mount
 * test consolidated into the mutation-discipline test (its execution path is
 * a strict prefix; the zero-publish assertion now opens that test, and the
 * raw-seed silence claim is pinned explicitly).
 *
 * HEX-CRAWL REWORK (owner ruling 2026-12-27): the manual-step model shrank the
 * map-file travelState snapshot — path/pathIndex are GONE (the party steps hex
 * by hex under GM command, no path to persist), and ARRIVAL is gone (travel
 * ends only by closing the panel), so the ONLY trip exit is cancelTravel. The
 * publisher's contract is unchanged: every committed mutation publishes exactly
 * one snapshot with the exact buildTravelInit round-trip shape, identical-byte
 * churn never re-publishes, and a trip exit sheds the finished trip to null.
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
 * - the cancel trip exit clears the map file to null;
 * - a late-arriving file trip is adopted into a WORKING trip (the day's
 *   budget/accrual materialized into the store the step reads) exactly ONCE —
 *   later travelInit churn never re-adopts over live progress.
 * Lane map: change-data key writes are owned by useTravelManagement.test.js;
 * store-vs-file settle reconciliation + per-field adoption materialization +
 * quiet-resume silence by useTravelManagement.quiet-adopt-reconcile.test.js;
 * the never-adopt-over-live-keys authority guard and reload-resume seeding
 * by useTravelManagement.navigation-restore.test.js.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
  applyExhaustionSpeedPenaltyToBudget: vi.fn((budget, stacks) => (
    stacks <= 0 ? budget : Math.floor(Math.pow(5 / 6, stacks) * budget)
  )),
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

const { getDailyHexBudget, getHexMoveCost } = await import('../../services/campaign/travelService.js');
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

// Full-budget normal day under the mocks: cost 1/hex, budget 6. The snapshot
// shape is the post-rework buildPublishSnapshot (no path/pathIndex — the
// manual-step model retired them) PLUS R5's believedPosition (the arm stamps
// it; the flows below that skip the arm carry the null face).
const snapshot = (overrides = {}) => ({
  travelMode: 'planning',
  travelPace: 'normal',
  destination: null,
  accruedCost: 0,
  dailyBudget: 6,
  dayExhausted: false,
  forcedMarchHours: 0,
  believedPosition: null,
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
    // The cancel exit's completed-trip DELETEs ride fetch; the mock keeps the
    // suite offline (the disk-face CENSUS is quiet-cancel's lane).
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    getDailyHexBudget.mockReturnValue(6);
    getHexMoveCost.mockReturnValue(1);
    shouldTriggerEvent.mockReturnValue(false);
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('publishes NOTHING on a quiet mount, then planning and each advance exactly once with the exact snapshot shape — identical-byte churn adds nothing', () => {
    const { result, onTravelStateChange } = renderPublishing();
    // Quiet idle mount: zero publishes — the loader's dirty-gate baseline
    // stays byte-equal, so open+back emits zero PUTs.
    expect(onTravelStateChange).not.toHaveBeenCalled();

    // The step seam reads the day's budget from the STORE synchronously — bake
    // it (the arm lane) so the advance below can land. A raw store seed is NOT
    // a synced-state write, so it publishes nothing on its own.
    getStore('campaign').set('travel-dailyBudget', 6);
    expect(onTravelStateChange).not.toHaveBeenCalled();

    act(() => { result.current.setDestination({ col: 2, row: 0 }); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(1);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(snapshot({
      destination: { col: 2, row: 0 },
    }));

    // Same bytes, new array/object identities — exactly what an SSE echo
    // round-trip through the store produces. The isEqual guard against the
    // last-published snapshot must swallow it (quiet-adopt-reconcile pins the
    // same guard on the settle lane; this is the mutation-churn lane).
    act(() => {
      result.current.setDestination({ col: 2, row: 0 });
    });
    expect(onTravelStateChange).toHaveBeenCalledTimes(1);

    act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(2);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(snapshot({
      travelMode: 'traveling',
      destination: { col: 2, row: 0 },
      accruedCost: 1,
      believedPosition: { col: 1, row: 0 },
    }));
  });

  it('clears the map file to null on the cancel trip exit (arrival is GONE)', () => {
    const { result, onTravelStateChange } = renderPublishing();
    getStore('campaign').set('travel-dailyBudget', 6);
    act(() => { result.current.setDestination({ col: 2, row: 0 }); });
    act(() => { result.current.stepToHex({ col: 1, row: 0 }); });

    // Cancel exit: the completed-trip keys park on idle bytes, so
    // buildPublishSnapshot's null-gate fires — one null publish, nothing else.
    // (The manual-step model has ONE trip exit: closing the panel. Arrival —
    // the old second exit that walked a path to its final hex — is gone.)
    act(() => { result.current.cancelTravel(); });
    expect(onTravelStateChange).toHaveBeenCalledTimes(3);
    expect(onTravelStateChange).toHaveBeenLastCalledWith(null);
  });

  it('publishes the over-budget flag and the forced-march reset in the snapshot', () => {
    getDailyHexBudget.mockReturnValue(2);
    const { result, onTravelStateChange } = renderPublishing();
    act(() => { result.current.startPlanning(); });   // bakes the 2-hex day
    act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
    act(() => { result.current.stepToHex({ col: 2, row: 0 }); });   // spends the day's budget (2)
    // No legal move remains today, so the day flags — and the flag rides in
    // the published bytes: a reload resumes an exhausted day instead of
    // re-granting the budget. (The second step walks ON: the ring advances
    // with the believed position, so a re-press on the same hex is no longer
    // adjacent.)
    expect(onTravelStateChange).toHaveBeenLastCalledWith(expect.objectContaining({ dayExhausted: true }));

    // A rejected advance adds NO new bytes (the flag is already on the file).
    onTravelStateChange.mockClear();
    act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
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
    // The post-rework file-trip shape: no path/pathIndex bytes (the
    // manual-step model retired them).
    const trip = {
      travelMode: 'traveling', travelPace: 'normal', destination: { col: 16, row: 10 },
      accruedCost: 1.5, dailyBudget: 4, dayExhausted: false, forcedMarchHours: 0,
    };
    const { rerender, result } = renderHook(
      ({ t }) => useTravelManagement({ ...baseArgs, initialTravelState: t }),
      { initialProps: { t: null } },
    );

    rerender({ t: trip });

    // The adopted trip must be actionable: the step reads the day's budget
    // from the STORE, so adoption has to materialize it (live finding: without
    // this every post-resume step silently no-opped).
    let moveRes;
    act(() => { moveRes = result.current.stepToHex({ col: 1, row: 0 }); });
    expect(moveRes.moved).toBe(true);
    expect(getStore('campaign').get('travel-accruedCost')).toBe(2.5);

    // One-shot: further travelInit churn (an SSE echo carrying the file's
    // STALE bytes, new identity) never re-adopts — a re-adoption would
    // clobber live progress back to the file's accruedCost 1.5.
    setRuntimeValue.mockClear();
    rerender({ t: { ...trip } });
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(getStore('campaign').get('travel-accruedCost')).toBe(2.5);
  });
});