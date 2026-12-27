// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 20:02:33
// MA-1878/MA-1436 PRODUCER honesty: saveVariantTransportStamp (via
// buildAbilitySaveRollContext) ferries the GM-picked save variant onto the
// inline block-save context without laundering broken bytes. Real disk rows,
// zero mocks except the console.error spy. Pinned here:
//   • disk-verbatim: te-bearing / conditions-only / both-bearing variants
//     stamp every authored byte; absent te → null and absent conditions → []
//     are the ONLY normalizations; rounds passes through untouched.
//   • chooserless rows (no saveVariant) stamp null — monster-staging
//     transports (sleep/paralysis/weakening/petrify) stay byte-inert.
//   • a non-finite or absent rounds byte is a PRODUCER BUG (all disk variants
//     author a finite rounds): loud console.error + throw, never a lenient
//     stamp into transport. Infinity is the discriminating row — the retired
//     `?? null` laundering would have passed it straight through.
// Coverage NOT duplicated here: chooser parse gate
// (MonsterCardHelpers.save-variant-chooser.test.js), chooser modal UI
// (SaveVariantChooserModal.test.jsx), shape lane
// (MonsterCardModal.save-variant-shape.test.jsx), consumer
// saveProcessing.grantSaveVariantClause
// (saveProcessing.ma1878-demogorgon-gaze.test.js).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildAbilitySaveRollContext } from './MonsterCardModal.jsx';
import monstersData from '../../../public/data/monsters.json';

const GAZE = monstersData.find(m => m.index === 'demogorgon').actions.find(a => a.name === 'Gaze');
const FEY = monstersData.find(m => m.index === 'satyr-revelmaster').actions.find(a => a.name === 'Fey Melody');
const byKey = Object.fromEntries(GAZE.variants.map(v => [v.key, v]));
const feyByKey = Object.fromEntries(FEY.variants.map(v => [v.key, v]));

const getDamageTypesForAction = () => ['Piercing'];

function stampOf(saveVariant) {
    return buildAbilitySaveRollContext({
        monsterName: 'Demogorgon 1',
        target: { name: 'Bandit 1', type: 'npc' },
        spellName: null,
        action: GAZE,
        saveType: 'Wisdom',
        dcSuccess: 'none',
        saveDamageFormula: null,
        saveConditions: [],
        usesGate: null,
        prerequisite: null,
        getDamageTypesForAction,
        saveVariant,
    }).saveVariant;
}

let consoleSpy;
afterEach(() => {
    if (consoleSpy) consoleSpy.mockRestore();
    consoleSpy = undefined;
});

describe('saveVariantTransportStamp producer honesty', () => {
    it('disk-verbatim legs: te-bearing, conditions-only and both-bearing variants stamp EVERY authored byte honestly (null te / [] conditions stay normalization, rounds passes through)', () => {
        expect(stampOf(byKey.beguiling)).toEqual({
            key: 'beguiling', label: byKey.beguiling.label, te: null, conditions: ['stunned'], rounds: 2,
        });
        expect(stampOf(byKey.confusing)).toEqual({
            key: 'confusing', label: byKey.confusing.label, te: 'confusion', conditions: [], rounds: 2,
        });
        expect(stampOf(feyByKey.charming)).toEqual({
            key: 'charming', label: feyByKey.charming.label, te: null,
            conditions: ['charmed', 'incapacitated'], rounds: 10,
        });
    });

    it('chooserless rows stay byte-inert: no saveVariant → the stamp is null (monster-staging transports untouched)', () => {
        expect(stampOf(undefined)).toBeNull();
        expect(stampOf(null)).toBeNull();
    });

    it.each([
        ['absent rounds byte', (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'rounds'))],
        ['null rounds byte (the retired `?? null` laundering residue)', (v) => ({ ...v, rounds: null })],
        ['Infinity rounds byte (the retired `?? null` would have laundered it through)', (v) => ({ ...v, rounds: Infinity })],
        ['non-numeric rounds byte', (v) => ({ ...v, rounds: '2' })],
    ])('producer refuses LOUD: %s — console.error + throw, never a lenient stamp into transport', (_label, breakRounds) => {
        const broken = breakRounds(byKey.confusing);
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(() => stampOf(broken)).toThrow('saveVariant requires a finite rounds clock byte');
        expect(consoleSpy).toHaveBeenCalledWith(
            expect.stringContaining('armed save variant without a finite authored rounds clock'),
            broken,
        );
    });
});