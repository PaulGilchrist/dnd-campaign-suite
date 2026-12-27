// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:10:39
// fixpass#871 (:1127 BATCH-4 fleet — fixpass#816 retire-echo honest-exit
// adoption on the Unbreakable Majesty save lane; the loggedDiceRollUtils
// census lane — dispatchUnbreakableMajestySave queues the prompt, its sole
// consumer runUnbreakableMajesty (hitResolution.js) owns the wait). The
// admin-clear / campaign-DELETE lanes null-echo every live savePrompt-* key
// BEFORE the wipe (campaigns-admin.js publishPromptRetireEchoes) and
// SavePromptModal retires its queued prompt SILENTLY on that echo — neither
// save-result nor save-dismissed fires, so this pipeline's wait used to
// strand the attack forever (the rolled hit never resolved). The retire-echo
// listener (riding the ONE shared campaign SSE connection via
// subscribeToSSE) detects the null echo naming the pending prompt through the
// SHARED detector (parseRetiredSavePromptEcho + findPendingSavePromptByKeySuffix
// — the real savePrompt.js module) and exits honestly — the dismissed
// companion's doctrine verbatim:
//  • NO auto-miss — nothing adjudicated cannot punish the attacker; the
//    attacker keeps the rolled hit (hit-consumed te clear as the success
//    face's signature);
//  • the shared save_refused refusal row (zero fabricated save verdicts);
//  • TERMINAL — both window listeners + the SSE subscription detach at
//    detection, so a stale save-result is zero-effect (the resolve-once
//    claim gate).
// The falsifier (the #816 law): a NORMAL resolved save is never mistaken for
// a clear — the window dispatch precedes the modal's clearPrompt DELETE, so
// the cleared-key echo can only arrive AFTER the listeners detached.
// The queue-drain falsifier (the modal family's re-echo pin, batch #469
// run2#5473) does NOT apply here — this waiter is the ONE-flush variant
// (the run2#5484 handlePlainDamage verdict, same shape; verified against
// disk 2026-12-27): membership is a static single-element closure
// ([{ targetName: attackerName, promptId }], hitResolution.js:97) and the
// real sseClient unsubscribe synchronously Set.deletes the handler
// (sseClient.js:103-104), so a re-echo can never reach a detached listener
// in production; the refusal-row count is resolve-once protected (the
// caller crosses the single await exactly once). A re-echo pin here would
// assert a harness artifact (the captured mock handler survives detach) —
// declined as brittleness. Do not re-investigate.
// Harness mirrors useLoggedDiceRollAttack.target-effects-majesty-save.test.js
// (same entry: createLogAndShow + the majesty mocks) + the modal family's
// sseClient handler-capture idiom (vi.hoisted-tracked unsubscribe spies).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const sse = vi.hoisted(() => ({ handlers: [], unsubscribes: [] }));

vi.mock('../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
    rollExpression: vi.fn(),
}));

vi.mock('../../services/ui/utils.js', () => ({
    default: {
        getName: vi.fn((n) => n || 'Unknown'),
        guid: vi.fn(() => 'test-guid-1234'),
    },
    DEBUG_FORCE_CRIT: false,
}));

vi.mock('../../services/ui/storage.js', () => ({
    default: {
        get: vi.fn(),
        set: vi.fn(),
        getProperty: vi.fn(),
        setProperty: vi.fn(),
    },
}));

vi.mock('../../services/rules/combat/damageUtils.js', () => ({
    getTargetFromAttacker: vi.fn(),
    findCreatureByName: vi.fn(() => null),
}));

vi.mock('../../services/rules/combat/applyDamage.js', () => ({
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
    addStorageChangeListener: vi.fn(),
}));

vi.mock('../../services/rules/effects/expirations.js', () => ({
    clearAllExpirationEffects: vi.fn(),
}));

vi.mock('../../services/rules/effects/restRules.js', () => ({
    clearHuntersMarkConcentration: vi.fn(),
}));

vi.mock('../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCurrentCombatRound: vi.fn(),
}));

vi.mock('../../services/combat/auras/unbreakableMajesty.js', () => ({
    isUnbreakableMajestyActive: vi.fn(),
    getUnbreakableMajestySaveDc: vi.fn(),
    hasAttackerTriggeredMajesty: vi.fn(),
    markAttackerTriggeredMajesty: vi.fn(),
}));

vi.mock('../../services/rules/spells/postCastRiderService.js', () => ({
    getEmpoweredEvocationFeatures: vi.fn(() => []),
    getEmpoweredEvocationIntModifier: vi.fn(),
}));

vi.mock('../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('./loggedDiceRollUtils.js', () => ({
    getBaitAndSwitchAcBonus: vi.fn(() => 0),
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    getParryAcBonus: vi.fn(() => 0),
    getSlowAcPenalty: vi.fn(() => 0),
    dispatchUnbreakableMajestySave: vi.fn(),
    hasPotentCantrip: vi.fn(),
    getShieldAcBonus: vi.fn(() => 0),
    getShieldOfFaithAcBonus: vi.fn(() => 0),
    getWardingBondAcBonus: vi.fn(() => 0),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
    loadManeuvers: vi.fn(),
    loadWildMagicSurgeTable: vi.fn(async () => []),
}));

