// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// useTravelChallengeLanes — the travel-events-expansion state machine. The
// fire lane (journey slot + wander roll + challenge expansion), the roll lane
// (once-per-character gate, tally, outcome determination), the resolve lane
// (expressible effects), provoke, and the eventModShift decrement are tested
// here against the REAL travelEventPool (pickTravelEvent / buildChallengeInstance
// / determineChallengeOutcome / summarizeEffects) with fixture content pools —
// only the runtime store, the trigger roll, the content loaders, the character
// services, and Math.random (the weighted pick) are mocked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useTravelChallengeLanes from './useTravelChallengeLanes.js';

const MODES = { INACTIVE: 'inactive', PLANNING: 'planning', TRAVELING: 'traveling', PAUSED: 'paused' };

// Fixture content pools (served through the mocked dataLoader so the REAL
// pickTravelEvent runs over them). FOUR legacy rows + one challenge row, all
// weight 10: 4 unused > the thin threshold → pristine picks, and the weighted
// pick is deterministic under a mocked Math.random (cumulative bands 10/20/30/40).
const EVENT_ROWS = [
  { id: 'plains-hazard-sinkhole', terrain: 'plains', type: 'hazard', weight: 10, title: 'Hidden Sinkhole', description: 'The ground gives way.' },
  { id: 'plains-discovery-cart', terrain: 'plains', type: 'discovery', weight: 10, title: 'Abandoned Cart', description: 'A broken cart.' },
  { id: 'plains-npc-merchant', terrain: 'plains', type: 'npc', weight: 10, title: 'Travelling Merchant', description: 'A caravan waves.' },
  { id: 'plains-challenge-wagon', terrain: 'plains', type: 'challenge', weight: 10, challengeId: 'plains-puzzle-wagon' },
];
const CHALLENGE_DEFS = [
  {
    id: 'plains-puzzle-wagon', title: 'The Broken Wagon', description: 'A wagon blocks the trail.',
    kind: 'puzzle', terrains: ['plains'],
    approaches: [
      { label: 'Lever it', ability: 'Strength', dc: 13, successText: 'Free.', failureText: 'Stuck.' },
      { label: 'Read it', ability: 'Intelligence', dc: 12, successText: 'Seen.', failureText: 'Missed.' },
    ],
    successesNeeded: 2, failuresAllowed: 2,
    onSuccess: { effects: [{ kind: 'reroll', count: 1 }] },
    onPartial: { effects: [{ kind: 'timeLoss', cost: 1 }] },
    onFail: { effects: [{ kind: 'hp', mode: 'damage', amount: 4 }] },
  },
  {
    id: 'plains-setpiece-storm', title: 'The Storm on the Grass', description: 'A supercell bears down.',
    kind: 'setpiece', terrains: ['plains'],
    approaches: [
      { label: 'Secure the line', ability: 'Strength', dc: 14, successText: 'Held.', failureText: 'Broken.' },
      { label: 'Read the vector', ability: 'Wisdom', dc: 13, successText: 'Seen.', failureText: 'Missed.' },
    ],
    successesNeeded: 2, failuresAllowed: 2,
    onSuccess: { effects: [{ kind: 'eventMod', shift: -0.03, hexes: 2 }] },
    onFail: { effects: [{ kind: 'hp', mode: 'damage', amount: 6 }, { kind: 'exhaustion', delta: 1 }] },
  },
];

const shouldTriggerEvent = vi.fn(() => false);
vi.mock('../../services/campaign/randomEventService.js', () => ({
  shouldTriggerEvent: (...args) => shouldTriggerEvent(...args),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadTravelEvents: vi.fn(() => Promise.resolve(EVENT_ROWS)),
  loadTravelChallenges: vi.fn(() => Promise.resolve(CHALLENGE_DEFS)),
}));

vi.mock('../../services/campaign/travelService.js', () => ({
  EXHAUSTION_LEVELS: 6,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

// Runtime store mock (same shape as the useTravelManagement siblings).
var _stores;
var _listeners;
function _valuesEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a === 'number' && typeof b === 'string') return a === Number(b);
  if (typeof a === 'string' && typeof b === 'number') return Number(a) === b;
  if (typeof a === 'object' && typeof b === 'object') {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every((k) => _valuesEqual(a[k], b[k]));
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
    if (set) set.forEach((fn) => fn());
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
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      const store = _stores.get(characterKey);
      if (!store) return;
      if (_valuesEqual(store.get(propertyName), value)) return;
      store.set(propertyName, value);
      notify(characterKey);
    }),
    getStore: vi.fn((key) => {
      if (!_stores.has(key)) _stores.set(key, new Map());
      return _stores.get(key);
    }),
    listeners: _listeners,
  };
});

