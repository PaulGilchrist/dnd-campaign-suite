// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 22:54:13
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
  // R8 (Phase 4): the enforced forage challenge — the camp seam's row, mirrored
  // from /data/travel-challenges.json (the success refills the rations pool per
  // member and sheds exhaustion; the failure charges it).
  {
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
const { loadTravelEvents, loadTravelChallenges } = await import('../../services/ui/dataLoader.js');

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
    // R6 (Phase 3): the pressure counter the wander roll climbs from + the
    // reset callback the owner hook pays on any fired encounter.
    pressureCounter: 0,
    onEncounterFired: vi.fn(),
    // R7 (Phase 3): the placements + consumed marks + fired callback.
    placedEncounters: [],
    consumedPlacements: [],
    onPlacedFired: vi.fn(),
    // R8 (Phase 4): the forage refill's party size + rations setter.
    partySize: 0,
    setPartyRations: vi.fn(),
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
    shouldTriggerEvent.mockReturnValue(false); // the frequency gate's default-off face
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
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result, ctx } = await mountLanes({ travelRoute: route });
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 9, row: 9 } }); });
    expect(fired).toBeNull();
    expect(ctx.setTravelRoute).not.toHaveBeenCalled();
  });

  // R6 (owner ruling 2026-12-27): the pressure climb resets to the opening
  // face on ANY fired encounter — the lanes hook pays the reset through the
  // owner hook's callback at all three fire points; a refused roll pays none.
  it('a fired encounter pays the pressure reset; a refused roll pays none', async () => {
    const refused = await mountLanes({ pressureCounter: 3 });
    act(() => { refused.result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(refused.ctx.onEncounterFired).not.toHaveBeenCalled();

    vi.clearAllMocks();
    _stores.clear();
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.9);
    const fired = await mountLanes({ pressureCounter: 3 });
    act(() => { fired.result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(fired.ctx.onEncounterFired).toHaveBeenCalledTimes(1);
  });

  // R7 (owner ruling 2026-12-27): a placed encounter guarding the entered hex
  // REPLACES the wander roll for it — never additive. The proximity roll is a
  // d4 against the falloff numerator; a fired placement pays the owner hook's
  // callback (consume + counter reset); a failed one ends the hex with no
  // wander roll standing in; a consumed one-shot no longer guards.
  it('a placed encounter guarding the hex replaces the wander roll (R7)', async () => {
    shouldTriggerEvent.mockReturnValue(true); // would fire if it stood in
    randomSpy.mockReturnValue(0.9); // rollDie(4) → 4 → the exact hex's 4/4 hits
    const { result, ctx } = await mountLanes({
      placedEncounters: [{ id: 'pe-1', encounterId: 'enc-1', col: 5, row: 5, repeat: false }],
    });
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    expect(fired.placed.id).toBe('pe-1');
    expect(ctx.onPlacedFired).toHaveBeenCalledTimes(1);
    expect(shouldTriggerEvent).not.toHaveBeenCalled();

    // A consumed one-shot no longer guards: the wander roll stands again.
    vi.clearAllMocks();
    _stores.clear();
    shouldTriggerEvent.mockReturnValue(false);
    const consumed = await mountLanes({
      placedEncounters: [{ id: 'pe-1', encounterId: 'enc-1', col: 5, row: 5, repeat: false }],
      consumedPlacements: ['pe-1'],
    });
    let fired2;
    act(() => { fired2 = consumed.result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    expect(fired2).toBeNull();
    expect(consumed.ctx.onPlacedFired).not.toHaveBeenCalled();
  });

  it('a failed placed roll ends the hex with NO wander roll standing in', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.9); // rollDie(4) → 4 > the adjacent 3/4 numerator
    const { result, ctx } = await mountLanes({
      placedEncounters: [{ id: 'pe-2', encounterId: 'enc-2', col: 6, row: 5, repeat: false }],
    });
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    expect(fired).toBeNull();
    expect(ctx.onPlacedFired).not.toHaveBeenCalled();
    expect(shouldTriggerEvent).not.toHaveBeenCalled();
  });

  // R8 (owner ruling 2026-12-27): the forage success effect refills the
  // rations pool one ration per member (the lane reads the party size; the
  // data never encodes it) and sheds exhaustion through the existing lane.
  it('the forage success effect refills the rations pool per member (R8)', async () => {
    const { result, ctx } = await mountLanes({ partySize: 2 });
    act(() => { result.current.openForageChallenge(); });
    expect(result.current.activeChallenge.id).toBe('wilderness-forage');
    let resolved;
    act(() => { resolved = result.current.resolveChallenge('success'); });
    expect(resolved.outcome).toBe('success');
    // The rations effect is an updater (the lane reads the pool, not a stale
    // copy): applied against a previous pool of 4 with party size 2 → 6.
    const updater = ctx.setPartyRations.mock.calls[0][0];
    expect(updater(4)).toBe(6);
    // The exhaustion shed rides the existing delta lane (−1 per character,
    // written only on a real change — the level starts at 1 here).
    getRuntimeValue.mockImplementation((_name, key) => (key === 'exhaustionLevel' ? 1 : null));
    act(() => { result.current.openForageChallenge(); });
    act(() => { result.current.resolveChallenge('success'); });
    expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'exhaustionLevel', 0, 'test-campaign');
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
    const { result } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(fired).toBeNull();
    expect(result.current.activeChallenge).toBeNull();
  });

  it('provokeEvent refuses without terrain, else bypasses the frequency roll', async () => {
    randomSpy.mockReturnValue(0.1); // legacy row
    const { result, ctx } = await mountLanes({});
    expect(result.current.provokeEvent(null)).toBeNull();
    let fired;
    act(() => { fired = result.current.provokeEvent('plains'); });
    // Frequency is off (the beforeEach pin), but provoke bypasses it — the legacy row fires.
    expect(fired.event.type).toBe('hazard');
    expect(ctx.setPendingEvent).toHaveBeenCalled();
    expect(shouldTriggerEvent).not.toHaveBeenCalled();
  });
});

