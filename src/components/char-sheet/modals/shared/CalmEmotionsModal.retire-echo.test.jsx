// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 05:39:36
// CalmEmotionsModal — B4-9 external-stranding-census-gap adoption of the
// fixpass#871 (:1127 BATCH-4 fleet) retire-echo honest-exit idiom per the
// #875 four-lane adoption template (per-modal detector + modal-owned terminal
// face). The admin-clear / campaign-DELETE lanes null-echo every live
// savePrompt-* key before the wipe (campaigns-admin.js
// publishPromptRetireEchoes) and SavePromptModal retires its queued prompt
// SILENTLY on that echo — no save-result / save-dismissed reaches this
// producer (it issues prompts via issuePlayerSavePrompt directly, which is
// why the :1127 census missed it), so the pending row used to strand: the
// drain-to-close terminal (dropPendingPrompt → onClose) never fired and the
// committed cast dwelled forever with NO exit. The modal now detects a null
// echo naming a PENDING prompt and exits honestly: refuse-drain (queue drain
// + save_refused per-prompt log row) + the TERMINAL Cancel-only face (this
// file's normal terminal is the drain-to-close, so the face is a minimal
// sp-overlay in the app's modal vocabulary) + the once-per-face synchronous
// claim gate. The detection's false-positive guard is the live-queue
// membership check — the post-drain falsifier pin below proves a normal
// resolve is never mistaken for a clear. Harness mirrors the cast-flow family
// (render → Cast — every target is included by default).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CalmEmotionsModal from './CalmEmotionsModal.jsx';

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
    addTargetResult: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./AreaEffectTargetModalBase.utils.jsx', () => ({
    persistAndNotify: vi.fn(),
}));

vi.mock('../../../../services/automation/handlers/spells/calmEmotionsHandler.js', () => ({
    applyCalmEmotionsImmunity: vi.fn().mockResolvedValue(undefined),
    applyCalmEmotionsIndifferent: vi.fn().mockResolvedValue(undefined),
    resolveCalmEmotionsEligibility: vi.fn().mockImplementation(async ({ creatures }) => ({
        eligible: (creatures || []).map(c => c.name),
        ineligible: [],
        advisory: [],
    })),
    logCalmEmotionsEligibility: vi.fn().mockResolvedValue(undefined),
    registerCalmEmotionsExpiration: vi.fn(),
    // Module-graph stub: AreaEffectSaveFlow.utils -> applyDamage -> automation/index
    // references this dispatcher export; the lane never exercises it.
    handle: vi.fn(),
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
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { applyCalmEmotionsImmunity, applyCalmEmotionsIndifferent, resolveCalmEmotionsEligibility, registerCalmEmotionsExpiration, logCalmEmotionsEligibility } from '../../../../services/automation/handlers/spells/calmEmotionsHandler.js';
import { subscribeToSSE } from '../../../../services/ui/sseClient.js';

const CAMPAIGN = 'test-campaign';

const basePlayerStats = {
    name: 'Wizard1',
    level: 10,
    proficiency: 4,
    abilities: [{ name: 'Intelligence', bonus: 4 }],
};

const baseAction = {
    name: 'Calm Emotions',
    automation: { type: 'calm_emotions' },
};

const soloPlayerSummary = {
    creatures: [
        { name: 'PlayerOne', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
    ],
};

const twoPlayerSummary = {
    creatures: [
        { name: 'PlayerOne', type: 'player', currentHp: 30, maxHp: 30, saveBonuses: { cha: 1 } },
        { name: 'PlayerTwo', type: 'player', currentHp: 28, maxHp: 28, saveBonuses: { cha: 1 } },
    ],
};

function makeProps(overrides = {}) {
    return {
        action: baseAction,
        playerStats: basePlayerStats,
        campaignName: CAMPAIGN,
        saveType: 'CHA',
        saveDc: 14,
        onClose: vi.fn(),
        ...overrides,
    };
}

// Sequential pinned randoms so the promptIds are distinct (issuePlayerSavePrompt
// draws once per prompt id); the last seeded value repeats as a fallback.
function seedRolls(draws) {
    const seq = [...draws];
    vi.spyOn(Math, 'random').mockImplementation(() => (seq.length > 1 ? seq.shift() : seq[0]));
}

// Cast every included target (the picker's default inclusion is ALL) — the
// dispatch is async (eligibility log + duration clock + per-target routing),
// so the act flush spans the chained promises.
async function castAll() {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Cast Calm Emotions \(\d+\)/ }));
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
    });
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

