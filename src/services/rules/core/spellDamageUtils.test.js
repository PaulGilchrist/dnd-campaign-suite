// @maintained-by-ai 2026-12-12
// Damage-formula resolution lane owner (cited by spellCalc2024-circle-of-land.test.js and
// useSpellUpcastFlow.cla050-fixed-level.test.js): this file is the ONLY unmocked coverage of
// spellDamageUtils.js — CharActions/CharReactions/CharBonusActions and the spellCastService
// execution suites all vi.mock this module, so the five exported resolvers/predicates must be
// pinned here (isHealOnlySpell joined the family with fixpass#300 #22 — the heal-vs-damage
// row rule).
// Damage canon: dice are never rolled — formula STRINGS are pinned byte-exact. Spell rows are
// read from disk (public/data/spells.json + 2024/spells.json) and deep-cloned before any
// mutation; synthetic rows are labeled as such (no disk spell carries both damage ladders, and
// no cantrip heal row exists on disk). The fifth export, deriveMagicMissileDarts, is pinned in
// spellDamageUtils.magicMissileDarts.test.js. Null/undefined entry posture for the whole family
// is pinned once by the it.each parity block at the bottom — individual tests cover only their
// unique shapes.
import { describe, it, expect, vi } from 'vitest';
import { cloneDeep } from 'lodash';
import {
  resolveSpellDamageAtLevel,
  isAutoHitSpell,
  isHealOnlySpell,
  resolveSpellDamageWithTypes,
  resolveHealExpression,
  resolveDamageModToken,
} from './spellDamageUtils.js';
// fixpass#393: the REAL parser rides in as the ROLLABILITY contract oracle for
// the sign-aware MOD fold below (the #387-probe-as-pin model) — the resolver
// itself never rolls; this file's no-roll canon is about the resolver's
// behavior, not about pinning whether its output string parses.
import { rollExpression } from '../../dice/diceRoller.js';
import spells5e from '../../../../public/data/spells.json';
import spells2024 from '../../../../public/data/2024/spells.json';

const disk5e = (name) => {
  const spell = spells5e.find((s) => s.name === name);
  if (!spell) throw new Error(`spell missing from disk: ${name}`);
  return spell;
};
const disk2024 = (name) => {
  const spell = spells2024.find((s) => s.name === name);
  if (!spell) throw new Error(`spell missing from 2024 disk: ${name}`);
  return spell;
};

