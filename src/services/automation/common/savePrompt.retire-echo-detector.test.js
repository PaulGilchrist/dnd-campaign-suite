// @maintained-by-ai 2026-12-19
// savePrompt — the shared DETECTOR seam of the fixpass#816 retire-echo
// honest-exit idiom (owner ruling :1127 BATCH 4, external-stranding fleet).
// The admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
// key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
// SavePromptModal retires its queued prompt SILENTLY on that echo — every
// modal producer that parks a pendingPrompts row on the result lane detects
// the echo through parseRetiredSavePromptEcho + findPendingSavePromptByKeySuffix
// and exits honestly (refuse-drain + terminal Cancel-only face). These pins
// hold the shared half of that shape: the parse accepts ONLY the cleared-key
// echo of THIS campaign (a value echo — an arm/resolve — is never a retire;
// foreign campaigns / other key families / malformed shapes are inert), the
// match is the '<Target>-<promptId>' membership check that IS the falsifier
// (a prompt already drained by a normal resolve/dismiss never matches), and
// the refuse-drain row/log helpers carry the honest save_refused vocabulary
// with zero fabricated roll rows.
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

import {
    parseRetiredSavePromptEcho,
    findPendingSavePromptByKeySuffix,
    refusedNoEffectResult,
    logSaveRefusedExternally,
} from './savePrompt.js';
import * as logService from '../../ui/logService.js';

const CAMPAIGN = 'test-campaign';

