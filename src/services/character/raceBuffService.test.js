// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect } from 'vitest';
import { computeRaceBuffs } from './raceBuffService.js';
import races5e from '../../../public/data/races.json';
import races2024 from '../../../public/data/2024/races.json';

// Coverage notes (re-audited 2026-12-24):
// - This file is the sole behavioral home for computeRaceBuffs: every consumer
//   (src/config/utils.js, src/hooks/wizard/useWizardAbilities.js,
//   WizardStepAbilities.jsx, quickBuildService.js) either vi.mocks it or only
//   exercises it end-to-end, so nothing here is duplicated elsewhere.
// - Disk anchors follow the Data Authority law: Genasi/Dragonborn/Dwarf/
//   Tiefling/Elf/Half-Elf rows are read verbatim from public/data — a disk
//   change must update this file in the same change.
// - History (the behaviors pinned below): serial-comma capture + choices gate
//   (prose is the fallback lane, structured proficiency_choices is canonical);
//   clause-capture "and" splitting for 5e resistance prose (fixpass#55);
//   structured damage_resistance as the canonical grant lane at race AND
//   subrace level for both rulesets (owner rulings 2026-12-18 + 2026-12-19 Q9).

const DEFAULT_BUFFS = {
  abilityScoreIncreases: [],
  proficiencies: [],
  languages: [],
  resistances: [],
  traits: [],
  speed: null,
  hitPointBonusPerLevel: 0,
  feats: [],
};