vi.mock('../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn((campaignName, handler) => {
        const unsub = vi.fn();
        sse.handlers.push(handler);
        sse.unsubscribes.push(unsub);
        return unsub;
    }),
}));

import { rollD20 } from '../../services/dice/diceRoller.js';
import { getTargetFromAttacker } from '../../services/rules/combat/damageUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import {
    isUnbreakableMajestyActive,
    getUnbreakableMajestySaveDc,
    hasAttackerTriggeredMajesty,
    markAttackerTriggeredMajesty,
} from '../../services/combat/auras/unbreakableMajesty.js';
import { dispatchUnbreakableMajestySave } from './loggedDiceRollUtils.js';
import { addEntry } from '../../services/ui/logService.js';
import { createLogAndShow } from './useLoggedDiceRollAttack.js';

const MAJESTY_PROMPT_ID = 'majesty-test-guid-1234'; // `majesty-${utils.guid()}`
// The prompt's targetName is the ATTACKER (the one who rolls the CHA save —
// dispatchUnbreakableMajestySave(campaign, defender, attacker, ...) sends
// targetName: attacker), so the retire-echo key suffix is
// '<attackerName>-<promptId>'.
const MAJESTY_PROMPT_KEY = 'change-test-campaign-savePrompt-TestWizard-majesty-test-guid-1234';

