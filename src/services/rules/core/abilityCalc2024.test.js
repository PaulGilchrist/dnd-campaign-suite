// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Last-write note 2026-12-29 (corrupt-level → NaN → fabricated-0 max-HP chain —
// abilityCalc2024.getHitPoints: flipped the silent-d8-floor pin to the loudest
// NaN-refusal form and added the corrupt-level refusal pin; the
// @maintained-by-ai marker above is preserved untouched).
import { describe, it, expect, vi } from 'vitest';
import { getAbilities, getHitPoints, getCarryingCapacity } from './abilityCalc2024.js';
import { getCarryingCapacity as baseGetCarryingCapacity } from './carryingCapacity.js';

// Mock loadSkills from dataLoader — deterministic skill lists. Required
// because the shared test setup's inert fetch would make the real loader log
// + return []. Only loadSkills is on this file's transitive import path
// (abilityCalc2024.js); the loadWildMagicSurgeTable key siblings carry is
// dead here. evaluateAutoExpression is NOT mocked — carryingCapacity.test.js
// declares the real evaluator as policy and pure-arithmetic expressions
// resolve deterministically.
const mockSkills = [
  { name: 'Athletics', ability: 'Strength' },
  { name: 'Acrobatics', ability: 'Dexterity' },
  { name: 'Sleight of Hand', ability: 'Dexterity' },
  { name: 'Stealth', ability: 'Dexterity' },
  { name: 'Arcana', ability: 'Intelligence' },
  { name: 'History', ability: 'Intelligence' },
  { name: 'Investigation', ability: 'Intelligence' },
  { name: 'Nature', ability: 'Intelligence' },
  { name: 'Religion', ability: 'Intelligence' },
  { name: 'Animal Handling', ability: 'Wisdom' },
  { name: 'Insight', ability: 'Wisdom' },
  { name: 'Medicine', ability: 'Wisdom' },
  { name: 'Perception', ability: 'Wisdom' },
  { name: 'Survival', ability: 'Wisdom' },
  { name: 'Deception', ability: 'Charisma' },
  { name: 'Intimidation', ability: 'Charisma' },
  { name: 'Performance', ability: 'Charisma' },
  { name: 'Persuasion', ability: 'Charisma' },
];

vi.mock('../../ui/dataLoader.js', () => ({
  loadSkills: vi.fn(() => Promise.resolve(mockSkills)),
}));

