// @maintained-by-ai 2026-12-23
// Scope note (2026-12-23 audit): the player-target death-save/currentHitPoints
// tests this file was created for were REMOVED with a dead-code report — that
// branch (writeDamageResults' `target.type === 'player'` leg) is unreachable in
// production (the sole dispatcher, useLoggedDiceRollDamage.js:144, routes only
// type:'npc' targets here) and the engine's live player path (applyDamage.js
// logDamageApplication) owns those writes; the dispatcher-seam death-save
// behavior is authoritatively pinned by useLoggedDiceRollDamage.death-saves.test.js
// and applyDamage.test.js. What remains pins this handler's reachable contract:
// apply-option threading, the secondary-damage math, and the save→damage wiring.
// Fixtures use NPC targets — the only shape the dispatcher can deliver.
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
    hasIgnoreResistance: vi.fn(() => false),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
    evaluateAutoExpression: vi.fn(() => 0),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    hasPotentCantrip: vi.fn(() => false),
    hasSoulstitchProtection: vi.fn(() => false),
    clearSoulstitchStamp: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(() => ({ disadvantage: false })),
}));

vi.mock('../../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(async () => ({ disadvantage: false })),
}));

vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(() => false),
}));

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// Mirrors the real damage-after-save/evasion semantics: half damage only with
// evasion + dcSuccess 'half'; otherwise full damage on a failed save.
vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success) => (success ? 0 : total)),
    computeDamageAfterEvasion: vi.fn((total, success, dcSuccess, evasion) => {
        if (evasion && dcSuccess === 'half') return success ? 0 : Math.floor(total / 2);
        return success ? 0 : total;
    }),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    normalizeSaveType: vi.fn((t) => t),
}));

import { rollExpression } from '../../../services/dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { hasIgnoreResistance } from '../../../services/combat/automation/automationService.js';
import { hasPotentCantrip } from '../loggedDiceRollUtils.js';
import { applyDamageToTarget, rollSaveForCreature } from '../../../services/rules/combat/applyDamage.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

