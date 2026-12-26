// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
import { describe, it, expect, vi, beforeEach } from 'vitest';
import monsters from '../../../public/data/monsters.json';
import { extractConditionsFromSaveEffect } from '../../components/encounter/MonsterCardHelpers.js';

const runtimeStore = {};
const addEntryLogs = [];

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: (name, key) => runtimeStore[`${name}.${key}`],
    setRuntimeValue: (name, key, value) => { runtimeStore[`${name}.${key}`] = value; return Promise.resolve(); },
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: { guid: () => 'id-' + Math.random().toString(36).slice(2) },
}));

const rollExpression = vi.fn(() => ({ total: 24, rolls: [1, 6, 5, 6, 3, 3], modifier: 0 }));
vi.mock('../../services/dice/diceRoller.js', () => ({
    rollExpression: (...args) => rollExpression(...args),
}));

let pendingSaveResolve = null;
vi.mock('../../services/automation/common/savePrompt.js', () => ({
    createSaveListener: () => {
        const promise = new Promise((resolve) => { pendingSaveResolve = resolve; });
        return { promise };
    },
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: (campaignName, entry) => { addEntryLogs.push(entry); return Promise.resolve(); },
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: async () => ({ creatures: [], activeCreatureName: 'Abominable Yeti 1' }),
    getCurrentCombatRound: () => 1,
    getCombatSummary: () => null,
}));

// Dispatch pin only: the pure resolvers are owned verbatim by the real module
// tests (yeti-chilling-gaze-dc-success.test.js locks computeDamageAfterSave/
// computeDamageAfterEvasion against the disk dc_success; applyDamage.helpers.
// test.js owns the generic half/none arithmetic). This seam spies what
// saveProcessing.js FORWARDS to applyDamageToTarget — zero on success
// (dc_success:'none'), the full roll on fail. computeDamageAfterSave is not
// mocked: saveProcessing.js never imports it.
const applyDamageToTarget = vi.fn(async (_cs, _target, finalDamage) => ({ finalDamage }));
vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    normalizeSaveType: (t) => String(t || '').toUpperCase(),
    computeDamageAfterEvasion: (total, saveSuccess, dcSuccess, evasionActive) =>
        (evasionActive && dcSuccess === 'half') ? (saveSuccess ? 0 : Math.floor(total / 2))
            : (!saveSuccess ? total : dcSuccess === 'half' ? Math.floor(total / 2) : dcSuccess === 'full' ? total : 0),
    applyDamageToTarget: (...args) => applyDamageToTarget(...args),
}));

vi.mock('../../services/automation/handlers/buffs/circleOfPowerHandler.js', () => ({
    isCircleOfPowerActive: () => false,
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: () => false,
    playerIsImmuneToCondition: () => false,
}));

// The REAL ladder rides through (sweepClassForRounds / sweepClassEarlyEndCopy /
// entryDrainsAtSweepSeam are owned verbatim by expirationQueue.test.js — no
// hand-mirror here that could drift): the until:'rest' asserted below must be
// the real classifier's verdict on the disk row's authored 60 minutes. Only the
// clock WRITE is spied.
const addExpiration = vi.fn();
vi.mock('../../services/rules/effects/expirationQueue.js', async (importActual) => ({
    ...(await importActual()),
    addExpiration: (...args) => addExpiration(...args),
}));

import { processSaveRoll } from './saveProcessing.js';

const campaignName = 'test-campaign';
const YETI = 'Abominable Yeti 1';
const TARGET = 'AberrantSorcerer';