describe('raceBuffService', () => {
  describe('computeRaceBuffs', () => {
    it('returns the full default envelope when race is null or has no data', () => {
      expect(computeRaceBuffs(null, {})).toEqual(DEFAULT_BUFFS);
      expect(computeRaceBuffs({}, {})).toEqual(DEFAULT_BUFFS);
    });

    it('normalizes 5e ability bonuses: expands shorthands, defaults bonus to 1, skips unnamed entries', () => {
      const race = {
        ability_bonuses: [
          { name: 'str', bonus: 2 },          // shorthand expansion
          { name: 'customStat', bonus: 2 },  // unknown names pass through
          { name: 'dex' },                   // missing bonus defaults to 1
          { name: 'con', bonus: 0 },        // 0 is falsy, defaults to 1
          { ability_score: 'wis', bonus: 3 },// ability_score fallback when name missing
          { bonus: 1 },                      // no name at all: skipped
        ],
      };
      const result = computeRaceBuffs(race, {}, '5e');
      expect(result.abilityScoreIncreases).toEqual([
        { name: 'Strength', amount: 2 },
        { name: 'customStat', amount: 2 },
        { name: 'Dexterity', amount: 1 },
        { name: 'Constitution', amount: 1 },
        { name: 'Wisdom', amount: 3 },
      ]);
    });

    it('merges subrace ability bonuses with the race: appends new abilities, sums shared ones', () => {
      const race = {
        ability_bonuses: [{ name: 'str', bonus: 2 }],
        subraces: [
          { name: 'High Elf', ability_bonuses: [{ name: 'int', bonus: 1 }] },
          { name: 'Hill Dwarf', ability_bonuses: [{ name: 'str', bonus: 1 }] },
        ],
      };
      // Different ability: appended as a new entry
      expect(
        computeRaceBuffs(race, { race: { subrace: { name: 'High Elf' } } }, '5e').abilityScoreIncreases
      ).toEqual([
        { name: 'Strength', amount: 2 },
        { name: 'Intelligence', amount: 1 },
      ]);
      // Same ability: summed into the existing entry
      expect(
        computeRaceBuffs(race, { race: { subrace: { name: 'Hill Dwarf' } } }, '5e').abilityScoreIncreases
      ).toEqual([{ name: 'Strength', amount: 3 }]);
      // Unmatched-subrace resolution failures live in the dedicated
      // "subrace cannot be resolved" boundary test below.
    });

    it('applies starting_proficiencies and deduplicates languages from race and subrace, ruleset-agnostic', () => {
      const race = {
        starting_proficiencies: ['Perception'],
        languages: ['Common'],
        subraces: [{ name: 'High Elf', starting_proficiencies: ['Stealth'], languages: ['Common', 'Elvish'] }],
      };
      const playerData = { race: { subrace: { name: 'High Elf' } } };
      const expectedProfs = [{ name: 'Perception' }, { name: 'Stealth' }];
      expect(computeRaceBuffs(race, playerData, '5e').proficiencies).toEqual(expectedProfs);
      expect(computeRaceBuffs(race, playerData, '2024').proficiencies).toEqual(expectedProfs);
      expect(computeRaceBuffs(race, playerData, '5e').languages).toEqual(['Common', 'Elvish']);
    });

    it('passes race traits through exactly once (never double-pushes)', () => {
      const race = {
        traits: [
          { name: 'Darkvision', description: '60 ft.' },
          { name: 'Trance', description: '4 hours.' },
        ],
      };
      const result = computeRaceBuffs(race, {}, '5e');
      expect(result.traits).toEqual([
        { name: 'Darkvision', description: '60 ft.' },
        { name: 'Trance', description: '4 hours.' },
      ]);
    });

    it('extracts speed from a trait named "Speed" or trait_type "speed", else null', () => {
      expect(computeRaceBuffs({ traits: [{ name: 'Speed', description: '30 feet' }] }, {}, '5e').speed).toBe(30);
      expect(computeRaceBuffs({ traits: [{ trait_type: 'speed', description: '25 feet' }] }, {}, '5e').speed).toBe(25);
      expect(computeRaceBuffs({ traits: [{ name: 'Speed', description: 'varies' }] }, {}, '5e').speed).toBeNull();
      expect(computeRaceBuffs({ traits: [{ name: 'Climbing' }] }, {}, '5e').speed).toBeNull();
    });

    it('extracts 5e resistance types from trait descriptions matching "resistance/resistant to X"', () => {
      const race = {
        traits: [{ name: 'Resistance', description: 'Resistance to fire. Resistant to cold.' }],
      };
      const result = computeRaceBuffs(race, {}, '5e');
      expect(result.resistances).toEqual(['fire', 'cold']);
    });

    it('5e resistance prose: a coordinated "and" clause grants BOTH types — verbatim disk line (Water Genasi) + a generic pair', () => {
      // Verbatim races.json row (5e Water Genasi "Water Walk", riding on
      // subrace racial_traits): ONE "resistance to" prefix coordinates TWO
      // types; the clause capture splits on "and" and strips each part's
      // trailing "damage". NOTE: the Genasi+subrace flow pushes subrace
      // racial_traits prose RAW (never through this tokenizer) and grants the
      // recorded types through the STRUCTURED damage_resistance field instead
      // (owner ruling 2026-12-18, pinned in the Genasi battery below) — this
      // pin feeds the verbatim row in directly to keep the race-level
      // tokenizer face honest.
      const genasi = races5e.find(r => r.name === 'Genasi');
      const waterWalk = genasi.subraces.find(sr => sr.name === 'Water Genasi').racial_traits.find(t => t.index === 'water-walk');
      expect(waterWalk.description).toContain('resistance to acid and cold damage');
      expect(computeRaceBuffs({ traits: [waterWalk] }, {}, '5e').resistances).toEqual(['acid', 'cold']);
      // A DIFFERENT type pair, each part carrying its own trailing "damage":
      // proves the splitter is generic, not pinned to acid/cold.
      const synthetic = {
        traits: [{ name: 'Coordinated Resistance', description: 'You have resistance to poison damage and thunder damage.' }],
      };
      expect(computeRaceBuffs(synthetic, {}, '5e').resistances).toEqual(['poison', 'thunder']);
    });

    it('owner ruling 2026-12-18: EVERY Genasi subrace on disk grants its recorded resistance (wizard flow, verbatim disk rows)', () => {
      // Discriminating faces: Earth Genasi's THREE physical types (its racial
      // traits carry NO resistance prose — the structured field is the ONLY
      // record, backlog fixpass#58) and Water Genasi's coordinated Acid + Cold.
      // Fire/Air pin the single-type string shape. Structured damage_resistance
      // is the canonical 5e subrace grant lane (sibling: race-rules/5e.js
      // getResistances reads the same field on the character-sheet side).
      const genasi = races5e.find(r => r.name === 'Genasi');
      const expected = {
        'Earth Genasi': ['Bludgeoning', 'Piercing', 'Slashing'],
        'Water Genasi': ['Acid', 'Cold'],
        'Fire Genasi': ['Fire'],
        'Air Genasi': ['Lightning'],
      };
      for (const [subraceName, types] of Object.entries(expected)) {
        const subrace = genasi.subraces.find(sr => sr.name === subraceName);
        expect(subrace, `${subraceName} must exist on disk`).toBeTruthy();
        const result = computeRaceBuffs(
          genasi,
          { race: { subrace: { name: subraceName } } },
          '5e'
        );
        expect(result.resistances, subraceName).toEqual(types);
      }
      // Census guard: the disk carries EXACTLY these four Genasi subraces —
      // a new subrace row must be added to this battery, not silently dropped.
      expect(genasi.subraces.map(sr => sr.name).sort()).toEqual(Object.keys(expected).sort());
    });

    it('owner rulings 2026-12-18/2026-12-19 Q9: structured damage_resistance is read at race AND subrace level — disk anchors', () => {
      // Race level: Dwarf records "Poison" in the structured field while its
      // trait prose says "resistance AGAINST poison damage", which the "resistance
      // to …" scanner never matched (pre-Q9 the wizard lane granted a Dwarf
      // NOTHING). Tiefling records Fire TWICE (field + "Hellish Resistance"
      // prose) so both faces surface: canonical "Fire" + verbatim-case "fire"
      // (report-only case duplication — zero production consumers read
      // raceBuffs.resistances). Base Dragonborn: the 'the' guard drops the
      // literal "the" the old \w+ capture granted, and the race row carries NO
      // race-level damage_resistance (the ancestry type lives in the subrace
      // field), so it stays [].
      const dwarf = races5e.find(r => r.name === 'Dwarf');
      expect(dwarf.damage_resistance).toBe('Poison');
      expect(computeRaceBuffs(dwarf, {}, '5e').resistances).toEqual(['Poison']);

      const tiefling = races5e.find(r => r.name === 'Tiefling');
      expect(tiefling.damage_resistance).toBe('Fire');
      expect(computeRaceBuffs(tiefling, {}, '5e').resistances).toEqual(['Fire', 'fire']);

      const dragonborn = races5e.find(r => r.name === 'Dragonborn');
      expect(computeRaceBuffs(dragonborn, {}, '5e').resistances).toEqual([]);

      // Subrace level: the Gold Dragonborn ancestry type (same family outcome
      // as the Genasi fix — the structured field is the recorded grant).
      const gold = dragonborn.subraces.find(sr => sr.name === 'Gold Dragonborn');
      expect(gold.damage_resistance).toBe('Fire');
      expect(
        computeRaceBuffs(dragonborn, { race: { subrace: { name: 'Gold Dragonborn' } } }, '5e').resistances
      ).toEqual(['Fire']);
    });

    it('owner ruling 2026-12-19 Q9: the structured field is ONE consistent read for both rulesets, with deduplication', () => {
      const resolve = (ruleset, subResistance) =>
        computeRaceBuffs(
          { damage_resistance: 'fire', subraces: [{ name: 'Variant', damage_resistance: subResistance }] },
          { race: { subrace: { name: 'Variant' } } },
          ruleset
        ).resistances;
      expect(resolve('2024', 'fire')).toEqual(['fire']);
      expect(resolve('2024', 'cold')).toEqual(['fire', 'cold']);
      // Q9 twin: the same structured fixture grants identically under 5e —
      // the read is ruleset-agnostic (one normalizer, both rulesets).
      expect(resolve('5e', 'fire')).toEqual(['fire']);
      expect(resolve('5e', 'cold')).toEqual(['fire', 'cold']);
    });

    it('5e trait proficiency lane: fixed arrays, single-object choices, and the missing-"from" guard (synthetic + disk anchors)', () => {
      // Canonical disk shape (public/data/races.json): ONE {choose, from}
      // object per trait — never an array (bug-racebuff-single-object-
      // proficiency-choices-throws: this lane used to .forEach an array shape
      // no 5e row ever carried and threw unhandled TypeErrors). A choice
      // object without a usable "from" emits nothing.
      const synthetic = {
        traits: [
          { name: 'Skill Proficiency', proficiencies: ['Perception'] },
          { name: 'Skill Choice', proficiency_choices: { choose: 2, from: ['Skill: Stealth', 'Skill: Athletics'] } },
          { name: 'Empty Choice', proficiency_choices: { choose: 1 } },
        ],
      };
      expect(computeRaceBuffs(synthetic, {}, '5e').proficiencies).toEqual([
        { name: 'Perception' },
        { name: '2 from: Skill: Stealth, Skill: Athletics', isChoice: true, choose: 2, from: ['Skill: Stealth', 'Skill: Athletics'] },
      ]);

      // Disk regression face: Dwarf "Tool Proficiency" and Half-Elf "Skill
      // Versatility" carry single-object proficiency_choices; the lane must
      // read the rows AS SHIPPED and surface each choice group as one
      // isChoice entry.
      const dwarf = races5e.find(r => r.name === 'Dwarf');
      const halfElf = races5e.find(r => r.name === 'Half-Elf');
      expect(dwarf && halfElf).toBeTruthy();

      const toolChoice = computeRaceBuffs(dwarf, {}, '5e').proficiencies.find(p => p.isChoice && p.from?.includes("Smith's Tools"));
      expect(toolChoice).toEqual({
        name: '1 from: Smith\'s Tools, Brewer\'s Supplies, Mason\'s Tools',
        isChoice: true,
        choose: 1,
        from: ["Smith's Tools", "Brewer's Supplies", "Mason's Tools"],
      });

      const skillChoice = computeRaceBuffs(halfElf, {}, '5e').proficiencies.find(p => p.isChoice && p.choose === 2);
      expect(skillChoice).toBeTruthy();
      expect(skillChoice.from.length).toBe(18);
      expect(skillChoice.name).toBe(`2 from: ${skillChoice.from.join(', ')}`);
    });

    it('pulls proficiencies and traits from subrace racial_traits', () => {
      const race = {
        subraces: [
          {
            name: 'High Elf',
            racial_traits: [
              { name: 'Cantrip', description: 'You know one cantrip', proficiencies: ['Arcana'] },
            ],
          },
        ],
      };
      const result = computeRaceBuffs(race, { race: { subrace: { name: 'High Elf' } } }, '5e');
      expect(result.proficiencies).toEqual([{ name: 'Arcana' }]);
      expect(result.traits).toEqual([{ name: 'Cantrip', description: 'You know one cantrip' }]);
    });

    it('adds subrace hit_point_bonus_per_level, ruleset-agnostic', () => {
      const race = { subraces: [{ name: 'Half-Orc', hit_point_bonus_per_level: 1 }] };
      const playerData = { race: { subrace: { name: 'Half-Orc' } } };
      expect(computeRaceBuffs(race, playerData, '5e').hitPointBonusPerLevel).toBe(1);
      expect(computeRaceBuffs(race, playerData, '2024').hitPointBonusPerLevel).toBe(1);
    });

    it('parses 2024 skill proficiencies from prose: "and", "or", and serial-comma separators', () => {
      // Zero prose-only rows exist on disk (the only "proficiency in the" trait,
      // Elf "Keen Senses", carries proficiency_choices — gated in the next
      // test), so the third fixture exercises the widened comma-inclusive
      // capture directly. NOTE (report-only): a prose-only "A, B, or C" row
      // grants ALL as fixed — the splitter conflates and/or; future data must
      // author proficiency_choices for pick-one semantics.
      const race = {
        traits: [
          { name: 'Skill Proficiency', description: 'Proficiency in the Perception and Stealth skills' },
          { name: 'Tool Proficiency', description: 'Proficiency in the Perception or Investigation skill' },
          { name: 'Keen Senses', description: 'You have proficiency in the Insight, Perception, or Survival skill.' },
        ],
      };
      const result = computeRaceBuffs(race, {}, '2024');
      expect(result.proficiencies).toEqual([
        { name: 'Skill: Perception' },
        { name: 'Skill: Stealth' },
        { name: 'Skill: Perception' },
        { name: 'Skill: Investigation' },
        { name: 'Skill: Insight' },
        { name: 'Skill: Perception' },
        { name: 'Skill: Survival' },
      ]);
    });

    it('gate: a trait with BOTH prose and proficiency_choices emits ONLY the choices — Elf disk pin (Keen Senses, choose-1-of-3, zero fixed grants)', () => {
      // The only 2024 disk trait with "proficiency in the" prose carries BOTH
      // the serial-comma sentence AND proficiency_choices. The gate makes the
      // structured choices the sole canonical path, so the prose lane must not
      // also grant the three skills as fixed (double-grant prevention).
      const elf = races2024.find(r => r.name === 'Elf');
      expect(elf).toBeTruthy();
      const keenSenses = elf.traits.find(t => t.name === 'Keen Senses');
      expect(keenSenses.description).toContain('Insight, Perception, or Survival');
      expect(keenSenses.proficiency_choices).toBeTruthy();
      expect(computeRaceBuffs(elf, {}, '2024').proficiencies).toEqual([
        { name: 'Skill: Insight', isChoice: true, choose: 1 },
        { name: 'Skill: Perception', isChoice: true, choose: 1 },
        { name: 'Skill: Survival', isChoice: true, choose: 1 },
      ]);
    });

    it('2024 prose skill parsing returns silently on non-matching or absent descriptions', () => {
      const race = {
        traits: [
          { name: 'Darkvision', description: 'You have darkvision with a range of 60 feet.' },
          { name: 'Bare', description: undefined },
        ],
      };
      expect(computeRaceBuffs(race, {}, '2024').proficiencies).toEqual([]);
    });

    it('expands 2024 proficiency_choices per option and duplicates Versatile options into feats', () => {
      const race = {
        // 2024 never reads ability_bonuses (the ASI lane is ruleset === '5e' only)
        ability_bonuses: [{ name: 'str', bonus: 2 }],
        traits: [
          { name: 'Skillful', proficiency_choices: { choose: '2', from: ['Perception', 'Stealth'] } },
          { name: 'Versatile', proficiency_choices: { choose: '1', from: ['Lucky'] } },
          { name: 'Versatile', proficiency_choices: { choose: '1' } }, // missing "from": guarded, nothing emitted
        ],
      };
      const result = computeRaceBuffs(race, {}, '2024');
      expect(result.abilityScoreIncreases).toEqual([]);
      expect(result.proficiencies).toEqual([
        { name: 'Perception', isChoice: true, choose: '2' },
        { name: 'Stealth', isChoice: true, choose: '2' },
        { name: 'Lucky', isChoice: true, choose: '1' },
      ]);
      // Current behavior: Versatile options land in BOTH proficiencies and feats.
      expect(result.feats).toEqual([{ name: 'Lucky', isChoice: true, choose: '1' }]);
    });

    it('computes race-only buffs when the subrace cannot be resolved', () => {
      const race = {
        ability_bonuses: [{ name: 'str', bonus: 2 }],
        subraces: [{ name: 'High Elf', ability_bonuses: [{ name: 'int', bonus: 1 }] }],
      };
      const raceOnly = [{ name: 'Strength', amount: 2 }];
      // no subrace selected on playerData
      expect(computeRaceBuffs(race, { race: {} }, '5e').abilityScoreIncreases).toEqual(raceOnly);
      // selected subrace does not match any listed subrace
      expect(computeRaceBuffs(race, { race: { subrace: { name: 'Drow' } } }, '5e').abilityScoreIncreases).toEqual(raceOnly);
      // null / undefined playerData (optional chain)
      expect(computeRaceBuffs(race, null, '5e').abilityScoreIncreases).toEqual(raceOnly);
      expect(computeRaceBuffs(race, undefined, '5e').abilityScoreIncreases).toEqual(raceOnly);
      // race lists no subraces at all
      const noSubraces = { ability_bonuses: [{ name: 'str', bonus: 2 }] };
      expect(
        computeRaceBuffs(noSubraces, { race: { subrace: { name: 'High Elf' } } }, '5e').abilityScoreIncreases
      ).toEqual(raceOnly);
    });
  });
});