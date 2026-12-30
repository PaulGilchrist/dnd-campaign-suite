// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// BlindnessDeafnessModal — fixpass#871 (:1127 BATCH-4 fleet adoption of the
// fixpass#816 retire-echo honest-exit idiom). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key before the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — no save-result / save-dismissed
// reaches the producer, so the pending row used to strand the "Waiting for
// save roll..." face and the base's all-resolved gate forever (the buttonless
// freeze). The modal now detects a null echo naming a PENDING prompt and
// exits honestly: refuse-drain (refusal row + save_refused log row + queue
// drain) + the TERMINAL Cancel-only face (Done gated off; no condition
// applied) + the once-per-face synchronous claim gate. The detection's
// false-positive guard is the live-queue membership check (laneCtxRef mirrors
// the base's re-rendered queue) — the post-drain falsifier pin below proves
// a normal resolve is never mistaken for a clear. Harness: the REAL base
// (laneCtxRef is stashed during its renderBody call) + the save-dismissed
// family's mock set.
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BlindnessDeafnessModal from './BlindnessDeafnessModal.jsx';

const BLENDED = { key: 'blinded', label: 'Blinded', condition: 'blinded' };
const DEAFENED = { key: 'deafened', label: 'Deafened', condition: 'deafened' };

const baseCombatSummary = {
    creatures: [
        { name: 'Elf Mage', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
        { name: 'Halfling Rogue', type: 'player', currentHp: 28, maxHp: 28, saveBonuses: { con: 2 } },
    ],
};

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/conditions/conditionSaveService.js', () => ({
    addCondition: vi.fn(),
}));

let guidCounter = 0;
vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => `pid-${++guidCounter}`),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/automation/handlers/spells/blindnessDeafnessHandler.js', () => ({
    handle: vi.fn(),
    getEffectOptions: vi.fn(() => [BLENDED, DEAFENED]),
}));

vi.mock('./shared/AreaEffectTargetModalBase.utils.jsx', async (importOriginal) => ({
    ...(await importOriginal()),
    persistAndNotify: vi.fn(),
}));

// fixpass#871: the detection lane rides the ONE shared campaign SSE
// connection via Subscriber — mocked here so the lane can DRIVE the
// cleared-key echo (the established subscribeToSSE handler-capture idiom).
vi.mock('../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

import * as runtimeState from '../../../hooks/runtime/useRuntimeState.js';
import * as conditionSaveService from '../../../services/combat/conditions/conditionSaveService.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import { subscribeToSSE } from '../../../services/ui/sseClient.js';

const CAMPAIGN = 'test-campaign';

function makeProps(overrides = {}) {
    return {
        combatSummary: baseCombatSummary,
        attackerName: 'Witch1',
        attackerPos: null,
        saveDc: 14,
        campaignName: CAMPAIGN,
        mapData: null,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Blindness/Deafness',
        rangeFeet: 120,
        maxTargets: 2,
        ...overrides,
    };
}

function getCheckboxByCreature(container, creatureName) {
    return within(container).queryAllByRole('checkbox').find(cb =>
        cb.closest('label')?.textContent.includes(creatureName)
    );
}

async function armPlayerPrompts(container, names) {
    // Stage 1: choose the effect (the modal's two-stage face).
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Blinded/ }));
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    // Stage 2: select the player targets + apply.
    for (const name of names) {
        fireEvent.click(getCheckboxByCreature(container, name));
    }
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Blindness\/Deafness \(/ }));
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

const automationRows = () => logService.addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === 'automation');
const refusedRows = () => automationRows().filter(e => e.automationType === 'save_refused');

describe('BlindnessDeafnessModal — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        guidCounter = 0;
        runtimeState.getRuntimeValue.mockReturnValue(null);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — no condition, no further waiting', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        const { container } = render(<BlindnessDeafnessModal {...makeProps({ onClose })} />);
        const [prompt] = await armPlayerPrompts(container, ['Elf Mage']);
        expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused: the waiting row is gone, the honest
        // refusal row stands in its place.
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).toMatch(/Elf Mage: Save refused — no effect/);
        // The TERMINAL Cancel-only face: the honest external-clear note, NO
        // Done, and the "All targets resolved" note stays gated off.
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
        expect(document.body.textContent).not.toMatch(/All targets resolved/);
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no condition applied, no expiration armed. The only permitted
        // setRuntimeValue is the listener's own cross-tab liveness projection
        // (pendingSaveListenerLiveness — stamped at register, unstamp-drained
        // with the refused prompt; bug-save-lapsed-false-attribution-family
        // item 1) — registration cleanup, not game state.
        expect(conditionSaveService.addCondition).not.toHaveBeenCalled();
        expect(runtimeState.setRuntimeValue.mock.calls
            .filter(c => !(c[0] === 'campaign' && c[1] === 'pendingSaveListenerLiveness'))).toHaveLength(0);
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            characterName: 'Witch1',
            abilityName: 'Blindness/Deafness',
            targetName: 'Elf Mage',
            saveDc: 14,
            saveType: 'CON',
        });
        expect(refusedRows()[1].description).toMatch(/Blindness\/Deafness — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(`[BlindnessDeafnessModal] External clear detected — the save prompt for Elf Mage can no longer be answered; refusing the stranded prompt.`);
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        const onClose = vi.fn();
        const { container } = render(<BlindnessDeafnessModal {...makeProps({ onClose })} />);
        const [prompt] = await armPlayerPrompts(container, ['Elf Mage']);

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo). A failed save
        // applies the condition — the healthy outcome must stand.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'Elf Mage', success: false, roll: 5, total: 6, saveBonus: 1 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });
        await waitFor(() => expect(document.body.textContent).toMatch(/Failed — Blinded!/));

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

    it('two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = render(<BlindnessDeafnessModal {...makeProps()} />);
        const prompts = await armPlayerPrompts(container, ['Elf Mage', 'Halfling Rogue']);
        expect(prompts).toHaveLength(2);

        await dispatchRetireEcho(prompts[0]);
        expect(document.body.textContent).toMatch(/Elf Mage: Save refused — no effect/);

        // Echo 2 — Halfling Rogue's key: refuse P2; the face (and its
        // aggregate row) is raised EXACTLY ONCE — the synchronous ref gate
        // survives the flush (the claimedPromptIdsRef same-flush doctrine).
        await dispatchRetireEcho(prompts[1]);

        expect(document.body.textContent).toMatch(/Halfling Rogue: Save refused — no effect/);
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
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
