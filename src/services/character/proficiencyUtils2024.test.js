// @maintained-by-ai 2026-12-11
// Lane: 2024-only getProficiencyChoiceCount ("Choose N" string parsing + majors
// schema). Pair split with proficiencyUtils.test.js: the 5e class.proficiency_choices
// and subrace lanes live there — not duplicated here (verified 2026-12-11: no other
// file exercises this export behaviorally — rules tests mock it, rules-core.test.js
// pins module identity only). Consumers: rules-core.js selects this module as `pu`
// for rules==='2024'; rules-proficiencies.js hands pu.getProficiencyChoiceCount to
// the shared proficiencyUtils.getProficiencies as the allowance counter for BOTH
// lanes. Disk anchors imported verbatim from public/data/2024/{classes,races}.json
// (re-verified 2026-12-11). Shapes NOT on 2024 disk are labeled synthetic pins:
// (a) race.starting_proficiency_options exists only in 5e races.json — reachable in
// 2024 only via user-supplied race keys; (b) disk majors nest proficiency_choices
// inside features[] — that lane is owned by majorFeatureChoices.test.js, this file
// pins only the direct class.major.proficiency_choices fallback branch; (c) the
// multi-digit "Choose 10" has no disk exemplar.
import { describe, it, expect, vi } from 'vitest';
import classes2024 from '../../../public/data/2024/classes.json';
import races2024 from '../../../public/data/2024/races.json';
import { getProficiencyChoiceCount } from './proficiencyUtils2024.js';

const diskClass = (name) => classes2024.find((c) => c.name === name);
const diskTrait = (raceName, traitName) => races2024
  .find((r) => r.name === raceName)
  .traits.find((t) => t.name === traitName);

const classOnly = (skillProficiencyChoices) => ({
  class: skillProficiencyChoices === undefined
    ? {}
    : { skill_proficiency_choices: skillProficiencyChoices },
  race: {},
});

