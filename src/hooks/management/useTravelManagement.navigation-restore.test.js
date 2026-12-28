// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:57:46
/*
 * useTravelManagement — trip survives view navigation (backlog 2026-10-26-E,
 * owner design decision: clicking away mid-trip stays FREE and must never
 * disturb the trip).
 *
 * Live seam: a sidebar click unmounts HexMap (App.jsx conditionally renders
 * the views) and re-clicking Maps remounts it. The runtime store is module-
 * level, so every travel-* key survives the excursion; the fresh hook instance
 * re-reads them through useSyncedState's mount-time store read, and the file
 * resume lane (initialTravelState from useMapLoader) must stay SILENT because
 * change-data is the authority (hasRuntimeValue guard).
 *
 * Pinned contract:
 * - unmounting mid-trip performs ZERO change-data writes on EITHER lane — the
 *   per-key setter (setRuntimeValue) AND the batched campaign-bucket lane
 *   (setRuntimeObject, the lane every trip-exit actually rides): no cancel,
 *   no key removal — leaving the map is not leaving the trip;
 * - remount restores destination/accruedCost/budget byte-identical (no new
 *   trip started, nothing cleared);
 * - a restore-only mount writes NOTHING on its own — no new trip, no resume
 *   publish (the deferred-publish and late-file-trip re-adoption lanes are
 *   owned by useTravelManagement.quiet-adopt-reconcile.test.js);
 * - a step from the restored state moves the party (the day's budget/accrual
 *   ride the module-level store the fresh instance reads).
 *
 * Lane map: publisher snapshot shapes are owned by useTravelManagement.
 * map-writeback.test.js; tool-sync reopen immunity by useTravelToolSync.
 * test.js; late file-trip non-re-adoption by quiet-adopt-reconcile.test.js;
 * this file owns the hook unmount→remount restore itself.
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

// Module-level stores/listeners stand in for the app's module-level runtime
// store: they OUTLIVE every renderHook instance, exactly like the real store
// outlives a HexMap unmount → sidebar excursion → remount.
var _stores;
var _listeners;

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  return {
    // Store-faithful read (the real getRuntimeValue reads the store and
    // returns null for absent keys) — a constant-null mock would mask any
    // store read this lane legitimately performs.
    getRuntimeValue: vi.fn((characterKey, propertyName) => {
      const store = _stores.get(characterKey);
      return store && store.has(propertyName) ? store.get(propertyName) : null;
    }),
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

const { setRuntimeValue, setRuntimeObject, getStore } = await import('../runtime/useRuntimeState.js');

const DEST = { col: 3, row: 0 };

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

// The silence census: every travel-* write on EITHER change-data lane — the
// per-key setter (setRuntimeValue) AND the batched campaign-bucket lane
// (setRuntimeObject), the lane cancelTravel/removeCompletedTripKeys ride.
const travelKeyWrites = () => [
  ...setRuntimeValue.mock.calls.filter(
    ([who, key]) => who === 'campaign' && String(key).startsWith('travel-'),
  ),
  ...setRuntimeObject.mock.calls.filter(
    ([who, object]) => who === 'campaign' && object
      && Object.keys(object).some((key) => String(key).startsWith('travel-')),
  ),
];

describe('useTravelManagement — trip survives view navigation (unmount → remount)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('restores the FULL trip after navigating away and back — zero writes on the excursion and restore, and a step continues from the restored state', () => {
    // ── Leg 1: plan + step on the map view ──
    const first = renderHook(() => useTravelManagement(baseArgs({ col: 0, row: 0 })));
    act(() => { first.result.current.startPlanning(); });   // bakes the day's budget
    act(() => { first.result.current.setDestination(DEST); });
    let res;
    act(() => { res = first.result.current.stepToHex({ col: 1, row: 0 }); });
    expect(res.moved).toBe(true);

    const before = {
      travelMode: first.result.current.travelMode,
      destination: first.result.current.destination,
      accruedCost: first.result.current.accruedCost,
      dailyBudget: first.result.current.dailyBudget,
    };
    expect(before).toEqual({ travelMode: 'traveling', destination: DEST, accruedCost: 1, dailyBudget: 6 });

    // ── Leg 2: sidebar click → HexMap unmounts. Leaving is NOT leaving the
    // trip: the unmount must write no travel key on either lane (no cancel,
    // no removals). ──
    setRuntimeValue.mockClear();
    setRuntimeObject.mockClear();
    first.unmount();
    expect(travelKeyWrites()).toEqual([]);

    // The store still carries every trip key (module-level store survives).
    const store = getStore('campaign');
    expect(store.get('travel-mode')).toBe('traveling');
    expect(store.get('travel-destination')).toEqual(DEST);
    expect(store.get('travel-accruedCost')).toBe(1);
    expect(store.get('travel-dailyBudget')).toBe(6);

    // ── Leg 3: Maps → open the hex map again. Fresh hook instance, party at
    // the stepped position. Cold mount reads the LIVE store bytes. ──
    setRuntimeValue.mockClear();
    setRuntimeObject.mockClear();
    const onTravelStateChange = vi.fn();
    const secondArgs = { ...baseArgs({ col: 1, row: 0 }), onTravelStateChange };
    const second = renderHook(() => useTravelManagement(secondArgs));

    // Panel state re-adopts EXACTLY: identical to pre-navigation values.
    expect(second.result.current.travelMode).toBe(before.travelMode);
    expect(second.result.current.destination).toEqual(before.destination);
    expect(second.result.current.accruedCost).toBe(before.accruedCost);
    expect(second.result.current.dailyBudget).toBe(before.dailyBudget);
    expect(second.result.current.isTravelActive).toBe(true);
    // The party's hex IS the position now (no path derivation).
    expect(second.result.current.currentPosition).toEqual({ col: 1, row: 0 });

    // Restore-only mount = ZERO change-data writes on either lane (no new
    // trip, no re-adoption, no cancel — the hasRuntimeValue authority guard).
    expect(travelKeyWrites()).toEqual([]);
    // …and ZERO map-file publishes even across a re-render: the resume
    // publish stays deferred until the file lane lands bytes or the user
    // acts, so the restored trip writes NOTHING on its own.
    second.rerender();
    expect(onTravelStateChange).not.toHaveBeenCalled();

    // ── Leg 4: step on the restored instance itself — the day's budget and
    // accrual ride the module-level store the fresh instance reads, so the
    // trip continues: the step charges onto the restored accrual (1 → 2). ──
    let res2;
    act(() => { res2 = second.result.current.stepToHex({ col: 2, row: 0 }); });
    expect(res2.moved).toBe(true);
    expect(secondArgs.onPartyMove).toHaveBeenCalledWith({ col: 2, row: 0 });
    expect(getStore('campaign').get('travel-accruedCost')).toBe(2);
    second.unmount();
  });
});