const { getRuntimeValue, setRuntimeValue } = await import('../runtime/useRuntimeState.js');

const HERO = {
  name: 'Hero',
  computedStats: {
    abilities: [
      { name: 'Strength', bonus: 3, skills: [] },
      { name: 'Intelligence', bonus: 1, skills: [] },
      { name: 'Wisdom', bonus: 2, skills: [] },
    ],
  },
};

function makeCtx(overrides = {}) {
  return {
    campaignName: 'test-campaign',
    characters: [HERO],
    weather: null,
    eventFrequency: 'normal',
    travelRoute: null,
    travelMode: MODES.TRAVELING,
    MODES,
    modeBeforePauseRef: { current: MODES.TRAVELING },
    setTravelMode: vi.fn(),
    setPendingEvent: vi.fn(),
    setTravelRoute: vi.fn(),
    setLastMessage: vi.fn(),
    setAccruedCost: vi.fn(),
    setRerollsRemaining: vi.fn(),
    enhanceCombatEvent: vi.fn((event) => event),
    ...overrides,
  };
}

// Mount + flush the pools' async warm-up so fireTravelInterrupt reads them.
async function mountLanes(overrides = {}) {
  const ctx = makeCtx(overrides);
  const { result } = renderHook(() => useTravelChallengeLanes(ctx));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return { result, ctx };
}

let randomSpy;

describe('useTravelChallengeLanes — the fire lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
    randomSpy = vi.spyOn(Math, 'random');
  });
  afterEach(() => randomSpy.mockRestore());

  it('the journey slot fires the set-piece, stamps it spent, records the ledger, and pauses', async () => {
    const route = { id: 'wary', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result, ctx } = await mountLanes({ travelRoute: route });
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });

    expect(fired.challenge.kind).toBe('setpiece');
    expect(fired.challenge.id).toBe('plains-setpiece-storm');
    expect(fired.challenge.source).toBe('journey');
    // The slot is stamped spent on the committed route (one fire per commit).
    expect(ctx.setTravelRoute).toHaveBeenCalledWith(expect.objectContaining({ journeyChallenge: null }));
    // The challenge opened: the shared key is set + travel paused.
    expect(result.current.activeChallenge.id).toBe('plains-setpiece-storm');
    expect(ctx.setTravelMode).toHaveBeenCalledWith(MODES.PAUSED);
    // The ledger recorded the challenge id.
    expect(result.current.eventsUsed).toContain('plains-setpiece-storm');
  });

  it('the promise hook grants the slot challenge a starting success (and only on success)', async () => {
    const granted = {
      id: 'w', name: 'X', archetype: null, danger: 4,
      knowledge: [{ effect: 'firstChallengeSuccess', success: true }],
      journeyChallenge: { hex: { col: 5, row: 5 } },
    };
    const a = await mountLanes({ travelRoute: granted });
    let firedA;
    act(() => { firedA = a.result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    expect(firedA.challenge.successes).toBe(1);
    expect(firedA.challenge.grantedSuccess).toBe(true);

    vi.clearAllMocks();
    _stores.clear();
    const failed = {
      id: 'w', name: 'X', archetype: null, danger: 4,
      knowledge: [{ effect: 'firstChallengeSuccess', success: false }],
      journeyChallenge: { hex: { col: 5, row: 5 } },
    };
    const b = await mountLanes({ travelRoute: failed });
    let firedB;
    act(() => { firedB = b.result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    expect(firedB.challenge.successes).toBe(0);
    expect(firedB.challenge.grantedSuccess).toBe(false);
  });

  it('the slot does NOT fire off-hex (the route identity is untouched)', async () => {
    shouldTriggerEvent.mockReturnValue(false);
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result, ctx } = await mountLanes({ travelRoute: route });
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 9, row: 9 } }); });
    expect(fired).toBeNull();
    expect(ctx.setTravelRoute).not.toHaveBeenCalled();
  });

  it('a wander CHALLENGE row opens the modal (source wander) + records the ledger', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.9); // lands in the challenge row's weight band
    const { result, ctx } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(fired.challenge.type).toBe('challenge');
    expect(fired.challenge.id).toBe('plains-puzzle-wagon');
    expect(fired.challenge.source).toBe('wander');
    expect(ctx.setTravelMode).toHaveBeenCalledWith(MODES.PAUSED);
    expect(result.current.eventsUsed).toContain('plains-puzzle-wagon');
  });

  it('a wander LEGACY row pauses the pendingEvent lane (no challenge) + records the ledger', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.1); // lands in the first legacy row's band
    const { result, ctx } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(fired.event.type).toBe('hazard');
    expect(fired.event.id).toBe('plains-hazard-sinkhole');
    expect(fired.challenge).toBeUndefined();
    expect(ctx.setPendingEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 'plains-hazard-sinkhole' }));
    expect(ctx.setLastMessage).toHaveBeenCalledWith('⚡ Hidden Sinkhole');
    expect(result.current.activeChallenge).toBeNull();
    expect(result.current.eventsUsed).toContain('plains-hazard-sinkhole');
  });

  it('no trigger → nothing fires', async () => {
    shouldTriggerEvent.mockReturnValue(false);
    const { result } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(fired).toBeNull();
    expect(result.current.activeChallenge).toBeNull();
  });

  it('provokeEvent bypasses the frequency roll', async () => {
    shouldTriggerEvent.mockReturnValue(false);
    randomSpy.mockReturnValue(0.1); // legacy row
    const { result, ctx } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.provokeEvent('plains'); });
    // Frequency is false, but provoke bypasses it — the legacy row fires.
    expect(fired.event.type).toBe('hazard');
    expect(ctx.setPendingEvent).toHaveBeenCalled();
    expect(shouldTriggerEvent).not.toHaveBeenCalled();
  });

  it('provokeEvent with no terrain declines (null)', async () => {
    const { result } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.provokeEvent(null); });
    expect(fired).toBeNull();
  });
});

