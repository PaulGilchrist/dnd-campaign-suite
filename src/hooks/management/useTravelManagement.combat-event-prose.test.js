// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Wander-encounter prose propagation (owner ruling 2026-12-06,
// bug-travel-wander-event-roster-ignores-description): once
// enhanceCombatEvent substitutes the party-matched roster, the GENERATED
// title/description must ride EVERY channel consumers read — the advance
// result (HexMap stamps its advance_with_event row from it), the stored
// travel-pendingEvent bytes (cross-client adoption + the dialog), the
// travel-lastMessage `⚡ <title>` header, the acceptEvent return (the
// event_accept / auto-encounter audit source), and rerollEvent's
// replacement (a re-fire must tell the NEW roster's story).
// Owned ELSEWHERE — do not duplicate here: the prose builder's wording
// (services/campaign/travelEventProse.test.js); the encounter payload +
// generator-arguments contract and the reroll budget
// (useTravelManagement.test.js); the skip/clearEvent legs
// (useTravelManagement.test.js + useTravelManagement.traveling-phase.test.js).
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

// Travel-events-expansion: the fire lane's event SOURCE is the pool picker
// (pickTravelEvent); mock it to the seeded combat fixture (everything else in
// travelEventPool stays REAL). The dataLoader mock keeps the lanes hook's
// mount pool warm-up from fetching.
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

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn(async () => {}),
}));

var _stores;
var _listeners;

vi.mock('../runtime/useRuntimeState.js', () => {
  if (!_stores) {
    _stores = new Map();
    _listeners = new Map();
  }
  function notify(characterKey) {
    const set = _listeners.get(characterKey);
    if (set) set.forEach(fn => fn());
  }
  return {
    getRuntimeValue: vi.fn(() => null),
    // Faithful store-first simulation (useRuntimeState.js setRuntimeObject):
    // commit each key locally AND notify listeners so useSyncedState re-reads.
    // A no-op here would strand the arm batch (travel-mode/owner/budget) out
    // of the synced state, leaving the step's store-read budget gate blind.
    setRuntimeObject: vi.fn((characterKey, fullObject) => {
      if (!fullObject || typeof fullObject !== 'object') return;
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      const store = _stores.get(characterKey);
      let changed = false;
      for (const [key, value] of Object.entries(fullObject)) {
        if (!store.has(key) || store.get(key) !== value) {
          store.set(key, value);
          changed = true;
        }
      }
      if (changed) notify(characterKey);
    }),
    hasRuntimeValue: vi.fn(() => false),
    setRuntimeValue: vi.fn((characterKey, propertyName, value) => {
      if (!_stores.has(characterKey)) _stores.set(characterKey, new Map());
      _stores.get(characterKey).set(propertyName, value);
      notify(characterKey);
    }),
    getStore: vi.fn((key) => {
      if (!_stores.has(key)) _stores.set(key, new Map());
      return _stores.get(key);
    }),
    // useSyncedState (the hook's write lane) registers update listeners here.
    listeners: _listeners,
  };
});

vi.mock('../../services/combat/automation/automationService.js', () => ({
  hasSelfRestoration: vi.fn(() => false),
}));

const { shouldTriggerEvent } = await import('../../services/campaign/randomEventService.js');
const { pickTravelEvent } = await import('../../services/campaign/travelEventPool.js');
const { generateEncounterSuggestions } = await import('../../services/encounters/encounterGenerator.js');

// The Hill Giant seed the owner witnessed over a 4× cockatrice roster.
const HILL_GIANT_SEED = {
  type: 'combat',
  title: 'Hill Giant',
  description: 'A lone hill giant lumbers over a ridge, a uprooted tree over one shoulder. It grunts at the intruders.',
};
const COCKATRICE_ROSTER = [
  { index: 'cockatrice', name: 'Cockatrice', qty: 4, type: 'Monstrosity', size: 'Small' },
];
const COCKATRICE_SUGGESTION = {
  monsters: COCKATRICE_ROSTER,
  difficultyLabel: 'Easy',
  totalXP: 176,
};
// The reroll's second draw — a DIFFERENT roster, so "regenerated prose"
// is observable (two identical rosters would pass even if the reroll never
// re-ran the suggestion lane).
const WOLF_SUGGESTION = {
  monsters: [{ index: 'wolf', name: 'Wolf', qty: 3, type: 'Beast' }],
  difficultyLabel: 'Easy',
  totalXP: 150,
};

