// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// AOEConditionModal — fixpass#871 (:1127 BATCH-4 fleet adoption of the
// fixpass#816 retire-echo honest-exit idiom). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key before the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — no save-result / save-dismissed
// reaches the producer, so BOTH lanes used to strand: the selection lane's
// ResultsSummaryModal counts froze at "0 saved, 0 failed" forever, and the
// overlay lane's "Waiting for save roll..." row + the base's all-resolved
// gate never drained (the buttonless freeze). The modal now detects a null
// echo naming a PENDING prompt and exits honestly on BOTH lanes: refuse-drain
// (refusal row + save_refused log row + queue drain — the overlay lane
// through the base ctx, the selection lane through the local setters) + the
// TERMINAL Cancel-only face (overlay: renderActions; selection: the face
// REPLACES the ResultsSummaryModal — its row renderer has no refused branch)
// + the once-per-face synchronous claim gate. Harness mirrors the
// save-dismissed family + the overlay-lane contract (real base here — the
// detector's laneCtxRef mirror is stashed during the base's renderBody call).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import AOEConditionModal from './AOEConditionModal.jsx';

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

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('../../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

// fixpass#871: the detection lane rides the ONE shared campaign SSE
// connection via Subscriber — mocked here so the lane can DRIVE the
// cleared-key echo (the established subscribeToSSE handler-capture idiom).
vi.mock('../../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { subscribeToSSE } from '../../../../services/ui/sseClient.js';

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = { name: 'Blinding Darkness' };

const singlePlayerSummary = {
    creatures: [
        { name: 'PlayerAlly', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
    ],
};

const twoPlayerSummary = {
    creatures: [
        { name: 'PlayerAlly1', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { con: 1 } },
        { name: 'PlayerAlly2', type: 'player', currentHp: 28, maxHp: 28, saveBonuses: { con: 2 } },
    ],
};

const baseEffects = [{ type: 'blinded', condition: 'blinded' }];

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        saveType: 'CON',
        saveDc: 12,
        effects: baseEffects,
        conditionLabel: 'Blinded',
        onClose: vi.fn(),
        ...overrides,
    };
}

function flush(action) {
    return act(async () => {
        if (action) action();
        await new Promise(resolve => setTimeout(resolve, 0));
    });
}

function getCheckboxByCreature(container, creatureName) {
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    for (const cb of checkboxes) {
        const label = cb.closest('label');
        if (label && label.textContent.includes(creatureName)) {
            return cb;
        }
    }
    throw new Error(`Checkbox for "${creatureName}" not found`);
}

// TargetListRenderer rows carry BOTH a label onClick and an input onChange
// (AOEConditionModal.subcomponents.jsx) — clicking the INPUT double-toggles
// (onChange + the bubbled label onClick) and nets zero selection. Click the
// LABEL row: the single label onClick selects (jsdom does not forward the
// label activation to the input's onChange).
function clickTargetRow(container, creatureName) {
    const label = Array.from(container.querySelectorAll('label')).find(l => l.textContent.includes(creatureName));
    if (!label) throw new Error(`Target row for "${creatureName}" not found`);
    fireEvent.click(label);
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

describe('AOEConditionModal — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getCombatSummary.mockReturnValue(singlePlayerSummary);
        getRuntimeValue.mockReturnValue([]);
        setRuntimeValue.mockReturnValue(undefined);
        addEntry.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // ── Selection lane ──

    it('selection lane: a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — the summary never presents for a refused cast', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        const { container } = render(<AOEConditionModal {...makeProps({ onClose })} />);
        for (const name of ['PlayerAlly']) {
            fireEvent.click(getCheckboxByCreature(container, name));
        }
        await flush(() => {
            fireEvent.click(screen.getByRole('button', { name: /Blinding Darkness/ }));
        });
        const prompt = sendSavePrompt.mock.calls[0][1];

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused: the honest refusal row stands on the
        // TERMINAL face, and the ResultsSummaryModal (no refused branch — its
        // counts would freeze) never presents.
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(document.body.textContent).toMatch(/PlayerAlly: Save refused — no effect/);
        expect(document.body.textContent).not.toMatch(/targets saved/);
        expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no condition applied.
        const condWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toHaveLength(0);
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            characterName: 'Wizard1',
            abilityName: 'Blinding Darkness',
            targetName: 'PlayerAlly',
            saveDc: 12,
            saveType: 'CON',
        });
        expect(refusedRows()[1].description).toMatch(/Blinding Darkness — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('External clear detected'));
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('selection lane: the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        const onClose = vi.fn();
        const { container } = render(<AOEConditionModal {...makeProps({ onClose })} />);
        fireEvent.click(getCheckboxByCreature(container, 'PlayerAlly'));
        await flush(() => {
            fireEvent.click(screen.getByRole('button', { name: /Blinding Darkness/ }));
        });
        const prompt = sendSavePrompt.mock.calls[0][1];

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo).
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'PlayerAlly', success: true, roll: 15, total: 16, saveBonus: 1 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The trailing hygiene echo for the SAME key arrives.
        await dispatchRetireEcho(prompt);

        // INERT: the normal outcome stands — the summary shows the resolved
        // row, no refusal, no external-clear face, no save_refused rows. The
        // membership check (the promptId already drained from the LOCAL queue)
        // is the falsifier.
        expect(document.body.textContent).toMatch(/Saved — unaffected/);
        expect(document.body.textContent).not.toMatch(/Save refused/);
        expect(screen.queryByTestId('external-clear-refusal')).not.toBeInTheDocument();
        expect(refusedRows()).toHaveLength(0);
        expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    });

    it('selection lane: two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        // Sequential pinned randoms so the two promptIds are distinct (the
        // player-save lane's idiom): two prompts sharing a promptId would
        // drain together (the refuse drain filters by promptId).
        const rolls = [0.5, 0.75];
        vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
        getCombatSummary.mockReturnValue(twoPlayerSummary);
        const onClose = vi.fn();
        const { container } = render(<AOEConditionModal {...makeProps({ onClose })} />);
        for (const name of ['PlayerAlly1', 'PlayerAlly2']) {
            fireEvent.click(getCheckboxByCreature(container, name));
        }
        await flush(() => {
            fireEvent.click(screen.getByRole('button', { name: /Blinding Darkness/ }));
        });
        const prompts = sendSavePrompt.mock.calls.map(c => c[1]);
        expect(prompts).toHaveLength(2);
        expect(prompts[0].promptId).not.toBe(prompts[1].promptId);

        await dispatchRetireEcho(prompts[0]);
        expect(document.body.textContent).toMatch(/PlayerAlly1: Save refused — no effect/);

        // Echo 2 — PlayerAlly2's key: refuse P2; the face (and its aggregate
        // row) is raised EXACTLY ONCE — the synchronous ref gate survives the
        // flush (the claimedPromptIdsRef same-flush doctrine).
        await dispatchRetireEcho(prompts[1]);

        expect(document.body.textContent).toMatch(/PlayerAlly2: Save refused — no effect/);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
        // The log: TWO per-prompt refusals + ONE aggregate disclosure.
        expect(refusedRows()).toHaveLength(3);
        const aggregateRows = refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));
        expect(aggregateRows).toHaveLength(1);
        const perPromptRows = refusedRows().filter(e => e.automationDetail === 'save_refused');
        expect(perPromptRows).toHaveLength(2);
    });

    // ── Overlay lane (the base ctx home — laneCtxRef live-queue mirror) ──

    it('overlay lane: a null retire-echo drains the BASE ctx queue and raises the TERMINAL Cancel-only face', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        getCombatSummary.mockReturnValue(singlePlayerSummary);
        const { container } = render(<AOEConditionModal {...makeProps({
            onClose,
            playerStats: { ...basePlayerStats, targetName: 'overlay-sphere-1' },
            activeOverlay: { type: 'sphere' },
        })} />);
        clickTargetRow(container, 'PlayerAlly');
        await flush(() => {
            fireEvent.click(screen.getByRole('button', { name: /Blinding Darkness \(1 target\)/ }));
        });
        const prompt = sendSavePrompt.mock.calls[0][1];
        expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused through the BASE ctx: the waiting row
        // is gone, the refusal row + the honest note render on the base's
        // processing face, and the actions are Cancel-only.
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).toMatch(/PlayerAlly: Save refused — no effect/);
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Zero game-state writes beyond the refusal's own rows.
        const condWrites = setRuntimeValue.mock.calls.filter(c => c[1] === 'activeConditions');
        expect(condWrites).toHaveLength(0);
        expect(refusedRows()).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
