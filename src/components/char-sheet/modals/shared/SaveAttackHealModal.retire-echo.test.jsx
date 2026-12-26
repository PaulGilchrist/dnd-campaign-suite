// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SaveAttackHealModal — fixpass#871 (:1127 BATCH-4 fleet adoption of the
// fixpass#816 retire-echo honest-exit idiom). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key before the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — no save-result / save-dismissed
// reaches the producer, so the pending row used to strand the "Waiting for
// save roll..." face and the base's all-resolved gate forever — and with it
// the post-resolution HEAL step. The modal now detects a null echo naming a
// PENDING prompt and exits honestly: refuse-drain (refusal row + save_refused
// log row + queue drain) + the TERMINAL Cancel-only face (the heal step never
// presents; no damage applied, no healing performed) + the once-per-face
// synchronous claim gate. The detection's false-positive guard is the live-
// queue membership check (laneCtxRef mirrors the base's re-rendered queue) —
// the post-drain falsifier pin below proves a normal resolve is never
// mistaken for a clear. Harness mirrors SaveAttackHealModal.saveFlows.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SaveAttackHealModal from './SaveAttackHealModal.jsx';
import { setApplyBusy } from './areaEffectModalInstances.js';

vi.mock('../../../../services/rules/combat/rangeValidation.js', () => ({
    getDistanceFeet: vi.fn(() => 10),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollExpression: vi.fn(),
}));

let guidCounter = 0;
vi.mock('../../../../services/ui/utils.js', () => ({
    default: {
        guid: vi.fn(() => `test-guid-${++guidCounter}`),
    },
}));

vi.mock('../../../../services/ui/storage.js', () => ({
    default: {
        set: vi.fn(),
        get: vi.fn(() => null),
    },
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/automation/common/healingRoll.js', () => ({
    logHealingToSSE: vi.fn(),
}));

// fixpass#871: the detection lane rides the ONE shared campaign SSE
// connection via Subscriber — mocked here so the lane can DRIVE the
// cleared-key echo (the established subscribeToSSE handler-capture idiom).
vi.mock('../../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import * as logService from '../../../../services/ui/logService.js';
import * as diceRoller from '../../../../services/dice/diceRoller.js';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import { subscribeToSSE } from '../../../../services/ui/sseClient.js';
import { makeProps, getCheckboxByName } from './SaveAttackHealModal.test-utils.js';

const CAMPAIGN = 'test-campaign';

// Two-player roster for the once-per-face claim-gate pin (the base roster
// carries one player).
const twoPlayerSummary = {
    creatures: [
        { name: 'Player One', type: 'player', currentHitPoints: 100 },
        { name: 'Player Two', type: 'player', currentHitPoints: 90 },
    ],
};

async function applySaves(targetNames) {
    for (const name of targetNames) {
        fireEvent.click(getCheckboxByName(name));
    }
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Divine Smite/ }));
        await new Promise(resolve => setTimeout(resolve, 0));
    });
}

function spyOnDamageSink() {
    return vi.spyOn(applyDamage, 'applyDamageToTarget').mockImplementation(
        async (_combatSummary, _targetName, damage) => ({ finalDamage: damage })
    );
}

function retireEchoHandler() {
    return subscribeToSSE.mock.calls.at(-1)[1];
}

const dispatchRetireEcho = (promptData) => act(async () => {
    retireEchoHandler()({ key: `change-${CAMPAIGN}-savePrompt-${promptData.targetName}-${promptData.promptId}`, data: null });
    await new Promise(resolve => setTimeout(resolve, 0));
});

const automationRows = () => logService.addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === 'automation');
const refusedRows = () => automationRows().filter(e => e.automationType === 'save_refused');

