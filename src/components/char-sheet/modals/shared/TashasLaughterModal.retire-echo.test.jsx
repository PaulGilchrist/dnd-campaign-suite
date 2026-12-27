// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:38:30
// TashasLaughterModal — B4-9 external-stranding-census-gap adoption of the
// fixpass#871 (:1127 BATCH-4 fleet) retire-echo honest-exit idiom per the
// #875 four-lane adoption template (per-modal detector + modal-owned terminal
// face). The admin-clear / campaign-DELETE lanes null-echo every live
// savePrompt-* key before the wipe (campaigns-admin.js
// publishPromptRetireEchoes) and SavePromptModal retires its queued prompt
// SILENTLY on that echo — no save-result / save-dismissed reaches this
// producer (it issues prompts via issuePlayerSavePrompt directly, which is
// why the :1127 census missed it), so the pending row used to strand: the
// drain-to-close terminal (finishLaughterResolution) never fired and the
// picker dwelled forever with NO exit. The modal now detects a null echo
// naming a PENDING prompt and exits honestly: refuse-drain (queue drain +
// save_refused per-prompt log row) + the TERMINAL Cancel-only face (this
// file has no results face of its own — the normal terminal is the
// drain-to-close, so the face is a minimal sp-overlay in the app's modal
// vocabulary) + the once-per-face synchronous claim gate. The detection's
// false-positive guard is the live-queue membership check — the post-drain
// falsifier pin below proves a normal resolve is never mistaken for a clear.
// Harness mirrors the save-prompt family (picker → select → confirm).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import TashasLaughterModal from './TashasLaughterModal.jsx';

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// B4-9: the detection lane rides the ONE shared campaign SSE connection via
// Subscriber — mocked here so the lane can DRIVE the cleared-key echo (the
// established subscribeToSSE handler-capture idiom).
vi.mock('../../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { subscribeToSSE } from '../../../../services/ui/sseClient.js';

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: "Tasha's Hideous Laughter",
    automation: { type: 'tashas_hideous_laughter' },
};

const playerOnlySummary = {
    creatures: [
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { wis: 1 } },
        { name: 'PlayerTwo', type: 'player', currentHp: 28, maxHp: 28, saveBonuses: { wis: 2 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        saveType: 'WIS',
        saveDc: 14,
        spellSlotLevel: 1,
        onClose: vi.fn(),
        ...overrides,
    };
}

function targetRow(name) {
    const rows = [...document.querySelectorAll('.secondary-target-row')];
    const row = rows.find(r => r.textContent.includes(name));
    if (!row) throw new Error(`target row for ${name} not found`);
    return row;
}

// Sequential pinned randoms so the promptIds are distinct (issuePlayerSavePrompt
// draws once per prompt id); the last seeded value repeats as a fallback.
function seedRolls(draws) {
    const seq = [...draws];
    vi.spyOn(Math, 'random').mockImplementation(() => (seq.length > 1 ? seq.shift() : seq[0]));
}

async function selectAndConfirmPlayerTargets(targetNames, renderedProps = {}) {
    const props = { ...makeProps(), ...renderedProps };
    render(<TashasLaughterModal {...props} />);
    for (const name of targetNames) {
        await act(async () => {
            fireEvent.click(targetRow(name));
        });
    }
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Tasha's Hideous Laughter \\(${targetNames.length}\\)`) }));
        await new Promise(resolve => setTimeout(resolve, 0));
    });
    return sendSavePrompt.mock.calls.map(call => call[1]);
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
const conditionWritesFor = (name) =>
    setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions' && c[0] === name);

describe('TashasLaughterModal — external-clear retire-echo honest exit (B4-9, fixpass#871 idiom)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        getCombatSummary.mockReturnValue(playerOnlySummary);
        getRuntimeValue.mockReturnValue([]);
        setRuntimeValue.mockReturnValue(undefined);
        addEntry.mockResolvedValue(undefined);
        persistAndNotify.mockReturnValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — no condition, no picker', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedRolls([0.5]);
        const onClose = vi.fn();
        const prompts = await selectAndConfirmPlayerTargets(['PlayerAlly'], { onClose });
        expect(prompts).toHaveLength(1);

        await dispatchRetireEcho(prompts[0]);

        // The stranded prompt is refused: the TERMINAL Cancel-only face stands
        // (the picker never presents for a refused cast).
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Tasha's Hideous Laughter \(1\)/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no Prone/Incapacitated applied, no expiration, no target result.
        expect(conditionWritesFor('PlayerAlly')).toHaveLength(0);
        expect(addExpiration).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            automationDetail: 'save_refused',
            characterName: 'Wizard1',
            abilityName: "Tasha's Hideous Laughter",
            targetName: 'PlayerAlly',
            saveDc: 14,
            saveType: 'WIS',
        });
        expect(refusedRows()[1].description).toMatch(/Tasha's Hideous Laughter — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(`[TashasLaughterModal] External clear detected — the save prompt for PlayerAlly can no longer be answered; refusing the stranded prompt.`);
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        seedRolls([0.5]);
        const onClose = vi.fn();
        const prompts = await selectAndConfirmPlayerTargets(['PlayerAlly'], { onClose });
        const prompt = prompts[0];

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo). The queue
        // drains; the drain-to-close terminal (finishLaughterResolution) is the
        // healthy exit.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'PlayerAlly', success: true, roll: 18, total: 19, saveBonus: 1 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The trailing hygiene echo for the SAME key arrives.
        await dispatchRetireEcho(prompt);

        // INERT: no refusal, no external-clear face, no save_refused rows. The
        // membership check (the promptId already drained from the LOCAL queue)
        // is the falsifier.
        expect(screen.queryByTestId('external-clear-refusal')).not.toBeInTheDocument();
        expect(refusedRows()).toHaveLength(0);
        // The healthy drain-to-close terminal still fires.
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 1500 });
    });

    it('two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        seedRolls([0.5, 0.75]);
        const onClose = vi.fn();
        const prompts = await selectAndConfirmPlayerTargets(['PlayerAlly', 'PlayerTwo'], { onClose, spellSlotLevel: 2 });
        expect(prompts).toHaveLength(2);
        expect(prompts[0].promptId).not.toBe(prompts[1].promptId);

        await dispatchRetireEcho(prompts[0]);
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();

        // Echo 2 — PlayerTwo's key: refuse P2; the face (and its aggregate
        // row) is raised EXACTLY ONCE — the synchronous ref gate survives the
        // flush (the claimedPromptIdsRef same-flush doctrine).
        await dispatchRetireEcho(prompts[1]);

        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Tasha's Hideous Laughter \(2\)/ })).not.toBeInTheDocument();
        // The log: TWO per-prompt refusals + ONE aggregate disclosure.
        expect(refusedRows()).toHaveLength(3);
        const aggregateRows = refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));
        expect(aggregateRows).toHaveLength(1);
        const perPromptRows = refusedRows().filter(e => e.automationDetail === 'save_refused');
        expect(perPromptRows).toHaveLength(2);
        // Each echo refused the prompt IT named — in dispatch order. A membership
        // miss that re-refused the first orphan twice would pass a count-only check.
        expect(perPromptRows.map(e => e.targetName)).toEqual(['PlayerAlly', 'PlayerTwo']);
    });
});