// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Last-write note 2026-12-29 (census two-leg applied-stamp fix — NEW pin: the
// save lane's lastAttack actualDamage/damageApplied now stamp the COMBINED
// applied total across both legs (buildSaveLastAttackEntry ← the call site's
// honest per-leg resolveAppliedDamage sum); refusal/floor/secondary-refusal
// faces are byte-identical and stay pinned):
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

import { getRuntimeValue, setRuntimeValue, deleteRuntimeKey } from '../../runtime/useRuntimeState.js';
import { hasSoulstitchProtection, clearSoulstitchStamp } from '../loggedDiceRollUtils.js';
import { getCoronaSaveDisadvantage } from '../../../services/combat/auras/coronaAuraUtils.js';
import { getElderChampionSaveDisadvantage } from '../../../services/combat/auras/elderChampionAuraUtils.js';
import { isCircleOfPowerActive } from '../../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { applyDamageToTarget, rollSaveForCreature } from '../../../services/rules/combat/applyDamage.js';
import { rollExpression } from '../../../services/dice/diceRoller.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createNpcSaveDamageHandler } from './handleNpcSaveDamage.js';

describe('handleNpcSaveDamage - core save damage flow', () => {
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

    const saveFail = { roll: 12, total: 14, bonus: 2, success: false, rawRolls: [12] };
    const saveSuccess = { roll: 18, total: 20, bonus: 2, success: true, rawRolls: [18] };
    const defaultContext = {
        targetName: 'Goblin',
        saveDc: 12,
        saveType: 'dex',
        dcSuccess: 'none',
        damageType: 'fire',
        isSpellDamage: true,
    };
    const goblin = { name: 'Goblin', type: 'npc', currentHp: 13, maxHp: 13 };
    const defaultCombatSummary = { creatures: [goblin] };

    beforeEach(() => {
        vi.clearAllMocks();
        getRuntimeValue.mockReset().mockReturnValue(null);
        hasSoulstitchProtection.mockReturnValue(false);
        getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: false });
        getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: false });
        isCircleOfPowerActive.mockReturnValue(false);
        rollSaveForCreature.mockReturnValue(saveFail);
        applyDamageToTarget.mockResolvedValue({ finalDamage: 10, newHp: 3, damageReduced: false });
    });

    function createFn(characters = deps.characters) {
        return createNpcSaveDamageHandler({ ...deps, characters });
    }

    function callHandler(fn, contextOverride = {}, combatSummaryOverride = defaultCombatSummary) {
        return fn({
            name: 'Fire Bolt',
            formula: '1d10',
            total: 10,
            rolls: [6, 4],
            modifier: 0,
            context: { ...defaultContext, ...contextOverride },
            adjustedTotal: 10,
            combatSummary: combatSummaryOverride,
        });
    }

    // Route getRuntimeValue lookups by `key.prop`; everything else stays null.
    function mockRuntime(patches) {
        getRuntimeValue.mockImplementation((key, prop) => patches[`${key}.${prop}`] ?? null);
    }

    function goblinWith(extra) {
        return [deps.characters[0], { ...deps.characters[1], ...extra }];
    }

    describe('early return - no target', () => {
        it('returns early when target not found in combatSummary', async () => {
            const result = await callHandler(createFn(), { targetName: 'NonExistent' }, { creatures: [] });

            expect(result).toBeUndefined();
            expect(rollSaveForCreature).not.toHaveBeenCalled();
            expect(applyDamageToTarget).not.toHaveBeenCalled();
        });
    });

    describe('save disadvantage', () => {
        it('metamagicHeighten forces disadvantage and short-circuits all aura checks', async () => {
            getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true });
            getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: true });

            await callHandler(createFn(), { metamagicHeighten: true });

            expect(rollSaveForCreature).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Goblin' }), 'dex', 12, true, false
            );
            expect(getCoronaSaveDisadvantage).not.toHaveBeenCalled();
            expect(getElderChampionSaveDisadvantage).not.toHaveBeenCalled();
        });

        it('consumes a disadvantage_on_next_save targetEffect as disadvantage', async () => {
            mockRuntime({ 'campaign.targetEffects': [{ target: 'Goblin', effect: 'disadvantage_on_next_save' }] });

            await callHandler(createFn());

            expect(rollSaveForCreature).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Goblin' }), 'dex', 12, true, false
            );
            expect(deleteRuntimeKey).toHaveBeenCalledWith('campaign', 'targetEffects', 'test-campaign');
        });

        it('elder champion aura grants disadvantage', async () => {
            getElderChampionSaveDisadvantage.mockResolvedValue({ disadvantage: true });

            await callHandler(createFn());

            expect(getElderChampionSaveDisadvantage).toHaveBeenCalledWith(expect.objectContaining({
                attackerName: 'TestWizard',
                targetName: 'Goblin',
            }));
            expect(rollSaveForCreature).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Goblin' }), 'dex', 12, true, false
            );
        });
    });

    describe('save advantage', () => {
        it('circle of power grants save advantage', async () => {
            isCircleOfPowerActive.mockReturnValue(true);

            await callHandler(createFn());

            expect(rollSaveForCreature).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Goblin' }), 'dex', 12, false, true
            );
        });

        it('passes both flags to the save roll when advantage and disadvantage sources stack', async () => {
            getCoronaSaveDisadvantage.mockReturnValue({ disadvantage: true });
            const characters = goblinWith({
                saveModifiers: [{ target: 'saving_throw', effect: 'advantage', condition: 'against_spell' }],
            });

            await callHandler(createFn(characters));

            expect(rollSaveForCreature).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Goblin' }), 'dex', 12, true, true
            );
        });
    });

    describe('soulstitch protection', () => {
        it('CLA-321: forces zero damage and forced auto-success on log AND popup, even on a failed save', async () => {
            hasSoulstitchProtection.mockReturnValue(true);
            rollSaveForCreature.mockReturnValue({ roll: 5, total: 5, bonus: 0, success: false, rawRolls: [5] });
            applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 13, damageReduced: false });

            await callHandler(createFn());

            expect(applyDamageToTarget).toHaveBeenCalledWith(
                expect.anything(), 'Goblin', 0, expect.any(Array),
                expect.objectContaining({ attackerName: 'TestWizard', suppressHpLog: true })
            );
            const logCall = deps.logEntry.mock.calls.find(c => c[0].rollType === 'save-damage')[0];
            expect(logCall.saveResult).toBe('soulstitch_auto_success');
            expect(logCall.saveRoll).toBe(5);
            expect(logCall.finalDamage).toBe(0);
            // Popup displays the same roll the log records, forced to success.
            const popupData = deps.setPopupHtml.mock.calls[0][0];
            expect(popupData.saveResult).toEqual({ success: true, roll: 5, total: 5, bonus: 0 });
            expect(popupData.finalDamage).toBe(0);
            expect(addEntry).not.toHaveBeenCalled();
        });

        it('CLA-321: clears the caster stamp only for casts flagged soulstitchCast', async () => {
            await callHandler(createFn());
            expect(clearSoulstitchStamp).not.toHaveBeenCalled();

            await callHandler(createFn(), { soulstitchCast: true });
            expect(clearSoulstitchStamp).toHaveBeenCalledWith('TestWizard', 'test-campaign');
        });
    });

    describe('evasion', () => {
        const evasionStats = { saveBonuses: { con: 2 }, evasionEffects: [{ saveType: 'dex' }] };

        it('halves damage via evasion on a failed dcSuccess=half save and logs an Evasion entry', async () => {
            await callHandler(createFn(goblinWith({ computedStats: evasionStats })), { dcSuccess: 'half' });

            expect(applyDamageToTarget.mock.calls[0][2]).toBe(5);
            expect(deps.logEntry.mock.calls[0][0]).toEqual(expect.objectContaining({
                rollType: 'evasion',
                name: 'Evasion',
                targetName: 'Goblin',
                saveResult: 'failure',
            }));
        });

        it('denies evasion and logs nothing while the target is incapacitated', async () => {
            mockRuntime({ 'Goblin.activeConditions': ['Incapacitated'] });

            await callHandler(createFn(goblinWith({ computedStats: evasionStats })), { dcSuccess: 'half' });

            expect(applyDamageToTarget.mock.calls[0][2]).toBe(10);
            expect(deps.logEntry.mock.calls.some(c => c[0].rollType === 'evasion')).toBe(false);
        });
    });

    describe('popup and log output', () => {
        it('calls setPopupHtml with save-damage popup data', async () => {
            await callHandler(createFn());

            expect(deps.setPopupHtml).toHaveBeenCalledWith(expect.objectContaining({
                type: 'save-damage',
                name: 'Fire Bolt',
                formula: '1d10',
                targetName: 'Goblin',
                targetCurrentHp: 3,
                saveDc: 12,
                saveType: 'dex',
                finalDamage: 10,
                forcedMode: 'normal',
            }));
        });

        it('logs the combined save-damage roll with the save outcome fields', async () => {
            await callHandler(createFn());

            expect(deps.logEntry).toHaveBeenCalledWith(expect.objectContaining({
                type: 'roll',
                characterName: 'TestWizard',
                rollType: 'save-damage',
                name: 'Fire Bolt',
                formula: '1d10',
                total: 10,
                damageType: 'fire',
                targetName: 'Goblin',
                saveType: 'dex',
                saveDc: 12,
                saveResult: 'failure',
                saveRoll: 12,
                saveBonus: 2,
                saveRawRolls: [12],
                finalDamage: 10,
                note: 'combined_save_damage_roll',
            }));
        });
    });

    describe('hp tracking', () => {
        it('logs success with zero damage and skips hp_change when the save succeeds', async () => {
            rollSaveForCreature.mockReturnValue(saveSuccess);
            applyDamageToTarget.mockResolvedValue({ finalDamage: 0, newHp: 13, damageReduced: false });

            await callHandler(createFn());

            const logCall = deps.logEntry.mock.calls.find(c => c[0].rollType === 'save-damage')[0];
            expect(logCall.saveResult).toBe('success');
            expect(logCall.finalDamage).toBe(0);
            expect(addEntry).not.toHaveBeenCalled();
        });
    });

    // fixpass#646 (??-face sweep, #613 honest-null contract): the producer
    // `primaryApplyResult?.finalDamage ?? finalDamage` fabricated the RAW
    // pre-application total on an engine REFUSAL — feeding the popup's
    // finalDamage/damageApplied:>0 and lastAttack's actualDamage/damageApplied.
    // Honest shape per the landed family law (#628 sites 7-9 / #613): refusal →
    // honest null → 0/false stamps with the loud engine contract, resolved
    // floor → the number 0/false with NO loud refusal (distinguishable),
    // applied → the number.
    describe('engine refusal honesty (#613/#646)', () => {
        // One contract, two faces, pinned side by side: the claims must be
        // DISTINGUISHABLE. Refusal (engine null) → loud contract + honest null
        // popup; resolved floor (processed immunity leg) → quiet number 0.
        // Both stamp lastAttack actualDamage 0 / damageApplied false and claim
        // NO hp_change (totalDamageDealt 0 — never the raw total).
        it.each([
            ['refusal (engine null)', null, { popupFinalDamage: null, loud: true }],
            ['resolved floor (processed immunity)', { finalDamage: 0, newHp: 13, damageReduced: false }, { popupFinalDamage: 0, loud: false }],
        ])('%s: lastAttack stamps 0/false and the popup makes the honest claim', async (_label, applyResult, expected) => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            applyDamageToTarget.mockResolvedValue(applyResult);

            await callHandler(createFn(), { attackerName: 'TestWizard' });

            const lastAttack = setRuntimeValue.mock.calls.find(
                (call) => call[1] === 'lastAttack'
            )[2];
            expect(lastAttack.actualDamage).toBe(0);
            expect(lastAttack.damageApplied).toBe(false);
            const popupData = deps.setPopupHtml.mock.calls[0][0];
            expect(popupData.finalDamage).toBe(expected.popupFinalDamage);
            // The adjudicated >0 popup gate marks the processed floor honestly.
            expect(popupData.damageApplied).toBe(false);
            if (expected.loud) {
                // #613's contract fires loudly — refusal is never a silent claim.
                expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
            } else {
                // The engine PROCESSED this leg (immunity floor) —
                // resolveAppliedDamage stays quiet; the refusal face is the loud one.
                expect(errSpy).not.toHaveBeenCalled();
            }
            expect(addEntry).not.toHaveBeenCalled();
            errSpy.mockRestore();
        });

        it('mixed face (secondary applied + primary refusal): the hp_change breakdown carries ONLY the applied secondary chip', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });
            // Secondary leg applies FIRST (rollAndApplySecondarySaveDamage); the
            // primary leg then refuses. Per-leg raw admission makes this face
            // reachable (e.g. a negative primary raw).
            applyDamageToTarget
                .mockResolvedValueOnce({ finalDamage: 4, newHp: 9, damageReduced: false })
                .mockResolvedValueOnce(null);

            await callHandler(createFn(), {
                attackerName: 'TestWizard',
                autoDamageSecondaryFormula: '1d6',
                autoDamageSecondaryName: 'Secondary Burn',
                autoDamageSecondaryDamageType: 'poison',
            });

            const hpEntry = addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change');
            expect(hpEntry).toBeDefined();
            // #628 site-8 family law mirrored: the refused primary leg claims NO
            // breakdown entry — a refusal chip would print a damage type (and a
            // null amount) that never landed.
            expect(hpEntry[1].damageBreakdown).toEqual([
                { damageType: 'poison', amount: 4, resisted: false, status: null },
            ]);
            errSpy.mockRestore();
        });

        // fixpass#652 (secondary-leg ??-face — the MIRROR of the mixed-face test
        // above): the SECONDARY leg refuses (engine null) while the primary
        // applies. The old `?? secondaryRawDamage` fed the RAW post-save total
        // into totalDamageDealt (hp delta + oldHp frame), the secondary
        // breakdown chip, the log/popup secondaryFinalDamage fields, and the
        // concentrationTotalDamage branch. Mutant-discriminating: revert either
        // hunk (producer or breakdown gate) → RED.
        it('secondary-leg refusal: hp delta counts the primary leg only, NO secondary chip, secondaryFinalDamage null — never the raw post-save total', async () => {
            const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });
            // Secondary leg applies FIRST and REFUSES (engine null); the primary
            // leg then applies 4.
            applyDamageToTarget
                .mockResolvedValueOnce(null)
                .mockResolvedValueOnce({ finalDamage: 4, newHp: 9, damageReduced: false });

            await callHandler(createFn(), {
                attackerName: 'TestWizard',
                autoDamageSecondaryFormula: '1d6',
                autoDamageSecondaryName: 'Secondary Burn',
                autoDamageSecondaryDamageType: 'poison',
            });

            // #613's contract fires loudly — the refusal is never a silent claim.
            expect(errSpy).toHaveBeenCalledWith('[resolveAppliedDamage] applyResult is null — no damage was applied; callers must make no damage claim.');
            const hpEntry = addEntry.mock.calls.find((c) => c[1]?.type === 'hp_change');
            expect(hpEntry).toBeDefined();
            // Honest delta: the primary leg's 4 — the raw fallthrough would
            // claim 4 + 6 = 10.
            expect(hpEntry[1].delta).toBe(-4);
            // The refused secondary claims NO breakdown chip (fire primary only)
            // — the secondary mirror of the #628 site-8 family gate.
            expect(hpEntry[1].damageBreakdown).toEqual([
                { damageType: 'fire', amount: 4, resisted: false, status: null },
            ]);
            // The roll facts stay; the APPLIED claim is the codebase's no-claim
            // marker (null), on both the log row and the popup.
            const logCall = deps.logEntry.mock.calls.find(c => c[0].rollType === 'save-damage')[0];
            expect(logCall.secondaryFinalDamage).toBeNull();
            expect(logCall.secondaryTotal).toBe(6);
            const popupData = deps.setPopupHtml.mock.calls[0][0];
            expect(popupData.secondaryFinalDamage).toBeNull();
            // A refused leg contributes nothing to the concentration total.
            expect(applyDamageToTarget.mock.calls[1][4].concentrationTotalDamage).toBeUndefined();
            errSpy.mockRestore();
        });

        // Census two-leg fix 2026-12-29 (owner ruling — fleet shared-record
        // semantics): the save lane's lastAttack stamp carries the COMBINED
        // applied total (both legs' honest resolveAppliedDamage reads —
        // secondary 4 + primary 6 → 10), never the pre-fix primary-only 6.
        // MUTANT: revert the stamp to primaryFinalDamage → 6 → RED.
        it('two-leg save attack: the lastAttack applied face stamps the COMBINED total (secondary 4 + primary 6 → 10)', async () => {
            rollExpression.mockReturnValue({ total: 6, rolls: [6], modifier: 0 });
            // Secondary leg applies FIRST (rollAndApplySecondarySaveDamage)
            // and lands 4; the primary leg then applies 6.
            applyDamageToTarget
                .mockResolvedValueOnce({ finalDamage: 4, newHp: 9, damageReduced: false })
                .mockResolvedValueOnce({ finalDamage: 6, newHp: 3, damageReduced: false });

            await callHandler(createFn(), {
                attackerName: 'TestWizard',
                autoDamageSecondaryFormula: '1d6',
                autoDamageSecondaryName: 'Secondary Burn',
                autoDamageSecondaryDamageType: 'poison',
            });

            const lastAttack = setRuntimeValue.mock.calls.find((call) => call[1] === 'lastAttack')[2];
            expect(lastAttack.actualDamage).toBe(10);
            expect(lastAttack.damageApplied).toBe(true);
        });
    });

    // fixpass#658 (attack-lane stamp law mirrored): storeSaveLastAttack
    // OVERWRITES lastAttack after applyDamageToTarget already stamped the
    // PLURAL damageTypes, so the entry must carry the plural itself — the
    // strict plural readers (Thought Shield gate reactionDamageHandler.js:1050,
    // feature text "whenever a creature deals psychic damage to you"; Energy
    // Redirection :1251; damageReductionHandler matchesTrigger) otherwise see
    // NO type on a save-based hit and refuse. Mutant-discriminating: revert
    // the buildSaveLastAttackEntry hunk → both pins RED.
    describe('save lastAttack damageTypes stamp (#658)', () => {
        it('typed face: damageTypes mirrors the singular stamp (damageTypes[0] === primaryDamageType)', async () => {
            await callHandler(createFn(), { attackerName: 'TestWizard' });

            const lastAttack = setRuntimeValue.mock.calls.find(
                (call) => call[1] === 'lastAttack'
            )[2];
            expect(lastAttack.damageTypes).toEqual(['fire']);
            expect(lastAttack.damageTypes[0]).toBe(lastAttack.primaryDamageType);
            expect(lastAttack.damageTypes[0]).toBe(lastAttack.damageType);
        });

        it('untyped face (condition-only save): honest [] — never [null]', async () => {
            await callHandler(createFn(), { attackerName: 'TestWizard', damageType: null });

            const lastAttack = setRuntimeValue.mock.calls.find(
                (call) => call[1] === 'lastAttack'
            )[2];
            expect(lastAttack.damageTypes).toEqual([]);
            expect(lastAttack.damageType).toBeNull();
            expect(lastAttack.primaryDamageType).toBeNull();
        });
    });

    // fixpass#1214 (S188 — the Counterspell producer-lane stamping, #1211's
    // follow-on 1 true-fix): the save-cast row stamped NO attackName and NO
    // overchannelSpellLevel, so the Counterspell press lookup found neither
    // level face and the #1209/#1211 guard refused level_corrupt on a level the
    // producer KNEW (the cast context carries both — savePath
    // buildSingleTargetSaveContext: overchannelSpellLevel = metaCtx.slotLevel ||
    // spell.level, the slot level the spell was cast at; name = the spell name).
    // The stamp makes the knowable knowable; the guards stay armed for genuinely
    // missing faces (third pin — the honest null falls to the attackName lookup,
    // never a fabricated 0). The resolver's resolution of these exact faces is
    // pinned by the #1211 controls (MonsterCardModal.s186-level-tails.test.jsx);
    // the ≤3 auto / ≥4 check boundary by #1207's pins. MUTANT: revert the
    // buildSaveLastAttackEntry/storeSaveLastAttack stamp hunk → all three RED.
    describe('save lastAttack Counterspell stamp (#1214 / S188)', () => {
        function castSave({ name = 'Fire Bolt', context = {} } = {}) {
            return createFn()({
                name,
                formula: '1d10',
                total: 10,
                rolls: [6, 4],
                modifier: 0,
                context: { ...defaultContext, attackerName: 'TestWizard', ...context },
                adjustedTotal: 10,
                combatSummary: defaultCombatSummary,
            });
        }

        function stampedLastAttack() {
            return setRuntimeValue.mock.calls.find((call) => call[1] === 'lastAttack')[2];
        }

        // Three faces of the same stamp contract, pinned side by side:
        // authored 3 rides, the authored cantrip 0 rides (a `|| null` tail would
        // collapse it — #495 law on the level face), and a missing level stays
        // the honest null (the resolver falls to the attackName lookup, never a
        // fabricated 0 — the #1211 boundary stays armed).
        it.each([
            ['leveled save cast', 'Fireball', { overchannelSpellLevel: 3 }, 'Fireball', 3],
            ['cantrip save cast', 'Fire Bolt', { overchannelSpellLevel: 0, isCantrip: true }, 'Fire Bolt', 0],
            ['cast without a level stamp', 'Fire Bolt', {}, 'Fire Bolt', null],
        ])('%s stamps the spell name + slot level the Counterspell resolver reads', async (_label, spellName, contextOverride, expectedName, expectedLevel) => {
            await castSave({ name: spellName, context: contextOverride });

            const lastAttack = stampedLastAttack();
            expect(lastAttack.attackName).toBe(expectedName);
            expect(lastAttack.overchannelSpellLevel).toBe(expectedLevel);
        });
    });
});
