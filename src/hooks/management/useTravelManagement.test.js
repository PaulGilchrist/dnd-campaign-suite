// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:22:03
// Deterministic state-machine contract tests for useTravelManagement. All services
// and the runtime store are fully mocked, so this suite stays green across app churn
// unless the hook's own observable contract changes. THIS file owns the core travel
// state machine: mount defaults/resume, destination (advisor) guards, pace economics,
// STEP transitions (move / budget-reject / event-pause), day reset
// (camp — including the open-challenge hold), forced march, event lifecycle
// (resolve / reroll / enrich seams), and the max-EX display gate. Bug-lane siblings own the deep seams: trip-EXIT disk census
// (quiet-cancel / quiet-arming / travel-route), session phase, trip owner, map-file
// write-back, budget seeds / weather, combat-event prose, and null echoes.
//
// HEX-CRAWL REWORK (owner ruling 2026-12-27): the manual-step model replaced
// destination→path→advance with GM-stepped adjacent hexes — `advanceOneHex`
// is `stepToHex`, the path/pathIndex state and the arrival seam are GONE
// (travel ends only by closing the panel), and the step reads the day's
// budget/accrual from the STORE synchronously (a click can arm AND step in
// one tick). The one-hex floor (R3) lifts a positive budget smaller than the
// cheapest adjacent step to that cost.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelManagement, { countRationsForCharacter, countRationsInPartyItems } from './useTravelManagement.js';
import { offsetNeighbors } from '../../services/maps/hexMapUtils.js';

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

// Travel-events-expansion: the fire lane's event SOURCE is now the pool picker
// (pickTravelEvent), not generateRandomEvent. These core state-machine tests
// mock the picker to the SAME legacy fixture the generateRandomEvent mock
// returned (everything else in travelEventPool stays REAL — the lanes hook also
// reads routeArchetypeOf / eventModShiftValue / readEventModShift / the slot +
// instance builders from it). The dataLoader mock keeps the lanes hook's mount
// pool warm-up from fetching (the pools are irrelevant while the picker is
// mocked).
vi.mock('../../services/campaign/travelEventPool.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    pickTravelEvent: vi.fn(() => ({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false })),
  };
});

vi.mock('../../services/ui/dataLoader.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loadTravelEvents: vi.fn(() => Promise.resolve([])),
    // R8 (Phase 4): the forage row the camp seam opens when the rations pool
    // empties — mirrored from /data/travel-challenges.json (the shape the
    // shape-read accepts: two Survival approaches + the rations/exhaustion
    // effects).
    loadTravelChallenges: vi.fn(() => Promise.resolve([{
      id: 'wilderness-forage', title: 'Forage for the Party', description: 'The packs are empty.',
      kind: 'hazard', terrains: ['plains'],
      approaches: [
        { label: 'Read the country', ability: 'Survival', dc: 13, successText: 'Fed.', failureText: 'Hungry.' },
        { label: 'Set snares', ability: 'Survival', dc: 12, successText: 'Fed.', failureText: 'Hungry.' },
      ],
      successesNeeded: 1, failuresAllowed: 1,
      onSuccess: { effects: [{ kind: 'rations', perMember: true }, { kind: 'exhaustion', delta: -1 }] },
      onPartial: { effects: [] },
      onFail: { effects: [{ kind: 'exhaustion', delta: 1 }] },
    }])),
  };
});

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

// The dice lane is INJECTED in tests (the lost leg's roll is the seam's only
// random input): mocked per test, default high (a passing check) in beforeEach.
// rollDie rides the placed-encounter roll (R7's fourths dice) — a high default
// keeps a guarded step's placement firing deterministically.
vi.mock('../../services/dice/diceRoller.js', () => ({
  rollD20: vi.fn(() => 20),
  rollDie: vi.fn(() => 4),
}));

// sessionService's audit transport. The hook stays REAL through sessionService
// (mid-route steps arm the travel phase, which POSTs an audit line); the
// phase-OWNERSHIP semantics are the session-phase/traveling-phase siblings'
// lane — here we only need the transport silent so the suite never fetches.
vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

function _valuesEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' && typeof b === 'string') return a === Number(b);
  if (typeof a === 'string' && typeof b === 'number') return Number(a) === b;
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(k => _valuesEqual(a[k], b[k]));
  }
  return false;
}

var _stores;
var _listeners;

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
      const store = _stores.get(characterKey);
      if (!store) return;
      const existing = store.get(propertyName);
      if (_valuesEqual(existing, value)) return;
      store.set(propertyName, value);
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

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

const { getDailyHexBudget, getHexMoveCost, applyExhaustionSpeedPenaltyToBudget } = await import('../../services/campaign/travelService.js');
const { shouldTriggerEvent } = await import('../../services/campaign/randomEventService.js');
const { pickTravelEvent } = await import('../../services/campaign/travelEventPool.js');
const { generateEncounterSuggestions } = await import('../../services/encounters/encounterGenerator.js');
const { getRuntimeValue, setRuntimeValue, getStore } = await import('../runtime/useRuntimeState.js');
const { hasSelfRestoration } = await import('../../services/combat/automation/automationService.js');
const { rollD20 } = await import('../../services/dice/diceRoller.js');

