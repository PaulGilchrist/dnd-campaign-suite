// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// W10(a) SPEND ON CONFIRM gate unit lane (owner ruling 2026-12-19 BATCH 5 —
// #821 fleet-audit remainder item 7): spendSuperiorityDieOnConfirm — the ONE
// spend leg at confirm for the rallyChoice/commanderStrikeChoice pickers (the
// open legs roll the die — the modal displays the face — and spend NOTHING;
// the rolled face + spend intent transport through the picker payload).
// Faces pinned: spend-once on a FRESH re-read (the open-time count never
// rides), the absent-bucket default-max leg, the picker-dwell drain refusal
// (W13=A row + popup, ZERO writes — the effect does not apply either), the
// corrupt-bucket NaN-GATE refusal (loud console + defect-naming popup, ZERO
// writes, NO W13=A row — a corrupt store is NOT a dice-exhausted row), the
// numeric-string coercion face (finiteness, not typeof — no over-refusal),
// and the CLA-286 Relentless free-roll face (expendedDie=false → ZERO pool
// reads/writes — the displayed free roll owes no die). The confirm-leg wiring
// (popup surfacing + modal clear + service-not-called) is pinned in
// useCharActionsModalHandlers.combatSuperiority.test.js; the open legs'
// zero-spend faces in executeActionManeuvers.rally /
// combatSuperiorityGrantAttack.mn003 / combatSuperiorityHandlerManeuver-modals.
// Graph mocks mirror combatSuperiorityActionManeuvers.test.js (the proven
// real-load set for this executor's import graph). Deterministic: mock runtime
// router, fixed rollExpression returns.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { spendSuperiorityDieOnConfirm } from './executeActionManeuvers.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(async () => {}),
    setRuntimeBatch: vi.fn(),
}));

vi.mock('../../../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(async () => []),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCurrentCombatRound: vi.fn(() => 1),
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [] }),
    getCombatSummary: vi.fn(() => null),
}));

vi.mock('../../../../services/rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn().mockResolvedValue({ creatures: [] }),
}));

vi.mock('../../../../services/automation/common/targetResolver.js', () => ({
    resolveTarget: vi.fn().mockResolvedValue(null),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn().mockReturnValue({ total: 4 }),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn((expr) => {
        if (expr === 'superiority_die') return 8;
        return expr;
    }),
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../../services/automation/common/savePrompt.js', () => ({
    buildSaveDc: vi.fn(() => 15),
    createSaveListener: vi.fn(() => ({
        promise: Promise.resolve({ success: false }),
    })),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(async () => {}),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(() => ({ finalDamage: 4 })),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(async () => {}),
}));

const makePlayerStats = (overrides = {}) => ({
    name: 'TestFighter',
    level: 5,
    rules: '2024',
    automation: { passives: [] },
    ...overrides,
});

describe('spendSuperiorityDieOnConfirm — W10(a) confirm-leg die spend', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('spends exactly ONE die on a FRESH re-read — the open-time count never rides', async () => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'superiorityDice' ? 3 : null));

        const result = await spendSuperiorityDieOnConfirm(makePlayerStats(), 'test-campaign', true, 'Rally');

        expect(result.ok).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledTimes(1);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 2, 'test-campaign');
        expect(addEntry).not.toHaveBeenCalled();
    });

    it('absent bucket → the computed default-max leg pays (getSuperiorityDice fallback, no stored key)', async () => {
        getRuntimeValue.mockImplementation(() => null);
        const playerStats = makePlayerStats({ _trackedResources: { superiorityDice: { max: 4 } } });

        const result = await spendSuperiorityDieOnConfirm(playerStats, 'test-campaign', true, 'Rally');

        expect(result.ok).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 3, 'test-campaign');
    });

    it('picker-dwell drain: a zero pool refuses at confirm — W13=A row + popup, ZERO writes', async () => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'superiorityDice' ? 0 : null));

        const result = await spendSuperiorityDieOnConfirm(makePlayerStats(), 'test-campaign', true, 'Rally');

        expect(result.ok).toBe(false);
        expect(result.popup.type).toBe('popup');
        expect(result.popup.payload).toMatchObject({ type: 'automation_info', name: 'Rally' });
        expect(result.popup.payload.description).toContain('No Superiority Dice remaining');
        expect(result.popup.payload.description).toContain('Nothing spent.');
        expect(setRuntimeValue).not.toHaveBeenCalled();
        // W13=A refusal row (fleet idiom — BEFORE any write).
        expect(addEntry).toHaveBeenCalledTimes(1);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            type: 'automation',
            automationType: 'rally_refused',
            reason: 'no_dice_remaining',
            characterName: 'TestFighter',
            abilityName: 'Rally',
            description: expect.stringContaining('Nothing spent.'),
        }));
    });

    it('the apostrophe slug law: "Commander\'s Strike" refuses as commanders_strike_refused', async () => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'superiorityDice' ? 0 : null));

        const result = await spendSuperiorityDieOnConfirm(makePlayerStats(), 'test-campaign', true, "Commander's Strike");

        expect(result.ok).toBe(false);
        expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            automationType: 'commanders_strike_refused',
            reason: 'no_dice_remaining',
        }));
    });

    it.each([
        ['a non-numeric string', 'abc'],
        ['an object', {}],
        ['a literal NaN', NaN],
        ['an infinite number', Infinity],
    ])('corrupt stored bucket (%s): refuses loudly with zero writes and NO W13=A row', async (_label, stored) => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'superiorityDice' ? stored : null));
        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const result = await spendSuperiorityDieOnConfirm(makePlayerStats(), 'test-campaign', true, 'Rally');

            expect(result.ok).toBe(false);
            expect(result.popup.payload.description).toContain('stored superiority-die counter is invalid');
            expect(result.popup.payload.description).toContain('Nothing spent.');
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                '[executeActionManeuvers] Refusing confirm spend — stored superiorityDice is not a finite number:',
                'TestFighter', stored,
            );
            expect(setRuntimeValue).not.toHaveBeenCalled();
            // A corrupt store is NOT a dice-exhausted row — no W13=A refusal row.
            expect(addEntry).not.toHaveBeenCalled();
        } finally {
            consoleErrorSpy.mockRestore();
        }
    });

    it('a numeric-string bucket is finite — it spends (finiteness, not typeof; no over-refusal)', async () => {
        getRuntimeValue.mockImplementation((_name, key) => (key === 'superiorityDice' ? '2' : null));

        const result = await spendSuperiorityDieOnConfirm(makePlayerStats(), 'test-campaign', true, 'Rally');

        expect(result.ok).toBe(true);
        expect(setRuntimeValue).toHaveBeenCalledWith('TestFighter', 'superiorityDice', 1, 'test-campaign');
    });

    it('the Relentless free-roll face: expendedDie=false → ok with ZERO pool reads/writes', async () => {
        const result = await spendSuperiorityDieOnConfirm(makePlayerStats(), 'test-campaign', false, 'Rally');

        expect(result.ok).toBe(true);
        expect(getRuntimeValue).not.toHaveBeenCalled();
        expect(setRuntimeValue).not.toHaveBeenCalled();
        expect(addEntry).not.toHaveBeenCalled();
    });
});