describe('CalmEmotionsModal — external-clear retire-echo honest exit (B4-9, fixpass#871 idiom)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        getCombatSummary.mockReturnValue(soloPlayerSummary);
        getRuntimeValue.mockReturnValue([]);
        setRuntimeValue.mockReturnValue(undefined);
        addEntry.mockResolvedValue(undefined);
        persistAndNotify.mockReturnValue(undefined);
        getAllyList.mockReturnValue(null);
        resolveCalmEmotionsEligibility.mockImplementation(async ({ creatures }) => ({
            eligible: (creatures || []).map(c => c.name),
            ineligible: [],
            advisory: [],
        }));
        logCalmEmotionsEligibility.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — no effect applied, no committed-cast face', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        seedRolls([0.5]);
        const onClose = vi.fn();
        render(<CalmEmotionsModal {...makeProps({ onClose })} />);
        await castAll();

        const prompts = sendSavePrompt.mock.calls.map(call => call[1]);
        expect(prompts).toHaveLength(1);

        await dispatchRetireEcho(prompts[0]);

        // The stranded prompt is refused: the TERMINAL Cancel-only face stands
        // (the committed cast face never presents for a refused cast).
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Cast Calm Emotions/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
        // Zero game-state writes from the refusal — the log and NOTHING else:
        // no immunity/indifference applied, no target result.
        expect(applyCalmEmotionsImmunity).not.toHaveBeenCalled();
        expect(applyCalmEmotionsIndifferent).not.toHaveBeenCalled();
        expect(addTargetResult).not.toHaveBeenCalled();
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            automationDetail: 'save_refused',
            characterName: 'Wizard1',
            abilityName: 'Calm Emotions',
            targetName: 'PlayerOne',
            saveDc: 14,
            saveType: 'CHA',
        });
        expect(refusedRows()[1].description).toMatch(/Calm Emotions — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(`[calmEmotions] External clear detected — the save prompt for PlayerOne can no longer be answered; refusing the stranded prompt.`);
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        seedRolls([0.5]);
        const onClose = vi.fn();
        render(<CalmEmotionsModal {...makeProps({ onClose })} />);
        await castAll();

        const prompt = sendSavePrompt.mock.calls[0][1];

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo). The queue
        // drains; the drain-to-close terminal (dropPendingPrompt → onClose) is
        // the healthy exit.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'PlayerOne', success: true, roll: 18, total: 19, saveBonus: 1 },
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
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 2000 });
    });

    it('two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        seedRolls([0.5, 0.75]);
        getCombatSummary.mockReturnValue(twoPlayerSummary);
        const onClose = vi.fn();
        render(<CalmEmotionsModal {...makeProps({ onClose })} />);
        await castAll();

        const prompts = sendSavePrompt.mock.calls.map(call => call[1]);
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
        expect(screen.queryByRole('button', { name: /Cast Calm Emotions/ })).not.toBeInTheDocument();
        // The log: TWO per-prompt refusals + ONE aggregate disclosure.
        expect(refusedRows()).toHaveLength(3);
        const aggregateRows = refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));
        expect(aggregateRows).toHaveLength(1);
        const perPromptRows = refusedRows().filter(e => e.automationDetail === 'save_refused');
        expect(perPromptRows).toHaveLength(2);
        expect(registerCalmEmotionsExpiration).toHaveBeenCalledTimes(1);

        // The refuse-DRAIN falsifier: a refused prompt LEFT the queue, so a
        // re-echo of an already-refused key is inert — no duplicate per-prompt
        // row. Without the queue drain, a re-delivered echo would double the
        // refusal record (the drain is the half of the honest exit that a
        // second echo can expose).
        await dispatchRetireEcho(prompts[0]);
        expect(refusedRows()).toHaveLength(3);
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
    });
});