describe('savePrompt — parseRetiredSavePromptEcho (the retire-echo detector)', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it('parses the cleared-key echo of THIS campaign into its key suffix', () => {
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-savePrompt-Player1-pid-9`, data: null }, CAMPAIGN))
            .toBe('Player1-pid-9');
    });

    it('a VALUE echo is never a retire — an arm/resolve carries data, only the cleared key is null', () => {
        // The falsifier law's parse half: the post-resolve hygiene DELETE and
        // the live arm both ride the same key family; only data===null names a
        // retirement. A value echo naming the same key must stay inert here —
        // the producer's own lane consumes it.
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-savePrompt-Player1-pid-9`, data: { promptId: 'pid-9' } }, CAMPAIGN))
            .toBeNull();
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-savePrompt-Player1-pid-9`, data: undefined }, CAMPAIGN))
            .toBeNull();
    });

    it('foreign campaigns, other key families, and malformed shapes are inert', () => {
        // savePromptCleared- does NOT match the savePrompt- prefix (the 'C'
        // where the '-' sits) — the admin retire test pins the same boundary.
        expect(parseRetiredSavePromptEcho({ key: `change-other-campaign-savePrompt-Player1-pid-9`, data: null }, CAMPAIGN)).toBeNull();
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-savePromptCleared-Player1`, data: null }, CAMPAIGN)).toBeNull();
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-concentrationPrompt-Player1-pid-9`, data: null }, CAMPAIGN)).toBeNull();
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-deathSavePrompt-Player1`, data: null }, CAMPAIGN)).toBeNull();
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-combatSummary`, data: null }, CAMPAIGN)).toBeNull();
        expect(parseRetiredSavePromptEcho(null, CAMPAIGN)).toBeNull();
        expect(parseRetiredSavePromptEcho({ key: null, data: null }, CAMPAIGN)).toBeNull();
        // An empty suffix (the bare family prefix) names no prompt — inert.
        expect(parseRetiredSavePromptEcho({ key: `change-${CAMPAIGN}-savePrompt-`, data: null }, CAMPAIGN)).toBeNull();
    });
});

describe('savePrompt — findPendingSavePromptByKeySuffix (the membership falsifier)', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it('matches the parked prompt whose <target>-<promptId> key the suffix names', () => {
        const queue = [
            { promptId: 'pid-9', targetName: 'Player1' },
            { promptId: 'pid-10', targetName: 'Player2' },
        ];
        expect(findPendingSavePromptByKeySuffix(queue, 'Player2-pid-10')).toMatchObject({ promptId: 'pid-10', targetName: 'Player2' });
    });

    it('a DRAINED prompt never matches — the normal-resolve falsifier (the post-drain hygiene echo is inert)', () => {
        // The #816 falsifier law's match half: submitResultAndClear dispatches
        // save-result BEFORE clearPrompt publishes the cleared-key echo, so the
        // pending row is already out of the queue when the detector runs.
        const drained = [];
        expect(findPendingSavePromptByKeySuffix(drained, 'Player1-pid-9')).toBeNull();
    });

    it('a foreign key suffix matches nothing (never a same-family false positive)', () => {
        const queue = [{ promptId: 'pid-9', targetName: 'Player1' }];
        expect(findPendingSavePromptByKeySuffix(queue, 'Player2-pid-9')).toBeNull();
        expect(findPendingSavePromptByKeySuffix(queue, 'Player1-pid-10')).toBeNull();
        expect(findPendingSavePromptByKeySuffix(queue, 'Player1')).toBeNull();
    });

    it('malformed queues and suffixes are inert', () => {
        expect(findPendingSavePromptByKeySuffix(null, 'Player1-pid-9')).toBeNull();
        expect(findPendingSavePromptByKeySuffix(undefined, 'Player1-pid-9')).toBeNull();
        expect(findPendingSavePromptByKeySuffix([{ promptId: 'pid-9', targetName: 'Player1' }], null)).toBeNull();
        expect(findPendingSavePromptByKeySuffix([{ promptId: 'pid-9', targetName: 'Player1' }], '')).toBeNull();
    });
});

describe('savePrompt — refusedNoEffectResult + logSaveRefusedExternally (the refuse-drain record)', () => {
    afterEach(() => {
        vi.clearAllMocks();
        vi.restoreAllMocks();
    });

    it('the refusal row is the honest no-effect drain shape (refused flag, truthy success — never a failure)', () => {
        expect(refusedNoEffectResult('Player1')).toEqual({
            targetName: 'Player1', success: true, refused: true, roll: null, total: 0, saveBonus: 0,
        });
    });

    it('the per-prompt refusal row writes exactly one automation/save_refused row and no save_result row', async () => {
        await logSaveRefusedExternally(CAMPAIGN, {
            casterName: 'Wizard1',
            abilityName: 'Hypnotic Pattern',
            targetName: 'PlayerAlly',
            saveDc: 14,
            saveType: 'WIS',
            logPrefix: '[TestModal]',
        });

        expect(logService.addEntry).toHaveBeenCalledTimes(1);
        const [campaign, entry] = logService.addEntry.mock.calls[0];
        expect(campaign).toBe(CAMPAIGN);
        expect(entry).toMatchObject({
            type: 'automation',
            automationType: 'save_refused',
            automationDetail: 'save_refused',
            characterName: 'Wizard1',
            abilityName: 'Hypnotic Pattern',
            targetName: 'PlayerAlly',
            saveDc: 14,
            saveType: 'WIS',
            reason: 'save prompt retired by an external campaign clear/delete — no effect',
        });
        expect(entry.description).toContain("PlayerAlly's WIS save (DC 14) against Hypnotic Pattern was refused — the campaign state was cleared or deleted externally while the save prompt was in flight. No effect applied — no damage written.");
        expect(entry.type).not.toBe('save_result');
    });

    it('swallows a log-service rejection (the refuse-drain must not die on logging)', async () => {
        logService.addEntry.mockRejectedValueOnce(new Error('network down'));
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        await expect(logSaveRefusedExternally(CAMPAIGN, {
            casterName: 'W', abilityName: 'A', targetName: 'T', saveDc: 12, saveType: 'WIS',
        })).resolves.toBeUndefined();
        expect(errSpy).toHaveBeenCalled();
    });
});
