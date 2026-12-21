// @maintained-by-ai 2026-12-20
/**
 * Lane: getResistances (2024.js) per FAMILY SEAM MAP in 2024-immunities.test.js —
 * structured damage_resistance reads (race + subrace level, B5-8 convergence —
 * the #840 canonical shape mirrored from 5e.js), Fiendish Legacy map + runtime
 * refinement (CLA-139), custom playerSummary.resistances merge. Do not re-pin
 * other lanes here.
 *
 * CONVERGENCE (B5-8, fixpass#840 follow-on 1): the trait-prose tokenizer
 * (/Resistance to .../) is RETIRED — this lane is STRUCTURED-native now. The
 * disk census (public/data/2024/races.json) proves every 2024 resistance grant
 * carries the structured field: Aasimar race-level ["Necrotic","Radiant"],
 * Dwarf race-level "Poison", Dragonborn/Tiefling subrace-level. The tokenizer's
 * only disk matches duplicated field values (Celestial Resistance, Dwarven
 * Resilience) or were guarded dead weight (the 'the' guard on the Dragonborn
 * "Resistance to the ..." clause, the Fiendish Legacies table skip) — and its
 * one unguarded hit leaked ALL THREE Tiefling legacies for an unresolved choice
 * (now [] — rules-true: "You gain the level 1 benefit of the chosen legacy").
 * No prose-only face exists in 2024 data, so convergence needed no data
 * authorship (contrast the 5e Stout Halfling prose-ONLY face, kept + reported
 * by #840 — convergence there would need a data migration).
 *
 * DISK ANCHOR: public/data/2024/races.json — verbatim rows used: Aasimar
 * race-level damage_resistance ["Necrotic","Radiant"] + 'Celestial Resistance'
 * trait prose (inert now), Dwarf race-level 'Poison' + 'Dwarven Resilience'
 * prose (inert now — the Dwarf grant is the field), Dragonborn 'Damage
 * Resistance' trait (the 'the' clause — inert with the tokenizer) + subrace
 * damage_resistance strings (singular field; disk never uses 'resistances'),
 * Tiefling Fiendish Legacy table prose (merged into the trait description by
 * ruling 5.5(1); inert) + Abyssal/Chthonic/Infernal subrace rows.
 *
 * SHARED EXTRACTOR: damage_resistance normalization lives in
 * damageResistanceTypes.js (no dedicated test file). The 2024 wiring (scalar +
 * string-array flattening at race AND subrace level) is pinned here; the loud
 * console.error contract for shapes disk never carries is owned by sibling
 * 5e-resistances.test.js ("shapes disk never carries are loud") — not re-pinned
 * here.
 *
 * CONSUMERS (liveness): rules-senses.js and rulesFactory.js assign output to
 * playerStats.resistances; damageUtils.js consumes it for damage application —
 * so exact strings are the contract (exact-set toEqual). Ordering: with custom
 * resistances present, deduplicateAndSort ASCII-sorts; without them, output is
 * insertion order — there is NO final sort: the former name-key comparator at
 * 2024.js compared a.name on strings (always undefined → always 0, a no-op that
 * never reorders) and was removed as dead code (artifact-632 head #9; the
 * sibling getImmunities/getSenses comparators are LIVE object sorts — different
 * adjudication, untouched here). utils.js is NOT called by
 * getResistances (no mock). getRuntimeValue is only consulted for a Tiefling
 * with no subrace (sheet chooser refinement).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import raceRules from './2024.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(() => null)
}));

// public/data/2024/races.json — verbatim trait descriptions (inert with the
// tokenizer retired; they ride along to prove prose contributes nothing)
const DWARVEN_RESILIENCE = {
  name: 'Dwarven Resilience',
  description: 'You have Resistance to Poison damage. You also have Advantage on saving throws you make to avoid or end the Poisoned condition.'
};
const DRAGONBORN_DAMAGE_RESISTANCE = {
  name: 'Damage Resistance',
  description: 'You have Resistance to the damage type determined by your Draconic Ancestry trait.'
};
const CELESTIAL_RESISTANCE = {
  name: 'Celestial Resistance',
  description: 'You have Resistance to Necrotic damage and Radiant damage.'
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
  it('returns [] for empty and malformed input (no race, null traits, no structured field anywhere)', () => {
    expect(raceRules.getResistances({})).toEqual([]);
    expect(raceRules.getResistances({ race: { traits: null } })).toEqual([]);
    expect(raceRules.getResistances({ race: { traits: [{ name: 'Some Trait' }] } })).toEqual([]);
    // noise trait (no keyword) contributes nothing
    expect(raceRules.getResistances({
      race: { traits: [{ description: 'You have darkvision with a range of 60 feet.' }] }
    })).toEqual([]);
  });

  it('race-level damage_resistance channel (B5-8 flip): disk-verbatim Dwarf "Poison" scalar + Aasimar ["Necrotic","Radiant"] array flatten through the shared extractor', () => {
    // The #840 canonical shape mirrored from 5e.js: race-level read, independent
    // of the subrace read. The old pin had it INVERTED ("race-level
    // damage_resistance is NOT the channel") while the tokenizer re-derived the
    // same values from trait prose — the field is the canonical grant now.
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison' } }))
      .toEqual(['Poison']);
    expect(raceRules.getResistances({ race: { name: 'Aasimar', damage_resistance: ['Necrotic', 'Radiant'] } }))
      .toEqual(['Necrotic', 'Radiant']);
  });

  it('subrace damage_resistance channel: disk scalar rows and array shapes flatten to canonical individual type strings (#2052)', () => {
    // Unchanged by convergence (still green) — the DRAGONBORN_DAMAGE_RESISTANCE
    // trait rides along to prove the trait prose is inert beside the field.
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

  it('Aasimar full disk shape: the structured field grants BOTH types exactly once; the Celestial Resistance prose is inert (B5-8 flip)', () => {
    // Was: the prose tokenizer extracted Necrotic + Radiant from the verbatim
    // PHB clause. Now the race-level field is the sole carrier; the trait clause
    // beside it adds nothing and causes no duplicate.
    expect(raceRules.getResistances({
      race: { name: 'Aasimar', damage_resistance: ['Necrotic', 'Radiant'], traits: [CELESTIAL_RESISTANCE] }
    })).toEqual(['Necrotic', 'Radiant']);
  });

  it('prose retirement: trait clauses alone grant NOTHING — Dwarven Resilience, the Dragonborn "the" clause, and a synthetic coordinated "and" list are all inert', () => {
    // Structural retirement pins: the tokenizer is GONE, so any regression that
    // re-adds a prose reader fails these. The synthetic variant (a DIFFERENT
    // type pair) proves the retirement is generic, not Aasimar-specific.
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

  it('Tiefling Fiendish Legacy: subrace field carries the resolved legacy; the table prose is inert; the runtime chooser refines when no subrace is set', () => {
    const tieflingRows = [
      [{ name: 'Abyssal', damage_resistance: 'Poison' }, 'Poison'],
      [{ name: 'Chthonic', damage_resistance: 'Necrotic' }, 'Necrotic'],
      [{ name: 'Infernal', damage_resistance: 'Fire' }, 'Fire']
    ];
    for (const [subrace, expected] of tieflingRows) {
      // exactly ONE entry: subrace field + legacy-map dedup; the verbatim table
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
  });
});
