// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-11-29
// LANE 6 FACET 4 (2026-11-29): saveVariantTransportStamp PRODUCER honesty.
// The MA-1878 pruned stamp ferries the GM-picked save-variant (MA-1436
// chooser lane) onto the inline block-save context for the fail-face
// consumer saveProcessing.grantSaveVariantClause. Per-key adjudication:
//   - key/label: chooser gate (MonsterCardHelpers parseSaveVariantChooser)
//     guarantees them — honest pass-through.
//   - te: absence is shape-valid (disk: beguiling/hypnotic/Satyr variants
//     are conditions-only) — `?? null` normalization stays.
//   - conditions: absence is shape-valid (disk: confusing is te-only) —
//     `?? []` normalization stays.
//   - rounds: absence is a PRODUCER BUG, never a shape (all five disk
//     variants author a finite rounds byte; fix#26's consumer refuses
//     non-finite). The lenient `?? null` laundering is REPLACED by a LOUD
//     guard: console.error + throw, so a broken variant never enters the
//     save at all. Consumer-side sibling guard stays for the picker lane.
// Monster-staging transports (sleep/paralysis/weakening/petrify,
// fix#23/#27/#29/#33 shapes) are NOT this lane's domain — the chooserless
// byte-inert control below is the witness that this stamp stays null for
// every non-variant row.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildAbilitySaveRollContext } from './MonsterCardModal.jsx';
import monstersData from '../../../public/data/monsters.json';

const GAZE = monstersData.find(m => m.index === 'demogorgon').actions[2];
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

describe('lane 6 facet 4: saveVariantTransportStamp per-key honesty', () => {
    it('disk-verbatim legs: te-bearing, conditions-only and te-only variants stamp EVERY authored byte honestly (null te / [] conditions stay normalization, rounds passes through)', () => {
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
        ['null rounds byte (the retired `?? null` laundering byte + Infinity serialization residue)', (v) => ({ ...v, rounds: null })],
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
