// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:08:30
// Lane: startSavedEncounterFromMap — the shared start-from-map engine
// (encounter-map-bindings Phase 0). The three map doors (indoor token menu,
// hex marker menu, POI/building popover) ride THIS service; the pinned
// contract here is the byte-identity with the EB "Join Encounter" lane:
// the joined log-row shape, the savedEncounterName loot-ledger stamp, and
// the validate-first refusals (loud console.error + throw, zero board writes).
// The downstream board stamp itself is pinned in
// encounterToInitiative.saved-encounter-stamp.test.js — this lane only owns
// the handoff contract and the refusals.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  loadEncounter: vi.fn(),
  addMonstersToInitiative: vi.fn(),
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

import { startSavedEncounterFromMap } from './startEncounterFromMap.js';

const ROSTER = [
  { index: 'goblin', name: 'Goblin', qty: 2 },
  { index: 'wolf', name: 'Wolf', qty: 1 },
];
const CHARACTERS = [{ name: 'Alice' }, { name: 'Bob' }];

let errorSpy;
beforeEach(() => {
  vi.clearAllMocks();
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  h.addMonstersToInitiative.mockResolvedValue({});
});

describe('startSavedEncounterFromMap — the happy join', () => {
  it('joins the SAVED roster through the EB lane with the byte-identical joined row + loot stamp', async () => {
    h.loadEncounter.mockResolvedValue({ name: 'goblin-ambush', selectedMonsters: ROSTER });

    const result = await startSavedEncounterFromMap({
      campaignName: 'test-campaign', encounterName: 'goblin-ambush', characters: CHARACTERS,
    });

    expect(h.loadEncounter).toHaveBeenCalledWith('test-campaign', 'goblin-ambush');
    expect(h.addMonstersToInitiative).toHaveBeenCalledWith(
      ROSTER,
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
  // no roster field at all — are the same loud refusal with zero board writes.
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