describe('useTravelChallengeLanes — the roll lane', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy = vi.spyOn(Math, 'random');
    randomSpy.mockReturnValue(0.9); // the challenge row's weight band
  });
  afterEach(() => randomSpy.mockRestore());

  // Open a challenge directly (via the fire lane) to roll against.
  async function openChallenge() {
    const { result, ctx } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    return { result, ctx, fired };
  }

  it('records the attempt with the character modifier + updates the tally', async () => {
    const { result } = await openChallenge();
    // Strength approach (index 0, DC 13); Hero Strength bonus +3. A d20 of 12
    // → 12+3 = 15 ≥ 13 → success.
    let out;
    act(() => { out = result.current.rollChallengeApproach(0, 'Hero', 12); });
    expect(out.attempt).toEqual({
      character: 'Hero', approachIndex: 0, roll: 12, modifier: 3, total: 15, success: true,
      ability: 'Strength', dc: 13,
    });
    expect(result.current.activeChallenge.successes).toBe(1);
    expect(result.current.activeChallenge.failures).toBe(0);
    expect(result.current.activeChallenge.attempts).toHaveLength(1);
    expect(result.current.activeChallenge.outcome).toBeNull();
  });

  it('a failure tallies toward the failure line', async () => {
    const { result } = await openChallenge();
    // Strength DC 13; a d20 of 5 → 5+3 = 8 < 13 → failure.
    let out;
    act(() => { out = result.current.rollChallengeApproach(0, 'Hero', 5); });
    expect(out.attempt.success).toBe(false);
    expect(result.current.activeChallenge.failures).toBe(1);
  });

  it('the once-per-character gate refuses a second attempt with the reason', async () => {
    const { result } = await openChallenge();
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    let out;
    act(() => { out = result.current.rollChallengeApproach(0, 'Hero', 18); });
    expect(out.refused).toBe('Hero has already tried this approach.');
    expect(result.current.activeChallenge.attempts).toHaveLength(1);
  });

  it('a different character MAY take the same approach', async () => {
    const { result } = await mountLanes({ characters: [HERO, { name: 'Second', computedStats: HERO.computedStats }] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    let out;
    act(() => { out = result.current.rollChallengeApproach(0, 'Second', 12); });
    expect(out.refused).toBeUndefined();
    expect(result.current.activeChallenge.attempts).toHaveLength(2);
  });

  it('reaching the success threshold DETERMINES the outcome (success)', async () => {
    const { result } = await mountLanes({ characters: [HERO, { name: 'B', computedStats: HERO.computedStats }, { name: 'C', computedStats: HERO.computedStats }] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    // successesNeeded = 2: two successes across characters.
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });    // success
    let out;
    act(() => { out = result.current.rollChallengeApproach(1, 'B', 15); }); // Intelligence DC 12, +1 → 16 ≥ 12 success
    expect(out.outcome).toBe('success');
    expect(result.current.activeChallenge.outcome).toBe('success');
    expect(result.current.activeChallenge.successes).toBe(2);
  });

  it('reaching the failure threshold DETERMINES the outcome (fail)', async () => {
    const { result } = await mountLanes({ characters: [HERO, { name: 'B', computedStats: HERO.computedStats }] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    // failuresAllowed = 2.
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 1); });   // fail
    let out;
    act(() => { out = result.current.rollChallengeApproach(0, 'B', 1); }); // fail
    expect(out.outcome).toBe('fail');
    expect(result.current.activeChallenge.outcome).toBe('fail');
  });

  it('exhausting every approach × character pair DETERMINES partial', async () => {
    // 2 approaches × 1 character = 2 attempts, neither threshold reached.
    const { result } = await mountLanes({ characters: [HERO] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); }); // success (1/2)
    let out;
    act(() => { out = result.current.rollChallengeApproach(1, 'Hero', 1); }); // Intelligence DC 12, +1 → 2 < 12 fail (1/2)
    expect(out.outcome).toBe('partial');
    expect(result.current.activeChallenge.outcome).toBe('partial');
  });

  it('refusals: no challenge / determined / unknown approach / malformed roll / not in roster / unhydrated stats', async () => {
    const { result } = await mountLanes({});
    expect(result.current.rollChallengeApproach(0, 'Hero', 10).refused).toBe('No challenge is open.');
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(result.current.rollChallengeApproach(9, 'Hero', 10).refused).toBe('Unknown approach.');
    expect(result.current.rollChallengeApproach(0, 'Hero', 0).refused).toBe('Malformed roll.');
    expect(result.current.rollChallengeApproach(0, 'Hero', 21).refused).toBe('Malformed roll.');
    expect(result.current.rollChallengeApproach(0, 'Nobody', 10).refused).toBe('Nobody is not in the party.');
    // A character without computedStats → the stats-loading refusal.
    const { result: r2 } = await mountLanes({ characters: [{ name: 'Raw' }] });
    act(() => { r2.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(r2.current.rollChallengeApproach(0, 'Raw', 10).refused).toBe('Raw\'s stats are still loading.');
    // Once determined, rolls refuse.
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 12); }); // second success → determined
    expect(result.current.activeChallenge.outcome).toBe('success');
    expect(result.current.rollChallengeApproach(0, 'Hero', 10).refused).toBe('The outcome is already determined.');
  });
});