// The camp NIGHT WATCH (owner ask 2027-01-02): camping rolls for a possible
// night-time COMBAT encounter. The shared EVENT_ROWS fixture carries NO combat
// row (its weight bands are pinned by the fire-lane tests above), so this
// suite serves its own fixture through the mocked loader and restores the
// shared one at exit (the loader mock is module-level).
describe('useTravelChallengeLanes — the camp night watch', () => {
  const CAMP_EVENT_ROWS = [
    // The hazard row FIRST: the typeFilter must skip it (the fire-lane tests
    // would pick it at this band — its presence proves the filter runs).
    { id: 'plains-hazard-sinkhole', terrain: 'plains', type: 'hazard', weight: 10, title: 'Hidden Sinkhole', description: 'The ground gives way.' },
    { id: 'plains-combat-wolves', terrain: 'plains', type: 'combat', weight: 10, title: 'Wolves at Camp', description: 'Eyes in the dark.' },
    { id: 'plains-combat-bandits', terrain: 'plains', type: 'combat', weight: 10, title: 'Bandits at the Fire', description: 'A cutpurse circles the camp.' },
    { id: 'plains-combat-wargs', terrain: 'plains', type: 'combat', weight: 10, title: 'Wargs at the Treeline', description: 'Low growls in the dark.' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    getRuntimeValue.mockReturnValue(null);
    shouldTriggerEvent.mockReturnValue(false);
    loadTravelEvents.mockResolvedValue(CAMP_EVENT_ROWS);
    randomSpy = vi.spyOn(Math, 'random');
  });
  afterEach(() => {
    randomSpy.mockRestore();
    loadTravelEvents.mockResolvedValue(EVENT_ROWS);
    loadTravelChallenges.mockResolvedValue(CHALLENGE_DEFS);
  });

  it('the night watch draws a COMBAT row only — the hazard row at the front of the pool is filtered out', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.05); // the FIRST weight band — hazard without the filter
    const { result, ctx } = await mountLanes({ pressureCounter: 2 });
    let fired;
    act(() => { fired = result.current.rollCampEncounter({ terrain: 'plains' }); });

    expect(fired.event.type).toBe('combat');
    expect(fired.event.id).toBe('plains-combat-wolves');
    // The fire rides the EXISTING pendingEvent lane, speaks the ambush line
    // (the fireTravelInterrupt idiom), and pays the R6 pressure reset.
    expect(ctx.setPendingEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 'plains-combat-wolves' }));
    expect(ctx.setLastMessage).toHaveBeenCalledWith('⚡ Wolves at Camp');
    expect(ctx.onEncounterFired).toHaveBeenCalledTimes(1);
    expect(result.current.eventsUsed).toContain('plains-combat-wolves');
    // The SAME frequency-gated formula as the wander roll (display/roll never diverge).
    expect(shouldTriggerEvent).toHaveBeenCalledWith('plains', null, 'normal', expect.objectContaining({
      pressureQuietHexes: 2,
    }));
  });

  it('the night watch declines honestly when the terrain has no combat rows', async () => {
    loadTravelEvents.mockResolvedValue(EVENT_ROWS); // the shared fixture — no combat row
    shouldTriggerEvent.mockReturnValue(true); // would fire if a combat row stood in
    const { result, ctx } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.rollCampEncounter({ terrain: 'plains' }); });
    expect(fired).toBeNull();
    expect(ctx.setPendingEvent).not.toHaveBeenCalled();
    expect(ctx.onEncounterFired).not.toHaveBeenCalled();
  });

  it('the frequency gate refuses the roll — the night passes quietly', async () => {
    const { result, ctx } = await mountLanes({});
    let fired;
    act(() => { fired = result.current.rollCampEncounter({ terrain: 'plains' }); });
    expect(fired).toBeNull(); // beforeEach pins shouldTriggerEvent → false
    expect(shouldTriggerEvent).toHaveBeenCalledTimes(1);
    expect(ctx.setPendingEvent).not.toHaveBeenCalled();
  });

  it('an OPEN challenge refuses the roll (one interrupt at a time)', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    const { result, ctx } = await mountLanes({});
    act(() => { result.current.openForageChallenge('plains'); }); // the fixture carries the forage row
    expect(result.current.activeChallenge.id).toBe('wilderness-forage');

    let out;
    act(() => { out = result.current.rollCampEncounter({ terrain: 'plains' }); });
    expect(out.refused).toContain('challenge owns the table');
    expect(ctx.setPendingEvent).not.toHaveBeenCalled();
    // The roll never reached the frequency gate or the pool.
    expect(shouldTriggerEvent).not.toHaveBeenCalled();
  });

  // The owed beat rides the enforced forage instance (owner clarification
  // 2027-01-02: the encounter is a camp-night beat that fires AFTER the
  // foraging adjudication) — and the resolve lane rolls it the moment the
  // adjudication lands, with the GM's force variant bypassing the roll.
  it('resolving an owed camp-forage challenge rolls the night watch AFTER the foraging', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.05); // the combat band
    const { result, ctx } = await mountLanes({});
    act(() => { result.current.openForageChallenge('plains', true); });
    expect(result.current.activeChallenge.nightWatch).toBe(true);

    let resolved;
    act(() => { resolved = result.current.resolveChallenge('success'); });
    // The foraging resolved AND the owed beat fired through the pendingEvent lane.
    expect(resolved.outcome).toBe('success');
    expect(resolved.nightEncounter).toMatchObject({ type: 'combat', id: 'plains-combat-wolves' });
    expect(ctx.setPendingEvent).toHaveBeenCalledWith(expect.objectContaining({ id: 'plains-combat-wolves' }));
    expect(result.current.activeChallenge).toBeNull();
  });

  it('resolving a camp-forage challenge WITHOUT the owed beat rolls nothing', async () => {
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.05);
    const { result, ctx } = await mountLanes({});
    act(() => { result.current.openForageChallenge('plains', false); });
    let resolved;
    act(() => { resolved = result.current.resolveChallenge('success'); });
    expect(resolved.nightEncounter).toBeNull();
    expect(ctx.setPendingEvent).not.toHaveBeenCalled();
  });

  it('the owed beat\'s GM force arm fires bypassed at resolve time (the camp modal arms it)', async () => {
    shouldTriggerEvent.mockReturnValue(false); // the roll would say no
    randomSpy.mockReturnValue(0.05);
    const { result, ctx } = await mountLanes({});
    act(() => { result.current.openForageChallenge('plains', true); });
    // The camp modal's GM force door arms the owed beat on the shared key.
    act(() => { expect(result.current.forceCampNightWatch()).toBe(true); });
    expect(result.current.activeChallenge.nightForce).toBe(true);
    // Idempotent — a second press changes nothing.
    act(() => { expect(result.current.forceCampNightWatch()).toBe(true); });
    expect(result.current.activeChallenge.nightForce).toBe(true);
    let resolved;
    act(() => { resolved = result.current.resolveChallenge('success'); });
    expect(resolved.nightEncounter).toMatchObject({ type: 'combat' });
    expect(shouldTriggerEvent).not.toHaveBeenCalled();
    expect(ctx.setPendingEvent).toHaveBeenCalled();
  });

  it('forceCampNightWatch refuses when no owed camp beat is open', async () => {
    const { result } = await mountLanes({});
    // No challenge open at all.
    expect(result.current.forceCampNightWatch()).toBe(false);
    // A wander challenge is not the camp beat.
    loadTravelEvents.mockResolvedValue(EVENT_ROWS); // the challenge-bearing fixture
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy.mockReturnValue(0.9);
    const { result: r2 } = await mountLanes({});
    act(() => { r2.current.fireTravelInterrupt({ terrain: 'plains' }); });
    expect(r2.current.activeChallenge.source).toBe('wander');
    expect(r2.current.forceCampNightWatch()).toBe(false);
    // A camp challenge WITHOUT the owed watch (a healthy-day forage) is not
    // forceable either.
    const { result: r3 } = await mountLanes({});
    act(() => { r3.current.openForageChallenge('plains', false); });
    expect(r3.current.forceCampNightWatch()).toBe(false);
  });

  it('openForageChallenge reports whether it opened (the camp seam skips the watch when it did)', async () => {
    const { result } = await mountLanes({});
    expect(result.current.openForageChallenge('plains')).toBe(true);
    loadTravelChallenges.mockResolvedValue([]); // a cold pool refuses loudly
    const { result: r2 } = await mountLanes({});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(r2.current.openForageChallenge('plains')).toBe(false);
    errorSpy.mockRestore();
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

  it('records each attempt with the character modifier and tallies both lines', async () => {
    const { result } = await mountLanes({ characters: [HERO, { name: 'Second', computedStats: HERO.computedStats }] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    // Strength approach (index 0, DC 13); both characters carry Strength +3.
    let outA;
    act(() => { outA = result.current.rollChallengeApproach(0, 'Hero', 12); });    // 12+3 = 15 ≥ 13 → success
    expect(outA.attempt).toEqual({
      character: 'Hero', approachIndex: 0, roll: 12, modifier: 3, total: 15, success: true,
      ability: 'Strength', dc: 13,
    });
    let outB;
    act(() => { outB = result.current.rollChallengeApproach(0, 'Second', 5); });   // 5+3 = 8 < 13 → failure
    expect(outB.attempt).toEqual({
      character: 'Second', approachIndex: 0, roll: 5, modifier: 3, total: 8, success: false,
      ability: 'Strength', dc: 13,
    });
    expect(result.current.activeChallenge.successes).toBe(1);
    expect(result.current.activeChallenge.failures).toBe(1);
    expect(result.current.activeChallenge.attempts).toHaveLength(2);
    expect(result.current.activeChallenge.outcome).toBeNull();
  });

  it('the once-per-character gate refuses a second attempt with the reason', async () => {
    const { result } = await openChallenge();
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    let out;
    act(() => { out = result.current.rollChallengeApproach(0, 'Hero', 18); });
    expect(out.refused).toBe('Hero has already tried this approach.');
    expect(result.current.activeChallenge.attempts).toHaveLength(1);
  });

  // successesNeeded = 2 / failuresAllowed = 2 on the fixture puzzle-wagon def.
  // Roll math: STR DC 13 with +3 (d20 12 → 15 success; d20 1 → 4 fail); INT DC 12
  // with +1 (d20 15 → 16 success).
  it.each([
    {
      label: 'success',
      characters: [HERO, { name: 'B', computedStats: HERO.computedStats }, { name: 'C', computedStats: HERO.computedStats }],
      rolls: [[0, 'Hero', 12], [1, 'B', 15]],
      outcome: 'success', successes: 2, failures: 0,
    },
    {
      label: 'fail',
      characters: [HERO, { name: 'B', computedStats: HERO.computedStats }],
      rolls: [[0, 'Hero', 1], [0, 'B', 1]],
      outcome: 'fail', successes: 0, failures: 2,
    },
  ])('reaching the $label threshold DETERMINES the outcome', async ({ characters, rolls, outcome, successes, failures }) => {
    const { result } = await mountLanes({ characters });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    let out;
    for (const [approachIndex, characterName, roll] of rolls) {
      act(() => { out = result.current.rollChallengeApproach(approachIndex, characterName, roll); });
    }
    expect(out.outcome).toBe(outcome);
    expect(result.current.activeChallenge.outcome).toBe(outcome);
    expect(result.current.activeChallenge.successes).toBe(successes);
    expect(result.current.activeChallenge.failures).toBe(failures);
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
    // The spy received the functional updater — invoke it against a base.
    expect(ctx.setAccruedCost.mock.calls[0][0](5)).toBe(6);
    expect(resolved.outcome).toBe('partial');
    expect(resolved.effectsSummary).toBe('1 hex of travel lost');
    expect(result.current.activeChallenge).toBeNull();
    // Resumed the mode the challenge interrupted (remembered before the pause).
    expect(ctx.setTravelMode).toHaveBeenCalledWith(MODES.TRAVELING);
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

  it('an HP damage outcome clamps currentHitPoints at 0 (never negative)', async () => {
    getRuntimeValue.mockImplementation((name, prop) => (prop === 'currentHitPoints' ? 4 : prop === 'hitPoints' ? 20 : null));
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result } = await mountLanes({ travelRoute: route, characters: [HERO] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 1); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 1); });
    act(() => { result.current.resolveChallenge('fail'); });
    // Set-piece fail: 6 damage → 4 - 6 = -2, clamped to 0.
    expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'currentHitPoints', 0, 'test-campaign');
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
    shouldTriggerEvent.mockReturnValue(true);
    randomSpy = vi.spyOn(Math, 'random');
  });
  afterEach(() => randomSpy.mockRestore());

  it('records each fired id once (no duplicates)', async () => {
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

// Object-leak family (Class C family-extension — #2's proven shape): the
// attempt gate AND both outcome lanes key every identity/read/write by
// char.name. A roster entry without a usable non-empty string name is
// loudly skipped and can never match an attempt — the old `char.name || char`
// / `(c?.name || c)` fallbacks leaked the raw object as a store key or
// matched it BY REFERENCE.
describe('useTravelChallengeLanes — the object-leak family (#2 proven shape)', () => {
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

  it('a nameless roster entry is loudly skipped in the outcome lanes with ZERO object-keyed writes — the named entries proceed', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getRuntimeValue.mockImplementation((_name, prop) => (prop === 'currentHitPoints' ? 4 : prop === 'hitPoints' ? 20 : null));
    const nameless = { computedStats: HERO.computedStats }; // corrupt roster entry — no name
    const route = { id: 'w', name: 'X', archetype: null, danger: 4, knowledge: [], journeyChallenge: { hex: { col: 5, row: 5 } } };
    const { result } = await mountLanes({ travelRoute: route, characters: [HERO, nameless] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains', nextHex: { col: 5, row: 5 } }); });
    // Fail the set-piece: 2 failures (failuresAllowed 2) → hp damage 6 + exhaustion +1.
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 1); });
    act(() => { result.current.rollChallengeApproach(1, 'Hero', 1); });
    act(() => { result.current.resolveChallenge('fail'); });
    // The named entry proceeds through BOTH lanes.
    expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'exhaustionLevel', 1, 'test-campaign');
    expect(setRuntimeValue).toHaveBeenCalledWith('Hero', 'currentHitPoints', 0, 'test-campaign');
    // The nameless entry: zero writes under ANY key — its raw object is never
    // a store key (the old fallback keyed every read/write by it).
    for (const call of setRuntimeValue.mock.calls) expect(typeof call[0]).toBe('string');
    expect(errorSpy.mock.calls.some(c => String(c[0]).includes('without a usable name'))).toBe(true);
    errorSpy.mockRestore();
  });

  it('the gate refuses a corrupt (non-string) characterName and a nameless roster entry can never match an attempt', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = await mountLanes({ characters: [HERO, { computedStats: HERO.computedStats }] });
    act(() => { result.current.fireTravelInterrupt({ terrain: 'plains' }); });
    // A non-string characterName is refused visibly at the gate — the old
    // `(c?.name || c)` predicate could match a leaked object BY REFERENCE.
    expect(result.current.rollChallengeApproach(0, null, 10).refused).toBe('No usable character name for this attempt.');
    expect(result.current.rollChallengeApproach(0, { name: 'Hero' }, 10).refused).toBe('No usable character name for this attempt.');
    // The named entry still rolls through a roster that carries a nameless entry.
    act(() => { result.current.rollChallengeApproach(0, 'Hero', 12); });
    expect(result.current.activeChallenge.attempts[0].character).toBe('Hero');
    errorSpy.mockRestore();
  });
});
