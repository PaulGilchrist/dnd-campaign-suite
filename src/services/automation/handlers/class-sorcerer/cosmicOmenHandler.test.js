// @maintained-by-ai 2026-12-13
// Producer-lane unit tests for cosmicOmenHandler behind mocked runtime/dice/log
// deps with a frozen Date.now: the three gate refusals (uses exhausted / no
// omen / corrupted JSON), the failed-d6 arm, exact popup + log composition,
// uses-max resolution lanes, and the ordered commit census (uses decrement
// before the canonical pending write, campaign argument included). The REAL-store
// lens (canonical key + {value,type} byte-shape the consumers read) lives in
// cosmicOmenHandler.pending-store.test.js; this file keeps the mock-call-args
// pins that lens cannot see (fetch is inert there).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handle } from './cosmicOmenHandler.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(async () => {}),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

const { getRuntimeValue, setRuntimeValue } = await import('../../../../hooks/runtime/useRuntimeState.js');
const { rollExpression } = await import('../../../dice/diceRoller.js');
const { addEntry } = await import('../../../ui/logService.js');
const { evaluateAutoExpression } = await import('../../../combat/automation/automationService.js');

const CAMPAIGN = 'test-campaign';
const FROZEN_NOW = 1700000000000;
const STATS = { name: 'TestSorcerer' };
const WEAL = { type: 'Weal', isEven: true, starMapRoll: 10 };
const WOE = { type: 'Woe', isEven: false, starMapRoll: 7 };

function makeAction(automation = {}, name = 'Cosmic Omen') {
    return { name, automation: { type: 'cosmic_omen', ...automation } };
}

// Exact-key router over the handler's two runtime reads. Any *Uses key routes
// to `uses` so feature-name→uses-key derivation stays observable.
function mockRuntime({ uses = null, omen = JSON.stringify(WEAL) } = {}) {
    getRuntimeValue.mockImplementation((_name, key) => {
        if (key.endsWith('Uses')) return uses;
        if (key === 'cosmicOmenEffect') return omen;
        return null;
    });
}

function pendingWrite(value, type) {
    return ['cosmicOmen', 'cosmicOmenPendingBonus', JSON.stringify({ value, type }), CAMPAIGN];
}

