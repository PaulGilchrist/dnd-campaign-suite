// @maintained-by-ai 2026-12-18
// Behavioural contract suite for protectiveFieldHandler (Psi Warrior protective
// field): the psionic-energy spend gate (with its fleet-wide refusal row), the
// CLA-027 pool guards (explicit max:0 honored; corrupt stored value self-heals
// to max — guardedMindHandler resolveUses canon, fixpass#583),
// die+INT reduction composition, defender healing via findLastAttack/getCombatContext,
// and the popup/log copy. Collaborators are mocked; assertions pin observable
// behaviour only (runtime writes, log rows, returned popup payload, die-roll
// arguments) — never internal structure. Pure behaviour — no timers, no UI.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from './protectiveFieldHandler.js';
import * as runtimeState from '../../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../ui/logService.js';
import * as automationService from '../../../combat/automation/automationService.js';
import * as diceRoller from '../../../dice/diceRoller.js';
import * as damageUtils from '../../../rules/combat/damageUtils.js';
import * as applyHealing from '../../../rules/combat/applyHealing.js';
import * as damageRollback from '../../common/damageRollback.js';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../combat/automation/automationService.js', () => ({
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

vi.mock('../../../rules/combat/damageUtils.js', () => ({
    getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/applyHealing.js', () => ({
    applyHealingToTarget: vi.fn(),
}));

vi.mock('../../common/damageRollback.js', () => ({
    findLastAttack: vi.fn(),
}));

const campaignName = 'test-campaign';
const playerName = 'TestHero';

function makeAction(overrides = {}) {
    return {
        name: 'Protective Field',
        automation: { type: 'protective_field', ...overrides.automation },
        ...overrides,
    };
}

function makePlayerStats(overrides = {}) {
    return {
        name: playerName,
        abilities: [{ name: 'Intelligence', bonus: 3 }],
        _trackedResources: { psionicEnergy: { max: 6 } },
        ...overrides,
    };
}

