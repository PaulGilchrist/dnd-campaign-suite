// @maintained-by-ai 2026-12-05
/*
 * useTravelManagement — quiet arming + deferred resets (improve 2026-12-05
 * run-AY backlog). The Travel-mode toolbar press used to POST six change-data
 * keys at once — travel-mode:'planning' plus FOUR preemptive null/[] resets
 * (travel-destination/-path/-pathIndex/-travel-lastMessage) and the
 * travel-started-by claim — before any destination existed, fanning six SSE
 * frames across every mounted board.
 *
 * Pinned contract (owner ruling Paul, this run):
 * - startPlanning issues EXACTLY ONE campaign-bucket write containing only
 *   REAL state: travel-mode 'planning' + this tab's { token, label } proposer
 *   stamp (+ the day-pool travel-dailyBudget fold when the key is absent,
 *   improve 2026-12-05 run-BA — arm-budget.test.js owns that leg). No
 *   null/[] resets, no setRuntimeValue per-key writes;
 * - the deferred resets land at the plan commit: setDestinationAndPath writes
 *   the full route in ONE batched write with real values (destination/path/
 *   pathIndex) + the honest lastMessage retire + mode planning;
 * - cancelTravel still fully retires the trip (one batched exit write: mode
 *   inactive + prose null + owner released, with the route trio removed by
 *   arrival's DELETE lane — pinned in useTravelManagement.quiet-cancel.test.js);
 * - advanceOneHex right after a plan commit works OFF THE LOCAL REFS (no
 *   waiting on the echo) — the Advance seam stays unregressed;
 * - proposedBy surfaces the stored stamp's label for the panel attribution.
 *
 * Same rig as useTravelManagement.trip-owner.test.js (module-level store
 * stand-ins; travelSession.js REAL, so the stamp bytes are genuine).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { tripOwnerStamp, TRIP_OWNER_KEY, TRIP_ARRIVAL_MESSAGE } from '../../services/maps/travelSession.js';

vi.mock('../../services/campaign/travelService.js', () => ({
  calculatePath: vi.fn(() => [{ q: 0, r: 0 }, { q: 1, r: 0 }]),
  getDailyHexBudget: vi.fn(() => 6),
  getHexMoveCostWithRoad: vi.fn(() => 1),
  HORSEBACK_SPEED_MULTIPLIER: 2,
  TRAVEL_PACES: [
    { id: 'slow', name: 'Slow' },
    { id: 'normal', name: 'Normal' },
    { id: 'fast', name: 'Fast' },
  ],
  EXHAUSTION_LEVELS: 6,
  applyExhaustionSpeedPenaltyToBudget: vi.fn((budget) => budget),
  getExhaustionMultiplierPercent: vi.fn((hours) => Math.round(Math.pow(5 / 6, hours) * 100)),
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

const { getStore, setRuntimeValue, setRuntimeObject } = await import('../runtime/useRuntimeState.js');
const { calculatePath } = await import('../../services/campaign/travelService.js');

const RESET_KEYS = [
  'travel-destination',
  'travel-path',
  'travel-pathIndex',
  'travel-lastMessage',
];

const baseArgs = (overrides = {}) => ({
  hexCols: 10,
  hexRows: 10,
  terrain: { '1,0': 'plains', '2,0': 'plains' },
  partyPosition: { q: 0, r: 0 },
  onPartyMove: vi.fn(),
  weather: null,
  monsters: [],
  playerLevels: [1],
  roads: [],
  characters: [{ name: 'Hero' }],
  campaignName: 'test-campaign',
  ...overrides,
});

describe('useTravelManagement — quiet arming + deferred plan-commit resets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('arming issues exactly ONE batched campaign write of real state only', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });

    // One bucket write…
    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    const [who, properties, campaign] = setRuntimeObject.mock.calls[0];
    expect(who).toBe('campaign');
    expect(campaign).toBe('test-campaign');
    // …carrying ONLY the mode + the proposer identity + the day-pool budget
    // fold (improve 2026-12-05 run-BA: budget key absent ⇒ it rides the arm
    // batch; useTravelManagement.arm-budget.test.js owns the value law).
    expect(Object.keys(properties).sort()).toEqual(
      ['travel-dailyBudget', 'travel-mode', TRIP_OWNER_KEY].sort(),
    );
    expect(properties['travel-mode']).toBe('planning');
    expect(properties[TRIP_OWNER_KEY]).toEqual(tripOwnerStamp());
    expect(properties[TRIP_OWNER_KEY].label).toBe('GM'); // jsdom = localhost origin
    expect(properties['travel-dailyBudget']).toBe(6); // mocked base budget
    // …and ZERO per-key setRuntimeValue writes (no claim/reset storm).
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // The deferred reset keys are NEVER TOUCHED — not even parked on null:
    // arming adds no travel-destination/-path/-pathIndex/-lastMessage bytes.
    RESET_KEYS.forEach((key) => {
      expect(getStore('campaign').has(key)).toBe(false);
    });
    // The panel opens from the mode byte alone.
    expect(result.current.travelMode).toBe('planning');
    expect(result.current.isTravelActive).toBe(true);
    expect(result.current.destination).toBeNull();
    expect(result.current.path).toEqual([]);
  });

  it('arming after an arrival keeps the surviving arrival prose out of new writes (deferred, not re-POSTed)', () => {
    // Post-arrival store shape: trip keys removed, arrival sentence SURVIVES
    // by design (the observer echo notice reads it after the panel unmounts).
    const store = getStore('campaign');
    store.set('travel-mode', 'inactive');
    store.set('travel-lastMessage', TRIP_ARRIVAL_MESSAGE);

    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });

    // Exactly one write, no null reset of travel-lastMessage anywhere…
    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(setRuntimeObject.mock.calls[0][1]).not.toHaveProperty('travel-lastMessage');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // …the stale byte is retired at the plan commit instead.
    act(() => { result.current.setDestinationAndPath({ q: 1, r: 0 }); });
    const planProps = setRuntimeObject.mock.calls[1][1];
    expect(planProps['travel-lastMessage']).toBeNull();
    expect(store.get('travel-lastMessage')).toBeNull();
    expect(result.current.lastMessage).toBeNull();
  });

  it('the plan commit lands the full route in ONE batched write with real values', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    setRuntimeObject.mockClear();

    const to = { q: 1, r: 0 };
    act(() => { result.current.setDestinationAndPath(to); });

    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    const [who, properties] = setRuntimeObject.mock.calls[0];
    expect(who).toBe('campaign');
    expect(properties).toEqual({
      'travel-destination': to,
      'travel-path': [{ q: 0, r: 0 }, { q: 1, r: 0 }],
      'travel-pathIndex': 0,
      'travel-lastMessage': null,
      'travel-mode': 'planning',
    });
    // The write carries REAL route state, not preemptive resets:
    expect(properties['travel-destination']).not.toBeNull();
    expect(properties['travel-path'].length).toBeGreaterThan(0);
    expect(result.current.destination).toEqual(to);
    expect(result.current.path).toEqual([{ q: 0, r: 0 }, { q: 1, r: 0 }]);
    expect(result.current.pathIndex).toBe(0);
    // No stray per-key writes alongside the batch.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('advance right after a plan commit moves off the local refs (echo-independent, seam unregressed)', () => {
    calculatePath.mockReturnValue([{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }]);
    const args = baseArgs();
    const { result } = renderHook(() => useTravelManagement(args));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ q: 2, r: 0 }); });

    let res;
    act(() => { res = result.current.advanceOneHex(); });

    expect(res).toEqual({ moved: true });
    expect(args.onPartyMove).toHaveBeenCalledWith({ q: 1, r: 0 });
    expect(result.current.pathIndex).toBe(1);
    expect(result.current.travelMode).toBe('traveling');
  });

  it('cancel still fully retires the armed+planned state', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestinationAndPath({ q: 1, r: 0 }); });

    act(() => { result.current.cancelTravel(); });

    const store = getStore('campaign');
    expect(result.current.travelMode).toBe('inactive');
    expect(result.current.destination).toBeNull();
    expect(result.current.path).toEqual([]);
    expect(result.current.pathIndex).toBe(0);
    expect(result.current.lastMessage).toBeNull();
    expect(store.get('travel-destination')).toBeNull();
    expect(store.get('travel-path')).toEqual([]);
    expect(store.get(TRIP_OWNER_KEY)).toBeNull();
    // Quiet exit (improve 2026-12-05 run-AZ backlog): Cancel now CONVERGES
    // with arrival — the route trio leaves through the shared DELETE lane
    // (useTravelManagement.quiet-cancel.test.js owns the full census).
    const deleted = global.fetch.mock.calls
      .filter(([, init]) => init?.method === 'DELETE')
      .map(([url]) => decodeURIComponent(url));
    expect(deleted).toEqual([
      '/api/campaigns/test-campaign/travel-destination',
      '/api/campaigns/test-campaign/travel-path',
      '/api/campaigns/test-campaign/travel-pathIndex',
    ]);
  });

  it('proposedBy surfaces the stored stamp label so an auto-opened panel can attribute the press', () => {
    const store = getStore('campaign');
    store.set('travel-mode', 'planning');
    store.set(TRIP_OWNER_KEY, { token: 'foreign-tab-id', label: 'Client zz' });

    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    expect(result.current.proposedBy).toBe('Client zz');

    // Released / foreign-shape bytes attribute nothing.
    store.set(TRIP_OWNER_KEY, null);
    const clean = renderHook(() => useTravelManagement(baseArgs()));
    expect(clean.result.current.proposedBy).toBe('');
  });
});
