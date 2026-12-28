// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 21:02:40
// SetConditionModal — fixpass#871 (:1127 BATCH-4 fleet adoption of the
// fixpass#816 retire-echo honest-exit idiom). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key before the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — no save-result / save-dismissed
// reaches the producer, so the pending row used to strand the "Waiting for
// save roll..." face and the base's all-resolved gate forever (the buttonless
// freeze). The modal now detects a null echo naming a PENDING prompt and
// exits honestly: refuse-drain (refusal row + save_refused log row + queue
// drain) + the TERMINAL Cancel-only face (Done gated off; no condition
// applied) + the once-per-face synchronous claim gate (the aggregate
// disclosure row never doubles). The detection's false-positive guard is the
// live-queue membership check (laneCtxRef mirrors the base's re-rendered
// queue) — the post-drain falsifier pin below proves a normal resolve is
// never mistaken for a clear. Harness mirrors the save-dismissed family
// (AOEConditionModal.save-dismissed.test.jsx) + SetConditionModal.turnUndead.
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SetConditionModal from './SetConditionModal.jsx';

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(),
}));

vi.mock('../../../../services/combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn().mockReturnValue(false),
}));

let guidCounter = 0;
vi.mock('../../../../services/ui/utils.js', () => {
    const utilsMock = {
        guid: vi.fn(() => `pid-${++guidCounter}`),
        getAbilityLongName: vi.fn((s) => s),
        getName: vi.fn((name) => name || 'Unknown'),
    };
    return { default: utilsMock };
});

vi.mock('../../../../services/ui/storage.js', () => ({
    default: { set: vi.fn() },
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', async (importOriginal) => ({
    ...(await importOriginal()),
    persistAndNotify: vi.fn(),
}));

// fixpass#871: the detection lane rides the ONE shared campaign SSE
// connection via Subscriber — mocked here so the lane can DRIVE the
// cleared-key echo (the established subscribeToSSE handler-capture idiom).
vi.mock('../../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { subscribeToSSE } from '../../../../services/ui/sseClient.js';

const CAMPAIGN = 'test-campaign';

const mockCombatSummary = {
    creatures: [
        { name: 'PlayerAlly1', type: 'player', currentHp: 30, maxHp: 30 },
        { name: 'PlayerAlly2', type: 'player', currentHp: 28, maxHp: 28 },
    ],
};

function makeProps(overrides) {
    return {
        combatSummary: mockCombatSummary,
        attackerName: 'Attacker',
        attackerPos: null,
        saveDc: 14,
        campaignName: CAMPAIGN,
        mapData: null,
        // rangeFeet is a REQUIRED producer prop (no component default — batch #475):
        // the Abjure Foes lane's real range (conditionHandler threads the row's
        // authored '60 ft', 2024 classes.json).
        rangeFeet: 60,
        onClose: vi.fn(),
        ...(overrides || {}),
    };
}

function getCheckboxByCreature(container, creatureName) {
    return within(container).queryAllByRole('checkbox').find(cb =>
        cb.closest('label')?.textContent.includes(creatureName)
    );
}

async function armPlayerPrompts(container, names) {
    for (const name of names) {
        fireEvent.click(getCheckboxByCreature(container, name));
    }
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Abjure Foes/ }));
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    return savePromptService.sendSavePrompt.mock.calls.map(c => c[1]);
}

function retireEchoHandler() {
    return subscribeToSSE.mock.calls.at(-1)[1];
}

const dispatchRetireEcho = (promptData) => act(async () => {
    retireEchoHandler()({ key: `change-${CAMPAIGN}-savePrompt-${promptData.targetName}-${promptData.promptId}`, data: null });
    await new Promise(resolve => setTimeout(resolve, 0));
});

const automationRows = () => addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === 'automation');
const refusedRows = () => automationRows().filter(e => e.automationType === 'save_refused');

