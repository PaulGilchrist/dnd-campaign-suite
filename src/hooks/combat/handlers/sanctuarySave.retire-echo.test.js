// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-20
// fixpass#871 (:1127 BATCH-4 fleet — fixpass#816 retire-echo honest-exit
// adoption on the ATTACK-path Sanctuary gate). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key BEFORE the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — neither save-result nor
// save-dismissed fires, so this pipeline's wait used to strand the attack
// pipeline forever. The retire-echo listener (riding the ONE shared campaign
// SSE connection via subscribeToSSE) detects the null echo naming the pending
// prompt through the SHARED detector (parseRetiredSavePromptEcho +
// findPendingSavePromptByKeySuffix — the real savePrompt.js module, the same
// leaves the modal family's retire-echo files rely on) and exits honestly:
//  • NEUTRAL — the attack proceeds (nothing adjudicated cannot block it);
//  • the shared save_refused refusal row (zero fabricated verdict rows);
//  • zero post-arm writes (no bucket drain — the clear already wiped the
//    book; the stale local mirror is the disclosed admin-clear residual);
//  • TERMINAL — both window listeners + the SSE subscription detach at
//    detection, so a trailing hygiene echo and a stale save-result are
//    zero-effect (the resolve-once claim gate).
// The falsifier (the #816 law): a NORMAL resolved save is never mistaken for
// a clear — the window dispatch precedes the modal's clearPrompt DELETE, so
// the cleared-key echo can only arrive AFTER the listeners detached.
// Harness mirrors the sanctuarySave.save-dismissed.test.js ledger idiom +
// the modal family's sseClient handler-capture idiom (vi.hoisted-tracked
// unsubscribe spies).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const sse = vi.hoisted(() => ({ handlers: [], unsubscribes: [] }));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
    deleteRuntimeKey: vi.fn(),
}));

// The shared detector stays REAL (the fleet's one canonical parse+match);
// the bucket helper + both refusal-row loggers are double-spied (the
// save-dismissed sibling's pin shape).
vi.mock('../../../services/automation/common/savePrompt.js', async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        setSavePromptBucket: vi.fn(),
        logSaveDismissed: vi.fn(() => Promise.resolve()),
        logSaveRefusedExternally: vi.fn(() => Promise.resolve()),
    };
});

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: { guid: vi.fn(() => 'test-guid-1234') },
}));

vi.mock('../../../services/automation/common/damageRollback.js', () => ({
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn((campaignName, handler) => {
        const unsub = vi.fn();
        sse.handlers.push(handler);
        sse.unsubscribes.push(unsub);
        return unsub;
    }),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { setSavePromptBucket, logSaveRefusedExternally } from '../../../services/automation/common/savePrompt.js';
import { addTargetResult } from '../../../services/automation/common/damageRollback.js';
import { addEntry } from '../../../services/ui/logService.js';
import { handleSanctuarySave } from './sanctuarySave.js';

const PROMPT_ID = 'test-guid-1234';
const PROMPT_KEY = 'change-test-campaign-savePrompt-Paladin-test-guid-1234';

// Sanctuary active on the target Goblin, cast by Cleric (attacker != caster).
function armSanctuary() {
    getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'campaign' && prop === 'targetEffects') {
            return [{ effect: 'sanctuary', target: 'Goblin', source: 'Cleric', saveDc: 13 }];
        }
        if (key === 'campaign' && prop === 'pendingSavePrompts') return {};
        return null;
    });
}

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

