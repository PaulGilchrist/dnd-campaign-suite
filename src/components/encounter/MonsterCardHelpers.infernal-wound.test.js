// @maintained-by-ai 2026-10-18
// MA-0367 helper lane: parseInfernalWoundClause is a STRUCTURED-KEY-ONLY arm
// (MonsterCardHelpers.js:369-406) — armed solely by hit_target_effect
// 'infernal_wound' on the BY-name Bearded Devil/Infernal Glaive disk row
// (monsters.json:9081-9084, all wound_* keys explicit); every other row stays
// byte-inert null, so no prose-wound row (e.g. Horned Devil/Infernal Tail,
// monsters.json:38007, DC 17 3d6 variant) can double-arm. Consumers cite-skip
// here: Modal arms at MonsterCardModal.jsx:1704/:2332; the failed-save gate
// (dc_success 'full', unhalved) is covered by saveProcessing.infernal-wound
// .test.js:139/:166 (the failed + successful routing faces) and
// infernalWoundService.test.js:139-198 (the grant + already-wounded refusal
// the failed face performs) — no timers in this lane.
import { describe, it, expect, vi } from 'vitest';
import { parseInfernalWoundClause } from './MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

describe('MA-0367 parseInfernalWoundClause', () => {
    const glaive = () => monstersData.find(m => m.name === 'Bearded Devil')
        .actions.find(a => a.name === 'Infernal Glaive');
    const ARMED = { effect: 'infernal_wound', bleedDie: '1d10', expiresMinutes: 1, medicineDc: 12 };

    it('arms exact output per key truth table (disk row, overrides normalised)', () => {
        // BY-name disk row carries all wound_* keys explicit (1d10 / 1 / 12).
        expect(parseInfernalWoundClause(glaive())).toEqual(ARMED);
        // overrides win, die lower-cased, numerics coerced from strings.
        expect(parseInfernalWoundClause({
            hit_target_effect: 'infernal_wound',
            wound_bleed_die: '2D6',
            wound_expires_minutes: '2',
            wound_medicine_dc: '15',
        })).toEqual({
            effect: 'infernal_wound',
            bleedDie: '2d6',
            expiresMinutes: 2,
            medicineDc: 15,
        });
    });

    // Class A #1184 (S114 — the non-zero default-tails census, infernal-wound
    // expiry face): the SOLE infernal_wound disk row authors
    // wound_expires_minutes 1 (pinned above), so an absent/corrupt face is
    // CORRUPT-ONLY — the retired `|| 1` tail fabricated the closure minute
    // ("keys omitted → authored defaults" was the fabrication blessing this
    // pin used to carry). A corrupt expiry refuses the WHOLE clause honestly
    // (null = the parser's refusal transport — the wound does not arm), loud
    // console.error. Direct RAW calls with explicit corrupt values
    // (S49/#1166[a] discipline). Mutant: restore `|| 1` → the corrupt rows
    // ARM with a fabricated expiry → every assertion reddens.
    it.each([
        ['missing', {}],
        ['non-numeric', { wound_expires_minutes: 'abc' }],
        ['zero', { wound_expires_minutes: 0 }],
    ])('corrupt wound_expires_minutes (%s) → the clause refuses to arm (null) + loud console.error', (_label, keys) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(parseInfernalWoundClause({ hit_target_effect: 'infernal_wound', ...keys })).toBeNull();
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(
                '[MA-0367] Infernal Wound — corrupt wound_expires_minutes (missing/non-finite/zero); the wound clause refuses to arm, zero writes (never launder):',
                { wound_expires_minutes: keys.wound_expires_minutes },
            );
        } finally {
            errSpy.mockRestore();
        }
    });

    // Class C #1190 (S165 — #1184 §7.2's filing: the SAME object and producer
    // as the expiry face above): the SOLE infernal_wound disk row authors
    // wound_bleed_die '1d10' (monsters.json:9082, pinned in the truth table),
    // so an absent/empty face is CORRUPT-ONLY — the retired `|| '1d10'` tail
    // fabricated the bleed die ("1d10" is exactly what a row that never
    // authored it rolls at the tick). The guard set is exactly the falsy set
    // the tail launders (missing/null/empty); truthy faces (including the
    // '2D6' override) pass through lower-cased as before — truthy non-string
    // faces are out of family (the tail never fired on them). Direct RAW calls
    // with explicit corrupt values + VALID siblings — the face under test is
    // the SOLE corrupt one (S49/#1166[a] discipline). Mutant: restore
    // `|| '1d10'` → the corrupt rows ARM with a fabricated die → reddens.
    it.each([
        ['missing', {}],
        ['empty', { wound_bleed_die: '' }],
        ['null', { wound_bleed_die: null }],
    ])('corrupt wound_bleed_die (%s) → the clause refuses to arm (null) + loud console.error', (_label, keys) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(parseInfernalWoundClause({
                hit_target_effect: 'infernal_wound',
                wound_expires_minutes: 1,
                wound_medicine_dc: 12,
                ...keys,
            })).toBeNull();
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(
                '[MA-0367] Infernal Wound — corrupt wound_bleed_die (missing/falsy); the wound clause refuses to arm, zero writes (never launder):',
                { wound_bleed_die: keys.wound_bleed_die },
            );
        } finally {
            errSpy.mockRestore();
        }
    });

    // Class C #1190 (S165): same object/producer — the sole wound row authors
    // wound_medicine_dc 12 (monsters.json:9084, pinned in the truth table), so
    // an absent/corrupt DC is CORRUPT-ONLY and the retired `|| 12` tail
    // fabricated a DC 12 Wisdom (Medicine) closure on a row that never
    // authored it. Guard set mirrors the expiry face exactly: non-finite OR 0
    // (the values `Number(x) || 12` launders); negative faces pass through
    // byte-identical (out of family — the tail never fired on them). Valid
    // siblings on every corrupt row (S49/#1166[a]). Mutant: restore `|| 12` →
    // the corrupt rows ARM with a fabricated DC → every assertion reddens.
    it.each([
        ['missing', {}],
        ['non-numeric', { wound_medicine_dc: 'abc' }],
        ['zero', { wound_medicine_dc: 0 }],
    ])('corrupt wound_medicine_dc (%s) → the clause refuses to arm (null) + loud console.error', (_label, keys) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(parseInfernalWoundClause({
                hit_target_effect: 'infernal_wound',
                wound_expires_minutes: 1,
                wound_bleed_die: '1d10',
                ...keys,
            })).toBeNull();
            expect(errSpy).toHaveBeenCalledTimes(1);
            expect(errSpy).toHaveBeenCalledWith(
                '[MA-0367] Infernal Wound — corrupt wound_medicine_dc (missing/non-finite/zero); the wound clause refuses to arm, zero writes (never launder):',
                { wound_medicine_dc: keys.wound_medicine_dc },
            );
        } finally {
            errSpy.mockRestore();
        }
    });

    it('byte-inert null once-only: non-objects, missing key, foreign te', () => {
        for (const row of [
            null,
            undefined,
            { name: 'Claws', save_effect: 'bleeds' },
            { name: 'Horn', hit_target_effect: 'no_healing' },
        ]) {
            expect(parseInfernalWoundClause(row)).toBeNull();
        }
    });

    it('only ONE row across the full bestiary arms (prose-only Horned Devil stays inert)', () => {
        const armed = monstersData.flatMap(m =>
            [...(m.actions || []), ...(m.legendary_actions || [])]
                .filter(a => parseInfernalWoundClause(a))
                .map(a => `${m.name}/${a.name}`)
        );
        expect(armed).toEqual(['Bearded Devil/Infernal Glaive']);
    });
});
