// @maintained-by-ai 2026-12-12
// Special-attack lanes of 2024 getAttacks (attackCalc2024.js): Swift Quiver
// (findSwiftQuiverBow → buildSwiftQuiverAttacks) and Starry Form wiring
// (buildStarryFormLuminousArrow push). Real builders end-to-end; only
// combatData is stubbed (SSE-backed, unavoidable — the Swift Quiver gate
// reads getCombatSummary on every getAttacks call). Every character here is
// non-Monk and equips no Light melee weapon, so the Martial Arts lane and
// the collectWeaponMastery/getRuntimeValue off-hand lane never run
// un-stubbed.
//
// Lane splits (verified 2026-12-12):
// - Starry Form row construction, hitBonusFormula bytes, Chalice null, and
//   1d8/2d8 Twinkled level scaling → starryFormDamage.test.js (this file
//   only pins the getAttacks wiring: the row appears/vanishes with
//   playerStats.activeBuffs and spellAbilities.toHit flows through verbatim)
// - Fallback unarmed bytes & the full proficiency ladder PB 2-6 →
//   attackCalc2024-edge-cases.test.js (it.each lv 1/5/9/13/17)
// - Soulknife Psychic Blade rows → attackCalc2024-class-features.test.js
// - Swift Quiver sheet rendering (consumer half) →
//   CharBonusActions.swift-quiver.test.jsx
//
// fix#340 history (#595 category-never-match class): the old finder gated
// on weapon_category === 'Ranged', but disk equipment.json carries ONLY
// Simple/Martial — that clause NEVER matched; the name list kept
// Longbow/Light Crossbow/Hand Crossbow alive while OMITTING Shortbow and
// carrying dead comma-form entries ('Crossbow, Heavy'/'Crossbow, Light' are
// disk 'Heavy Crossbow'/'Light Crossbow'). Fixed predicate: weapon_range
// 'Ranged' + 'Ammunition' property + disk arrow/bolt names — scoped by the
// disk spell text (2024/spells.json 'Swift Quiver'): "two attacks with a
// weapon that fires Arrows or Bolts, such as a Longbow or a Light
// Crossbow". The match-set is proven BEHAVIORALLY below with BY-name disk
// rows — never by re-implementing the predicate over disk data (the retired
// census tests duplicated the source predicate and tested data, not code).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { getAttacks } from './attackCalc2024.js';
import { canRollExpression } from '../../dice/diceRoller.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import DISK_EQUIPMENT from '../../../../public/data/equipment.json';

// Unavoidable mock only: SSE/runtime-backed combat summary.
vi.mock('../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
  getCurrentCombatRound: vi.fn(() => 1),
}));

// Concentration is OFF by default every test: mockReturnValue persists across
// tests in a file, and the Swift Quiver gate reads getCombatSummary on every
// getAttacks call — without this reset, a concentration-returning test leaks
// SQ rows into the Starry Form lane (ordering luck retired by fix#340).
afterEach(() => {
  vi.mocked(getCombatSummary).mockReturnValue(null);
});

// ---------------------------------------------------------------------------
// Fixture — Longbow copied from public/data/equipment.json (index: longbow,
// verified against disk 2026-10-20; re-verified 2026-12-12). Static pin by
// design: disk drift must force a conscious fixture update here, while the
// finder lanes below read disk BY-name and stay adaptive.
// ---------------------------------------------------------------------------

const LONGBOW = {
  name: 'Longbow',
  equipment_category: 'Weapon',
  weapon_category: 'Martial',
  weapon_range: 'Ranged',
  category_range: 'Martial Ranged',
  damage: { damage_dice: '1d8', damage_type: 'Piercing' },
  range: { normal: 150, long: 600 },
  properties: ['Ammunition', 'Heavy', 'Two-Handed'],
  mastery: 'Slow',
};

