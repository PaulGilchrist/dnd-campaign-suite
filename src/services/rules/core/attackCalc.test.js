// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 23:02:08
import { describe, it, expect, vi } from 'vitest';
import {
  parseMagicItemName,
  findEquippedWeapons,
  buildWeaponAttack,
  buildMonkAttacks,
  getAttacks,
} from './attackCalc.js';

// Lane ownership (base unit lane): parseMagicItemName + findEquippedWeapons
// (the ONLY behavioral pins — component tests only mock them), the
// buildWeaponAttack composition faces the wiring tests cannot reach (off-hand
// magic+extra summing, negative-modifier sign), buildMonkAttacks row bytes
// (formula + negative-DEX sign), and core getAttacks wiring (magic prefix,
// Archery, Dueling/TWF/Blessed-Warrior routing, finesse gate, THEME 2.5
// proficiency read, fallback style faces). Integration branches — Druidic
// Warrior, Thrown Weapon Fighting, Starry Form, Nick runtime seam, multi-term
// extraDamage summing — are owned by attackCalc-5e-attacks.test.js; the
// martial-arts gate-closure/substitution falsifiers are owned by
// attackCalc-5e-martial-arts.test.js (this file keeps only the mixed-weapon
// gate input + off-hand threading faces); the fallback row byte contract is
// owned by attackCalc-5e-fallback-guard.test.js (this file keeps the
// Blessed-Warrior/TWF style faces); 2024 twins live in attackCalc2024-*.

