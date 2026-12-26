// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Deterministic state-machine contract tests for useTravelManagement. All services
// and the runtime store are fully mocked, so this suite stays green across app churn
// unless the hook's own observable contract changes. THIS file owns the core travel
// state machine: mount defaults/resume, plan/destination guards, pace economics,
// advance transitions (move / arrive / budget-reject / event-pause), day reset
// (camp — including the open-challenge hold), forced march, event lifecycle
// (resolve / reroll / enrich seams), and the max-EX display gate. Bug-lane siblings own the deep seams: trip-EXIT disk census
// (quiet-cancel / quiet-arming / travel-route), session phase, trip owner, map-file
// write-back, budget seeds / weather, combat-event prose, and null echoes.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
    loadTravelChallenges: vi.fn(() => Promise.resolve([])),
  };
});

vi.mock('../../services/encounters/encounterGenerator.js', () => ({
  generateEncounterSuggestions: vi.fn(() => []),
}));

// sessionService's audit transport. The hook stays REAL through sessionService
// (mid-route advances arm the travel phase, which POSTs an audit line); the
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

const { calculatePath, getDailyHexBudget, getHexMoveCostWithRoad, applyExhaustionSpeedPenaltyToBudget } = await import('../../services/campaign/travelService.js');
const { shouldTriggerEvent } = await import('../../services/campaign/randomEventService.js');
const { pickTravelEvent } = await import('../../services/campaign/travelEventPool.js');
const { generateEncounterSuggestions } = await import('../../services/encounters/encounterGenerator.js');
const { getRuntimeValue, setRuntimeValue, getStore } = await import('../runtime/useRuntimeState.js');
const { hasSelfRestoration } = await import('../../services/combat/automation/automationService.js');
// REAL module import: pins arrival prose against the producer/consumer shared
// constant instead of a locally duplicated string.
const { TRIP_ARRIVAL_MESSAGE } = await import('../../services/maps/travelSession.js');