describe('useTravelManagement — combat event prose follows the chosen roster', () => {
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    // {0,0} is the party's (static) hex in the manual-step model — the reroll
    // reads the terrain THERE, so it stays hills like the stepped hex and the
    // prose story is unchanged.
    terrain: { '0,0': 'hills', '1,0': 'hills', '2,0': 'hills' },
    partyPosition: { col: 0, row: 0 },
    onPartyMove: vi.fn(),
    weather: null,
    monsters: [{ name: 'Cockatrice' }],
    playerLevels: [3, 3, 3],
    roads: [],
    characters: [{ name: 'Hero' }],
    campaignName: 'test-campaign',
  };

  function advanceIntoEvent(result) {
    act(() => { result.current.startPlanning(); });
    shouldTriggerEvent.mockReturnValue(true);
    let res;
    act(() => { res = result.current.stepToHex({ col: 1, row: 0 }); });
    return res;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    shouldTriggerEvent.mockReturnValue(false);
    pickTravelEvent.mockReturnValue({ instance: HILL_GIANT_SEED, reskinned: false });
    generateEncounterSuggestions.mockReturnValue([COCKATRICE_SUGGESTION]);
  });

  it('advance result, pendingEvent bytes and lastMessage all carry the generated prose', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    const res = advanceIntoEvent(result);

    // The seed says "Hill Giant"; the party-matched roster says 4×
    // cockatrice — the prose must tell the roster's story on the return
    // bytes, the stored cross-client bytes AND the panel header at once.
    expect(res.event.title).toBe('Pack of Cockatrices');
    expect(res.event.description).toBe(
      'Four cockatrices appear among the rocky slopes, cutting off the path ahead.');
    expect(result.current.pendingEvent.title).toBe('Pack of Cockatrices');
    expect(result.current.pendingEvent.description).toBe(res.event.description);
    expect(result.current.lastMessage).toBe('⚡ Pack of Cockatrices');
  });

  it('acceptEvent returns the generated-title event the event_accept row stamps', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    advanceIntoEvent(result);

    let accepted;
    act(() => { accepted = result.current.acceptEvent(); });
    expect(accepted.title).toBe('Pack of Cockatrices');
  });

  it('rerollEvent replaces the pending event with the NEW roster\'s prose', () => {
    // Advance draws the cockatrice roster; the reroll re-fires the lane and
    // draws a DIFFERENT roster — every channel must tell the new story.
    generateEncounterSuggestions
      .mockReturnValueOnce([COCKATRICE_SUGGESTION])
      .mockReturnValueOnce([WOLF_SUGGESTION]);
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    advanceIntoEvent(result);
    expect(result.current.pendingEvent.title).toBe('Pack of Cockatrices');

    act(() => { result.current.rerollEvent(); });
    expect(result.current.pendingEvent.title).toBe('Pack of Wolves');
    expect(result.current.pendingEvent.description).toBe(
      'Three wolves appear among the rocky slopes, cutting off the path ahead.');
    expect(result.current.pendingEvent.encounter.monsters).toEqual([
      { index: 'wolf', name: 'Wolf', qty: 3 },
    ]);
    expect(result.current.lastMessage).toBe('⚡ Pack of Wolves');
  });

  it('non-combat events keep their authored prose untouched', () => {
    pickTravelEvent.mockReturnValue({
      instance: {
        type: 'discovery',
        title: 'Cave Entrance',
        description: 'Behind a curtain of moss, the party finds the mouth of a cave.',
      },
      reskinned: false,
    });
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    const res = advanceIntoEvent(result);

    expect(res.event.title).toBe('Cave Entrance');
    expect(res.event.description).toBe('Behind a curtain of moss, the party finds the mouth of a cave.');
    expect(res.event.encounter).toBeUndefined();
    expect(generateEncounterSuggestions).not.toHaveBeenCalled();
  });

  it('keeps the seeded prose when nothing can be composed (no roster to describe)', () => {
    // No monster bestiary loaded → enhancement short-circuits before the roll.
    const { result: r1, unmount: unmountR1 } = renderHook(() => useTravelManagement({ ...baseArgs, monsters: [] }));
    const res = advanceIntoEvent(r1);
    expect(res.event.title).toBe('Hill Giant');
    expect(res.event.description).toBe(HILL_GIANT_SEED.description);
    expect(res.event.encounter).toBeUndefined();

    // The two halves are INDEPENDENT hook instances: the first scenario's
    // open pendingEvent rides the shared store, and the manual-step model's
    // open-interrupt guard (an open event owns the table) would refuse the
    // second scenario's step. Clear the store so the second half mounts on
    // idle bytes — the prose lane under test is untouched.
    unmountR1();
    _stores.clear();

    // Suggestions empty for this terrain/party → the seed survives unchanged.
    generateEncounterSuggestions.mockReturnValue([]);
    const { result: r2 } = renderHook(() => useTravelManagement(baseArgs));
    const res2 = advanceIntoEvent(r2);
    expect(res2.event.title).toBe('Hill Giant');
    expect(res2.event.description).toBe(HILL_GIANT_SEED.description);
    expect(res2.event.encounter).toBeUndefined();
  });
});