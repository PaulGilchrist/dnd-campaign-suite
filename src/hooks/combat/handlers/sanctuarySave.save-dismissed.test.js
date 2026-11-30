// @maintained-by-ai 2026-11-28
// Stuck-listener rollback leak (consolidated item 13 facet): the ATTACK-path
// Sanctuary WIS-save gate awaited a RAW `save-result` window listener with no
// `save-dismissed` companion — the 2026-11-05 sweep family (saveOnlyHandler,
// DivineSparkModal, StepsOfTheFeyTauntModal.waitForSaveResult) fixed every
// sibling site; this pipeline-waiting lane was missed. An un-rolled GM Dismiss
// (SavePromptModal broadcasts ONLY save-dismissed, never a save-result)
// stranded the attack pipeline forever AND leaked both window listeners.
// Pins (house ledger idiom, same shape as the modal family's
// .save-dismissed.test lanes):
//  • confirm arms exactly ONE save-result + ONE save-dismissed companion;
//  • matching save-dismissed detaches BOTH under byte-identical handler
//    identities and un-strands with the NEUTRAL outcome (attack proceeds —
//    nothing adjudicated cannot block it) with ZERO state writes (the modal's
//    Dismiss seam already dropPendingSavePrompt'd the row) and the shared
//    logSaveDismissed refusal row;
//  • stale save-result after the dismiss is ZERO-EFFECT (no lost-attack popup,
//    no success/failure rows);
//  • mismatched promptId stays inert; a resolved save detaches the companion
//    so a trailing save-dismissed cannot log a phantom refusal.
// The rolled save faces (fail → attack lost, success → proceeds) stay owned
// by the useLoggedDiceRollAttack lanes; this file owns only the dismiss path.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
    setSavePromptBucket: vi.fn(),
    logSaveDismissed: vi.fn(() => Promise.resolve()),
    createSaveListener: vi.fn(() => ({ promptId: 'mock-p', promise: new Promise(() => {}) })),
}));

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

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { setSavePromptBucket, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addTargetResult } from '../../../services/automation/common/damageRollback.js';
import { addEntry } from '../../../services/ui/logService.js';
import { handleSanctuarySave } from './sanctuarySave.js';

const PROMPT_ID = 'test-guid-1234';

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
// the ledger until both listeners are visible. Returns NOTHING: an async
// helper that RETURNED the pending lane would have it adopted, and awaiting
// the helper could never hand control back before the dispatch settles the
// lane (async-return thenable adoption). No game timers; the poll is a
// test-harness yield only.
async function armLane() {
    for (let i = 0; i < 50 && ledger.adds.length < 2; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(ledger.adds.map((a) => a.type).sort()).toEqual(['save-dismissed', 'save-result']);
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

describe('sanctuarySave (attack path) — save-dismissed detach', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        armSanctuary();
        installListenerLedger();
    });

    afterEach(() => {
        addSpy.mockRestore();
        removeSpy.mockRestore();
    });

    it('arms exactly ONE save-result + ONE save-dismissed companion for the prompt', async () => {
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', vi.fn(), vi.fn());
        await armLane();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Paladin' });
        await lane;
        expectSymmetricPair();
    });

    it('matching save-dismissed detaches BOTH, un-strands NEUTRAL (attack proceeds) with zero state writes', async () => {
        const setPopupHtml = vi.fn();
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', setPopupHtml, vi.fn());
        // The prompt's own pendingSavePrompts registration writes once BEFORE
        // the wait — refusal-scope means nothing MORE is written after the
        // dismiss (the modal's Dismiss seam owns the row drop).
        const writesAtArm = setRuntimeValue.mock.calls.length;
        await armLane();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Paladin' });

        await expect(lane).resolves.toBe(true); // pre-fix this hung forever

        expectSymmetricPair();
        // Zero state writes on refusal: no bucket drain, no further runtime
        // write, no target-result row.
        expect(setRuntimeValue).toHaveBeenCalledTimes(writesAtArm);
        expect(setSavePromptBucket).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        expect(setPopupHtml).not.toHaveBeenCalled();
        // Honest refusal row via the shared helper, never a fabricated verdict.
        expect(logSaveDismissed).toHaveBeenCalledTimes(1);
        expect(logSaveDismissed).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            casterName: 'Paladin',
            abilityName: 'Sanctuary',
            targetName: 'Paladin',
            saveDc: 13,
            saveType: 'WIS',
        }));
        const verdictRows = addEntry.mock.calls.map((c) => c[1]).filter((e) => e?.type === 'save_result');
        expect(verdictRows).toHaveLength(0);
    });

    it('a stale save-result after the dismiss is ZERO-EFFECT (no lost-attack popup, no rows)', async () => {
        const setPopupHtml = vi.fn();
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', setPopupHtml, vi.fn());
        await armLane();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Paladin' });
        await lane;

        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, bonus: 2 });
        await new Promise((resolve) => setTimeout(resolve, 5));

        expect(ledger.open).toBe(0);
        expect(setPopupHtml).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        expect(logSaveDismissed).toHaveBeenCalledTimes(1);
    });

    it('save-dismissed for a different promptId stays inert; a resolved save detaches the companion (trailing dismiss: no phantom refusal)', async () => {
        const lane = handleSanctuarySave('Paladin', 'Goblin', 'test-campaign', vi.fn(), vi.fn());
        await armLane();
        dispatch('save-dismissed', { promptId: 'someone-else', targetName: 'Paladin' });
        expect(ledger.open).toBe(2); // still armed — mismatch guard

        dispatch('save-result', { promptId: PROMPT_ID, success: true, roll: 16, total: 18, bonus: 2 });
        await expect(lane).resolves.toBe(true);
        expectSymmetricPair();

        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Paladin' });
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(logSaveDismissed).not.toHaveBeenCalled();
    });
});
