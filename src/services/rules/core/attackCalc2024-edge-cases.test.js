// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// Degenerate-input lane for 2024 getAttacks: the proficiency-ladder wiring and
// the fallback unarmed strike (spells-array ignored / negative STR). Real
// builders end-to-end per the cla225 pattern — ONLY combatData is stubbed
// (SSE-backed, unavoidable); attackCalc.js stub echoes retired per #1235.
//
// Ownership map (filename-level — line cites drift as siblings are maintained):
// - PB ladder FORMULA floor((level-1)/4)+2 is producer-side (e.g.
//   useCharActionsBaseActions.js); getAttacks reads playerStats.proficiency
//   (attackCalc2024.js:722). THIS file pins the wiring at every ladder step
//   PB 2-6 (it.each lv 1/5/9/13/17); other lanes only happen to exercise
//   PB 2/3/6.
// - Fallback builder bytes (unit): attackWeaponUtils.test.js
//   'buildFallbackUnarmedAttacks'.
// - Positive-STR no-weapon baseline: attackCalc2024.test.js.
// - Empty-abilities end-to-end (+ no console.error): -abilities-guard.test.js
//   'empty abilities + NO weapons' — retired from here 2026-12-24 (was
//   byte-identical to the STR+0 row below; the guard file pins it stronger).
// - Soulknife Psychic Blade / Tavern Brawler / College of Dance / Blessed
//   Warrior → -class-features.test.js; Swift Quiver → -special-attacks.test.js;
//   MA gate & die ladder → .cla225-martial-arts-gate.test.js; light seams →
//   -light-melee/-light-ranged.test.js; Nick / Dual Wielder →
//   -nick-dual-wielder/.wm003-nick.test.js; fighting styles →
//   -fighting-styles.test.js; ability select & ranged+melee combos →
//   attackCalc2024.test.js.
import { describe, it, expect, vi } from 'vitest';
import { getAttacks } from './attackCalc2024.js';

// Unavoidable mock only: SSE/runtime-backed combat summary (Swift Quiver gate
// reads it on every getAttacks call; null = concentration inactive).
vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

// ---------------------------------------------------------------------------
// Fixtures — Shortbow copied from public/data/equipment.json (index: shortbow)
// ---------------------------------------------------------------------------

const SHORTBOW = {
  name: 'Shortbow',
  equipment_category: 'Weapon',
  weapon_category: 'Simple',
  weapon_range: 'Ranged',
  damage: { damage_dice: '1d6', damage_type: 'Piercing' },
  range: { normal: 80, long: 320 },
  properties: ['Ammunition', 'Two-Handed'],
  mastery: 'Vex',
};

const FIRE_BOLT = {
  name: 'Fire Bolt',
  level: 0,
  damage: { damage_dice: '1d10', damage_type: 'Fire' },
  range: '120 feet',
  casting_time: '1 action',
};

const char = ({ level = 1, abilities, equipped = [] } = {}) => ({
  level,
  proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
  abilities,
  inventory: { equipped },
  automation: { passives: [], bonusActions: [] },
  activeBuffs: [],
  class: { name: 'Fighter' },
});

const dex = (bonus) => ({ name: 'Dexterity', bonus });
const str = (bonus) => ({ name: 'Strength', bonus });

// ---------------------------------------------------------------------------
// Proficiency ladder — the it.each table is the oracle for each step boundary
// (lv 5/9/13/17 are the PB increments). A hardcoded or mis-wired PB fails
// every step but one; a broken formula string fails the hitBonusFormula pin.
// ---------------------------------------------------------------------------

describe('attackCalc2024 - proficiency ladder (real builder output)', () => {
  it.each([
    [1, 2],
    [5, 3],
    [9, 4],
    [13, 5],
    [17, 6],
  ])('lv%s Shortbow row: DEX +4 + PB(+%s) = to-hit %s', (level, prof) => {
    const result = getAttacks(
      [SHORTBOW],
      [],
      char({ level, abilities: [str(0), dex(4)], equipped: ['Shortbow'] })
    );

    expect(result).toHaveLength(1);
    const row = result[0];
    expect(row.name).toBe('Shortbow');
    expect(row.type).toBe('Action');
    expect(row.range).toBe(80);
    expect(row.damage).toBe('1d6+4');
    expect(row.hitBonus).toBe(4 + prof);
    expect(row.hitBonusFormula).toBe(
      `To Hit Bonus Formula = Dexterity Bonus (4) + Proficiency (${prof})`
    );
  });
});

// ---------------------------------------------------------------------------
// Fallback unarmed strike — degenerate inputs to the 2024 builder: a
// well-formed spell in the spells array is IGNORED (2024 has no spell attack
// rows — spells go through spellCalc2024), and negative STR flows from the
// sheet through findAbility into the fallback row (sign-split damage, folded
// to-hit). Positive-STR baseline: attackCalc2024.test.js; empty-abilities
// shape: -abilities-guard.test.js; Blessed Warrior + negative STR:
// -class-features.test.js.
// ---------------------------------------------------------------------------

describe('attackCalc2024 - fallback unarmed strike degenerate inputs', () => {
  it.each([
    {
      label: 'spells present but ignored; STR +0 → 1d4+0',
      level: 5,
      abilities: [str(0), dex(2)],
      damage: '1d4+0',
      strMod: 0,
      prof: 3,
      hitBonus: 3,
    },
    {
      label: 'negative STR lv3 → 1d4-1, to-hit folds -1 + PB(2)',
      level: 3,
      abilities: [str(-1), dex(2)],
      damage: '1d4-1',
      strMod: -1,
      prof: 2,
      hitBonus: 1,
    },
  ])('no equipped weapons — $label', ({ level, abilities, damage, strMod, prof, hitBonus }) => {
    const result = getAttacks([], [FIRE_BOLT], char({ level, abilities }));

    expect(result).toHaveLength(1);
    const row = result[0];
    expect(row.name).toBe('Unarmed Strike');
    expect(row.type).toBe('Action');
    expect(row.weaponType).toBe('unarmed');
    expect(row.damage).toBe(damage);
    expect(row.damageType).toBe('Bludgeoning');
    expect(row.range).toBe(5);
    expect(row.hitBonus).toBe(hitBonus);
    expect(row.hitBonusFormula).toBe(
      `To Hit Bonus Formula = Strength Bonus (${strMod}) + Proficiency (${prof})`
    );
    expect(row.damageFormula).toBe(
      `Damage Formula = Unarmed Strike (1d4) + Strength Bonus (${strMod})`
    );
  });
});