describe('handleNpcSaveDamage - apply-option threading and save math', () => {
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [
            { name: 'TestWizard' },
            { name: 'Goblin', computedStats: { evasionEffects: [] } },
        ],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    const defaultSaveResult = { roll: 12, total: 14, bonus: 2, success: false, rawRolls: [12] };
    const defaultContext = {
        targetName: 'Goblin',
        saveDc: 12,
        saveType: 'dex',
        dcSuccess: 'none',
        damageType: 'fire',
        attackerName: 'TestWizard',
    };
    const defaultCombatSummary = {
        creatures: [{ name: 'Goblin', type: 'npc', currentHp: 10, maxHp: 10 }],
    };
    const secondaryCtx = {
        autoDamageSecondaryFormula: '1d6',
        autoDamageSecondaryDamageType: 'fire',
    };
    const potentCantripCtx = {
        ...secondaryCtx,
        isCantrip: true,
        // fixpass#1114 (S9 F1): the SAVE face is edition-blind — both editions
        // grant the save half (2014 PHB Evoker lv6 / 2024 PHB Evoker lv3); the
        // 2014 marker pins the 2014 save face (the miss face is the
        // edition-gated one, attackPostProcessing.js processPotentCantrip).
        playerStats: { rules: '5e', automation: { passives: [{ type: 'potent_cantrip' }] } },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        // mockClear does not reset implementations — restore defaults the
        // factory declares for mocks individual tests override.
        rollExpression.mockReturnValue({ total: 10, rolls: [6, 4], modifier: 0 });
        rollSaveForCreature.mockReturnValue(defaultSaveResult);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 10, newHp: 3, damageReduced: false });
        getRuntimeValue.mockReturnValue(null);
        hasIgnoreResistance.mockReturnValue(false);
        hasPotentCantrip.mockReturnValue(false);
    });

    function run(contextOverride = {}) {
        return createNpcSaveDamageHandler(deps)({
            name: 'Fire Bolt',
            formula: '1d10',
            total: 10,
            rolls: [6, 4],
            modifier: 0,
            context: { ...defaultContext, ...contextOverride },
            adjustedTotal: 10,
            combatSummary: defaultCombatSummary,
        });
    }

    const setCallsFor = (prop) => setRuntimeValue.mock.calls.filter((call) => call[1] === prop);

    it('does not initialize death saves when an NPC target drops to 0 HP', async () => {
        applyDamageToTarget.mockResolvedValue({ finalDamage: 10, newHp: 0, damageReduced: false });

        await run();

        expect(setCallsFor('deathSaves')).toHaveLength(0);
        expect(setCallsFor('deathFailures')).toHaveLength(0);
    });

    it('threads the player feat flag into every applyDamageToTarget call, with and without secondary damage', async () => {
        for (const hasFeat of [true, false]) {
            hasIgnoreResistance.mockReturnValue(hasFeat);

            // No secondary: the primary is the only apply call.
            applyDamageToTarget.mockClear();
            await run({ playerStats: { name: 'TestWizard' } });
            expect(applyDamageToTarget.mock.calls[0][4].ignoreResistance).toBe(hasFeat);

            // With secondary damage: the secondary applies first, then the primary.
            applyDamageToTarget.mockClear();
            applyDamageToTarget.mockResolvedValueOnce({ finalDamage: 4, newHp: 9, damageReduced: false });
            await run({ ...secondaryCtx, playerStats: { name: 'TestWizard' } });
            expect(applyDamageToTarget.mock.calls[0][4].ignoreResistance).toBe(hasFeat);
            expect(applyDamageToTarget.mock.calls[1][4].ignoreResistance).toBe(hasFeat);
        }
    });

    it('halves secondary cantrip damage only when the secondary save succeeds', async () => {
        hasPotentCantrip.mockReturnValue(true);

        for (const secondarySuccess of [true, false]) {
            applyDamageToTarget.mockClear();
            rollSaveForCreature
                .mockReturnValueOnce(defaultSaveResult)
                .mockReturnValueOnce({ roll: 15, total: 17, bonus: 2, success: secondarySuccess, rawRolls: [15] });
            rollExpression.mockReturnValueOnce({ total: 8, rolls: [5, 3], modifier: 0 });

            await run(potentCantripCtx);

            // Secondary apply is the first call: floor(8/2) = 4 on success, full 8 on failure,
            // and it always skips concentration tracking.
            const secondaryCall = applyDamageToTarget.mock.calls[0];
            expect(secondaryCall[2]).toBe(secondarySuccess ? 4 : 8);
            expect(secondaryCall[4]).toEqual(expect.objectContaining({ skipConcentration: true }));
        }
    });

    it('carries the combined primary+secondary total as concentrationTotalDamage only when secondary damage exists', async () => {
        // With secondary: the combined total = primary 10 + secondary applied 5.
        applyDamageToTarget.mockResolvedValueOnce({ finalDamage: 5, newHp: 8, damageReduced: false });
        await run(secondaryCtx);
        expect(applyDamageToTarget.mock.calls[1][4]).toEqual(
            expect.objectContaining({ concentrationTotalDamage: 15 }),
        );

        // Without secondary: the key is absent entirely.
        applyDamageToTarget.mockClear();
        await run();
        expect(applyDamageToTarget.mock.calls[0][4].concentrationTotalDamage).toBeUndefined();
    });

    it('applies the full roll on a failed dcSuccess=half save and zero on a success — no halving without an evasion effect', async () => {
        for (const [success, expectedDamage] of [[false, 10], [true, 0]]) {
            applyDamageToTarget.mockClear();
            rollSaveForCreature.mockReturnValue({ ...defaultSaveResult, success });

            await run({ dcSuccess: 'half' });

            expect(applyDamageToTarget.mock.calls[0][2]).toBe(expectedDamage);
        }
    });
});