describe('useTravelChallengeLanes — the resolve lane (expressible effects)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy = vi.spyOn(Math, 'random');
    randomSpy.mockReturnValue(0.9); // the challenge row's weight band
  });
  afterEach(() => randomSpy.mockRestore());

  it('applies a timeLoss outcome to the accrued budget + clears + resumes', async () => {
    // Partial outcome carries timeLoss cost 1. Determine partial: 2 approaches ×
    // 1 char, success then failure. The hook is mounted PAUSED (the challenge
    // parked it) so the resolve resumes the interrupted mode.
    const { result, ctx } = await mountLanes({ characters: [HERO], travelMode: MODES.PAUSED });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); }); // success 1/2
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 1); });  // fail 1/2 → partial
    let resolved;
    act(() => { resolved = result.current.resolveChallenge('partial'); });
    expect(ctx.setAccruedCost).toHaveBeenCalledWith(expect.any(Function));
    expect(resolved.outcome).toBe('partial');
    expect(resolved.effectsSummary).toBe('1 hex of travel lost');
    expect(result.current.activeChallenge).toBeNull();
    // Resumed the mode the challenge interrupted (remembered before the pause).
    expect(ctx.setTravelMode).toHaveBeenCalledWith(MODES.TRAVELING);
  });

  it('the functional timeLoss updater adds the authored cost', async () => {
    const { result, ctx } = await mountLanes({ characters: [HERO] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 1); });
    act(() => { result.current.resolveChallenge('partial'); });
    // The spy received the functional updater — invoke it against a base.
    const updater = ctx.setAccruedCost.mock.calls[0][0];
    expect(updater(5)).toBe(6);
  });

  it('an exhaustion outcome writes the per-character exhaustion row', async () => {
    // The set-piece's fail carries exhaustion +1 — fire a set-piece via the slot
    // and fail it.
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result } = await mountLanes({ travelRoute: route, characters: [HERO] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    // Fail the set-piece: 2 failures (failuresAllowed 2).
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 1); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 1); });
    act(() => { result.current.resolveChallenge('fail'); });
    expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'exhaustionLevel', 1, 'test-campaign');
  });

  it('an HP damage outcome clamps currentHitPoints toward 0', async () => {
    getRuntimeValue.mockImplementation((name, prop) => (prop === 'currentHitPoints' ? 10 : prop === 'hitPoints' ? 20 : null));
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result } = await mountLanes({ travelRoute: route, characters: [HERO] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 1); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 1); });
    act(() => { result.current.resolveChallenge('fail'); });
    // Set-piece fail: 6 damage → 10 - 6 = 4.
    expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'currentHitPoints', 4, 'test-campaign');
  });

  it('a reroll grant tops up the day\'s rerolls', async () => {
    // The puzzle challenge's SUCCESS carries a reroll grant — a wander challenge
    // (randomSpy 0.9), two successes, resolve.
    const { result, ctx } = await mountLanes({ characters: [HERO] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    // Strength DC 13 (+3): 12+3=15 success; Intelligence DC 12 (+1): 15+1=16 success.
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 15); });
    let resolved;
    act(() => { resolved = result.current.resolveChallenge('success'); });
    expect(resolved.effectsSummary).toBe('+1 re-roll');
    expect(ctx.setRerollsRemaining).toHaveBeenCalledWith(expect.any(Function));
    const updater = ctx.setRerollsRemaining.mock.calls[0][0];
    expect(updater(3)).toBe(4);
  });

  it('an eventMod outcome writes the trip-scoped shift key', async () => {
    // The set-piece's SUCCESS carries eventMod shift -0.03 for 2 hexes.
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result } = await mountLanes({ travelRoute: route, characters: [HERO, { name: 'B', computedStats: HERO.computedStats }] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 12); });
    act(() => { result.current.resolveChallenge('success'); });
    expect(result.current.eventModShift).toEqual({ shift: -0.03, hexes: 2 });
  });

  it('resolveChallenge with no open challenge → null; an unknown outcome → null', async () => {
    const { result } = await mountLanes({});
    expect(result.current.resolveChallenge('success')).toBeNull();
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(result.current.resolveChallenge('bogus')).toBeNull();
    expect(result.current.activeChallenge).not.toBeNull(); // still open
  });
});

