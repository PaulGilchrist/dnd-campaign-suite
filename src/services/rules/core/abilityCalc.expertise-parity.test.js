// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Parity contract (fix#81 precedent): the expertise law in abilityCalc.js (5e)
// and abilityCalc2024.js (2024) is ONE contract across twins — same inputs ⇒
// byte-equal skill bonuses — and both must match RAW: expertise doubles the
// proficiency bonus ONLY where already proficient ("Choose two of your skill
// proficiencies" — classes.json Bard/Rogue; 2024/classes.json Bard/Rogue/
// Ranger Expertise rows). Defect pair #1231/#1232 fixed identically; both
// twins' test files delegate this pin here, making this lane the drift alarm
// if either twin diverges from the law or from its sibling again.
import { describe, it, expect, vi } from 'vitest';
import { getAbilities as getAbilities5e } from './abilityCalc.js';
import { getAbilities as getAbilities2024 } from './abilityCalc2024.js';

// Deterministic skill list — the shared setup's inert fetch would make the
// real loader log + return []. Only loadSkills is on this graph's import
// path; the loadWildMagicSurgeTable key several siblings carry is dead here,
// and evaluateAutoExpression is NOT mocked (sibling policy: getAbilities
// never evaluates expressions — the real evaluator stays policy).
const mockSkills = [
  { name: 'Athletics', ability: 'Strength' },
  { name: 'Acrobatics', ability: 'Dexterity' },
  { name: 'Sleight of Hand', ability: 'Dexterity' },
  { name: 'Stealth', ability: 'Dexterity' },
  { name: 'Arcana', ability: 'Intelligence' },
  { name: 'History', ability: 'Intelligence' },
  { name: 'Perception', ability: 'Wisdom' },
];

vi.mock('../../ui/dataLoader.js', () => ({
  loadSkills: vi.fn(() => Promise.resolve(mockSkills)),
}));

// Neutral racial axis so the 5e twin's getRacialBonus cannot skew parity
// (the 2024 twin never calls it).
vi.mock('../../character/race-rules/index.js', () => ({
  rules5e: { getRacialBonus: vi.fn(() => 0) },
}));

describe('abilityCalc expertise parity (5e twin vs 2024 twin)', () => {
  // One stats shape satisfying both reader axes: 5e class.saving_throws,
  // 2024 class.saving_throw_proficiencies. proficiency mirrors the trunk's
  // level-derived PB (level 5 → 3): THEME 2.5 (owner ruling 2026-12-21) —
  // getAbilities reads the TRUNK proficiency, the single source.
  const parityStats = (skillProficiencies, expertise) => ({
    level: 5,
    proficiency: 3,
    abilities: [
      { name: 'Strength', baseScore: 16, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
      { name: 'Dexterity', baseScore: 14, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
      { name: 'Constitution', baseScore: 12, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
      { name: 'Intelligence', baseScore: 10, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
      { name: 'Wisdom', baseScore: 13, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
      { name: 'Charisma', baseScore: 8, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 },
    ],
    class: {
      name: 'Rogue',
      hit_die: 8,
      saving_throws: ['Dexterity'],
      saving_throw_proficiencies: ['Dexterity'],
    },
    race: { name: 'Human', subrace: null },
    skillProficiencies,
    expertise,
    saveProficiencies: [],
  });

  // Full skill surface as a sorted digest — the parity comparison.
  const skillBonuses = (abilities) => abilities
    .flatMap(a => a.skills.map(s => `${s.name}:${s.bonus}`))
    .sort();

  // RAW table. Level 5 PB +3; DEX 14 → +2, INT 10 → +0. Acrobatics (never
  // proficient in any row) pins the "neither" quadrant in every case; no
  // standalone "neither" row — with nothing proficient the expertise array
  // is never consulted, so it would be byte-identical to the "expert, NOT
  // proficient" row.
  // [label, skillProficiencies, expertise, expected discriminating bonuses]
  const cases = [
    ['expert + proficient', ['Stealth'], ['Stealth'], { Stealth: 8, Acrobatics: 2 }], // 2 + 3 + 3
    ['expert, NOT proficient', [], ['Stealth'], { Stealth: 2, Acrobatics: 2 }], // RAW + post-fix: no phantom bonus
    ['proficient only', ['Stealth'], [], { Stealth: 5, Acrobatics: 2 }], // 2 + 3
    ['mixed legal + illegal marks', ['Sleight of Hand'], ['Sleight of Hand', 'Arcana'],
      { 'Sleight of Hand': 8, Stealth: 2, Arcana: 0 }],
  ];

  it('parity output matches the RAW law — both twins, case by case', async () => {
    for (const [label, skillProficiencies, expertise, expected] of cases) {
      const stats = parityStats(skillProficiencies, expertise);
      const [r5e, r2024] = await Promise.all([getAbilities5e(stats), getAbilities2024(stats)]);

      // Drift alarm: byte-equal skill bonuses across the FULL surface.
      expect(skillBonuses(r2024), `${label}: twin skill bonuses diverge`).toEqual(skillBonuses(r5e));

      // RAW law asserted for BOTH twins individually — mutual agreement alone
      // would pass if both twins were equally wrong.
      for (const [ruleset, result] of [['5e', r5e], ['2024', r2024]]) {
        const bonuses = Object.fromEntries(result.flatMap(a => a.skills).map(s => [s.name, s.bonus]));
        for (const [name, bonus] of Object.entries(expected)) {
          expect(bonuses[name], `${label} / ${ruleset} / ${name}`).toBe(bonus);
        }
      }
    }
  });
});