describe('Unbreakable Majesty save lane — external-clear retire-echo honest exit (fixpass#871)', () => {
    const deps = {
        characterName: 'TestWizard',
        campaignName: 'test-campaign',
        characters: [{ name: 'Goblin', computedStats: { armorClass: 12 } }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        autoDamageSourceRef: { current: null },
    };

    beforeEach(() => {
        vi.clearAllMocks();
        sse.handlers.length = 0;
        sse.unsubscribes.length = 0;
        rollD20.mockReset().mockReturnValue(15); // +3 vs ac:15 → hit unless revoked
        getTargetFromAttacker.mockReset().mockReturnValue({ name: 'Goblin', ac: 15 });
        getRuntimeValue.mockReset().mockReturnValue(null);
        setRuntimeValue.mockReset();
        loadCombatSummary.mockReset().mockResolvedValue({ creatures: [{ name: 'Goblin', type: 'npc', ac: 15 }] });
        isUnbreakableMajestyActive.mockReset();
        hasAttackerTriggeredMajesty.mockReset();
        getUnbreakableMajestySaveDc.mockReset();
        markAttackerTriggeredMajesty.mockReset();
        dispatchUnbreakableMajestySave.mockReset();
    });

    // Stateful fake for campaign.targetEffects — the majesty-save sibling's
    // harness idiom (real store semantics for the independent read/write
    // blocks in attackPostProcessing).
    let teStore;

    function mockTargetEffects(initial) {
        teStore = initial === null ? null : [...initial];
        getRuntimeValue.mockImplementation((name, prop) =>
            (name === 'campaign' && prop === 'targetEffects' ? teStore : null));
        setRuntimeValue.mockImplementation((name, prop, value) => {
            if (name === 'campaign' && prop === 'targetEffects') teStore = value;
            return Promise.resolve();
        });
    }

    function roll(name, bonus, rollType, context = {}) {
        return createLogAndShow(deps)(name, bonus, rollType, context);
    }

    function armMajesty(saveDc = 15) {
        isUnbreakableMajestyActive.mockReturnValue(true);
        hasAttackerTriggeredMajesty.mockReturnValue(false);
        getUnbreakableMajestySaveDc.mockReturnValue(saveDc);
    }

    // Bounded poll until the retire-echo SSE listener is armed (the roll
    // chain is async — loadCombatSummary awaits precede the wait). No game
    // timers; the poll is a test-harness yield only.
    async function waitForSseArm() {
        for (let i = 0; i < 50 && sse.handlers.length === 0; i++) {
            await new Promise((resolve) => setTimeout(resolve, 5));
        }
        expect(sse.handlers).toHaveLength(1);
    }

    const refusedRows = () => addEntry.mock.calls
        .map((call) => call[1])
        .filter((entry) => entry?.automationType === 'save_refused');

    const majestyVerdictRows = () => deps.logEntry.mock.calls
        .map((call) => call[0])
        .filter((entry) => /failed the CHA save|succeeded on the CHA save/.test(entry?.description || ''));

    it('a null retire-echo naming the PENDING majesty prompt un-strands the attack with NO auto-miss, the honest refusal row, and a TERMINAL detach', async () => {
        armMajesty();
        const vex = { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Goblin', source: 'Vex' };
        const distract = { effect: 'distracting_strike_advantage', target: 'Goblin', source: 'OtherEnemy' };
        const sap = { effect: 'disadvantage_next_attack', target: 'TestWizard', source: 'Hand of Harm' };
        const other = { effect: 'other_effect', target: 'TestWizard' };
        mockTargetEffects([vex, distract, sap, other]);

        const run = roll('Longsword', 3, 'attack', { targetName: 'Goblin' });
        await waitForSseArm();

        // The GM's clear null-echoes the prompt's key BEFORE the wipe.
        sse.handlers[0]({ key: MAJESTY_PROMPT_KEY, data: null });

        await run; // must settle — pre-fix this hung forever

        // The prompt was armed for the ATTACKER's CHA save at the majesty DC.
        expect(dispatchUnbreakableMajestySave).toHaveBeenCalledWith(
            'test-campaign', 'Goblin', 'TestWizard', 15, MAJESTY_PROMPT_ID,
        );
        // NO auto-miss — nothing adjudicated cannot punish the attacker: the
        // rolled hit (18 ≥ 15) resolves, so hit-consumed te clear as the
        // success face's signature (vex resurrected by the distracting write,
        // sap stripped — the same-snapshot quirk the sibling documents).
        expect(teStore).toEqual([vex, other]);
        // The honest refusal row via the shared helper, never a fabricated
        // save verdict (neither "failed" nor "succeeded" rides).
        expect(refusedRows()).toHaveLength(1);
        expect(refusedRows()[0]).toMatchObject({
            characterName: 'TestWizard',
            abilityName: 'Unbreakable Majesty',
            targetName: 'TestWizard',
            saveDc: 15,
            saveType: 'CHA',
        });
        expect(majestyVerdictRows()).toHaveLength(0);
        // TERMINAL — both window listeners + the SSE subscription detach at
        // detection. The window half: a stale save-result AFTER detection is
        // ZERO-EFFECT (the resolve-once claim gate) — no fabricated verdict
        // rides and no second refusal appears.
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId: MAJESTY_PROMPT_ID, success: false },
        }));
        expect(majestyVerdictRows()).toHaveLength(0);
        expect(refusedRows()).toHaveLength(1);
        // The SSE half: detached exactly once at detection.
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
    });

    it('a NORMAL resolved save is never mistaken for a clear — the rolled verdict stands and no refusal row rides (the falsifier)', async () => {
        armMajesty(17);
        const vex = { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Goblin', source: 'Vex' };
        const distract = { effect: 'distracting_strike_advantage', target: 'Goblin', source: 'OtherEnemy' };
        const sap = { effect: 'disadvantage_next_attack', target: 'TestWizard', source: 'Hand of Harm' };
        const other = { effect: 'other_effect', target: 'TestWizard' };
        mockTargetEffects([vex, distract, sap, other]);

        const run = roll('Longsword', 3, 'attack', { targetName: 'Goblin' });
        await waitForSseArm();

        // The player rolls — the result resolves through the NORMAL lane (the
        // window dispatch precedes the modal's clearPrompt DELETE, so the
        // cleared-key echo can only ever arrive AFTER the listeners detached).
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId: MAJESTY_PROMPT_ID, success: true },
        }));

        await run;

        // The success face: the hit resolves, the verdict row rides.
        expect(teStore).toEqual([vex, other]);
        expect(majestyVerdictRows()).toHaveLength(1);
        expect(majestyVerdictRows()[0].description).toMatch(/succeeded on the CHA save/);
        // The falsifier's structural half: the normal resolve detached the
        // retire-echo listener (unsubscribe fired EXACTLY once) BEFORE the
        // modal's clearPrompt DELETE could publish the cleared-key echo — a
        // trailing hygiene echo can never reach this lane, so no refusal row
        // rides from one.
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        expect(refusedRows()).toHaveLength(0);
    });

    it('a retire-echo naming a DIFFERENT prompt stays inert — the real failed save still revokes the hit', async () => {
        armMajesty();
        const vex = { effect: 'next_attack_advantage', target: 'TestWizard', vexTarget: 'Goblin', source: 'Vex' };
        const distract = { effect: 'distracting_strike_advantage', target: 'Goblin', source: 'OtherEnemy' };
        const sap = { effect: 'disadvantage_next_attack', target: 'TestWizard', source: 'Hand of Harm' };
        const other = { effect: 'other_effect', target: 'TestWizard' };
        mockTargetEffects([vex, distract, sap, other]);

        const run = roll('Longsword', 3, 'attack', { targetName: 'Goblin' });
        await waitForSseArm();

        // A foreign promptId's key (another pending save retiring elsewhere)
        // must not touch this lane's wait.
        sse.handlers[0]({ key: 'change-test-campaign-savePrompt-SomeoneElse-other-pid', data: null });
        expect(sse.unsubscribes[0]).not.toHaveBeenCalled(); // still armed

        // The real failed save resolves normally — the hit is revoked.
        window.dispatchEvent(new CustomEvent('save-result', {
            detail: { promptId: MAJESTY_PROMPT_ID, success: false },
        }));
        await run;

        expect(teStore).toEqual([vex, distract, other]); // hit-consumed te live on
        expect(majestyVerdictRows()).toHaveLength(1);
        expect(majestyVerdictRows()[0].description).toMatch(/failed the CHA save/);
        expect(refusedRows()).toHaveLength(0);
    });
});