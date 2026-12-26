// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Unit lane for the shared proficiency engine (proficiencyUtils.js). This file
// owns the 5e-schema getProficiencies contract — and because
// proficiencyUtils2024.js re-exports getProficiencies from here, it also owns
// the shared implementation behind the 2024 lane. 2024-specific
// getProficiencyChoiceCount ("Choose N" string parsing, majors/traits schema)
// lives in proficiencyUtils2024.test.js. End-to-end pins (e.g. CLA-181 via
// rules-proficiencies.implementsOfMercy.test.js) live in the rules/ lane;
// rules-lane tests mock or wiring-check this util, so its numeric contracts —
// pool composition, prefix handling, allowance arithmetic — are pinned ONLY here.
import { describe, it, expect } from 'vitest';
import { getProficiencies, getProficiencyChoiceCount } from './proficiencyUtils.js';

describe('proficiencyUtils', () => {
  describe('getProficiencies', () => {
    const defaultConfig = {
      raceProficiencies: () => [],
      bonusSource: null,
    };

    it('builds the skill pool from class, race, and config sources; merges selected skills without inflating the allowance', () => {
      const playerStats = {
        class: {
          proficiencies: ['Skill: Athletics', 'Skill: Perception', 'Light Armor'],
        },
        race: {
          starting_proficiencies: ['Skill: Survival', 'Darkvision'],
        },
        skillProficiencies: ['Stealth', 'Athletics'],
        // playerStats.proficiencies is the non-skill lane — must be ignored here
        proficiencies: ['Skill: Acrobatics'],
      };
      const config = {
        ...defaultConfig,
        raceProficiencies: () => ['Skill: Intimidation'],
      };

      const [allowed, proficiencies] = getProficiencies(playerStats, true, () => 0, config);

      // Exact set: Skill:-prefixed entries stripped, non-skills excluded,
      // deduplicated, sorted; non-skill and un-prefixed entries kept out.
      expect(proficiencies).toEqual(['Athletics', 'Intimidation', 'Perception', 'Stealth', 'Survival']);
      // Allowance = pool at computation time (Athletics, Intimidation, Perception,
      // Survival) + background 2; already-selected Stealth is not re-granted.
      expect(allowed).toBe(6);
    });

    it('accumulates background, bonus_skill_proficiencies, and choice counts into the allowance', () => {
      const playerStats = {
        class: {
          proficiencies: ['Skill: Athletics'],
          proficiency_choices: [
            { choose: 2, from: ['Skill: Acrobatics', 'Skill: Stealth', 'Skill: Perception'] },
          ],
        },
        race: { starting_proficiencies: [] },
        skillProficiencies: [],
      };
      const config = {
        raceProficiencies: () => [],
        bonusSource: {
          bonus_skill_proficiencies: 2,
          proficiency_choices: [
            { choose: 1, from: ['Skill: History', 'Skill: Insight'] },
            { choose: 1, from: ['Tool: Forgery Kit'] },
          ],
        },
      };

      // Choice count is stubbed to isolate the accumulation arithmetic — the
      // real choice summing is pinned in the getProficiencyChoiceCount lane.
      const [allowed, proficiencies] = getProficiencies(playerStats, true, () => 2, config);

      // Bonus-choice skills merge into the pool; the Tool: option does not leak.
      expect(proficiencies).toEqual(['Athletics', 'History', 'Insight']);
      // pool(3) + background(2) + bonus_skill_proficiencies(2) + class choices(2)
      expect(allowed).toBe(9);
    });

    it('merges Skill: prefixed bonus_proficiencies as fixed grants without inflating the allowance (CLA-181 Implements of Mercy)', () => {
      const config = {
        raceProficiencies: () => [],
        bonusSource: {
          bonus_proficiencies: ['Skill: Insight', 'Skill: Medicine', 'Herbalism Kit'],
        },
      };
      const playerStats = {
        class: { proficiencies: [] },
        race: { starting_proficiencies: [] },
        skillProficiencies: ['Religion'],
      };

      const [allowed, proficiencies] = getProficiencies(playerStats, true, () => 0, config);

      expect(proficiencies).toEqual(['Insight', 'Medicine', 'Religion']);
      // Fixed grants must not inflate the selectable allowance (background 2 only)
      expect(allowed).toBe(2);
    });

    it('builds the non-skill pool with dedupe, bonus grants, and allowance computed before selected merges', () => {
      const playerStats = {
        class: {
          proficiencies: ['Light Armor', 'Medium Armor', 'Skill: Athletics'],
        },
        race: {
          starting_proficiencies: ['Light Armor', 'Darkvision'],
        },
        proficiencies: ['Medium Armor', 'Shields'],
      };
      const config = {
        ...defaultConfig,
        bonusSource: { bonus_proficiencies: ['Heavy Armor', 'Skill: Insight'] },
      };

      const [allowed, proficiencies] = getProficiencies(playerStats, false, () => 1, config);

      // Skills excluded (Athletics, Insight), deduped, non-armor grants
      // (Darkvision) pass through, bonus grants merged, already-selected
      // Shields merged last.
      expect(proficiencies).toEqual(['Darkvision', 'Heavy Armor', 'Light Armor', 'Medium Armor', 'Shields']);
      // pool at computation time (4) + class choices stub(1); Shields, merged
      // after the count, is present but not re-granted.
      expect(allowed).toBe(5);
    });

    it('merges background tool proficiencies and tool choices into the non-skill pool', () => {
      const config = {
        ...defaultConfig,
        backgroundToolProficiencies: () => ['Tool: Cook\'s Supplies'],
        backgroundToolProficiencyChoices: () => [
          { choose: 1, from: ['Tool: Alchemist Supplies', 'Tool: Brewer Supplies'] },
        ],
      };
      const playerStats = {
        class: { proficiencies: ['Light Armor'] },
        race: { starting_proficiencies: [] },
        proficiencies: [],
      };

      const [allowed, proficiencies] = getProficiencies(playerStats, false, () => 0, config);

      expect(proficiencies).toEqual([
        'Light Armor',
        'Tool: Alchemist Supplies',
        'Tool: Brewer Supplies',
        'Tool: Cook\'s Supplies',
      ]);
      // NOTE: the background tool CHOICE's choose count does not enter the
      // allowance — the non-skill lane reassigns proficienciesAllowed from
      // pool.length + class choices after the += attempt, discarding it.
      // Pinned as current behavior (reported as a source bug); this becomes 5
      // (pool 4 + choose 1) if the source is fixed.
      expect(allowed).toBe(4);
    });

    it.each([
      ['missing class', { skillProficiencies: [] }, defaultConfig],
      ['undefined race', { class: { proficiencies: [] }, skillProficiencies: [] }, defaultConfig],
      ['raceProficiencies returns null', { class: { proficiencies: [] }, race: { starting_proficiencies: [] }, skillProficiencies: [] }, { ...defaultConfig, raceProficiencies: () => null }],
    ])('fails loudly (TypeError) on malformed input: %s', (_label, playerStats, config) => {
      expect(() => getProficiencies(playerStats, true, () => 0, config)).toThrow(TypeError);
    });
  });

  describe('getProficiencyChoiceCount', () => {
    const kitchenSink = (prefix) => ({
      class: {
        proficiency_choices: [
          { choose: 2, from: [`${prefix}Acrobatics`, `${prefix}Stealth`] },
          { choose: 1, from: [`${prefix}Perception`] },
        ],
      },
      race: {
        starting_proficiency_options: { choose: 1, from: [`${prefix}Intimidation`] },
        subrace: {
          racial_traits: [
            { proficiency_choices: { choose: 1, from: [`${prefix}Survival`] } },
          ],
        },
      },
    });

    it.each([
      ['Skill: ', true, 'Light Armor'],
      ['', false, 'Skill: Survival'],
    ])('sums %j choices across class, race options, and subrace traits in the skills=%s lane; ignores a non-matching %j subrace trait', (prefix, skills, noise) => {
      const stats = kitchenSink(prefix);
      stats.race.subrace.racial_traits.push({ proficiency_choices: { choose: 1, from: [noise] } });

      expect(getProficiencyChoiceCount(stats, skills)).toBe(5);
    });

    it('returns 0 for empty or zero-choose choices and fails loudly on missing class/race or non-string from[0]', () => {
      expect(getProficiencyChoiceCount({ class: {}, race: {} }, true)).toBe(0);
      expect(getProficiencyChoiceCount({ class: {}, race: {} }, false)).toBe(0);
      expect(getProficiencyChoiceCount({
        class: { proficiency_choices: [{ choose: 0, from: ['Skill: Acrobatics'] }] },
        race: {},
      }, true)).toBe(0);
      expect(() => getProficiencyChoiceCount({ race: {} }, true)).toThrow(TypeError);
      expect(() => getProficiencyChoiceCount({ class: {} }, false)).toThrow(TypeError);
      // The from guard covers missing/empty from only — a non-string entry
      // still throws (sibling-lane parity, fixpass#592).
      expect(() => getProficiencyChoiceCount({
        class: { proficiency_choices: [{ choose: 2, from: [undefined] }] },
        race: {},
      }, true)).toThrow(TypeError);
    });

    // fixpass#592: every from[0] read now goes through countChoicesForLane's guard
    // (`from && from.length > 0` — sibling parity with the 2024 traits/major lanes):
    // missing/empty from contributes 0 in both lanes instead of throwing a TypeError.
    it.each([
      ['class choice missing from', { class: { proficiency_choices: [{ choose: 2 }] }, race: {} }],
      ['class choice empty from', { class: { proficiency_choices: [{ choose: 2, from: [] }] }, race: {} }],
      ['race options missing from', { class: {}, race: { starting_proficiency_options: { choose: 1 } } }],
      ['subrace trait empty from', { class: {}, race: { subrace: { racial_traits: [{ proficiency_choices: { choose: 1, from: [] } }] } } }],
    ])('contributes 0 (no TypeError) on malformed proficiency_choices: %s', (_label, playerStats) => {
      expect(getProficiencyChoiceCount(playerStats, true)).toBe(0);
      expect(getProficiencyChoiceCount(playerStats, false)).toBe(0);
    });
  });
});