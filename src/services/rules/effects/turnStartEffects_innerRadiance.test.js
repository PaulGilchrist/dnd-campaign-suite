// @maintained-by-ai 2026-10-21 (fixpass#1108 contract flip)
// BUG CLA-198 — Inner Radiance recurring Radiant tick at the turn-start seam.
// THIS lane owns, at applyTurnStartEffects level:
//  1. The `inner_radiance_turn_start` consumer dispatches EXACTLY ONE
//     applyAuraDamage call per invocation even when the creature carries
//     multiple turnStartEffects entries (regression: applyAuraDamage sat
//     unconditionally in the loop and ticked once per entry).
//  2. Recurrence: the dispatch consumes no latch at this seam — it ticks
//     again on every later invocation while the entry persists (cited BY
//     auraDamageService.test.js and expirations_applyAuraDamage.test.js).
//  3. Inertness: zero dispatch with foreign entries only or an empty
//     turnStartEffects list (cited BY expirations_additional.test.js and
//     by the #1296 fold trail).
//  4. Caller-side options contract (fixpass#1108 — the #1106 collector
//     passthrough's downstream face): the consumer consumes the
//     row-DECLARED fields — damageValue is the row's damageExpression
//     evaluated via evaluateAutoExpression (NOT hardcoded proficiency;
//     pinned by using a proficiency distinct from the mock return), range
//     is the row's range string parsed to feet (rangeToFeet('10_ft') → 10),
//     damageType passes through verbatim, activeKey 'innerRadianceActive',
//     characters passed through untouched. The honest-claim pin: a declared
//     'Fire' aura CLAIMS Fire (the retired hardcoded 'Radiant' silently
//     re-typed it — #1106's honest passthrough died at this consumer).
//     The active-gate itself and damage application run INSIDE
//     applyAuraDamage — owned by applyAuraDamage.test.js /
//     auraDamageService.test.js / expirations_applyAuraDamage.test.js; the
//     collector entry shape is owned by
//     automationCollector.turnStartEffects.test.js against disk truth
//     public/data/2024/races.json (Radiant, proficiency_bonus, 10_ft).
//  5. Corrupt-face refusal (Class A — fixpass#1108): a row omitting any
//     declared field — or carrying an unresolvable range / a non-numeric
//     expression result — refuses LOUDLY (console.error) with ZERO
//     applyAuraDamage dispatch (console-only per refusalLog.js:7-8 — a
//     turn-seam data-hole guard is not a table event).
// Zero-write / zero-log budget: this lane mutates no runtime store and logs
// nothing itself (extra entries are chosen from zero-write handlers so the
// full-set write budget stays exact; write-side bookkeeping is #1280's).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../automation/handlers/buffs/tempHpService.js', () => ({
    setTempHp: vi.fn(),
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

vi.mock('../../automation/handlers/spells/confusionTurnStartHandler.js', () => ({
    handleConfusionTurnStart: vi.fn(async () => null),
}));

vi.mock('./auraDamageService.js', () => ({
    applyAuraDamage: vi.fn(async () => {}),
    applyHolyNimbusDamage: vi.fn(async () => {}),
}));

vi.mock('./toppleCleanup.js', () => ({
    cleanUpToppleConditions: vi.fn(),
}));

vi.mock('../../ui/utils.js', () => ({
    default: { getName: (n) => String(n) },
}));

vi.mock('../../ui/storage.js', () => ({
    default: { set: vi.fn(() => Promise.resolve()) },
}));

import { applyTurnStartEffects } from './turnStartEffects.js';
import { applyAuraDamage } from './auraDamageService.js';
import { evaluateAutoExpression } from '../../combat/automation/automationExpressions.js';
import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const campaignName = 'test-campaign';

// Collector shape per automation/turnStartEffects.js + public/data/2024/races.json.
// The disk row DECLARES all three fields — the collector's validate-first
// guards (fixpass#1108) refuse any row omitting one.
const INNER_RADIANCE = {
    type: 'inner_radiance_turn_start',
    name: 'Inner Radiance',
    damageExpression: 'proficiency_bonus',
    damageType: 'Radiant',
    range: '10_ft',
};

