// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// CLA-394: Zealous Presence (2024 Barbarian, buffExpression advantage_attacks_and_saves
// stored on the target's activeBuffs by buffToggle.toggleBuff) must grant advantage on
// the player save-prompt path: handlePlayerSaveDamage computePlayerSaveAdvantage →
// sendSavePrompt(advantage). buffToggle.js stays unmocked so the seam exercised is the
// real hasBuffEffect lookup; the buff mock is campaign-gated, so the advantage:true row
// also pins the campaignName threading through that unmocked seam (a dropped campaign
// argument ⇒ lookup miss ⇒ advantage:false ⇒ fail). The absent-buff control lives in
// handlePlayerSaveDamage.advantage-disadvantage.test.js; effect-vs-name matching lives
// in handleNpcSaveDamage.zealousPresence.test.js + buffToggle.test.js; the NPC auto-save
// lane lives in handleNpcSaveDamage.zealousPresence.test.js — none are duplicated here.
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
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { getHolyAuraTargets } from '../../../services/automation/handlers/buffs/holyAuraHandler.js';
import { createPlayerSaveDamageHandler } from './handlePlayerSaveDamage.js';
import { computeConditionEffects } from '../../../services/combat/conditions/conditionEffects.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';

const BASE_CONTEXT = {
    saveDc: 12,
    saveType: 'DEX',
    dcSuccess: 'half',
    damageType: 'Cold',
    targetName: 'War_Cleric',
};

const BASE_COMBAT_SUMMARY = {
    creatures: [{ name: 'War_Cleric', type: 'player' }],
};

function invokeHandler(handler, context = BASE_CONTEXT, combatSummary = BASE_COMBAT_SUMMARY) {
    return handler({ name: 'Frost Ray', formula: '3d6', total: 11, rolls: [4, 4, 3], modifier: 0, context: context, adjustedTotal: 11, combatSummary: combatSummary, displayRolls: [4, 4, 3] });
}

describe('handlePlayerSaveDamage — CLA-394 Zealous Presence save advantage', () => {
    const deps = {
        characterName: 'DraconicDragon',
        campaignName: 'test-campaign',
        characters: [{ name: 'War_Cleric' }],
        charactersRef: { current: [] },
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReset().mockReturnValue(null);
        deps.pendingSaves = {};
        computeConditionEffects.mockReturnValue({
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

    // Producer shape (zealousPresenceHandler → toggleBuff): name + effect +
    // duration + sourceCharacter = the buff-bearing Barbarian. The campaign gate
    // mirrors the real store read — hasBuffEffect must forward campaignName.
    function targetBuffs(buffHolder, buffs) {
        getRuntimeValue.mockImplementation((name, key, campaign) =>
            name === buffHolder && key === 'activeBuffs' && campaign === 'test-campaign' ? buffs : null);
    }

    // CLA-394 live fix was per-target attribution — the buff is stored on each
    // CHOSEN target's activeBuffs (the producer passes the barbarian as source:
    // zealousPresenceHandler.js:222-224), so the consumer must read the SAVE
    // TARGET's list (target name + campaign), never the source's. The negative
    // row places the buff on the source/caster (DraconicDragon — deps.
    // characterName and the buff's sourceCharacter, i.e. the buff list a broken
    // attribution would consult); the buff-absent control lives in
    // .advantage-disadvantage.test.js.
    it.each([
        ['War_Cleric', true],
        ['DraconicDragon', false],
    ])('per-target attribution: a Zealous Presence buff carried by %s yields advantage %s for the War_Cleric save prompt', async (buffHolder, expectedAdvantage) => {
        targetBuffs(buffHolder, [{
            name: 'Zealous Presence',
            effect: 'advantage_attacks_and_saves',
            duration: 'until_start_of_next_turn',
            sourceCharacter: 'DraconicDragon',
        }]);

        const handler = createPlayerSaveDamageHandler(deps);
        await invokeHandler(handler);

        expect(sendSavePrompt).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({ advantage: expectedAdvantage, targetName: 'War_Cleric' })
        );
    });
});