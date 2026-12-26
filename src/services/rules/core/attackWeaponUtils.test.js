// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// attackWeaponUtils BODY lane — direct unit pins for the pure helpers whose
// UNIQUE contracts the attackCalc lane tests cannot reach:
// - parseDamageDice: average arithmetic + junk/missing shapes (no lane test
//   feeds a non-dice or null value through pickHighestDamageWeapon).
// - pickHighestDamageWeapon: magic-prefix resolution, unresolvable-name
//   skip, strict-> tie rule (keeps FIRST), null return.
// - applyMartialArtsDie: the formula's leading dice run swapped IN PLACE
//   byte-exact (the lane pins only toContain), the multi-die leading run
//   replaced WHOLE (disk has no multi-die monk weapon — lane-unreachable),
//   the skip guards (unarmed / non-Monk / no dice run / missing properties)
//   and the case-insensitive 'monk' match (must agree with the gate's
//   weaponHasMonk, which also lowercases). Capital-'Monk' swapping itself
//   is pinned lane-wide by attackCalc-5e-martial-arts.test.js +
//   attackCalc2024.cla225-martial-arts-gate.test.js — not duplicated here.
// buildFallbackUnarmedAttacks is NOT pinned here: its whole surface (sign
// split, Blessed Warrior +2, TWF twin, formula bytes) is byte-pinned
// through BOTH rulesets' real caller lanes — attackCalc-5e-fallback-guard
// .test.js + attackCalc.test.js (5e) and attackCalc2024-edge-cases /
// -class-features.test.js (2024) — the strongest location (test-maintain
// 2026-12-24 duplicate removal).
import { describe, it, expect } from 'vitest';
import { parseDamageDice, pickHighestDamageWeapon, applyMartialArtsDie } from './attackWeaponUtils.js';

const EQUIPMENT = [
    { name: 'Dagger', damage: { damage_dice: '1d4' } },
    { name: 'Longsword', damage: { damage_dice: '1d8' } },
    { name: 'Greataxe', damage: { damage_dice: '1d12' } },
];

describe('parseDamageDice', () => {
    it.each([
        ['1d8', 4.5],        // single die, fractional average
        ['2d6 + 3', 7],      // multi-die; unanchored match, trailing modifier ignored
        ['bludgeoning', 0],  // non-dice string → no-match guard
        [null, 0],           // String() coercion survives a missing value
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

describe('applyMartialArtsDie', () => {
    it.each([
        {
            label: 'single-die run with a tail',
            diceStr: '1d8',
            damage: '1d6+3',
            damageFormula: 'Damage Formula = Longsword (1d6) + Dexterity Bonus (3)',
            expectedDamage: '1d8+3',
            expectedFormula: 'Damage Formula = Longsword (1d8) + Dexterity Bonus (3)',
        },
        {
            label: 'multi-die leading run replaced WHOLE (2d6, +4 tail kept)',
            diceStr: '1d10',
            damage: '2d6+4',
            damageFormula: 'Damage Formula = Quarterstaff (2d6) + Strength Bonus (4)',
            expectedDamage: '1d10+4',
            expectedFormula: 'Damage Formula = Quarterstaff (1d10) + Strength Bonus (4)',
        },
    ])('swaps the leading dice run in damage AND formula — $label', ({ diceStr, damage, damageFormula, expectedDamage, expectedFormula }) => {
        const attacks = [{ weaponType: 'melee', properties: ['Monk'], damage, damageFormula }];
        applyMartialArtsDie(attacks, diceStr);
        expect(attacks[0].damage).toBe(expectedDamage);
        expect(attacks[0].damageFormula).toBe(expectedFormula);
    });

    it('touches ONLY rows with a leading dice run and the Monk property (case-insensitive)', () => {
        const attacks = [
            // — must stay untouched —
            { weaponType: 'unarmed', properties: ['Monk'], damage: '1d4+2', damageFormula: 'Unarmed (1d4)' },          // unarmed rows already carry the MA die
            { weaponType: 'melee', properties: ['Finesse', 'Light'], damage: '1d8+3', damageFormula: 'Dagger (1d8)' }, // no Monk property
            { weaponType: 'melee', properties: ['Monk'], damage: 'bludgeoning', damageFormula: 'no dice here' },       // no leading dice run
            { weaponType: 'melee', properties: undefined, damage: '1d6', damageFormula: 'x (1d6)' },                   // properties guard (|| [])
            { weaponType: 'melee', damage: '1d6+3', damageFormula: 'y (1d6)' },                                        // no properties key at all
            // — the one eligible row: lowercase 'monk' still matches —
            { weaponType: 'melee', properties: ['monk'], damage: '1d6+2', damageFormula: 'a (1d6) + 2' },
        ];
        applyMartialArtsDie(attacks, '1d10');
        expect(attacks.map(a => a.damage)).toEqual(['1d4+2', '1d8+3', 'bludgeoning', '1d6', '1d6+3', '1d10+2']);
        expect(attacks[5].damageFormula).toBe('a (1d10) + 2');
    });
});