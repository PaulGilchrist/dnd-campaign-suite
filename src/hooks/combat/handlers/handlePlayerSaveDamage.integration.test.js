// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Composite coverage only: registration-before-prompt ordering (race guard)
// and simultaneous advantage + disadvantage riding the SAME prompt (the two
// flags are computed independently — neither cancels the other).
// Payload contract, isSpellDamage marker, custom-attacker prompt surface,
// logging, popup, pending-data shape (incl. the pending record's resolved
// attackerName), adv/dis individually and overchannel live in the lane
// siblings (.test.js, .logging, .pending-data, .advantage-disadvantage,
// .targetEffects).
import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('../../../services/automation/handlers/buffs/holyAuraHandler.js', () => ({
    getHolyAuraTargets: vi.fn(),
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

vi.mock('../../../services/combat/conditions/conditionEffects.js', () => ({
    computeConditionEffects: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/combat/auras/pendingSaveRegistry.js', () => ({
    registerPendingSavePrompt: vi.fn(),
}));

vi.mock('../../../services/combat/auras/pendingPopupRegistry.js', () => ({
    registerPendingPopupSetter: vi.fn(),
}));

vi.mock('../../useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { createPlayerSaveDamageHandler } from './handlePlayerSaveDamage.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { computeConditionEffects } from '../../../services/combat/conditions/conditionEffects.js';
import { getHolyAuraTargets } from '../../../services/automation/handlers/buffs/holyAuraHandler.js';
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { registerPendingSavePrompt } from '../../../services/combat/auras/pendingSaveRegistry.js';
import { registerPendingPopupSetter } from '../../../services/combat/auras/pendingPopupRegistry.js';

const DEFAULT_CONTEXT = {
    saveDc: 15,
    saveType: 'CON',
    dcSuccess: 'half',
    damageType: 'Poison',
    targetName: 'TestWizard',
};

const DEFAULT_COMBAT_SUMMARY = {
    creatures: [{ name: 'TestWizard', type: 'player' }],
};

function invokeHandler(handler, context = DEFAULT_CONTEXT) {
    return handler({
        name: 'Acid Arrow',
        formula: '4d4',
        total: 10,
        rolls: [3, 4, 2, 1],
        modifier: 0,
        context,
        adjustedTotal: 10,
        combatSummary: DEFAULT_COMBAT_SUMMARY,
        displayRolls: [3, 4, 2, 1],
    });
}

describe('handlePlayerSaveDamage - composite save prompt flows', () => {
    let deps;

    beforeEach(() => {
        vi.clearAllMocks();
        deps = {
            characterName: 'TestWizard',
            campaignName: 'test-campaign',
            characters: [{ name: 'TestWizard' }],
            charactersRef: { current: [] },
            setPopupHtml: vi.fn(),
            logEntry: vi.fn(),
            pendingSaves: {},
        };
        getRuntimeValue.mockReturnValue(null);
        computeConditionEffects.mockReturnValue({
            restoreBalance: false,
            autoRerollForSaves: false,
            autoRerollBonus: null,
            saveAdvantageCount: 0,
            saveAdvantageAbilities: null,
        });
        getHolyAuraTargets.mockReturnValue([]);
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
        getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: false });
        isCircleOfPowerActive.mockReturnValue(false);
    });

    it('registers the pending prompt and popup setter BEFORE sending the prompt (a player response can never arrive before registration)', async () => {
        const handler = createPlayerSaveDamageHandler(deps);
        await invokeHandler(handler);

        // Race guard: registration must precede the prompt send. The
        // registration CALLS themselves and the true return are pinned in
        // .test.js ("runs the full prompt sequence once ... returns true").
        expect(registerPendingSavePrompt.mock.invocationCallOrder[0]).toBeLessThan(
            sendSavePrompt.mock.invocationCallOrder[0]
        );
        expect(registerPendingPopupSetter.mock.invocationCallOrder[0]).toBeLessThan(
            sendSavePrompt.mock.invocationCallOrder[0]
        );
    });

    it('sends advantage and disadvantage together when both sources apply — neither flag cancels the other', async () => {
        isCircleOfPowerActive.mockReturnValue(true);
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true });

        const handler = createPlayerSaveDamageHandler(deps);
        await invokeHandler(handler, { ...DEFAULT_CONTEXT, attackerName: 'Goblin' });

        // Circle of power (advantage) and corona aura (disadvantage) are
        // computed by independent OR-chains — a cancellation creeping into
        // either chain fails this row. The pending record's resolved
        // attackerName is pinned in .pending-data.test.js; the prompt's
        // sourceAttackerName surface in .test.js.
        expect(sendSavePrompt).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({
                advantage: true,
                disadvantage: true,
            })
        );
    });
});
