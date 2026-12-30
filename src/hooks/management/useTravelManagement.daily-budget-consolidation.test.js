// Last-write note 2026-12-29 (dailyBudget resolve-point consolidation pins —
// owner ruling "Fix #1": NEW file; behavior-neutral pins for the
// useTravelManagement.js consolidation that resolves init.dailyBudget once at
// the resolve point and retires the two typeof-function guards as provably
// dead (Class E verify-trace)).
/*
 * useTravelManagement — dailyBudget resolve-point consolidation
 * (owner ruling 2026-12-29, "Fix #1").
 *
 * resolveInitialTravelState now resolves the lazy face ONCE at the resolve
 * point (`lazyDailyBudget()` instead of parking it), so `init` is fully
 * NUMERIC for all four buildPublishSnapshot call sites (two raw-init: the
 * mount ref + the settle-seed; two synced-state: the mount-store snapshot +
 * the publisher effect) and the adoption effect — which retired the two
 * typeof-function guards (buildPublishSnapshot + the adoption setter) as
 * provably dead. The function face's ONLY in-code origin was that parked
 * sentinel (useTravelManagement.js lazyDailyBudget); JSON — the store/SSE/
 * map-file lanes — can never carry one.
 *
 * Pinned contract (behavior-neutral — every outcome byte-identical to the
 * parked-getter era, whose consumers resolved the face to the same pure
 * `getDailyHexBudget('normal')`):
 * - (a) valid data: the synced budget is a plain number with no
 *   initialTravelState (and stays one across re-renders — init re-derives
 *   every render), and a budget-less file trip materializes the base
 *   NUMERICALLY through the adoption lane (synced + store);
 * - (b) corrupt/non-numeric faces (string, function-typed, null — the
 *   unvalidated SSE travelState lane can deliver any JSON face) normalize to
 *   the base at the resolve point, exactly as the typeof-number check always
 *   did; numeric zero survives untouched (typeof check, never truthiness —
 *   no fabricated default);
 * - (c) the publish-gate baseline is unchanged: the async-arrival adoption
 *   publishes the file's own bytes EXACTLY ONCE with a JSON-round-trip-clean
 *   numeric budget (the isEqual/JSON.stringify face a function byte would
 *   corrupt), and the quiet-resume zero-PUT contract holds when the file
 *   trip omits the budget (the settle-seed's numeric face compares EQUAL to
 *   the store snapshot — a parked-function seed would have broken equality
 *   and fired a spurious reconciliation PUT).
 * Lane map: publisher snapshot shapes + mutation counts are owned by
 * map-writeback.test.js; store-vs-file settle variants by
 * quiet-adopt-reconcile.test.js; the numeric-input adoption census by
 * first-roll-budget.test.js; the lazy-value FM press by useTravelManagement
 * .test.js "adds exhaustion through the runtime store…". This file owns the
 * init-face NUMERICITY + corrupt-face-normalization pins.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';

// Real budget anchors (travelService.js): slow 2, normal 4, fast 5.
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

const { getStore } = await import('../runtime/useRuntimeState.js');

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
  campaignName: 'test-campaign-budget-init',
  ...overrides,
});

// STORM rides the sibling lane's canonical row (weather-budget-init's
// WEATHER_EFFECTS table): weather never touches the lazy base — the re-render
// below proves the face stays numeric across an init re-derivation.
const STORM = { condition: 'storm', label: 'Storm', icon: 'bolt', moveCostMod: 1.5, budgetMod: 0.75 };

// The LIVE store trip for the settle-seed pin — bytes the budget-less file
// face below must compare EQUAL against (quiet-resume zero-PUT contract).
// Budget 4 = the base the budget-less file face resolves to.
const seedStoreTrip = () => {
  const store = getStore('campaign');
  store.set('travel-mode', 'traveling');
  store.set('travel-pace', 'normal');
  store.set('travel-destination', { col: 17, row: 9 });
  store.set('travel-accruedCost', 1);
  store.set('travel-dailyBudget', 4);
  store.set('travel-dayExhausted', false);
  store.set('travel-forcedMarchHours', 0);
};

describe('useTravelManagement — dailyBudget resolve-point consolidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('(a) no initialTravelState — the synced budget is a plain number, and stays one across re-renders', () => {
    const { rerender, result } = renderHook(
      ({ w }) => useTravelManagement(baseArgs({ weather: w })),
      { initialProps: { w: null } },
    );
    expect(typeof result.current.dailyBudget).toBe('number');
    expect(result.current.dailyBudget).toBe(4); // base — the lazy face resolved eagerly

    // init re-derives from initialTravelState every render — the face stays numeric.
    act(() => { rerender({ w: STORM }); });
    expect(typeof result.current.dailyBudget).toBe('number');
    expect(result.current.dailyBudget).toBe(4);
  });

  it('(a) budget-less file trip — the adoption lane materializes the base NUMERICALLY (synced + store)', () => {
    const trip = {
      travelMode: 'traveling', travelPace: 'normal', destination: { col: 2, row: 0 },
      accruedCost: 1, dayExhausted: false, forcedMarchHours: 0,
    }; // NO dailyBudget face — the file/SSE budget-less shape
    const { result } = renderHook(() => useTravelManagement(baseArgs({ initialTravelState: trip })));

    expect(typeof result.current.dailyBudget).toBe('number');
    expect(result.current.dailyBudget).toBe(4);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
  });

  it.each([
    ['string face', '4'],
    ['function-typed face', () => 99],
    ['null face', null],
  ])('(b) corrupt face (%s) — the resolve point normalizes to the base, byte-identical to the parked-getter era', (_label, face) => {
    const trip = {
      travelMode: 'traveling', travelPace: 'normal', destination: { col: 2, row: 0 },
      accruedCost: 0, dayExhausted: false, forcedMarchHours: 0, dailyBudget: face,
    };
    const { result } = renderHook(() => useTravelManagement(baseArgs({ initialTravelState: trip })));

    // The input face NEVER propagates — the typeof-number check at the resolve
    // point replaced every non-number face then and now (the unvalidated SSE
    // travelState lane can deliver any JSON face; JSON itself cannot carry a
    // function, so the function face's only origin was the parked sentinel).
    expect(typeof result.current.dailyBudget).toBe('number');
    expect(result.current.dailyBudget).toBe(4);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(4);
  });

  it('(b) numeric zero survives — the typeof check, never truthiness (no fabricated default)', () => {
    const trip = {
      travelMode: 'traveling', travelPace: 'normal', destination: { col: 2, row: 0 },
      accruedCost: 0, dayExhausted: false, forcedMarchHours: 0, dailyBudget: 0,
    };
    const { result } = renderHook(() => useTravelManagement(baseArgs({ initialTravelState: trip })));

    expect(result.current.dailyBudget).toBe(0);
    expect(getStore('campaign').get('travel-dailyBudget')).toBe(0);
  });

  it('(c) async-arrival adoption publishes the file bytes EXACTLY ONCE — JSON-round-trip-clean numeric budget', () => {
    const onTravelStateChange = vi.fn();
    const { rerender } = renderHook(
      ({ t }) => useTravelManagement(baseArgs({ initialTravelState: t, onTravelStateChange })),
      { initialProps: { t: null } },
    );
    expect(onTravelStateChange).not.toHaveBeenCalled();

    // The document lands with a budget-less trip → adoption materializes the
    // base and the publisher re-confirms the file's own bytes once (the
    // loader already holds them — zero PUTs in production).
    act(() => {
      rerender({
        t: {
          travelMode: 'traveling', travelPace: 'normal', destination: { col: 17, row: 9 },
          accruedCost: 1.5, dayExhausted: false, forcedMarchHours: 0, believedPosition: null,
        },
      });
    });

    expect(onTravelStateChange).toHaveBeenCalledTimes(1);
    const published = onTravelStateChange.mock.calls[0][0];
    expect(typeof published.dailyBudget).toBe('number');
    expect(published.dailyBudget).toBe(4);
    // The publish gate's round-trip face: a function byte would break
    // JSON.stringify/isEqual equality — the snapshot must survive verbatim.
    expect(JSON.parse(JSON.stringify(published))).toEqual(published);
  });

  it('(c) quiet-resume zero-PUT holds when the file trip omits the budget — the settle-seed face is numeric-equal to the store snapshot', () => {
    seedStoreTrip(); // store carries budget 4 = the base the file face resolves to
    const onTravelStateChange = vi.fn();
    const { rerender } = renderHook(
      ({ t }) => useTravelManagement(baseArgs({ initialTravelState: t, onTravelStateChange })),
      { initialProps: { t: null } },
    );
    expect(onTravelStateChange).not.toHaveBeenCalled();

    // The budget-less file trip's RESOLVED bytes equal the store trip's — the
    // settle-seed (publishedTravelRef from init) compares EQUAL, so the
    // quiet-resume zero-PUT contract holds. A parked-function seed face would
    // have failed isEqual against the numeric store snapshot and fired a
    // spurious reconciliation PUT (the silent-corruption shape the
    // consolidation retires).
    act(() => {
      rerender({
        t: {
          travelMode: 'traveling', travelPace: 'normal', destination: { col: 17, row: 9 },
          accruedCost: 1, dayExhausted: false, forcedMarchHours: 0, believedPosition: null,
        },
      });
    });

    expect(onTravelStateChange).not.toHaveBeenCalled();
  });
});