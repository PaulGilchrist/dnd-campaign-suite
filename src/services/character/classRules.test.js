// @maintained-by-ai 2026-12-13
// Trim pass: consolidated near-identical
// fallback/merge tests, pruned redundant disk pins, swapped the Moon L9 pin
// for L7 (only floor(7/3)≠ceil(7/3) detects a ceil mutation), and added the
// missing real-coverage getDruidFeatures lane (the druid UI test mocks it).
// Lane: 5e classRules (this file). Sibling classRules2024.test.js owns the
// 2024 lane (public/data/2024/classes.json — separate disk, verified via
// dataLoader.getDataPath(); classes.json is NOT shared between rulesets, so
// no cross-lane pin reuse; #2015 handoff: 2024 lane pins its own rows).
//
// Production liveness (verified 2026-12-13):
//  - getClass            → rulesFactory.getPlayerStats (re-reads class after build)
//  - getFeatures         → rules-actions.js
//  - getHighestSubclassLevel → spellCalc.js (subclass spellcasting rows)
//  - get*Features        → classFeatures.getClassFeatures FEATURE_GETTERS dispatch
//                          → CharClassFeatures.jsx, trackedResources.js, automation
//
// All class rows below are verbatim public/data/classes.json (5e home path).

import { describe, it, expect, vi } from 'vitest';
import classRules from './classRules.js';
import classes5e from '../../../public/data/classes.json';

const diskClass = (name) => classes5e.find((c) => c.name === name);
const diskLevels = (name) => diskClass(name).class_levels;
const namesIn = (categorized) => [
  ...categorized.actions,
  ...categorized.bonusActions,
  ...categorized.reactions,
  ...categorized.specialActions,
  ...categorized.characterAdvancement,
].map((f) => f.name);

