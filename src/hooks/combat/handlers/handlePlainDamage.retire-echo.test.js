// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:03:31
// fixpass#871 (:1127 BATCH-4 fleet — fixpass#816 retire-echo honest-exit
// adoption on the Death Strike save lane). The admin-clear / campaign-DELETE
// lanes null-echo every live savePrompt-* key BEFORE the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — neither save-result nor
// save-dismissed fires, so waitForSaveResult used to strand the damage
// pipeline forever. The retire-echo listener (riding the ONE shared campaign
// SSE connection via subscribeToSSE) detects the null echo naming the pending
// prompt through the SHARED detector (parseRetiredSavePromptEcho +
// findPendingSavePromptByKeySuffix — the real savePrompt.js module, the same
// leaves the modal family's retire-echo files rely on) and exits honestly —
// the save-dismissed sibling's NEUTRAL shape verbatim:
//  • damage NOT doubled (CLA-080 delta leg never runs), no fabricated
//    save_result row;
//  • the shared save_refused refusal row (real logSaveRefusedExternally →
//    the mocked addEntry, the sibling's row-census idiom);
//  • TERMINAL — both window listeners + the SSE subscription detach at
//    detection, so a stale save-result is zero-effect (the resolve-once
//    claim gate).
// The falsifier (the #816 law): a NORMAL resolved save is never mistaken for
// a clear — the window dispatch precedes the modal's clearPrompt DELETE, so
// the cleared-key echo can only arrive AFTER the listeners detached.
// The queue-drain falsifier (the modal family's re-echo pin) does NOT apply
// here — this waiter is the ONE-flush variant: membership is a static
// single-element closure and the real sseClient unsubscribe synchronously
// deletes the handler, so a re-echo can never reach a detached listener;
// the refusal-row count is resolve-once protected (the caller crosses the
// single await exactly once). The TERMINAL block below pins that detach.
// Harness mirrors handlePlainDamage.save-dismissed.test.js (same entry:
// createLogDamageAndShow) + the modal family's sseClient handler-capture
// idiom (vi.hoisted-tracked unsubscribe spies).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const sse = vi.hoisted(() => ({ handlers: [], unsubscribes: [] }));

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
    deleteRuntimeKey: vi.fn(),
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/encounters/combatData.js', () => ({
    loadCombatSummary: vi.fn(),
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    hasIgnoreResistance: vi.fn(),
    playerIsImmuneToCondition: vi.fn(),
    hasGreatWeaponFighting: vi.fn(),
    applyGreatWeaponFightingToDamage: vi.fn((rolls) => rolls),
}));

vi.mock('../../../services/rules/features/invisibilityService.js', () => ({
    endInvisibilityOnHostileAction: vi.fn(),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/rules/combat/aoeService.js', () => ({
    getAffectedCreatures: vi.fn(),
    processAoeNpcs: vi.fn(),
    sendAoePlayerSaves: vi.fn(),
}));

vi.mock('../loggedDiceRollUtils.js', () => ({
    getGuardianProtectionAcBonus: vi.fn(() => 0),
    readAoeContext: vi.fn(),
    hasPotentCantrip: vi.fn(),
    isMagicMissileImmune: vi.fn(),
    hasSoulstitchProtection: vi.fn(),
    applyMinDamageAdjustment: vi.fn((d) => d),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/rules/combat/applyDamage.js', () => ({
    computeDamageAfterSave: vi.fn((total, success, _dcSuccess) => success ? Math.floor(total / 2) : total),
    rollSaveForCreature: vi.fn(),
    applyDamageToTarget: vi.fn(),
    clearReTriggeredSequence: vi.fn(),
}));

vi.mock('../../combat/auras/bardicInspirationState.js', () => ({
    hasBardicInspirationOffense: vi.fn(),
    getBardicInspirationDieSize: vi.fn(),
    getBardicInspirationDieSizeFromClass: vi.fn(),
}));

vi.mock('../../rules/spells/empoweredSpellService.js', () => ({
    hasEmpoweredSpell: vi.fn(),
}));

vi.mock('../../rules/spells/metamagicRules.js', () => ({
    getChaModifier: vi.fn(),
}));

vi.mock('../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn((campaignName, handler) => {
        const unsub = vi.fn();
        sse.handlers.push(handler);
        sse.unsubscribes.push(unsub);
        return unsub;
    }),
}));

import { getRuntimeValue } from '../../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../../services/encounters/combatData.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { addEntry } from '../../../services/ui/logService.js';
import { createLogDamageAndShow } from '../useLoggedDiceRollDamage.js';

const PROMPT_ID = 'test-guid-1234';
const PROMPT_KEY = 'change-test-campaign-savePrompt-Goblin-test-guid-1234';
const HIT = {
    name: 'Longsword',
    formula: '1d8+3',
    total: 8,
    rolls: [5, 3],
    modifier: 3,
    context: { targetName: 'Goblin', damageType: 'slashing' },
};

// Pass-through ledger over the two save events: exact add/remove handler
// identities plus a live-listener count (save-dismissed family harness).
let ledger;
let addSpy;
let removeSpy;

function installListenerLedger() {
    ledger = { open: 0, adds: [], removes: [] };
    const realAdd = window.addEventListener.bind(window);
    const realRemove = window.removeEventListener.bind(window);
    addSpy = vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') {
            ledger.open += 1;
            ledger.adds.push({ type, fn });
        }
        return realAdd(type, fn, opts);
    });
    removeSpy = vi.spyOn(window, 'removeEventListener').mockImplementation((type, fn, opts) => {
        if (type === 'save-result' || type === 'save-dismissed') {
            ledger.open -= 1;
            ledger.removes.push({ type, fn });
        }
        return realRemove(type, fn, opts);
    });
}