describe('protectiveFieldHandler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        runtimeState.getRuntimeValue.mockReturnValue(6);
        runtimeState.setRuntimeValue.mockResolvedValue(undefined);
        logService.addEntry.mockResolvedValue(undefined);
        automationService.evaluateAutoExpression.mockReturnValue(6);
        diceRoller.rollExpression.mockReturnValue({ total: 4 });
        damageUtils.getCombatContext.mockResolvedValue({
            players: [{ name: 'TestHero', hp: 50, maxHp: 50 }],
        });
        damageRollback.findLastAttack.mockResolvedValue({
            attackEvent: { targetName: 'TestHero', attackerName: 'Goblin' },
            attackerName: 'Goblin',
            targetName: 'TestHero',
            primaryDamage: 12,
            secondaryDamage: 0,
            totalDamage: 12,
            damageTypes: ['slashing'],
        });
    });

    describe('spend gate', () => {
        it('refuses at zero psionic energy: refusal popup + refusal log row, no spend, no roll', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(0);

            const result = await handle(makeAction(), makePlayerStats(), campaignName, 'my-map');

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Protective Field');
            expect(result.payload.description).toContain('No Psionic Energy remaining');
            expect(result.payload.description).toContain('Short or Long Rest');
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(automationService.evaluateAutoExpression).not.toHaveBeenCalled();
            // W13=A (unlogged-refusal fix 2026-12-15): the refusal leaves exactly one
            // campaign-log row via the shared refusalLog helper (popup unchanged);
            // "no spend" still holds (no writes).
            expect(logService.addEntry).toHaveBeenCalledTimes(1);
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'automation',
                automationType: 'protective_field_refused',
                reason: 'no_psionic_energy',
                characterName: playerName,
                description: 'Protective Field refused: no Psionic Energy remaining (recharges on a Short or Long Rest). Nothing spent.',
            }));
        });

        // fixpass#583 (backlog run2#3550 ⚠): `?.max || 6` resurrected an
        // explicit max:0 pool. `??` honors the genuine 0: a re-armed (null)
        // pool against a zeroed max resolves to 0 and refuses — the
        // guardedMindHandler max:0 fixture semantics. Mutant-discriminating:
        // revert `??` to `||` → RED.
        it('honors an explicit max:0 pool — a re-armed zero-max pool refuses, not resurrects to 6', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(null);
            const playerStats = makePlayerStats({ _trackedResources: { psionicEnergy: { max: 0 } } });

            const result = await handle(makeAction(), playerStats, campaignName);

            expect(result.payload.description).toContain('No Psionic Energy remaining');
            expect(runtimeState.setRuntimeValue).not.toHaveBeenCalled();
            expect(diceRoller.rollExpression).not.toHaveBeenCalled();
            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                automationType: 'protective_field_refused',
                reason: 'no_psionic_energy',
            }));
        });
    });

    describe('activation', () => {
        it('rolls 1d<die size> against the authored die token and spends one use', async () => {
            const playerStats = makePlayerStats();

            await handle(makeAction(), playerStats, campaignName);

            expect(runtimeState.getRuntimeValue).toHaveBeenCalledWith(playerName, 'psionicEnergy', campaignName);
            expect(automationService.evaluateAutoExpression).toHaveBeenCalledWith('psionic_energy_die', playerStats);
            expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d6');
            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'psionicEnergy', 5, campaignName);
        });

        it('logs the ability_use row with the full description', async () => {
            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(logService.addEntry).toHaveBeenCalledWith(campaignName, expect.objectContaining({
                type: 'ability_use',
                characterName: playerName,
                abilityName: 'Protective Field',
                description: 'TestHero used Protective Field to reduce damage by 7 '
                    + '(Rolled 6 for 4 + INT 3). Damage reduced to TestHero.',
            }));
        });

        it('returns the automation_info popup with the composed description and action metadata', async () => {
            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.name).toBe('Protective Field');
            expect(result.payload.automationType).toBe('protective_field');
            expect(result.payload.automation).toEqual(makeAction().automation);
            expect(result.payload.description).toBe(
                'Protective Field: Reduce damage by <strong>7</strong> (Rolled 6 for 4 + INT 3). '
                + 'Psionic Energy: 5/6. Damage to TestHero reduced.'
            );
        });
    });

    describe('reduction calculation', () => {
        it('falls back to the die size when the roll is null', async () => {
            diceRoller.rollExpression.mockReturnValue(null);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            // dieValue falls back to 6 (the die size), intMod 3 => reduction 9
            expect(result.payload.description).toContain('<strong>9</strong>');
            expect(result.payload.description).toContain('Rolled 6 for 6');
        });

        it('treats a missing Intelligence ability as 0', async () => {
            const playerStats = makePlayerStats({ abilities: [] });

            const result = await handle(makeAction(), playerStats, campaignName);

            // dieValue 4, intMod 0 => reduction 4 (never NaN)
            expect(result.payload.description).toContain('<strong>4</strong>');
            expect(result.payload.description).toContain('+ INT 0');
        });

        it('uses the die size resolved from evaluateAutoExpression', async () => {
            automationService.evaluateAutoExpression.mockReturnValue(8);
            diceRoller.rollExpression.mockReturnValue({ total: 5 });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            // dieValue 5, intMod 3 => reduction 8, rolled on a d8
            expect(result.payload.description).toContain('<strong>8</strong>');
            expect(result.payload.description).toContain('Rolled 8 for 5');
            expect(diceRoller.rollExpression).toHaveBeenCalledWith('1d8');
        });
    });

    describe('healing', () => {
        it('heals the last attack target for the reduction', async () => {
            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(damageRollback.findLastAttack).toHaveBeenCalledWith(campaignName);
            expect(damageUtils.getCombatContext).toHaveBeenCalledWith(campaignName);
            expect(applyHealing.applyHealingToTarget).toHaveBeenCalledWith(
                expect.anything(),
                'TestHero',
                7,
                campaignName,
            );
        });

        it('skips healing when no attack is on record, and drops the defender sentence', async () => {
            damageRollback.findLastAttack.mockResolvedValue({
                attackEvent: null,
                attackerName: null,
                targetName: null,
                totalDamage: 0,
            });

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
            expect(result.payload.description).not.toContain('Damage to');
        });

        it('skips healing when the reduction is zero', async () => {
            diceRoller.rollExpression.mockReturnValue({ total: 0 });
            automationService.evaluateAutoExpression.mockReturnValue(0);
            const playerStats = makePlayerStats({ abilities: [{ name: 'Intelligence', bonus: 0 }] });

            await handle(makeAction(), playerStats, campaignName);

            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        });

        it('skips healing when the combat context is unavailable', async () => {
            // Lenient getCombatContext reads a transport failure as null ("no combat").
            damageUtils.getCombatContext.mockResolvedValue(null);

            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(applyHealing.applyHealingToTarget).not.toHaveBeenCalled();
        });
    });

    describe('resource display', () => {
        it('falls back to the default max when stored uses and tracking metadata are absent', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(null);
            const playerStats = makePlayerStats({ _trackedResources: undefined });

            const result = await handle(makeAction(), playerStats, campaignName);

            expect(result.payload.description).toContain('Psionic Energy: 5/6');
        });

        it('shows the tracked max from _trackedResources', async () => {
            const playerStats = makePlayerStats({
                _trackedResources: { psionicEnergy: { max: 8 } },
            });

            const result = await handle(makeAction(), playerStats, campaignName);

            // currentUses 6 (from runtime), decremented to 5, tracked max 8
            expect(result.payload.description).toContain('Psionic Energy: 5/8');
        });

        it('spends the last use at 1 down to 0', async () => {
            runtimeState.getRuntimeValue.mockReturnValue(1);

            await handle(makeAction(), makePlayerStats(), campaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(
                playerName, 'psionicEnergy', 0, campaignName,
            );
        });

        // fixpass#583 (backlog run2#3550 ⚠): the stored read lacked the
        // Number.isFinite gate — a corrupt stored value coerced to NaN, `NaN
        // <= 0` is false, and the spend wrote NaN. CLA-027 canon: a non-finite
        // stored value self-heals to max (the documented PP130 KEEP-with-basis
        // contract — not a refusal; the loud-refusal question is gated, stays
        // gated). Mutant-discriminating: drop the isFinite gate → RED.
        it.each([
            ['a non-numeric string', 'abc'],
            ['an object', {}],
            ['a literal NaN', NaN],
            ['an infinite number', Infinity],
        ])('self-heals a corrupt stored pool (%s) to the max — no NaN write', async (_label, stored) => {
            runtimeState.getRuntimeValue.mockReturnValue(stored);

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'psionicEnergy', 5, campaignName);
            expect(result.payload.description).toContain('Psionic Energy: 5/6');
        });

        it('honors a finite numeric-string stored value — finiteness, not typeof (no over-refusal)', async () => {
            runtimeState.getRuntimeValue.mockReturnValue('3');

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(runtimeState.setRuntimeValue).toHaveBeenCalledWith(playerName, 'psionicEnergy', 2, campaignName);
            expect(result.payload.description).toContain('Psionic Energy: 2/6');
        });
    });

    describe('error handling', () => {
        it('still returns the popup when the log row write rejects', async () => {
            logService.addEntry.mockRejectedValueOnce(new Error('log fail'));

            const result = await handle(makeAction(), makePlayerStats(), campaignName);

            expect(result.type).toBe('popup');
            expect(result.payload.type).toBe('automation_info');
            expect(result.payload.description).toContain('<strong>7</strong>');
        });

        it('propagates an energy-spend write failure instead of swallowing it', async () => {
            runtimeState.setRuntimeValue.mockRejectedValueOnce(new Error('write error'));

            await expect(
                handle(makeAction(), makePlayerStats(), campaignName)
            ).rejects.toThrow('write error');
        });
    });

    describe('feature name', () => {
        it('uses the action name, defaulting to Protective Field', async () => {
            const named = await handle(makeAction({ name: 'Custom Name' }), makePlayerStats(), campaignName);
            expect(named.payload.name).toBe('Custom Name');
            expect(named.payload.description).toContain('Custom Name');

            const unnamed = await handle({ automation: { type: 'protective_field' } }, makePlayerStats(), campaignName);
            expect(unnamed.payload.name).toBe('Protective Field');
        });
    });
});