describe('cosmicOmenHandler.handle', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        // Re-pin stable impls after the reset (handler chains .catch on addEntry).
        setRuntimeValue.mockResolvedValue(undefined);
        addEntry.mockResolvedValue(undefined);
        rollExpression.mockReturnValue({ total: 4 });
        getRuntimeValue.mockImplementation(() => null);
        vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
    });

    afterEach(() => {
        Date.now.mockRestore();
    });

    it.each([
        {
            label: 'exhausted uses',
            automation: { usesMax: 3 }, uses: 0, omen: JSON.stringify(WEAL),
            description: 'Cosmic Omen has no uses remaining. Recharges on a Long Rest.',
            refusalRow: true,
        },
        {
            label: 'no omen active',
            automation: {}, uses: 2, omen: null,
            description: 'Cosmic Omen has no omen active. Consult your Star Map on Long Rest.',
            refusalRow: false,
        },
        {
            label: 'corrupted omen JSON',
            automation: {}, uses: 2, omen: '{broken',
            description: 'Cosmic Omen has corrupted omen data.',
            refusalRow: false,
        },
    ])('refuses ($label) with the exact info popup and a zero-write census', async (c) => {
        mockRuntime({ uses: c.uses, omen: c.omen });

        const result = await handle(makeAction(c.automation), STATS, CAMPAIGN);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cosmic Omen',
                description: c.description,
                automation: { type: 'cosmic_omen', ...c.automation },
            },
        });
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        if (c.refusalRow) {
            // W13=G12c: only the uses-exhausted arm was promoted to a refusal row;
            // omen-state refusals stay popup-only.
            expect(addEntry).toHaveBeenCalledTimes(1);
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                type: 'automation',
                automationType: 'cosmic_omen_refused',
                reason: 'no_uses_remaining',
                description: 'Cosmic Omen refused: no uses remaining (recharges on a Long Rest). Nothing spent.',
            }));
        } else {
            expect(addEntry).not.toHaveBeenCalled();
        }
    });

    it('refuses a failed d6 roll after the gates with the exact popup and zero writes', async () => {
        mockRuntime({ uses: 1, omen: JSON.stringify(WEAL) });
        rollExpression.mockReturnValue(null);

        const action = makeAction({ usesMax: 3 });
        const result = await handle(action, STATS, CAMPAIGN);

        expect(rollExpression).toHaveBeenCalledWith('1d6');
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cosmic Omen',
                description: 'Cosmic Omen roll failed.',
                automation: { type: 'cosmic_omen', usesMax: 3 },
            },
        });
        // The roll precedes the spend — a failed roll consumes nothing.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('corrupt stored uses refuses at the gate: exact popup, zero writes, no refusal row (NaN-GATE FENCE S lane 10)', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockRuntime({ uses: 'abc', omen: JSON.stringify(WEAL) });

        const result = await handle(makeAction({ usesMax: 3 }), STATS, CAMPAIGN);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cosmic Omen',
                description: 'Cosmic Omen could not be used — its stored cosmicOmenUses counter is invalid. Nothing was spent.',
                automation: { type: 'cosmic_omen', usesMax: 3 },
            },
        });
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Developer guard: a corrupt store is NOT an exhaustion face — the
        // exhausted-uses face logs a no_uses_remaining row; this face logs nothing.
        expect(addEntry).not.toHaveBeenCalled();
    });

    // Digest #25 absent-stored DIVERGENT face (SESSION 29 wave-77 ruling):
    // the lane-10 pin above corrupts the STORED bucket. Here the stored bucket
    // is ABSENT and the usesMax leg is non-finite — the automation EXPRESSION
    // evaluator's ±Infinity face named in the lane-10 guard comment (a string
    // max like 'abc' would fail `usesMax > 0` and SKIP the gate entirely — no
    // NaN write, a different face). `Infinity <= 0` is FALSE → the zero gate
    // would PASS → consumeOmenUses would write Infinity−1 = infinite uses. The
    // single-operand guard validates the resolved counter REGARDLESS of stored
    // presence.
    it('corrupt uses max (evaluator ±Infinity) + ABSENT stored uses refuses at the gate: exact popup, zero writes, no refusal row (wave-77 absent-stored ruling, digest #25)', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockRuntime({ uses: null, omen: JSON.stringify(WEAL) }); // stored ABSENT
        evaluateAutoExpression.mockReturnValue(Infinity);

        const result = await handle(makeAction({ uses_expression: 'cha-mod' }), STATS, CAMPAIGN);

        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cosmic Omen',
                description: 'Cosmic Omen could not be used — its stored cosmicOmenUses counter is invalid. Nothing was spent.',
                automation: { type: 'cosmic_omen', uses_expression: 'cha-mod' },
            },
        });
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(rollExpression).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // Developer guard: a corrupt pool is NOT an exhaustion face — no row.
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('corrupt stored uses at spend time (post-gate) refuses the whole feature: no uses write, no pending write, no log (NaN-GATE FENCE S lane 11)', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        // The gate read sees a finite 3; the spend read sees the corrupt bucket
        // (the store changed between check and spend — the ungated-spend face).
        let usesReads = 0;
        getRuntimeValue.mockImplementation((_name, key) => {
            if (key.endsWith('Uses')) return usesReads++ === 0 ? 3 : 'abc';
            if (key === 'cosmicOmenEffect') return JSON.stringify(WEAL);
            return null;
        });

        const result = await handle(makeAction({ usesMax: 3 }), STATS, CAMPAIGN);

        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cosmic Omen',
                description: 'Cosmic Omen could not be used — its stored cosmicOmenUses counter is invalid. Nothing was spent.',
                automation: { type: 'cosmic_omen', usesMax: 3 },
            },
        });
        // ZERO writes: no uses decrement AND no pending-bonus write — the
        // refused press fabricates nothing, and no ability_use row is logged.
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });

    it.each([
        {
            label: 'Weal (Even) arms +pending',
            omen: WEAL, value: 4,
            description: '<b>Cosmic Omen</b><br/>Star Map result: <b>Weal (Even)</b>, Star Map roll: <b>10</b><br/>1d6: <b>4</b><br/>Next d20 test: <b>+4</b>',
            logDescription: 'TestSorcerer used Cosmic Omen (Weal). Rolled 1d6: 4. Next d20 test modified +4.',
        },
        {
            label: 'Woe (Odd) arms -pending',
            omen: WOE, value: 3,
            description: '<b>Cosmic Omen</b><br/>Star Map result: <b>Woe (Odd)</b>, Star Map roll: <b>7</b><br/>1d6: <b>3</b><br/>Next d20 test: <b>-3</b>',
            logDescription: 'TestSorcerer used Cosmic Omen (Woe). Rolled 1d6: 3. Next d20 test modified -3.',
        },
    ])('commits a $label with exact popup, ordered write census, and frozen log entry', async (c) => {
        mockRuntime({ uses: 3, omen: JSON.stringify(c.omen) });
        rollExpression.mockReturnValue({ total: c.value });

        const action = makeAction({ usesMax: 3 });
        const result = await handle(action, STATS, CAMPAIGN);

        expect(rollExpression).toHaveBeenCalledWith('1d6');
        expect(result).toEqual({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Cosmic Omen',
                description: c.description,
                automation: { type: 'cosmic_omen', usesMax: 3 },
            },
            resolved: true, // ledger #21 Design I — uses spent + pending bonus armed (committed use); resolution-leg pin
        });
        // Exact census in write order: uses decrement first, then the canonical
        // global pending store. The mock-args lens is the only place the
        // campaign argument is visible (real-store cache ignores it).
        expect(setRuntimeValue.mock.calls).toEqual([
            ['TestSorcerer', 'cosmicOmenUses', 2, CAMPAIGN],
            pendingWrite(c.value, c.omen.type),
        ]);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
            type: 'ability_use',
            characterName: 'TestSorcerer',
            abilityName: 'Cosmic Omen',
            description: c.logDescription,
            timestamp: FROZEN_NOW,
        });
    });

    it.each([
        {
            label: 'usesMax 0 is unlimited — no uses read or write',
            automation: { usesMax: 0 }, uses: 5,
            expectedCalls: [pendingWrite(4, 'Weal')],
        },
        {
            label: 'uses_expression evaluating to 0 is unlimited',
            automation: { uses_expression: 'WIS modifier_min_1' }, exprValue: 0, uses: null,
            expectedCalls: [pendingWrite(4, 'Weal')],
        },
        {
            label: 'uses_expression evaluating to 2 spends from the stored counter',
            automation: { uses_expression: 'WIS modifier_min_1' }, exprValue: 2, uses: 2,
            expectedCalls: [['TestSorcerer', 'cosmicOmenUses', 1, CAMPAIGN], pendingWrite(4, 'Weal')],
        },
        {
            label: 'missing stored counter defaults to usesMax and spends one',
            automation: { usesMax: 3 }, uses: null,
            expectedCalls: [['TestSorcerer', 'cosmicOmenUses', 2, CAMPAIGN], pendingWrite(4, 'Weal')],
        },
    ])('uses resolution: $label', async (c) => {
        mockRuntime({ uses: c.uses });
        evaluateAutoExpression.mockReturnValue(c.exprValue);

        await handle(makeAction(c.automation), STATS, CAMPAIGN);

        expect(setRuntimeValue.mock.calls).toEqual(c.expectedCalls);
        if (c.automation.uses_expression) {
            expect(evaluateAutoExpression).toHaveBeenCalledWith(c.automation.uses_expression, STATS);
        } else {
            expect(evaluateAutoExpression).not.toHaveBeenCalled();
        }
    });

    it('threads a renamed action name through the popup, uses key, and log row', async () => {
        mockRuntime({ uses: 3 });

        const result = await handle(makeAction({ usesMax: 3 }, 'Stellar Augury'), STATS, CAMPAIGN);

        expect(result.payload.name).toBe('Stellar Augury');
        expect(setRuntimeValue.mock.calls).toEqual([
            ['TestSorcerer', 'stellarAuguryUses', 2, CAMPAIGN],
            pendingWrite(4, 'Weal'),
        ]);
        expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({ abilityName: 'Stellar Augury' }));
    });
});