describe('useTravelManagement', () => {
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '1,0': 'plains', '2,0': 'plains' },
    partyPosition: { col: 0, row: 0 },
    onPartyMove: vi.fn(),
    weather: null,
    monsters: [],
    playerLevels: [1, 1, 1],
    roads: [],
    characters: [{ name: 'Hero' }],
    campaignName: 'test-campaign',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    // The trip-exit key removals DELETE through fetch; the mock keeps the
    // suite offline (the disk-face CENSUS itself is quiet-cancel's lane).
    // The inventory URL answers a clean empty ledger so the rations stash
    // lane (owner report 2026-12-28) loads without service-level noise —
    // ration-bearing stash fixtures override this per test.
    global.fetch = vi.fn(async (url) => ({
      ok: true,
      json: async () => (String(url).includes('/inventory')
        ? { inventory: { currency: {}, items: [] } }
        : {}),
    }));
    getDailyHexBudget.mockReturnValue(6);
    getHexMoveCost.mockReturnValue(1);
    applyExhaustionSpeedPenaltyToBudget.mockImplementation((b, stacks) => (
      stacks <= 0 ? b : Math.floor(Math.pow(5 / 6, stacks) * b)
    ));
    shouldTriggerEvent.mockReturnValue(false);
    pickTravelEvent.mockReturnValue({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false });
    generateEncounterSuggestions.mockReturnValue([]);
    getRuntimeValue.mockReturnValue(null);
    setRuntimeValue.mockReturnValue(undefined);
    hasSelfRestoration.mockReturnValue(false);
    rollD20.mockReturnValue(20);
  });

  afterEach(() => {
    delete global.fetch;
  });

  // The step fixture (owner ruling R1): arm the trip (startPlanning bakes the
  // day's budget into the STORE — the step reads it synchronously), then step
  // to an ADJACENT hex. Returns the stepToHex result so callers can assert the
  // return contract too. The party position prop never moves in these tests
  // (onPartyMove is a mock — the PARENT moves the marker), so every step may
  // target the same adjacent hex.
  function armAndStep(result, hex) {
    act(() => { result.current.startPlanning(); });
    let res;
    act(() => { res = result.current.stepToHex(hex); });
    return res;
  }

  // Shared setup for event tests: arm, trigger the event roll, step once.
  function stepIntoEvent(result) {
    act(() => { result.current.startPlanning(); });
    shouldTriggerEvent.mockReturnValue(true);
    let res;
    act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
    return res;
  }

  describe('initial state', () => {
    it('returns default values when no initialTravelState is provided', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      const s = result.current;

      expect(s.travelMode).toBe('inactive');
      expect(s.travelPace).toBe('normal');
      expect(s.destination).toBeNull();
      expect(s.accruedCost).toBe(0);
      expect(s.dailyBudget).toBe(6);
      expect(s.dayExhausted).toBe(false);
      expect(s.forcedMarchHours).toBe(0);
      expect(s.horseback).toBe(false);
      expect(s.boat).toBe(false);
      expect(s.isTravelActive).toBe(false);
      expect(s.pendingEvent).toBeNull();
      expect(s.lastMessage).toBeNull();
      // The party's hex IS the position now (no path derivation).
      expect(s.currentPosition).toEqual({ col: 0, row: 0 });
      expect(s.paceInfo).toEqual({ id: 'normal', name: 'Normal' });
      expect(s.eventFrequency).toBe('normal');
      expect(s.rerollsRemaining).toBe(3);
      expect(s.partyHasMaxExhaustion).toBe(false);
      // The path-lane exports are GONE with the manual-step model.
      expect(s.path).toBeUndefined();
      expect(s.pathIndex).toBeUndefined();
      expect(s.remainingSteps).toBeUndefined();
      expect(s.hexesRemaining).toBeUndefined();
    });

    it('restores full travel state from initialTravelState', () => {
      const { result } = renderHook(() =>
        useTravelManagement({
          ...baseArgs,
          initialTravelState: {
            travelMode: 'planning',
            travelPace: 'fast',
            destination: { col: 5, row: 5 },
            accruedCost: 3,
            dayExhausted: true,
            forcedMarchHours: 2,
          },
        })
      );

      expect(result.current.travelMode).toBe('planning');
      expect(result.current.travelPace).toBe('fast');
      expect(result.current.destination).toEqual({ col: 5, row: 5 });
      expect(result.current.accruedCost).toBe(3);
      expect(result.current.dayExhausted).toBe(true);
      expect(result.current.forcedMarchHours).toBe(2);
    });
  });

  describe('setDestination (the advisor target — no path)', () => {
    it('sets the destination and arms planning without generating any path', () => {
      const to = { col: 2, row: 0 };
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => {
        result.current.setDestination(to);
      });

      expect(result.current.destination).toEqual(to);
      expect(result.current.travelMode).toBe('planning');
    });

    it('does nothing when partyPosition is null', () => {
      const { result } = renderHook(() => useTravelManagement({ ...baseArgs, partyPosition: null }));
      // The party's hex IS the position (owner ruling R1 — no path
      // derivation): with no position there is no current position either.
      expect(result.current.currentPosition).toBeNull();
      act(() => {
        result.current.setDestination({ col: 2, row: 0 });
      });

      expect(result.current.destination).toBeNull();
    });
  });

  it('changePace moves to the new pace budget at the NEW pace and KEEPS the day penalties', () => {
    // Mount parked on a penalized day (FM hours 2, exhausted). Owner law
    // 2026-12-09: pace changes neither add nor clear the stacks — the bake is
    // the NEW pace base × (5/6)^hours through the shared primitive (fast 8 →
    // floor(8 × 25/36) = 5). Exhaustion-day flag still resets with the press;
    // only Camp clears the hours (the FM-day sibling suite pins that law).
    getDailyHexBudget.mockImplementation((pace) => (pace === 'fast' ? 8 : 6));
    const { result } = renderHook(() => useTravelManagement({
      ...baseArgs,
      initialTravelState: { dayExhausted: true, forcedMarchHours: 2 },
    }));
    act(() => {
      result.current.changePace('fast');
    });

    expect(getDailyHexBudget).toHaveBeenCalledWith('fast');
    expect(result.current.travelPace).toBe('fast');
    expect(result.current.dailyBudget).toBe(5);
    expect(result.current.dayExhausted).toBe(false);
    expect(result.current.forcedMarchHours).toBe(2);
  });

  describe('horseback / boat modes (R10)', () => {
    it('mounted steps accrue at 1/HORSEBACK_SPEED_MULTIPLIER of the footed cost', () => {
      // Family gap: every lane toggles economics around the multiplier; this
      // pins the only producer that applies it to step accrual — and the
      // mode setter's both-ways write along the way. The second step walks
      // BACK to the origin hex: the step ring advances with the BELIEVED
      // position (R5), so a re-press on the same hex is no longer adjacent —
      // production moves the position prop through onPartyMove, and the test
      // moves the march instead.
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      expect(result.current.horseback).toBe(false);
      act(() => { result.current.setHorseback(true); });
      expect(result.current.horseback).toBe(true);
      let res = armAndStep(result, { col: 1, row: 0 });

      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(result.current.accruedCost).toBe(0.5);

      // On foot the same base cost accrues in full.
      act(() => { result.current.setHorseback(false); });
      expect(result.current.horseback).toBe(false);
      act(() => { res = result.current.stepToHex({ col: 0, row: 0 }); });
      expect(res).toEqual({ moved: true, actual: { col: 0, row: 0 } });
      expect(result.current.accruedCost).toBe(1.5);
    });

    // R10 mutual exclusion (owner ruling 2026-12-27): "you cannot be on land
    // and on water at the same time" — the step seam clears the out-of-context
    // transport boolean and the result carries the flag ONLY when set (a plain
    // step keeps its flag-free shape — pinned above and by the stepToHex
    // describe). The log copy is HexMap's lane, not the seam's.
    it('stepping INTO water dismounts: the flag rides the result, the byte clears', () => {
      getHexMoveCost.mockImplementation((terrainType) => (terrainType === 'water' ? 4 : 1));
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        terrain: { '1,0': 'water', '2,0': 'plains' },
      }));
      act(() => { result.current.setHorseback(true); });
      const res = armAndStep(result, { col: 1, row: 0 });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 }, dismounted: true });
      expect(result.current.horseback).toBe(false);
      // The step charged the mounted rate (the mode at press time) — the
      // dismount is positional, the march was planned.
      expect(result.current.accruedCost).toBe(2);
    });

    it('stepping ONTO land beaches the boat: the flag rides the result, the byte clears', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.setBoat(true); });
      act(() => { result.current.startPlanning(); });
      let res;
      act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 }, beached: true });
      expect(result.current.boat).toBe(false);
    });

    // The other half of R10: water is the VESSEL'S valid context — the
    // exclusion only beaches a boat on LAND. A water step must never touch
    // the boat byte (a mutation that beaches on water would silently kill
    // boat mode's core use), and the unmounted footed rate stands (the
    // horseback divisor is mounted-only). The flag-free result shape is
    // already pinned by every plain step's exact equality.
    it('a water step ABOARD keeps the vessel — no flag rides and the byte stays set', () => {
      getHexMoveCost.mockImplementation((terrainType) => (terrainType === 'water' ? 4 : 1));
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        terrain: { '1,0': 'water', '2,0': 'plains' },
      }));
      act(() => { result.current.setBoat(true); });
      const res = armAndStep(result, { col: 1, row: 0 });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(result.current.boat).toBe(true);
      expect(result.current.accruedCost).toBe(4);
    });
  });

  // R11+R12 (owner rulings 2026-12-27): the pre-commit READ seams — the panel's
  // hover preview and the map's step-cost badges consume these, so the
  // economics live in ONE place. Same cost + one-hex-floor formula and the same
  // store-synchronous budget read as stepToHex; null / [] is an honest absence,
  // never a fabricated number (no-fallback law). Pure reads: zero writes.
  describe('step preview + cost badge read seams', () => {
    it('stepPreview answers the same economics the step seam charges — and flags over-budget without refusing', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      expect(result.current.stepPreview({ col: 1, row: 0 })).toEqual({
        cost: 1, effectiveBudget: 6, remaining: 6, exceeds: false,
      });
      // The preview INFORMS on a near-spent day without refusing it — the
      // store IS the step seam's authority (resolveStepDayBudget reads it
      // synchronously; useSyncedState writes through the same getStore().set()
      // lane). Burn the day down to 0.5 left:
      act(() => { getStore('campaign').set('travel-accruedCost', 5.5); });
      const over = result.current.stepPreview({ col: 1, row: 0 });
      expect(over.exceeds).toBe(true);
      expect(over.remaining).toBe(0.5);
      // Back to a fresh day: the charged step agrees byte-for-byte with the
      // previewed cost.
      act(() => { getStore('campaign').set('travel-accruedCost', 0); });
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.accruedCost).toBe(1);
    });

    it('stepPreview refuses honestly: no baked budget, non-adjacent, out of bounds, null', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      // Un-armed: no budget in the store → null (the seam never fabricates one).
      expect(result.current.stepPreview({ col: 1, row: 0 })).toBeNull();
      act(() => { result.current.startPlanning(); });
      expect(result.current.stepPreview({ col: 5, row: 5 })).toBeNull(); // non-adjacent
      expect(result.current.stepPreview({ col: 99, row: 0 })).toBeNull(); // out of bounds
      expect(result.current.stepPreview(null)).toBeNull();
    });

    it('stepCostEntries rings every in-bounds neighbour with the same cost', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      // Honest absence without a baked budget: never a fabricated badge.
      expect(result.current.stepCostEntries()).toEqual([]);
      act(() => { result.current.startPlanning(); });
      const entries = result.current.stepCostEntries();
      const expected = offsetNeighbors(0, 0)
        .filter(nb => nb.col >= 0 && nb.col < 10 && nb.row >= 0 && nb.row < 10);
      expect(entries).toHaveLength(expected.length);
      entries.forEach((entry) => {
        expect(entry.cost).toBe(1);
        expect(entry.exceeds).toBe(false);
        expect(expected).toContainEqual(entry.hex);
      });
    });
  });

  describe('stepToHex', () => {
    it('refuses a non-adjacent hex and a null hex without moving or charging', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      let res;
      act(() => { res = result.current.stepToHex({ col: 5, row: 5 }); });
      expect(res).toEqual({ moved: false });
      act(() => { res = result.current.stepToHex(null); });
      expect(res).toEqual({ moved: false });
      expect(result.current.accruedCost).toBe(0);
      expect(baseArgs.onPartyMove).not.toHaveBeenCalled();
    });

    it('steps one adjacent hex, calls onPartyMove with it, and accrues its cost', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      let res = armAndStep(result, { col: 1, row: 0 });

      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(result.current.accruedCost).toBe(1);
      expect(baseArgs.onPartyMove).toHaveBeenCalledWith({ col: 1, row: 0 });
      // The party is now MOVING — the mode producer arms traveling.
      expect(result.current.travelMode).toBe('traveling');
    });

    it('rejects a step over budget, flags the day, and moves nothing', () => {
      // The mount-time over-budget FLAG lane is day-exhausted-init's; here the
      // pin is the reject producer: message, reason, no accrual, no party move.
      // A zero budget is the forced-march-spent-to-zero shape (the adoption
      // lane materializes initialTravelState's budget into the store, and the
      // step reads the STORE synchronously).
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dailyBudget: 0 },
      }));
      act(() => { result.current.startPlanning(); });

      let res;
      act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });

      expect(res).toEqual({ moved: false, reason: 'day_exhausted' });
      expect(result.current.dayExhausted).toBe(true);
      expect(result.current.lastMessage).toContain('exhausted their travel budget');
      expect(result.current.accruedCost).toBe(0);
      expect(baseArgs.onPartyMove).not.toHaveBeenCalled();

      // And it keeps rejecting on the next press.
      act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
      expect(res).toEqual({ moved: false, reason: 'day_exhausted' });
    });

    it('ONE-HEX FLOOR (R3): a budget smaller than the cheapest step still affords ONE hex', () => {
      // Slow-pace shape: baked budget 2 < the cheapest adjacent cost 3 — the
      // effective budget lifts to 3, so the first step lands and the SECOND
      // rejects (the floor is one hex per day, not a free pass).
      getHexMoveCost.mockReturnValue(3);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dailyBudget: 2 },
      }));
      act(() => { result.current.startPlanning(); });

      let res;
      act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(result.current.accruedCost).toBe(3);

      // The second press walks BACK (the ring advanced with the believed
      // position — a re-press on the same hex is no longer adjacent).
      act(() => { res = result.current.stepToHex({ col: 0, row: 0 }); });
      expect(res).toEqual({ moved: false, reason: 'day_exhausted' });
    });

    it('refuses loudly with zero writes when the store carries no budget (anomaly guard)', () => {
      // No arm, no baked budget: the step refuses with a loud console.error —
      // never a fabricated budget (no-fallback law).
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      let res;
      act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
      expect(res).toEqual({ moved: false, reason: 'blocked' });
      expect(errSpy).toHaveBeenCalled();
      expect(baseArgs.onPartyMove).not.toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('step into an event moves, returns the event, and pauses the trip', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      const res = stepIntoEvent(result);

      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 }, event: { type: 'encounter', title: 'Random Event' } });
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.pendingEvent).toEqual({ type: 'encounter', title: 'Random Event' });
      expect(result.current.lastMessage).toContain('Random Event');
    });
  });

  // R5 lost lane (owner ruling 2026-12-27, Phase 2 spec item 8): the seam-side
  // composition of the pure travelLostService math — the water/road/river
  // exemptions, the loud roller-null refusal, drift-actual-vs-believed, and
  // the ring law (the next step rings the BELIEVED hex, never the drifted
  // actual one). rollD20 is mocked per test (the dice lane is injected, never
  // real here); the drift hexes are LITERALS from the seeded coin for these
  // step identities (ring 0,0 → intended 1,0 with accrued 0: RIGHT → 1,1).
  describe('stepToHex lost leg (R5)', () => {
    const withSurvival = (name, survivalBonus) => ({
      name,
      computedStats: {
        abilities: [
          { name: 'Wisdom', bonus: 1, skills: [{ name: 'Survival', bonus: survivalBonus }] },
        ],
      },
    });
    const tracker = [withSurvival('Tracker', 5)];

    it('a passing roll re-orients: actual = intended = believed, lost.pass rides', () => {
      rollD20.mockReturnValue(10); // 10 + 5 >= DC 2 (plains)
      const { result } = renderHook(() => useTravelManagement({ ...baseArgs, characters: tracker }));
      const res = armAndStep(result, { col: 1, row: 0 });
      expect(res).toEqual({
        moved: true,
        actual: { col: 1, row: 0 },
        lost: { who: 'Tracker', roll: 10, dc: 2, pass: true },
      });
      expect(result.current.believedPosition).toEqual({ col: 1, row: 0 });
      expect(baseArgs.onPartyMove).toHaveBeenCalledWith({ col: 1, row: 0 });
    });

    it('a failing roll drifts the ACTUAL hex while the believed stays on the intended', () => {
      rollD20.mockReturnValue(1); // 1 + 5 < DC 8 (swamp) — the check fails
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        characters: tracker,
        terrain: { '1,0': 'swamp' },
      }));
      const res = armAndStep(result, { col: 1, row: 0 });
      expect(res).toEqual({
        moved: true,
        actual: { col: 1, row: 1 },
        lost: { who: 'Tracker', roll: 1, dc: 8, pass: false, direction: 'right', driftedTo: { col: 1, row: 1 } },
      });
      expect(result.current.believedPosition).toEqual({ col: 1, row: 0 });
      expect(baseArgs.onPartyMove).toHaveBeenCalledWith({ col: 1, row: 1 });
      // The cost charged the INTENDED hex (the march planned; the deviation
      // is positional only).
      expect(result.current.accruedCost).toBe(1);
    });

    it('the ring law: after a drift the next step rings the BELIEVED hex, not the actual one', () => {
      rollD20.mockReturnValue(1); // fail → drift to (1,1); believed stays (1,0)
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        characters: tracker,
        terrain: { '1,0': 'swamp' },
      }));
      act(() => { result.current.startPlanning(); });
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.believedPosition).toEqual({ col: 1, row: 0 });

      // (2,1) is adjacent to the ACTUAL (1,1) but NOT to the believed (1,0):
      // a ring reading the actual face would accept it — the believed ring
      // refuses. (0,0) is adjacent to the believed and NOT to the actual.
      let res;
      act(() => { res = result.current.stepToHex({ col: 2, row: 1 }); });
      expect(res).toEqual({ moved: false });
      rollD20.mockReturnValue(20); // the re-orienting step passes cleanly
      act(() => { res = result.current.stepToHex({ col: 0, row: 0 }); });
      expect(res).toEqual({ moved: true, actual: { col: 0, row: 0 }, lost: { who: 'Tracker', roll: 20, dc: 2, pass: true } });
    });

    it('water rolls no check and road/river on either hex exempts the roll', () => {
      rollD20.mockReturnValue(1); // would fail every DC if a roll happened
      // Each leg mounts against a FRESH campaign store: the store is shared
      // per test (cleared in beforeEach, not between hooks), so a second hook
      // would inherit the first leg's believed stamp and refuse the same step
      // as non-adjacent — a vacuous pass (the same shared-store law the
      // pressure suite's freeze comment names). Clearing between legs makes
      // every exemption exercised by a REAL committed step, asserted on the
      // full result shape.
      const freshLeg = (args) => {
        _stores.clear();
        _listeners.clear();
        return renderHook(() => useTravelManagement(args));
      };

      let leg = freshLeg({
        ...baseArgs,
        characters: tracker,
        terrain: { '1,0': 'water' },
      });
      let res = armAndStep(leg.result, { col: 1, row: 0 });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(res.lost).toBeUndefined();

      leg = freshLeg({
        ...baseArgs,
        characters: tracker,
        roads: [{ hexes: ['1,0'] }],
      });
      res = armAndStep(leg.result, { col: 1, row: 0 });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(res.lost).toBeUndefined();

      leg = freshLeg({
        ...baseArgs,
        characters: tracker,
        rivers: ['0,0'],
      });
      res = armAndStep(leg.result, { col: 1, row: 0 });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(res.lost).toBeUndefined();
    });

    it('a party without a Survival holder skips the roll LOUDLY (never a fabricated +0)', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      const res = armAndStep(result, { col: 1, row: 0 });
      expect(res).toEqual({ moved: true, actual: { col: 1, row: 0 } });
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('no character carries a finite Survival modifier'));
      errSpy.mockRestore();
    });
  });

  // R6 pressure counter (owner ruling 2026-12-27, Phase 3): the quiet-hex
  // climb the frequency die rides — (quiet+1)/dieSize per quiet hex at the
  // pace rate, reset on any fired encounter or camp, frozen on a hex a placed
  // encounter guards (R7). The roll and the Events row read the SAME
  // breakdown, so these pins are the counter's half of that contract.
  describe('pressure counter (R6)', () => {
    it('a quiet step climbs the counter one face at the pace rate', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      expect(result.current.pressureCounter).toBe(0);
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.pressureCounter).toBe(1); // normal pace +1
      act(() => { result.current.stepToHex({ col: 0, row: 0 }); });
      expect(result.current.pressureCounter).toBe(2);
    });

    it('fast burns two faces per quiet hex; slow holds the opening face', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      act(() => { result.current.changePace('fast'); });
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.pressureCounter).toBe(2);
      act(() => { result.current.changePace('slow'); });
      act(() => { result.current.stepToHex({ col: 0, row: 0 }); });
      expect(result.current.pressureCounter).toBe(2); // the slow march holds it
    });

    it('camp resets the climb to the opening face', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      act(() => { result.current.stepToHex({ col: 0, row: 0 }); });
      expect(result.current.pressureCounter).toBe(2);
      act(() => { result.current.forceCamp(); });
      expect(result.current.pressureCounter).toBe(0);
    });

    it('a fired encounter resets the climb (the single fire lane pays the reset)', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.pressureCounter).toBe(1);
      shouldTriggerEvent.mockReturnValue(true);
      let res;
      act(() => { res = result.current.stepToHex({ col: 0, row: 0 }); });
      expect(res.event).toBeTruthy();
      expect(result.current.pressureCounter).toBe(0);
    });

    it('a placed encounter guarding the hex freezes the climb (R7)', () => {
      // The placement sits ADJACENT to the step target (3/4 guard): the placed
      // roll FAILS on the mocked d4 (4 > 3), so the hex ends quiet — and the
      // guard freezes the climb instead of advancing it. The CONTROL is the
      // climb test above (same quiet step, nothing placed → +1) — the freeze
      // cannot be a second hook in THIS test: the campaign store is shared per
      // test, so it would inherit this hook's believed stamp and refuse the
      // same step as non-adjacent.
      const guarded = renderHook(() => useTravelManagement({
        ...baseArgs,
        placedEncounters: [{ id: 'pe-1', encounterId: 'enc-1', col: 2, row: 0, repeat: false }],
      }));
      act(() => { guarded.result.current.startPlanning(); });
      act(() => { guarded.result.current.stepToHex({ col: 1, row: 0 }); });
      expect(guarded.result.current.pressureCounter).toBe(0); // frozen that hex
    });
  });

  // R7/R8 (owner rulings 2026-12-27, Phase 3/4): the fired placement rides the
  // step result + consumes its one-shot + resets the climb; camp consumes the
  // rations pool per PC and an emptied pool enforces the forage challenge.
  describe('rations + placed fire (R7/R8)', () => {
    // The count unit (owner ruling revised 2026-12-27 + owner report
    // 2026-12-28): the CARRIED lists (inventory.equipped + inventory.backpack
    // — the sheet's own lanes), counting the ×N quantity the sheet stacks in
    // inventory.itemMeta — the app's canonical quantity lane (the pre-fix
    // read of inventory[name] never matched a real char file, so every stack
    // counted as 1).
    it('counts what each player carries, from the carried lists + itemMeta quantity', () => {
      expect(countRationsForCharacter({
        name: 'A', computedStats: { inventory: { equipped: ['Ration', 'Ration'], backpack: [] } },
      })).toBe(2);
      expect(countRationsForCharacter({
        name: 'B', computedStats: { inventory: { equipped: ['Shortsword'], backpack: ['Ration'], itemMeta: { Ration: { quantity: 3 } } } },
      })).toBe(3);
      expect(countRationsForCharacter({
        name: 'C', computedStats: { inventory: { backpack: ['Ration (5)'], itemMeta: { Ration: { quantity: 5 } } } },
      })).toBe(5);
      // The itemMeta key matches case-insensitively (the PartyInventory idiom).
      expect(countRationsForCharacter({
        name: 'C2', computedStats: { inventory: { backpack: ['Ration'], itemMeta: { ration: { quantity: 4 } } } },
      })).toBe(4);
      // A ×1 stack (or no itemMeta entry) counts the single carried row.
      expect(countRationsForCharacter({
        name: 'C3', computedStats: { inventory: { backpack: ['Ration'], itemMeta: { Ration: { quantity: 1 } } } },
      })).toBe(1);
      expect(countRationsForCharacter({
        name: 'D', computedStats: { inventory: { equipped: ['Longsword'], backpack: ['Rope'] } },
      })).toBe(0);
      // The catalog reference (stats.equipment) counts NOTHING — only the
      // carried lists do (the live seed bug: counting the catalog seeded 1).
      expect(countRationsForCharacter({
        name: 'E', computedStats: { equipment: [{ name: 'Ration' }], inventory: {} },
      })).toBe(0);
      // Honest absence: no stats at all counts zero, never a fabricated bag.
      expect(countRationsForCharacter({ name: 'F' })).toBe(0);
      expect(countRationsForCharacter(null)).toBe(0);
    });

    // The stash unit (owner report 2026-12-28): the shared party ledger's
    // ration rows contribute their row quantity alongside the carried bags.
    it('counts the party stash\'s ration rows (countRationsInPartyItems)', () => {
      expect(countRationsInPartyItems([
        { name: 'Rations', quantity: 100 },
        { name: 'Torch', quantity: 10 },
        { name: 'ration, smoked', quantity: 3 },
      ])).toBe(103);
      expect(countRationsInPartyItems([])).toBe(0);
      // A row without a usable quantity is skipped LOUDLY, never guessed.
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(countRationsInPartyItems([{ name: 'Rations' }])).toBe(0);
      expect(errSpy).toHaveBeenCalled();
      errSpy.mockRestore();
    });

    it('EVERY arm re-consolidates the bags + the party stash into the pool (GM never sets it)', async () => {
      // The ration-bearing stash fixture: 100 rations in the shared ledger.
      global.fetch = vi.fn(async (url) => ({
        ok: true,
        json: async () => (String(url).includes('/inventory')
          ? { inventory: { currency: {}, items: [{ name: 'Rations', quantity: 100 }] } }
          : {}),
      }));
      const args = {
        ...baseArgs,
        characters: [
          { name: 'A', computedStats: { inventory: { equipped: ['Ration', 'Ration'], backpack: [] } } },
          { name: 'B', computedStats: { inventory: { equipped: [], backpack: ['Ration'], itemMeta: { Ration: { quantity: 3 } } } } },
          { name: 'C', computedStats: { inventory: { equipped: ['Longsword'], backpack: [] } } },
        ],
      };
      const { result, rerender } = renderHook(() => useTravelManagement(args));
      // The mount fetch lands the stash count a microtask after render —
      // flush it so the arm consolidates the FULL holdings (the established
      // warm-up idiom).
      await act(async () => { await Promise.resolve(); });
      act(() => { result.current.startPlanning(); });
      // 2 + 3 carried + 100 stash = 105.
      expect(result.current.partyRations).toBe(105);

      // Owner report 2026-12-28: the seed-once probe is DEAD — a LATER arm
      // re-consolidates CURRENT holdings. The changed bag list below (9
      // carried, 0 stash-side change) re-seeds to 109; the pool is a count
      // of the party's supply, never a sticky first-arm snapshot.
      act(() => { result.current.forceCamp(); });
      args.characters = [{ name: 'A', computedStats: { inventory: { backpack: new Array(9).fill('Ration') } } }];
      rerender(() => useTravelManagement(args));
      act(() => { result.current.startPlanning(); });
      expect(result.current.partyRations).toBe(109); // 9 carried + 100 stash
    });

    it('camp consumes 1 ration per PC (marching-order count)', () => {
      getStore('campaign').set('travel-partyRations', 5);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        marchingOrder: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      }));
      act(() => { result.current.forceCamp(); });
      expect(result.current.partyRations).toBe(2);
    });

    it('an emptied pool ENFORCES the forage challenge at camp (the modal lane opens)', async () => {
      getStore('campaign').set('travel-partyRations', 1);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        marchingOrder: [{ name: 'A' }],
      }));
      // The pool warm-up lands a microtask after mount — flush it so the camp
      // seam's openForageChallenge reads a warm pool.
      await act(async () => { await Promise.resolve(); });
      act(() => { result.current.forceCamp(); });
      expect(result.current.partyRations).toBe(0);
      expect(result.current.activeChallenge?.id).toBe('wilderness-forage');
    });

    it('a fired placement rides the step result, consumes its one-shot and resets the climb (R7)', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        placedEncounters: [{ id: 'pe-1', encounterId: 'enc-1', col: 1, row: 0, repeat: false }],
      }));
      act(() => { result.current.startPlanning(); });
      let res;
      act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
      expect(res.placed.id).toBe('pe-1');
      expect(res.actual).toEqual({ col: 1, row: 0 });
      expect(getStore('campaign').get('travel-consumedPlacements')).toContain('pe-1');
      expect(result.current.pressureCounter).toBe(0);
    });
  });

  describe('forceCamp', () => {
    it('resets the day (accruedCost, exhaustion, hours, rerolls) without flipping an inactive trip to planning', () => {
      // A SPENT reroll pool rides the store (initialTravelState carries no
      // rerolls field), so the camp reset below is a real 1 → 3 transition.
      // The mount carries NO travelMode → INACTIVE: the PAUSED-only mode
      // restore must leave an idle trip alone (absorbs the old standalone
      // inactive-camp guard test — same execution path as this one).
      getStore('campaign').set('travel-rerollsRemaining', 1);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { accruedCost: 5, dayExhausted: true, forcedMarchHours: 2 },
      }));
      expect(result.current.rerollsRemaining).toBe(1);

      act(() => { result.current.forceCamp(); });

      expect(result.current.accruedCost).toBe(0);
      expect(result.current.dayExhausted).toBe(false);
      expect(result.current.forcedMarchHours).toBe(0);
      expect(result.current.rerollsRemaining).toBe(3);
      expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
      expect(result.current.travelMode).toBe('inactive');
    });

    it('camping from a spawned event dismisses it and resumes planning', () => {
      // Real lane: step into an event (paused + pendingEvent live), then
      // camp — the day refresh doubles as the legacy-event dismissal. The
      // night watch (owner ask 2027-01-02) rolls at camp too: pin the
      // declined face here (the fire face has its own test below).
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      stepIntoEvent(result);
      shouldTriggerEvent.mockReturnValue(false);

      act(() => { result.current.forceCamp(); });

      expect(result.current.pendingEvent).toBeNull();
      expect(result.current.travelMode).toBe('planning');
      expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
    });

    it('camp refreshes the day but keeps an OPEN challenge parked (the adjudication waits)', () => {
      // Source contract (travel-events-expansion): an open challenge holds the
      // pause through the camp — camping refreshes the day, it does NOT
      // resolve the challenge. The mode restore stays reserved for the
      // no-challenge PAUSED face (the test above). Uncovered by any sibling:
      // the lanes tests mock the parent setters, this is the parent-side guard.
      pickTravelEvent.mockReturnValue({ instance: { type: 'challenge', id: 'storm', title: 'Storm' }, reskinned: false });
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });
      shouldTriggerEvent.mockReturnValue(true);
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.activeChallenge).toEqual({ type: 'challenge', id: 'storm', title: 'Storm' });

      let returned;
      act(() => { returned = result.current.forceCamp(); });

      // The day refreshes (the step's accrual clears)...
      expect(result.current.accruedCost).toBe(0);
      // ...but the open challenge keeps the pause — never auto-resolved.
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.activeChallenge).toEqual({ type: 'challenge', id: 'storm', title: 'Storm' });
      // The night watch (owner ask 2027-01-02) STANDS DOWN while the challenge
      // owns the table — one interrupt at a time (the roll refuses, fires
      // nothing, and the camp returns no event).
      expect(returned).toBeNull();
      expect(result.current.pendingEvent).toBeNull();
    });

    // ── The camp night watch (owner asks 2027-01-02) ──
    // The EXHAUSTION GATE (owner clarification): the roll fires ONLY when the
    // party camps an exhausted day ("chose camp instead of risking
    // exhaustion"). These tests arm that face via initialTravelState.
    it('camp rolls the night watch — a fired combat encounter parks the pendingEvent lane and returns the event', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dayExhausted: true },
      }));
      act(() => { result.current.startPlanning(); });
      // A quiet step climbs the pressure — the night watch reads the climb as
      // it stands at the camp seam, and the fire pays the R6 reset.
      act(() => { result.current.stepToHex({ col: 1, row: 0 }); });
      expect(result.current.pressureCounter).toBe(1);
      shouldTriggerEvent.mockReturnValue(true);
      pickTravelEvent.mockReturnValue({
        instance: { type: 'combat', id: 'plains-combat-wolves', title: 'Wolves at Camp', description: 'Eyes in the dark.' },
        reskinned: false,
      });

      let returned;
      act(() => { returned = result.current.forceCamp(); });

      // The fired encounter rides the EXISTING pendingEvent lane (the
      // EventDialog face — Accept spawns it exactly like a wander combat event).
      expect(returned).toEqual({ type: 'combat', id: 'plains-combat-wolves', title: 'Wolves at Camp', description: 'Eyes in the dark.' });
      expect(result.current.pendingEvent).toEqual(returned);
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.lastMessage).toBe('⚡ Wolves at Camp');
      // The ledger recorded the fire + the pressure climb reset was paid.
      expect(result.current.eventsUsed).toContain('plains-combat-wolves');
      expect(result.current.pressureCounter).toBe(0);
    });

    it('a HEALTHY-day camp rolls no night watch — the beat is the exhausted camp alone', () => {
      shouldTriggerEvent.mockReturnValue(true); // would fire if the watch ran
      pickTravelEvent.mockReturnValue({
        instance: { type: 'combat', id: 'plains-combat-wolves', title: 'Wolves at Camp', description: 'Eyes in the dark.' },
        reskinned: false,
      });
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.startPlanning(); });

      let returned;
      act(() => { returned = result.current.forceCamp(); });

      expect(returned).toBeNull();
      expect(result.current.pendingEvent).toBeNull();
      expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
      expect(pickTravelEvent).not.toHaveBeenCalled();
    });

    it('the night watch declining returns null and keeps the day-dawns message', () => {
      shouldTriggerEvent.mockReturnValue(false);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dayExhausted: true },
      }));
      act(() => { result.current.startPlanning(); });

      let returned;
      act(() => { returned = result.current.forceCamp(); });

      expect(returned).toBeNull();
      expect(result.current.pendingEvent).toBeNull();
      expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
    });

    it('the GM force arm lives on the camp modal, not the camp press — forceCamp takes no force flag', () => {
      // Owner clarification 2027-01-02: the roll is the app's suggestion; the
      // GM's force door rides the camp modal (forceCampNightWatch arms the
      // owed beat there). The camp press itself never carries a force flag.
      shouldTriggerEvent.mockReturnValue(false);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dayExhausted: true },
      }));
      act(() => { result.current.startPlanning(); });

      let returned;
      act(() => { returned = result.current.forceCamp(); });

      expect(returned).toBeNull();
      expect(result.current.lastMessage).toBe('A new day dawns. Travel budget refreshed.');
      expect(result.current.forceCampNightWatch).toBeTypeOf('function');
    });

    it('the ENFORCED forage challenge OWNS the camp — the watch rides the instance and fires when the foraging lands', async () => {
      getStore('campaign').set('travel-partyRations', 1);
      shouldTriggerEvent.mockReturnValue(true); // would fire if the watch rolled at camp
      pickTravelEvent.mockReturnValue({
        instance: { type: 'combat', id: 'plains-combat-wolves', title: 'Wolves at Camp', description: 'Eyes in the dark.' },
        reskinned: false,
      });
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dayExhausted: true },
        marchingOrder: [{ name: 'Hero' }],
      }));
      await act(async () => { await Promise.resolve(); });

      let returned;
      act(() => { returned = result.current.forceCamp(); });

      // The empty pool enforces the forage challenge (the modal lane opens)
      // and the IMMEDIATE watch stands down — the owed beat rides the instance
      // (the camp was exhausted) and fires when the adjudication lands.
      expect(result.current.partyRations).toBe(0);
      expect(result.current.activeChallenge?.id).toBe('wilderness-forage');
      expect(result.current.activeChallenge?.nightWatch).toBe(true);
      expect(result.current.activeChallenge?.terrain).toBe('plains');
      expect(returned).toBeNull();
      expect(result.current.pendingEvent).toBeNull();
      expect(pickTravelEvent).not.toHaveBeenCalled();

      // The foraging adjudication lands → the owed beat fires through the
      // pendingEvent lane (the encounter is a camp-night beat that takes place
      // after the foraging, when the party is sleeping).
      let resolved;
      act(() => { resolved = result.current.resolveChallenge('success'); });
      expect(resolved.nightEncounter).toMatchObject({ id: 'plains-combat-wolves' });
      expect(result.current.pendingEvent).toMatchObject({ id: 'plains-combat-wolves' });
    });
  });

  describe('forcedMarch', () => {
    it('adds exhaustion through the runtime store, re-pays the budget, and tells the stored-budget story', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));

      let returned;
      act(() => { returned = result.current.forcedMarch(); });

      expect(returned).toBe(true);
      expect(result.current.forcedMarchHours).toBe(1);
      expect(result.current.dayExhausted).toBe(false);
      expect(result.current.accruedCost).toBe(0);
      // Seam contract: exhaustion rides the runtime store per character
      // (the store is the only path to the character sheets).
      expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'exhaustionLevel', 1, 'test-campaign');
      // Budget-honesty (backlog 2026-12-08 BW): the message quotes the hex
      // numbers of the stored budget the press wrote (6 → floor(6×5/6)=5),
      // never a (5/6)^hours percent (budget math per-stack is the
      // forced-march-budget sibling's lane).
      expect(result.current.dailyBudget).toBe(5);
      expect(result.current.lastMessage).toBe(
        'Forced march — 1 exhaustion added to all party members. Daily budget reduced from 6 to 5 hexes.'
      );
    });

    it('returns false and shows the refusal when a character has max exhaustion', () => {
      getRuntimeValue.mockReturnValue(6);
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      let returned;
      act(() => { returned = result.current.forcedMarch(); });

      expect(returned).toBe(false);
      expect(result.current.lastMessage).toContain('Cannot forced march');
      expect(result.current.forcedMarchHours).toBe(0);
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Hero', 'exhaustionLevel', expect.anything(), expect.anything());
    });

    it('skips party members with self restoration', () => {
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        characters: [{ name: 'Paladin' }, { name: 'Fighter' }],
      }));
      hasSelfRestoration.mockImplementation((char) => char?.name === 'Paladin');

      let returned;
      act(() => { returned = result.current.forcedMarch(); });

      expect(returned).toBe(true);
      expect(setRuntimeValue).toHaveBeenCalledWith('Fighter', 'exhaustionLevel', 1, 'test-campaign');
      expect(setRuntimeValue).not.toHaveBeenCalledWith('Paladin', 'exhaustionLevel', expect.anything(), expect.anything());
    });
  });

  // The persisted travel-lastMessage header keeps showing the last FM press's
  // success copy even after the party hits max EX — while the FM button is
  // natively disabled. The hook's returned lastMessage swaps ONLY that copy
  // (prefix-matched) while maxed; every other message passes through. The
  // rows below are the swap truth table (max × message).
  describe('stale-march copy display gate (backlog 2026-10-30-AN)', () => {
    const SUCCESS_COPY = 'Forced march — 1 exhaustion added to all party members. Daily budget reduced from 1 to 0 hexes.';
    const REFUSAL_COPY = 'Cannot forced march — a party member has reached maximum exhaustion.';
    const CAMP_COPY = 'A new day dawns. Travel budget refreshed.';

    it.each([
      ['replaces the success copy with the refusal wording while a member is maxed', 6, SUCCESS_COPY, REFUSAL_COPY, true],
      ['passes the success copy through byte-identical below max (no regression)', 5, SUCCESS_COPY, SUCCESS_COPY, false],
      ['leaves unrelated messages untouched even at max (camp copy passes)', 6, CAMP_COPY, CAMP_COPY, true],
    ])('%s', (_label, level, message, expectedMessage, expectedMaxFlag) => {
      getRuntimeValue.mockImplementation((key, prop) =>
        (key === 'Hero' && prop === 'exhaustionLevel' ? level : null));
      getStore('campaign').set('travel-lastMessage', message);

      const { result } = renderHook(() => useTravelManagement(baseArgs));

      expect(result.current.partyHasMaxExhaustion).toBe(expectedMaxFlag);
      expect(result.current.lastMessage).toBe(expectedMessage);
    });
  });

  describe('event handling', () => {
    // accept/skip MODE-restore legs are owned by useTravelManagement.traveling-
    // phase.test.js (first-step + mid-route + accept census) and
    // combat-event-prose.test.js (acceptEvent's return bytes). The unowned
    // contract here is clearEvent's prose lane: resolving an event retires
    // BOTH the pending event and its header line.
    it('resolving an event clears the pending event and its header prose', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      stepIntoEvent(result);
      expect(result.current.lastMessage).toContain('Random Event');

      act(() => { result.current.skipEvent(); });

      expect(result.current.pendingEvent).toBeNull();
      expect(result.current.travelMode).toBe('planning');
      expect(result.current.lastMessage).toBeNull();
    });

    it('rerollEvent spends rerolls one per press, regenerates, and stops at zero', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      stepIntoEvent(result); // 1 generation from the step

      act(() => { result.current.rerollEvent(); });
      expect(result.current.rerollsRemaining).toBe(2);
      expect(result.current.pendingEvent).toEqual({ type: 'encounter', title: 'Random Event' });

      act(() => { result.current.rerollEvent(); });
      act(() => { result.current.rerollEvent(); });
      expect(result.current.rerollsRemaining).toBe(0);
      // 1 event from the step + 3 rerolls; a 4th reroll must not generate more.
      expect(pickTravelEvent).toHaveBeenCalledTimes(4);

      // The blocked press returns null (callers log off the return) and never
      // regenerates — the count above must not move.
      let blocked;
      act(() => { blocked = result.current.rerollEvent(); });
      expect(blocked).toBeNull();
      expect(result.current.rerollsRemaining).toBe(0);
      expect(pickTravelEvent).toHaveBeenCalledTimes(4);
    });

    it('rerollEvent bypasses the frequency roll — a deliberate re-roll fires even when shouldTriggerEvent refuses', () => {
      // The re-roll IS the trigger (the seam's own contract: "no frequency roll
      // involved"), so it passes bypassFrequency like the provoke lane. With the
      // frequency roll forced to REFUSE, a pre-fix re-roll would return null (the
      // charge kept, nothing fired); the bypassed re-roll must still fire and spend
      // a charge. This locks the bypass against a regression back to the frequency
      // roll (the internal-contradiction face of bug-travel-reroll-refusal).
      shouldTriggerEvent.mockReturnValue(false);
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      let fired;
      act(() => { fired = result.current.rerollEvent(); });
      // The frequency roll was NOT consulted for the re-roll, and the pool pick
      // ran: the re-roll fired (a non-null descriptor) and spent one charge.
      expect(shouldTriggerEvent).not.toHaveBeenCalled();
      expect(pickTravelEvent).toHaveBeenCalledTimes(1);
      expect(fired).not.toBeNull();
      expect(result.current.rerollsRemaining).toBe(2);
    });

    it('hands the suggestion generator the terrain-mapped environments and the party roster', () => {
      // The roster-driven prose rewrite AND the encounter payload riding the
      // event/pendingEvent bytes are owned by combat-event-prose.test.js; the
      // unowned seam here is ONLY the terrain→environment mapping + party
      // roster handed to the suggestion generator.
      shouldTriggerEvent.mockReturnValue(true);
      pickTravelEvent.mockReturnValue({ instance: { type: 'combat', title: 'Hill Giant', description: 'A lone hill giant lumbers over a ridge.' }, reskinned: false });
      generateEncounterSuggestions.mockReturnValue([{
        monsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
        difficultyLabel: 'Easy',
        totalXP: 50,
      }]);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        monsters: [{ name: 'Goblin' }],
      }));
      stepIntoEvent(result);

      // Seam contract: plains terrain at { col: 1, row: 0 } maps to
      // grassland/desert environments for the generator.
      expect(generateEncounterSuggestions).toHaveBeenCalledWith(expect.objectContaining({
        monsters: [{ name: 'Goblin' }],
        playerLevels: baseArgs.playerLevels,
        environments: ['grassland', 'desert'],
      }));
    });

    it('maps water hexes to the underwater/coastal environments, never the grassland fallback', () => {
      // Underwater-encounters plan Phase 0: a water-hex combat event must
      // suggest aquatic foes (monsters.json `underwater`/`coastal`), not the
      // ['grassland'] default the lookup fell through to before this row.
      shouldTriggerEvent.mockReturnValue(true);
      pickTravelEvent.mockReturnValue({ instance: { type: 'combat', title: 'Reef Ambush', description: 'Fins circle the hull.' }, reskinned: false });
      generateEncounterSuggestions.mockReturnValue([{
        monsters: [{ index: 'giant-squid', name: 'Giant Squid', qty: 1 }],
        difficultyLabel: 'Medium',
        totalXP: 200,
      }]);
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        terrain: { '1,0': 'water', '2,0': 'plains' },
        monsters: [{ name: 'Giant Squid' }],
      }));
      stepIntoEvent(result);

      expect(generateEncounterSuggestions).toHaveBeenCalledWith(expect.objectContaining({
        environments: ['underwater', 'coastal'],
      }));
    });
  });
});
