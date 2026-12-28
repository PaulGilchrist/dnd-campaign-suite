// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 22:27:15
/**
 * Lane: getResistances (2024.js) per FAMILY SEAM MAP in 2024-immunities.test.js.
 *
 * STRUCTURED-NATIVE LANE (B5-8 convergence, #840 mirror of the 5e.js reader):
 * the only resistance channels are (1) the race/subrace `damage_resistance`
 * fields — both read independently through the shared extractor
 * (damageResistanceTypes.js; its loud console.error contract for shapes disk
 * never carries is owned by sibling 5e-resistances.test.js, not re-pinned
 * here), (2) the Fiendish Legacy map + the sheet-chooser runtime refinement
 * (CLA-139), and (3) the custom playerSummary.resistances merge. The trait
 * prose tokenizer (/Resistance to .../) is RETIRED: the disk census
 * (public/data/2024/races.json) proves every 2024 grant carries the structured
 * field, and the tokenizer's one unguarded hit leaked ALL THREE Tiefling
 * legacies for an unresolved choice (now [] — rules-true: "You gain the level
 * 1 benefit of the chosen legacy"). No prose-only face exists in 2024 data
 * (contrast the 5e Stout Halfling prose-only face), so prose-only traits grant
 * NOTHING here.
 *
 * DISK ANCHORS (public/data/2024/races.json): Aasimar race-level
 * damage_resistance ["Necrotic","Radiant"]; Dwarf race-level "Poison";
 * Dragonborn subrace scalar rows (singular field name — disk never uses
 * 'resistances'); Tiefling Abyssal/Chthonic/Infernal subrace rows. The trait
 * fixtures below are verbatim disk rows, kept to prove prose contributes
 * nothing beside the fields.
 *
 * OUTPUT CONTRACT (consumers): rules-senses.js + rulesFactory.js assign the
 * result to playerStats.resistances; damageUtils.js consumes it for damage
 * application — exact strings are the contract (exact-set toEqual). With
 * custom resistances present, deduplicateAndSort ASCII-sorts; without, output
 * is insertion order — there is NO final sort (the former no-op name
 * comparator was removed as dead code, artifact-632). utils.js is NOT called
 * by getResistances (no mock). getRuntimeValue is consulted ONLY for a
 * Tiefling with no subrace set — the subrace is authoritative when present
 * (ruling 5.5(1)).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import raceRules from './2024.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null)
}));

// public/data/2024/races.json — verbatim trait rows. Inert with the prose
// tokenizer retired; they ride along to prove prose contributes nothing.
const DWARVEN_RESILIENCE = {
  name: 'Dwarven Resilience',
  description: 'You have Resistance to Poison damage. You also have Advantage on saving throws you make to avoid or end the Poisoned condition.'
};
const DRAGONBORN_DAMAGE_RESISTANCE = {
  name: 'Damage Resistance',
  description: 'You have Resistance to the damage type determined by your Draconic Ancestry trait.'
};
// Ruling 5.5(1) merged the Fiendish Legacies table into the 'Fiendish Legacy'
// trait's description. The table carries ALL THREE legacies' resistance prose
// ("Resistance to Poison damage." / "... Necrotic ..." / "... Fire ..."). With
// the tokenizer retired it cannot leak; an unresolved legacy grants nothing.
const FIENDISH_LEGACIES_TABLE = {
  name: 'Fiendish Legacy',
  description: "<table  class='table table-condensed table-striped table-hover'><caption>Fiendish Legacies</caption><thead><tr><th>Legacy</th><th>Level 1</th><th>Level 3</th><th>Level 5</th></tr></thead><tbody><tr><td>Abyssal</td><td>You have Resistance to Poison damage."
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('raceRules 2024 - getResistances', () => {
  it('returns [] for empty and malformed input (no race, null traits)', () => {
    expect(raceRules.getResistances({})).toEqual([]);
    expect(raceRules.getResistances({ race: { traits: null } })).toEqual([]);
  });

  it('structured damage_resistance reads at race AND subrace level: disk-verbatim scalar rows and array shapes flatten to canonical individual type strings (#2052)', () => {
    // The #840 canonical shape mirrored from 5e.js: the field is the canonical
    // grant (B5-8 flip — the old pin had race-level damage_resistance "NOT the
    // channel" while the tokenizer re-derived the same values from prose).
    // Race-level read, independent of the subrace read:
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison' } }))
      .toEqual(['Poison']);
    expect(raceRules.getResistances({ race: { name: 'Aasimar', damage_resistance: ['Necrotic', 'Radiant'] } }))
      .toEqual(['Necrotic', 'Radiant']);

    // Subrace-level disk-verbatim scalar rows; the 'Damage Resistance' trait
    // prose rides along inert beside the field:
    const dragonbornRows = [
      ['Black Dragonborn', 'Acid'],
      ['Red Dragonborn', 'Fire'],
      ['White Dragonborn', 'Cold']
    ];
    for (const [name, dr] of dragonbornRows) {
      expect(raceRules.getResistances({
        race: { name: 'Dragonborn', subrace: { name, damage_resistance: dr }, traits: [DRAGONBORN_DAMAGE_RESISTANCE] }
      })).toEqual([dr]);
    }

    // 2024 disk rows are scalar-only, but the 2024 wiring must go through the
    // shared extractor (damageResistanceTypes.js) and flatten array shapes like
    // the 5e Genasi subraces instead of pushing a nested array (test-maintain
    // #2052)
    expect(raceRules.getResistances({
      race: { name: 'Genasi', subrace: { name: 'Water Genasi', damage_resistance: ['Acid', 'Cold'] } }
    })).toEqual(['Acid', 'Cold']);
  });

  it('prose retirement: trait clauses alone grant NOTHING — Dwarven Resilience, the Dragonborn "the" clause, and a synthetic coordinated "and" list are all inert', () => {
    // Structural retirement pins: the tokenizer is GONE, so any regression that
    // re-adds a prose reader fails these. The synthetic variant (a DIFFERENT
    // type pair) proves the retirement is generic, not tied to any disk row.
    expect(raceRules.getResistances({ race: { traits: [DWARVEN_RESILIENCE] } })).toEqual([]);
    expect(raceRules.getResistances({ race: { traits: [DRAGONBORN_DAMAGE_RESISTANCE] } })).toEqual([]);
    expect(raceRules.getResistances({
      race: {
        traits: [{
          name: 'Synthetic Coordinated Resistance',
          description: 'You have Resistance to Fire damage and Cold damage.'
        }]
      }
    })).toEqual([]);
  });

  it('combines race + subrace fields and custom resistances: independent reads merge, dedup, ASCII sort; trait prose contributes nothing', () => {
    // SYNTHETIC race+subrace pair (no disk race carries both faces — the same
    // independence proof the 5e sibling pins): race-level 'Poison' and
    // subrace-level 'Fire' are read INDEPENDENTLY (no else-if shadowing).
    const input = {
      race: {
        name: 'Dwarf',
        damage_resistance: 'Poison',
        subrace: { name: 'Red Dragonborn', damage_resistance: 'Fire' },
        traits: [
          DWARVEN_RESILIENCE, // inert — the 'Poison' grant rides the race-level field
          { description: 'You have resistance to cold.' } // inert — lowercase prose is not a channel
        ]
      },
      resistances: ['cold', 'Poison'] // 'Poison' duplicates the race-field hit
    };
    // deduplicateAndSort drops the dup and ASCII-sorts (uppercase precedes
    // lowercase — that ordering is the contract)
    expect(raceRules.getResistances(input)).toEqual(['Fire', 'Poison', 'cold']);
  });

  it('Tiefling Fiendish Legacy: the subrace field carries the resolved legacy and is authoritative over the chooser; the table prose is inert; the runtime chooser refines when no subrace is set', () => {
    const tieflingRows = [
      [{ name: 'Abyssal', damage_resistance: 'Poison' }, 'Poison'],
      [{ name: 'Chthonic', damage_resistance: 'Necrotic' }, 'Necrotic'],
      [{ name: 'Infernal', damage_resistance: 'Fire' }, 'Fire']
    ];
    for (const [subrace, expected] of tieflingRows) {
      // exactly ONE entry: subrace field + legacy-map dedup (the map value
      // equals the subrace's field value — no duplicate); the verbatim table
      // trait contributes NOTHING (tokenizer retired — no leak path exists)
      expect(raceRules.getResistances({
        race: { name: 'Tiefling', subrace, traits: [FIENDISH_LEGACIES_TABLE] }
      })).toEqual([expected]);
    }

    // Unresolved legacy (no subrace, no chooser selection): [] — the retired
    // tokenizer used to leak ALL THREE legacies from the table here; the rules
    // grant the CHOSEN legacy's benefit only ("You gain the level 1 benefit of
    // the chosen legacy" — verbatim disk trait).
    expect(raceRules.getResistances({
      name: 'Zara',
      campaignName: 'test-campaign',
      race: { name: 'Tiefling', traits: [FIENDISH_LEGACIES_TABLE] }
    })).toEqual([]);

    // No subrace + a chooser selection: the runtime '_fiendishLegacySelection'
    // drives the resistance (CLA-139). Pin the exact key/args — the sheet
    // chooser and fiendishLegacyHandler.js read and write this same runtime key.
    getRuntimeValue.mockReturnValueOnce('Chthonic');
    expect(raceRules.getResistances({
      name: 'Zara',
      campaignName: 'test-campaign',
      race: { name: 'Tiefling', traits: [FIENDISH_LEGACIES_TABLE] }
    })).toEqual(['Necrotic']);
    expect(getRuntimeValue).toHaveBeenCalledWith('Zara', '_fiendishLegacySelection', 'test-campaign');

    // Subrace is authoritative when set (ruling 5.5(1) — the chooser refines
    // ONLY a Tiefling with no subrace): a stale chooser selection must not add
    // a second legacy. Abyssal subrace wins over the queued 'Infernal'
    // selection; output stays the single subrace grant.
    getRuntimeValue.mockReturnValueOnce('Infernal');
    expect(raceRules.getResistances({
      name: 'Zara',
      campaignName: 'test-campaign',
      race: { name: 'Tiefling', subrace: { name: 'Abyssal', damage_resistance: 'Poison' }, traits: [FIENDISH_LEGACIES_TABLE] }
    })).toEqual(['Poison']);
  });

  // Fiendish Legacy is TIEFLING-ONLY (2024 PHB): the gated resolver is the ONE
  // gate — a non-Tiefling resolves null BEFORE the chooser key is read. The
  // legacy-named subrace is the synthetic falsifier shape (no disk race pairs a
  // non-Tiefling with a legacy name): the fiendish map must never resolve it.
  it('non-Tiefling gate: a legacy-named subrace on another race grants no Fiendish resistance', () => {
    getRuntimeValue.mockReturnValueOnce('Infernal');
    expect(raceRules.getResistances({
      name: 'Zara',
      campaignName: 'test-campaign',
      race: { name: 'Elf', subrace: { name: 'Infernal' }, traits: [FIENDISH_LEGACIES_TABLE] }
    })).toEqual([]);
    // The gate precedes the runtime read: the chooser key is never consulted.
    expect(getRuntimeValue).not.toHaveBeenCalledWith('Zara', '_fiendishLegacySelection', 'test-campaign');
  });
});