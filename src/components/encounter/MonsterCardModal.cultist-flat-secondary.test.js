// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0530: Cultist Ritual Sickle flat "plus 1 Necrotic" rider — authored flat_damage_secondary: 1
// rides the MA-0426 autoDamageSecondaryFormula transport as the dice-less constant formula "1" (Necrotic);
// dice-bearing twins (MA-0426/0427) stay byte-identical. CLA-281 constant/crit locks owned upstream
// (diceRoller.test.js:290/:354; ma0747-composite-damage.test.jsx 'MA-0747 composite flat-primary +
// dice-secondary auto-damage' describe; seam: handlePlainDamage.secondaryDamage.test.js 'MA-0530 flat
// constant secondary' describe) — cut here.
// CANONICAL OWNER of the buildSecondaryDamageTransport dice branch + null triple (cited by
// ma0747/ma0962/ma0965/ma0989 headers). ma0889-goblin-boss-advantage-rider.test.js:72-75 carries a
// byte-duplicate of the null-triple it — removal candidate there (this file stays canonical).
// Trimmed 5→3 its (pass 2026-12-24): disk data-lock + flat transport merged (one row, one chain:
// disk shape → transport bytes → chip-name override); the both-empty-string edge dropped as
// MUTATION-INERT (verified: the falsy !secondaryFormula check yields the identical null triple with
// or without the !== '' guards — it kills no mutant), replaced by the mutation-SENSITIVE mixed edge
// (empty-string dice + real flat: dropping the dice guard swallows the flat → null triple instead
// of "3"). No empty-string or dice+flat secondary rows exist on disk — both edges are synthetic-only.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { buildSecondaryDamageTransport } from './MonsterCardModal.jsx';

const cultistRow = JSON.parse(readFileSync(resolve(__dirname, '../../../public/data/monsters.json'), 'utf8'))
    .find(m => m.name === 'Cultist').actions[0];

describe('MA-0530 Cultist Ritual Sickle flat secondary', () => {
    it('disk lock: flat-only Ritual Sickle (no dice secondary, no gate) → transport emits constant "1" Necrotic triple; fallbackName wins for synthesized chips', () => {
        // Row identity lock: actions[0] must stay the Ritual Sickle (never drifts to Multiattack).
        expect(cultistRow.name).toBe('Ritual Sickle');
        expect(cultistRow.attack_bonus).toBe(3);
        expect(cultistRow.damage_dice_primary).toBe('1d4 + 1');
        expect(cultistRow.damage_type_primary).toBe('Slashing');
        // MA-0530 flat-only row class: flat + type authored, NO dice secondary, NO MA-0889 gate.
        expect(cultistRow.flat_damage_secondary).toBe(1);
        expect(cultistRow.damage_type_secondary).toBe('Necrotic');
        expect(cultistRow.damage_dice_secondary).toBeUndefined();
        expect(cultistRow.secondary_condition).toBeUndefined();
        // Dice-less constant formula "1" rides the MA-0426 transport triple.
        expect(buildSecondaryDamageTransport(cultistRow, 'Ritual Sickle')).toEqual({
            autoDamageSecondaryFormula: '1',
            autoDamageSecondaryName: 'Ritual Sickle',
            autoDamageSecondaryDamageType: 'Necrotic',
            secondaryCondition: null,
        });
        // fallbackName wins over the row name for synthesized chips (MA-0427).
        expect(buildSecondaryDamageTransport(cultistRow, 'Chip').autoDamageSecondaryName).toBe('Chip');
    });

    const formulaSelectionCases = [
        {
            desc: 'dice beats flat when a row authors both (MA-0426 twin stays byte-identical)',
            row: { name: 'Smelting Charge', damage_dice_secondary: '3d8', damage_type_secondary: 'Fire', flat_damage_secondary: 5 },
            expected: { autoDamageSecondaryFormula: '3d8', autoDamageSecondaryName: 'Smelting Charge', autoDamageSecondaryDamageType: 'Fire', secondaryCondition: null },
        },
        {
            desc: 'empty-string dice does not swallow a real flat secondary',
            row: { name: 'Club', damage_dice_secondary: '', flat_damage_secondary: 3 },
            expected: { autoDamageSecondaryFormula: '3', autoDamageSecondaryName: 'Club', autoDamageSecondaryDamageType: null, secondaryCondition: null },
        },
    ];
    it.each(formulaSelectionCases)('transport formula selection: $desc', ({ row, expected }) => {
        expect(buildSecondaryDamageTransport(row)).toEqual(expected);
    });

    it('rows without any secondary keep the null triple byte-identical (null-triplet canon)', () => {
        expect(buildSecondaryDamageTransport({ name: 'Claw', damage_dice_primary: '1d6' })).toEqual({ autoDamageSecondaryFormula: null, autoDamageSecondaryName: null, autoDamageSecondaryDamageType: null });
    });
});