describe('SetConditionModal — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        guidCounter = 0;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — no condition, no further waiting', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        const { container } = render(<SetConditionModal {...makeProps({ onClose })} />);
        const [prompt] = await armPlayerPrompts(container, ['PlayerAlly1']);
        expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused: the waiting row is gone, the honest
        // refusal row stands in its place.
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).toMatch(/PlayerAlly1: Save refused — no effect/);
        // The TERMINAL Cancel-only face: the honest external-clear note, NO
        // Done (the all-resolved path never presents for a refused cast), and
        // the "All targets resolved" note stays gated off.
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(document.body.textContent).not.toMatch(/All targets resolved/);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no condition applied, no expiration armed.
        const condWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toHaveLength(0);
        expect(document.body.textContent).not.toMatch(/Failed — frightened/);
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            characterName: 'Attacker',
            abilityName: 'Abjure Foes',
            targetName: 'PlayerAlly1',
            saveDc: 14,
            saveType: 'WIS',
        });
        expect(refusedRows()[1].description).toMatch(/Abjure Foes — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(`[SetConditionModal] External clear detected — the save prompt for PlayerAlly1 can no longer be answered; refusing the stranded prompt.`);
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        const onClose = vi.fn();
        const { container } = render(<SetConditionModal {...makeProps({ onClose })} />);
        const [prompt] = await armPlayerPrompts(container, ['PlayerAlly1']);

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo).
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'PlayerAlly1', success: true, roll: 15, total: 16, saveBonus: 1 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });
        await waitFor(() => expect(document.body.textContent).toMatch(/Saved — unaffected/));

        // The trailing hygiene echo for the SAME key arrives.
        await dispatchRetireEcho(prompt);

        // INERT: the normal outcome stands — no refusal row, no external-clear
        // face, no save_refused rows. The membership check (the promptId
        // already drained from the LIVE queue) is the falsifier.
        expect(document.body.textContent).not.toMatch(/Save refused/);
        expect(screen.queryByTestId('external-clear-refusal')).not.toBeInTheDocument();
        expect(refusedRows()).toHaveLength(0);
        expect(document.body.textContent).toMatch(/All targets resolved/);
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('two orphaned prompts\' echoes in ONE flush refuse each stranded save but raise the face EXACTLY ONCE — the once-per-face SYNCHRONOUS claim gate (the aggregate disclosure row never doubles)', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = render(<SetConditionModal {...makeProps()} />);
        const prompts = await armPlayerPrompts(container, ['PlayerAlly1', 'PlayerAlly2']);
        expect(prompts).toHaveLength(2);

        // BOTH echoes land inside ONE act flush: React has not re-rendered yet,
        // so the handler's closure still sees BOTH prompts as PENDING and both
        // calls pass the membership check — only the SYNCHRONOUS
        // clearedExternallyRaisedRef gate can keep the aggregate disclosure row
        // from doubling (a state-based gate would still read false for echo 2
        // within the same flush and double the row).
        act(() => {
            retireEchoHandler()({ key: `change-${CAMPAIGN}-savePrompt-${prompts[0].targetName}-${prompts[0].promptId}`, data: null });
            retireEchoHandler()({ key: `change-${CAMPAIGN}-savePrompt-${prompts[1].targetName}-${prompts[1].promptId}`, data: null });
        });
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // Both stranded prompts refused — no further waiting.
        expect(document.body.textContent).toMatch(/PlayerAlly1: Save refused — no effect/);
        expect(document.body.textContent).toMatch(/PlayerAlly2: Save refused — no effect/);
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        // The terminal Cancel-only face stands.
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        // The log: TWO per-prompt refusals + ONE aggregate disclosure.
        expect(refusedRows()).toHaveLength(3);
        const aggregateRows = refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));
        expect(aggregateRows).toHaveLength(1);
        const perPromptRows = refusedRows().filter(e => e.automationDetail === 'save_refused');
        expect(perPromptRows).toHaveLength(2);
    });
});
