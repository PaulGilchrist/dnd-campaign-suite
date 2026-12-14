// @maintained-by-ai 2026-11-27
import { describe, it, expect } from 'vitest';
import { computeRaceBuffs } from './raceBuffService.js';
import races5e from '../../../public/data/races.json';
import races2024 from '../../../public/data/2024/races.json';

// Coverage notes (audited 2026-11-27):
// - This file is the sole behavioral home for computeRaceBuffs: consumers
//   (src/config/utils.js, src/hooks/wizard/useWizardAbilities.js,
//   src/components/character-creation/WizardStepAbilities.jsx) all vi.mock it in
//   their own tests, so nothing here is duplicated elsewhere.
// - Dead export unpinned (#1916, re-verified 2026-11-27): applyRaceBuffsToPlayerData
//   has zero production callers (grep across src/ finds none) — its tests were
//   removed. If the export is ever wired back up, mergeDeduplicated dedup/append/
//   create semantics are canonically tested in src/services/shared/buffApplier.test.js.
// - Source dead-branch flag (#1916): raceBuffService.js L111-113 re-pushes a
//   'Trance' trait, but L94 already pushed every trait unconditionally, so the
//   some() guard can never fire. The traits test pins the observable outcome
//   (exactly one Trance entry).
// - Serial-comma regex fix (bug-list item, fixed): the addSkillProficiencies2024
//   capture class now includes commas, so serial-comma lists ("Insight,
//   Perception, or Survival skill") parse. The prose lane is additionally
//   GATED on the trait not carrying proficiency_choices — the structured
//   choices shape is the sole canonical path when present, prose is the
//   fallback for prose-only rows. Disk has ZERO prose-only rows (Elf "Keen
//   Senses" is the only "proficiency in the" trait and carries choices), so
//   the regex fix is latent-capability and the gate is double-grant
//   prevention; the Elf disk-behavior-unchanged outcome is pinned below.
// - fixpass#55 discovery, 5e side (fixed): add5eTraitResistances now uses the
//   clause-capture idiom (whole clause to sentence end + 'the' guard + "and"
//   split + trailing-"damage" strip), mirroring race-rules/2024.js. Pinned
//   below: Water Genasi verbatim prose grants BOTH types (the disk row rides
//   on subrace racial_traits, which bypass this tokenizer — reported, not
//   fixed here); Tiefling unchanged; Dragonborn's garbage "the" grant dropped.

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

    it('applies starting_proficiencies from race and subrace, ruleset-agnostic', () => {
      const race = {
        starting_proficiencies: ['Perception'],
        subraces: [{ name: 'High Elf', starting_proficiencies: ['Stealth'] }],
      };
      const expected = [{ name: 'Perception' }, { name: 'Stealth' }];
      expect(computeRaceBuffs(race, { race: { subrace: { name: 'High Elf' } } }, '5e').proficiencies).toEqual(expected);
      expect(computeRaceBuffs(race, { race: { subrace: { name: 'High Elf' } } }, '2024').proficiencies).toEqual(expected);
    });

    it('deduplicates languages when race and subrace overlap', () => {
      const race = {
        languages: ['Common'],
        subraces: [{ name: 'High Elf', languages: ['Common', 'Elvish'] }],
      };
      const result = computeRaceBuffs(race, { race: { subrace: { name: 'High Elf' } } }, '5e');
      expect(result.languages).toEqual(['Common', 'Elvish']);
    });

    it('passes race traits through exactly once (never double-pushes Trance)', () => {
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

    it('fixpass#55 discovery: coordinated "and" clause grants BOTH types — Water Genasi "Water Walk" verbatim prose', () => {
      // Verbatim races.json row (5e Water Genasi "Water Walk"): ONE "resistance
      // to" prefix coordinates TWO types; the clause capture splits on "and"
      // and strips each part's trailing "damage". NOTE (report-only): the disk
      // row rides on subrace racial_traits, which applySubraceBuffs pushes RAW —
      // the prose never reaches this tokenizer through the Genasi+subrace flow
      // (empirically []). The pin exercises the fixed tokenizer on the verbatim
      // prose through the lane's actual input shape (race-level traits); the
      // subrace routing bypass is a separate reported finding, not fixed here.
      const genasi = races5e.find(r => r.name === 'Genasi');
      const waterGenasi = genasi.subraces.find(sr => sr.name === 'Water Genasi');
      const waterWalk = waterGenasi.racial_traits.find(t => t.index === 'water-walk');
      expect(waterWalk.description).toContain('resistance to acid and cold damage');
      const result = computeRaceBuffs({ traits: [waterWalk] }, {}, '5e');
      expect(result.resistances).toEqual(['acid', 'cold']);
    });

    it('disk grant faces: Tiefling "Hellish Resistance" stays byte-identical; Dragonborn "the damage type" garbage grant is dropped', () => {
      // Tiefling is the only other live 5e disk face reaching this tokenizer
      // (race-level trait): single type, prose case preserved, trailing " damage"
      // stripped — unchanged by the fixpass#55 adaptation.
      const tiefling = races5e.find(r => r.name === 'Tiefling');
      expect(computeRaceBuffs(tiefling, {}, '5e').resistances).toEqual(['fire']);
      // Dragonborn "Damage Resistance" (verbatim): the 'the' guard drops the
      // literal "the" the old \w+ capture granted — the only face whose output
      // changes, and a garbage-grant correction (the structured
      // damage_resistance field owns the real type).
      const dragonborn = races5e.find(r => r.name === 'Dragonborn');
      expect(computeRaceBuffs(dragonborn, {}, '5e').resistances).toEqual([]);
    });

    it('coordinated "and" list with a different type pair proves the capture is generic (fixpass#55 pattern)', () => {
      // Synthetic variant of the Water Genasi shape with a DIFFERENT pair, each
      // part carrying its own trailing "damage": proves the splitter is generic,
      // not pinned to acid/cold.
      const race = {
        traits: [{
          name: 'Synthetic Coordinated Resistance',
          description: 'You have resistance to poison damage and thunder damage.',
        }],
      };
      const result = computeRaceBuffs(race, {}, '5e');
      expect(result.resistances).toEqual(['poison', 'thunder']);
    });

    it('builds 5e trait proficiencies from proficiencies arrays and the canonical single-object proficiency_choices', () => {
      // Canonical disk shape (public/data/races.json): ONE {choose, from}
      // object per trait — never an array (bug-racebuff-single-object-
      // proficiency-choices-throws retired the array fixture). A choice
      // object without a usable "from" emits nothing (guarded like the
      // 2024 sibling lane).
      const race = {
        traits: [
          { name: 'Skill Proficiency', proficiencies: ['Perception'] },
          { name: 'Skill Choice', proficiency_choices: { choose: 2, from: ['Skill: Stealth', 'Skill: Athletics'] } },
          { name: 'Empty Choice', proficiency_choices: { choose: 1 } },
        ],
      };
      const result = computeRaceBuffs(race, {}, '5e');
      expect(result.proficiencies).toEqual([
        { name: 'Perception' },
        { name: '2 from: Skill: Stealth, Skill: Athletics', isChoice: true, choose: 2, from: ['Skill: Stealth', 'Skill: Athletics'] },
      ]);
    });

    it('regression: real 5e disk rows (Dwarf, Half-Elf) compute without throwing (single-object proficiency_choices)', () => {
      // The live crash face: Dwarf "Tool Proficiency" and Half-Elf "Skill
      // Versatility" carry single-object proficiency_choices; the 5e trait
      // lane used to .forEach them (unhandled TypeError through
      // validateAbilityTotals). The lane must read the rows AS SHIPPED and
      // surface each choice group as one isChoice entry.
      const dwarf = races5e.find(r => r.name === 'Dwarf');
      const halfElf = races5e.find(r => r.name === 'Half-Elf');
      expect(dwarf && halfElf).toBeTruthy();

      const dwarven = computeRaceBuffs(dwarf, {}, '5e');
      const toolChoice = dwarven.proficiencies.find(p => p.isChoice && p.from?.includes("Smith's Tools"));
      expect(toolChoice).toEqual({
        name: '1 from: Smith\'s Tools, Brewer\'s Supplies, Mason\'s Tools',
        isChoice: true,
        choose: 1,
        from: ["Smith's Tools", "Brewer's Supplies", "Mason's Tools"],
      });

      const elven = computeRaceBuffs(halfElf, {}, '5e');
      const skillChoice = elven.proficiencies.find(p => p.isChoice && p.choose === 2);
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

    it('applies 2024 damage_resistance from race and subrace with deduplication', () => {
      const resolve = (subResistance) =>
        computeRaceBuffs(
          { damage_resistance: 'fire', subraces: [{ name: 'Variant', damage_resistance: subResistance }] },
          { race: { subrace: { name: 'Variant' } } },
          '2024'
        ).resistances;
      expect(resolve('fire')).toEqual(['fire']);
      expect(resolve('cold')).toEqual(['fire', 'cold']);
    });

    it('parses 2024 skill proficiencies from trait descriptions ("and" and "or" separators)', () => {
      const race = {
        traits: [
          { name: 'Skill Proficiency', description: 'Proficiency in the Perception and Stealth skills' },
          { name: 'Tool Proficiency', description: 'Proficiency in the Perception or Investigation skill' },
        ],
      };
      const result = computeRaceBuffs(race, {}, '2024');
      expect(result.proficiencies).toEqual([
        { name: 'Skill: Perception' },
        { name: 'Skill: Stealth' },
        { name: 'Skill: Perception' },
        { name: 'Skill: Investigation' },
      ]);
    });

    it('Elf disk-behavior-unchanged pin: Keen Senses ships choose-1-of-3 choices and ZERO fixed prose grants', () => {
      // The only 2024 disk trait with "proficiency in the" prose carries BOTH
      // the serial-comma sentence AND proficiency_choices. The gate makes the
      // structured choices the sole canonical path, so the prose lane must not
      // also grant the three skills as fixed (pre-fix the regex never matched
      // the serial comma, so this exact output is unchanged on disk).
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

    it('parses a prose-only serial-comma skill list into the fixed skills the splitter yields', () => {
      // Latent-capability pin: zero prose-only rows exist on disk, so this
      // fixture exercises the widened capture directly. NOTE (report-only):
      // a prose-only "A, B, or C" row grants ALL as fixed — the splitter
      // conflates and/or; future data must author proficiency_choices for
      // pick-one semantics.
      const race = {
        traits: [
          { name: 'Keen Senses', description: 'You have proficiency in the Insight, Perception, or Survival skill.' },
        ],
      };
      const result = computeRaceBuffs(race, {}, '2024');
      expect(result.proficiencies).toEqual([
        { name: 'Skill: Insight' },
        { name: 'Skill: Perception' },
        { name: 'Skill: Survival' },
      ]);
    });

    it('gate: prose + proficiency_choices on one trait emits ONLY the choices, never fixed prose grants', () => {
      const race = {
        traits: [
          {
            name: 'Keen Senses',
            description: 'You have proficiency in the Insight, Perception, or Survival skill.',
            proficiency_choices: { choose: 1, from: ['Skill: Insight', 'Skill: Perception', 'Skill: Survival'] },
          },
        ],
      };
      const result = computeRaceBuffs(race, {}, '2024');
      expect(result.proficiencies).toEqual([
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
