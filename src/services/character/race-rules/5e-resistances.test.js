// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
/**
 * Lane: getResistances (5e.js:76-113) per FAMILY SEAM MAP in 2024-immunities.test.js
 * and 2024-resistances.test.js headers (cited, not edited). Coverage here:
 * structured race + subrace damage_resistance reads via normalizeDamageResistanceTypes
 * (owner ruling 2026-12-19 BATCH 4 convergence: the Dwarf/Tiefling race-NAME
 * hardcodes retired, the disk rows carry the fields), CONDITION-resistance
 * constants (Elf 'Charm' / Halfling 'Frightened' — no structured face on
 * disk), the nested Stout Halfling name check, and custom playerSummary.resistances
 * merge/dedup/sort. Do not re-pin other lanes here.
 *
 * MIRROR DELTAS vs 2024-resistances (pinned from THIS lane's 5e.js,
 * do not inherit the 2024 claims):
 *  - 5e lane THROWS on missing race (unchained playerSummary.race.name); 2024
 *    returns [] on {}. No traits regex here ("Resistance to X" is 2024-only
 *    prose the 2024 lane also retired) and NO runtime lineage channel —
 *    getResistances never calls getRuntimeValue, so no mocks/spies beyond the
 *    single console.error spy that pins the loud-shape contract.
 *  - race- and subrace-level damage_resistance reads are INDEPENDENT (BATCH 4:
 *    the old else-if chain — Dwarf constant beating any subrace field, a
 *    subrace field shadowing the Elf constant — is retired; no disk race
 *    carries both faces, so no value moves; proven with synthetic shadows).
 *  - Comparator: BOTH branches end in default ASCII sort() — deduplicateAndSort
 *    without a sortKey is unique.sort() (shared/deduplicateAndSort.js:11), so
 *    'Zebra' < 'apple'. No localeCompare here (unlike 2024's final sort).
 *
 * DISK ANCHOR: public/data/races.json (re-verified verbatim 2026-12-25):
 *  - Dwarf race-level "damage_resistance": "Poison" and Tiefling "Fire" ARE
 *    READ (BATCH 4 — the fields are the canonical grant, values unchanged
 *    from the retired name hardcodes). Disk trait prose ("resistance against
 *    poison damage" — 5e wording) is never parsed by this lane; no regex
 *    reads it (pinned below).
 *  - Disk carries exactly two subrace.damage_resistance shapes: a single type
 *    string (e.g. Gold Dragonborn 'Fire') or an array of type strings (Earth
 *    Genasi ['Bludgeoning','Piercing','Slashing'], Water Genasi
 *    ['Acid','Cold']) — both normalize to canonical INDIVIDUAL type strings
 *    (test-maintain bug #2052; the 2024 sibling pins the same extractor from
 *    its own lane). Shapes disk never carries are loud (console.error) and
 *    grant nothing; THIS file owns that loud contract for the family (the
 *    2024-resistances header cites it and does not re-pin it).
 *  - Halfling subraces are 'Lightfoot Halfling'/'Stout Halfling' (races.json).
 *    The poison grant is the 'Stout Halfling' NAME check (5e.js:105 — the dead
 *    'Scout Halfling' constant was corrected in fixpass#606); the disk subrace
 *    row carries NO structured damage_resistance, and the "Stout Resilience"
 *    trait prose (renamed from 'Scout Resilience' in fixpass#608, Wave-5a) is
 *    never parsed — name equality is the canonical channel.
 *
 * CONSUMERS (liveness): rulesFactory.js:48 and rules-senses.js:22 assign the
 * output to playerStats.resistances; the damage pipeline consumes it, so exact
 * strings + deterministic order are the contract (exact-set toEqual).
 */
import { describe, it, expect, vi } from 'vitest';
import raceRules from './5e.js';

// public/data/races.json — Dwarf trait, verbatim. This lane has no traits
// regex, so it must contribute nothing even when present on a summary.
const DWARVEN_RESILIENCE_5E = {
  name: 'Dwarven Resilience',
  description: 'You have advantage on saving throws against poison, and you have resistance against poison damage.'
};

