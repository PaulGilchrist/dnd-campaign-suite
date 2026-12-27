// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 03:24:41
// Dedicated real-module lane for sanctuarySave.js (the ATTACK-path WIS-save
// gate), per the Wave 15 coverage-gap ruling (a) — CREATE DEDICATED TESTS
// (.opencode/plans/test-maintain-gated.md): all seven useLoggedDiceRollAttack.*
// files vi.mock THIS module, so its internals had zero real-module coverage
// (backlog run2#3488). Mirrors handleSanctuarySave.test.js (the damage-path
// sibling — diverged signatures; the attack path takes positional args and
// returns a bare boolean: true = attack proceeds, false = attack LOST).
//
// Face split with the sibling lanes of THIS module:
//  • sanctuarySave.save-dismissed.test.js — the dismiss path ONLY (listener
//    detach, neutral refusal row, stale-event zero-effect);
//  • sanctuarySave.retire-echo.test.js — the fixpass#871 retire-echo honest
//    exit (SSE null-echo un-stranding, refusal row, terminal listeners);
// This file owns:
//  • the early-return faces — no sanctuary effect (null / other target /
//    self-cast source === attackerName / a different effect) → true, zero
//    prompt, zero writes, zero popup (the null row subsumes the empty-array
//    shape: `|| []` makes both take the identical find-undefined path);
//  • the prompt-registration bytes — the stored pendingSavePrompts row and
//    the broadcast sendSavePrompt WIS payload (exact, both faces);
//  • the rolled-save faces — fail → false + failure targetResult row +
//    save_result row + lost-attack popup; success → true + success row,
//    NO popup; the roll/total ?? 0 fold pinned on BOTH verdict branches
//    (the two fold sites are identical instances — family law); own-row
//    eviction written through setSavePromptBucket (unrelated rows preserved;
//    the emptied bucket rides drain-to-evict); a rolled save is never a
//    dismissal;
//  • the saveDc-missing default (console.error + DC 8) and the addEntry
//    rejection lane (the verdict rides through, the writes stand).
// The module under test is NEVER mocked — dependency mocks only. The
// savePrompt.js mock declares the module's FULL five-function import surface
// (the dismissed sibling's two-export mock is stale — cross-file
// recommendation); subscribeToSSE stays REAL (setup.js's inert EventSource
// keeps it hermetic — this lane never fires an SSE event). Store mock is
// faithful to useRuntimeState.js (reads consume (characterKey, propertyName);
// writes record the full campaign-keyed tuple for byte pinning AND land in
// the store, so the resolve-time re-read sees the armed row — the eviction
// pin is only discriminating against a LIVE bucket).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/common/savePrompt.js', () => ({
    setSavePromptBucket: vi.fn(),
    logSaveDismissed: vi.fn(() => Promise.resolve()),
    // The module imports the full five-function surface; the retire-echo
    // sibling owns those faces — declared here so the mock stays faithful
    // to the import graph (never reached on this lane's faces).
    parseRetiredSavePromptEcho: vi.fn(),
    findPendingSavePromptByKeySuffix: vi.fn(),
    logSaveRefusedExternally: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => 'test-guid-1234'),
    },
}));

vi.mock('../../../services/automation/common/damageRollback.js', () => ({
    addTargetResult: vi.fn(() => Promise.resolve()),
}));