const defaultPath = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }];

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
    // Arrival's trip-key removals DELETE through fetch; the mock keeps the
    // suite offline (the disk-face CENSUS itself is quiet-cancel's lane).
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    calculatePath.mockReturnValue([...defaultPath]);
    getDailyHexBudget.mockReturnValue(6);
    getHexMoveCostWithRoad.mockReturnValue(1);
    applyExhaustionSpeedPenaltyToBudget.mockImplementation((b, stacks) => (
      stacks <= 0 ? b : Math.floor(Math.pow(5 / 6, stacks) * b)
    ));
    shouldTriggerEvent.mockReturnValue(false);
    pickTravelEvent.mockReturnValue({ instance: { type: 'encounter', title: 'Random Event' }, reskinned: false });
    generateEncounterSuggestions.mockReturnValue([]);
    getRuntimeValue.mockReturnValue(null);
    setRuntimeValue.mockReturnValue(undefined);
    hasSelfRestoration.mockReturnValue(false);
  });

  afterEach(() => {
    delete global.fetch;
  });

  // Shared setup for event tests: plan a route, arm the event trigger, advance once.
  // Returns the advanceOneHex result so callers can assert the return contract too.
  function advanceIntoEvent(result) {
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
    shouldTriggerEvent.mockReturnValue(true);
    let res;
    act(() => { res = result.current.advanceOneHex(); });
    return res;
  }

  describe('initial state', () => {
    it('returns default values when no initialTravelState is provided', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      const s = result.current;

      expect(s.travelMode).toBe('inactive');
      expect(s.travelPace).toBe('normal');
      expect(s.destination).toBeNull();
      expect(s.path).toEqual([]);
      expect(s.pathIndex).toBe(0);
      expect(s.accruedCost).toBe(0);
      expect(s.dailyBudget).toBe(6);
      expect(s.dayExhausted).toBe(false);
      expect(s.forcedMarchHours).toBe(0);
      expect(s.horseback).toBe(false);
      expect(s.isTravelActive).toBe(false);
      expect(s.pendingEvent).toBeNull();
      expect(s.lastMessage).toBeNull();
      expect(s.currentPosition).toBeNull();
      expect(s.remainingSteps).toEqual([]);
      expect(s.hexesRemaining).toBe(0);
      expect(s.paceInfo).toEqual({ id: 'normal', name: 'Normal' });
      expect(s.eventFrequency).toBe('normal');
      expect(s.rerollsRemaining).toBe(3);
      expect(s.partyHasMaxExhaustion).toBe(false);
    });

    it('restores full travel state from initialTravelState', () => {
      const { result } = renderHook(() =>
        useTravelManagement({
          ...baseArgs,
          initialTravelState: {
            travelMode: 'planning',
            travelPace: 'fast',
            destination: { col: 5, row: 5 },
            path: [{ col: 0, row: 0 }, { col: 1, row: 1 }],
            pathIndex: 2,
            accruedCost: 3,
            dayExhausted: true,
            forcedMarchHours: 2,
          },
        })
      );

      expect(result.current.travelMode).toBe('planning');
      expect(result.current.travelPace).toBe('fast');
      expect(result.current.destination).toEqual({ col: 5, row: 5 });
      expect(result.current.path).toEqual([{ col: 0, row: 0 }, { col: 1, row: 1 }]);
      expect(result.current.pathIndex).toBe(2);
      expect(result.current.accruedCost).toBe(3);
      expect(result.current.dayExhausted).toBe(true);
      expect(result.current.forcedMarchHours).toBe(2);
    });
  });

  describe('setDestinationAndPath', () => {
    it('sets destination and path when path is non-empty', () => {
      const to = { col: 2, row: 0 };
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => {
        result.current.setDestinationAndPath(to);
      });

      expect(result.current.destination).toEqual(to);
      expect(result.current.path).toEqual(defaultPath);
      expect(result.current.travelMode).toBe('planning');
      expect(result.current.pathIndex).toBe(0);
      // Seam contract: pathfinding must receive the full grid context.
      expect(calculatePath).toHaveBeenCalledWith(
        baseArgs.partyPosition, to, { hexCols: baseArgs.hexCols, hexRows: baseArgs.hexRows, terrain: baseArgs.terrain, roads: baseArgs.roads }
      );
    });

    it('does nothing when partyPosition is null', () => {
      const { result } = renderHook(() => useTravelManagement({ ...baseArgs, partyPosition: null }));
      act(() => {
        result.current.setDestinationAndPath({ col: 2, row: 0 });
      });

      expect(result.current.destination).toBeNull();
      expect(result.current.path).toEqual([]);
    });

    it('does nothing when calculatePath returns empty', () => {
      calculatePath.mockReturnValue([]);
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => {
        result.current.setDestinationAndPath({ col: 2, row: 0 });
      });

      expect(result.current.destination).toBeNull();
      expect(result.current.path).toEqual([]);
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

  describe('horseback', () => {
    it('mounted advances accrue at 1/HORSEBACK_SPEED_MULTIPLIER of the footed cost', () => {
      // Family gap: every lane toggles economics around the multiplier; this
      // pins the only producer that applies it to advance accrual — and the
      // toggle's both-ways flip along the way.
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      expect(result.current.horseback).toBe(false);
      act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });

      act(() => { result.current.toggleHorseback(); });
      expect(result.current.horseback).toBe(true);
      let res;
      act(() => { res = result.current.advanceOneHex(); });

      expect(res).toEqual({ moved: true });
      expect(result.current.accruedCost).toBe(0.5);

      // On foot the same base cost accrues in full.
      act(() => { result.current.toggleHorseback(); });
      expect(result.current.horseback).toBe(false);
      act(() => { result.current.advanceOneHex(); });
      expect(result.current.accruedCost).toBe(1.5);
    });
  });

  describe('advanceOneHex', () => {
    it('returns { moved: false } when path is empty', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      let res;
      act(() => { res = result.current.advanceOneHex(); });
      expect(res).toEqual({ moved: false });
    });

    it('advances one hex and calls onPartyMove with the next hex', () => {
      const to = { col: 2, row: 0 };
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.setDestinationAndPath(to); });

      let res;
      act(() => { res = result.current.advanceOneHex(); });

      expect(res).toEqual({ moved: true });
      expect(result.current.pathIndex).toBe(1);
      expect(result.current.accruedCost).toBe(1);
      expect(baseArgs.onPartyMove).toHaveBeenCalledWith({ col: 1, row: 0 });
    });

    it('arrival deactivates the trip, echoes the shared prose, and clears the route from hook state', async () => {
      // The arrival EXIT's disk face (merged skipSync park + the DELETE trio +
      // owner release) is owned by the quiet-cancel converge test and
      // travel-route.test.js; THIS pin is the behavioral arrival contract: the
      // return shape, the mode, the shared prose constant, and the trip keys
      // leaving the hook's own render state.
      calculatePath.mockReturnValue([{ col: 0, row: 0 }, { col: 1, row: 0 }]);
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      act(() => { result.current.setDestinationAndPath({ col: 1, row: 0 }); });

      let res;
      await act(async () => { res = result.current.advanceOneHex(); });

      expect(res).toEqual({ moved: true, arrived: true });
      expect(result.current.travelMode).toBe('inactive');
      expect(result.current.lastMessage).toBe(TRIP_ARRIVAL_MESSAGE);
      expect(result.current.destination).toBeNull();
      expect(result.current.path).toEqual([]);
      expect(result.current.pathIndex).toBe(0);
    });

    it('rejects an advance over budget, flags the day, and moves nothing', () => {
      // The mount-time over-budget FLAG lane is day-exhausted-init's; here the
      // pin is the reject producer: message, no accrual, no party move.
      const { result } = renderHook(() => useTravelManagement({
        ...baseArgs,
        initialTravelState: { dailyBudget: 0 },
      }));
      act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });

      let res;
      act(() => { res = result.current.advanceOneHex(); });

      expect(res).toEqual({ moved: false });
      expect(result.current.dayExhausted).toBe(true);
      expect(result.current.lastMessage).toContain('exhausted their travel budget');
      expect(result.current.accruedCost).toBe(0);
      expect(result.current.pathIndex).toBe(0);
      expect(baseArgs.onPartyMove).not.toHaveBeenCalled();

      // And it keeps rejecting on the next press.
      act(() => { res = result.current.advanceOneHex(); });
      expect(res).toEqual({ moved: false });
    });

    it('advance into an event moves, returns the event, and pauses the trip', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      const res = advanceIntoEvent(result);

      expect(res).toEqual({ moved: true, event: { type: 'encounter', title: 'Random Event' } });
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.pendingEvent).toEqual({ type: 'encounter', title: 'Random Event' });
      expect(result.current.lastMessage).toContain('Random Event');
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
      // Real lane: advance into an event (paused + pendingEvent live), then
      // camp — the day refresh doubles as the legacy-event dismissal.
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      advanceIntoEvent(result);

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
      act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
      shouldTriggerEvent.mockReturnValue(true);
      act(() => { result.current.advanceOneHex(); });
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.activeChallenge).toEqual({ type: 'challenge', id: 'storm', title: 'Storm' });

      act(() => { result.current.forceCamp(); });

      // The day refreshes (the advance's accrual clears)...
      expect(result.current.accruedCost).toBe(0);
      // ...but the open challenge keeps the pause — never auto-resolved.
      expect(result.current.travelMode).toBe('paused');
      expect(result.current.activeChallenge).toEqual({ type: 'challenge', id: 'storm', title: 'Storm' });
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
    // phase.test.js (first-advance + mid-route + accept census) and
    // combat-event-prose.test.js (acceptEvent's return bytes). The unowned
    // contract here is clearEvent's prose lane: resolving an event retires
    // BOTH the pending event and its header line.
    it('resolving an event clears the pending event and its header prose', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      advanceIntoEvent(result);
      expect(result.current.lastMessage).toContain('Random Event');

      act(() => { result.current.skipEvent(); });

      expect(result.current.pendingEvent).toBeNull();
      expect(result.current.travelMode).toBe('planning');
      expect(result.current.lastMessage).toBeNull();
    });

    it('rerollEvent spends rerolls one per press, regenerates, and stops at zero', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      advanceIntoEvent(result); // 1 generation from the advance

      act(() => { result.current.rerollEvent(); });
      expect(result.current.rerollsRemaining).toBe(2);
      expect(result.current.pendingEvent).toEqual({ type: 'encounter', title: 'Random Event' });

      act(() => { result.current.rerollEvent(); });
      act(() => { result.current.rerollEvent(); });
      expect(result.current.rerollsRemaining).toBe(0);
      // 1 event from the advance + 3 rerolls; a 4th reroll must not generate more.
      expect(pickTravelEvent).toHaveBeenCalledTimes(4);

      // The blocked press returns null (callers log off the return) and never
      // regenerates — the count above must not move.
      let blocked;
      act(() => { blocked = result.current.rerollEvent(); });
      expect(blocked).toBeNull();
      expect(result.current.rerollsRemaining).toBe(0);
      expect(pickTravelEvent).toHaveBeenCalledTimes(4);
    });

    it('maps the hex terrain to generator environments and attaches the chosen roster', () => {
      // The roster-driven prose rewrite itself is owned by
      // combat-event-prose.test.js; the unowned seams here are the
      // terrain→environment mapping handed to the suggestion generator and
      // the encounter payload riding the returned event.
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
      const res = advanceIntoEvent(result);

      // Seam contract: plains terrain at { col: 1, row: 0 } maps to
      // grassland/desert environments for the generator.
      expect(generateEncounterSuggestions).toHaveBeenCalledWith(expect.objectContaining({
        monsters: [{ name: 'Goblin' }],
        playerLevels: baseArgs.playerLevels,
        environments: ['grassland', 'desert'],
      }));
      expect(res.event.encounter).toEqual({
        monsters: [{ index: 'goblin', name: 'Goblin', qty: 2 }],
        difficultyLabel: 'Easy',
        totalXP: 50,
      });
    });
  });

  describe('computed values', () => {
    it('currentPosition, remainingSteps, and hexesRemaining track the party along the path', () => {
      const { result } = renderHook(() => useTravelManagement(baseArgs));
      expect(result.current.currentPosition).toBeNull();
      expect(result.current.remainingSteps).toEqual([]);
      expect(result.current.hexesRemaining).toBe(0);

      act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
      expect(result.current.currentPosition).toEqual({ col: 0, row: 0 });
      expect(result.current.remainingSteps).toEqual([{ col: 1, row: 0 }, { col: 2, row: 0 }]);
      expect(result.current.hexesRemaining).toBe(2);

      act(() => { result.current.advanceOneHex(); });
      expect(result.current.currentPosition).toEqual({ col: 1, row: 0 });
      expect(result.current.remainingSteps).toEqual([{ col: 2, row: 0 }]);
      expect(result.current.hexesRemaining).toBe(1);

      let res;
      act(() => { res = result.current.advanceOneHex(); });
      expect(res.arrived).toBe(true);
      expect(result.current.hexesRemaining).toBe(0);
    });
  });
});