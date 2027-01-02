// bug-travel-event-tune-multi-apply (lane-level lock): one observed GM press
// on the event dialog's Wolf stepper applied the tune THREE times to the
// shared travel-pendingEvent key (qty 3→4→5→6 across three internally-
// consistent writes, requests 3917/3918/3920) — the tune lane was re-entered
// and re-incremented whatever state the render-time closure happened to hold,
// putting a roster the GM never authored into the spawn authority (Accept
// mints exactly the stored roster). The stale-base law (owner fix direction,
// 2027-01-02): the tune's base is re-read from the LIVE store at press time —
// the closure alone is never trusted — and a tune whose base diverges from the
// stored truth is refused inside tuneEncounterRoster (loud console.error, zero
// writes) instead of re-applying against stale bytes.
// Owned ELSEWHERE — do not duplicate here: the refusal faces + recompute math
// (services/campaign/travelEventTuning.test.js); the prose-follows-roster law
// (useTravelManagement.combat-event-prose.test.js).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

// The lanes hook's mount pool warm-up must not fetch; the picker stays REAL
// (this rig never fires an event — it seeds the stored key directly).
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

// The stash-rations mount effect reads the party inventory over fetch; the
// inert global fetch's empty payload would fire normalizeInventory's loud
// console.error mid-census. The inventory lane is UNRELATED to the tune lane —
// mock it to a clean empty ledger so the console census is deterministic.
vi.mock('../../services/campaign/inventoryService.js', () => ({
  loadInventory: vi.fn(() => Promise.resolve({ currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: [] })),
  normalizeInventory: vi.fn((raw) => (raw && typeof raw === 'object' ? raw : { currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: [] })),
}));

// importOriginal keeps the REAL calculateXPThreshold/getDifficultyLabel —
// the tune recompute (travelEventTuning) imports them from this module; only
// the fire lane's suggestion generator is overridden here (and never called —
// this rig seeds the stored key directly).
vi.mock('../../services/encounters/encounterGenerator.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    generateEncounterSuggestions: vi.fn(() => []),
  };
});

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
    // STORE-AWARE (the prose test's static null would blind the lane's
    // press-time read): the tune lane reads the LIVE stored truth here.
    getRuntimeValue: vi.fn((characterKey, propertyName) => {
      const store = _stores.get(characterKey);
      return store && store.has(propertyName) ? store.get(propertyName) : null;
    }),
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

const { setRuntimeValue } = await import('../runtime/useRuntimeState.js');
const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => errorSpy.mockClear());

// The fired-event shape the fire lane stores (enhanceCombatEvent's encounter
// rows carry the bestiary xp). 3×Wolf + 2×Goblin — the bug file's rig roster.
const makeEvent = (wolfQty = 3) => ({
  id: 'qa-tune-stale-base-probe',
  type: 'combat',
  terrain: 'plains',
  title: 'Wolves and Goblins',
  description: 'Three wolves and two goblins emerge from the brush.',
  encounter: {
    monsters: [
      { index: 'wolf', name: 'Wolf', qty: wolfQty, xp: 50, type: 'beast' },
      { index: 'goblin', name: 'Goblin', qty: 2, xp: 50, type: 'humanoid' },
    ],
    totalXP: (wolfQty + 2) * 50,
    monsterCount: wolfQty + 2,
    difficultyLabel: 'Easy',
  },
});