const char = ({ level = 1, abilities, equipped = [], campaignName, activeBuffs = [] }) => ({
  level,
  proficiency: Math.floor((level - 1) / 4 + 2), // THEME 2.5: trunk PB derived from level
  name: 'Test Character',
  abilities,
  inventory: { equipped },
  automation: { passives: [], bonusActions: [] },
  activeBuffs,
  class: { name: 'Fighter' },
  ...(campaignName ? { campaignName } : {}),
});

const concentrateOn = (spell) => ({
  creatures: [{ name: 'Test Character', concentration: spell ? { spell } : undefined }],
});

const diskWeapon = (name) => DISK_EQUIPMENT.find(it => it.name === name);
const ARROW_BOLT_NAMES = ['Longbow', 'Shortbow', 'Light Crossbow', 'Hand Crossbow', 'Heavy Crossbow'];

// ---------------------------------------------------------------------------
// Swift Quiver — concentration gate & row bytes (SP-129)
// ---------------------------------------------------------------------------

describe('attackCalc2024 - Swift Quiver concentration gate & row bytes', () => {
  const dexChar = (level, dexBonus) => char({
    level,
    abilities: [{ name: 'Strength', bonus: 0 }, { name: 'Dexterity', bonus: dexBonus }],
    equipped: ['Longbow'],
  });

  it('concentrating adds two Bonus Action rows beside the bow Action row; campaignName threads the summary gate (lv17 → PB 6)', () => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));

    const result = getAttacks([LONGBOW], [], { ...dexChar(17, 5), campaignName: 'test-campaign' });

    expect(getCombatSummary).toHaveBeenCalledWith('test-campaign');
    // The bow keeps its own Action row; SQ adds exactly two bonus rows.
    expect(result.map(a => a.name)).toEqual([
      'Longbow',
      'Swift Quiver (1st Attack)',
      'Swift Quiver (2nd Attack)',
    ]);
    expect(result[0].type).toBe('Action');
    const sqRow = {
      isSwiftQuiver: true,
      isRanged: true,
      attackType: 'ranged',
      type: 'Bonus Action',
      actionType: 'Bonus Action',
      abilityName: 'Dexterity',
      damageType: 'Piercing',
      properties: ['Ammunition'],
      damage: '1d8+5',
      hitBonusFormula: 'To Hit Bonus = Dexterity Modifier (5) + Proficiency (6)',
      damageFormula: 'Damage Formula = 1d8 + Dexterity Modifier (5)',
      hitBonus: 11,
      toHit: 11,
      range: 600, // numeric passthrough of disk range.long, not an '80_ft'-style string
    };
    expect(result[1]).toMatchObject({ name: 'Swift Quiver (1st Attack)', ...sqRow });
    expect(result[2]).toMatchObject({ name: 'Swift Quiver (2nd Attack)', ...sqRow });
  });

  // fixpass#69 follow-on: negative DEX folds to a single sign — the old
  // `${damageDie}+${dexMod}` template shipped "1d8+-1", which diceRoller's
  // ((?:[+-]\d+)+)? tail rejects (parse → null) → unrollable roller-fed
  // chip. Pinned through the REAL parser (#69 idiom,
  // starryFormDamage.test.js:74-76). Positive "1d8+5"/"1d8+3" pinned above/
  // below; zero face "1d8+0" pinned in -abilities-guard.test.js:205.
  it('negative DEX folds to "1d8-1" — rollable through the real parser', () => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));

    const result = getAttacks([LONGBOW], [], dexChar(5, -1));

    const sq = result.filter(a => a.isSwiftQuiver);
    expect(sq).toHaveLength(2);
    for (const row of sq) {
      expect(row.damage).toBe('1d8-1');
      expect(canRollExpression(row.damage)).toBe(true);
      // Display face unchanged: the formula string still shows the raw (-1).
      expect(row.damageFormula).toBe('Damage Formula = 1d8 + Dexterity Modifier (-1)');
    }
  });

  it.each([
    { label: 'no concentration at all', summary: concentrateOn(undefined) },
    { label: 'concentrating on another spell', summary: concentrateOn('Bless') },
    { label: 'another creature holds the concentration', summary: { creatures: [{ name: 'Someone Else', concentration: { spell: 'Swift Quiver' } }] } },
  ])('$label — no Swift Quiver rows, only the Longbow Action row', ({ summary }) => {
    vi.mocked(getCombatSummary).mockReturnValue(summary);

    const result = getAttacks([LONGBOW], [], dexChar(5, 3));

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ name: 'Longbow', type: 'Action' });
  });
});