describe('attackCalc', () => {
  describe('parseMagicItemName', () => {
    // Grammar: '+N Name' — the full digit run is the enhancement (+1..+3 is the
    // canonical authored range, 2-digit runs parse honestly too, #1348 arm).
    // A digit-less '+' prefix ('+ Longsword') is read as a plain name: the '+'
    // marker is dropped, nothing is eaten from the name (#1234, was 'ongsword').
    it.each([
      { input: '+1 Longsword', baseName: 'Longsword', magicBonus: 1 },
      { input: '+2 Longsword', baseName: 'Longsword', magicBonus: 2 },
      { input: '+3 Longsword', baseName: 'Longsword', magicBonus: 3 },
      { input: '+10 Scimitar', baseName: 'Scimitar', magicBonus: 10 },
      { input: '+3', baseName: '', magicBonus: 3 },
      { input: '+', baseName: '', magicBonus: 0 },
      { input: '+ Longsword', baseName: 'Longsword', magicBonus: 0 },
      { input: 'Longsword', baseName: 'Longsword', magicBonus: 0 },
      { input: 'Rusty Longsword', baseName: 'Rusty Longsword', magicBonus: 0 },
      { input: '- Longsword', baseName: '- Longsword', magicBonus: 0 },
      { input: '', baseName: '', magicBonus: 0 },
      { input: null, baseName: null, magicBonus: 0 },
      { input: undefined, baseName: undefined, magicBonus: 0 },
    ])('parseMagicItemName($input)', ({ input, baseName, magicBonus }) => {
      expect(parseMagicItemName(input)).toEqual({ baseName, magicBonus });
    });
  });

  describe('findEquippedWeapons', () => {
    const allEquipment = [
      { name: 'Longsword', equipment_category: 'Weapon', weapon_range: 'Melee' },
      { name: 'Shortbow', equipment_category: 'Weapon', weapon_range: 'Ranged' },
      { name: 'Shield', equipment_category: 'Armor', weapon_range: null },
    ];

    it.each([
      { label: 'melee filter', equipped: ['Longsword', 'Shield'], range: 'Melee', expected: ['Longsword'] },
      { label: 'ranged filter', equipped: ['Shortbow', 'Longsword'], range: 'Ranged', expected: ['Shortbow'] },
      { label: 'magic prefix matches base name (melee)', equipped: ['+1 Longsword'], range: 'Melee', expected: ['+1 Longsword'] },
      { label: 'magic prefix matches base name (ranged)', equipped: ['+2 Shortbow'], range: 'Ranged', expected: ['+2 Shortbow'] },
      { label: 'skips non-string entries', equipped: ['Longsword', null, 'Shortbow'], range: 'Melee', expected: ['Longsword'] },
      { label: 'no match returns empty', equipped: ['Shield'], range: 'Melee', expected: [] },
    ])('$label', ({ equipped, range, expected }) => {
      expect(findEquippedWeapons(allEquipment, equipped, range)).toEqual(expected);
    });

    it('throws when equipped is null or undefined', () => {
      expect(() => findEquippedWeapons(allEquipment, null, 'Melee'))
        .toThrow('Expected array, got null');
      expect(() => findEquippedWeapons(allEquipment, undefined, 'Melee'))
        .toThrow('Expected array, got undefined');
    });
  });

  describe('buildWeaponAttack', () => {
    const weapon = {
      damage: { damage_dice: '1d8', damage_type: 'Slashing' },
      range: { normal: 5 },
    };
    const baseOpts = {
      weapon,
      abilityBonus: 3,
      abilityName: 'Strength',
      proficiency: 2,
      actionType: 'Action',
    };

    it('builds a basic melee attack with exact verbatim shape', () => {
      const result = buildWeaponAttack({ ...baseOpts, weaponName: 'Longsword' });

      expect(result).toEqual({
        name: 'Longsword',
        damage: '1d8+3',
        damageType: 'Slashing',
        damageFormula: 'Damage Formula = Weapon (1d8) + Strength Bonus (3)',
        hitBonus: 5,
        hitBonusFormula: 'To Hit Bonus Formula = Strength Bonus (3) + Proficiency (2)',
        range: 5,
        type: 'Action',
        weaponType: '',
        mastery: null,
        properties: [],
      });
    });

    // Composition faces the getAttacks wiring does not reach: the off-hand
    // row's magic+extra summing WITHOUT the ability bonus (no wiring test
    // combines a magic weapon with TWF extras off-hand), and the negative
    // modifier sign (every wiring fixture is positive). The magic-bonus,
    // fighting-style-extra, bare off-hand and multi-term-summing faces are
    // pinned by the wiring tests below + attackCalc-5e-attacks.test.js's
    // Druidic Warrior + Dueling row.
    it.each([
      {
        label: 'off-hand combines magic and TWF extras (no ability bonus)',
        opts: {
          weaponName: '+1 Dagger', includeAbilityBonusInDamage: false,
          extraDamage: '+3', extraDamageLabel: 'Two-Weapon Fighting Style (3)',
        },
        damage: '1d8+4', hitBonus: 6,
        damageFormulaContains: 'Two-Weapon Fighting Style (3)',
        hitBonusFormulaContains: undefined,
      },
      {
        label: 'negative modifier renders without plus sign',
        opts: { weaponName: 'Longsword', abilityBonus: -2 },
        damage: '1d8-2', hitBonus: 0,
        damageFormulaContains: 'Strength Bonus (-2)',
        hitBonusFormulaContains: undefined,
      },
    ])('$label', ({ opts, damage, hitBonus, damageFormulaContains, hitBonusFormulaContains }) => {
      const result = buildWeaponAttack({ ...baseOpts, ...opts });
      expect(result.damage).toBe(damage);
      expect(result.hitBonus).toBe(hitBonus);
      if (damageFormulaContains) expect(result.damageFormula).toContain(damageFormulaContains);
      if (hitBonusFormulaContains) expect(result.hitBonusFormula).toContain(hitBonusFormulaContains);
    });
  });

  describe('buildMonkAttacks', () => {
    it.each([
      { diceStr: '1d6', dexterityBonus: 4, expectedDamage: '1d6+4', expectedHit: 6 },
      { diceStr: '1d4', dexterityBonus: -1, expectedDamage: '1d4-1', expectedHit: 1 },
    ])('two Unarmed Strikes (dex $dexterityBonus) → $expectedDamage', ({ diceStr, dexterityBonus, expectedDamage, expectedHit }) => {
      const result = buildMonkAttacks({ diceStr, dexterityBonus, proficiency: 2 });

      expect(result).toHaveLength(2);
      for (const attack of result) {
        expect(attack.name).toBe('Unarmed Strike');
        expect(attack.damage).toBe(expectedDamage);
        expect(attack.damageType).toBe('Bludgeoning');
        expect(attack.hitBonus).toBe(expectedHit);
        expect(attack.range).toBe(5);
        expect(attack.weaponType).toBe('unarmed');
        expect(attack.damageFormula).toContain(`Monk Open Hand (${diceStr})`);
        expect(attack.hitBonusFormula).toContain(`Dexterity Bonus (${dexterityBonus})`);
      }
      expect(result[0].type).toBe('Action');
      expect(result[1].type).toBe('Bonus Action');
    });
  });

  describe('getAttacks', () => {
    // B2-5: disk-verbatim additions (public/data/equipment.json, re-verified
    // 2026-12-20) — the 'Monk' property joins the fixture Shortsword (as on
    // disk) and the non-finesse monk weapons + Light armor join the catalog
    // for the Martial Arts gate faces below.
    const allEquipment = [
      { name: 'Longsword', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d8', damage_type: 'Slashing' }, range: { normal: 5 }, properties: [] },
      { name: 'Shortbow', equipment_category: 'Weapon', weapon_range: 'Ranged', damage: { damage_dice: '1d6', damage_type: 'Piercing' }, range: { normal: 80 } },
      { name: 'Dagger', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Piercing' }, range: { normal: 5 }, properties: ['Light'] },
      { name: 'Shortsword', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Piercing' }, range: { normal: 5 }, properties: ['Light', 'Finesse', 'Monk'] },
      { name: 'Club', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Light', 'Monk'] },
      { name: 'Sickle', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d4', damage_type: 'Slashing' }, range: { normal: 5 }, properties: ['Light', 'Monk'] },
      { name: 'Quarterstaff', equipment_category: 'Weapon', weapon_range: 'Melee', damage: { damage_dice: '1d6', damage_type: 'Bludgeoning' }, range: { normal: 5 }, properties: ['Versatile', 'Monk'] },
      { name: 'Leather', equipment_category: 'Armor', armor_category: 'Light' },
    ];

    // THEME 2.5 unification (owner ruling 2026-12-21): getAttacks reads the
    // TRUNK proficiency (playerStats.proficiency) — no longer derived from
    // level inline. The fixture mirrors the trunk's level-derived PB (level 5
    // → floor((5-1)/4+2) = 3), so it IS a trunk-shaped playerStats.
    const makePlayerStats = (overrides = {}) => ({
      level: 5,
      proficiency: 3,
      abilities: overrides.abilities || [
        { name: 'Strength', bonus: 3 },
        { name: 'Dexterity', bonus: 2 },
        { name: 'Constitution', bonus: 1 },
        { name: 'Intelligence', bonus: 0 },
        { name: 'Wisdom', bonus: 1 },
        { name: 'Charisma', bonus: -1 },
      ],
      class: {
        name: 'Fighter',
        fightingStyles: [],
        ...overrides.class,
      },
      inventory: {
        equipped: overrides.equipped || [],
      },
      spellAbilities: overrides.spellAbilities || null,
      activeBuffs: overrides.activeBuffs || [],
    });

    it('builds the melee main-hand Action on Strength (non-finesse, verbatim row)', () => {
      const playerStats = makePlayerStats({ equipped: ['Longsword'] });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result).toHaveLength(1);
      // Non-finesse melee reads Strength (W12(a) gate); trunk proficiency 3 (lv5)
      expect(result[0].name).toBe('Longsword');
      expect(result[0].damage).toBe('1d8+3');
      expect(result[0].damageType).toBe('Slashing');
      expect(result[0].hitBonus).toBe(6);
      expect(result[0].range).toBe(5);
      expect(result[0].type).toBe('Action');
      expect(result[0].weaponType).toBe('melee');
    });

    // THEME 2.5 UNIFORMITY (owner ruling 2026-12-21, item 2.5): getAttacks now
    // reads the ONE trunk proficiency the Ioun Stone of Mastery folds +1 into —
    // so the stone raises the weapon attack to-hit by the same +1 (RAW: the
    // proficiency bonus applies everywhere). Delta face: identical character at
    // proficiency 3 (level-5 base) vs 4 (the stone's fold) → to-hit +1.
    it('THEME 2.5 uniformity: +1 trunk proficiency (Ioun Stone) raises the weapon attack to-hit by 1', () => {
      const base = makePlayerStats({ equipped: ['Longsword'] });
      const stoned = { ...base, proficiency: base.proficiency + 1 }; // exactly the trunk fold the stone produces
      const b = getAttacks(allEquipment, [], base);
      const s = getAttacks(allEquipment, [], stoned);
      expect(s[0].hitBonus).toBe(b[0].hitBonus + 1);
    });

    it('builds ranged main-hand attack on DEX', () => {
      const playerStats = makePlayerStats({ equipped: ['Shortbow'] });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Shortbow');
      expect(result[0].damage).toBe('1d6+2');
      expect(result[0].hitBonus).toBe(5);
      expect(result[0].range).toBe(80);
      expect(result[0].type).toBe('Action');
      // fix#348(d) FLIP of the honest #1231 quirk pin: the main-hand ranged builder now
      // stamps weaponType:'ranged', mirroring the off-hand sibling byte. Pre-fix the row
      // carried weaponType:'' and consumers filtering on 'ranged' (sneak-attack
      // eligibility, superiority maneuvers, War Priest pick, Riposte ranged refusal)
      // misread main-hand bow rows.
      expect(result[0].weaponType).toBe('ranged');
    });

    it('threads magic prefix through findEquippedWeapons into damage and to-hit', () => {
      const playerStats = makePlayerStats({ equipped: ['+1 Longsword'] });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('+1 Longsword');
      expect(result[0].damage).toBe('1d8+4');
      expect(result[0].hitBonus).toBe(7);
      expect(result[0].damageFormula).toContain('Weapon Magic Bonus (1)');
      expect(result[0].hitBonusFormula).toContain('Weapon Magic Bonus (1)');
    });

    it('applies Archery fighting style to ranged to-hit', () => {
      const playerStats = makePlayerStats({
        equipped: ['Shortbow'],
        class: { name: 'Fighter', fightingStyles: ['Archery'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result[0].hitBonus).toBe(7);
      expect(result[0].hitBonusFormula).toContain('Archery Fighting Style (2)');
    });

    // Blessed Warrior is a HIT-only +2 on the weapon row (the fallback twin is
    // pinned by the fallback it.each below). The Dueling damage face is owned
    // by attackCalc-5e-attacks.test.js (Druidic Warrior + Dueling).
    it('applies Blessed Warrior +2 to the melee to-hit only', () => {
      const playerStats = makePlayerStats({
        equipped: ['Longsword'],
        class: { name: 'Fighter', fightingStyles: ['Blessed Warrior'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result[0].hitBonus).toBe(8); // str(3) + prof(3) + blessed(2)
      expect(result[0].hitBonusFormula).toContain('Blessed Warrior (2)');
      expect(result[0].damage).toBe('1d8+3'); // hit-only style: damage untouched
    });

    it.each([
      {
        label: 'two melee weapons disable Dueling; single light stays Action',
        equipped: ['Longsword', 'Dagger'],
        expected: [
          { name: 'Longsword', damage: '1d8+3', type: 'Action' },
          { name: 'Dagger', damage: '1d4+3', type: 'Action' },
        ],
      },
      {
        label: 'melee + ranged disables Dueling; both builders emit',
        equipped: ['Longsword', 'Shortbow'],
        expected: [
          { name: 'Shortbow', damage: '1d6+2', type: 'Action' },
          { name: 'Longsword', damage: '1d8+3', type: 'Action' },
        ],
      },
    ])('$label', ({ equipped, expected }) => {
      const playerStats = makePlayerStats({
        equipped,
        class: { name: 'Fighter', fightingStyles: ['Dueling'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result).toHaveLength(2);
      for (const exp of expected) {
        const attack = result.find(a => a.name === exp.name);
        expect(attack.damage).toBe(exp.damage);
        expect(attack.type).toBe(exp.type);
      }
    });

    it.each([
      {
        label: 'two light weapons enable TWF off-hand bonus',
        equipped: ['Shortsword', 'Dagger'],
        main: { name: 'Shortsword', damage: '1d6+3', type: 'Action' },
        off: { name: 'Dagger', damage: '1d4+3', type: 'Bonus Action' },
      },
      {
        label: 'shield blocks TWF bonus on off-hand',
        equipped: ['Shortsword', 'Dagger', 'Shield'],
        main: { name: 'Shortsword', damage: '1d6+3', type: 'Action' },
        off: { name: 'Dagger', damage: '1d4', type: 'Bonus Action' },
      },
    ])('Two-Weapon Fighting — $label', ({ equipped, main, off }) => {
      const playerStats = makePlayerStats({
        equipped,
        class: { name: 'Fighter', fightingStyles: ['Two-Weapon Fighting'] },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result.find(a => a.name === main.name).type).toBe(main.type);
      expect(result.find(a => a.name === main.name).damage).toBe(main.damage);
      const offAttack = result.find(a => a.name === off.name && a.type === off.type);
      expect(offAttack).toBeDefined();
      expect(offAttack.damage).toBe(off.damage);
    });

    // W12(a) FINESSE GATE (owner ruling; run2#2731/#2732/#2733 flipped the
    // former honest max(STR,DEX) pin): only FINESSE weapons take the
    // STR-or-DEX choice — non-finesse melee reads Strength only, so DEX can
    // never leak into a Longsword row even when DEX is far higher.
    it('uses Strength for non-finesse melee (Longsword) even when DEX is higher than STR', () => {
      const playerStats = makePlayerStats({
        equipped: ['Longsword'],
        abilities: [
          { name: 'Strength', bonus: 1 },
          { name: 'Dexterity', bonus: 4 },
        ],
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result[0].damage).toBe('1d8+1');
      expect(result[0].hitBonus).toBe(4); // str(1) + prof(3)
      expect(result[0].hitBonusFormula).toContain('Strength Bonus (1)');
    });

    // The Finesse lane KEEPS max(STR, DEX): a Finesse Shortsword with
    // DEX > STR reads Dexterity (the tie → Dexterity face is pinned by the
    // 2024 base lane's melee-ability-select it.each).
    it('uses Dexterity for FINESSE melee (Shortsword) when DEX is higher than STR', () => {
      const playerStats = makePlayerStats({
        equipped: ['Shortsword'],
        abilities: [
          { name: 'Strength', bonus: 1 },
          { name: 'Dexterity', bonus: 4 },
        ],
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result[0].damage).toBe('1d6+4');
      expect(result[0].hitBonus).toBe(7);
      expect(result[0].hitBonusFormula).toContain('Dexterity Bonus (4)');
    });

    it('adds monk martial-arts unarmed strikes (Action + Bonus Action)', () => {
      const playerStats = makePlayerStats({
        class: {
          name: 'Monk',
          fightingStyles: [],
          // Level-keyed row (#18 find-hardening, adjudication 2026-12-27 item 11):
          // the resolver reads the class row BY LEVEL. The old fixture's object
          // shape { 4: {...} } keyed the row at the [level-1] POSITION and is
          // retired with the fix (no-legacy).
          class_levels: [
            { level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 8 } } },
          ],
        },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      // No weapons equipped → only the two monk strikes (the MA rows satisfy
      // the attacks.length === 0 check, so the fallback lane stays out).
      expect(result).toHaveLength(2);
      expect(result[0].name).toBe('Unarmed Strike');
      expect(result[0].damage).toBe('1d8+2'); // dex(2)
      expect(result[0].hitBonus).toBe(5);
      expect(result[0].weaponType).toBe('unarmed');
      expect(result[0].type).toBe('Action');
      expect(result[1].type).toBe('Bonus Action');
    });

    // #17/#18 family (adjudication 2026-12-27, short-list item 11 — index-read
    // core-calc find-hardening): pushMartialArtsBenefits reads the class row BY
    // LEVEL (the fleet .find idiom — the 2024 twin attackCalc2024.js:488), never
    // by position. The pins falsify the old [level-1] index read: a sparse ladder
    // MISSED the level-matching row (a healthy Monk's MA benefits were silently
    // lost to the dice-gate refusal) and a shifted ladder silently swapped the
    // WRONG level's die. An absent row routes into the fixpass#950/#953/#1006
    // dice gate — the already-landed loud refusal (keep-with-evidence): loud
    // console.error + zero fabricated MA rows, exactly ONE log.
    describe('#18 find-hardening — the MA class row is read BY LEVEL, never by position', () => {
      it('a sparse ladder swaps the level-matching MA die (the [level-1] index read missed it)', () => {
        // lv5 Monk; the ladder skips lv4, so the lv5 row (d8) sits at INDEX 1.
        // The old index read class_levels[4] found nothing — the dice gate
        // refused a HEALTHY Monk (zero MA rows). find reads the lv5 row → d8.
        const playerStats = makePlayerStats({
          class: {
            name: 'Monk',
            fightingStyles: [],
            class_levels: [
              { level: 3, class_specific: { martial_arts: { dice_count: 1, dice_value: 6 } } },
              { level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 8 } } },
            ],
          },
        });
        const result = getAttacks(allEquipment, [], playerStats);
        const unarmed = result.filter(a => a.weaponType === 'unarmed');
        expect(unarmed).toHaveLength(2); // Action + Bonus Action — the MA lane
        expect(unarmed[0].damage).toBe('1d8+2'); // the lv5 row's d8 + DEX 2
      });

      it('a shifted ladder swaps the level-matching row, never the positional row', () => {
        // lv5 Monk; the ladder skips lv4, so the lv5 row (d8) sits at INDEX 3
        // and the lv6 row (d10) at INDEX 4. The old index read class_levels[4]
        // silently swapped the lv6 row's d10; find reads lv5 → d8.
        const playerStats = makePlayerStats({
          class: {
            name: 'Monk',
            fightingStyles: [],
            class_levels: [
              { level: 1, class_specific: { martial_arts: { dice_count: 1, dice_value: 4 } } },
              { level: 2, class_specific: { martial_arts: { dice_count: 1, dice_value: 4 } } },
              { level: 3, class_specific: { martial_arts: { dice_count: 1, dice_value: 4 } } },
              { level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 8 } } },
              { level: 6, class_specific: { martial_arts: { dice_count: 1, dice_value: 10 } } },
            ],
          },
        });
        const result = getAttacks(allEquipment, [], playerStats);
        const unarmed = result.filter(a => a.weaponType === 'unarmed');
        expect(unarmed).toHaveLength(2);
        expect(unarmed[0].damage).toBe('1d8+2'); // the lv5 row, not the lv6 positional trap (d10)
      });

      it('an absent class row refuses LOUD via the dice gate and fabricates no MA rows', () => {
        // Corrupt/absent class level (no row at the character level): the
        // already-landed dice-validation gate (fixpass#950/#953/#1006) is the
        // honest refusal — loud console.error + ZERO MA rows (the #1243 idiom),
        // exactly ONE log (the lane's count contract). The no-weapon host still
        // gets the fallback STR unarmed lane (attacks.length === 0) — that row
        // is the fallback's own, NOT a fabricated MA row.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const playerStats = makePlayerStats({
          class: { name: 'Monk', fightingStyles: [], class_levels: [] },
        });
        const result = getAttacks(allEquipment, [], playerStats);
        // Zero MA rows: no Bonus Action row (the MA lane pushes Action + Bonus
        // Action; the fallback without TWF pushes Action only) and the surviving
        // row is the STR fallback, not a DEX MA row.
        expect(result.filter(a => a.type === 'Bonus Action')).toHaveLength(0);
        expect(result.every(a => a.damageFormula.includes('Strength Bonus'))).toBe(true);
        expect(errSpy.mock.calls.some(c => String(c[0]).includes('Martial Arts dice'))).toBe(true);
        expect(errSpy).toHaveBeenCalledTimes(1); // exactly-once log contract
        errSpy.mockRestore();
      });
    });

    // B2-5 MARTIAL ARTS gate CONSUMPTION — the substitution faces (DEX on a
    // non-finesse monk weapon with STR > DEX, finesse-keeps-its-choice,
    // non-Monk class, armor closure) are owned by
    // attackCalc-5e-martial-arts.test.js, which pins them through the visible
    // MA die swap (stronger). This lane keeps the two faces unique to 5e
    // getAttacks consumption: the mixed-weapon gate input and the off-hand
    // ctx threading. Fixture abilities: STR 3 > DEX 2 throughout.
    describe('Martial Arts gate consumption (B2-5)', () => {
      const monkClass = () => ({
        name: 'Monk',
        fightingStyles: [],
        // Level-keyed row (#18 find-hardening — the object-shape positional
        // fixture is retired with the fix, no-legacy).
        class_levels: [
          { level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 6 } } },
        ],
      });
      const rowFor = (result, name) => result.find(a => a.name === name);

      it('gate closes with a mixed loadout: Longsword + Quarterstaff both read Strength', () => {
        // canUseMartialArts's every() disjunct: ONE non-monk weapon closes
        // the gate for the monk weapon beside it — the sibling's single-weapon
        // and armor closures cannot falsify this input face.
        const result = getAttacks(allEquipment, [], makePlayerStats({
          equipped: ['Longsword', 'Quarterstaff'],
          class: monkClass(),
        }));

        expect(result).toHaveLength(2); // no MA unarmed rows: the gate is closed
        expect(rowFor(result, 'Longsword').damage).toBe('1d8+3');
        expect(rowFor(result, 'Quarterstaff').damage).toBe('1d6+3'); // STR, not the MA DEX substitution
        expect(rowFor(result, 'Quarterstaff').hitBonusFormula).toContain('Strength Bonus (3)');
      });

      it('gate threads to the off-hand light row: Club main + Sickle off-hand both read DEX', () => {
        const result = getAttacks(allEquipment, [], makePlayerStats({
          equipped: ['Club', 'Sickle'],
          class: monkClass(),
        }));

        const club = rowFor(result, 'Club');
        const sickle = result.find(a => a.name === 'Sickle' && a.type === 'Bonus Action');
        // W-MONK #43 flip (was '1d4+2'): the gate-open MA die swap replaces
        // the Club's own 1d4 with the fixture's MA die (monkClass's level-5
        // row → 1d6) — the 2014 "roll a d4 in place of the
        // normal damage" mechanic now rides the 5e lane.
        expect(club.damage).toBe('1d6+2');
        expect(sickle).toBeDefined();
        // The off-hand row resolves its OWN ability pair through offCtx's
        // martialArtsOpen — an un-threaded offCtx would read STR +3 → hit 6
        // / 'Strength Bonus (3)'.
        expect(sickle.hitBonus).toBe(5); // dex(2) + prof(3)
        expect(sickle.hitBonusFormula).toContain('Dexterity Bonus (2)');
      });
    });

    it('does not build spell attacks from spellAbilities', () => {
      const allSpells = [
        { name: 'Fire Bolt', damage: { damage_at_slot_level: { '1': '1d10' }, damage_type: 'Fire' }, range: '120 feet', casting_time: '1 action', level: 0, classes: ['Wizard'] },
      ];
      const playerStats = makePlayerStats({
        equipped: [],
        spellAbilities: {
          spells: [{ name: 'Fire Bolt', prepared: 'Always' }],
          modifier: 4,
          toHit: 7,
        },
      });
      const result = getAttacks(allEquipment, allSpells, playerStats);
      // The weapon lane ignores spellAbilities entirely: with no weapons
      // equipped the only row is the fallback unarmed strike — a Fire Bolt
      // row here would mean the spell lane leaked into getAttacks.
      expect(result.map(a => a.name)).toEqual(['Unarmed Strike']);
    });

    // The fallback row BYTE contract (formulas, sign split, +0/-1 faces) is
    // owned by attackCalc-5e-fallback-guard.test.js; this lane keeps the two
    // style faces it does not cover: Blessed Warrior +2 and the TWF twin.
    it.each([
      {
        label: 'Blessed Warrior adds +2 to fallback hit bonus',
        styles: ['Blessed Warrior'],
        length: 1,
        damage: '1d4+3',
        hitBonus: 8, // str(3) + prof(3) + blessed(2)
        hitBonusFormulaContains: 'Blessed Warrior (2)',
        secondType: undefined,
      },
      {
        label: 'Two-Weapon Fighting adds Bonus Action fallback strike',
        styles: ['Two-Weapon Fighting'],
        length: 2,
        damage: '1d4+3',
        hitBonus: 6,
        hitBonusFormulaContains: undefined,
        secondType: 'Bonus Action',
      },
    ])('fallback unarmed — $label', ({ styles, length, damage, hitBonus, hitBonusFormulaContains, secondType }) => {
      const playerStats = makePlayerStats({
        equipped: [],
        class: { name: 'Fighter', fightingStyles: styles },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result).toHaveLength(length);
      expect(result[0].name).toBe('Unarmed Strike');
      expect(result[0].damage).toBe(damage);
      expect(result[0].hitBonus).toBe(hitBonus);
      expect(result[0].range).toBe(5);
      expect(result[0].weaponType).toBe('unarmed');
      if (hitBonusFormulaContains) expect(result[0].hitBonusFormula).toContain(hitBonusFormulaContains);
      if (secondType) expect(result[1].type).toBe(secondType);
    });

    it('still builds attacks when the class carries no fightingStyles', () => {
      const playerStats = makePlayerStats({
        equipped: ['Longsword'],
        class: { name: 'Fighter', fightingStyles: undefined },
      });
      const result = getAttacks(allEquipment, [], playerStats);
      expect(result).toHaveLength(1);
      expect(result[0].damage).toBe('1d8+3');
      expect(result[0].hitBonus).toBe(6);
    });
  });
});