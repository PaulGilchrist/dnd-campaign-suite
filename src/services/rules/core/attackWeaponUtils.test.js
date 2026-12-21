// @maintained-by-ai 2026-10-24
// attackWeaponUtils BODY lane (fix#362, ledger :1253 rec #1234): byte-pins for
// the pure helpers previously covered only transitively through the
// attackCalc builders — parseDamageDice (:34-39), pickHighestDamageWeapon
// (:67-81, strict > keeps FIRST on ties), buildFallbackUnarmedAttacks
// (:108-125, sign split + TWF twin + Blessed Warrior +2). fixpass#961
// (hygiene batch 6) added the FOURTH canonical face: applyMartialArtsDie —
// the byte-identical 5e/2024 twins converged here (direct pins below; the
// lane-level swap behavior stays pinned through getAttacks in
// attackCalc-5e-martial-arts.test.js + attackCalc2024.cla225-martial-arts-
// gate.test.js, whose caller-side guards F15/F17 and F14 are untouched).
import { describe, it, expect } from 'vitest';
import { parseDamageDice, pickHighestDamageWeapon, buildFallbackUnarmedAttacks, applyMartialArtsDie } from './attackWeaponUtils.js';

const EQUIPMENT = [
    { name: 'Dagger', damage: { damage_dice: '1d4' } },
    { name: 'Longsword', damage: { damage_dice: '1d8' } },
    { name: 'Greataxe', damage: { damage_dice: '1d12' } },
];

describe('parseDamageDice', () => {
    it.each([
        ['1d8', 4.5],
        ['2d6', 7],
        ['1d12', 6.5],
        ['2d6 + 3', 7],
        ['bludgeoning', 0],
        [null, 0],
    ])('%s -> %s', (input, avg) => expect(parseDamageDice(input)).toBe(avg));
});

describe('pickHighestDamageWeapon', () => {
    it('resolves magic prefixes, skips unresolvable names, picks the true highest average', () => {
        const best = pickHighestDamageWeapon(EQUIPMENT, ['+1 Dagger', 'Mithral Longsword', 'Greataxe']);
        expect(best).toMatchObject({ name: 'Greataxe', baseName: 'Greataxe' });
    });

    it('returns null when nothing resolves and keeps the FIRST entry on ties (strict >)', () => {
        expect(pickHighestDamageWeapon(EQUIPMENT, ['Mithral Blade'])).toBeNull();
        expect(pickHighestDamageWeapon(EQUIPMENT, ['Longsword', '+1 Longsword']).name).toBe('Longsword');
    });
});

describe('buildFallbackUnarmedAttacks', () => {
    it('positive STR: signed damage string, prof-inclusive hit bonus, single Action attack', () => {
        const attacks = buildFallbackUnarmedAttacks(2, 3, false, false);
        expect(attacks).toHaveLength(1);
        expect(attacks[0]).toMatchObject({
            name: 'Unarmed Strike', damage: '1d4+2', damageType: 'Bludgeoning',
            hitBonus: 5, range: 5, weaponType: 'unarmed', type: 'Action',
        });
        expect(attacks[0].hitBonusFormula).toBe('To Hit Bonus Formula = Strength Bonus (2) + Proficiency (3)');
    });

    it('negative STR sign split, Blessed Warrior +2 in the bonus, TWF pushes the Bonus-Action twin', () => {
        const attacks = buildFallbackUnarmedAttacks(-1, 2, true, true);
        expect(attacks.map(a => a.type)).toEqual(['Action', 'Bonus Action']);
        expect(attacks[0].damage).toBe('1d4-1');
        expect(attacks[0].hitBonus).toBe(3);
        expect(attacks[0].hitBonusFormula).toContain('+ Blessed Warrior (2)');
        expect(attacks[1].damage).toBe(attacks[0].damage);
    });
});

describe('applyMartialArtsDie', () => {
    it('swaps the leading dice run of a Monk-property row in damage AND formula', () => {
        const attacks = [{
            weaponType: 'melee', properties: ['Monk', 'Finesse', 'Light'],
            damage: '1d6+3', damageFormula: 'Damage Formula = Longsword (1d6) + Dexterity Bonus (3)',
        }];
        applyMartialArtsDie(attacks, '1d8');
        expect(attacks[0].damage).toBe('1d8+3');
        expect(attacks[0].damageFormula).toBe('Damage Formula = Longsword (1d8) + Dexterity Bonus (3)');
    });

    it('replaces a multi-die leading run whole (2d6 -> diceStr, +4 tail kept)', () => {
        const attacks = [{
            weaponType: 'melee', properties: ['Monk'],
            damage: '2d6+4', damageFormula: 'Damage Formula = Quarterstaff (2d6) + Strength Bonus (4)',
        }];
        applyMartialArtsDie(attacks, '1d10');
        expect(attacks[0].damage).toBe('1d10+4');
        expect(attacks[0].damageFormula).toBe('Damage Formula = Quarterstaff (1d10) + Strength Bonus (4)');
    });

    it('skips unarmed rows, non-Monk rows, rows without a leading dice run, and rows with no properties', () => {
        const attacks = [
            { weaponType: 'unarmed', properties: ['Monk'], damage: '1d4+2', damageFormula: 'Unarmed (1d4)' },
            { weaponType: 'melee', properties: ['Finesse', 'Light'], damage: '1d8+3', damageFormula: 'Dagger (1d8)' },
            { weaponType: 'melee', properties: ['Monk'], damage: 'bludgeoning', damageFormula: 'no dice here' },
            { weaponType: 'melee', properties: undefined, damage: '1d6', damageFormula: 'x (1d6)' },
            { weaponType: 'melee', damage: '1d6+3', damageFormula: 'y (1d6)' },
        ];
        applyMartialArtsDie(attacks, '1d8');
        expect(attacks.map(a => a.damage)).toEqual(['1d4+2', '1d8+3', 'bludgeoning', '1d6', '1d6+3']);
    });

    it('matches the Monk property case-insensitively and swaps only the monk rows of a mixed board', () => {
        const attacks = [
            { weaponType: 'melee', properties: ['monk'], damage: '1d6', damageFormula: 'a (1d6)' },
            { weaponType: 'melee', properties: ['Monk'], damage: '1d6+2', damageFormula: 'b (1d6) + 2' },
        ];
        applyMartialArtsDie(attacks, '1d10');
        expect(attacks[0].damage).toBe('1d10');
        expect(attacks[0].damageFormula).toBe('a (1d10)');
        expect(attacks[1].damage).toBe('1d10+2');
        expect(attacks[1].damageFormula).toBe('b (1d10) + 2');
    });
});