describe('SaveAttackHealModal — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        guidCounter = 0;
        diceRoller.rollExpression.mockImplementation((expr) => {
            if (expr === '1d20') return { total: 12, rolls: [12], modifier: 0 };
            if (expr === '4d6') return { total: 10, rolls: [1, 2, 3, 4], modifier: 0 };
            throw new Error(`Unexpected roll expression: ${expr}`);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        setApplyBusy(false);
    });

    it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — no damage, no heal step', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const applySpy = spyOnDamageSink();
        const onClose = vi.fn();
        render(<SaveAttackHealModal {...makeProps({ onClose })} />);
        await applySaves(['Player One']);
        const prompt = savePromptService.sendSavePrompt.mock.calls[0][1];
        expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused: the waiting row is gone, the honest
        // refusal row stands in its place.
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).toMatch(/Player One: Save refused — no effect/);
        // The TERMINAL Cancel-only face: the honest external-clear note, NO
        // heal step (the refused cast heals nothing), no Done.
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Heal Selected/ })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no damage applied.
        expect(applySpy).not.toHaveBeenCalled();
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure. Located
        // STRUCTURALLY (targetName / feature-prefixed description), never by
        // emission order.
        const refused = refusedRows();
        expect(refused).toHaveLength(2);
        expect(refused.find(e => e.targetName === 'Player One')).toMatchObject({
            automationType: 'save_refused',
            automationDetail: 'save_refused',
            characterName: 'Cleric1',
            abilityName: 'Divine Smite',
            saveDc: 10,
            saveType: 'CON',
        });
        expect(refused.find(e => /Divine Smite — the campaign was cleared or deleted externally while a save prompt was in flight/.test(e.description))).toBeDefined();
        expect(consoleSpy).toHaveBeenCalledWith(`[SaveAttackHealModal] External clear detected — the save prompt for Player One can no longer be answered; refusing the stranded prompt.`);
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        const applySpy = spyOnDamageSink();
        const onClose = vi.fn();
        render(<SaveAttackHealModal {...makeProps({ onClose })} />);
        await applySaves(['Player One']);
        const prompt = savePromptService.sendSavePrompt.mock.calls[0][1];

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo).
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'Player One', success: true, roll: 9, total: 12, saveBonus: 3 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });
        await waitFor(() => expect(document.body.textContent).toMatch(/Saved — takes 5 Radiant damage/));

        // The trailing hygiene echo for the SAME key arrives.
        await dispatchRetireEcho(prompt);

        // INERT: the normal outcome stands — no refusal row, no external-clear
        // face, no save_refused rows, and the heal step STILL presents (the
        // healthy all-resolved terminal). The membership check (the promptId
        // already drained from the LIVE queue) is the falsifier.
        expect(document.body.textContent).not.toMatch(/Save refused/);
        expect(screen.queryByTestId('external-clear-refusal')).not.toBeInTheDocument();
        expect(refusedRows()).toHaveLength(0);
        expect(screen.getByRole('button', { name: /Heal Selected/ })).toBeInTheDocument();
        expect(applySpy).toHaveBeenCalledTimes(1);
    });

    it('two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        spyOnDamageSink();
        render(<SaveAttackHealModal {...makeProps({ combatSummary: twoPlayerSummary })} />);
        await applySaves(['Player One', 'Player Two']);
        const armed = savePromptService.sendSavePrompt.mock.calls.map(c => c[1]);
        expect(armed).toHaveLength(2);

        await dispatchRetireEcho(armed[0]);
        expect(document.body.textContent).toMatch(/Player One: Save refused — no effect/);

        // Echo 2 — Player Two's key: refuse P2; the face (and its aggregate
        // row) is raised EXACTLY ONCE — the synchronous ref gate survives the
        // flush (the claimedPromptIdsRef same-flush doctrine).
        await dispatchRetireEcho(armed[1]);

        expect(document.body.textContent).toMatch(/Player Two: Save refused — no effect/);
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Heal Selected/ })).not.toBeInTheDocument();
        // The log: TWO per-prompt refusals + ONE aggregate disclosure.
        expect(refusedRows()).toHaveLength(3);
        const aggregateRows = refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));
        expect(aggregateRows).toHaveLength(1);
        const perPromptRows = refusedRows().filter(e => e.automationDetail === 'save_refused');
        expect(perPromptRows).toHaveLength(2);
    });
});