describe('useTravelManagement — adjustPendingEventMonster stale-base law', () => {
  const baseArgs = {
    hexCols: 10,
    hexRows: 10,
    terrain: { '0,0': 'plains', '1,0': 'plains' },
    partyPosition: { col: 0, row: 0 },
    onPartyMove: vi.fn(),
    weather: null,
    monsters: [{ name: 'Wolf' }, { name: 'Goblin' }],
    playerLevels: [4, 4, 4, 4],
    roads: [],
    characters: [{ name: 'Hero' }],
    campaignName: 'test-campaign',
  };

  // Seed the stored key the way the fire lane leaves it (event + paused mode),
  // then mount: useSyncedState adopts the stored bytes at mount — the hook's
  // closure and the store hold the SAME event (the settled single-tab shape).
  // The write census + console census clear AFTER the mount settles so a press
  // is judged from a zero baseline.
  function mountWithStoredEvent(event) {
    _stores.set('campaign', new Map([
      ['travel-pendingEvent', event],
      ['travel-mode', 'paused'],
    ]));
    const rendered = renderHook(() => useTravelManagement(baseArgs));
    setRuntimeValue.mockClear();
    errorSpy.mockClear();
    return rendered;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    _stores.clear();
    _listeners.clear();
  });

  it('a press whose closure base diverges from the stored event is REFUSED — zero writes, loud, state untouched', () => {
    const stored = makeEvent(3);
    const { result } = mountWithStoredEvent(stored);
    expect(result.current.pendingEvent).toEqual(stored);

    // Simulate the re-entry state: the store moved on (a newer write landed /
    // an echo adopted newer bytes) WITHOUT the press's closure adopting it —
    // the closure still holds the mount-time event while the store holds
    // divergent bytes. A direct store write (no notify) is exactly that shape.
    const divergent = makeEvent(9);
    _stores.get('campaign').set('travel-pendingEvent', divergent);
    setRuntimeValue.mockClear();

    let pressed;
    act(() => { pressed = result.current.adjustPendingEventMonster(0, 1); });

    expect(pressed).toBe(false);
    // ZERO writes: the refusal ships nothing — the stored bytes survive intact.
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(_stores.get('campaign').get('travel-pendingEvent')).toEqual(divergent);
    // Loud refusal naming the stale base (the module's console.error rides up).
    expect(errorSpy).toHaveBeenCalled();
    expect(errorSpy.mock.calls.at(-1)[0]).toContain('stale base');
    // The hook's own state is untouched (no optimistic write landed).
    expect(result.current.pendingEvent).toEqual(stored);
  });

  it('a consumed event (stored key gone) refuses a late press — zero writes', () => {
    const stored = makeEvent(3);
    const { result } = mountWithStoredEvent(stored);

    // Accept/Skip consumed the event between render and press: the store holds
    // null while the dialog's closure still carries the event.
    _stores.get('campaign').set('travel-pendingEvent', null);
    setRuntimeValue.mockClear();

    let pressed;
    act(() => { pressed = result.current.adjustPendingEventMonster(0, 1); });

    expect(pressed).toBe(false);
    expect(setRuntimeValue).not.toHaveBeenCalled();
    expect(errorSpy.mock.calls.at(-1)[0]).toContain('stale base');
  });

  it('a settled press writes exactly once, and a rapid same-tab chain never false-refuses (the 8-press ride shape)', () => {
    const stored = makeEvent(3);
    const { result } = mountWithStoredEvent(stored);
    setRuntimeValue.mockClear();

    // Press 1: closure base === stored truth → one write, qty 3→4, totalXP
    // recomputed (4×50 + 2×50 = 300).
    let pressed;
    act(() => { pressed = result.current.adjustPendingEventMonster(0, 1); });
    expect(pressed).toBe(true);
    expect(setRuntimeValue).toHaveBeenCalledTimes(1);
    expect(result.current.pendingEvent.encounter.monsters[0].qty).toBe(4);
    expect(result.current.pendingEvent.encounter.totalXP).toBe(300);

    // Press 2 (the re-rendered callback): the optimistic write lane keeps the
    // closure base and the stored truth EQUAL at every settled press — the
    // second press tunes the FIRST's output (qty 5, 350 XP), never refused.
    act(() => { pressed = result.current.adjustPendingEventMonster(0, 1); });
    expect(pressed).toBe(true);
    expect(setRuntimeValue).toHaveBeenCalledTimes(2);
    expect(result.current.pendingEvent.encounter.monsters[0].qty).toBe(5);
    expect(result.current.pendingEvent.encounter.totalXP).toBe(350);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});