// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../services/rules/features/viciousMockeryService.js', () => ({
    triggerViciousMockeryForGeneric: vi.fn(() => Promise.resolve()),
}));
vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
    rollExpressionDoubled: vi.fn(),
    formatDamageFormula: vi.fn((formula) => formula),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
    evaluateAutoExpression: vi.fn(),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    hasPotentCantrip: vi.fn(),
    hasSoulstitchProtection: vi.fn(),
    clearSoulstitchStamp: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(),
}));

vi.mock('../../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(),
}));

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? 0 : total),
    computeDamageAfterEvasion: vi.fn((total, success, dcSuccess, evasion) => {
        if (evasion && dcSuccess === 'half') return success ? 0 : Math.floor(total / 2);
        return success ? 0 : total;
    }),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    normalizeSaveType: vi.fn((t) => t),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { playerIsImmuneToCondition } from '../../../services/combat/automation/automationService.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { handleOverchannelSelfDamage } from './handleOverchannelSelfDamage.js';
import { applyDamageToTarget, rollSaveForCreature } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

describe('handleNpcSaveDamage - advanced scenarios', () => {
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [
            { name: 'TestWizard' },
            { name: 'Goblin', computedStats: { saveBonuses: { con: 2 }, evasionEffects: [] } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    const failedSave = { roll: 12, total: 14, bonus: 2, success: false, rawRolls: [12] };
    const successSave = { roll: 18, total: 20, bonus: 2, success: true, rawRolls: [18] };
    const defaultApplyResult = { finalDamage: 10, newHp: 3, damageReduced: false };
    const defaultContext = {
        targetName: 'Goblin',
        saveDc: 12,
        saveType: 'dex',
        dcSuccess: 'none',
        damageType: 'fire',
        isSpellDamage: true,
    };
    const defaultCombatSummary = {
        creatures: [{ name: 'Goblin', type: 'npc', currentHp: 13, maxHp: 13 }],
    };

    beforeEach(() => {
        vi.clearAllMocks();
        // Default world: no stored conditions/state, no aura disadvantage, no
        // circle of power, failed save, 10 damage landing (newHp 3 of 13).
        getRuntimeValue.mockReset().mockReturnValue(null);
        setRuntimeValue.mockReset().mockImplementation(() => Promise.resolve());
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
        getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: false });
        isCircleOfPowerActive.mockReturnValue(false);
        rollSaveForCreature.mockReturnValue(failedSave);
        applyDamageToTarget.mockResolvedValue(defaultApplyResult);
    });

    function createFn(characters) {
        return createNpcSaveDamageHandler(characters ? { ...deps, characters } : deps);
    }

    function callHandler(fn, contextOverride = {}, combatSummaryOverride = null) {
        return fn({ name: 'Fire Bolt', formula: '1d10', total: 10, rolls: [6, 4], modifier: 0, context: { ...defaultContext, ...contextOverride }, adjustedTotal: 10, combatSummary: combatSummaryOverride || defaultCombatSummary });
    }

    function goblinWith(saveModifiers) {
        return [
            { name: 'TestWizard' },
            {
                name: 'Goblin',
                computedStats: { saveBonuses: { con: 2 }, evasionEffects: [] },
                saveModifiers,
            },
        ];
    }

    const againstSpellAdvantage = [{ target: 'saving_throw', effect: 'advantage', condition: 'against_spell' }];

    // Core popup fields (type/name/formula/target/DC/save type/finalDamage) are
    // pinned in handleNpcSaveDamage.test.js; this lane covers the extended view.
    describe('popup data', () => {
        it('carries full save result, HP after, and damage-reduced flag on a failed save', async () => {
            applyDamageToTarget.mockResolvedValue({ finalDamage: 5, newHp: 8, damageReduced: true });

            await callHandler(createFn());

            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                type: 'save-damage',
                saveResult: expect.objectContaining(failedSave),
                finalDamage: 5,
                damageReduced: true,
                targetCurrentHp: 8,
                targetMaxHp: 13,
                forcedMode: 'normal',
            }));
        });

        // CLA-063: the corona util is async — the lane must AWAIT it. A Promise is
        // truthy but carries no .disadvantage, so this pins the await fix.
        it('CLA-063: awaited corona payload forces disadvantage mode', async () => {
            getCoronaSaveDisadvantage.mockResolvedValue({ disadvantage: true });

            await callHandler(createFn());

            expect(getCoronaSaveDisadvantage).toHaveBeenCalledWith(expect.objectContaining({
                targetName: 'Goblin',
                damageType: 'fire',
            }));
            // 2026-11-04 range fix: callers no longer force-skip the 60 ft aura
            // measurement; the util forks measured/map vs lenient/gridless itself.
            expect(getCoronaSaveDisadvantage).not.toHaveBeenCalledWith(
                expect.objectContaining({ skipRangeCheck: expect.anything() })
            );
            expect(deps.setPopupHtml.mock.calls[0][0].forcedMode).toBe('disadvantage');
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'dex', 12, true, false);
        });

        it('forcedMode is advantage when saveModifiers grant advantage, and disadvantage wins when both apply', async () => {
            await callHandler(createFn(goblinWith(againstSpellAdvantage)));

            expect(deps.setPopupHtml.mock.calls[0][0].forcedMode).toBe('advantage');
            expect(rollSaveForCreature).toHaveBeenCalledWith(expect.any(Object), 'dex', 12, false, true);

            // Same advantage source, now stacked with corona disadvantage.
            deps.setPopupHtml.mockClear();
            rollSaveForCreature.mockClear();
            getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true });

            await callHandler(createFn(goblinWith(againstSpellAdvantage)));

            expect(deps.setPopupHtml.mock.calls[0][0].forcedMode).toBe('disadvantage');
        });

        it('flags isCrit on both popup and log when isAutoCrit is true', async () => {
            await callHandler(createFn(), { isAutoCrit: true });

            expect(deps.setPopupHtml.mock.calls[0][0].isCrit).toBe(true);
            const rollRow = deps.logEntry.mock.calls.find(c => c[0].rollType === 'save-damage')[0];
            expect(rollRow.isCrit).toBe(true);
        });
    });

    describe('threshold tracking', () => {
        // The hp_change row carries the honest delta/currentHp plus the threshold
        // stamp only when the crossing happens at this seam (writeDamageResults).
        it.each([
            ['crossing the bloodied halfway point', { finalDamage: 8, newHp: 5, damageReduced: false },
                { delta: -8, currentHp: 5, isUnconscious: false, threshold: 'bloodied' }],
            ['dropping to 0 HP', { finalDamage: 13, newHp: 0, damageReduced: false },
                { delta: -13, currentHp: 0, isUnconscious: true }],
        ])('stamps the hp_change row on %s', async (_label, applyResult, expectedRow) => {
            applyDamageToTarget.mockResolvedValue(applyResult);

            await callHandler(createFn());

            const hpEntry = addEntry.mock.calls.find(c => c[1]?.type === 'hp_change')?.[1];
            expect(hpEntry).toMatchObject({ type: 'hp_change', targetName: 'Goblin', ...expectedRow });
        });

        it('does not track threshold when already bloodied and still bloodied', async () => {
            // Start at 6 HP (already bloodied out of 13), take 2 damage → 4 HP
            const combatSummary = {
                creatures: [{ name: 'Goblin', type: 'npc', currentHp: 6, maxHp: 13 }],
            };
            applyDamageToTarget.mockResolvedValue({ finalDamage: 2, newHp: 4, damageReduced: false });

            await callHandler(createFn(), {}, combatSummary);

            expect(addEntry.mock.calls[0][1].threshold).toBeUndefined();
        });
    });

    // Immunity verdicts and the suppression trace are owned by
    // handleNpcSaveDamage.condition-immunity-suppression.test.js — this lane
    // pins only the verdict-false landing face (every effect lands, in order).
    describe('status effects on failed save', () => {
        it('applies all status effects to the target active conditions on a failed save', async () => {
            playerIsImmuneToCondition.mockReturnValue(false);
            // Accumulating store so the lane's read-filter-append sees its own
            // writes — the default null-returning mock would lose each prior
            // effect and mask a dropped-effect implementation.
            let conditions = null;
            getRuntimeValue.mockImplementation((name, key) =>
                name === 'Goblin' && key === 'activeConditions' ? conditions : null);
            setRuntimeValue.mockImplementation((name, key, value) => {
                if (name === 'Goblin' && key === 'activeConditions') conditions = value;
                return Promise.resolve();
            });

            await callHandler(createFn(), { statusEffects: ['poisoned', 'benumbed'] });

            expect(conditions).toEqual(['poisoned', 'benumbed']);
        });

        it('does not apply status effects when save succeeds', async () => {
            rollSaveForCreature.mockReturnValue(successSave);
            applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 13, damageReduced: false });

            await callHandler(createFn(), { statusEffects: ['poisoned'], dcSuccess: 'half' });

            expect(setRuntimeValue.mock.calls.some(
                (call) => call[0] === 'Goblin' && call[1] === 'activeConditions'
            )).toBe(false);
        });
    });

    describe('lastAttack data', () => {
        it('stamps campaign lastAttack with attacker info and save-roll details', async () => {
            await callHandler(createFn(), { attackerName: 'TestWizard' });

            const lastAttack = setRuntimeValue.mock.calls.find(
                (call) => call[1] === 'lastAttack'
            )[2];
            expect(lastAttack).toEqual(expect.objectContaining({
                attackerName: 'TestWizard',
                targetName: 'Goblin',
                rollType: 'attack',
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'failure',
                actualDamage: 10,
                d20: 12,
                d20Rolls: [12],
                bonus: 2,
                total: 14,
            }));
        });

        it('stamps attackerName as null and refuses loudly when context omits it', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

            await callHandler(createFn(), {});

            const lastAttack = setRuntimeValue.mock.calls.find(
                (call) => call[1] === 'lastAttack'
            )[2];
            expect(lastAttack.attackerName).toBeNull();
            // No-fallback law: a missing attacker is a loud contract + honest
            // null stamp, never a silent fabricated claim.
            expect(errSpy).toHaveBeenCalledWith(
                '[handleNpcSaveDamage] lastAttack missing required fields:',
                expect.objectContaining({ targetName: 'Goblin', characterName: 'TestWizard' })
            );
            errSpy.mockRestore();
        });
    });

    describe('endInvisibilityOnHostileAction', () => {
        it('calls endInvisibilityOnHostileAction when damage is applied', async () => {
            await callHandler(createFn());

            expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestWizard', 'test-campaign');
        });

        it('does not call endInvisibilityOnHostileAction when no damage applied', async () => {
            rollSaveForCreature.mockReturnValue(successSave);
            applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 13, damageReduced: false });

            await callHandler(createFn());

            expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
        });
    });

    describe('handleOverchannelSelfDamage', () => {
        it('threads the cast context, the lane log writer and the character list into handleOverchannelSelfDamage', async () => {
            await callHandler(createFn());

            expect(handleOverchannelSelfDamage).toHaveBeenCalledWith(
                'TestWizard',
                'test-campaign',
                expect.objectContaining(defaultContext),
                deps.logEntry,
                deps.characters
            );
        });
    });
});