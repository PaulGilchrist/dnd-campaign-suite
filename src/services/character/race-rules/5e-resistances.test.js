// @maintained-by-ai 2026-12-18
/**
 * Lane: getResistances (5e.js:76-113) per FAMILY SEAM MAP in 2024-immunities.test.js
 * and 5e-immunities.test.js headers (cited, not edited) — structured race +
 * subrace damage_resistance reads via normalizeDamageResistanceTypes (owner
 * ruling 2026-12-19 BATCH 4 convergence: the Dwarf/Tiefling race-NAME
 * hardcodes retired, the disk rows carry the fields), CONDITION-resistance
 * constants (Elf 'Charm' / Halfling 'Frightened' — no structured face on
 * disk), nested Stout Halfling name check, custom playerSummary.resistances
 * merge/dedup/sort. Do not re-pin other lanes here.
 *
 * MIRROR DELTAS vs 2024-resistances (pinned from THIS lane's 5e.js,
 * do not inherit the 2024 claims):
 *  - 5e lane THROWS on missing race (unchained playerSummary.race.name); 2024
 *    returns [] on {}. No traits regex here ("Resistance to X" is 2024-only)
 *    and NO runtime lineage channel — getResistances never calls
 *    getRuntimeValue, so no mocks, no spies, no afterEach needed (the single
 *    console.error spy below pins the loud-shape contract, not runtime state).
 *  - race- and subrace-level damage_resistance reads are INDEPENDENT (BATCH 4:
 *    the old else-if chain — Dwarf constant beating any subrace field, a
 *    subrace field shadowing the Elf constant — is retired; no disk race
 *    carries both faces, so no value moves; proven below, synthetic shadows).
 *  - Comparator: BOTH branches end in default ASCII sort() — deduplicateAndSort
 *    without a sortKey is unique.sort() (shared/deduplicateAndSort.js:11), so
 *    'Zebra' < 'apple'. No localeCompare here (unlike 2024's final sort).
 *
 * DISK ANCHOR: public/data/races.json (verified verbatim 2026-12-11):
 *  - Dwarf race-level "damage_resistance": "Poison" (races.json:246) and
 *    Tiefling "Fire" ARE READ (owner ruling 2026-12-19 BATCH 4 — the
 *    race-NAME hardcodes retired; the fields are the canonical grant, values
 *    unchanged). The disk trait prose ("resistance against poison damage",
 *    lowercase 'against' wording — 5e differs from 2024 'Resistance to') is
 *    never parsed by this lane; no regex reads it.
 *  - Dragonborn subraces (e.g. Gold Dragonborn 'Fire') and Genasi subraces
 *    are the disk population of subrace.damage_resistance. Disk carries exactly
 *    two shapes: a single type string, or an array of type strings (Earth
 *    Genasi ['Bludgeoning','Piercing','Slashing'], Water Genasi
 *    ['Acid','Cold']) — both normalize to canonical INDIVIDUAL type strings
 *    (test-maintain bug #2052 fix; display precedent WizardStepSubrace.jsx).
 *    Shapes disk never carries are loud (console.error) and grant nothing.
 *  - Disk Halfling subraces are 'Lightfoot Halfling'/'Stout Halfling'
 *    (races.json:945/:966). The poison grant is the 'Stout Halfling' NAME
 *    check (5e.js:105 — fixpass#606 corrected the dead 'Scout Halfling'
 *    constant that existed nowhere on disk). The disk subrace row carries NO
 *    structured damage_resistance; the grant's only disk carrier is the
 *    "Stout Resilience" trait prose (races.json:979-981: "…resistance against
 *    poison damage"), which this lane never parses — name equality is the
 *    canonical channel on BOTH consumer shapes (rules-senses.js:22 raw summary
 *    subrace {name} + rulesFactory.js:48 full getRace race with racial_traits).
 *    Sibling resistancesValidation.js:52-54 reads the same grant from trait
 *    text in its own lane — its 'Scout Resilience' text check no longer
 *    matches the corrected disk row (wizard-lane mismatch reported for a
 *    follow-up ruling; this lane is unaffected). (FIX LANDED 2026-12-18,
 *    owner gated ruling Wave-5a: disk trait name corrected "Scout
 *    Resilience" → the 2014 PHB "Stout Resilience" — fixpass#608's
 *    data-vs-textbook observation.)
 *
 * CONSUMERS (liveness): rulesFactory.js:48 and rules-senses.js:22 assign the
 * output to playerStats.resistances; the damage pipeline consumes it, so exact
 * strings + deterministic order are the contract (exact-set toEqual).
 */