describe('useTravelChallengeLanes — consumeEventModShift', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
  });

  it('decrements the remaining hexes and parks null at zero', async () => {
    // Mount once so the campaign store exists, then seed a live shift and
    // re-mount so the synced value picks up the seeded byte.
    await mountLanes({});
    _stores.get('campaign').set('travel-eventModShift', { shift: 0.05, hexes: 3 });
    // Re-mount so the synced value picks up the seeded byte.
    const { result: r2 } = await mountLanes({});
    act(() => { r2.current.consumeEventModShift(); });
    expect(r2.current.eventModShift).toEqual({ shift: 0.05, hexes: 2 });
    act(() => { r2.current.consumeEventModShift(); });
    act(() => { r2.current.consumeEventModShift(); });
    expect(r2.current.eventModShift).toBeNull();
  });

  it('no live shift → a no-op', async () => {
    const { result } = await mountLanes({});
    act(() => { result.current.consumeEventModShift(); });
    expect(result.current.eventModShift).toBeNull();
  });
});

describe('useTravelChallengeLanes — the dedupe ledger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
  });

  it('records each fired id once (no duplicates)', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy = vi.spyOn(Math, 'random');
    randomSpy.mockReturnValue(0.1); // legacy row
    const { result } = await mountLanes({});
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(result.current.eventsUsed).toEqual(['plains-hazard-sinkhole']);
    // The ledger now filters the used row — a second fire picks a different row.
    randomSpy.mockReturnValue(0.5);
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(result.current.eventsUsed).toContain('plains-hazard-sinkhole');
    expect(new Set(result.current.eventsUsed).size).toBe(result.current.eventsUsed.length);
  });
});
