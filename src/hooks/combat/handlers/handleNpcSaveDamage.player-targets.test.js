// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Scope note (2026-12-26 trim): the player-target death-save/currentHitPoints
// tests this file was created for were REMOVED with a dead-code report — the
// sole dispatcher (useLoggedDiceRollDamage.js:144) routes ONLY type:'npc'
// primaries here, so writeDamageResults' `target.type === 'player'` leg is
// unreachable in production; death-save initialization is authoritatively owned
// by useLoggedDiceRollDamage.death-saves.test.js + applyDamage.test.js. This
// pass also dropped the NPC death-save negative pin on that dead branch and the
// redundant "full damage on a failed dcSuccess=half save / zero on success"
// pair (the armed+halved face and the incapacitated denial face are owned by
// handleNpcSaveDamage.test.js; the dcSuccess-'none' face by
// useLoggedDiceRollDamage.evasion.test.js; success→0 by the core file's hp-
// tracking pin) — replaced by the one evasion face NOTHING else pins: empty or
// saveType-mismatched evasionEffects never arm evasion. What remains pins this
// handler's reachable contract: apply-option threading (ignoreResistance), the
// secondary-damage math (potent-cantrip half + combined concentrationTotal-
// Damage), and evasion denial. Fixtures use NPC targets — the only shape the
// dispatcher can deliver. (File name is a historical artifact of the removed
// player-target tests.)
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
import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { hasIgnoreResistance } from '../../../services/combat/automation/automationService.js';
import { hasPotentCantrip } from '../loggedDiceRollUtils.js';
import { applyDamageToTarget, rollSaveForCreature } from '../../../services/rules/combat/applyDamage.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

describe('handleNpcSaveDamage - apply-option threading, secondary math, and evasion denial', () => {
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

    function run(contextOverride = {}, characters = deps.characters) {
        return createNpcSaveDamageHandler({ ...deps, characters })({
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

    // The evasion DENIAL faces nothing else pins: the ARMED face (matching
    // evasionEffects + failed 'half' save → half) and the incapacitated denial
    // are owned by handleNpcSaveDamage.test.js; the dcSuccess-'none' face by
    // useLoggedDiceRollDamage.evasion.test.js. Empty or saveType-mismatched
    // evasionEffects must NEVER arm evasion (5e: Evasion is Dexterity-scoped) —
    // a failed 'half' save pays full damage and writes no evasion ledger entry.
    it.each([
        ['empty evasionEffects', []],
        ['evasionEffects scoped to another save type', [{ saveType: 'con' }]],
    ])('%s: a failed dcSuccess=half save pays full damage with no evasion ledger entry', async (_label, evasionEffects) => {
        await run({ dcSuccess: 'half' }, [
            deps.characters[0],
            { name: 'Goblin', computedStats: { evasionEffects } },
        ]);

        expect(applyDamageToTarget.mock.calls[0][2]).toBe(10);
        expect(deps.logEntry.mock.calls.some(c => c[0].rollType === 'evasion')).toBe(false);
    });
});