describe('BUG CLA-198 — Inner Radiance tick in applyTurnStartEffects', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        {
            label: 'dispatches once even with extra turnStartEffects entries; damageValue from the row-declared expression (evaluator), NOT hardcoded proficiency',
            invocations: 1,
            proficiency: 3,
            // proficiency 3 vs evaluateAutoExpression mock 5 pins the value as
            // the evaluator's answer to the row's declared expression, not
            // playerStats.proficiency (the #1108 flip of the old hardcoded
            // proficiency pin). Extras are zero-write handlers so the full-set
            // write budget stays exact.
            turnStartEffects: [INNER_RADIANCE, { type: 'use_magic_device' }, { type: 'mage_hand_legerdemain' }],
        },
        {
            label: 'recurrence — ticks again at every later invocation while the entry persists',
            invocations: 3,
            proficiency: 5,
            turnStartEffects: [INNER_RADIANCE],
        },
    ])('ticks: $label', async ({ invocations, proficiency, turnStartEffects }) => {
        const playerStats = { name: 'AasimarTest', proficiency, turnStartEffects };
        const characters = ['AasimarTest', 'Goblin'];

        for (let i = 0; i < invocations; i++) {
            await applyTurnStartEffects('AasimarTest', playerStats, campaignName, characters);
        }

        expect(applyAuraDamage).toHaveBeenCalledTimes(invocations);
        expect(applyAuraDamage).toHaveBeenCalledWith('AasimarTest', playerStats, campaignName, characters, {
            activeKey: 'innerRadianceActive',
            damageValue: 5, // the evaluator mock's answer to the declared expression
            range: 10,      // rangeToFeet('10_ft') — the row's declared range
            damageType: 'Radiant',
        });
        // The evaluator is consulted with the ROW's declared expression + the
        // live playerStats — #1106's honest collector passthrough, consumed.
        expect(evaluateAutoExpression).toHaveBeenCalledWith('proficiency_bonus', playerStats);
        // This seam neither mutates the runtime store nor logs — all of that
        // happens inside applyAuraDamage (#1280 write-side, #1282 consumer).
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('honest claim — a declared Fire aura CLAIMS Fire (the retired hardcoded Radiant re-typed it)', async () => {
        // The collector's custom-field passthrough pin
        // (automationCollector.turnStartEffects.test.js) carries a declared
        // 'Fire' row; downstream the consumer must honour the row's OWN
        // type/expression/range — the old hardcoded Radiant/proficiency/10
        // silently re-typed this aura.
        const fireRow = {
            type: 'inner_radiance_turn_start',
            name: 'Inner Radiance',
            damageExpression: 'proficiency_bonus + 2',
            damageType: 'Fire',
            range: '20_ft',
        };
        const playerStats = { name: 'AasimarTest', proficiency: 3, turnStartEffects: [fireRow] };
        const characters = ['AasimarTest', 'Goblin'];

        await applyTurnStartEffects('AasimarTest', playerStats, campaignName, characters);

        expect(applyAuraDamage).toHaveBeenCalledTimes(1);
        expect(applyAuraDamage).toHaveBeenCalledWith('AasimarTest', playerStats, campaignName, characters, {
            activeKey: 'innerRadianceActive',
            damageValue: 5, // evaluator mock's answer to the declared expression
            range: 20,      // rangeToFeet('20_ft') — the row's declared range
            damageType: 'Fire',
        });
        expect(evaluateAutoExpression).toHaveBeenCalledWith('proficiency_bonus + 2', playerStats);
    });

    describe('corrupt-face refusal (Class A — fixpass#1108): loud + ZERO dispatch', () => {
        let consoleErrorSpy;
        beforeEach(() => {
            consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        });
        afterEach(() => {
            consoleErrorSpy.mockRestore();
        });

        it.each([
            ['no damageExpression', { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageType: 'Radiant', range: '10_ft' }, 'damageExpression'],
            ['no damageType', { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageExpression: 'proficiency_bonus', range: '10_ft' }, 'damageType'],
            ['no range', { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageExpression: 'proficiency_bonus', damageType: 'Radiant' }, 'range'],
            ['unparseable range (self)', { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageExpression: 'proficiency_bonus', damageType: 'Radiant', range: 'self' }, 'range'],
            ['non-finite range (sight)', { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageExpression: 'proficiency_bonus', damageType: 'Radiant', range: 'sight' }, 'range'],
            ['non-positive range (0_ft)', { type: 'inner_radiance_turn_start', name: 'Inner Radiance', damageExpression: 'proficiency_bonus', damageType: 'Radiant', range: '0_ft' }, 'range'],
        ])('refuses a row with %s — zero damage, one loud face', async (_label, effect, field) => {
            const playerStats = { name: 'AasimarTest', proficiency: 3, turnStartEffects: [effect] };

            await applyTurnStartEffects('AasimarTest', playerStats, campaignName, []);

            expect(applyAuraDamage).not.toHaveBeenCalled();
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleErrorSpy.mock.calls[0][0])).toContain(field);
        });

        it('refuses a row whose damageExpression does not resolve to a positive number — zero damage, loud face', async () => {
            // Dice-notation result (evaluateAutoExpression returns the formula
            // string for rollable dice): the consumer pays the arithmetic
            // expression the disk row declares; an unresolvable result refuses
            // loudly, never a fabricated value.
            evaluateAutoExpression.mockReturnValueOnce('1d8');
            const effect = { ...INNER_RADIANCE, damageExpression: '1d8' };
            const playerStats = { name: 'AasimarTest', proficiency: 3, turnStartEffects: [effect] };

            await applyTurnStartEffects('AasimarTest', playerStats, campaignName, []);

            expect(applyAuraDamage).not.toHaveBeenCalled();
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            expect(String(consoleErrorSpy.mock.calls[0][0])).toContain('damageExpression');
        });
    });

    it.each([
        { label: 'foreign turnStartEffects entries only', turnStartEffects: [{ type: 'steady_aim_clear', name: 'Steady Aim Clear' }] },
        { label: 'empty turnStartEffects list', turnStartEffects: [] },
    ])('does NOT tick with $label', async ({ turnStartEffects }) => {
        await applyTurnStartEffects(
            'AasimarTest',
            { name: 'AasimarTest', proficiency: 3, turnStartEffects },
            campaignName,
            []
        );

        expect(applyAuraDamage).not.toHaveBeenCalled();
    });
});