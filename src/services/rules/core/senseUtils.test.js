// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:46:22
// senseUtils direct-unit lane: apex guards (#204-class) on applyBlindsightSenses /
// applyTruesightSenses plus the passives filter. Loud posture (console.error + throw) is
// the file's chosen one per fix#204; the consumer rules-senses.js pre-gates the apex inside
// getPlayerStats, so the guard arm is a misuse tripwire, not a prod path.
// Cite-skips (owned by rules-playerStats-senses-speed.test.js at the computeSenses
// integration level): positive folding — range parse/normalize, 60/10 ft defaults,
// existing-entry dedup (.some guard), Third Eye darkvision, Umbral Sight.
// getRuntimeValue is a hermetic seam ONLY — blindsight/truesight never read the store.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => undefined), // hermetic seam — zero reads asserted below
}));

import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applyBlindsightSenses, applyTruesightSenses } from './senseUtils.js';

const BOTH_FUNCTIONS = [
    { fn: applyBlindsightSenses, name: 'applyBlindsightSenses', consoleMsg: 'rules: missing playerStats for blindsight senses' },
    { fn: applyTruesightSenses, name: 'applyTruesightSenses', consoleMsg: 'rules: missing playerStats for truesight senses' },
];

describe('senseUtils apex guards (#204-class)', () => {
    it.each(BOTH_FUNCTIONS)('$name: nullish playerStats throws LOUD with exact console byte; senses and store untouched', ({ fn, name, consoleMsg }) => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const senses = [{ name: 'Darkvision', value: '60 ft.' }];
        expect(() => fn(undefined, senses)).toThrow(`Missing playerStats: ${name}`);
        expect(() => fn(null, senses)).toThrow(`Missing playerStats: ${name}`);
        expect(spy.mock.calls).toEqual([[consoleMsg], [consoleMsg]]);
        expect(senses).toEqual([{ name: 'Darkvision', value: '60 ft.' }]); // refusal mutates nothing
        expect(getRuntimeValue).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it.each(BOTH_FUNCTIONS)('$name: apex present but passives missing still throws the pre-existing missing-array guard', ({ fn }) => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        expect(() => fn({ name: 'Broken' }, [])).toThrow('Missing array: passives for Broken');
        spy.mockRestore();
    });

    it('passives filter: only type=passive_buff with the matching effect folds; wrong effect or wrong type never leaks', () => {
        // Each function receives passives that do NOT match it: the other function's effect
        // (right type, wrong effect) and its own effect with the wrong type — neither may fold
        // (both filters of the find predicate).
        const blindsightPassives = [
            { type: 'passive_buff', effect: 'truesight', range: '120 ft.' }, // wrong effect
            { type: 'action', effect: 'blindsight', range: '30 ft.' },        // wrong type
        ];
        const truesightPassives = [
            { type: 'passive_buff', effect: 'blindsight', range: '30 ft.' }, // wrong effect
            { type: 'action', effect: 'truesight', range: '120 ft.' },       // wrong type
        ];
        const blindsightSenses = [];
        const truesightSenses = [];
        expect(applyBlindsightSenses({ name: 'X', automation: { passives: blindsightPassives } }, blindsightSenses)).toEqual([]);
        expect(applyTruesightSenses({ name: 'X', automation: { passives: truesightPassives } }, truesightSenses)).toEqual([]);
    });
});