async function waitForArm() {
    for (let i = 0; i < 50 && (ledger.adds.length < 2 || sse.handlers.length === 0); i++) {
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(ledger.adds.map((a) => a.type).sort()).toEqual(['save-dismissed', 'save-result']);
    expect(sse.handlers).toHaveLength(1);
}

function expectSymmetricPair() {
    expect(ledger.adds.map((a) => a.type).sort()).toEqual(['save-dismissed', 'save-result']);
    for (const { type, fn } of ledger.adds) {
        expect(ledger.removes.some((r) => r.type === type && r.fn === fn)).toBe(true);
    }
    expect(ledger.removes).toHaveLength(ledger.adds.length);
    expect(ledger.open).toBe(0);
}

const dispatch = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));

describe('Death Strike waitForSaveResult — external-clear retire-echo honest exit (fixpass#871)', () => {
    const deps = {
        characterName: 'TestFighter',
        campaignName: 'test-campaign',
        characters: [{ name: 'TestFighter' }, { name: 'Goblin' }],
        setPopupHtml: vi.fn(),
        logEntry: vi.fn(),
        pendingSaves: {},
    };

    beforeEach(() => {
        getRuntimeValue.mockReset();
        loadCombatSummary.mockReset().mockResolvedValue({
            creatures: [{ name: 'Goblin', type: 'npc', ac: 12, currentHp: 10, maxHp: 10 }],
        });
        applyDamageToTarget.mockReset().mockReturnValue({ finalDamage: 8, newHp: 5, damageReduced: false });
        addEntry.mockClear();
        deps.logEntry.mockClear();
        deps.setPopupHtml.mockClear();
        sse.handlers.length = 0;
        sse.unsubscribes.length = 0;
        getRuntimeValue.mockImplementation((key, prop) =>
            (key === 'campaign' && prop === 'targetEffects')
                ? [{ effect: 'death_strike', target: 'Goblin', saveDc: 15, saveType: 'CON' }]
                : null);
        installListenerLedger();
    });

    afterEach(() => {
        addSpy.mockRestore();
        removeSpy.mockRestore();
    });

    const refusedRows = () => addEntry.mock.calls
        .map((call) => call[1])
        .filter((entry) => entry?.automationType === 'save_refused');

    const saveVerdictRows = () => deps.logEntry.mock.calls
        .map((call) => call[0])
        .filter((entry) => entry?.type === 'save_result' || entry?.note === 'death_strike_double_delta');

    it('a null retire-echo naming the PENDING prompt un-strands the lane NEUTRAL (damage NOT doubled) with the honest refusal row, and is TERMINAL', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();

        // The GM's clear null-echoes the prompt's key BEFORE the wipe.
        sse.handlers[0]({ key: PROMPT_KEY, data: null });

        await run; // must settle — pre-fix this hung forever

        // Both window listeners + the SSE subscription detached at detection.
        expectSymmetricPair();
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        // Neutral: base damage leg only, never the CLA-080 doubling delta leg.
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        // No fabricated save verdict, only the shared save_refused trace.
        expect(saveVerdictRows()).toHaveLength(0);
        expect(refusedRows()).toHaveLength(1);
        expect(refusedRows()[0]).toMatchObject({
            automationDetail: 'save_refused',
            characterName: 'TestFighter',
            targetName: 'Goblin',
            saveDc: 15,
            saveType: 'CON',
            abilityName: 'Death Strike',
        });

        // TERMINAL: a stale save-result for the SAME promptId cannot
        // resurrect the lane — the listeners are gone and the SSE
        // subscription detached exactly once (the resolve-once claim gate).
        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, saveBonus: 2, rawRolls: [4] });
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(ledger.open).toBe(0);
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);
        expect(saveVerdictRows()).toHaveLength(0);
        expect(refusedRows()).toHaveLength(1);
    });

    it('a NORMAL resolved save is never mistaken for a clear — the rolled verdict stands and no refusal row rides (the falsifier)', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();

        // The player rolls — the result resolves through the NORMAL lane (the
        // window dispatch precedes the modal's clearPrompt DELETE, so the
        // cleared-key echo can only ever arrive AFTER the listeners detached).
        dispatch('save-result', { promptId: PROMPT_ID, success: true, roll: 18, total: 21, saveBonus: 3, rawRolls: [18] });
        await run;
        expectSymmetricPair();

        // The success verdict row rides; damage NOT doubled.
        expect(saveVerdictRows()).toHaveLength(1);
        expect(applyDamageToTarget).toHaveBeenCalledTimes(1);

        // The falsifier's structural half: the normal resolve detached the
        // retire-echo listener (unsubscribe fired EXACTLY once) BEFORE the
        // modal's clearPrompt DELETE could publish the cleared-key echo — a
        // trailing hygiene echo can never reach this lane, so no refusal row
        // rides from one.
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        expect(refusedRows()).toHaveLength(0);
    });

    it('a retire-echo naming a DIFFERENT prompt stays inert — the real save still resolves normally', async () => {
        const run = createLogDamageAndShow(deps)(HIT);
        await waitForArm();

        // A foreign promptId's key (another pending save retiring elsewhere)
        // must not touch this lane's wait.
        sse.handlers[0]({ key: 'change-test-campaign-savePrompt-SomeoneElse-other-pid', data: null });
        expect(sse.unsubscribes[0]).not.toHaveBeenCalled(); // still armed

        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, saveBonus: 2, rawRolls: [4] });
        await run;
        expectSymmetricPair();

        // The failed save paid the CLA-080 doubling delta leg (base + delta).
        expect(applyDamageToTarget).toHaveBeenCalledTimes(2);
        expect(saveVerdictRows()).toHaveLength(1);
        expect(refusedRows()).toHaveLength(0);
    });
});