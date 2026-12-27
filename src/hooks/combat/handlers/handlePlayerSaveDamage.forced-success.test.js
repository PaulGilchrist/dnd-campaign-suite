// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:36:02
// Owner file for the applyForcedSuccessSave popup APPLY-RESULT contract in
// handlePlayerSaveDamage (fixpass#652 — the forced-success sibling of #646's
// landed primary-leg fixes): the save is FORCED to succeed (Careful Spell /
// Contact Patron), but the APPLY is a full engine apply — resistance/immunity
// shrink it, a zero-HP interceptor owns damageDealt instead of finalDamage,
// and a corrupt-HP/unusable-raw leg REFUSES (null; applyDamage.js:1288/:1324).
// The popup must claim exactly what the engine applied: the
// resolveAppliedDamage contract + the >0 engine-processed gate + the engine's
// own damageReduced — never the PRE-APPLY autoSuccessDamage input under a
// constant true. The old happy-path pins masked the divergence by mocking
// finalDamage === autoSuccessDamage; both faces below drive the engine output
// away from the raw. Happy-path popup pins live in
// ../useLoggedDiceRollDamage.{careful-spell,auto-save}.test.js; bail-outs in
// handlePlayerSaveDamage.early-paths.test.js; the invisibility GATE on the
// same engine rows (and the null face's loud-error silence) live in
// handlePlayerSaveDamage.endInvisibility.test.js — the popup CLAIMS are
// owned here.
// Mutant-discriminating: revert the popup stamps to raw/constant → both faces
// go RED (the refusal face also loses the loud #613 contract); revert the
// claim read to applyResult.finalDamage → the intercept row goes RED (it
// carries NO finalDamage key — the applied amount rides damageDealt).

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    // Real buffToggle/deathWardHandler modules import setRuntimeValue from here.
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

// Consumers: handlePlayerSaveDamage + damageHandlerUtils — keep every named export.
vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(() => false),
    evaluateAutoExpression: vi.fn(),
    hasGreatWeaponFighting: vi.fn(() => false),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

// Consumer: damageHandlerUtils (applyMinDamageAdjustment only).
vi.mock('../../loggedDiceRollUtils.js', () => ({
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(),
}));

vi.mock('../../../services/combat/auras/elderChampionAuraUtils.js', () => ({
    getElderChampionSaveDisadvantage: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: vi.fn(() => false),
}));

vi.mock('../../../services/automation/handlers/buffs/holyAuraHandler.js', () => ({
    getHolyAuraTargets: vi.fn(() => []),
}));

vi.mock('./handleOverchannelSelfDamage.js', () => ({
    handleOverchannelSelfDamage: vi.fn(),
}));

// Consumer: real deathWardHandler/combatData modules.
vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// Mirrors the real computeDamageAfterSave: save success with dcSuccess 'half'
// still pays half damage — the raw autoSuccessDamage input must stay honest.
vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((rawDamage, saveSuccess, dcSuccess) => {
        if (!saveSuccess) return rawDamage;
        if (dcSuccess === 'half') return Math.floor(rawDamage / 2);
        if (dcSuccess === 'full') return rawDamage;
        return 0;
    }),
    applyDamageToTarget: vi.fn(),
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
    getAllyList: vi.fn(() => ['Ally1']),
}));

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { createPlayerSaveDamageHandler } from './handlePlayerSaveDamage.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { computeConditionEffects } from '../../../services/combat/conditions/conditionEffects.js';

// The careful-spell route: ally-listed player target, dcSuccess 'half'.
const CAREFUL_CONTEXT = { saveDc: 11, saveType: 'DEX', dcSuccess: 'half', damageType: 'Fire', targetName: 'Ally1', metamagicCareful: true };

const invoke = (handler) => handler({
    name: 'Fire Bolt',
    formula: '1d10',
    total: 5,
    rolls: [6],
    modifier: 0,
    context: CAREFUL_CONTEXT,
    // adjustedTotal 5 with dcSuccess 'half' → autoSuccessDamage 2 is the
    // PRE-APPLY input the engine receives; it is NOT the applied claim.
    adjustedTotal: 5,
    combatSummary: { creatures: [{ name: 'Ally1', type: 'player' }] },
    displayRolls: [6],
});

describe('handlePlayerSaveDamage - forced-success popup apply-result honesty (#652)', () => {
    const makeDeps = () => ({
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestWizard' }],
        charactersRef: { current: [] },
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    });

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
        computeConditionEffects.mockReturnValue({
            restoreBalance: false,
            autoRerollForSaves: false,
            autoRerollBonus: null,
            autoRerollCondition: null,
            saveAdvantageCount: 0,
            saveAdvantageAbilities: null,
        });
    });

    it('engine refusal: popup claims NO damage — finalDamage null, damageApplied false, loud #613 contract', async () => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        applyDamageToTarget.mockResolvedValue(null);
        const deps = makeDeps();

        const result = await invoke(createPlayerSaveDamageHandler(deps));

        expect(result).toBe(true);
        // #613's contract fires loudly — a refusal is never a silent claim.
        expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
        const popup = deps.setPopupHtml.mock.calls[0][0];
        // The old stamps claimed the raw autoSuccessDamage (2) + a constant
        // damageApplied true — a damage verdict the engine never made.
        expect(popup.finalDamage).toBeNull();
        expect(popup.damageApplied).toBe(false);
        expect(popup.damageReduced).toBeUndefined();
        errSpy.mockRestore();
    });

    it.each([
        {
            face: 'resistance-reduced hit (engine halved the raw on finalDamage)',
            applyResult: { finalDamage: 1, newHp: 19, oldHp: 20, damageReduced: true, resistanceDetails: [{ status: 'resistant' }] },
        },
        {
            face: 'zero-HP interception (claim rides damageDealt; row carries NO finalDamage key)',
            applyResult: { intercepted: true, newHp: 1, oldHp: 3, damageDealt: 1, interceptedFeature: 'Death Ward', damageReduced: true },
        },
    ])('non-raw engine output — $face: popup claims the engine applied number, never the raw input', async ({ applyResult }) => {
        applyDamageToTarget.mockResolvedValue(applyResult);
        const deps = makeDeps();

        await invoke(createPlayerSaveDamageHandler(deps));

        // Non-vacuity: the apply leg actually ran with the PRE-APPLY input
        // (floor(5/2) = 2) — the popup must claim the engine's number (1),
        // not this raw.
        expect(applyDamageToTarget).toHaveBeenCalledWith(expect.any(Object), 'Ally1', 2, ['Fire'], expect.any(Object));
        const popup = deps.setPopupHtml.mock.calls[0][0];
        expect(popup.finalDamage).toBe(1);
        expect(popup.damageApplied).toBe(true);
        expect(popup.damageReduced).toBe(true);
    });
});
