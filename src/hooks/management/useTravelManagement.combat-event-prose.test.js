// @maintained-by-ai 2026-12-06
// Wander-encounter prose propagation (owner ruling 2026-12-06,
// bug-travel-wander-event-roster-ignores-description): once
// enhanceCombatEvent substitutes the party-matched roster, the GENERATED
// title/description must ride EVERY channel consumers read — the advance
// result (HexMap stamps its advance_with_event row from it), the stored
// travel-pendingEvent bytes (cross-client adoption + the dialog), the
// travel-lastMessage `⚡ <title>` header, the acceptEvent return (the
// event_accept / auto-encounter audit source), and rerollEvent's
// replacement. The event_skip/event_reroll rows log the SAME pendingEvent
// object HexMap reads, so their eventTitle equals the generated title by
// that mirror (HexMap's logTravel pin + these bytes are the closed chain).
import { describe, it, expect, vi, beforeEach } from 'vitest';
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
    setRuntimeObject: vi.fn(),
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

describe('useTravelManagement — combat event prose follows the chosen roster', () => {
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '1,0': 'hills', '2,0': 'hills' },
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
    act(() => { result.current.setDestinationAndPath({ col: 2, row: 0 }); });
    shouldTriggerEvent.mockReturnValue(true);
    let res;
    act(() => { res = result.current.advanceOneHex(); });
    return res;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
    shouldTriggerEvent.mockReturnValue(false);
    pickTravelEvent.mockReturnValue({ instance: HILL_GIANT_SEED, reskinned: false });
    generateEncounterSuggestions.mockReturnValue([{
      monsters: COCKATRICE_ROSTER,
      difficultyLabel: 'Easy',
      totalXP: 176,
    }]);
  });

  it('advance result, pendingEvent bytes and lastMessage all carry the generated prose', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    const res = advanceIntoEvent(result);

    expect(res.event.title).toBe('Pack of Cockatrices');
    expect(res.event.description).toBe(
      'Four cockatrices appear among the rocky slopes, cutting off the path ahead.');
    expect(res.event.title).not.toMatch(/hill giant/i);
    expect(res.event.description).not.toMatch(/giant|tree/i);
    // The roster stays the difficulty authority (generated from the CR suggestion).
    expect(res.event.encounter.monsters).toEqual([
      { index: 'cockatrice', name: 'Cockatrice', qty: 4 },
    ]);
    // Stored travel-pendingEvent bytes (cross-client tabs adopt the same story).
    expect(result.current.pendingEvent.title).toBe('Pack of Cockatrices');
    expect(result.current.pendingEvent.description).toBe(res.event.description);
    // Travel panel header line.
    expect(result.current.lastMessage).toBe('⚡ Pack of Cockatrices');
  });

  it('acceptEvent returns the generated-title event the event_accept row stamps', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    advanceIntoEvent(result);

    let accepted;
    act(() => { accepted = result.current.acceptEvent(); });
    expect(accepted.title).toBe('Pack of Cockatrices');
    expect(accepted.encounter.monsters.map(m => m.name)).toEqual(['Cockatrice']);
  });

  it('rerollEvent replaces the pending event with regenerated prose, and skip clears it', () => {
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    advanceIntoEvent(result);

    act(() => { result.current.rerollEvent(); });
    expect(result.current.pendingEvent.title).toBe('Pack of Cockatrices');
    expect(result.current.lastMessage).toBe('⚡ Pack of Cockatrices');

    act(() => { result.current.skipEvent(); });
    expect(result.current.pendingEvent).toBeNull();
  });

  it('a single-monster roster reads singular', () => {
    generateEncounterSuggestions.mockReturnValue([{
      monsters: [{ index: 'hill-giant', name: 'Hill Giant', qty: 1, type: 'Giant', size: 'Huge' }],
      difficultyLabel: 'Medium',
      totalXP: 1100,
    }]);
    const { result } = renderHook(() => useTravelManagement(baseArgs));
    const res = advanceIntoEvent(result);

    expect(res.event.title).toBe('Hill Giant');
    expect(res.event.description).toBe(
      'A lone hill giant appears among the rocky slopes, cutting off the path ahead.');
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
    const { result } = renderHook(() => useTravelManagement({ ...baseArgs, monsters: [] }));
    const res = advanceIntoEvent(result);
    expect(res.event.title).toBe('Hill Giant');
    expect(res.event.encounter).toBeUndefined();

    // Suggestions empty for this terrain/party → the seed survives unchanged.
    generateEncounterSuggestions.mockReturnValue([]);
    const { result: r2 } = renderHook(() => useTravelManagement(baseArgs));
    const res2 = advanceIntoEvent(r2);
    expect(res2.event.title).toBe('Hill Giant');
    expect(res2.event.description).toBe(HILL_GIANT_SEED.description);
    expect(res2.event.encounter).toBeUndefined();
  });
});
