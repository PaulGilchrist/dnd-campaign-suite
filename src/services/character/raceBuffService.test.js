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
//   on subrace racial_traits, which bypass this tokenizer — the subrace flow
//   now grants the recorded types through the STRUCTURED damage_resistance
//   field instead, owner ruling 2026-12-18, pinned below); Tiefling's prose
//   face stays verbatim-case (Q9 adds the structured "Fire" face beside it);
//   Dragonborn's garbage "the" grant dropped.
// - Owner ruling 2026-12-18 (resistance-lane grant family): applySubraceBuffs
//   now reads the structured damage_resistance field for 5e — the canonical
//   subrace grant lane (sibling: race-rules/5e.js getResistances). Every
//   Genasi subrace on disk grants its recorded resistance; the Dragonborn
//   ancestry types converge to the same outcome.
// - Owner ruling 2026-12-19 Q9 (EXTEND BOTH, uniformity): addDamageResistance
//   is now ONE consistent structured-field read for BOTH rulesets at BOTH
//   levels (race + subrace) through normalizeDamageResistanceTypes — the 5e
//   race-level fields (Dwarf "Poison" · Tiefling "Fire") become read here,
//   and the 5e-only subrace block in applySubraceBuffs is subsumed by the one
//   unified reader.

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
      // and strips each part's trailing "damage". NOTE (comment context flipped
      // by the 2026-12-18 ruling): the disk row rides on subrace racial_traits,
      // which applySubraceBuffs still pushes RAW — the prose never reaches this
      // tokenizer through the Genasi+subrace flow — but the subrace flow no
      // longer DROPS the recorded resistance: applySubraceBuffs now grants the
      // structured damage_resistance field for 5e (pinned in the Genasi grant
      // battery below), so Water Genasi characters receive Acid + Cold either
      // way. This pin keeps the race-level-trait tokenizer face honest.
      const genasi = races5e.find(r => r.name === 'Genasi');
      const waterGenasi = genasi.subraces.find(sr => sr.name === 'Water Genasi');
      const waterWalk = waterGenasi.racial_traits.find(t => t.index === 'water-walk');
      expect(waterWalk.description).toContain('resistance to acid and cold damage');
      const result = computeRaceBuffs({ traits: [waterWalk] }, {}, '5e');
      expect(result.resistances).toEqual(['acid', 'cold']);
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

    it('owner ruling 2026-12-18 convergence: Dragonborn subrace grants its recorded structured ancestry type', () => {
      // Same family outcome as the Genasi fix: the base race's "resistance to
      // the damage type …" prose is untyped ('the' guard, pinned above), and
      // the recorded type lives in the structured damage_resistance field —
      // which the 5e subrace lane now reads. Base Dragonborn (no subrace)
      // stays byte-identical [] (pinned below).
      const dragonborn = races5e.find(r => r.name === 'Dragonborn');
      const gold = dragonborn.subraces.find(sr => sr.name === 'Gold Dragonborn');
      expect(gold.damage_resistance).toBe('Fire');
      expect(
        computeRaceBuffs(dragonborn, { race: { subrace: { name: 'Gold Dragonborn' } } }, '5e').resistances
      ).toEqual(['Fire']);
    });

    it('owner ruling 2026-12-19 Q9: 5e race-level fields become read — Dwarf grants the recorded "Poison" (the prose scanner never matched "resistance against poison damage")', () => {
      // The 5e Dwarf records its resistance in the race-level structured
      // field (verbatim races.json: damage_resistance "Poison"); the trait
      // prose says "resistance AGAINST poison damage", which the
      // add5eTraitResistances clause scanner ("resistance to …") never
      // matched — pre-Q9 the wizard-buff lane granted a Dwarf NOTHING.
      const dwarf = races5e.find(r => r.name === 'Dwarf');
      expect(dwarf.damage_resistance).toBe('Poison');
      expect(computeRaceBuffs(dwarf, {}, '5e').resistances).toEqual(['Poison']);
    });

    it('owner ruling 2026-12-19 Q9: race-level damage_resistance becomes read — Tiefling grants the recorded "Fire" (structured) alongside the verbatim-case prose face; Dragonborn "the damage type" garbage grant stays dropped', () => {
      // Q9 extended the wizard-buff lane to the race-level structured field
      // (Dwarf "Poison" · Tiefling "Fire", verbatim races.json). Tiefling's
      // fire resistance is recorded TWICE on disk (race field + "Hellish
      // Resistance" trait prose), so both faces surface: the canonical "Fire"
      // from the field, the verbatim-case "fire" from the tokenizer (the
      // fixpass#55 contract is kept — its synthetic pins below). The case
      // duplication is report-only: zero production consumers read
      // raceBuffs.resistances (all four consume abilityScoreIncreases only).
      const tiefling = races5e.find(r => r.name === 'Tiefling');
      expect(tiefling.damage_resistance).toBe('Fire');
      expect(computeRaceBuffs(tiefling, {}, '5e').resistances).toEqual(['Fire', 'fire']);
      // Dragonborn "Damage Resistance" (verbatim): the 'the' guard drops the
      // literal "the" the old \w+ capture granted — and the Dragonborn race
      // row carries NO race-level damage_resistance (the ancestry type lives
      // in the subrace field), so base Dragonborn stays [].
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

    it('applies damage_resistance from race and subrace with deduplication — ONE consistent read, both rulesets (owner ruling 2026-12-19 Q9)', () => {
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