describe('classRules (5e)', () => {
  describe('getClass', () => {
    it('merges disk Wizard with full saving-throw names and null subclass', () => {
      // disk: saving_throws ["INT","WIS"] → mapped via utils.getAbilityLongName
      // (the mapping table itself is covered in src/services/ui/utils.test.js)
      const result = classRules.getClass(classes5e, { class: { name: 'Wizard' } });
      expect(result.name).toBe('Wizard');
      expect(result.saving_throws).toEqual(['Intelligence', 'Wisdom']);
      expect(result.subclass).toBeNull();
      expect(result.subclasses).toBeUndefined();
    });

    it('merges playerSummary base and subclass properties onto disk rows', () => {
      const result = classRules.getClass(
        classes5e,
        { class: { name: 'Wizard', customProperty: 'custom value', subclass: { name: 'Abjuration', customProp: 'x' } } },
      );
      expect(result.customProperty).toBe('custom value');
      expect(result.subclass.name).toBe('Abjuration');
      expect(result.subclass.customProp).toBe('x');
      // disk Abjuration subclass_levels: [2, 6, 10, 14]
      expect(result.subclass.class_levels.map((cl) => cl.level)).toEqual([2, 6, 10, 14]);
    });

    it('returns default class_levels when class is not found', () => {
      expect(classRules.getClass(classes5e, { class: { name: 'NonExistent' } })).toEqual({ class_levels: [] });
    });

    it('throws TypeError when playerSummary.class is null or missing', () => {
      expect(() => classRules.getClass(classes5e, { class: null })).toThrow(TypeError);
      expect(() => classRules.getClass(classes5e, {})).toThrow(TypeError);
    });
  });

  describe('getDruidMaxWildShapeChallengeRating', () => {
    // disk Druid (non-Moon path) class_specific.wild_shape_max_cr verbatim
    it.each([
      [1, 0],
      [2, 0.25],
      [4, 0.5],
      [8, 1],
    ])('reads disk wild_shape_max_cr verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Druid', class_levels: diskLevels('Druid') }, level };
      expect(classRules.getDruidMaxWildShapeChallengeRating(playerStats)).toBe(expected);
    });

    // Circle-of-the-Moon formula override (source: >1 → 1; >5 → floor(level/3)).
    // Keyed on the 5e disk-canonical subclass name "Moon" (public/data/
    // classes.json Druid subclasses are named "Land"/"Moon"; the wizard
    // persists that exact name). L7 pins the floor semantics — ceil(7/3)
    // would give 3, so a ceil mutation fails here (L6 and L9 cannot: 6/3 and
    // 9/3 are whole numbers).
    it.each([
      [1, 0],
      [2, 1],
      [5, 1],
      [6, 2],
      [7, 2],
    ])('applies Moon formula over disk at level %i', (level, expected) => {
      const playerStats = {
        class: { name: 'Druid', subclass: { name: 'Moon' }, class_levels: diskLevels('Druid') },
        level,
      };
      expect(classRules.getDruidMaxWildShapeChallengeRating(playerStats)).toBe(expected);
    });

    it('does NOT consult the 2024 prose name "Circle of the Moon" (no compat dual-reader)', () => {
      // The prose name is the 2024 majors' disk name, consumed via the
      // resolved class.major in classRules2024 — in the 5e lane it honestly
      // falls back to disk CR.
      const playerStats = {
        class: { name: 'Druid', subclass: { name: 'Circle of the Moon' }, class_levels: diskLevels('Druid') },
        level: 4,
      };
      expect(classRules.getDruidMaxWildShapeChallengeRating(playerStats)).toBe(0.5); // disk L4 value, not formula's 1
    });

    it('does NOT consult class.major in the 5e lane (2024-only resolved field)', () => {
      // 5e getClass never attaches a resolved major and nothing persists one;
      // a major-only fixture falls back to disk CR at L10.
      const playerStats = {
        class: { name: 'Druid', major: { name: 'Circle of the Moon' }, class_levels: diskLevels('Druid') },
        level: 10,
      };
      expect(classRules.getDruidMaxWildShapeChallengeRating(playerStats)).toBe(1); // disk L10 value, not formula's 3
    });

    it('returns 0 when class or class_levels is missing', () => {
      expect(classRules.getDruidMaxWildShapeChallengeRating({ class: { name: 'Druid' }, level: 3 })).toBe(0);
      expect(classRules.getDruidMaxWildShapeChallengeRating({})).toBe(0);
    });
  });

  describe('getDruidFeatures', () => {
    // Live lane: FEATURE_GETTERS dispatch (classFeatures.js) → CharClassFeatures.jsx.
    // CharClassFeatures.druid.test.jsx mocks this service, so these pins are the
    // only real coverage of the getter.
    const druidStats = (level, subclass) => ({
      class: { name: 'Druid', subclass, class_levels: diskLevels('Druid') },
      level,
    });

    it('returns the full L2 shape from disk (non-Moon)', () => {
      expect(classRules.getDruidFeatures(druidStats(2))).toEqual({
        maxWildShapeUses: 2,
        maxWildShapeChallengeRating: 0.25,
        beastKnownForms: 0,
        wildShapeLimitations: 'walk only (no swim or fly)',
      });
    });

    it.each([
      [4, 'walk or swim only (no fly)'], // disk L4: swim=true, fly=false
      [8, 'walk, swim, or fly'], // disk L8: fly=true
    ])('maps disk swim/fly flags to wildShapeLimitations at level %i', (level, expected) => {
      expect(classRules.getDruidFeatures(druidStats(level)).wildShapeLimitations).toBe(expected);
    });

    it('returns unlimited uses and the Moon CR override at L20 Archdruid', () => {
      const moon = diskClass('Druid').subclasses.find((s) => s.name === 'Moon');
      const result = classRules.getDruidFeatures(druidStats(20, moon));
      expect(result.maxWildShapeUses).toBe(Infinity); // disk L20: ["Archdruid"] (CLA-013)
      expect(result.maxWildShapeChallengeRating).toBe(6); // Moon formula floor(20/3), not disk 1
    });
  });

  describe('getFeatures', () => {
    it('returns all five category keys and filters class levels beyond player level', () => {
      // disk Fighter L1: ["Fighting Style","Second Wind"]; L2: ["Action Surge"]
      const fighter = diskClass('Fighter');
      const playerStats = { class: { name: 'Fighter', class_levels: fighter.class_levels }, level: 1 };
      const result = classRules.getFeatures(playerStats);
      expect(result).toHaveProperty('actions');
      expect(result).toHaveProperty('bonusActions');
      expect(result).toHaveProperty('reactions');
      expect(result).toHaveProperty('specialActions');
      expect(result).toHaveProperty('characterAdvancement');
      const names = namesIn(result);
      expect(names).toContain('Fighting Style');
      expect(names).not.toContain('Action Surge');
    });

    it('merges subclass features with class features', () => {
      // disk Druid L2: ["Druid Circle","Wild Shape"]; disk Moon L2: ["Circle Forms","Combat Wild Shape"]
      const druid = diskClass('Druid');
      const playerStats = {
        class: { name: 'Druid', class_levels: druid.class_levels, subclass: druid.subclasses.find((s) => s.name === 'Moon') },
        level: 2,
      };
      const names = namesIn(classRules.getFeatures(playerStats));
      expect(names).toContain('Wild Shape');
      expect(names).toContain('Combat Wild Shape');
    });

    it('excludes subclass features when subclass is null', () => {
      const playerStats = {
        class: { name: 'Druid', class_levels: diskLevels('Druid').filter((cl) => cl.level <= 2), subclass: null },
        level: 2,
      };
      const names = namesIn(classRules.getFeatures(playerStats));
      expect(names).toContain('Wild Shape');
      expect(names).not.toContain('Combat Wild Shape');
    });
  });

  describe('getHighestSubclassLevel', () => {
    // disk Wizard/Abjuration subclass_levels: [2, 6, 10, 14]
    const abjurationStats = (level) => ({
      class: { name: 'Wizard', subclass: diskClass('Wizard').subclasses.find((s) => s.name === 'Abjuration') },
      level,
    });

    it.each([
      [7, 6], // highest row below player level
      [10, 10], // exact row hit
    ])('returns the highest disk subclass row <= player level %i (row level %i)', (level, expected) => {
      expect(classRules.getHighestSubclassLevel(abjurationStats(level)).level).toBe(expected);
    });

    it('returns 0 when player level is below the first subclass level', () => {
      expect(classRules.getHighestSubclassLevel(abjurationStats(1))).toBe(0);
    });

    it('returns 0 when subclass or its class_levels is missing', () => {
      expect(classRules.getHighestSubclassLevel({ class: { name: 'Wizard', subclass: { name: 'Abjuration' } }, level: 5 })).toBe(0);
      expect(classRules.getHighestSubclassLevel({ class: { name: 'Wizard' }, level: 5 })).toBe(0);
    });
  });

  describe('getRogueSneakAttack', () => {
    // disk Rogue sneak_attack verbatim (first/middle/last of the 1d6→10d6 progression)
    it.each([
      [1, { dice_count: 1, dice_value: 6 }],
      [5, { dice_count: 3, dice_value: 6 }],
      [20, { dice_count: 10, dice_value: 6 }],
    ])('reads disk sneak_attack verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Rogue', class_levels: diskLevels('Rogue') }, level };
      expect(classRules.getRogueSneakAttack(playerStats)).toEqual(expected);
    });

    it('returns default {0,6} when class or sneak_attack data is missing', () => {
      expect(classRules.getRogueSneakAttack({ class: { name: 'Rogue', class_levels: [{ level: 5, class_specific: {} }] }, level: 5 }))
        .toEqual({ dice_count: 0, dice_value: 6 });
      expect(classRules.getRogueSneakAttack({})).toEqual({ dice_count: 0, dice_value: 6 });
    });
  });

  describe('getClericFeatures', () => {
    // disk Cleric class_specific verbatim
    it.each([
      [5, { maxChannelDivinity: 1, destroyUndeadCR: 0.5 }],
      [6, { maxChannelDivinity: 2, destroyUndeadCR: 0.5 }],
      [18, { maxChannelDivinity: 3, destroyUndeadCR: 4 }],
    ])('reads disk channel/divinity verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Cleric', class_levels: diskLevels('Cleric') }, level };
      expect(classRules.getClericFeatures(playerStats)).toEqual(expected);
    });

    it('maps disk destroy_undead_cr 0 to null (|| coercion)', () => {
      // disk Cleric L2: {channel_divinity_charges:1, destroy_undead_cr:0}
      const playerStats = { class: { name: 'Cleric', class_levels: diskLevels('Cleric') }, level: 2 };
      expect(classRules.getClericFeatures(playerStats)).toEqual({ maxChannelDivinity: 1, destroyUndeadCR: null });
    });

    it('returns defaults when class is missing', () => {
      expect(classRules.getClericFeatures({})).toEqual({ maxChannelDivinity: 0, destroyUndeadCR: null });
    });
  });

  describe('getPaladinFeatures', () => {
    // Disk Paladin class_specific authors channel_divinity_charges per level
    // (bug-fix 2026-12-15, owner ruling "fix data"): L1-2 = 0 (Sacred Oath
    // grants CD at L3), L3-20 = 1 — the L3 feature text ("You must then finish
    // a short or long rest to use your Channel Divinity again") carries NO
    // upgrade text at any level, so the 5e count is flat 1. The Cleric idiom's
    // 1/2/3 ladder is Cleric-text-driven ("twice between rests" @L6,
    // "three times" @L18) and does not transfer to the Paladin row.
    it.each([
      [1, 0],
      [2, 0],
      [3, 1],
      [20, 1],
    ])('maxChannelDivinity reads the authored disk ladder at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Paladin', class_levels: diskLevels('Paladin') }, level };
      expect(classRules.getPaladinFeatures(playerStats).maxChannelDivinity).toBe(expected);
    });
    it('reads disk rows: L5 aura_range 0 → null with extraAttacks 1; L6 aura 10 verbatim', () => {
      const stats = (level) => ({ class: { name: 'Paladin', class_levels: diskLevels('Paladin') }, level });
      expect(classRules.getPaladinFeatures(stats(5))).toEqual({ maxChannelDivinity: 1, auraRange: null, extraAttacks: 1 });
      expect(classRules.getPaladinFeatures(stats(6)).auraRange).toBe(10);
    });

    it('returns 0 extraAttacks at level 4 (threshold boundary)', () => {
      expect(classRules.getPaladinFeatures({ class: { name: 'Paladin' }, level: 4 }).extraAttacks).toBe(0);
    });

    it('returns defaults when class is missing', () => {
      expect(classRules.getPaladinFeatures({})).toEqual({ maxChannelDivinity: 0, auraRange: null, extraAttacks: 0 });
    });
  });

  describe('getSorcererFeatures', () => {
    it('reads disk L1 row: empty creating_spell_slots → []', () => {
      const playerStats = { class: { name: 'Sorcerer', class_levels: diskLevels('Sorcerer') }, level: 1 };
      expect(classRules.getSorcererFeatures(playerStats)).toEqual({ maxSorceryPoints: 0, metamagicKnown: 0, maxInnateSorcery: 0, creatingSpellSlotCosts: [] });
    });

    it('maps disk L6 creating_spell_slots to costs verbatim', () => {
      const playerStats = { class: { name: 'Sorcerer', class_levels: diskLevels('Sorcerer') }, level: 6 };
      const result = classRules.getSorcererFeatures(playerStats);
      expect(result.maxSorceryPoints).toBe(6);
      expect(result.metamagicKnown).toBe(2);
      expect(result.creatingSpellSlotCosts).toEqual([2, 3, 5, 6, 7]);
    });

    it('returns defaults when class is missing', () => {
      expect(classRules.getSorcererFeatures({})).toEqual({ maxSorceryPoints: 0, metamagicKnown: 0, maxInnateSorcery: 0, creatingSpellSlotCosts: [] });
    });
  });

  describe('getWarlockFeatures', () => {
    // disk Warlock class_specific verbatim. L11 pins the first arcanum row and
    // the hasArcanum boundary (>10); L17 pins all four arcanum fields.
    it.each([
      [11, { invocationsKnown: 5, hasArcanum: true, arcanumLevels: { level6: 1, level7: 0, level8: 0, level9: 0 } }],
      [17, { invocationsKnown: 7, hasArcanum: true, arcanumLevels: { level6: 1, level7: 1, level8: 1, level9: 1 } }],
    ])('reads disk arcanum/invocations verbatim at level %i', (level, expected) => {
      const playerStats = { class: { name: 'Warlock', class_levels: diskLevels('Warlock') }, level };
      const { invocationsKnown, hasArcanum, arcanumLevels } = classRules.getWarlockFeatures(playerStats);
      expect({ invocationsKnown, hasArcanum, arcanumLevels }).toEqual(expected);
    });

    it('forces all-zero arcanumLevels at level 10 (hasArcanum boundary)', () => {
      const playerStats = { class: { name: 'Warlock', class_levels: diskLevels('Warlock') }, level: 10 };
      expect(classRules.getWarlockFeatures(playerStats)).toMatchObject({ invocationsKnown: 5, hasArcanum: false, arcanumLevels: { level6: 0, level7: 0, level8: 0, level9: 0 } });
    });

    it('passes through runtime arcanums/pactBoon/invocations from playerSummary-derived class', () => {
      const playerStats = {
        class: {
          name: 'Warlock',
          arcanums: [{ name: 'Foresight', level: 9 }],
          pactBoon: { name: 'Tome' },
          invocations: [{ name: 'Eldritch Sight' }],
          class_levels: diskLevels('Warlock'),
        },
        level: 13,
      };
      const result = classRules.getWarlockFeatures(playerStats);
      expect(result.arcanums).toEqual([{ name: 'Foresight', level: 9 }]);
      expect(result.pactBoon).toEqual({ name: 'Tome' });
      expect(result.invocations).toEqual([{ name: 'Eldritch Sight' }]);
    });

    it('returns defaults when class is missing', () => {
      expect(classRules.getWarlockFeatures({})).toEqual({
        invocationsKnown: 0,
        hasArcanum: false,
        arcanumLevels: { level6: 0, level7: 0, level8: 0, level9: 0 },
        arcanums: [],
        pactBoon: null,
        invocations: [],
      });
    });
  });

  describe('getWizardFeatures', () => {
    it('reads disk L4 arcane_recovery_levels verbatim (2)', () => {
      const playerStats = { class: { name: 'Wizard', class_levels: diskLevels('Wizard') }, level: 4 };
      expect(classRules.getWizardFeatures(playerStats)).toEqual({
        arcaneRecoveryLevels: 2,
        arcaneWard: false,
        arcaneWardMax: 0,
        showWizardFeatures: true,
      });
    });

    it('computes arcaneWardMax as 2*level + INT mod for arcane_ward passive', () => {
      const playerStats = {
        class: { name: 'Wizard', subclass: { name: 'Abjuration' }, class_levels: diskLevels('Wizard') },
        level: 7,
        abilities: [{ name: 'Intelligence', bonus: 5 }],
        automation: { passives: [{ type: 'arcane_ward' }] },
      };
      const result = classRules.getWizardFeatures(playerStats);
      expect(result.arcaneWard).toBe(true);
      expect(result.arcaneWardMax).toBe(19); // 2*7 + 5
    });

    it('accepts passive_rule/effect=arcane_ward shape and defaults INT to 0', () => {
      const playerStats = {
        class: { name: 'Wizard', subclass: { name: 'Abjuration' }, class_levels: diskLevels('Wizard') },
        level: 4,
        abilities: [{ name: 'Strength', bonus: 3 }],
        automation: { passives: [{ type: 'passive_rule', effect: 'arcane_ward' }] },
      };
      const result = classRules.getWizardFeatures(playerStats);
      expect(result.arcaneWard).toBe(true);
      expect(result.arcaneWardMax).toBe(8); // 2*4 + 0
    });

    it('returns arcaneWard false when automation passives is missing', () => {
      const playerStats = { class: { name: 'Wizard' }, level: 4, abilities: [{ name: 'Intelligence', bonus: 3 }] };
      const result = classRules.getWizardFeatures(playerStats);
      expect(result.arcaneWard).toBe(false);
      expect(result.arcaneWardMax).toBe(0);
    });
  });

  describe('getMonkFeatures', () => {
    // Live lane: FEATURE_GETTERS dispatch (classFeatures.js:12) →
    // CharClassFeatures.jsx renders the die/focus/movement lines.
    // Fixed 2026-12-14 (run2#3498): the getter previously hardcoded
    // {martialArtsDie: 4, ...} ignoring the disk — an L11 Monk rendered
    // "Martial Arts Die: d4" where the disk row says d8. Disk Monk rows
    // verbatim (public/data/classes.json class_specific): martial_arts
    // {dice_count: 1, dice_value} ladder d4 L1-4 / d6 L5-10 / d8 L11-16 /
    // d10 L17-20; ki_points; unarmored_movement bands 0/10/15/20/25/30.
    // The it.each rows pin every ladder seam (die steps 5/11/17, movement
    // steps 2/6/10/14/18); L11 is the named regression face.
    const monkStats = (level) => ({
      class: { name: 'Monk', class_levels: diskLevels('Monk') },
      level,
    });

    it.each([
      [1, { martialArtsDie: 4, unarmoredMovementIncrease: 0, maxFocusPoints: 0 }],
      [2, { martialArtsDie: 4, unarmoredMovementIncrease: 10, maxFocusPoints: 2 }],
      [5, { martialArtsDie: 6, unarmoredMovementIncrease: 10, maxFocusPoints: 5 }], // first die step
      [6, { martialArtsDie: 6, unarmoredMovementIncrease: 15, maxFocusPoints: 6 }], // first movement step
      [10, { martialArtsDie: 6, unarmoredMovementIncrease: 20, maxFocusPoints: 10 }],
      [11, { martialArtsDie: 8, unarmoredMovementIncrease: 20, maxFocusPoints: 11 }], // run2#3498 face
      [14, { martialArtsDie: 8, unarmoredMovementIncrease: 25, maxFocusPoints: 14 }],
      [17, { martialArtsDie: 10, unarmoredMovementIncrease: 25, maxFocusPoints: 17 }], // final die step
      [18, { martialArtsDie: 10, unarmoredMovementIncrease: 30, maxFocusPoints: 18 }],
      [20, { martialArtsDie: 10, unarmoredMovementIncrease: 30, maxFocusPoints: 20 }],
    ])('reads disk Monk row verbatim at level %i', (level, expected) => {
      // wisdomBonus: no 5e disk key exists — honest 0 on every level
      expect(classRules.getMonkFeatures(monkStats(level))).toEqual({ ...expected, wisdomBonus: 0 });
    });

    // fixpass#947 (F14, Class A/C — family completion of #935 THEME 1.3 —
    // FLIPPED): the `|| 0` die fabrication is DELETED — contract-identical to
    // the 2024 twin's validate-first refusal (classRules2024.test.js
    // getMartialArtsDie). The 5e disk authors dice_value on every Monk row
    // (20/20 census 2026-12-21 — the default was dead via disk), but an absent
    // row or an absent/corrupt dice_value is a data defect: null + one loud
    // console.error per call. The movement/focus `|| 0` faces stay (honest
    // floors, not ruled — #935).
    it('validate-first refusal: an absent row or an absent/corrupt dice_value returns null + a loud console.error (the || 0 die default is DELETED)', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      // no class_levels at all
      expect(classRules.getMonkFeatures({ class: { name: 'Monk' }, level: 5 })).toEqual({
        martialArtsDie: null,
        unarmoredMovementIncrease: 0,
        maxFocusPoints: 0,
        wisdomBonus: 0,
      });
      // no class at all
      expect(classRules.getMonkFeatures({})).toEqual({
        martialArtsDie: null,
        unarmoredMovementIncrease: 0,
        maxFocusPoints: 0,
        wisdomBonus: 0,
      });
      // no level match (L10 row vs a level-5 character)
      expect(classRules.getMonkFeatures({ class: { class_levels: [{ level: 10, class_specific: { martial_arts: { dice_count: 1, dice_value: 6 } } }] }, level: 5 }).martialArtsDie).toBeNull();
      // corrupt 0-byte die (no d0 exists in RAW)
      expect(classRules.getMonkFeatures({ class: { class_levels: [{ level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 0 } } }] }, level: 5 }).martialArtsDie).toBeNull();
      // corrupt non-numeric die
      expect(classRules.getMonkFeatures({ class: { class_levels: [{ level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 'abc' } } }] }, level: 5 }).martialArtsDie).toBeNull();
      expect(errSpy).toHaveBeenCalledTimes(5);
      errSpy.mockRestore();
    });

    // fixpass#1006 (ledger #10, Theme-1 die family — #953 finding 3): the
    // finite-and-positive contract ADMITTED FRACTIONAL dice (dice_value: 1.5 →
    // '1d1.5' junk vocabulary). Number.isInteger subsumes isFinite — a
    // fractional face is refused here too (null + loud console.error, zero
    // fabrication). The integer path stays byte-identical.
    it('fixpass#1006: a FRACTIONAL dice_value (1.5) is refused — null + loud console.error, the 1d1.5 vocabulary is dead', () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(classRules.getMonkFeatures({ class: { class_levels: [{ level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 1.5 } } }] }, level: 5 }).martialArtsDie).toBeNull();
      expect(errSpy).toHaveBeenCalledTimes(1);
      expect(String(errSpy.mock.calls[0][0])).toContain('refusing to fabricate a Martial Arts die');
      errSpy.mockRestore();
    });

    it('fixpass#1006: the integer path is unchanged — dice_value: 6 still resolves to 6', () => {
      expect(classRules.getMonkFeatures({ class: { class_levels: [{ level: 5, class_specific: { martial_arts: { dice_count: 1, dice_value: 6 } } }] }, level: 5 }).martialArtsDie).toBe(6);
    });
  });

  describe('getRangerFeatures', () => {
    it.each([
      [4, 0],
      [5, 1],
    ])('extraAttacks %i at level %i (>4 threshold)', (level, expected) => {
      expect(classRules.getRangerFeatures({ class: { name: 'Ranger' }, level }).extraAttacks).toBe(expected);
    });

    it('returns hardcoded favoredEnemies 0 and defaults when class is missing', () => {
      expect(classRules.getRangerFeatures({})).toEqual({ favoredEnemies: 0, extraAttacks: 0 });
    });
  });

  describe('getRogueFeatures', () => {
    it('delegates sneak attack to disk L5 row and passes through runtime expertise', () => {
      const playerStats = {
        class: { name: 'Rogue', class_levels: diskLevels('Rogue') },
        level: 5,
        expertise: ['Stealth'],
      };
      const result = classRules.getRogueFeatures(playerStats);
      expect(result.sneakAttack).toEqual({ dice_count: 3, dice_value: 6 });
      expect(result.expertise).toEqual(['Stealth']);
    });

    it('returns empty expertise and default sneak attack when class is missing', () => {
      expect(classRules.getRogueFeatures({})).toEqual({ sneakAttack: { dice_count: 0, dice_value: 6 }, expertise: [] });
    });
  });

  describe('getBardFeatures', () => {
    it('reads disk bard dice verbatim (numeric, not strings)', () => {
      // disk Bard L1: {bardic 6, song 0, ms5 0} — ?? keeps 0 (not null)
      const l1 = { class: { name: 'Bard', class_levels: diskLevels('Bard') }, level: 1 };
      expect(classRules.getBardFeatures(l1)).toMatchObject({ bardicDie: 6, songOfRestDie: 0 });
      // disk Bard L10: {bardic 10, song 8, ms5 2}
      const l10 = { class: { name: 'Bard', class_levels: diskLevels('Bard') }, level: 10 };
      expect(classRules.getBardFeatures(l10)).toMatchObject({ bardicDie: 10, songOfRestDie: 8, magicalSecrets: 2 });
    });

    it('reads disk Lore subclass row verbatim: 3 magical secrets at level 6', () => {
      const bard = diskClass('Bard');
      const playerStats = {
        class: { name: 'Bard', subclass: bard.subclasses.find((s) => s.name === 'Lore'), class_levels: bard.class_levels },
        level: 6,
      };
      const result = classRules.getBardFeatures(playerStats);
      expect(result.bardicDie).toBe(8); // disk L6
      expect(result.subclassMagicalSecrets).toBe(3); // disk Lore L6: additional_magical_secrets_max_lvl 3
    });

    it('returns 0 subclassMagicalSecrets for non-Lore subclass or Lore at level <= 2', () => {
      const bard = diskClass('Bard');
      const at = (subclass, level) => ({ class: { name: 'Bard', subclass, class_levels: bard.class_levels }, level });
      expect(classRules.getBardFeatures(at(bard.subclasses.find((s) => s.name === 'Valor'), 6)).subclassMagicalSecrets).toBe(0);
      expect(classRules.getBardFeatures(at(bard.subclasses.find((s) => s.name === 'Lore'), 2)).subclassMagicalSecrets).toBe(0);
    });

    it('returns defaults when class is missing', () => {
      expect(classRules.getBardFeatures({})).toEqual({ bardicDie: 0, songOfRestDie: null, magicalSecrets: null, subclassMagicalSecrets: 0 });
    });
  });
});
