// @maintained-by-ai 2026-12-11
/**
 * Lane: getResistances (2024.js) per FAMILY SEAM MAP in 2024-immunities.test.js —
 * subrace.damage_resistance, Fiendish Legacy map + runtime refinement (CLA-139),
 * "Resistance to ..." clause regex (one prefix may coordinate several types),
 * custom playerSummary.resistances merge. Do not re-pin other lanes here.
 *
 * DISK ANCHOR: public/data/2024/races.json (2024 phrasing IS "Resistance to", so
 * this lane is regex-native — unlike the immunities lane). Verbatim rows used:
 * Dragonborn subrace damage_resistance strings (singular field; disk never uses
 * 'resistances'), Dwarf race-level 'Poison' (which the code IGNORES — it reads
 * subrace.damage_resistance only; the Dwarf value flows via the trait regex),
 * Dwarf 'Dwarven Resilience', Dragonborn 'Damage Resistance' (the 'the' guard's
 * disk reason), Aasimar 'Celestial Resistance' (verbatim 2024 PHB — one prefix
 * coordinates two types, see test), Tiefling 'Fiendish Legacies' table +
 * Abyssal/Chthonic/Infernal subrace rows.
 *
 * SHARED EXTRACTOR: subrace.damage_resistance normalization lives in
 * damageResistanceTypes.js (no dedicated test file). The 2024 wiring (scalar +
 * string-array flattening) is pinned here; the loud console.error contract for
 * shapes disk never carries is owned by sibling 5e-resistances.test.js ("shapes
 * disk never carries are loud") — not re-pinned here.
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

// public/data/2024/races.json — verbatim trait descriptions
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
// First table cell is Abyssal→"Resistance to Poison damage." — the regex would
// leak 'Poison' for an unresolved legacy if the skip branch didn't fire.
const FIENDISH_LEGACIES_TABLE = {
  name: 'Fiendish Legacies',
  description: "<table  class='table table-condensed table-striped table-hover'><caption>Fiendish Legacies</caption><thead><tr><th>Legacy</th><th>Level 1</th><th>Level 3</th><th>Level 5</th></tr></thead><tbody><tr><td>Abyssal</td><td>You have Resistance to Poison damage."
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('raceRules 2024 - getResistances', () => {
  it('returns [] for empty and malformed input (no race, null traits, keyword-less text, race-level damage_resistance is not a channel)', () => {
    expect(raceRules.getResistances({})).toEqual([]);
    expect(raceRules.getResistances({ race: { traits: null } })).toEqual([]);
    expect(raceRules.getResistances({ race: { traits: [{ name: 'Some Trait' }] } })).toEqual([]);
    // noise trait (no keyword) contributes nothing
    expect(raceRules.getResistances({
      race: { traits: [{ description: 'You have darkvision with a range of 60 feet.' }] }
    })).toEqual([]);
    // race-level damage_resistance (Dwarf, races.json) is NOT the channel —
    // only subrace.damage_resistance is read
    expect(raceRules.getResistances({ race: { damage_resistance: 'Poison' } })).toEqual([]);
  });

  it('Dwarf "Dwarven Resilience" (verbatim) extracts Poison; the "the" guard drops Dragonborn "Resistance to the ..."', () => {
    expect(raceRules.getResistances({ race: { traits: [DWARVEN_RESILIENCE] } }))
      .toEqual(['Poison']);
    // verbatim Dragonborn trait matches the regex on "the" — the guard must drop it
    expect(raceRules.getResistances({ race: { traits: [DRAGONBORN_DAMAGE_RESISTANCE] } }))
      .toEqual([]);
  });

  it('subrace damage_resistance channel: disk scalar rows and array shapes flatten to canonical individual type strings (#2052)', () => {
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

  it('Aasimar "Celestial Resistance" (verbatim PHB): one prefix coordinating TWO types grants BOTH (FLIPPED from the pinned single-token defect, run2#2499)', () => {
    // Disk text is verbatim 2024 PHB and the rules grant necrotic AND radiant
    // resistance. ONE "Resistance to" prefix coordinates TWO types, so the clause
    // capture splits on "and" and strips the trailing "damage" from each part —
    // the 2024 PHB grants BOTH. This is the flip of the former known-defect pin
    // (the single-token regex captured only 'Necrotic'); Data Authority: the code
    // follows the rules. Order is prose order (Necrotic before Radiant).
    expect(raceRules.getResistances({ race: { traits: [CELESTIAL_RESISTANCE] } }))
      .toEqual(['Necrotic', 'Radiant']);
  });

  it('coordinated "and" list with a non-Aasimar type pair flattens to canonical individual strings', () => {
    // Synthetic variant of the disk Aasimar shape (the only coordinated "and"
    // phrasing disk carries): a DIFFERENT type pair proves the capture is
    // generic, not pinned to Necrotic/Radiant. Each part keeps its own trailing
    // "damage" stripped; individual title-case strings, prose order.
    expect(raceRules.getResistances({
      race: {
        traits: [{
          name: 'Synthetic Coordinated Resistance',
          description: 'You have Resistance to Fire damage and Cold damage.'
        }]
      }
    })).toEqual(['Fire', 'Cold']);
  });

  it('combines subrace, trait, and custom sources: case-insensitive keyword, dedup, ASCII sort', () => {
    const input = {
      race: {
        subrace: { name: 'Red Dragonborn', damage_resistance: 'Fire' },
        traits: [
          DWARVEN_RESILIENCE, // 'Poison'
          { description: 'You have resistance to cold.' } // lowercase keyword still matches; case preserved
        ]
      },
      resistances: ['cold', 'Acid'] // 'cold' duplicates the trait hit
    };
    // deduplicateAndSort drops the dup and ASCII-sorts (uppercase precedes
    // lowercase — that ordering is the contract)
    expect(raceRules.getResistances(input)).toEqual(['Acid', 'Fire', 'Poison', 'cold']);
  });

  it('Tiefling Fiendish Legacy: subrace row wins, table is skipped when resolved, sheet chooser refines when not', () => {
    const tieflingRows = [
      [{ name: 'Abyssal Tiefling', damage_resistance: 'Poison' }, 'Poison'],
      [{ name: 'Chthonic Tiefling', damage_resistance: 'Necrotic' }, 'Necrotic'],
      [{ name: 'Infernal Tiefling', damage_resistance: 'Fire' }, 'Fire']
    ];
    for (const [subrace, expected] of tieflingRows) {
      // exactly ONE entry: subrace dr + legacy-map dedup, and verbatim table
      // skipped (an unguarded table regex would leak a second 'Poison' for Abyssal)
      expect(raceRules.getResistances({
        race: { name: 'Tiefling', subrace, traits: [FIENDISH_LEGACIES_TABLE] }
      })).toEqual([expected]);
    }

    // No subrace: runtime '_fiendishLegacySelection' drives the resistance (CLA-139).
    // Pin the exact key/args — the sheet chooser and fiendishLegacyHandler.js read
    // and write this same runtime key.
    getRuntimeValue.mockReturnValueOnce('Chthonic');
    expect(raceRules.getResistances({
      name: 'Zara',
      campaignName: 'test-campaign',
      race: { name: 'Tiefling', traits: [FIENDISH_LEGACIES_TABLE] }
    })).toEqual(['Necrotic']);
    expect(getRuntimeValue).toHaveBeenCalledWith('Zara', '_fiendishLegacySelection', 'test-campaign');
  });
});