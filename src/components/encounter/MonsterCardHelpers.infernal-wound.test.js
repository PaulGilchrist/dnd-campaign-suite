// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// MA-0367 parser lane: parseInfernalWoundClause is the STRUCTURED-KEY-ONLY arm
// (MonsterCardHelpers.js) for the BY-name Bearded Devil/Infernal Glaive disk
// row — the sole infernal_wound row in the bestiary (all wound_* keys
// explicit, census-pinned below), so no prose-wound row can double-arm.
// Consumers cite-skip here: save-fail routing lives in
// saveProcessing.infernal-wound.test.js + useLoggedDiceRollEventHandlers.
// infernal-wound.test.js (both build the wound arm via the producer), grant/
// refusal in infernalWoundService.test.js, bleed ticks in
// turnStartEffects.infernal-wound.test.js — this file owns ONLY the parser.
import { describe, it, expect, vi } from 'vitest';
import { parseInfernalWoundClause } from './MonsterCardHelpers.js';
import monstersData from '../../../public/data/monsters.json';

describe('MA-0367 parseInfernalWoundClause', () => {
    const glaive = () => monstersData.find(m => m.name === 'Bearded Devil')
        .actions.find(a => a.name === 'Infernal Glaive');

    // Every valid wound face at once — corrupt rows spread ONE corrupt face
    // over this base (the sole corrupt face keeps refusals attributable).
    const VALID_ROW = {
        hit_target_effect: 'infernal_wound',
        wound_expires_minutes: 1,
        wound_bleed_die: '1d10',
        wound_medicine_dc: 12,
    };

    it('arms exact output per key truth table (disk row, overrides normalised)', () => {
        // BY-name disk row carries all wound_* keys explicit (1d10 / 1 / 12).
        expect(parseInfernalWoundClause(glaive())).toEqual({
            effect: 'infernal_wound',
            bleedDie: '1d10',
            expiresMinutes: 1,
            medicineDc: 12,
        });
        // Overrides win: die lower-cased, numerics coerced from strings.
        expect(parseInfernalWoundClause({
            ...VALID_ROW,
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

    // No-fallback law (Class A #1184/#1190): every wound_* face the sole disk
    // row authors explicit (1 / '1d10' / 12 — pinned in the truth table above),
    // so an absent/zero face is CORRUPT-ONLY. The retired `|| 1` / `|| '1d10'`
    // / `|| 12` tails each fabricated a game value (closure minute / bleed
    // die / medicine DC) on a row that never authored it; each corrupt face
    // must refuse the WHOLE clause honestly (null = the refusal transport, the
    // wound does not arm) with exactly ONE loud console.error naming the
    // offending key. One case per retired tail keeps every mutant reddening:
    // restore any `||` tail → that row ARMS with a fabricated value → red.
    // (missing/non-numeric share the non-finite branch; missing/empty/null
    // share the falsy branch — one case per branch, no duplication.)
    it.each([
        ['wound_expires_minutes missing', { key: 'wound_expires_minutes', drop: true }],
        ['wound_expires_minutes zero', { key: 'wound_expires_minutes', value: 0 }],
        ['wound_bleed_die missing', { key: 'wound_bleed_die', drop: true }],
        ['wound_medicine_dc missing', { key: 'wound_medicine_dc', drop: true }],
        ['wound_medicine_dc zero', { key: 'wound_medicine_dc', value: 0 }],
    ])('corrupt %s → the clause refuses to arm (null) + one loud console.error', (_label, corrupt) => {
        const row = { ...VALID_ROW };
        if (corrupt.drop) delete row[corrupt.key];
        else row[corrupt.key] = corrupt.value;
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            expect(parseInfernalWoundClause(row)).toBeNull();
            expect(errSpy).toHaveBeenCalledTimes(1);
            const [message, payload] = errSpy.mock.calls[0];
            expect(message).toContain('[MA-0367]');
            expect(message).toContain(corrupt.key);
            expect(payload).toEqual({ [corrupt.key]: corrupt.value });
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
