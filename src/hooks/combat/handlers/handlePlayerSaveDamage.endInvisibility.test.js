// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26
// Owner file for the invisibility GATE of the forced-success save seam in
// handlePlayerSaveDamage: the careful-spell and contact-patron routes both
// converge on applyForcedSuccessSave, where endInvisibilityOnHostileAction
// fires iff resolveAppliedDamage(applyResult, intercepted) > 0. The two
// mutant discriminators that live here:
//  • #671 — a Relentless-Rage-shaped intercept row carries the applied amount
//    under damageDealt with NO finalDamage key; reverting the gate to
//    `applyResult.finalDamage > 0` reddens the intercept face.
//  • the negative leg — a zero engine-damage apply or a null refusal (the
//    engine's #613 no-claim contract) must leave invisibility intact.
// The gate is ONE shared function for both routes, so the careful-spell route
// stands in for the pair here. Route-dispatch shapes (ally gate, patron
// passive, log rows, #52 party-list forwarding) and the happy-path invisibility
// assertion (damage > 0, BOTH routes) are owned by
// ../useLoggedDiceRollDamage.{careful-spell,auto-save}.test.js and
// handlePlayerSaveDamage.{early-paths,logging}.test.js; the popup
// apply-result claims (incl. the intercept damageDealt stamp) live in
// handlePlayerSaveDamage.forced-success.test.js.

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
// still pays half damage — the mock must not zero it out or these invisibility
// seams would assert against fiction.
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
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { createPlayerSaveDamageHandler } from './handlePlayerSaveDamage.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { computeConditionEffects } from '../../../services/combat/conditions/conditionEffects.js';

const makeDeps = () => ({
    characterName: 'TestWizard',
    campaignName: 'test-campaign',
    characters: [{ name: 'TestWizard' }],
    charactersRef: { current: [] },
    setPopupHtml: vi.fn(),
    logEntry: vi.fn(),
    pendingSaves: {},
});

// The careful-spell forced-success route: ally-listed player target, dcSuccess
// 'half' — adjustedTotal 5 → floor(5/2) = 2 pre-apply damage.
const invoke = (handler, adjustedTotal) => handler({
    name: 'Fire Bolt',
    formula: '1d10',
    total: adjustedTotal,
    rolls: [6],
    modifier: 0,
    context: { saveDc: 11, saveType: 'DEX', dcSuccess: 'half', damageType: 'Fire', targetName: 'Ally1', metamagicCareful: true },
    adjustedTotal,
    combatSummary: { creatures: [{ name: 'Ally1', type: 'player' }] },
    displayRolls: [6],
});

describe('handlePlayerSaveDamage - endInvisibilityOnHostileAction (forced-success gate)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReturnValue(null);
        // Must return an object — resolveTargetSaveContext reads its fields before the routes dispatch.
        computeConditionEffects.mockReturnValue({
            restoreBalance: false,
            autoRerollForSaves: false,
            autoRerollBonus: null,
            autoRerollCondition: null,
            saveAdvantageCount: 0,
            saveAdvantageAbilities: null,
        });
    });

    // fixpass#671 (INTERCEPT-BLIND census site 1 pin): the gate must read the
    // resolveAppliedDamage contract, not the decoy/absent finalDamage of an
    // INTERCEPTED row — Mutant: revert the gate to `applyResult.finalDamage > 0`
    // and this pin reddens (the Relentless-Rage shape carries NO finalDamage key
    // → undefined > 0 is false → invisibility never fires for damage the engine
    // HAD applied).
    it('ends invisibility on a zero-HP interception — damageDealt drives the gate, not the absent finalDamage (#671)', async () => {
        // Relentless-Rage-shaped intercept row (applyDamage.js:852): the applied
        // amount rides damageDealt.
        applyDamageToTarget.mockResolvedValue({ intercepted: true, newHp: 1, oldHp: 3, damageDealt: 2, interceptedFeature: 'Relentless Rage' });

        const result = await invoke(createPlayerSaveDamageHandler(makeDeps()), 5);

        expect(result).toBe(true);
        expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestWizard', 'test-campaign');
    });

    it('leaves invisibility intact when nothing lands (zero damage, or null engine refusal)', async () => {
        const handler = createPlayerSaveDamageHandler(makeDeps());
        // The null face makes resolveAppliedDamage log its loud #613 no-claim
        // contract (pinned in handlePlayerSaveDamage.forced-success.test.js) —
        // silence the known log, do not re-assert it here.
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        // adjustedTotal 1 → floor(1/2) = 0 applied damage; a null apply result
        // is the engine's honest refusal — neither may break invisibility.
        for (const [adjustedTotal, preApplyDamage, applyResult] of [
            [1, 0, { newHp: 20, finalDamage: 0 }],
            [5, 2, null],
        ]) {
            applyDamageToTarget.mockResolvedValue(applyResult);

            const result = await invoke(handler, adjustedTotal);

            expect(result).toBe(true); // the lane stops — never falls through to plain damage
            // Non-vacuity: the apply leg actually ran with the pre-apply input.
            expect(applyDamageToTarget).toHaveBeenCalledWith(
                expect.any(Object), 'Ally1', preApplyDamage, ['Fire'], expect.any(Object)
            );
            expect(endInvisibilityOnHostileAction).not.toHaveBeenCalled();
        }
        errSpy.mockRestore();
    });
});