describe('abilityCalc2024', () => {
  describe('getAbilities', () => {
    function fullScores(overrides = {}) {
      return ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'].map(
        name => ({
          name,
          baseScore: overrides[name] ?? 10,
          featIncrease: 0,
          miscIncrease: 0,
          backgroundIncrease: 0,
        })
      );
    }

    function makeStats(overrides = {}) {
      const level = overrides.level || 1;
      return {
        level,
        // THEME 2.5 unification (owner ruling 2026-12-21): getAbilities reads
        // the TRUNK proficiency (playerStats.proficiency). The fixture mirrors
        // the trunk's level-derived PB so it IS a trunk-shaped playerStats;
        // tests may override it with an explicit value.
        proficiency: overrides.proficiency ?? Math.floor((level - 1) / 4 + 2),
        abilities: overrides.abilities || fullScores(),
        class: {
          saving_throw_proficiencies: [],
          ...overrides.class,
        },
        skillProficiencies: overrides.skillProficiencies || [],
        expertise: overrides.expertise || [],
        saveProficiencies: overrides.saveProficiencies || [],
      };
    }

    // NOTE: totals here have NO racial bonus — the 2024 getAbilities never
    // calls raceRules.getRacialBonus (diverges from the 5e twin abilityCalc.js,
    // whose getAbilities adds it; the twin's score table is pinned at
    // abilityCalc.test.js).
    //
    // The RAW expertise law (doubled proficiency ONLY where proficient) is
    // pinned for BOTH twins at abilityCalc.expertise-parity.test.js — the
    // dedicated drift alarm — and is not duplicated here.

    it('attaches each ability its skills, filtered by ability', async () => {
      const result = await getAbilities(makeStats());

      expect(result.map(a => a.name)).toEqual(
        ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']
      );
      expect(result.map(a => a.skills.length)).toEqual([1, 3, 0, 5, 5, 4]); // from mockSkills
      expect(result[0].skills[0].name).toBe('Athletics');
    });

    it('maps full score range 1-30 to 2024 modifiers floor((score-10)/2), capped at 20', async () => {
      // Same shared math as the 5e twin; no racial bonus here.
      const table = [
        [1, 1, -5], [2, 2, -4], [3, 3, -4], [4, 4, -3], [5, 5, -3],
        [6, 6, -2], [7, 7, -2], [8, 8, -1], [9, 9, -1], [10, 10, 0],
        [11, 11, 0], [12, 12, 1], [13, 13, 1], [14, 14, 2], [15, 15, 2],
        [16, 16, 3], [17, 17, 3], [18, 18, 4], [19, 19, 4], [20, 20, 5],
        [21, 20, 5], [25, 20, 5], [30, 20, 5], // even/odd boundaries + cap rows
      ];
      for (const [score, totalScore, bonus] of table) {
        const result = await getAbilities(makeStats({
          abilities: [{ name: 'Intelligence', baseScore: score, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 }],
        }));
        expect(result[0].totalScore, `score ${score}`).toBe(totalScore);
        expect(result[0].bonus, `score ${score}`).toBe(bonus);
      }
    });

    it('sums feat, background, and misc improvements into the total score', async () => {
      const result = await getAbilities(makeStats({
        abilities: [{ name: 'Strength', baseScore: 8, featIncrease: 2, miscIncrease: 1, backgroundIncrease: 1 }],
      }));
      expect(result[0].totalScore).toBe(12); // 8 + 2 + 1 + 1
      expect(result[0].bonus).toBe(1); // floor((12-10)/2)
    });

    it('computes saves from the union of class.saving_throw_proficiencies and feature saveProficiencies', async () => {
      // 2024 axis: saves live on class.saving_throw_proficiencies (getAbilities)
      const result = await getAbilities(makeStats({
        level: 7, // proficiency 3
        abilities: fullScores({ Dexterity: 14, Wisdom: 16 }),
        class: { saving_throw_proficiencies: ['Dexterity', 'Intelligence'] },
        saveProficiencies: ['Wisdom'],
      }));
      const byName = Object.fromEntries(result.map(a => [a.name, a]));

      expect(byName.Dexterity.proficient).toBe(true);
      expect(byName.Dexterity.save).toBe(5); // 2 + 3 prof (class)
      expect(byName.Intelligence.save).toBe(3); // 0 + 3 prof (class)
      expect(byName.Wisdom.proficient).toBe(true);
      expect(byName.Wisdom.save).toBe(6); // 3 + 3 prof (feature)
      expect(byName.Strength.proficient).toBe(false);
      expect(byName.Strength.save).toBe(0); // bonus only

      // undefined class key is treated as no class saves (|| [] in getAbilities)
      const r2 = await getAbilities(makeStats({
        level: 7,
        abilities: fullScores({ Dexterity: 14, Wisdom: 16 }),
        class: { saving_throw_proficiencies: undefined },
      }));
      expect(r2.map(a => a.save)).toEqual([0, 2, 0, 0, 3, 0]); // all bonus-only
      expect(r2.every(a => !a.proficient)).toBe(true);
    });

    it('adds the GIVEN trunk proficiency to every proficient save (save = bonus + proficiency, prof 2-6)', async () => {
      // STR 10 = +0, so each save equals the proficiency bonus exactly. The
      // level→PB ladder is TRUNK territory (rules.js:463), not this module's —
      // what getAbilities owes is faithful pass-through of whatever
      // playerStats.proficiency it is handed.
      for (const proficiency of [2, 3, 4, 5, 6]) {
        const result = await getAbilities(makeStats({
          proficiency,
          class: { saving_throw_proficiencies: ['Strength'] },
        }));
        expect(result[0].save, `proficiency ${proficiency}`).toBe(proficiency);
      }
    });

    it('applies epic boon +4 (cap 25) to Barbarian Str/Con and Monk Dex/Wis at level 20 only', async () => {
      const epic = (level, name, abilityName, baseScore) => getAbilities(makeStats({
        level,
        class: { name, saving_throw_proficiencies: [] },
        abilities: [{ name: abilityName, baseScore, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0 }],
      }));

      // [level, class, ability, baseScore, totalScore, bonus] — literals;
      // capstone names per the public/data/2024/classes.json level-20 rows
      const rows = [
        [20, 'Barbarian', 'Strength', 16, 20, 5], // Primal Champion 16 + 4
        [20, 'Barbarian', 'Constitution', 14, 18, 4],
        [20, 'Barbarian', 'Strength', 22, 24, 7], // cap-then-add: min(22,20)+4 = 24 (cap 25)
        [20, 'Monk', 'Dexterity', 16, 20, 5], // Body and Mind
        [20, 'Monk', 'Wisdom', 14, 18, 4], // Body and Mind
        [20, 'Monk', 'Strength', 10, 10, 0], // non-targeted ability untouched
        [19, 'Barbarian', 'Strength', 16, 16, 3], // guard: below level 20
        [20, 'Fighter', 'Strength', 16, 16, 3], // guard: non-matching class
      ];
      for (const [level, name, abilityName, baseScore, totalScore, bonus] of rows) {
        const result = await epic(level, name, abilityName, baseScore);
        expect(result[0].totalScore, `${name} L${level} ${abilityName}`).toBe(totalScore);
        expect(result[0].bonus, `${name} L${level} ${abilityName}`).toBe(bonus);
      }
    });

    it('applies Cleric divine order and Druid primal order from the COMPUTED Wisdom modifier (CLA-265)', async () => {
      // CLA-265: stored abilities carry no `bonus` field — the order bonus must
      // come from the computed modifier inside getAbilities. All rows use the
      // raw stored shape (no `bonus` key); +1 improvements arrive via
      // backgroundIncrease.
      const orderStats = (wis, int, boost) => fullScores({ Wisdom: wis, Intelligence: int }).map(a =>
        boost && (a.name === 'Intelligence' || a.name === 'Wisdom') ? { ...a, backgroundIncrease: 1 } : a
      );

      // Order bonus = max(1, computed WIS mod); each order buffs a different
      // second skill (Thaumaturge: Religion; Magician: Nature).
      const orders = [
        { key: 'divineOrder', value: 'Thaumaturge', cls: 'Cleric', target: 'Religion', controls: ['History'] },
        { key: 'primalOrder', value: 'Magician', cls: 'Druid', target: 'Nature', controls: ['Religion', 'History'] },
      ];

      // [orderIdx, wisdom, intelligence, boost, expected: arcana, target, ...controls]
      const rows = [
        [0, 14, 10, false, 2, 2, 0], // WIS +2: 0 + 2 on Arcana/Religion; History unaffected
        [0, 8, 10, false, 1, 1, 0], // WIS -1: minimum +1 applies
        [0, 15, 8, true, 2, 2, -1], // CLA-265: INT 8+1=9 (-1) + computed WIS 15+1=16 (+3) = 2
        [1, 16, 10, false, 3, 3, 0, 0], // WIS +3: Arcana/Nature +3; Religion NOT buffed
        [1, 9, 10, false, 1, 1, 0, 0], // WIS 9 (-1): minimum +1
        [1, 15, 8, true, 2, 2, -1, -1], // CLA-265 raw shape: INT 9 (-1) + computed WIS 16 (+3) = 2
      ];
      for (const [orderIdx, wis, int, boost, arcana, target, ...controls] of rows) {
        const order = orders[orderIdx];
        const result = await getAbilities(makeStats({
          level: 20,
          abilities: orderStats(wis, int, boost),
          class: { name: order.cls, [order.key]: order.value, saving_throw_proficiencies: [] },
        }));
        const skills = result.find(a => a.name === 'Intelligence').skills;
        const bonusOf = name => skills.find(s => s.name === name).bonus;
        expect(
          [bonusOf('Arcana'), bonusOf(order.target), ...order.controls.map(bonusOf)],
          `${order.value} WIS ${wis}${boost ? ' +1' : ''}`
        ).toEqual([arcana, target, ...controls]);
      }

      // Guards: the order key on the wrong class grants nothing (WIS 16 would
      // give +3 if the order were active).
      const thaumaturgeOnDruid = await getAbilities(makeStats({
        abilities: orderStats(16, 10, false),
        class: { name: 'Druid', divineOrder: 'Thaumaturge', saving_throw_proficiencies: [] },
      }));
      expect(thaumaturgeOnDruid.find(a => a.name === 'Intelligence').skills.find(s => s.name === 'Religion').bonus).toBe(0);

      const magicianOnCleric = await getAbilities(makeStats({
        abilities: orderStats(16, 10, false),
        class: { name: 'Cleric', primalOrder: 'Magician', saving_throw_proficiencies: [] },
      }));
      expect(magicianOnCleric.find(a => a.name === 'Intelligence').skills.find(s => s.name === 'Nature').bonus).toBe(0);
    });
  });

  describe('getHitPoints', () => {
    function makeStats(overrides = {}) {
      return {
        level: overrides.level ?? 1,
        abilities: overrides.abilities ?? [
          { name: 'Constitution', baseScore: 10, featIncrease: 0, miscIncrease: 0, backgroundIncrease: 0, bonus: overrides.conBonus ?? 0 },
        ],
        class: { hit_point_die: 'd10', ...overrides.class },
        race: overrides.race ?? {},
        automation: overrides.automation ?? null,
      };
    }

    it('computes HP as max die + average per level + Con per level (2024 level-1 = max die + Con)', () => {
      // d10: 10 + 6*(level-1) + con*level — literals from the 2024 HP rule
      const table = [
        [1, 0, 10], // level-1 2024 rule: max die
        [1, 2, 12], // level-1: max die + Con
        [1, -1, 9], // negative Con modifier honored at level 1
        [2, 0, 16], // 10 + 6
        [5, 2, 44], // 10 + 24 + 10
        [20, 5, 224], // scale check: 10 + 114 + 100
        [0, 0, 4], // guard-falsifier: proves the (level-1) factor — 10 - 6
      ];
      for (const [level, conBonus, expected] of table) {
        expect(getHitPoints(makeStats({ level, conBonus })), `level ${level}, con ${conBonus}`).toBe(expected);
      }
    });

    it('parses string hit_point_die, falls back to hit_die, refuses an unparseable die loudly with NaN', () => {
      expect(getHitPoints(makeStats({ class: { hit_point_die: 'd12' } }))).toBe(12);

      // hit_point_die missing -> hit_die fallback (getHitPoints)
      expect(getHitPoints(makeStats({ conBonus: 1, class: { hit_point_die: undefined, hit_die: 'd8' } }))).toBe(9);

      // Class A (no-fallback law) — the silent d8 floor is RETIRED: hit dice
      // vary by class (d6-d12+), so there is no rules-true d8 default and an
      // unparseable die is a CORRUPT row, not a grant. Loudest form: NaN
      // return + exactly ONE loud console.error naming the face and the raw
      // value. Level 2 previously distinguished the phantom d8 (13 = 8 + 5) —
      // the honest face refuses instead. The 5e twin never had a floor.
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(getHitPoints(makeStats({ level: 2, class: { hit_point_die: 'invalid' } }))).toBeNaN();
        const loud = spy.mock.calls.filter(c => String(c[0]).includes('[abilityCalc2024] getHitPoints: refusing to compute max HP'));
        expect(loud).toHaveLength(1);
        expect(String(loud[0][0])).toContain('the class hit die is missing or unparseable');
      } finally {
        spy.mockRestore();
      }
    });

    // Class A (no-fallback law) — the LEVEL face, the identical guard to the 5e
    // twin (abilityCalc.test.js pins the same law for abilityCalc.js): a
    // missing/corrupt level reached the HP arithmetic ungated — NaN flowed into
    // playerStats.hitPoints, and the seed leg's retired `|| 0` tail folded it
    // into a fabricated {0,0} max-HP bucket. Raw Number.isFinite — a
    // numeric-string level is the corrupt face the family refuses. LEVEL ONLY.
    it('refuses loudly with NaN when level is missing or corrupt (undefined/"5"/NaN); finite level rides unchanged', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        for (const [label, level] of [['undefined', undefined], ['non-numeric "5"', '5'], ['NaN', NaN]]) {
          spy.mockClear();
          // Explicit level override: makeStats' `?? 1` default would launder
          // undefined back to a legal level.
          expect(getHitPoints({ ...makeStats(), level }), label).toBeNaN();
          const loud = spy.mock.calls.filter(c => String(c[0]).includes('[abilityCalc2024] getHitPoints: refusing to compute max HP'));
          expect(loud, label).toHaveLength(1);
        }

        // Happy path unchanged: a finite level computes the rule HP, silently.
        spy.mockClear();
        expect(getHitPoints(makeStats({ level: 5, conBonus: 2 }))).toBe(44);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it('stacks subrace and class.major per-level HP bonuses', () => {
      // 2024 axis: subclass bonus lives on class.major (getHitPoints),
      // not class.subclass as in the 5e twin.
      expect(getHitPoints(makeStats({
        level: 5,
        conBonus: 2,
        class: { hit_point_die: 'd8' },
        race: { subrace: { hit_point_bonus_per_level: 1 } },
      }))).toBe(43); // 8 + 20 + 10 + 5

      expect(getHitPoints(makeStats({
        level: 3,
        conBonus: 1,
        class: { hit_point_die: 'd6', major: { hit_point_bonus_per_level: 2 } },
      }))).toBe(23); // 6 + 8 + 3 + 6

      expect(getHitPoints(makeStats({
        level: 3,
        conBonus: 1,
        class: { hit_point_die: 'd6', major: { hit_point_bonus_per_level: 2 } },
        race: { subrace: { hit_point_bonus_per_level: 1 } },
      }))).toBe(26); // both stack: 6 + 8 + 3 + 3 + 6
    });

    it('names a missing Constitution as a data defect loudly, but stays silent when one is present at bonus 0', () => {
      // fix#352(b) strictness-parity: 2024 once read constitution.bonus
      // UNGUARDED (threw) while the 5e twin (abilityCalc.js getHitPoints)
      // defaulted to 0. Adjudicated: absent CON is a DATA defect, not a game
      // state — the twin's 0-default is adopted, but the defect is named LOUD
      // (no-fallbacks law). A present CON at bonus 0 is real data:
      // zero-is-data, never loud.
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        // level 1, d8, no CON row: 8 + (8/2+1)*(0) + 0*1 = 8
        expect(getHitPoints({
          level: 1,
          abilities: [{ name: 'Strength', baseScore: 10, featIncrease: 0, miscIncrease: 0, bonus: 0 }],
          class: { hit_point_die: 'd8' },
          race: {},
        })).toBe(8);
        // Substring, not the full byte string: the message embeds a cross-file
        // line reference (abilityCalc.js:43) that would drift on twin edits.
        expect(spy.mock.calls.map(c => c[0]).join(' ')).toContain('Constitution ability missing');

        spy.mockClear();
        // present CON at bonus 0, level 2 d10: 10 + (10/2+1)*1 + 0*2 = 16 — silent
        expect(getHitPoints(makeStats({ level: 2, conBonus: 0, class: { hit_point_die: 'd10' } }))).toBe(16);
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });

    it('folds static and expression max_hp_increase passives into the computed HP', () => {
      // applyMaxHpPassives internals (amount fold, fortified_health, wrong
      // types, unresolvable expressions, apex guard) are unit-tested at
      // carryingCapacity.test.js; this pins the getHitPoints seam: the
      // computed base plus every folded passive. The real evaluator runs
      // (no mock) — pure arithmetic resolves deterministically.
      expect(getHitPoints(makeStats({
        class: { hit_point_die: 'd8' },
        automation: { passives: [{ type: 'passive_rule', effect: 'max_hp_increase', amount: 3 }] },
      }))).toBe(11); // d8 8 + 3

      expect(getHitPoints(makeStats({
        class: { hit_point_die: 'd8' },
        automation: { passives: [{ type: 'passive_rule', effect: 'max_hp_increase', bonusExpression: '2+3' }] },
      }))).toBe(13); // 8 + evaluator('2+3') = 5
    });
  });

  describe('getCarryingCapacity (re-export of carryingCapacity.js)', () => {
    it('re-exports the shared capacity function unchanged; the math lives in carryingCapacity.test.js', () => {
      // Same module instance the 5e twin re-exports. rules.test.js pins the
      // facade wiring but MOCKS this module, so this identity pin is the only
      // guard against a divergent local re-implementation.
      expect(getCarryingCapacity).toBe(baseGetCarryingCapacity);
    });
  });
});