describe('raceRules 5e - getResistances', () => {
  it('input contract: throws on missing race (unchained access); null subrace and disk trait prose grant nothing', () => {
    // documented mirror delta: 5e throws where 2024 returns [] on {}
    expect(() => raceRules.getResistances({})).toThrow(TypeError);
    // getRace (5e.js:48) produces subrace: null — the guard must short-circuit, not crash
    expect(raceRules.getResistances({ race: { name: 'Human', subrace: null } })).toEqual([]);
    // no traits-regex channel in this lane: disk-verbatim trait text grants nothing
    expect(raceRules.getResistances({ race: { name: 'Human', traits: [DWARVEN_RESILIENCE_5E] } })).toEqual([]);
  });

  it('name-equality channels grant only via exact ===: Elf/Halfling constants, the nested Stout Halfling poison; retired hardcodes and near-miss names grant nothing', () => {
    // condition-resistance constants: no structured face on disk — the name
    // checks are the only carriers (5e.js:101-107)
    expect(raceRules.getResistances({ race: { name: 'Elf' } })).toEqual(['Charm']);
    expect(raceRules.getResistances({ race: { name: 'Halfling' } })).toEqual(['Frightened']);
    // strict === : lowercase and subrace-style names fall through (no
    // case-insensitivity, no prefix/contains tolerance)
    expect(raceRules.getResistances({ race: { name: 'elf' } })).toEqual([]);
    expect(raceRules.getResistances({ race: { name: 'High Elf' } })).toEqual([]);
    // the retired name-hardcode shape: a race NAME alone no longer grants —
    // the structured field is the carrier (mutant: re-adding a Dwarf/Tiefling
    // name hardcode turns these RED)
    expect(raceRules.getResistances({ race: { name: 'Dwarf' } })).toEqual([]);
    expect(raceRules.getResistances({ race: { name: 'Tiefling' } })).toEqual([]);
    // nested Stout check (5e.js:105): disk name "Stout Halfling" adds Poison
    expect(raceRules.getResistances({ race: { name: 'Halfling', subrace: { name: 'Stout Halfling' } } }))
      .toEqual(['Frightened', 'Poison']);
    // the pre-fix constant's name existed nowhere on disk and matches nothing
    // (mutant: reverting the 5e.js:105 constant turns the Stout assertion
    // above RED; dual-name tolerance for the dead name turns this one RED)
    expect(raceRules.getResistances({ race: { name: 'Halfling', subrace: { name: 'Scout Halfling' } } }))
      .toEqual(['Frightened']);
    expect(raceRules.getResistances({ race: { name: 'Halfling', subrace: { name: 'Lightfoot Halfling' } } }))
      .toEqual(['Frightened']);
  });

  it('race + subrace damage_resistance: INDEPENDENT reads (BATCH 4), canonical individual type strings; the old else-if shadowing is retired', () => {
    // disk-verbatim race rows (races.json: Dwarf "Poison", Tiefling "Fire")
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison' } })).toEqual(['Poison']);
    expect(raceRules.getResistances({ race: { name: 'Tiefling', damage_resistance: 'Fire' } })).toEqual(['Fire']);
    // the read is generic, not name-gated: ANY race's field grants (synthetic
    // Human row proves the mechanism; disk population is Dwarf/Tiefling only)
    expect(raceRules.getResistances({ race: { name: 'Human', damage_resistance: 'Poison' } })).toEqual(['Poison']);
    // disk-verbatim Dwarf shape (race field) + a synthetic subrace field: BOTH
    // grant — the reads are independent (old chain: the Dwarf constant won and
    // the subrace field was never read; no disk Dwarf subrace carries a field)
    expect(raceRules.getResistances({ race: { name: 'Dwarf', damage_resistance: 'Poison', subrace: { damage_resistance: 'Fire' } } }))
      .toEqual(['Fire', 'Poison']);
    // the Elf constant and a subrace field coexist (old chain: the field
    // shadowed the constant — synthetic shadow)
    expect(raceRules.getResistances({ race: { name: 'Elf', subrace: { damage_resistance: 'Fire' } } }))
      .toEqual(['Charm', 'Fire']);
    // disk array rows — the complete on-disk array population — normalize to
    // canonical INDIVIDUAL type strings, never a nested array and never a
    // joined display string (subrace scalars like Gold Dragonborn 'Fire' ride
    // the same extractor path as the race-level scalars above)
    const genasiArrayRows = [
      ['Water Genasi', ['Acid', 'Cold']],
      ['Earth Genasi', ['Bludgeoning', 'Piercing', 'Slashing']]
    ];
    for (const [name, damageResistances] of genasiArrayRows) {
      expect(raceRules.getResistances({ race: { name: 'Genasi', subrace: { name, damage_resistance: damageResistances } } }))
        .toEqual(damageResistances);
    }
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