// ---------------------------------------------------------------------------
// Finder match-set (fix#340): the five disk arrow/bolt weapons resolve with
// their OWN disk bytes; out-of-scope ranged weapons fall back to the
// resolver's bytes (1d8 / '80'). Net WAS this lane's untestable face — its
// disk row carried NO damage object, so an equipped Net threw at
// buildWeaponAttack BEFORE the finder ran. Owner ruling 2026-12-18
// (test-maintain-gated.md:159, FAM-DATA data sanction) added the 1d4
// Piercing damage object to the disk row; the equipped-Net no-throw proof
// now lives directly below.
// ---------------------------------------------------------------------------

describe('attackCalc2024 - Swift Quiver finder match-set (fix#340)', () => {
  // Equips one disk-named weapon with DEX +3 (lv5 → PB 3 → to-hit 6).
  const sqChar = (name, level = 5, dexBonus = 3) => char({
    level,
    abilities: [{ name: 'Strength', bonus: 0 }, { name: 'Dexterity', bonus: dexBonus }],
    equipped: [name],
  });

  it.each(ARROW_BOLT_NAMES.map(name => ({ name })))('$name equips two Swift Quiver rows threaded with its BY-name disk bytes', ({ name }) => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));
    const diskRow = diskWeapon(name);
    expect(diskRow, `disk row '${name}' must exist`).toBeTruthy();

    const result = getAttacks([diskRow], [], sqChar(name));

    expect(result.map(a => a.name)).toEqual([name, 'Swift Quiver (1st Attack)', 'Swift Quiver (2nd Attack)']);
    // Length pin: without it, a regressed isSwiftQuiver flag would empty the
    // filter and the byte loop below would pass vacuously.
    const sqRows = result.filter(a => a.isSwiftQuiver);
    expect(sqRows).toHaveLength(2);
    // Fixer proof: the SQ rows carry the WEAPON's disk dice/range/type, not
    // the resolver's 1d8/'80_ft' fallbacks.
    const expectedDamage = `${diskRow.damage.damage_dice}+3`;
    for (const sq of sqRows) {
      expect(sq.damage).toBe(expectedDamage);
      expect(sq.damageFormula).toBe(`Damage Formula = ${diskRow.damage.damage_dice} + Dexterity Modifier (3)`);
      expect(sq.damageType).toBe(diskRow.damage.damage_type);
      expect(sq.range).toBe(diskRow.range.long || diskRow.range.normal);
      expect(sq.type).toBe('Bonus Action');
    }
  });

  // Out-of-scope weapons: findSwiftQuiverBow must MISS them, and the honest
  // refusal is ZERO Swift Quiver rows — RAW (2024/spells.json 'Swift Quiver'):
  // "two attacks with a weapon that fires Arrows or Bolts"; no such weapon
  // equipped, no attacks. Blowgun/Sling exercise the name-list exclusion (they
  // ARE Ranged+Ammunition); Dart exercises the Ammunition-property exclusion.
  // No-fallback law (charter Class A — fixpass#1052): this test PREVIOUSLY
  // pinned the bow-missing fabrication (2 rows on the resolver's 1d8/'80'
  // fallback bytes — its own comment called it "the pre-existing bow-missing
  // fallback") — flipped to the refusal behavior (strongest form): the
  // character's OWN Action row survives, ZERO fabricated SQ rows, and the
  // finder-miss leg stays QUIET (a legitimate state, not a data defect —
  // contrast the corrupt-row pin below, which is loud).
  it.each(['Blowgun', 'Sling', 'Dart'])('%s is OUTSIDE the arrows/bolts scope — finder misses it, ZERO Swift Quiver rows fabricated (Class A #1052)', (name) => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));
    const diskRow = diskWeapon(name);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = getAttacks([diskRow], [], sqChar(name));

      const sq = result.filter(a => a.isSwiftQuiver);
      expect(sq).toHaveLength(0);
      // The character's OWN Action row for the weapon survives untouched.
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe(name);
      expect(result[0].type).toBe('Action');
      // Honest absence — quiet: a finder miss is NOT a data defect.
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // No-fallback law (charter Class A — fixpass#1052): the corrupt-row leg of
  // the retired `|| 'Piercing'` face — a bow the finder MATCHES but whose disk
  // row carries no damage_type refuses loudly with ZERO fabricated SQ rows.
  // The disk census (all five bows declare 'Piercing') makes this reachable
  // only via a corrupt character file — the guard is the family law, not a
  // reachability bet (#950 idiom).
  it('a matched bow row with no damage_type refuses loudly — zero Swift Quiver rows, never fabricated Piercing (Class A #1052)', () => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));
    // A finder-eligible bow (name + weapon_range + Ammunition) with the
    // damage_type face stripped — the corrupt shape the old face laundered
    // into 'Piercing'.
    const corruptBow = { ...LONGBOW, damage: { damage_dice: '1d8' } };
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = getAttacks([corruptBow], [], sqChar('Longbow'));

      expect(result.filter(a => a.isSwiftQuiver)).toHaveLength(0);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[attackCalc2024] Refusing Swift Quiver rows — equipped bow row carries no damage_type (a fabricated damage type is forbidden):',
        corruptBow,
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #2
  // sibling face): a bow the finder MATCHES whose row carries damage_type but
  // NO damage_dice refuses loudly with ZERO fabricated SQ rows — the retired
  // `|| '1d8'` tail. Reachable only via PARTIAL corruption (the bow-missing
  // path refuses first, and the disk census has all five bows declaring
  // damage_dice) — the guard is the family law, not a reachability bet
  // (#950 idiom, #1052 damage_type twin).
  it('a matched bow row with no damage_dice refuses loudly — zero Swift Quiver rows, never fabricated 1d8 (Class A #1055)', () => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));
    // damage_type declared, dice missing — the corrupt shape the old
    // `|| '1d8'` tail laundered into a rolled 1d8 chip.
    const corruptBow = { ...LONGBOW, damage: { damage_type: 'Piercing' } };
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = getAttacks([corruptBow], [], sqChar('Longbow'));

      expect(result.filter(a => a.isSwiftQuiver)).toHaveLength(0);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[attackCalc2024] Refusing Swift Quiver rows — equipped bow row carries no damage_dice (a fabricated damage die is forbidden):',
        corruptBow,
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  // Class A #1055 sibling face: the retired `|| '80_ft'` tail. The range face
  // stripped to an EMPTY object (not undefined — the weapon's own Action row
  // builder derefs `weapon.range.normal` bare at attackCalc.js:143, so the
  // fixture must stay non-throwing there; the SQ guard is the pinned face).
  it('a matched bow row with no usable range refuses loudly — zero Swift Quiver rows, never fabricated 80_ft (Class A #1055)', () => {
    vi.mocked(getCombatSummary).mockReturnValue(concentrateOn('Swift Quiver'));
    // Dice + type declared, range face empty — the corrupt shape the old
    // `|| '80_ft'` tail laundered into an '80 ft' row range.
    const corruptBow = { ...LONGBOW, range: {} };
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const result = getAttacks([corruptBow], [], sqChar('Longbow'));

      expect(result.filter(a => a.isSwiftQuiver)).toHaveLength(0);
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[attackCalc2024] Refusing Swift Quiver rows — equipped bow row carries no usable range (a fabricated range is forbidden):',
        corruptBow,
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// Equipped-Net no-throw proof (owner ruling 2026-12-18, test-maintain-
// gated.md:159 — data sanction): the disk row's damage object (1d4
// Piercing) lets buildWeaponAttack build the Net row instead of throwing
// on the missing `weapon.damage` deref (attackCalc.js damage_dice/
// damage_type). Disk-adaptive: the bytes are threaded BY-name from the
// disk row, never transcribed — if the disk row drifts, this test forces
// a conscious update.
// ---------------------------------------------------------------------------

describe('attackCalc2024 - equipped Net builds (2026-12-18 damage sanction)', () => {
  it('equipped Net produces exactly its Action row — no throw, disk 1d4 Piercing bytes threaded, rollable', () => {
    const diskRow = diskWeapon('Net');
    expect(diskRow, 'disk row "Net" must exist').toBeTruthy();
    expect(diskRow.damage, 'disk Net row must carry the sanctioned damage object').toBeTruthy();

    // Concentration stays OFF (afterEach default): the Swift Quiver lane is
    // closed and the finder would miss the Net anyway (no Ammunition), so
    // the result is exactly the Net's own row.
    const result = getAttacks([diskRow], [], char({
      level: 5,
      abilities: [{ name: 'Strength', bonus: 0 }, { name: 'Dexterity', bonus: 3 }],
      equipped: ['Net'],
    }));

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      name: 'Net',
      type: 'Action',
      weaponType: 'ranged',
      damage: `${diskRow.damage.damage_dice}+3`,
      damageType: diskRow.damage.damage_type,
      damageFormula: `Damage Formula = Weapon (${diskRow.damage.damage_dice}) + Dexterity Bonus (3)`,
      range: diskRow.range.normal,
      hitBonus: 6, // DEX 3 + PB 3 (lv5)
    });
    // The ruling's purpose: the damage string is a REAL rollable expression.
    expect(canRollExpression(result[0].damage)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Starry Form — getAttacks wiring only (construction & level scaling live in
// starryFormDamage.test.js)
// ---------------------------------------------------------------------------

describe('attackCalc2024 - Starry Form Archer integration', () => {
  const druidChar = (level, activeBuffs) => ({
    ...char({
      level,
      abilities: [{ name: 'Strength', bonus: 0 }, { name: 'Wisdom', bonus: 3 }],
      activeBuffs,
    }),
    class: { name: 'Druid' },
    spellAbilities: { toHit: 5 },
  });

  it('unarmed caster with the Archer buff receives exactly the Luminous Arrow row from playerStats.activeBuffs', () => {
    const result = getAttacks([], [], druidChar(5, [{ name: 'Starry Form', constellation: 'Archer' }]));

    // The arrow row is appended before the fallback guard, so no Unarmed Strike appears.
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      name: 'Starry Form: Luminous Arrow',
      attackType: 'spell',
      damage: '1d8+3',
      damageType: 'Radiant',
      actionType: 'Bonus Action',
      hitBonus: 5,
      toHit: 5,
      // fix#351(a)(ii) #1348 flip: old honest '120_ft' pin follows the module
      // constant to disk law — 2024/classes.json Circle of Stars 'Starry Form'
      // BY-name: "within 60 feet of yourself" (sibling of the flip in
      // starryFormDamage.test.js, same pass).
      range: '60_ft',
    });
  });

  it('without the buff the lane stays closed — fallback Unarmed Strike only, no arrow row', () => {
    const result = getAttacks([], [], druidChar(5, []));

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ name: 'Unarmed Strike', type: 'Action', weaponType: 'unarmed' });
  });
});