// Arms the lane (synchronous until its save-prompt wait), then bounded-polls
// until both window listeners AND the retire-echo SSE listener are visible.
// No game timers; the poll is a test-harness yield only.
async function armLane() {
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

describe('sanctuarySave (attack path) — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sse.handlers.length = 0;
        sse.unsubscribes.length = 0;
        armSanctuary();
        installListenerLedger();
    });

    afterEach(() => {
        addSpy.mockRestore();
        removeSpy.mockRestore();
    });

    it('a null retire-echo naming the PENDING prompt un-strands the gate NEUTRAL (attack proceeds) with the honest refusal row, zero post-arm writes, and TERMINAL listeners', async () => {
        const setPopupHtml = vi.fn();
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', setPopupHtml, vi.fn());
        // The prompt's own pendingSavePrompts registration writes once BEFORE
        // the wait — refusal-scope means nothing MORE is written after the
        // retire (the clear already wiped the book).
        const writesAtArm = setRuntimeValue.mock.calls.length;
        await armLane();

        // The GM's clear null-echoes the prompt's key BEFORE the wipe.
        sse.handlers[0]({ key: PROMPT_KEY, data: null });

        await expect(lane).resolves.toBe(true); // pre-fix this hung forever

        // Both window listeners + the SSE subscription detached at detection.
        expectSymmetricPair();
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        // Zero state writes on refusal: no bucket drain, no further runtime
        // write, no target-result row, no lost-attack popup.
        expect(setRuntimeValue).toHaveBeenCalledTimes(writesAtArm);
        expect(setSavePromptBucket).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        expect(setPopupHtml).not.toHaveBeenCalled();
        // Honest refusal row via the shared helper, never a fabricated verdict.
        expect(logSaveRefusedExternally).toHaveBeenCalledTimes(1);
        expect(logSaveRefusedExternally).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            casterName: 'Paladin',
            abilityName: 'Sanctuary',
            targetName: 'Paladin',
            saveDc: 13,
            saveType: 'WIS',
            logPrefix: '[sanctuary]',
        }));
        const verdictRows = addEntry.mock.calls.map((c) => c[1]).filter((e) => e?.type === 'save_result');
        expect(verdictRows).toHaveLength(0);

        // TERMINAL: the SSE subscription is gone — the unsubscribe fired
        // EXACTLY once (production removes the handler from the shared
        // connection, so a trailing hygiene echo can never reach it again)
        // and both window listeners are detached: a stale save-result and a
        // stale save-dismissed are synchronous no-ops (the resolve-once
        // claim gate — the promise settled at detection).
        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, bonus: 2 });
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Paladin' });
        expect(ledger.open).toBe(0);
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        expect(logSaveRefusedExternally).toHaveBeenCalledTimes(1);
        expect(setSavePromptBucket).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        expect(setPopupHtml).not.toHaveBeenCalled();
    });

    it('a NORMAL resolved save is never mistaken for a clear — the rolled verdict stands and the trailing hygiene echo of the same key is INERT (the falsifier)', async () => {
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', vi.fn(), vi.fn());
        await armLane();

        // The player rolls — the result resolves through the NORMAL lane (the
        // window dispatch precedes the modal's clearPrompt DELETE, so the
        // cleared-key echo can only ever arrive AFTER the listeners detached).
        dispatch('save-result', { promptId: PROMPT_ID, success: true, roll: 16, total: 18, bonus: 2 });

        await expect(lane).resolves.toBe(true);
        expectSymmetricPair();
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);

        // The rolled verdict: the attack proceeds with the success target
        // result + the save_result row.
        expect(addTargetResult).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            targetName: 'Paladin',
            saveResult: 'success',
        }));
        const verdictRows = addEntry.mock.calls.map((c) => c[1]).filter((e) => e?.type === 'save_result');
        expect(verdictRows).toHaveLength(1);

        // The falsifier's structural half: the normal resolve detached the
        // retire-echo listener (unsubscribe fired EXACTLY once) BEFORE the
        // modal's clearPrompt DELETE could publish the cleared-key echo — a
        // trailing hygiene echo can never reach this gate, so no refusal row
        // and no verdict doubling are possible from one.
        expect(sse.unsubscribes[0]).toHaveBeenCalledTimes(1);
        expect(ledger.open).toBe(0);
        expect(logSaveRefusedExternally).not.toHaveBeenCalled();
        expect(addTargetResult).toHaveBeenCalledTimes(1);
    });

    it('a retire-echo naming a DIFFERENT prompt or carrying a value stays inert — the real save still resolves normally', async () => {
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', vi.fn(), vi.fn());
        await armLane();

        // A foreign promptId's key (another pending save retiring elsewhere)
        // must not touch this gate's wait.
        sse.handlers[0]({ key: 'change-test-campaign-savePrompt-SomeoneElse-other-pid', data: null });
        // A value echo (an arm/resolve) is not a retire either.
        sse.handlers[0]({ key: PROMPT_KEY, data: { promptId: PROMPT_ID } });
        expect(ledger.open).toBe(2); // still armed — membership + null-data guards

        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, bonus: 2 });
        await expect(lane).resolves.toBe(false); // failed save — attack lost
        expectSymmetricPair();
        expect(logSaveRefusedExternally).not.toHaveBeenCalled();
    });
});