// Disk-is-authority fixture (fix#1362): every forwarded field derives from the
// REAL Abominable Yeti Chilling Gaze row bytes, keyed exactly as the production
// transport stamps them (MonsterCardModal.jsx buildAbilitySaveRollContext:
// saveDc + saveType full word, autoDamage fields, saveConditions via
// extractConditionsFromSaveEffect, successImmunity verbatim). A hand-typed
// duplicate goes stale silently when disk edits; this read-only import cannot.
// Lane map: THIS file owns the live GRANT seam off the disk row; the parse /
// gate / refusal truth tables live in MonsterCardHelpers.gaze-immunity.test.js;
// the disk dc_success lock + real resolver arithmetic live in
// yeti-chilling-gaze-dc-success.test.js. Clause-less rows (e.g. Cold Breath)
// granting nothing on success are parse-owned — the helpers test's null arms
// make grantSuccessImmunity's early return the only possible outcome; not
// re-pinned at this seam.
const gazeRow = monsters.find((m) => m.name === 'Abominable Yeti').actions.find((a) => a.name === 'Chilling Gaze');
const gazeContext = {
    saveDc: gazeRow.save_dc,
    saveType: gazeRow.save_type,
    attackerName: YETI,
    actionName: gazeRow.name,
    dcSuccess: gazeRow.dc_success,
    autoDamageFormula: gazeRow.damage_dice_primary,
    autoDamageDamageType: gazeRow.damage_type_primary,
    saveConditions: extractConditionsFromSaveEffect(gazeRow.save_effect),
    successImmunity: gazeRow.success_immunity,
};

async function resolveSave(context, success, roll) {
    const promise = processSaveRoll({
        rollType: 'save',
        target: { name: TARGET, type: 'player' },
        characterName: TARGET,
        campaignName,
        context,
        logEntry: vi.fn(),
        setPopupHtml: vi.fn(),
    });
    pendingSaveResolve({ success, roll, total: roll, saveBonus: 0, rawRolls: [], mode: 'normal' });
    await promise;
}

beforeEach(() => {
    vi.clearAllMocks();
    for (const k of Object.keys(runtimeStore)) delete runtimeStore[k];
    addEntryLogs.length = 0;
});

describe('MA-0030 Chilling Gaze dc_success:none + 1h gaze immunity', () => {
    // Owner duration ladder (AGENTS.md, restated 2026-11-29): the disk row
    // authors duration_minutes:60 ⇒ exactly 1 hour ⇒ 600 rounds + until:'rest'
    // — a 1-hour immunity drains at a short OR long rest, NEVER at a new
    // initiative roll. The marker→seam drain table is owned verbatim by
    // expirationQueue.test.js (SWEEP_CLASS_SEAMS + seam matrix); this seam
    // pins the REAL classifier's verdict landing on BOTH the registered te and
    // the clock, off the real disk row.
    it('successful save: ZERO damage forwarded, gaze_immunity te sourced from the yeti + 600-round until:\'rest\' clock, grant logged, no conditions', async () => {
        await resolveSave({ ...gazeContext }, true, 24);

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(0);

        const tes = runtimeStore['campaign.targetEffects'] || [];
        expect(tes).toHaveLength(1);
        expect(tes[0]).toMatchObject({ target: TARGET, effect: 'gaze_immunity', source: YETI, duration: '1_hour', rounds: 600, until: 'rest' });

        expect(addExpiration).toHaveBeenCalledTimes(1);
        expect(addExpiration.mock.calls[0][0]).toMatchObject({
            attackerName: YETI,
            targetName: TARGET,
            campaignName,
            rounds: 600,
            until: 'rest',
            effects: [{ type: 'remove_target_effect', effectKey: 'gaze_immunity', source: YETI, target: TARGET }],
        });

        expect(addEntryLogs.some(e => e.automationType === 'gaze_immunity_granted')).toBe(true);
        expect(runtimeStore[`${TARGET}.activeConditions`]).toBeUndefined();
    });

    it('failed save: FULL damage + Paralyzed from the disk save_effect; the success-gate blocks the immunity grant entirely', async () => {
        await resolveSave({ ...gazeContext }, false, 11);

        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget.mock.calls[0][2]).toBe(24);
        expect(runtimeStore[`${TARGET}.activeConditions`]).toEqual(['paralyzed']);
        expect(addExpiration).not.toHaveBeenCalled();
        expect((runtimeStore['campaign.targetEffects'] || []).length).toBe(0);
        expect(addEntryLogs.some(e => e.automationType === 'gaze_immunity_granted')).toBe(false);
    });
});