// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:08:30
// Lane: startSavedEncounterFromMap — the shared start-from-map engine
// (encounter-map-bindings Phase 0). The three map doors (indoor token menu,
// hex marker menu, POI/building popover) ride THIS service; the pinned
// contract here is the byte-identity with the EB "Join Encounter" lane:
// the HYDRATED roster handoff (saved refs resolved through the shared
// monsterRefHydration rule before the join — bug-map-door-join-fabricates-
// monster-stats: raw refs would fabricate AC 10 / HP 10 / null size+speed),
// the joined log-row shape, the savedEncounterName loot-ledger stamp, and
// the validate-first refusals (loud console.error + throw, zero board
// writes). The downstream board stamp itself is pinned in
// encounterToInitiative.saved-encounter-stamp.test.js — this lane only owns
// the handoff contract and the refusals.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  loadEncounter: vi.fn(),
  addMonstersToInitiative: vi.fn(),
  loadMonsters: vi.fn(),
}));

// The real formatEncounterName is pure (slug → Title Case) — keep it; only
// the fetch lanes are mocked.
vi.mock('./encountersService.js', async () => {
  const actual = await vi.importActual('./encountersService.js');
  return { ...actual, loadEncounter: (...args) => h.loadEncounter(...args) };
});
vi.mock('./encounterToInitiative.js', () => ({
  addMonstersToInitiative: (...args) => h.addMonstersToInitiative(...args),
}));
// The bestiary source — the same /data/monsters.json lane the EB's
// useMonstersData hook feeds resolveMonsterRefs. Mocked so the hydration
// pin asserts the rows that REACH the join lane, not a 3 MB fetch.
vi.mock('../ui/dataLoader.js', () => ({
  loadMonsters: (...args) => h.loadMonsters(...args),
}));

import { startSavedEncounterFromMap } from './startEncounterFromMap.js';

const ROSTER = [
  { index: 'goblin', name: 'Goblin', qty: 2 },
  { index: 'wolf', name: 'Wolf', qty: 1 },
];
// Mocked bestiary slice mirroring the REAL /data/monsters.json rows (goblin
// AC 15 / 7 HP / Small / walk 30; wolf AC 12 / 11 HP / Medium / walk 40) —
// the hydration pin locks the exact stats the live map-door join used to
// fabricate (AC 10 / 10-10 HP / null size+speed).
const BESTIARY = [
  { index: 'goblin', name: 'Goblin', armor_class: 15, hit_points: 7, size: 'Small', type: 'humanoid', speed: { walk: '30 ft.' }, xp: 50 },
  { index: 'wolf', name: 'Wolf', armor_class: 12, hit_points: 11, size: 'Medium', type: 'Beast', speed: { walk: '40 ft.' }, xp: 50 },
];
const CHARACTERS = [{ name: 'Alice' }, { name: 'Bob' }];

let errorSpy;
beforeEach(() => {
  vi.clearAllMocks();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  h.addMonstersToInitiative.mockResolvedValue({});
  h.loadMonsters.mockResolvedValue(BESTIARY);
});

describe('startSavedEncounterFromMap — the happy join', () => {
  it('hydrates the SAVED refs into bestiary rows before the join (the fabricated-stats fix)', async () => {
    h.loadEncounter.mockResolvedValue({ name: 'goblin-ambush', selectedMonsters: ROSTER });

    const result = await startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'goblin-ambush', characters: CHARACTERS,
    });

    expect(h.loadEncounter).toHaveBeenCalledWith('test-campaign', 'goblin-ambush');
    // The rows that REACH the join lane carry the bestiary stats — the raw
    // {index,name,qty} refs would fabricate AC 10 / HP 10 / null size+speed
    // (the bug-map-door-join-fabricates-monster-stats fabrication points).
    expect(h.addMonstersToInitiative).toHaveBeenCalledWith(
      [
        { ...BESTIARY[0], qty: 2 },
        { ...BESTIARY[1], qty: 1 },
      ],
      CHARACTERS,
      'test-campaign',
      {
        type: 'encounter',
        action: 'joined',
        encounterName: 'Goblin Ambush',
        monsters: ['2x Goblin', '1x Wolf'],
      },
      { savedEncounterName: 'Goblin Ambush' },
    );
    expect(result).toEqual({ title: 'Goblin Ambush', count: 2 });
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('an unknown index keeps the raw ref (joinable — the EB load lane ref-fallback face)', async () => {
    h.loadEncounter.mockResolvedValue({
      name: 'homebrew-fight',
      selectedMonsters: [{ index: 'not-in-bestiary', name: 'Homebrew Beast', qty: 1 }],
    });

    await startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'homebrew-fight', characters: CHARACTERS,
    });

    // Ref-fallback: unknown indices stay joinable as the raw ref + qty —
    // the shared hydration rule's existing face, unchanged by the fix.
    expect(h.addMonstersToInitiative.mock.calls[0][0]).toEqual([
      { index: 'not-in-bestiary', name: 'Homebrew Beast', qty: 1 },
    ]);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('a qty-less row reads 1x (the EB label idiom)', async () => {
    h.loadEncounter.mockResolvedValue({ name: 'lone-wolf', selectedMonsters: [{ index: 'wolf', name: 'Wolf' }] });

    await startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'lone-wolf', characters: CHARACTERS,
    });

    expect(h.addMonstersToInitiative.mock.calls[0][3].monsters).toEqual(['1x Wolf']);
  });
});

describe('startSavedEncounterFromMap — validate-first refusals (zero board writes)', () => {
  // Both falsy shapes of the roster guard — an empty roster, and a row with
  // no roster field at all — are the same loud refusal with zero board
  // writes. The guard reads the RAW saved shape and fires BEFORE the
  // bestiary load — a refused ask never fetches monsters.
  it.each([
    ['an empty roster', { name: 'empty-fight', selectedMonsters: [] }],
    ['a missing roster field', { name: 'weird-row' }],
  ])('refuses a saved row with %s loudly and never touches the board', async (_label, saved) => {
    h.loadEncounter.mockResolvedValue(saved);

    await expect(startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: saved.name, characters: CHARACTERS,
    })).rejects.toThrow(/has no monster roster/);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(h.addMonstersToInitiative).not.toHaveBeenCalled();
    expect(h.loadMonsters).not.toHaveBeenCalled();
  });

  it('refuses malformed arguments before any fetch', async () => {
    await expect(startSavedEncounterFromMap({
      campaignName: '', encounterName: 'goblin-ambush', characters: CHARACTERS,
    })).rejects.toThrow(/campaign and encounter names are required/);
    await expect(startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: '  ', characters: CHARACTERS,
    })).rejects.toThrow(/campaign and encounter names are required/);
    await expect(startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'goblin-ambush', characters: null,
    })).rejects.toThrow(/character roster is unavailable/);
    expect(h.loadEncounter).not.toHaveBeenCalled();
    expect(h.addMonstersToInitiative).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(3);
  });

  it('a load failure (404/network) propagates untouched — the service layer owns the one log line', async () => {
    h.loadEncounter.mockRejectedValue(new Error('Failed to load encounter'));

    await expect(startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'gone-fight', characters: CHARACTERS,
    })).rejects.toThrow('Failed to load encounter');
    expect(errorSpy).not.toHaveBeenCalled();
    expect(h.addMonstersToInitiative).not.toHaveBeenCalled();
  });
});