describe('spellDamageUtils', () => {
  describe('resolveSpellDamageAtLevel', () => {
    it('returns empty string when the damage tables are absent or empty', () => {
      expect(resolveSpellDamageAtLevel({ name: 'Mage Hand' }, 5)).toBe('');
      expect(resolveSpellDamageAtLevel({ level: 1, damage: null }, 5)).toBe('');
      expect(
        resolveSpellDamageAtLevel({ level: 1, damage: { damage_at_slot_level: {}, damage_at_character_level: null } }, 5)
      ).toBe('');
      expect(resolveSpellDamageAtLevel({ level: 1, damage: {} }, 5)).toBe('');
    });

    it('scales cantrips across the published ladders of both rulesets', () => {
      // 5e disk Fire Bolt: damage_at_character_level ladder {1,5,11,17}.
      const fireBolt5e = disk5e('Fire Bolt');
      expect([1, 5, 11, 17, 20].map((lv) => resolveSpellDamageAtLevel(fireBolt5e, lv)))
        .toEqual(['1d10', '2d10', '3d10', '4d10', '4d10']);

      // 2024 disk Fire Bolt: damage_at_slot_level ladder starting at rung '0', which also
      // covers the below-all-tiers fallback (lv 1 has no '1' key; '0' is the first key).
      const fireBolt2024 = disk2024('Fire Bolt');
      expect([1, 5, 12, 17].map((lv) => resolveSpellDamageAtLevel(fireBolt2024, lv)))
        .toEqual(['1d10', '2d10', '3d10', '4d10']);
    });

    it('pins leveled spells to the base slot tier regardless of character level', () => {
      const acidArrow = disk5e('Acid Arrow'); // slot ladder {2:'4d4'...9:'11d4'}
      expect([2, 5, 20].map((lv) => resolveSpellDamageAtLevel(acidArrow, lv)))
        .toEqual(['4d4', '4d4', '4d4']);
    });

    // fixpass#951: the STAMPED-cantrip shape ({level: rungKey, baseLevel: 0} —
    // production stamps: useSpellMetamagicGates.js:299/:397,
    // SpellDetailPopup.jsx:590; upcast sibling useSimpleSpellHandlers.js:238-239)
    // resolves at the highest rung ≤ the stamp — the hub bake's byte
    // (resolveCastDamage → resolveSpellDamageWithTypes(spell, spell.level),
    // execution/index.js:75-76) — NOT the first-key rung. Pre-fix the stamped
    // shape fell to the first key ('1d10' at every level), so the noSavePath
    // roll byte (autoDamageRollResult → Potent Cantrip miss-half) diverged
    // from the landed hub-baked formula at every CL≥5 breakpoint.
    it('resolves the stamped-cantrip shape at the stamp rung, mirroring the hub bake', () => {
      // 5e charDmg ladder {1,5,11,17}: the CL11 stamp → '3d10' rung.
      const stamped5e = { ...cloneDeep(disk5e('Fire Bolt')), level: 11, baseLevel: 0 };
      expect(resolveSpellDamageAtLevel(stamped5e, 11)).toBe('3d10');
      // The STAMP moves the value, not the caster level: the same stamp at
      // player level 20 still resolves the stamp rung (the hub bakes the stamp).
      expect(resolveSpellDamageAtLevel(stamped5e, 20)).toBe('3d10');
      // 2024 slotDmg ladder {0,5,11,17}: the CL17 stamp → '4d10' rung.
      const stamped2024 = { ...cloneDeep(disk2024('Fire Bolt')), level: 17, baseLevel: 0 };
      expect(resolveSpellDamageAtLevel(stamped2024, 17)).toBe('4d10');
      // Upcast-cantrip sibling ({level: slotLevel, baseLevel: 0}): the slot rung.
      const upcast5e = { ...cloneDeep(disk5e('Fire Bolt')), level: 5, baseLevel: 0 };
      expect(resolveSpellDamageAtLevel(upcast5e, 11)).toBe('2d10');
      // Unstamped siblings unchanged: the raw cantrip (level 0) still scales at
      // player level, and a level-bearing row WITHOUT the baseLevel marker keeps
      // the leveled first-key rung — the marker, never level alone, selects the arm.
      expect(resolveSpellDamageAtLevel(disk5e('Fire Bolt'), 11)).toBe('3d10');
      expect(resolveSpellDamageAtLevel({ ...cloneDeep(disk5e('Fire Bolt')), level: 11 }, 11)).toBe('1d10');
    });

    it('prefers damage_at_slot_level when both ladders are present (synthetic row)', () => {
      // No disk spell carries both ladders — synthetic shape pinning the selection branch.
      // If char-level were chosen instead, lv 5 would return '2d10' and lv 1 '1d6'.
      const both = {
        name: 'Both Ladders',
        level: 0,
        damage: {
          damage_type: 'Fire',
          damage_at_slot_level: { '0': '1d10', '5': '2d10' },
          damage_at_character_level: { '1': '1d6', '5': '2d6' },
        },
      };
      expect(resolveSpellDamageAtLevel(both, 1)).toBe('1d10');
      expect(resolveSpellDamageAtLevel(both, 5)).toBe('2d10');
    });
  });

  // CLA-050: Circle of the Land fixed-level rows resolve their damage formula
  // at the stamped level, not the spells-DB base level.
  describe('resolveSpellDamageAtLevel — CLA-050 fixed-level rows', () => {
    it('resolves the formula at the fixed level for stamped rows, base tier for unstamped', () => {
      // Stamped Burning Hands resolves at rung 3 ('5d6'); the same disk row unstamped resolves
      // at the base rung ('3d6') — the pair pins that the stamp, not the row, moves the value.
      const burningHands = { ...cloneDeep(disk5e('Burning Hands')), _circleOfTheLandFixedLevel: 3 };
      expect(resolveSpellDamageAtLevel(burningHands, 20)).toBe('5d6');
      expect(resolveSpellDamageAtLevel(disk5e('Burning Hands'), 20)).toBe('3d6');
    });

    it('keeps character-level scaling for a fixed-level cantrip-tier ladder (Fire Bolt)', () => {
      // Stamped as a level 3 row (not a cantrip); the '0/5/11/17' ladder has no '3' rung,
      // so resolution falls back to character-level scaling.
      const fireBolt = { ...cloneDeep(disk2024('Fire Bolt')), level: 3, _circleOfTheLandFixedLevel: 3 };
      expect(resolveSpellDamageAtLevel(fireBolt, 20)).toBe('4d10');
      expect(resolveSpellDamageAtLevel(fireBolt, 4)).toBe('1d10');
    });
  });

  describe('isAutoHitSpell', () => {
    it('auto-hits healing spells and Magic Missile in any casing', () => {
      expect(isAutoHitSpell(disk5e('Magic Missile'))).toBe(true);
      expect(isAutoHitSpell({ name: 'magic missile' })).toBe(true);
      expect(isAutoHitSpell({ name: 'MAGIC MISSILE' })).toBe(true);
      expect(isAutoHitSpell(disk5e('Cure Wounds'))).toBe(true);
      expect(isAutoHitSpell(disk5e('Healing Word'))).toBe(true);
    });

    it('does not auto-hit attack-roll spells, lookalike names, or spells without a heal table', () => {
      expect(isAutoHitSpell(disk5e('Fire Bolt'))).toBe(false);
      expect(isAutoHitSpell(disk5e('Thunderwave'))).toBe(false);
      expect(isAutoHitSpell({ name: 'Big Missile' })).toBe(false);
      // Auto-hit for heals keys off heal_at_slot_level, NOT the name: a Healing Word-shaped
      // row with no heal table is not an auto-hit.
      expect(isAutoHitSpell({ name: 'Healing Word', damage: { damage_at_slot_level: {} } })).toBe(false);
      expect(isAutoHitSpell({ name: 'Cure Wounds', heal_at_slot_level: null })).toBe(false);
    });

    // fixpass#300 (#22 warMagic trio — ruling A): a damage+heal row is NOT
    // auto-hit. Disk Vampiric Touch (the only damage+heal row on either disk)
    // authors attack_type 'melee' — it makes its spell-attack roll; its
    // 'half_damage' heal is a post-damage capability (rules/combat/dynamicHeal.js).
    it('does not auto-hit a damage+heal row (Vampiric Touch rolls its melee spell attack)', () => {
      const vt = disk2024('Vampiric Touch');
      expect(vt.heal_at_slot_level).toBeTruthy(); // disk-drift alarm: the row still carries the heal ladder
      expect(vt.damage).toBeTruthy();
      expect(isAutoHitSpell(vt)).toBe(false);
    });
  });

  // fixpass#300 (#22): the ONE canonical heal-vs-damage row rule — a
  // heal_at_slot_level row WITHOUT a damage row is a heal spell (auto-hit,
  // heal-expression chip); a row that ALSO carries damage displays/rolls its
  // damage face. Every consumer + the War Magic lane read this predicate.
  describe('isHealOnlySpell', () => {
    it('is true for heal-only disk rows and false for everything else', () => {
      expect(isHealOnlySpell(disk5e('Cure Wounds'))).toBe(true);
      expect(isHealOnlySpell(disk5e('Healing Word'))).toBe(true);
      expect(isHealOnlySpell(disk2024('False Life'))).toBe(true);
      expect(isHealOnlySpell(disk5e('Fire Bolt'))).toBe(false);
      expect(isHealOnlySpell(disk5e('Magic Missile'))).toBe(false);
    });

    it('is false for the damage+heal row (Vampiric Touch) — the damage row wins the display/roll face', () => {
      expect(isHealOnlySpell(disk2024('Vampiric Touch'))).toBe(false);
    });

    it.each([
      ['a null spell', null],
      ['undefined', undefined],
      ['a row with no heal ladder', { name: 'Shield' }],
      ['a row with a falsy heal ladder', { name: 'Cure Wounds', heal_at_slot_level: null }],
    ])('is false for %s', (_label, spell) => {
      expect(isHealOnlySpell(spell)).toBe(false);
    });

    it('treats the truthy-shape heal shorthand rows the consumers use (heal_at_slot_level: true, no damage)', () => {
      expect(isHealOnlySpell({ name: 'Healing Word', heal_at_slot_level: true })).toBe(true);
      expect(isHealOnlySpell({ name: 'Vampiric Touch', heal_at_slot_level: true, damage: { damage_at_slot_level: { 3: '3d6' } } })).toBe(false);
    });
  });

  describe('resolveSpellDamageWithTypes', () => {
    it('splits monster-style dual damage and scales the secondary die per slot level', () => {
      // Disk Ice Knife ladder: {1:'1d10 plus 1d6'...9:'1d10 plus 9d6'} — the secondary die is
      // re-parsed from the slot formula, overriding the stored damage_dice_secondary ('1d6').
      const iceKnife = disk5e('Ice Knife');
      expect([1, 3, 9].map((lv) => resolveSpellDamageWithTypes(iceKnife, lv))).toEqual([
        { formula: '1d10 plus 1d6', primaryDice: '1d10', primaryType: 'Piercing', secondaryDice: '1d6', secondaryType: 'Cold' },
        { formula: '1d10 plus 3d6', primaryDice: '1d10', primaryType: 'Piercing', secondaryDice: '3d6', secondaryType: 'Cold' },
        { formula: '1d10 plus 9d6', primaryDice: '1d10', primaryType: 'Piercing', secondaryDice: '9d6', secondaryType: 'Cold' },
      ]);

      // Disk Ice Storm: ladder starts at slot 4 — casting below the minimum falls back to the
      // first ladder rung (still dual-dice, still scaled at '4').
      const iceStorm = disk5e('Ice Storm');
      expect(resolveSpellDamageWithTypes(iceStorm, 3)).toEqual({
        formula: '2d8 plus 4d6', primaryDice: '2d8', primaryType: 'Bludgeoning', secondaryDice: '4d6', secondaryType: 'Cold',
      });
    });

    it('uses the slot formula directly when it has no secondary die (synthetic row)', () => {
      // No disk spell has damage_dice_primary plus a single-dice ladder; synthetic shape pin.
      const spell = {
        level: 6,
        damage: {
          damage_dice_primary: '2d6',
          damage_type_primary: 'Fire',
          damage_at_slot_level: { '6': '6d6' },
        },
      };
      const resolved = resolveSpellDamageWithTypes(spell, 6);
      expect(resolved).toMatchObject({ formula: '6d6', primaryDice: '6d6', primaryType: 'Fire' });
      expect(resolved.secondaryDice).toBeUndefined();
      expect(resolved.secondaryType).toBeUndefined();
    });

    it('falls back to legacy formula resolution and upcasts leveled spells by slot', () => {
      // Cantrip (no dice_primary): scales with the spellLevel argument over the char ladder.
      expect(resolveSpellDamageWithTypes(disk5e('Fire Bolt'), 5)).toEqual({
        formula: '2d10', primaryDice: '2d10', primaryType: 'Fire', secondaryDice: null, secondaryType: null,
      });
      // Leveled legacy upcast table — unlike resolveSpellDamageAtLevel, this resolver honors
      // the slot level: Acid Arrow {2:'4d4'...5:'7d4'}.
      const acidArrow = disk5e('Acid Arrow');
      expect([2, 5].map((lv) => resolveSpellDamageWithTypes(acidArrow, lv).formula)).toEqual(['4d4', '7d4']);
      expect(resolveSpellDamageWithTypes(acidArrow, 2).primaryType).toBe('Acid');
      expect(resolveSpellDamageWithTypes(null, 1)).toBeNull();
      expect(resolveSpellDamageWithTypes({ name: 'Shield' }, 1)).toBeNull();
    });
  });

  // S320 — 5e Hellish Rebuke upcast ladder completion (Class-B book-text fix).
  // BOOK (PHB 2014 p.250 / SRD 5.1 p.154 — verified): "At Higher Levels. When you
  // cast this spell using a spell slot of 2nd level or higher, the damage increases
  // by 1d10 for each slot level above 1st." The disk row carried ONLY the base rung
  // {1:'2d10'} — a stamped 2nd-level cast (the S313 Tiefling free-cast shape
  // {level:2, baseLevel:1}, pinned at raceGrantFreeCast.test.js:511) and every slot
  // upcast resolved the first-key fallback (2d10) instead of the book rung. The
  // completed ladder (2d10@1st … 10d10@9th — the 2024 sibling row's shape,
  // 2024/spells.json:7075-7085) rides the EXISTING hub consumption, no fork:
  // resolveCastDamage → resolveSpellDamageWithTypes(spell, spell.level)
  // (execution/index.js:78-79) → resolveLegacyFormula's highest-rung-≤-level pick
  // (spellDamageUtils.js:170-175). NO-NUDGE: the row's level stays 1st (S305
  // Face-2) and the base rung stays '2d10' — the display/no-save lane's first-key
  // read (resolveSpellDamageAtLevel :44) is byte-identical.
  describe('5e Hellish Rebuke — completed upcast ladder (S320)', () => {
    it('the disk row carries the book-true rungs 1-9 (PHB 2014 p.250: 2d10 + 1d10 per slot above 1st)', () => {
      const hr = disk5e('Hellish Rebuke');
      expect(hr.level).toBe(1); // the spell's OWN level stays 1st — the fix is damage-ladder only
      expect(hr.damage.damage_type).toBe('Fire');
      expect(hr.damage.damage_at_slot_level).toStrictEqual({
        '1': '2d10', '2': '3d10', '3': '4d10', '4': '5d10', '5': '6d10',
        '6': '7d10', '7': '8d10', '8': '9d10', '9': '10d10',
      });
    });

    it('the hub resolver rides the ladder at the cast level — base 2d10, 2nd 3d10, 3rd 4d10, 9th 10d10', () => {
      // resolveSpellDamageWithTypes is the hub's bake resolver (execution/index.js:79).
      const hr = disk5e('Hellish Rebuke');
      expect(resolveSpellDamageWithTypes(hr, 1).formula).toBe('2d10');
      expect(resolveSpellDamageWithTypes(hr, 2).formula).toBe('3d10');
      expect(resolveSpellDamageWithTypes(hr, 3).formula).toBe('4d10');
      expect(resolveSpellDamageWithTypes(hr, 9).formula).toBe('10d10');
    });

    it('the S313 stamped shapes resolve their book rungs — Tiefling free cast 3d10, slot upcast 4d10', () => {
      // The free-cast lane stamps {level, baseLevel} — raceGrantFreeCast.test.js:511
      // pins the 5e Tiefling instance at exactly this shape (PHB 2014 p.42 "as a
      // 2nd-level spell"); the upcast twin is :560. The stamp rides the ladder
      // through the hub resolver — the 2024 sibling mechanism pin
      // (raceGrantFreeCast.test.js:604-625) had no 5e rungs to ride until this landed.
      const freeCast = { ...cloneDeep(disk5e('Hellish Rebuke')), level: 2, baseLevel: 1 };
      expect(resolveSpellDamageWithTypes(freeCast, freeCast.level).formula).toBe('3d10');
      const upcast3 = { ...cloneDeep(disk5e('Hellish Rebuke')), level: 3, baseLevel: 1 };
      expect(resolveSpellDamageWithTypes(upcast3, upcast3.level).formula).toBe('4d10');
    });

    it('NO NARROWING: the display/no-save lane still reads the base rung at every character level', () => {
      // resolveSpellDamageAtLevel pins leveled rows to the first (base) key regardless
      // of level — the Acid Arrow precedent above; the completed ladder changes
      // nothing on this lane.
      const hr = disk5e('Hellish Rebuke');
      expect([1, 5, 20].map((lv) => resolveSpellDamageAtLevel(hr, lv))).toEqual(['2d10', '2d10', '2d10']);
    });
  });

  describe('resolveHealExpression', () => {
    it('resolves leveled heals to the base tier with MOD replaced and spaces collapsed, and refuses an unresolvable mod (fixpass#394)', () => {
      // Disk Cure Wounds: {1:'1d8 + MOD'...9:'9d8 + MOD'} — leveled spells take the FIRST key
      // regardless of character level, and byte spacing of the source is normalized.
      const cureWounds = disk5e('Cure Wounds');
      expect(resolveHealExpression(cureWounds, 5, 3)).toBe('1d8+3');
      expect(resolveHealExpression(cureWounds, 20, 3)).toBe('1d8+3');
      expect(resolveHealExpression(disk5e('Healing Word'), 1, 5)).toBe('1d4+5');
      // fixpass#394 (PP159 faces 1+2): an unresolvable mod is now a LOUD refusal,
      // not a surviving literal. null / undefined (the RAW-shape bonus-less
      // ability) / NaN (corrupt ability input) on a MOD-bearing row all return
      // the resolver's declared neutral '' — the roll-lane consumer
      // warMagicSpellHandler `if (!expression)` refuses that loudly — and
      // console.error names the defect. The pre-fix faces were unrollable
      // (parser oracle, the #393 model): the literal '1d8+MOD' and the '1d8+NaN'
      // concat both parse NULL → the silent skip.
      expect(rollExpression('1d8+MOD')).toBeNull(); // the pre-fix literal — unrollable (the defect)
      expect(rollExpression('1d8+NaN')).toBeNull(); // the pre-fix NaN concat — unrollable (the defect)
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(resolveHealExpression(cureWounds, 5, null)).toBe('');
        expect(resolveHealExpression(cureWounds, 5, undefined)).toBe('');
        expect(resolveHealExpression(cureWounds, 5, NaN)).toBe('');
        expect(consoleSpy).toHaveBeenCalledWith(
          expect.stringContaining('spellCastingMod is not a finite number'));
      } finally {
        consoleSpy.mockRestore();
      }
    });

    it('returns empty string for spells without a usable heal_at_slot_level', () => {
      expect(resolveHealExpression(disk5e('Fire Bolt'), 5, 3)).toBe('');
      // A string instead of a tier table, and an empty table, both decline.
      expect(resolveHealExpression({ level: 1, heal_at_slot_level: '1d8' }, 1, 1)).toBe('');
      expect(resolveHealExpression({ level: 1, heal_at_slot_level: {} }, 1, 1)).toBe('');
    });

    it('scales a cantrip heal ladder by player level and substitutes MOD (synthetic row)', () => {
      // Defensive branch: no level-0 heal row exists on disk today.
      const cantrip = { level: 0, heal_at_slot_level: { '0': '1d4 + MOD', '5': '2d4 + MOD' } };
      expect(resolveHealExpression(cantrip, 4, 2)).toBe('1d4+2');
      expect(resolveHealExpression(cantrip, 5, 2)).toBe('2d4+2');
    });

    // fixpass#393 regression (PP158 census face 3) — the roll-lane consumer
    // (warMagicSpellHandler.js:351 → :368 rollExpression, `result?.total || 0`
    // heals NOTHING) feeds this resolver's output straight to the parser: a
    // negative mod built '1d8 + -3' verbatim, the tail strip below collapsed it
    // to '1d8+-3', and parseExpression strips ALL whitespace BEFORE its
    // ([+-]\d+)+ tail match (diceRoller.js:82-87) — '+-' can never match →
    // NULL → the heal silently vanishes. The sign-aware fold emits '1d8 - 3'
    // which the tail strip renders '1d8-3' — rollable, correct arithmetic
    // (RNG page-stubbed 0.5 → d8=5; the #387 probe rides as the contract).
    it('folds a negative modifier sign-aware so the string stays rollable through the real parser', () => {
      const cureWounds = disk5e('Cure Wounds');
      expect(resolveHealExpression(cureWounds, 5, -3)).toBe('1d8-3');
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      try {
        expect(rollExpression('1d8+-3')).toBeNull(); // the pre-fix shape — the defect
        expect(rollExpression('1d8-3')).toEqual({ total: 2, rolls: [5], modifier: -3, formula: '1d8-3' });
      } finally {
        randomSpy.mockRestore();
      }
    });
  });

  // Ledger #7 (SESSION 34, Shape A): the DAMAGE-side MOD fold — the heal-lane
  // resolveHealModToken idiom applied to damage_at_slot_level rows (Flame Blade
  // 2024, Spiritual Weapon 2024+5e author '+ MOD'; BOOK: "plus your
  // spellcasting ability modifier"). The resolver folds the caster's modifier
  // into the resolved formula; the roll-lane wiring is pinned in noSavePath.test.js.
  describe('resolveDamageModToken', () => {
    it('folds a positive modifier into a MOD-bearing damage formula', () => {
      expect(resolveDamageModToken('3d6 + MOD', 3)).toBe('3d6 + 3');
      expect(resolveDamageModToken('1d8 + MOD', 5)).toBe('1d8 + 5');
    });

    it('folds a negative modifier sign-aware so the string stays rollable through the real parser', () => {
      // The #388/#393 idiom: a negative mod consumes the authored '+' and emits
      // ' - N' ('+-' can never match diceRoller's ([+-]\d+)+ tail).
      expect(resolveDamageModToken('1d8 + MOD', -2)).toBe('1d8 - 2');
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      try {
        expect(rollExpression('1d8+-2')).toBeNull(); // the un-folded shape — the defect
        expect(rollExpression('1d8 - 2')).toEqual({ total: 3, rolls: [5], modifier: -2, formula: '1d8 - 2' });
      } finally {
        randomSpy.mockRestore();
      }
    });

    it('MOD-LESS expressions never read the mod — byte-identical, even with a corrupt (non-finite) mod', () => {
      expect(resolveDamageModToken('4d4', 3)).toBe('4d4');
      expect(resolveDamageModToken('4d4', undefined)).toBe('4d4'); // no false refusal
      expect(resolveDamageModToken('8d6 + 5 [Empowered Evocation]', 2)).toBe('8d6 + 5 [Empowered Evocation]');
    });

    it('a MOD-bearing formula with a non-finite mod is the corrupt-data refusal — null (caller refuses loudly)', () => {
      expect(resolveDamageModToken('3d6 + MOD', undefined)).toBeNull();
      expect(resolveDamageModToken('3d6 + MOD', NaN)).toBeNull();
      expect(resolveDamageModToken('1d8 + MOD', '3')).toBeNull(); // string, not a number
    });

    it('falsy expressions pass through unchanged (a no-damage row never reads the mod)', () => {
      expect(resolveDamageModToken(null, 3)).toBeNull();
      expect(resolveDamageModToken('', 3)).toBe('');
    });

    it('the three adjudicated disk rows resolve + fold to the book damage (resolveSpellDamageAtLevel → fold)', () => {
      // BOOK: Flame Blade 2024 '3d6 + spellcasting mod'; Spiritual Weapon
      // (2024 + 5e) '1d8 + spellcasting mod'. The disk rows author '+ MOD';
      // the ladder resolver + fold produce the resolved damage byte.
      const fb2024 = disk2024('Flame Blade');
      const sw2024 = disk2024('Spiritual Weapon');
      const sw5e = disk5e('Spiritual Weapon');
      expect(resolveDamageModToken(resolveSpellDamageAtLevel(fb2024, 5), 3)).toBe('3d6 + 3');
      expect(resolveDamageModToken(resolveSpellDamageAtLevel(sw2024, 5), 3)).toBe('1d8 + 3');
      expect(resolveDamageModToken(resolveSpellDamageAtLevel(sw5e, 5), 4)).toBe('1d8 + 4');
      // absence-guard: no fabricated '+ 3' survives on any of the three rows.
      for (const row of [fb2024, sw2024, sw5e]) {
        for (const formula of Object.values(row.damage.damage_at_slot_level)) {
          expect(formula).not.toMatch(/\+\s*3\b/);
          expect(formula).toContain('+ MOD');
        }
      }
    });

    it('the ledger #7 follow-on census families (Conjure Fey 2024, Mordenkainen\'s Sword 2024) resolve + fold like the three (fixpass #1038)', () => {
      // BOOK (PHB 2024): Conjure Fey — 'Psychic damage equal to 3d12 plus your
      // spellcasting ability modifier' (+1d12 per slot above 6); Mordenkainen's
      // Sword — 'Force damage equal to 4d12 plus your spellcasting ability
      // modifier' (no upcast section). The #1038 census authored '+ MOD' on
      // both ladders (markers-only; the fold is the generic #1028 code).
      const cf2024 = disk2024('Conjure Fey');
      const ms2024 = disk2024("Mordenkainen's Sword");
      expect(resolveDamageModToken(resolveSpellDamageAtLevel(cf2024, 11), 3)).toBe('3d12 + 3');
      expect(resolveDamageModToken(resolveSpellDamageAtLevel(ms2024, 13), 4)).toBe('4d12 + 4');
      // absence-guard: no fabricated flat addend survives on either ladder.
      for (const row of [cf2024, ms2024]) {
        for (const formula of Object.values(row.damage.damage_at_slot_level)) {
          expect(formula).toContain('+ MOD');
          expect(formula).not.toMatch(/\+\s*\d/);
        }
      }
    });
  });

  // Structural seam-coherence pin: the whole resolver family declines an absent
  // spell identically — guard at entry, return each resolver's declared neutral
  // value, never throw on the *_at_slot_level table deref behind it.
  describe('resolver family null-entry posture parity', () => {
    const family = [
      ['resolveSpellDamageAtLevel', resolveSpellDamageAtLevel, ''],
      ['isAutoHitSpell', isAutoHitSpell, false],
      ['isHealOnlySpell', isHealOnlySpell, false],
      ['resolveSpellDamageWithTypes', resolveSpellDamageWithTypes, null],
      ['resolveHealExpression', resolveHealExpression, ''],
    ];
    it.each(family)('%s declines null and undefined without throwing', (_name, resolver, neutral) => {
      expect(resolver(null, 5, 3)).toBe(neutral);
      expect(resolver(undefined, 5, 3)).toBe(neutral);
    });
  });
});