import { describe, it, expect, vi } from 'vitest';
import raceRules from './5e.js';

// public/data/races.json:169-170 — Dwarf trait, verbatim. This lane has no
// traits regex, so it must contribute nothing even when present on a summary.
const DWARVEN_RESILIENCE_5E = {
  name: 'Dwarven Resilience',
  description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.'
};

// public/data/races.json:978-983 — Stout Halfling "Stout Resilience", verbatim
// (the index slug 'scout-resilience' is unchanged on disk — the ruling
// corrected the name field only). The subrace row carries NO structured
// damage_resistance — this trait prose is the poison grant's only disk
// carrier; this lane grants from the NAME check, never parses the text (name
// equality is the canonical channel).
const STOUT_RESILIENCE_5E = {
  index: 'scout-resilience',
  name: 'Stout Resilience',
  description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.',
  proficiencies: []
};

describe('raceRules 5e - getResistances', () => {
  it('input contract: throws on missing race (unchained access); real getRace shapes and disk trait text grant nothing', () => {
    // documented mirror delta: 5e throws where 2024 returns [] on {}
    expect(() => raceRules.getResistances({})).toThrow(TypeError);
    // getRace (5e.js:48) produces subrace: null — the guard must short-circuit, not crash
    expect(raceRules.getResistances({ race: { name: 'Human', subrace: null } })).toEqual([]);
    // no traits-regex channel in this lane: disk-verbatim trait text grants nothing
    expect(raceRules.getResistances({ race: { name: 'Human', traits: [DWARVEN_RESILIENCE_5E] } })).toEqual([]);
  });

  it('grants the disk structured race fields (BATCH 4: field, not name — values unchanged) and the condition constants for exact case-sensitive names', () => {
    // disk-verbatim race rows carry the fields (races.json: Dwarf "Poison", Tiefling "Fire")
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison' } })).toEqual(['Poison']);
    expect(raceRules.getResistances({ race: { name: 'Tiefling', damage_resistance: 'Fire' } })).toEqual(['Fire']);
    // condition-resistance constants: no structured face on disk — name equality
    expect(raceRules.getResistances({ race: { name: 'Elf' } })).toEqual(['Charm']);
    expect(raceRules.getResistances({ race: { name: 'Halfling' } })).toEqual(['Frightened']);
    // strict === : lowercase and disk subrace-style names fall through
    expect(raceRules.getResistances({ race: { name: 'elf' } })).toEqual([]);
    expect(raceRules.getResistances({ race: { name: 'High Elf' } })).toEqual([]);
    expect(raceRules.getResistances({ race: { name: 'Human' } })).toEqual([]);
    // the retired name-hardcode shape: a race NAME alone no longer grants —
    // the structured field is the carrier (mutant: re-adding a Dwarf/Tiefling
    // name hardcode turns these RED)
    expect(raceRules.getResistances({ race: { name: 'Dwarf' } })).toEqual([]);
    expect(raceRules.getResistances({ race: { name: 'Tiefling' } })).toEqual([]);
  });

  it('Halfling nested subrace check: disk name "Stout Halfling" adds Poison; Lightfoot does not; the dead "Scout Halfling" name matches nothing (mutant: reverting the 5e.js:105 constant turns the Stout assertion RED)', () => {
    // disk subrace verbatim (races.json:966): 5e poison resistance via
    // "Stout Resilience" — the NAME channel grants on both consumer shapes
    expect(raceRules.getResistances({ race: { name: 'Halfling', subrace: { name: 'Stout Halfling' } } }))
      .toEqual(['Frightened', 'Poison']);
    // full getRace shape (rulesFactory.js:46-48 consumer): the merged subrace
    // carries the disk racial_traits — the grant is the name check, unchanged
    expect(raceRules.getResistances({
      race: { name: 'Halfling', subrace: { name: 'Stout Halfling', racial_traits: [STOUT_RESILIENCE_5E] } }
    })).toEqual(['Frightened', 'Poison']);
    // the pre-fix constant's name existed nowhere on disk and now matches
    // nothing — pins out any dual-name tolerance for the dead constant
    expect(raceRules.getResistances({ race: { name: 'Halfling', subrace: { name: 'Scout Halfling' } } }))
      .toEqual(['Frightened']);
    expect(raceRules.getResistances({ race: { name: 'Halfling', subrace: { name: 'Lightfoot Halfling' } } }))
      .toEqual(['Frightened']);
  });

  it('race + subrace damage_resistance: INDEPENDENT reads (BATCH 4), canonical individual type strings; the old else-if shadowing is retired', () => {
    // disk-verbatim Dwarf shape (race field) + a synthetic subrace field: BOTH
    // grant — the reads are independent (old chain: the Dwarf constant won and
    // the subrace field was never read; no disk Dwarf subrace carries a field)
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison', subrace: { damage_resistance: 'Fire' } } }))
      .toEqual(['Fire', 'Poison']);
    // race-level damage_resistance is now read for ANY race (disk population:
    // Dwarf/Tiefling only — the synthetic Human row proves the mechanism)
    expect(raceRules.getResistances({ race: { name: 'Human', damage_resistance: 'Poison' } })).toEqual(['Poison']);
    // the Elf constant and a subrace field coexist (old chain: the field
    // shadowed the constant — synthetic shadow)
    expect(raceRules.getResistances({ race: { name: 'Elf', subrace: { damage_resistance: 'Fire' } } }))
      .toEqual(['Charm', 'Fire']);
    // disk scalar row (Gold Dragonborn, races.json verbatim 'Fire')
    expect(raceRules.getResistances({ race: { name: 'Dragonborn', subrace: { name: 'Gold Dragonborn', damage_resistance: 'Fire' } } }))
      .toEqual(['Fire']);
    // disk array rows — the complete on-disk array population — normalize to
    // canonical INDIVIDUAL type strings, never a nested array and never a
    // joined display string
    const genasiArrayRows = [
      ['Water Genasi', ['Acid', 'Cold']],
      ['Earth Genasi', ['Bludgeoning', 'Piercing', 'Slashing']]
    ];
    for (const [name, damageResistances] of genasiArrayRows) {
      expect(raceRules.getResistances({ race: { name: 'Genasi', subrace: { name, damage_resistance: damageResistances } } }))
        .toEqual(damageResistances);
    }
    // subrace present without damage_resistance: the Elf constant still grants
    // independently (BATCH 4: no else-if chain between the reads)
    expect(raceRules.getResistances({ race: { name: 'Elf', subrace: { name: 'High Elf' } } }))
      .toEqual(['Charm']);
  });

  it('shapes disk never carries are loud (console.error) and grant nothing — no silent fallback', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // keyed object — not a disk shape
      expect(raceRules.getResistances({ race: { name: 'Genasi', subrace: { name: 'X', damage_resistance: { Fire: true } } } }))
        .toEqual([]);
      // array of objects — not a disk shape; also catches an Array.isArray-only
      // simplification that would push object rows into resistances
      expect(raceRules.getResistances({ race: { name: 'Genasi', subrace: { name: 'X', damage_resistance: [{ type: 'Fire' }] } } }))
        .toEqual([]);
      expect(errorSpy).toHaveBeenCalledTimes(2);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('merges custom playerSummary.resistances with dedup and default ASCII sort; empty/undefined keeps constants', () => {
    expect(raceRules.getResistances({ race: { name: 'Elf' }, resistances: ['Charm', 'Lightning'] }))
      .toEqual(['Charm', 'Lightning']); // Charm deduplicated to one
    // ASCII sort(), not localeCompare: uppercase precedes lowercase
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison' }, resistances: ['apple', 'Zebra'] }))
      .toEqual(['Poison', 'Zebra', 'apple']);
    expect(raceRules.getResistances({ race: { name: 'Elf' }, resistances: [] })).toEqual(['Charm']);
    expect(raceRules.getResistances({ race: { name: 'Elf' }, resistances: undefined })).toEqual(['Charm']);
  });
});
