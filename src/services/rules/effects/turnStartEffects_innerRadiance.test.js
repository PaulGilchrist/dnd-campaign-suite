// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
// BUG CLA-198 — Inner Radiance recurring Radiant tick at the turn-start seam.
// Consumer-side contract of the `inner_radiance_turn_start` handler in
// turnStartEffects.js. Ownership map: orchestration/routing →
// applyTurnStartEffects.test.js; the active-gate + damage application inside
// applyAuraDamage → auraDamageService.test.js /
// expirations_applyAuraDamage.test.js; the collector's disk-row shape
// (public/data/2024/races.json Inner Radiance: Radiant / proficiency_bonus /
// 10_ft) and its own validate-first guards →
// automationCollector.turnStartEffects.test.js. This lane:
//  1. Dispatch discipline: EXACTLY ONE applyAuraDamage per invocation even
//     when foreign turnStartEffects entries ride along (regression: the call
//     sat unconditionally in the loop and ticked once per entry), and the
//     seam consumes NO latch — it ticks again at every later invocation
//     while the entry persists.
//  2. Row-DECLARED options (fixpass#1108 — the #1106 collector passthrough's
//     downstream face): damageValue is the row's damageExpression evaluated
//     via evaluateAutoExpression (pinned with proficiency 3 vs the evaluator
//     mock's 5 — never hardcoded proficiency), range is the row's range
//     string parsed via rangeToFeet, damageType passes through verbatim,
//     activeKey is 'innerRadianceActive', characters pass through untouched.
//     The pin row is deliberately NON-default (Fire / 20_ft /
//     'proficiency_bonus + 2'): the retired hardcoded Radiant/proficiency/10
//     silently re-typed a declared Fire aura, and a default-valued row could
//     not catch that regression. The disk row's own shape is pinned
//     collector-side; the consumer code path is value-agnostic.
//  3. Corrupt-face refusal (Class A — fixpass#1108): a row omitting a
//     declared field, carrying a range that does not resolve to a positive
//     finite number of feet, or resolving to a non-positive / non-numeric
//     expression result refuses LOUDLY (console.error naming the field) with
//     ZERO dispatch — console-only per refusalLog.js:7-8 (a turn-seam
//     data-hole guard is not a table event). One row per guard disjunct;
//     same-disjunct variants are not repeated (a missing or 'self' range
//     both resolve to null — the same non-finite face as 'sight').
//  4. Inertness: zero dispatch when the list carries no Inner Radiance entry.
// Zero-write / zero-log budget: this seam mutates no runtime store and logs
// nothing itself — all of that lives inside applyAuraDamage (#1280 write-side).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../combat/automation/automationExpressions.js', () => ({
    evaluateAutoExpression: vi.fn(() => 5),
}));

vi.mock('../../encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => null),
    loadCombatSummary: vi.fn(async () => null),
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('./auraDamageService.js', () => ({
    applyAuraDamage: vi.fn(async () => {}),
    applyHolyNimbusDamage: vi.fn(async () => {}),
}));

vi.mock('./toppleCleanup.js', () => ({
    cleanUpToppleConditions: vi.fn(),
}));

import { applyTurnStartEffects } from './turnStartEffects.js';
import { applyAuraDamage } from './auraDamageService.js';
import { evaluateAutoExpression } from '../../combat/automation/automationExpressions.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';

// The pin row is deliberately NON-default (the collector's custom-field
// passthrough face, automationCollector.turnStartEffects.test.js) — the
// anti-hardcode pin for the consumer.
const PIN_ROW = {
    type: 'inner_radiance_turn_start',
    name: 'Inner Radiance',
    damageExpression: 'proficiency_bonus + 2',
    damageType: 'Fire',
    range: '20_ft',
};

describe('BUG CLA-198 — Inner Radiance tick in applyTurnStartEffects', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('ticks exactly once per invocation — foreign entries included — and recurs across invocations, consuming the row-DECLARED fields', async () => {
        // proficiency 3 vs the evaluator mock's 5: damageValue must be the
        // evaluator's answer to the declared expression, never hardcoded
        // proficiency. Extras are zero-write handlers so the full-set write
        // budget stays exact.
        const playerStats = {
            name: 'AasimarTest',
            proficiency: 3,
            turnStartEffects: [PIN_ROW, { type: 'use_magic_device' }, { type: 'mage_hand_legerdemain' }],
        };
        const characters = ['AasimarTest', 'Goblin'];

        for (let i = 0; i < 3; i++) {
            await applyTurnStartEffects('AasimarTest', playerStats, campaignName, characters);
        }

        // 3 invocations × 1 Inner Radiance row = 3 ticks: not 9 (once per
        // entry — the CLA-198 regression shape) and not 1 (a latch at this
        // seam — the entry must tick again at every later invocation).
        expect(applyAuraDamage).toHaveBeenCalledTimes(3);
        expect(applyAuraDamage).toHaveBeenCalledWith('AasimarTest', playerStats, campaignName, characters, {
            activeKey: 'innerRadianceActive',
            damageValue: 5, // the evaluator mock's answer to the declared expression
            range: 20,      // rangeToFeet('20_ft') — the row's declared range
            damageType: 'Fire',
        });
        // The evaluator is consulted with the ROW's declared expression + the
        // live playerStats — #1106's honest collector passthrough, consumed.
        expect(evaluateAutoExpression).toHaveBeenCalledWith('proficiency_bonus + 2', playerStats);
        // This seam neither mutates the runtime store nor logs — all of that
        // happens inside applyAuraDamage (#1280 write-side, #1282 consumer).
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    describe('corrupt-face refusal (Class A — fixpass#1108): loud + ZERO dispatch', () => {
        let consoleErrorSpy;
        beforeEach(() => {
            consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        });
        afterEach(() => {
            consoleErrorSpy.mockRestore();
        });

        const base = {
            type: 'inner_radiance_turn_start',
            name: 'Inner Radiance',
            damageExpression: 'proficiency_bonus',
            damageType: 'Radiant',
            range: '10_ft',
        };

        it.each([
            { label: 'no damageExpression', effect: { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageType: 'Radiant', range: '10_ft' }, field: 'damageExpression' },
            { label: 'no damageType', effect: { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageExpression: 'proficiency_bonus', range: '10_ft' }, field: 'damageType' },
            { label: 'unresolvable range (sight)', effect: { ...base, range: 'sight' }, field: 'range' },
            { label: 'non-positive range (0_ft)', effect: { ...base, range: '0_ft' }, field: 'range' },
            { label: 'damageExpression resolving to dice notation', effect: { ...base, damageExpression: '1d8' }, field: 'damageExpression', resolved: '1d8' },
            { label: 'damageExpression resolving to zero', effect: base, field: 'damageExpression', resolved: 0 },
        ])('refuses a row with $label — zero damage, one loud face', async ({ effect, field, resolved }) => {
            if (resolved !== undefined) evaluateAutoExpression.mockReturnValueOnce(resolved);
            const playerStats = { name: 'AasimarTest', proficiency: 3, turnStartEffects: [effect] };

            await applyTurnStartEffects('AasimarTest', playerStats, campaignName, []);

            expect(applyAuraDamage).not.toHaveBeenCalled();
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleErrorSpy.mock.calls[0][0])).toContain(field);
        });
    });

    it('does NOT tick when the list carries no Inner Radiance entry', async () => {
        await applyTurnStartEffects(
            'AasimarTest',
            { name: 'AasimarTest', proficiency: 3, turnStartEffects: [{ type: 'use_magic_device' }] },
            campaignName,
            []
        );

        expect(applyAuraDamage).not.toHaveBeenCalled();
    });
});