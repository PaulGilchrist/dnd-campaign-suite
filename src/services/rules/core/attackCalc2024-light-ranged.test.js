// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// 2024 light-ranged seam lane of getAttacks (attackCalc2024.js buildRangedAttacks):
// row placement by the Light property on Ranged weapons (non-Light → Action;
// <2 Light → all Action; ≥2 Light → highest average damage takes Action, the
// rest Bonus Action with damage dice-only) plus the Crossbow Expert feat gate
// (case-insensitive feats[] match, :107) which adds the DEX bonus to the damage
// of Bonus Action Hand Crossbow rows ONLY (:129-140).
//
// 2026-12-25 pass (4 tests kept — count already minimal, each face distinct):
// strengthened the disk-law pin (toBeDefined guards on all three rows, so a
// renamed/missing disk row fails loudly instead of a cryptic TypeError) and
// pinned the header's own "case-insensitive feats[] match" claim: the CBE
// positive case now uses lowercase 'crossbow expert' (the source check is
// toLowerCase().includes(...)), so an exact-match-only regression now fails.
// 2026-12-12 trim (5 → 4 tests): the two-Light face is a with/without
// Crossbow Expert contrast pair — the no-feat leg pins the dice-only Bonus row
// (1d6, no DEX) this header always promised but no test asserted, so a
// "gate always on" regression now fails. Removed rows: 'Light + non-Light, no
// feats' (same branches as the Light-Crossbow+Hand-Crossbow+CBE case, whose
// CBE-negative is strictly stronger) and 'two Heavy Crossbows + CBE' (CBE
// cannot fabricate a Bonus row with zero Light weapons — the gate loop never
// runs; duplicate-name handling is pinned by the two-Hand-Crossbow cases;
// Heavy-never-Light is owned by the disk-law pin below). A '1d6 tie → first'
// claim was dropped from a label: with two identically-named Hand Crossbows the
// output is symmetric, so the tie-break is not observable in this lane.
// Real builders end-to-end per the cla225 pattern (#1235/#1236/#1237 canon) —
// the wholesale attackCalc.js stubbing is retired: the old stub-echo legs asserted
// the mock's own output (buildWeaponAttackStub call args and echoed bytes) and are
// deleted citing their owners:
// - base ability select & ranged+melee combination → attackCalc2024.test.js:123-142
//   ('selects Dexterity for ranged weapon attacks' pins Dexterity/abilityBonus/Action)
// - Archery on light ranged → attackCalc2024-fighting-styles.test.js's
//   'attackCalc2024 - fighting styles' describe (full-row toEqual truth table;
//   Archery is applied by the SAME buildRangedActionAttack used by both ranged
//   branches, so the Light property cannot change its output)
// - light-seam placement pattern twin → attackCalc2024-light-melee.test.js:91-186
// Only combatData is stubbed (SSE-backed, unavoidable; null = Swift Quiver
// concentration inactive). No campaignName on the test characters, so the Nick
// runtime lane (collectWeaponMastery / getRuntimeValue) and classRules2024
// (Monk-only) are never entered — no mocks needed for them.
// Lane splits (verified 2026-10-20):
// - Thrown Weapon Fighting / fighting-style gates → attackCalc2024-fighting-styles.test.js
// - Swift Quiver / Starry Form ranged specials → attackCalc2024-special-attacks.test.js
// - Nick / Dual Wielder off-hand → attackCalc2024-nick-dual-wielder.test.js
// - MA gate & proficiency ladder → attackCalc2024-edge-cases.test.js,
//   attackCalc2024.cla225-martial-arts-gate.test.js
// - Light melee seam → attackCalc2024-light-melee.test.js
import { describe, it, expect, vi } from 'vitest';
import { getAttacks } from './attackCalc2024.js';
import DISK_EQUIPMENT from '../../../../public/data/equipment.json';

// Unavoidable mock only: SSE/runtime-backed combat summary (the Swift Quiver
// gate reads it on every getAttacks call; null = concentration inactive).
vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

// ---------------------------------------------------------------------------
// Fixtures — DISK-imported rows (never-retype law #1362). The retired
// retyped copies pinned the disk defect at 2026-10-20 state: Heavy Crossbow
// carried a fabricated 'Light' property on disk which wrongly made it
// eligible for the light dual-wield seam (#1239); the row was corrected
// (fix#90) and the truth-table flipped to lawful here. PHB law (every
// edition): Heavy Crossbow is Ammunition/Heavy/Loading/Two-Handed — never
// Light. The disk catalog's Light Ranged weapon is Hand Crossbow only.
// ---------------------------------------------------------------------------

const diskRow = (name) => DISK_EQUIPMENT.find(e => e.name === name);

const HAND_CROSSBOW = diskRow('Hand Crossbow');
const HEAVY_CROSSBOW = diskRow('Heavy Crossbow');
const LIGHT_CROSSBOW = diskRow('Light Crossbow');

const CATALOG = [HAND_CROSSBOW, HEAVY_CROSSBOW, LIGHT_CROSSBOW];

