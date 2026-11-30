// @maintained-by-ai 2026-11-28
// Stuck-listener rollback leak (consolidated item 13 facet): the DAMAGE-path
// Sanctuary WIS-save gate awaited a RAW `save-result` window listener with no
// `save-dismissed` companion — the 2026-11-05 sweep family (saveOnlyHandler,
// DivineSparkModal, StepsOfTheFeyTauntModal.waitForSaveResult) fixed every
// sibling site; this pipeline-waiting lane was missed. An un-rolled GM Dismiss
// (SavePromptModal broadcasts ONLY save-dismissed, never a save-result)
// stranded the damage pipeline forever AND leaked both window listeners.
// Pins (house ledger idiom, twin of sanctuarySave.save-dismissed.test.js on
// the attack-path sibling):
//  • the gate arms exactly ONE save-result + ONE save-dismissed companion;
//  • matching save-dismissed detaches BOTH under byte-identical handler
//    identities and un-strands NEUTRAL ({blocked:false} — nothing adjudicated
//    cannot block the spell) with zero post-arm state writes and the shared
//    logSaveDismissed refusal row;
//  • stale save-result after the dismiss is ZERO-EFFECT (no blocked verdict);
//  • mismatched promptId stays inert; a resolved save detaches the companion
//    so a trailing save-dismissed cannot log a phantom refusal.
// The rolled save faces stay owned by handleSanctuarySave.test.js and
// useLoggedDiceRollDamage.sanctuary.test.js; this file owns the dismiss path.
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

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { setSavePromptBucket, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { handleSanctuarySave } from './handleSanctuarySave.js';

const PROMPT_ID = 'test-guid-1234';
const CONTEXT = { targetName: 'Ally', saveDc: 12, saveType: 'dex' };

// Sanctuary active on Ally (cast by Cleric); damage dealer 'Ranger' != caster.
function armSanctuary() {
    getRuntimeValue.mockImplementation((key, prop) => {
        if (key === 'campaign' && prop === 'targetEffects') {
            return [{ effect: 'sanctuary', target: 'Ally', source: 'Cleric', saveDc: 13 }];
        }
        if (key === 'campaign' && prop === 'pendingSavePrompts') return {};
        return null;
    });
}

// Pass-through ledger over the two save events (save-dismissed family harness).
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

// Bounded-poll until both listeners are visible. Returns NOTHING on purpose:
// an async helper RETURNING the pending lane would adopt it (thenable
// adoption) and could never hand control back before the dispatch settles it.
async function armLane() {
    for (let i = 0; i < 50 && ledger.adds.length < 2; i++) {
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(ledger.adds.map((a) => a.type).sort()).toEqual(['save-dismissed', 'save-result']);
}

function expectSymmetricPair() {
    expect(ledger.removes.length).toBeGreaterThanOrEqual(2);
    for (const { type, fn } of ledger.adds) {
        expect(ledger.removes.some((r) => r.type === type && r.fn === fn)).toBe(true);
    }
    expect(ledger.removes).toHaveLength(ledger.adds.length);
    expect(ledger.open).toBe(0);
}

const dispatch = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));

const startGate = () => handleSanctuarySave('Ranger', 'test-campaign', CONTEXT, vi.fn());

describe('handleSanctuarySave (damage path) — save-dismissed detach', () => {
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
        const gate = startGate();
        await armLane();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Ranger' });
        await gate;
        expectSymmetricPair();
    });

    it('matching save-dismissed detaches BOTH, un-strands NEUTRAL (not blocked) with zero post-arm writes', async () => {
        const gate = startGate();
        const writesAtArm = setRuntimeValue.mock.calls.length;
        await armLane();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Ranger' });

        await expect(gate).resolves.toEqual({ blocked: false }); // pre-fix: hung forever

        expectSymmetricPair();
        expect(setRuntimeValue).toHaveBeenCalledTimes(writesAtArm);
        expect(setSavePromptBucket).not.toHaveBeenCalled();
        expect(logSaveDismissed).toHaveBeenCalledTimes(1);
        expect(logSaveDismissed).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
            casterName: 'Ranger',
            abilityName: 'Sanctuary',
            targetName: 'Ranger',
            saveDc: 13,
            saveType: 'WIS',
        }));
        const verdictRows = addEntry.mock.calls.map((c) => c[1]).filter((e) => e?.type === 'save_result');
        expect(verdictRows).toHaveLength(0);
    });

    it('a stale save-result after the dismiss is ZERO-EFFECT (no blocked verdict, no rows)', async () => {
        const gate = startGate();
        await armLane();
        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Ranger' });
        await gate;

        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, bonus: 2 });
        await new Promise((resolve) => setTimeout(resolve, 5));

        expect(ledger.open).toBe(0);
        expect(setSavePromptBucket).not.toHaveBeenCalled();
        expect(logSaveDismissed).toHaveBeenCalledTimes(1);
    });

    it('save-dismissed for a different promptId stays inert; a resolved save detaches the companion (trailing dismiss: no phantom refusal)', async () => {
        const gate = startGate();
        await armLane();
        dispatch('save-dismissed', { promptId: 'someone-else', targetName: 'Ranger' });
        expect(ledger.open).toBe(2); // still armed — mismatch guard

        dispatch('save-result', { promptId: PROMPT_ID, success: false, roll: 4, total: 6, bonus: 2 });
        await expect(gate).resolves.toMatchObject({ blocked: true });
        expectSymmetricPair();

        dispatch('save-dismissed', { promptId: PROMPT_ID, targetName: 'Ranger' });
        await new Promise((resolve) => setTimeout(resolve, 5));
        expect(logSaveDismissed).not.toHaveBeenCalled();
    });
});
