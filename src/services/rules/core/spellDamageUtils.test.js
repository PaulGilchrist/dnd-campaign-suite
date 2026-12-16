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
import { describe, it, expect } from 'vitest';
import { cloneDeep } from 'lodash';
import {
  resolveSpellDamageAtLevel,
  isAutoHitSpell,
  isHealOnlySpell,
  resolveSpellDamageWithTypes,
  resolveHealExpression,
} from './spellDamageUtils.js';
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

  describe('resolveHealExpression', () => {
    it('resolves leveled heals to the base tier with MOD replaced and spaces collapsed', () => {
      // Disk Cure Wounds: {1:'1d8 + MOD'...9:'9d8 + MOD'} — leveled spells take the FIRST key
      // regardless of character level, and byte spacing of the source is normalized.
      const cureWounds = disk5e('Cure Wounds');
      expect(resolveHealExpression(cureWounds, 5, 3)).toBe('1d8+3');
      expect(resolveHealExpression(cureWounds, 20, 3)).toBe('1d8+3');
      expect(resolveHealExpression(disk5e('Healing Word'), 1, 5)).toBe('1d4+5');
      // No modifier provided: the literal MOD token survives untouched.
      expect(resolveHealExpression(cureWounds, 5, null)).toBe('1d8+MOD');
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
