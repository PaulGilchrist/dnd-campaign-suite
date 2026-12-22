// @maintained-by-ai 2026-12-10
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
    deleteRuntimeKey: vi.fn(() => Promise.resolve()),
}));
// automationService is consumed by the handler and by damageHandlerUtils (GWF helpers).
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
// loggedDiceRollUtils is consumed by the handler and by damageHandlerUtils (damage minimum).
vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    hasPotentCantrip: vi.fn(),
    hasSoulstitchProtection: vi.fn(() => false),
    clearSoulstitchStamp: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));
vi.mock('../../../services/combat/auras/coronaAuraUtils.js', () => ({
    getCoronaSaveDisadvantage: vi.fn(),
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

import { rollExpression } from '../../../services/dice/diceRoller.js';
import { getRuntimeValue, deleteRuntimeKey } from '../../runtime/useRuntimeState.js';
import { hasIgnoreResistance } from '../../../services/combat/automation/automationService.js';
import { hasPotentCantrip } from '../loggedDiceRollUtils.js';
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { applyDamageToTarget, rollSaveForCreature } from '../../../services/rules/combat/applyDamage.js';
import { endInvisibilityOnHostileAction } from '../../../services/rules/features/invisibilityService.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

describe('handleNpcSaveDamage - metamagic twin and multi-target', () => {
    const failSave = { roll: 12, total: 14, bonus: 2, success: false, rawRolls: [12] };
    const successSave = { roll: 18, total: 20, bonus: 2, success: true, rawRolls: [18] };
    const applyResult = { finalDamage: 10, newHp: 5, damageReduced: false };

    const goblin = { name: 'Goblin', type: 'npc', currentHp: 13, maxHp: 13 };
    const orc = { name: 'Orc', type: 'npc', currentHp: 15, maxHp: 15 };
    const twoTargets = { creatures: [goblin, orc] };

    const baseCharacters = [
        { name: 'TestWizard' },
        { name: 'Goblin', computedStats: { saveBonuses: { con: 2 }, evasionEffects: [] } },
    ];
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: baseCharacters,
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
    };

    const defaultContext = {
        targetName: 'Goblin',
        saveDc: 12,
        saveType: 'dex',
        dcSuccess: 'none',
        damageType: 'fire',
        isSpellDamage: true,
    };

    // Orc carrying the against_spell save advantage used by the saveModifiers lanes.
    const orcWithSpellAdvantage = [
        ...baseCharacters,
        {
            name: 'Orc',
            computedStats: { saveBonuses: { con: 0 }, evasionEffects: [] },
            saveModifiers: [{ target: 'saving_throw', effect: 'advantage', condition: 'against_spell' }],
        },
    ];

    beforeEach(() => {
        vi.clearAllMocks();
        rollExpression.mockReturnValue({ total: 10, rolls: [6, 4], modifier: 0 });
        getRuntimeValue.mockReset().mockReturnValue(null);
        hasIgnoreResistance.mockReturnValue(false);
        hasPotentCantrip.mockReturnValue(false);
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
        rollSaveForCreature.mockReturnValue(failSave);
        applyDamageToTarget.mockResolvedValue(applyResult);
    });

    function callHandler(fn, contextOverride = {}) {
        return fn({
            name: 'Fire Bolt',
            formula: '1d10',
            total: 10,
            rolls: [6, 4],
            modifier: 0,
            adjustedTotal: 10,
            combatSummary: twoTargets,
            context: { ...defaultContext, ...contextOverride },
        });
    }

    const createFn = (overrides = {}) => createNpcSaveDamageHandler({ ...deps, ...overrides });

    // The popup patch both the twinned and multi-target legs merge into prev state.
    const twinPopupPatch = { twinTargetName: 'Orc', twinFinalDamage: 10, twinTargetCurrentHp: 5 };

    describe('metamagic twin target', () => {
        it('applies twin damage, logs a (Twinned) entry, and patches the popup', async () => {
            const fn = createFn();
            await callHandler(fn, { metamagicTwinTarget: 'Orc', playerStats: { name: 'TestWizard' } });

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
            expect(applyDamageToTarget).toHaveBeenLastCalledWith(expect.anything(), 'Orc', 10, expect.any(Array), { campaignName: 'test-campaign', characters: expect.any(Array), ignoreResistance: false, attackerName: 'TestWizard' });
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                name: expect.stringContaining('(Twinned)'),
                targetName: 'Orc',
            }));
            expect(deps.setPopupHtml).toHaveBeenCalledTimes(2);
            expect(deps.setPopupHtml.mock.calls[1][0](undefined)).toEqual(expect.objectContaining(twinPopupPatch));
        });

        // fixpass#671 (INTERCEPT-BLIND census site 5 pin): the twin lane IS
        // player-reachable (unfiltered twinTarget resolution — the primary lane
        // is dispatch-gated to NPCs, so the twin is the only player-facing
        // apply here). Mutant: revert the twin gate to
        // `twinApplyResult.finalDamage > 0` and this pin reddens — the primary
        // is a resolved zero (raw gate silent) and the ONLY dealt damage rides
        // the intercepted row's damageDealt (Relentless-Rage shape, NO
        // finalDamage key), so the raw gate never fires.
        it('ends invisibility when the twinned hit is intercepted and the primary is a resolved zero (#671)', async () => {
            const fn = createFn();
            applyDamageToTarget.mockImplementation((_summary, targetName) => (
                targetName === 'Orc'
                    ? { intercepted: true, newHp: 1, oldHp: 3, damageDealt: 10, interceptedFeature: 'Relentless Rage' }
                    : { finalDamage: 0, newHp: 13, damageReduced: true }
            ));

            await callHandler(fn, { metamagicTwinTarget: 'Orc', playerStats: { name: 'TestWizard' } });

            expect(endInvisibilityOnHostileAction).toHaveBeenCalledTimes(1);
            expect(endInvisibilityOnHostileAction).toHaveBeenCalledWith('TestWizard', 'test-campaign');
        });

        it('skips twin damage when twin target is the primary or not in combat', async () => {
            const fn = createFn();
            await callHandler(fn, { metamagicTwinTarget: 'Goblin' });
            await callHandler(fn, { metamagicTwinTarget: 'NonExistent' });

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
        });

        it('grants twin save disadvantage from corona aura with damageType and skips elder champion', async () => {
            getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true });

            const fn = createFn();
            await callHandler(fn, { metamagicTwinTarget: 'Orc', damageType: 'cold' });

            const coronaCalls = getCoronaSaveDisadvantage.mock.calls;
            expect(coronaCalls.map(c => c[0].targetName)).toEqual(['Goblin', 'Orc']);
            expect(coronaCalls[1][0].damageType).toBe('cold');
            expect(rollSaveForCreature.mock.calls[1][3]).toBe(true); // twin disadvantage
            expect(getElderChampionSaveDisadvantage).not.toHaveBeenCalled();
        });

        it('consumes disadvantage_on_next_save targetEffect for the twin target', async () => {
            getRuntimeValue.mockImplementation((key, prop, cn) => {
                if (key === 'campaign' && prop === 'targetEffects' && cn === 'test-campaign') return [
                    { target: 'Orc', effect: 'disadvantage_on_next_save' },
                ];
                return null;
            });

            const fn = createFn();
            await callHandler(fn, { metamagicTwinTarget: 'Orc' });

            expect(rollSaveForCreature.mock.calls[1][3]).toBe(true); // twin disadvantage
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        });

        it('short-circuits all aura checks when metamagicHeighten forces disadvantage', async () => {
            const fn = createFn();
            await callHandler(fn, { metamagicTwinTarget: 'Orc', metamagicHeighten: true });

            expect(rollSaveForCreature.mock.calls[1][3]).toBe(true); // twin disadvantage
            expect(getCoronaSaveDisadvantage).not.toHaveBeenCalled();
            expect(getElderChampionSaveDisadvantage).not.toHaveBeenCalled();
        });
    });

    describe('multi target', () => {
        it('applies save-based damage, logs a (Words of Creation) isCrit entry, and patches the popup', async () => {
            const fn = createFn();
            await callHandler(fn, { multiTarget: 'Orc', isAutoCrit: true });

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
            expect(applyDamageToTarget.mock.calls[1][2]).toBe(10); // failed save deals full damage
            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                name: expect.stringContaining('(Words of Creation)'),
                targetName: 'Orc',
                isCrit: true,
            }));
            expect(deps.setPopupHtml).toHaveBeenCalledTimes(2);
            expect(deps.setPopupHtml.mock.calls[1][0](undefined)).toEqual(expect.objectContaining(twinPopupPatch));
        });

        it('skips multi target damage when target is the primary or not in combat', async () => {
            const fn = createFn();
            await callHandler(fn, { multiTarget: 'Goblin' });
            await callHandler(fn, { multiTarget: 'NonExistent' });

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
        });

        it('falls back to plain damage without saveDC/saveType, skips the multi save roll, and passes ignoreResistance through', async () => {
            hasIgnoreResistance.mockReturnValue(true);

            const fn = createFn();
            await callHandler(fn, {
                multiTarget: 'Orc',
                saveDc: undefined,
                saveType: undefined,
                playerStats: { name: 'TestWizard' },
            });

            expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
            // adjustedTotal, undivided — and the plain leg's apply options carry ignoreResistance.
            // #52 family (Class-C): the old `characters: null` contract pin here
            // is RETIRED — it masked the engine TypeError face (the leg now
            // forwards the REAL deps list; the refusal regressions below own
            // the null/empty face).
            expect(applyDamageToTarget).toHaveBeenNthCalledWith(2, expect.anything(), 'Orc', 10, expect.any(Array), { campaignName: 'test-campaign', characters: baseCharacters, ignoreResistance: true, attackerName: 'TestWizard' });
            expect(rollSaveForCreature).toHaveBeenCalledTimes(1); // primary only
        });

        // #52 family (Class-C — the #897 Contact Patron template): BOTH
        // multi-target faces hardcoded `characters: null` into the engine — a
        // player multiTarget crashed at findPlayerStatsForTarget (applyDamage.js
        // :1467 → :1360 `characters.find`; the Power Word modal offers EVERY
        // creature, so a player second target is reachable) and an NPC
        // multiTarget crashed at the unconditional aura leg (resolveCreature-
        // Defenses :1178 → computeAuraComboEffects for-of, auraComboEffects.js
        // :53 — the first raw consumption on the NPC face; the
        // concentrating-NPC breaker face :1014 sits behind it). Masked here by
        // the engine mock and pinned as the "contract" at the plain-face pin
        // above (RETIRED — real-list bytes). The leg now forwards the real list
        // and refuses loudly when it is absent — BEFORE any write of the leg (no
        // disadvantage-stamp consume, no save roll, no log row, no engine call,
        // no popup patch): the primary adjudication stands, multiTarget takes
        // zero damage. Mutant: drop the guard → the second apply fires
        // (call-count pin RED); move the guard after the log row → the
        // zero-write pin RED.
        it.each([
            { desc: 'null', seed: null },
            { desc: 'empty', seed: [] },
            { desc: 'undefined (mount omission)', seed: undefined },
        ])('refuses the multi-target SAVE face loudly on a $desc character list — zero writes, no throw, second target untouched (#52 family)', async ({ seed }) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const fn = createFn({ characters: seed });

            await callHandler(fn, { multiTarget: 'Orc' });

            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Multi-target leg REFUSED'));
            // Primary adjudication still ran (one apply, one save roll, one log
            // row, one popup); the multi leg stopped before ANY of its writes.
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(rollSaveForCreature).toHaveBeenCalledTimes(1);
            expect(deps.logEntry).toHaveBeenCalledTimes(1);
            expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
            errSpy.mockRestore();
        });

        it.each([
            { desc: 'null', seed: null },
            { desc: 'empty', seed: [] },
            { desc: 'undefined (mount omission)', seed: undefined },
        ])('refuses the multi-target PLAIN face loudly on a $desc character list — zero writes, no throw, second target untouched (#52 family)', async ({ seed }) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const fn = createFn({ characters: seed });

            await callHandler(fn, { multiTarget: 'Orc', saveDc: undefined, saveType: undefined });

            expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('Multi-target leg REFUSED'));
            expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
            expect(rollSaveForCreature).toHaveBeenCalledTimes(1);
            expect(deps.logEntry).toHaveBeenCalledTimes(1); // no pre-save multi row
            expect(deps.setPopupHtml).toHaveBeenCalledTimes(1);
            errSpy.mockRestore();
        });

        // :1102 pre-save-badge-don't-render (owner ruling 2026-12-19): the WoC
        // multi-target row is logged BEFORE any save adjudication exists, so it
        // must carry NO saveType/saveDc/saveResult — SaveInfoBadge
        // (LogRollEntry.jsx) renders only on saveType && saveDc, which is what
        // keeps the badge off this PRE-SAVE row. This pin blocks a future
        // "consistency" stamp (the sibling buildMultiSaveLogData row DOES carry
        // the adjudication) from silently flipping the ruling.
        it('logs the Words of Creation pre-save row without save adjudication fields so the save-info badge stays off', async () => {
            const fn = createFn();
            await callHandler(fn, { multiTarget: 'Orc', saveDc: undefined, saveType: undefined });

            const preSaveRow = deps.logEntry.mock.calls
                .map(([entry]) => entry)
                .find(entry => entry.note === 'multi_plain_damage_roll_before_apply');
            expect(preSaveRow).toBeDefined();
            // In the badge's rollType scope — the field ABSENCE (not the
            // rollType) is what suppresses SaveInfoBadge.
            expect(preSaveRow.rollType).toBe('save-damage');
            expect(preSaveRow).not.toHaveProperty('saveType');
            expect(preSaveRow).not.toHaveProperty('saveDc');
            expect(preSaveRow).not.toHaveProperty('saveResult');
        });

        it('applies zero damage to multi target on successful save', async () => {
            rollSaveForCreature.mockReturnValueOnce(failSave).mockReturnValueOnce(successSave);

            const fn = createFn();
            await callHandler(fn, { multiTarget: 'Orc' });

            expect(applyDamageToTarget.mock.calls[1][2]).toBe(0);
        });
    });

    // The twin and multi legs are parallel call sites of the same second-target
    // wiring (saveModifiers advantage, potent-cantrip halving); one call carrying
    // both legs covers each leg's wiring without near-duplicate tests.
    describe('twin and multi legs together', () => {
        it('grants both second-target legs save advantage from against_spell saveModifiers', async () => {
            const fn = createFn({ characters: orcWithSpellAdvantage });
            await callHandler(fn, { metamagicTwinTarget: 'Orc', multiTarget: 'Orc' });

            // Roll order: primary, twin, multi.
            expect(rollSaveForCreature.mock.calls[1][4]).toBe(true); // twin advantage
            expect(rollSaveForCreature.mock.calls[2][4]).toBe(true); // multi advantage
        });

        it('halves both second-target legs damage with potent cantrip on save success', async () => {
            hasPotentCantrip.mockReturnValue(true);
            rollSaveForCreature
                .mockReturnValueOnce(failSave)      // primary: failed save → full damage
                .mockReturnValueOnce(successSave)   // twin: success → halved
                .mockReturnValueOnce(successSave);  // multi: success → halved

            const fn = createFn();
            await callHandler(fn, {
                metamagicTwinTarget: 'Orc',
                multiTarget: 'Orc',
                isCantrip: true,
                // fixpass#1114 (S9 F1): the SAVE face is edition-blind — both
                // editions grant the save half (2014 PHB Evoker lv6 / 2024 PHB
                // Evoker lv3); the 2024 marker pins the 2024 save face (the
                // miss face is the edition-gated one, attackPostProcessing.js).
                playerStats: { rules: '2024', automation: { passives: [{ type: 'potent_cantrip' }] } },
            });

            // Potent cantrip on success: floor(adjustedTotal / 2) = 5 on both legs
            expect(applyDamageToTarget.mock.calls[1][2]).toBe(5); // twin
            expect(applyDamageToTarget.mock.calls[2][2]).toBe(5); // multi
        });
    });

    describe('secondary damage with twin/multi targets', () => {
        it('applies secondary damage to the primary before primary and twin legs', async () => {
            rollExpression.mockReturnValueOnce({ total: 4, rolls: [3, 1], modifier: 0 });

            const fn = createFn();
            await callHandler(fn, {
                metamagicTwinTarget: 'Orc',
                autoDamageSecondaryFormula: '1d6',
                autoDamageSecondaryName: 'Extra Damage',
                autoDamageSecondaryDamageType: 'fire',
                playerStats: { name: 'TestWizard' },
            });

            // Secondary, then primary, then twin
            expect(applyDamageToTarget.mock.calls.map(c => c[1])).toEqual(['Goblin', 'Goblin', 'Orc']);
            expect(applyDamageToTarget.mock.calls[0][4]).toEqual(expect.objectContaining({ skipConcentration: true }));
        });
    });
});