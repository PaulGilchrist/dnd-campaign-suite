// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:18:13
/*
 * useTravelManagement — quiet arming + deferred resets (improve 2026-12-05
 * run-AY backlog; re-maintained 2026-12-25: 5 tests, trims — the plan-commit
 * test dropped its hook-face assertions (owned by useTravelManagement.test.js
 * "sets destination and path when path is non-empty"), and the cancel test
 * kept only its unique hook-face retirement (the store bytes + travelMode are
 * pinned in quiet-cancel.test.js);
 * re-maintained 2026-12-28: the surviving-prose test dropped its plan-commit
 * tail (the deferred reset's exact batch is owned by the plan-commit census
 * below), the arm test dropped the path-lane export-absence pins (the exports
 * are gone with the manual-step model — a no-legacy pin, not a behavior),
 * and the cancel-face test injects a surviving prose frame so its retirement
 * assertions are non-vacuous (lastMessage was null-by-default in that flow).
 * re-maintained 2026-12-29: 5 tests → 4 — the surviving-prose (KEY-PRESENT)
 * and plan-commit tests consolidated into ONE continuous arm→commit flow
 * (they are two phases of the same deferred-reset contract, and the flow now
 * also pins the retire landing on the store + panel faces); the arm census,
 * cancel-face, and proposedBy tests were verified non-duplicate against the
 * sibling ownership maps and kept.
 *
 * HEX-CRAWL REWORK (owner ruling 2026-12-27): the manual-step model retired
 * travel-path/travel-pathIndex — the deferred reset set is now just
 * travel-destination + travel-lastMessage, and the plan commit is
 * setDestination (advisor target, no path). Arrival is GONE, so the
 * "surviving arrival prose" face is migrated to a generic surviving-prose
 * fixture (the deferred lastMessage reset itself is unchanged — the source
 * documents it: the null stays DEFERRED to the plan commit).
 *
 * The Travel-mode toolbar press used to POST six change-data keys at once —
 * travel-mode:'planning' plus FOUR preemptive null/[] resets
 * (travel-destination/-path/-pathIndex/-travel-lastMessage) and the
 * travel-started-by claim — before any destination existed, fanning six SSE
 * frames across every mounted board.
 *
 * Pinned contract (owner ruling Paul, this run):
 * - startPlanning issues EXACTLY ONE campaign-bucket write containing only
 *   REAL state: travel-mode 'planning' + this tab's { token, label } proposer
 *   stamp (+ the day-pool travel-dailyBudget fold when the key is absent —
 *   this file owns the arm batch CENSUS; arm-budget.test.js owns the fold's
 *   value law and the guard cycle). No null/[] resets, no setRuntimeValue
 *   per-key writes;
 * - a surviving lastMessage prose is never re-POSTed or nulled by arming — it
 *   rides untouched until the plan commit retires it;
 * - the deferred resets land at the plan commit: setDestination writes the
 *   advisor target + the honest lastMessage retire + mode planning in ONE
 *   batched write;
 * - cancelTravel still fully retires the trip — this file owns the retirement
 *   FACE (hook + store bytes per quiet-cancel.test.js's ownership map); the
 *   exit CENSUS (one batched record, zero per-key POSTs, exactly the DELETE
 *   trio) is pinned in useTravelManagement.quiet-cancel.test.js;
 * - proposedBy surfaces the stored stamp's label for the panel attribution.
 *
 * Same rig as useTravelManagement.trip-owner.test.js (module-level store
 * stand-ins; travelSession.js REAL, so the stamp bytes are genuine).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement from './useTravelManagement.js';
import { tripOwnerStamp, TRIP_OWNER_KEY } from '../../services/maps/travelSession.js';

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

const RESET_KEYS = [
  'travel-destination',
  'travel-lastMessage',
];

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

describe('useTravelManagement — quiet arming + deferred plan-commit resets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    global.fetch = vi.fn(async (url) => ({
      ok: true,
      // A clean empty ledger for the rations stash lane (owner report
      // 2026-12-28) — the arm census below runs the loaded-stash path.
      json: async () => (String(url).includes('/inventory')
        ? { inventory: { currency: {}, items: [] } }
        : {}),
    }));
  });

  afterEach(() => {
    delete global.fetch;
  });

  it('arming issues exactly ONE batched campaign write of real state only', async () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    // The mount inventory fetch lands a microtask after render — flush it so
    // the arm consolidates from the LOADED stash (the established warm-up
    // idiom; the seed's value law lives in useTravelManagement.test.js).
    await act(async () => { await Promise.resolve(); });
    act(() => { result.current.startPlanning(); });

    // One bucket write…
    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    const [who, properties, campaign] = setRuntimeObject.mock.calls[0];
    expect(who).toBe('campaign');
    expect(campaign).toBe('test-campaign');
    // …carrying ONLY the mode + the proposer identity + the day-pool budget
    // fold (improve 2026-12-05 run-BA: budget key absent ⇒ it rides the arm
    // batch; useTravelManagement.arm-budget.test.js owns the value law) + the
    // believed-position stamp (R5) + the rations consolidation seed (R8 +
    // owner report 2026-12-28 — EVERY arm re-consolidates the pool from the
    // carried bags + the party stash; the value law lives in
    // useTravelManagement.test.js).
    expect(Object.keys(properties).sort()).toEqual(
      ['travel-believedPosition', 'travel-dailyBudget', 'travel-mode', 'travel-partyRations', TRIP_OWNER_KEY].sort(),
    );
    expect(properties['travel-mode']).toBe('planning');
    expect(properties[TRIP_OWNER_KEY]).toEqual(tripOwnerStamp());
    expect(properties[TRIP_OWNER_KEY].label).toBe('GM'); // jsdom = localhost origin
    expect(properties['travel-dailyBudget']).toBe(6); // mocked base budget
    expect(properties['travel-partyRations']).toBe(0); // no carried rations, empty stash
    // …and ZERO per-key setRuntimeValue writes (no claim/reset storm).
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // The deferred reset keys are NEVER TOUCHED — not even parked on null:
    // arming adds no travel-destination/-lastMessage bytes.
    RESET_KEYS.forEach((key) => {
      expect(getStore('campaign').has(key)).toBe(false);
    });
    // The panel opens from the mode byte alone.
    expect(result.current.travelMode).toBe('planning');
    expect(result.current.isTravelActive).toBe(true);
    expect(result.current.destination).toBeNull();
  });

  it('a surviving lastMessage prose rides arming untouched, then the plan commit retires it in ONE batch', async () => {
    // One continuous flow over the deferred-reset contract's two phases:
    // (1) arming never re-POSTs or nulls a surviving prose — it rides until
    // the plan commit; (2) the plan commit lands the deferred null WITH the
    // real advisor target in ONE batched write. (The arm batch CENSUS on a
    // FRESH store — reset keys absent, not even parked on null — is the test
    // above; this one owns the KEY-PRESENT face.)
    const store = getStore('campaign');
    store.set('travel-mode', 'inactive');
    const SURVIVING_MESSAGE = '⚡ A travel event the panel header still shows';
    store.set('travel-lastMessage', SURVIVING_MESSAGE);

    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    await act(async () => { await Promise.resolve(); });
    act(() => { result.current.startPlanning(); });

    // Arming: exactly one write, the surviving prose is UNTOUCHED (neither
    // re-POSTed nor nulled) and the panel keeps showing it…
    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    expect(setRuntimeObject.mock.calls[0][1]).not.toHaveProperty('travel-lastMessage');
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(store.get('travel-lastMessage')).toBe(SURVIVING_MESSAGE);
    expect(result.current.lastMessage).toBe(SURVIVING_MESSAGE);

    // …until the plan commit, whose ONE batch carries the deferred resets
    // with the real advisor target + the honest prose retire. (The hook face
    // of the destination itself is pinned in useTravelManagement.test.js
    // "sets the destination and arms planning without generating any path".)
    setRuntimeObject.mockClear();
    const to = { col: 1, row: 0 };
    act(() => { result.current.setDestination(to); });

    expect(setRuntimeObject).toHaveBeenCalledTimes(1);
    const [who, properties] = setRuntimeObject.mock.calls[0];
    expect(who).toBe('campaign');
    expect(properties).toEqual({
      'travel-destination': to,
      'travel-lastMessage': null,
      'travel-mode': 'planning',
    });
    // No stray per-key writes alongside the batch.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    // The retire lands on the store + panel faces too — the prose is GONE
    // after the commit (it survived the arm, so this is a real transition).
    expect(store.get('travel-lastMessage')).toBeNull();
    expect(result.current.lastMessage).toBeNull();
  });

  it('cancel retires the armed+planned trip on the hook face too', async () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs()));
    await act(async () => { await Promise.resolve(); });
    act(() => { result.current.startPlanning(); });
    act(() => { result.current.setDestination({ col: 1, row: 0 }); });

    // A prose frame lands after the plan (the event lane's real write face —
    // a skipSync batch record that fires the store listeners, exactly like a
    // cross-tab SSE echo), so the panel header shows live prose at exit time
    // and the retirement assertions below cannot pass vacuously.
    const LIVE_PROSE = '⚡ The road ahead forks in two';
    act(() => { setRuntimeObject('campaign', { 'travel-lastMessage': LIVE_PROSE }, 'test-campaign', true); });
    expect(result.current.destination).toEqual({ col: 1, row: 0 });
    expect(result.current.lastMessage).toBe(LIVE_PROSE);

    act(() => { result.current.cancelTravel(); });

    // The hook-face retirement of the deferred route keys + the live prose —
    // this file owns it per quiet-cancel.test.js's ownership map (that file
    // pins the exit CENSUS and the store bytes off the same setup).
    expect(result.current.destination).toBeNull();
    expect(result.current.lastMessage).toBeNull();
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