// lv1 Fighter, PB +2. DEX +3 > STR +0 → Dexterity drives every row.
// feats is the channel buildRangedAttacks actually reads (:107); the retired
// lane's automation.passives crossbow_expert fixture was inert decoration.
const char = (equipped, feats = []) => ({
  level: 1,
  proficiency: 2, // THEME 2.5 unification: trunk PB (level 1 → 2)
  abilities: [
    { name: 'Strength', bonus: 0 },
    { name: 'Dexterity', bonus: 3 },
  ],
  inventory: { equipped },
  automation: { passives: [], bonusActions: [] },
  activeBuffs: [],
  class: { name: 'Fighter' },
  feats,
});

// ---------------------------------------------------------------------------
// Disk law pins (#1239 / fix#90): guards the corrected rows against a
// re-typed 'Light' ever returning to the Heavy Crossbow disk row.
// ---------------------------------------------------------------------------

describe('light ranged seam - disk law pins (#1239)', () => {
  it('Heavy Crossbow is NOT Light on disk; Hand Crossbow stays Light; Light Crossbow stays non-Light', () => {
    expect(HEAVY_CROSSBOW).toBeDefined();
    expect(HAND_CROSSBOW).toBeDefined();
    expect(LIGHT_CROSSBOW).toBeDefined();
    expect(HEAVY_CROSSBOW.properties).not.toContain('Light');
    expect(HAND_CROSSBOW.properties).toContain('Light');
    expect(LIGHT_CROSSBOW.properties).not.toContain('Light');
  });
});

// ---------------------------------------------------------------------------
// Truth-table: full getAttacks output per light-ranged seam face.
// ---------------------------------------------------------------------------

describe('attackCalc2024 - light ranged weapons', () => {
  it.each([
    {
      label: 'non-Light + single Light: both Action rows; Crossbow Expert fabricates no Bonus row below the 2-Light gate',
      equipped: ['Light Crossbow', 'Hand Crossbow'], feats: ['Crossbow Expert'],
      rows: [
        {
          name: 'Light Crossbow', damage: '1d8+3', damageType: 'Piercing',
          damageFormula: 'Damage Formula = Weapon (1d8) + Dexterity Bonus (3)',
          hitBonus: 5,
          hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
          range: 80, type: 'Action', weaponType: 'ranged', mastery: 'Slow',
          properties: ['Ammunition', 'Loading', 'Two-Handed'],
        },
        {
          name: 'Hand Crossbow', damage: '1d6+3', damageType: 'Piercing',
          damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (3)',
          hitBonus: 5,
          hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
          range: 30, type: 'Action', weaponType: 'ranged', mastery: 'Vex',
          properties: ['Ammunition', 'Light', 'Loading'],
        },
      ],
    },
    {
      label: 'two Light Hand Crossbows + Crossbow Expert (feats matched case-insensitively, lowercase here): first takes Action, second takes Bonus Action; the gate adds DEX to the Bonus row (1d6→1d6+3)',
      equipped: ['Hand Crossbow', 'Hand Crossbow'], feats: ['crossbow expert'],
      rows: [
        {
          name: 'Hand Crossbow', damage: '1d6+3', damageType: 'Piercing',
          damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (3)',
          hitBonus: 5,
          hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
          range: 30, type: 'Action', weaponType: 'ranged', mastery: 'Vex',
          properties: ['Ammunition', 'Light', 'Loading'],
        },
        {
          name: 'Hand Crossbow', damage: '1d6+3', damageType: 'Piercing',
          damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (3)',
          hitBonus: 5,
          hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
          range: 30, type: 'Bonus Action', weaponType: 'ranged', mastery: 'Vex',
          properties: ['Ammunition', 'Light', 'Loading'],
        },
      ],
    },
    {
      label: 'two Light Hand Crossbows WITHOUT Crossbow Expert: same placement, but the Bonus row stays dice-only (1d6, no DEX) — the CBE gate negative',
      equipped: ['Hand Crossbow', 'Hand Crossbow'], feats: [],
      rows: [
        {
          name: 'Hand Crossbow', damage: '1d6+3', damageType: 'Piercing',
          damageFormula: 'Damage Formula = Weapon (1d6) + Dexterity Bonus (3)',
          hitBonus: 5,
          hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
          range: 30, type: 'Action', weaponType: 'ranged', mastery: 'Vex',
          properties: ['Ammunition', 'Light', 'Loading'],
        },
        {
          name: 'Hand Crossbow', damage: '1d6', damageType: 'Piercing',
          damageFormula: 'Damage Formula = Weapon (1d6)',
          hitBonus: 5,
          hitBonusFormula: 'To Hit Bonus Formula = Dexterity Bonus (3) + Proficiency (2)',
          range: 30, type: 'Bonus Action', weaponType: 'ranged', mastery: 'Vex',
          properties: ['Ammunition', 'Light', 'Loading'],
        },
      ],
    },
  ])('$label', ({ equipped, feats, rows }) => {
    expect(getAttacks(CATALOG, [], char(equipped, feats))).toEqual(rows);
  });
});
