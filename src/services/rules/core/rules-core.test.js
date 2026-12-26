// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Composition-contract lane for the rules.js facade: pins ONLY the wiring sub-modules
// cannot see — that getSubModules selects the REAL implementation bundle per ruleset.
// Zero vi.mock: with rules-error-handling.test.js this is the mockless loadability
// proof for the whole rules graph that every mocked lane leans on.
// OWNED HERE (cite, never re-run elsewhere):
//   - Bundle identity, both rulesets, all slots EXCEPT abilityCalc.getCarryingCapacity
//     (that identity + the capacity law belong to rules-carryingCapacity.test.js —
//     not duplicated here).
//   - getSpellMaxLevel truth table: shared/spell-utils.js has no dedicated test file
//     and every trunk lane mocks it (rules.getPlayerStats.test.js:206-208), so this is
//     the only honest coverage of the function CharSpellSlots.jsx:10 consumes through
//     the facade.
// OWNED ELSEWHERE: wrapper dispatch + exact-arg routing incl. the getSpellAbilities
//   arity fork (rules.test.js mocked-seam lane); #1251 capacity law — STR x 15 disk
//   bytes, both rulesets, sizeMultiplier, never-HP (rules-carryingCapacity.test.js);
//   getArmorClass / getLanguages / getMagicItems delegates through the facade
//   (rules.test.js real-delegate rows); rules.getActions (rules-error-handling.test.js
//   guard table); ability math canon (abilityCalc.test.js / abilityCalc2024.test.js);
//   ruleset precedence (rules.helpers.test.js + the rules.test.js call-site seam).
// REMOVED 2026-12-12: the passthrough-identity test (every live key is behaviorally
//   owned above; rules.getAbilityLongName / rules.getProficiencies have zero callers
//   app-wide — dead surface per the rules.test.js census ruling) and the duplicate
//   #1251 capacity pin (rules-carryingCapacity.test.js is the stronger law lane).
// NO-CLOCK: pure synchronous asserts, zero timers/Date.now.
import { describe, it, expect } from 'vitest';

import rules from '../rules.js';
import { getAbilities as getAbilities5e, getHitPoints as getHitPoints5e } from './abilityCalc.js';
import { getAbilities as getAbilities2024, getHitPoints as getHitPoints2024 } from './abilityCalc2024.js';
import { getSpellAbilities as getSpellAbilities5e } from './spellCalc.js';
import { getSpellAbilities as getSpellAbilities2024 } from './spellCalc2024.js';
import { getAttacks as getAttacks5e } from './attackCalc.js';
import { getAttacks as getAttacks2024 } from './attackCalc2024.js';
import * as proficiencyUtils from '../../character/proficiencyUtils.js';
import * as proficiencyUtils2024 from '../../character/proficiencyUtils2024.js';
import classRules from '../../character/classRules.js';
import classRules2024 from '../../character/classRules2024.js';
import { rules5e, rules2024 } from '../../character/race-rules/index.js';

describe('rules facade composition contract', () => {
  it.each([
    {
      ruleset: '5e',
      use2024: false,
      abilities: getAbilities5e,
      hitPoints: getHitPoints5e,
      spell: getSpellAbilities5e,
      attacks: getAttacks5e,
      profUtils: proficiencyUtils,
      classes: classRules,
      races: rules5e,
    },
    {
      ruleset: '2024',
      use2024: true,
      abilities: getAbilities2024,
      hitPoints: getHitPoints2024,
      spell: getSpellAbilities2024,
      attacks: getAttacks2024,
      profUtils: proficiencyUtils2024,
      classes: classRules2024,
      races: rules2024,
    },
  ])('getSubModules wires the real $ruleset implementation bundle', ({ ruleset, use2024, abilities, hitPoints, spell, attacks, profUtils, classes, races }) => {
    const m = rules.getSubModules({ rules: ruleset }, {});

    expect(m.use2024).toBe(use2024);
    expect(m.abilityCalc.getAbilities).toBe(abilities);
    expect(m.abilityCalc.getHitPoints).toBe(hitPoints);
    expect(m.spellCalc.getSpellAbilities).toBe(spell);
    expect(m.attackCalc).toBe(attacks);
    expect(m.proficiencyUtils).toBe(profUtils);
    expect(m.classRules).toBe(classes);
    expect(m.raceRules).toBe(races);
  });

  it('getSpellMaxLevel: highest non-zero slot level wins; non-slots and out-of-table levels are ignored', () => {
    const cases = [
      [null, null],
      [undefined, null],
      [{}, null],
      [{ spell_slots_level_1: 0, spell_slots_level_2: 0 }, null],
      [{ spell_slots_level_1: -1 }, null],
      [{ spell_slots_level_1: null, spell_slots_level_2: 2, spell_slots_level_3: null }, 2],
      [{ spell_slots_level_1: 4, spell_slots_level_3: 3, spell_slots_level_9: 1 }, 9],
      [{ spell_slots_level_1: 4, spell_slots_level_10: 5 }, 1],
    ];

    for (const [spellAbilities, expected] of cases) {
      expect(rules.getSpellMaxLevel(spellAbilities)).toBe(expected);
    }
  });
});