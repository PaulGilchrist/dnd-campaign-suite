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
// writes). Owner ruling 2027-01-01 (no-fallback law) makes the hydration
// rule the REFUSAL SEAM (bug-unresolved-monster-index-loud-refusal): an
// unresolved row refuses loudly — zero join-lane calls — UNLESS it resolves
// as a stat-bearing campaign NPC (npcHasStatBlock: numeric AC + positive
// HP), which joins with the NPC's REAL stats (dice-formatted HP resolved to
// its leading total, never a dice string). The old ref-fallback pin
// ("an unknown index keeps the raw ref") is SUPERSEDED and migrated below.
// The downstream board stamp itself is pinned in
// encounterToInitiative.saved-encounter-stamp.test.js — this lane only owns
// the handoff contract and the refusals.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  loadEncounter: vi.fn(),
  addMonstersToInitiative: vi.fn(),
  loadMonsters: vi.fn(),
  loadNPCs: vi.fn(),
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
// The campaign-NPC source the hydration rule's exception leg consults
// (npcsService.loadNPCs — the QuickNpcSpawn lane's source; wrapped
// { npcs:[...] } envelope). Mocked for the same reason as the bestiary:
// the pins assert the NPC rows that REACH the join lane, not a network call.
vi.mock('../npcs/npcsService.js', () => ({
  loadNPCs: (...args) => h.loadNPCs(...args),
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
  // Default: no campaign NPCs — the exception leg starts empty; the NPC pins
  // below override it.
  h.loadNPCs.mockResolvedValue({ npcs: [] });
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
    // The fully-resolvable happy path pays NO NPC-lane fetch — the exception
    // leg is consulted only when a bestiary miss exists (byte-parity rows,
    // zero extra requests).
    expect(h.loadNPCs).not.toHaveBeenCalled();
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

// Owner ruling 2027-01-01 (no-fallback law —
// bug-unresolved-monster-index-loud-refusal): the old ref-fallback face
// ("an unknown index keeps the raw ref, joinable" — superseded pin, migrated
// here) is DEAD — the join lane fabricates stats for a raw ref, so the
// shared hydration rule is the REFUSAL SEAM and an unresolved row refuses
// loudly BEFORE any board write. These three pins are the ruling's whole
// contract at the map doors: refuse / NPC exception / statless-NPC refuse.
describe('startSavedEncounterFromMap — owner ruling 2027-01-01: unresolved rows refuse loudly, stat-bearing NPCs are the exception', () => {
  it('refuses an unresolved non-NPC index loudly — zero join-lane calls, zero board writes', async () => {
    h.loadEncounter.mockResolvedValue({
      name: 'homebrew-fight',
      selectedMonsters: [{ index: 'not-in-bestiary', name: 'Homebrew Beast', qty: 1 }],
    });

    await expect(startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'homebrew-fight', characters: CHARACTERS,
    })).rejects.toThrow(/Encounter refused — "Homebrew Beast"/);
    // Validate-first: the rule names the row loudly, the NPC exception was
    // actually CONSULTED (not skipped), and the join lane was NEVER reached —
    // zero board writes, never a false join claim.
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('Homebrew Beast');
    expect(h.loadNPCs).toHaveBeenCalledWith('test-campaign');
    expect(h.addMonstersToInitiative).not.toHaveBeenCalled();
  });

  it("joins an unresolved index that matches a stat-bearing campaign NPC with the NPC's REAL stats", async () => {
    // The ruling's ONE exception: the row is not a bestiary entry, but it
    // resolves as a campaign NPC carrying the minimum required combat stats
    // (npcHasStatBlock: numeric AC + positive HP — the QuickNpcSpawn gate).
    // The dice-formatted hitPoints "18 (4d8)" must land as the RESOLVED
    // number 18 — never the dice string, never the join lane's 10.
    const npc = {
      name: 'Cap Drill Sergeant',
      armorClass: 14,
      hitPoints: '18 (4d8)',
      hitDice: '4d8',
      speed: { walk: '30 ft.' },
      classRole: 'Drill Sergeant',
      initiativeBonus: '+1',
    };
    h.loadEncounter.mockResolvedValue({
      name: 'sergeant-escort',
      selectedMonsters: [{ index: 'not-a-bestiary-index', name: 'Cap Drill Sergeant', qty: 1 }],
    });
    h.loadNPCs.mockResolvedValue({ npcs: [npc] });

    await startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'sergeant-escort', characters: CHARACTERS,
    });

    expect(h.addMonstersToInitiative).toHaveBeenCalledTimes(1);
    const [joined, , , joinLogEntry] = h.addMonstersToInitiative.mock.calls[0];
    expect(joined).toHaveLength(1);
    const [row] = joined;
    expect(row.name).toBe('Cap Drill Sergeant');
    expect(row.armor_class).toBe(14);   // the NPC's real AC — never the fabricated 10
    expect(row.hit_points).toBe(18);    // resolved number — never "18 (4d8)", never 10
    expect(row.qty).toBe(1);
    expect(row.size).toBe('Medium');
    expect(row.speed).toEqual({ walk: '30 ft.' });
    // The join claim names the REAL NPC — never a fabricated roster label.
    expect(joinLogEntry.monsters).toEqual(['1x Cap Drill Sergeant']);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('refuses an unresolved index whose name matches an NPC WITHOUT the minimum combat stats', async () => {
    // npcHasStatBlock is the ruling's gate: a name-only NPC (no numeric AC,
    // no positive HP — the statless-NPC face) is NOT the exception; the row
    // refuses exactly like a non-NPC miss.
    h.loadEncounter.mockResolvedValue({
      name: 'statless-escort',
      selectedMonsters: [{ index: 'not-in-bestiary', name: 'Marta Copperkettle', qty: 1 }],
    });
    h.loadNPCs.mockResolvedValue({ npcs: [{ name: 'Marta Copperkettle', armorClass: null, hitPoints: null }] });

    await expect(startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'statless-escort', characters: CHARACTERS,
    })).rejects.toThrow(/Encounter refused — "Marta Copperkettle"/);
    expect(h.addMonstersToInitiative).not.toHaveBeenCalled();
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
