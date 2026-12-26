// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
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

import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { getHolyAuraTargets } from '../../../services/automation/handlers/buffs/holyAuraHandler.js';
import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { createPlayerSaveDamageHandler } from './handlePlayerSaveDamage.js';
import { computeConditionEffects } from '../../../services/combat/conditions/conditionEffects.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';

const BASE_CONTEXT = {
    saveDc: 13,
    saveType: 'DEX',
    dcSuccess: 'half',
    damageType: 'Fire',
    targetName: 'TestWizard',
};

const BASE_COMBAT_SUMMARY = {
    creatures: [{ name: 'TestWizard', type: 'player' }],
};

function invokeHandler(handler, context = BASE_CONTEXT, combatSummary = BASE_COMBAT_SUMMARY) {
    return handler({ name: 'Fire Bolt', formula: '1d10', total: 5, rolls: [6], modifier: 0, context: context, adjustedTotal: 5, combatSummary: combatSummary, displayRolls: [6] });
}

function mockConditionEffects(overrides = {}) {
    computeConditionEffects.mockReturnValue({
        autoRerollForSaves: false,
        autoRerollBonus: null,
        saveAdvantageCount: 0,
        saveAdvantageAbilities: null,
        ...overrides,
    });
}

describe('handlePlayerSaveDamage - advantage/disadvantage calculation', () => {
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestWizard' }],
        charactersRef: { current: [] },
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        vi.clearAllMocks();
        deps.pendingSaves = {};
        mockConditionEffects();
        getHolyAuraTargets.mockReturnValue([]);
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
        getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: false });
        isCircleOfPowerActive.mockReturnValue(false);
    });

    // One row per disadvantage OR-disjunct this handler owns. The rider
    // (disadvantage_on_next_save) and ability-scoped (ability_save_disadvantage,
    // MA-1352) sources are pinned in .targetEffects.test.js; the no-source
    // default (both flags false on the prompt + pending record) by the
    // exact-payload test in .test.js and the golden keyset in
    // .pending-data.test.js — do not re-add rows for those here.
    it.each([
        ['corona aura', () => getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true }), {}],
        ['elder champion aura', () => getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: true }), {}],
        ['metamagic Heightened Spell', () => {}, { metamagicHeighten: true }],
    ])('a single disadvantage source (%s) rides the pending data and the save prompt', async (_source, enable, contextOverrides) => {
        enable();

        const handler = createPlayerSaveDamageHandler(deps);
        await invokeHandler(handler, { ...BASE_CONTEXT, ...contextOverrides });

        // buildPendingData maps the resolved disadvantage onto metamagicHeighten.
        expect(deps.pendingSaves['test-guid-1234']).toHaveProperty('metamagicHeighten', true);
        expect(sendSavePrompt).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({
                targetName: 'TestWizard',
                saveType: 'DEX',
                saveDc: 13,
                disadvantage: true,
                advantage: false,
            })
        );
    });

    it('wires the aura and circle-of-power checks with the save target, damage type, and handler characterName', async () => {
        const handler = createPlayerSaveDamageHandler({ ...deps, characterName: 'CasterA' });
        await invokeHandler(handler, { ...BASE_CONTEXT, attackerName: 'CasterB' });

        // CLA-063 + 2026-11-04 range fix: the caller checks the save target and
        // damage type and must NOT force-skip the 60 ft aura measurement — the
        // util forks measured/map vs lenient/gridless itself.
        expect(getCoronaSaveDisadvantage).toHaveBeenCalledWith(
            expect.objectContaining({ targetName: 'TestWizard', damageType: 'Fire' })
        );
        expect(getCoronaSaveDisadvantage).not.toHaveBeenCalledWith(
            expect.objectContaining({ skipRangeCheck: expect.anything() })
        );
        // The elder champion attacker is the handler's own characterName, never
        // the context attackerName (the aura belongs to the caster).
        expect(getElderChampionSaveDisadvantage).toHaveBeenCalledWith(
            expect.objectContaining({ attackerName: 'CasterA', targetName: 'TestWizard' })
        );
        expect(isCircleOfPowerActive).toHaveBeenCalledWith('TestWizard', 'test-campaign');
    });

    // The advantage OR-disjuncts of computePlayerSaveAdvantage. The Zealous
    // Presence buff source is pinned in .zealousPresence.test.js; circle of
    // power (together with the simultaneous advantage+disadvantage face) in
    // .integration.test.js — the condition-effect sources are pinned here.
    // The mismatched-ability row pins the membership gate: a truthy but
    // non-matching list must NOT grant advantage (haste-style producers make
    // this a live production path, not a theoretical one).
    it.each([
        ['saveAdvantageCount > 0', () => mockConditionEffects({ saveAdvantageCount: 1 }), true],
        ['saveAdvantageAbilities includes the save ability (DEX on a DEX save)', () => mockConditionEffects({ saveAdvantageAbilities: ['DEX'] }), true],
        ['saveAdvantageAbilities for another ability (CON on a DEX save)', () => mockConditionEffects({ saveAdvantageAbilities: ['CON'] }), false],
    ])('resolves save advantage from condition effects — %s → advantage %s', async (_source, enable, expectedAdvantage) => {
        enable();

        const handler = createPlayerSaveDamageHandler(deps);
        await invokeHandler(handler);

        expect(sendSavePrompt).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({ advantage: expectedAdvantage, disadvantage: false })
        );
    });

    // Owner ruling 2026-12-19 Q1 + S160 (run2#1661 — census-first
    // 2026-12-23): the dead restoreBalance counter (which re-gated stacked
    // sources through a >1 count, cancelling a rider + one aura counted as 1)
    // is deleted; the OR chain is the one canonical shape — every source
    // rides, stack or single. ALL five disadvantage sources on at once: a
    // count-based cancellation creeping back fails this row (the single-source
    // rows above pin each disjunct individually). The prompt lane never drains
    // the rider te (it stays live through the prompt; the roll lane's
    // drain-to-evict face is pinned in useLoggedDiceRollSaves.restore-balance.test.js).
    it('every stacked disadvantage source rides the save prompt (no count, no counter can cancel)', async () => {
        getRuntimeValue.mockImplementation((key, subKey) =>
            key === 'campaign' && subKey === 'targetEffects'
                ? [
                    { target: 'TestWizard', effect: 'disadvantage_on_next_save' },
                    { target: 'TestWizard', effect: 'ability_save_disadvantage', ability: 'DEX' },
                ]
                : null);
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true });
        getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: true });

        const handler = createPlayerSaveDamageHandler(deps);
        await invokeHandler(handler, { ...BASE_CONTEXT, metamagicHeighten: true });

        expect(deps.pendingSaves['test-guid-1234']).toHaveProperty('metamagicHeighten', true);
        expect(sendSavePrompt).toHaveBeenCalledWith(
            'test-campaign',
            expect.objectContaining({ disadvantage: true })
        );
    });

    // Retired (owner ruling 2026-12-19 Q1): 'restoreBalance cancels disadvantage
    // from a single aura source' pinned the deleted counter's cancel branch — an
    // unreachable face with no producer. The counter-free reality (a single
    // source is NEVER cancelled) is pinned in its strongest form by the
    // 'a single disadvantage source (corona aura)' row above: exact
    // pending-data + save-prompt values.
});