import { getRuntimeValue, setRuntimeValue } from '../../runtime/useRuntimeState.js';
import { setSavePromptBucket, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { sendSavePrompt } from '../../../services/combat/conditions/savePromptService.js';
import { addTargetResult } from '../../../services/automation/common/damageRollback.js';
import { addEntry } from '../../../services/ui/logService.js';
import { handleSanctuarySave } from './sanctuarySave.js';

// Seam only: casting/removal of the sanctuary targetEffect is owned by
// automation/handlers/spells/sanctuaryHandler.js — this file guards the
// ATTACK-path WIS-save gate that blocks the attack roll until the prompt
// resolves (caller contract: useLoggedDiceRollAttack.js runAttackPrePhase —
// `if (!proceed) return true;` aborts the roll on false).

const PROMPT_ID = 'test-guid-1234';
const CAMPAIGN = 'test-campaign';

const store = {};
const runtimeWrites = [];

// Store-backed store semantics installed per test (clearAllMocks does not
// wipe implementations, but installStore re-arms deterministically).
function installStore() {
    for (const k of Object.keys(store)) delete store[k];
    runtimeWrites.length = 0;
    getRuntimeValue.mockImplementation((characterKey, propertyName) =>
        store[`${characterKey}:${propertyName}`] ?? null);
    setRuntimeValue.mockImplementation((characterKey, propertyName, value, campaignName) => {
        runtimeWrites.push([characterKey, propertyName, value, campaignName]);
        store[`${characterKey}:${propertyName}`] = value;
        return Promise.resolve();
    });
}

const sanctuaryEffect = (overrides = {}) => ({
    effect: 'sanctuary',
    target: 'Ally',
    source: 'Cleric',
    saveDc: 13,
    ...overrides,
});

// Sanctuary active on Ally (the warded target), cast by Cleric (≠ the
// attacker Goblin). `pending` seeds unrelated pendingSavePrompts rows.
function armSanctuary({ pending = {} } = {}) {
    store['campaign:targetEffects'] = [sanctuaryEffect()];
    store['campaign:pendingSavePrompts'] = { ...pending };
}

// The handler registers its save-result listener synchronously before
// awaiting, so dispatching in the same tick resolves it.
const dispatchSaveResult = (detail) => {
    window.dispatchEvent(new CustomEvent('save-result', { detail }));
};

describe('sanctuarySave (attack path)', () => {
    let consoleSpy;

    beforeEach(() => {
        vi.clearAllMocks();
        installStore();
        consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleSpy.mockRestore();
    });

    describe('no matching sanctuary effect', () => {
        it.each([
            ['null targetEffects', () => null],
            ['sanctuary on a different target', () => [sanctuaryEffect({ target: 'OtherAlly' })]],
            ['sanctuary cast by the attacker (self-cast)', () => [sanctuaryEffect({ source: 'Goblin' })]],
            ['a different (non-sanctuary) effect on the target', () => [{ effect: 'shield', target: 'Ally', source: 'Cleric' }]],
        ])('returns true (attack proceeds) when %s', async (_label, effects) => {
            store['campaign:targetEffects'] = effects();
            const setPopupHtml = vi.fn();

            const result = await handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, setPopupHtml, vi.fn());

            expect(result).toBe(true);
            // The early return precedes prompt registration: no prompt, no
            // state writes, no verdict rows, no popup — the attack is free.
            expect(sendSavePrompt).not.toHaveBeenCalled();
            expect(setRuntimeValue).not.toHaveBeenCalled();
            expect(setSavePromptBucket).not.toHaveBeenCalled();
            expect(addTargetResult).not.toHaveBeenCalled();
            expect(addEntry).not.toHaveBeenCalled();
            expect(setPopupHtml).not.toHaveBeenCalled();
        });
    });

    describe('sanctuary save prompt flow', () => {
        // NOTE: in the prompt, targetName is the ATTACKER (Goblin) making the
        // WIS save to be allowed to harm the warded Ally.
        it('failed save: registers the prompt with exact bytes, resolves false, stamps the failure row + lost-attack popup, evicts only its own pending row', async () => {
            armSanctuary({ pending: { 'other-prompt': { promptId: 'other-prompt' } } });
            const setPopupHtml = vi.fn();

            const invokePromise = handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, setPopupHtml, vi.fn());

            // Arm-time registration (synchronous, before the wait): the
            // stored pending row and the broadcast payload, exact bytes.
            expect(setRuntimeValue).toHaveBeenCalledTimes(1);
            expect(runtimeWrites[0].slice(0, 2)).toEqual(['campaign', 'pendingSavePrompts']);
            expect(runtimeWrites[0][3]).toBe(CAMPAIGN);
            expect(runtimeWrites[0][2]).toEqual({
                'other-prompt': { promptId: 'other-prompt' },
                [PROMPT_ID]: {
                    promptId: PROMPT_ID,
                    campaignName: CAMPAIGN,
                    targetName: 'Goblin',    // the saving creature is the ATTACKER
                    attackerName: 'Cleric',  // the sanctuary caster
                    saveType: 'WIS',
                    saveDc: 13,
                    dcSuccess: 'none',
                    disadvantage: false,
                    advantage: false,
                    condition: 'sanctuary',
                    sourceName: 'Cleric',
                },
            });
            expect(sendSavePrompt).toHaveBeenCalledWith(CAMPAIGN, {
                promptId: PROMPT_ID,
                targetName: 'Goblin',
                attackerName: 'Cleric',
                saveType: 'WIS',
                saveDc: 13,
                dcSuccess: 'none',
                disadvantage: false,
                advantage: false,
                condition: 'sanctuary',
                sourceName: 'Cleric',
            });

            dispatchSaveResult({ promptId: PROMPT_ID, success: false, roll: 4, total: 6, bonus: 2 });

            const result = await invokePromise;

            // false = the attack is LOST (the caller aborts the roll).
            expect(result).toBe(false);

            expect(addTargetResult).toHaveBeenCalledWith(CAMPAIGN, {
                targetName: 'Goblin',
                saveResult: 'failure',
                roll: 4,
                total: 6,
                conditions: ['sanctuary'],
                appliedDamage: 0,
            });
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
                type: 'save_result',
                characterName: 'Cleric',
                targetName: 'Goblin',
                saveDc: 13,
                saveType: 'WIS',
                success: false,
                description: 'Goblin failed WIS save against Sanctuary on Ally — attack is lost.',
            });
            expect(setPopupHtml).toHaveBeenCalledTimes(1);
            expect(setPopupHtml).toHaveBeenCalledWith({
                type: 'automation_info',
                name: 'Sanctuary',
                description: 'Goblin failed WIS save against Sanctuary on Ally. The attack is lost.',
            });

            // Resolution drops the handler's own row but preserves the
            // unrelated one — written through setSavePromptBucket (the
            // drain-to-evict bucket writer), NOT a direct setRuntimeValue.
            expect(setSavePromptBucket).toHaveBeenCalledTimes(1);
            expect(setSavePromptBucket).toHaveBeenCalledWith(CAMPAIGN, 'pendingSavePrompts', {
                'other-prompt': { promptId: 'other-prompt' },
            });
            expect(setRuntimeValue).toHaveBeenCalledTimes(1); // arm only
            // A rolled save is never a dismissal: no refusal row.
            expect(logSaveDismissed).not.toHaveBeenCalled();
        });

        it('successful save: resolves true, stamps the success row with NO popup; the emptied bucket rides drain-to-evict', async () => {
            armSanctuary(); // no unrelated pending rows
            const setPopupHtml = vi.fn();

            const invokePromise = handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, setPopupHtml, vi.fn());
            dispatchSaveResult({ promptId: PROMPT_ID, success: true, roll: 16, total: 18, bonus: 2 });

            const result = await invokePromise;

            // true = the attack proceeds.
            expect(result).toBe(true);

            expect(addTargetResult).toHaveBeenCalledWith(CAMPAIGN, {
                targetName: 'Goblin',
                saveResult: 'success',
                roll: 16,
                total: 18,
                conditions: [],
                appliedDamage: 0,
            });
            expect(addEntry).toHaveBeenCalledWith(CAMPAIGN, {
                type: 'save_result',
                characterName: 'Cleric',
                targetName: 'Goblin',
                saveDc: 13,
                saveType: 'WIS',
                success: true,
                description: 'Goblin succeeded on WIS save against Sanctuary on Ally — attack proceeds.',
            });
            // Success never pops the lost-attack surface.
            expect(setPopupHtml).not.toHaveBeenCalled();
            // The own row was the ONLY row: the emptied bucket goes to
            // setSavePromptBucket, which drain-to-evicts the key outright
            // (savePrompt.js) instead of persisting {} — this lane pins the
            // module's half: it hands over the EMPTY bucket.
            expect(setSavePromptBucket).toHaveBeenCalledWith(CAMPAIGN, 'pendingSavePrompts', {});
            expect(setRuntimeValue).toHaveBeenCalledTimes(1); // arm only
            expect(logSaveDismissed).not.toHaveBeenCalled();
        });

        it('ignores save-result events with a mismatched promptId', async () => {
            armSanctuary();

            const invokePromise = handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, vi.fn(), vi.fn());

            // Synchronous no-op: a missing promptId guard would resolve and
            // drain the bucket right here, before any await.
            dispatchSaveResult({ promptId: 'wrong-id', success: false });
            expect(setSavePromptBucket).not.toHaveBeenCalled();

            dispatchSaveResult({ promptId: PROMPT_ID, success: true });

            const result = await invokePromise;
            expect(result).toBe(true);
        });

        it('defaults saveDc to 8 and logs when the targetEffect has no saveDc', async () => {
            store['campaign:targetEffects'] = [sanctuaryEffect({ saveDc: undefined })];

            const invokePromise = handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, vi.fn(), vi.fn());
            dispatchSaveResult({ promptId: PROMPT_ID, success: false });

            await invokePromise;

            // The missing DC must be surfaced in the console (project
            // error-logging convention) without pinning the exact wording.
            expect(consoleSpy.mock.calls.some(
                ([msg]) => String(msg).includes('Missing saveDc')
            )).toBe(true);
            expect(sendSavePrompt).toHaveBeenCalledWith(CAMPAIGN, expect.objectContaining({
                saveDc: 8,
            }));
        });

        // Both verdict branches carry the identical `roll ?? 0` / `total ?? 0`
        // fold (fail path AND success path — identical instances, family law):
        // a detail carrying neither collapses the row to 0/0 on BOTH.
        it.each([
            ['failure', ['sanctuary'], false],
            ['success', [], true],
        ])('folds a save-result detail carrying neither roll nor total to 0/0 (%s)', async (saveResult, conditions, success) => {
            armSanctuary();

            const invokePromise = handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, vi.fn(), vi.fn());
            dispatchSaveResult({ promptId: PROMPT_ID, success });

            await invokePromise;

            expect(addTargetResult).toHaveBeenCalledWith(CAMPAIGN, {
                targetName: 'Goblin',
                saveResult,
                roll: 0,
                total: 0,
                conditions,
                appliedDamage: 0,
            });
        });
    });

    describe('log failures never break the attack lane', () => {
        it.each([true, false])('resolves normally when addEntry rejects (save success=%s)', async (success) => {
            const err = new Error('DB error');
            addEntry.mockRejectedValue(err);
            armSanctuary();

            const invokePromise = handleSanctuarySave('Goblin', 'Ally', CAMPAIGN, vi.fn(), vi.fn());
            dispatchSaveResult({ promptId: PROMPT_ID, success });

            const result = await invokePromise;

            // The verdict rides through: success → attack proceeds (true);
            // failure → attack lost (false).
            expect(result).toBe(success);
            expect(consoleSpy).toHaveBeenCalledWith('[sanctuary] Error logging:', err);
        });
    });
});