describe('proficiencyUtils2024.getProficiencyChoiceCount', () => {
  describe('class.skill_proficiency_choices "Choose N" parsing', () => {
    // Disk verbatim anchors from public/data/2024/classes.json. Each string must
    // count into the skills lane and NEVER leak into the non-skill lane.
    it.each([
      ['Druid "Choose 2: …" counts its skills (": pool" suffix ignored)', 'Druid', 2],
      ['Barbarian "Choose any 2 from…" counts 2 (any token parsed)', 'Barbarian', 2],
      ['Bard "Choose any 3 (see chapter 1)" counts 3 (count-only; choices resolved in chapter 1)', 'Bard', 3],
    ])('%s', (_label, className, expected) => {
      const playerStats = classOnly(diskClass(className).skill_proficiency_choices);
      expect(getProficiencyChoiceCount(playerStats, true)).toBe(expected);
      expect(getProficiencyChoiceCount(playerStats, false)).toBe(0);
    });

    it.each([
      ['multi-digit numbers parse fully (synthetic — no disk exemplar)', 'Choose 10', 10],
      ['missing field counts 0', undefined, 0],
    ])('%s', (_label, value, expected) => {
      expect(getProficiencyChoiceCount(classOnly(value), true)).toBe(expected);
    });

    it('logs loudly when a non-empty prose phrase matches neither "Choose N" nor "Choose any N"', () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(getProficiencyChoiceCount(classOnly('Choose several skills'), true)).toBe(0);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining('Unrecognized skill_proficiency_choices prose')
      );
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Choose several skills'));
      errorSpy.mockRestore();
    });
  });

  describe('race.starting_proficiency_options (synthetic lane — 2024 races.json carries none)', () => {
    it('routes by the "Skill: " prefix of from[0] in both directions', () => {
      const skillPool = { class: {}, race: { starting_proficiency_options: { choose: 2, from: ['Skill: Perception', 'Skill: Stealth'] } } };
      const armorPool = { class: {}, race: { starting_proficiency_options: { choose: 3, from: ['Heavy Armor', 'Martial Weapons', 'Shields'] } } };

      expect(getProficiencyChoiceCount(skillPool, true)).toBe(2);
      expect(getProficiencyChoiceCount(skillPool, false)).toBe(0);
      expect(getProficiencyChoiceCount(armorPool, false)).toBe(3);
      expect(getProficiencyChoiceCount(armorPool, true)).toBe(0);
    });

    it('skips missing/empty from gracefully, mirroring the traits/major guard lanes', () => {
      // fixpass#592: every from[0] read in this lane-set — starting_proficiency_options
      // included — now goes through countChoicesForLane, whose guard
      // (`options.from && options.from.length > 0`) is the idiom the traits/major
      // lanes always used. Missing/empty from contributes 0 instead of throwing.
      expect(getProficiencyChoiceCount({ class: {}, race: { starting_proficiency_options: { choose: 1 } } }, true)).toBe(0);
      expect(getProficiencyChoiceCount({ class: {}, race: { starting_proficiency_options: { choose: 1, from: [] } } }, false)).toBe(0);
    });
  });

  describe('race traits proficiency_choices (disk-backed)', () => {
    it('counts Elf Keen Senses as skills only; Human Skillful + Versatile split across lanes; guarded against missing/empty from and choose=0', () => {
      const elf = { class: {}, race: { traits: [diskTrait('Elf', 'Keen Senses')] } };
      expect(getProficiencyChoiceCount(elf, true)).toBe(1);
      expect(getProficiencyChoiceCount(elf, false)).toBe(0);
      // skills defaults to true when the parameter is omitted
      expect(getProficiencyChoiceCount(elf)).toBe(1);

      // Versatile's pool is FEATS (no "Skill: " prefix) — counted as non-skills
      // today (prefix-lane quirk, pinned honestly). Zero-contribution noise rows
      // ride along: trait without proficiency_choices, empty from, choose=0.
      const human = {
        class: {},
        race: {
          traits: [
            diskTrait('Human', 'Skillful'),
            diskTrait('Human', 'Versatile'),
            { name: 'Darkvision' },
            { proficiency_choices: { choose: 1, from: [] } },
            { proficiency_choices: { choose: 0, from: ['Skill: Performance'] } },
          ],
        },
      };
      expect(getProficiencyChoiceCount(human, true)).toBe(1);
      expect(getProficiencyChoiceCount(human, false)).toBe(1);
    });
  });

  describe('class.major.proficiency_choices (synthetic shape — disk majors nest choices in features[], owned by majorFeatureChoices.test.js)', () => {
    it('sums array entries per lane and skips entries with empty or missing from', () => {
      const major = {
        class: { major: { proficiency_choices: [{ choose: 1, from: ['Skill: History'] }, { choose: 2, from: ['Heavy Armor', 'Martial Weapons'] }] } },
        race: {},
      };
      expect(getProficiencyChoiceCount(major, true)).toBe(1);
      expect(getProficiencyChoiceCount(major, false)).toBe(2);

      const guarded = { class: { major: { proficiency_choices: [{ choose: 1, from: [] }, { choose: 1 }] } }, race: {} };
      expect(getProficiencyChoiceCount(guarded, true)).toBe(0);
      expect(getProficiencyChoiceCount(guarded, false)).toBe(0);
    });

    it('returns 0 when major has no direct proficiency_choices (null, or an object without the field)', () => {
      // The all-empty shape is already covered by the "missing field" row above.
      // These pin the `major?.` guard's null path and the realistic disk path
      // (major object present, direct choices absent).
      expect(getProficiencyChoiceCount({ class: { major: null }, race: {} }, true)).toBe(0);
      expect(getProficiencyChoiceCount({ class: { major: { name: 'Battle Master' } }, race: {} }, true)).toBe(0);
    });
  });

  describe('combined sources', () => {
    it('sums each lane exactly: skills = disk class string + disk trait, non-skills = spo + major', () => {
      const playerStats = {
        class: {
          skill_proficiency_choices: diskClass('Druid').skill_proficiency_choices,
          major: { proficiency_choices: [{ choose: 1, from: ['Tool: Alchemist\'s Supplies'] }] },
        },
        race: {
          starting_proficiency_options: { choose: 2, from: ['Medium Armor', 'Shields'] },
          traits: [diskTrait('Elf', 'Keen Senses')],
        },
      };
      // skills lane: 'Choose 2' + Keen Senses 1; spo/major must NOT leak in.
      expect(getProficiencyChoiceCount(playerStats, true)).toBe(3);
      // non-skill lane: spo 2 + major 1; the class string must NOT leak in.
      expect(getProficiencyChoiceCount(playerStats, false)).toBe(3);
    });
  });

  describe('malformed input', () => {
    it('fails loudly (TypeError) when class or race is missing', () => {
      expect(() => getProficiencyChoiceCount({ race: {} })).toThrow(TypeError);
      expect(() => getProficiencyChoiceCount({ class: {} })).toThrow(TypeError);
      expect(() => getProficiencyChoiceCount({ class: {}, race: null }, false)).toThrow(TypeError);
    });
  });
});