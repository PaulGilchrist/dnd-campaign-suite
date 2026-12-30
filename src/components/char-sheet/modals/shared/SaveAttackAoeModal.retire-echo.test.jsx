// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// SaveAttackAoeModal — fixpass#871 (:1127 BATCH-4 fleet adoption of the
// fixpass#816 retire-echo honest-exit idiom). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key before the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — no save-result / save-dismissed
// reaches the producer, so BOTH lanes used to strand: the picker lane never
// opened its summary (confirm stays latched behind "Waiting for save roll...")
// and the overlay lane's all-resolved gate never drained (the buttonless
// freeze). The modal now detects a null echo naming a PENDING prompt and
// exits honestly on BOTH lanes: refuse-drain (refusal row + save_refused log
// row + queue drain — the overlay lane through the base ctx via overlayLaneRef,
// the picker lane through the local setters) + the TERMINAL Cancel-only face
// (the summary commit gates — the picker-lane drain effect + handleAllResolved
// — read the synchronous ref and never present the clean summary for a
// refused cast) + the once-per-face synchronous claim gate. The detection's
// false-positive guard is the live-queue membership check — the post-drain
// falsifier pin below proves a normal resolve is never mistaken for a clear.
// Harness mirrors the damage-edge-cases/careful-ledger family (data seams
// mocked); the #863 spend hunks stay byte-undisturbed (lane-less action →
// no spend leg).
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../services/dice/diceRoller.js', async (importActual) => ({
  ...(await importActual()),
    rollExpression: vi.fn(() => ({ total: 12, rolls: [12], modifier: 0, formula: '8d6' })),
    rollExpressionMaximized: vi.fn(() => ({ total: 12, rolls: [12], modifier: 0, formula: '8d6', maximized: true })),
}));

vi.mock('../../../../services/combat/automation/automationExpressions.js', () => ({
    resolveScaling: vi.fn(() => ({})),
}));

vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
}));

vi.mock('../../../../services/rules/combat/applyDamage.js', () => ({
    resolveSaveLaneDefenses: vi.fn(async ({ creature }) => ({ resistances: creature?.resistances || [], immunities: creature?.immunities || [] })),
    applyDamageToTarget: vi.fn(),
    computeDamageAfterEvasion: vi.fn((raw, success, dcSuccess) => (success && dcSuccess === 'half' ? Math.floor(raw / 2) : raw)),
    computeDamageAfterResistancesWithDetails: vi.fn(({ rawDamage }) => ({ finalDamage: rawDamage })),
    hasEvasionForSave: vi.fn(() => false),
    normalizeSaveType: vi.fn((t) => t),
}));

vi.mock('../../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../../services/encounters/combatData.js', () => ({
    getCombatSummary: vi.fn(() => ({
        creatures: [
            { name: 'Goblin A', type: 'npc', currentHp: 5, maxHp: 10, saveBonuses: { dex: 2 }, resistances: [], immunities: [] },
            { name: 'Player One', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
            { name: 'Player Two', type: 'player', currentHp: 20, maxHp: 30, saveBonuses: { dex: 4 } },
        ],
    })),
    setCombatSummaryCache: vi.fn(),
}));

vi.mock('../../../../hooks/useAllySelection.js', () => ({
    getAllyList: vi.fn(() => null),
}));

vi.mock('../../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

// fixpass#871: the detection lane rides the ONE shared campaign SSE
// connection via Subscriber — mocked here so the lane can DRIVE the
// cleared-key echo (the established subscribeToSSE handler-capture idiom).
vi.mock('../../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => () => {}),
}));

import SaveAttackAoeModal from './SaveAttackAoeModal.jsx';
import * as applyDamage from '../../../../services/rules/combat/applyDamage.js';
import * as logService from '../../../../services/ui/logService.js';
import * as savePromptService from '../../../../services/combat/conditions/savePromptService.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { subscribeToSSE } from '../../../../services/ui/sseClient.js';

const CAMPAIGN = 'test-campaign';

const baseProps = {
    action: { name: 'Fireball', automation: { scaling: { damage: '8d6' } } },
    playerStats: { name: 'Cleric1', level: 12 },
    campaignName: CAMPAIGN,
    range: 20,
    damage: '8d6',
    damageType: 'Fire',
    saveType: 'DEX',
    saveDc: 15,
    dcSuccess: 'half',
    onClose: vi.fn(),
};

function makeProps(overrides) {
    return { ...baseProps, ...overrides };
}

function checkboxFor(name) {
    // Picker lane rows are .secondary-target-row (CreatureSelectionModal);
    // overlay-lane rows are .abjure-target-row (renderTargetList — input-only
    // onChange, no label onClick).
    const row = [...document.querySelectorAll('.secondary-target-row, .abjure-target-row')]
        .find(r => r.textContent.includes(name));
    return row.querySelector('input[type="checkbox"]');
}

async function armPickerLanePrompts(names, onClose) {
    render(<SaveAttackAoeModal {...makeProps({ onClose })} />);
    for (const name of names) {
        fireEvent.click(checkboxFor(name));
    }
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`Fireball \\(${names.length}\\)`) }));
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

describe('SaveAttackAoeModal — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // ── Picker lane ──

    it('picker lane: a null retire-echo naming a PENDING prompt refuses the stranded save and raises the TERMINAL Cancel-only face — no summary, no damage', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        const prompts = await armPickerLanePrompts(['Player One'], onClose);
        expect(prompts).toHaveLength(1);
        expect(document.body.textContent).not.toMatch(/Fireball — Results/);

        // Scope the zero-write assertion to the refuse-drain: the arm-time
        // book write (pendingSaveListenerPrompts) + the confirm ability_use
        // row are the PRODUCER's legitimate arming — capture the handler,
        // clear the ledger, then drive the echo.
        const handler = retireEchoHandler();
        vi.clearAllMocks();
        await act(async () => {
            handler({ key: `change-${CAMPAIGN}-savePrompt-${prompts[0].targetName}-${prompts[0].promptId}`, data: null });
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The stranded prompt is refused: the TERMINAL face carries the honest
        // note + the refusal row, and the picker/summary never present.
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(document.body.textContent).toMatch(/Player One: Save refused — no effect/);
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).not.toMatch(/Fireball — Results/);
        expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no damage applied, no store writes. The one permitted setRuntimeValue
        // is the listener's own cross-tab liveness unstamp (pendingSaveListenerLiveness,
        // drained with the refused prompt — bug-save-lapsed-false-attribution-family
        // item 1); it is registration cleanup, not game state.
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(setRuntimeValue.mock.calls
            .filter(c => !(c[0] === 'campaign' && c[1] === 'pendingSaveListenerLiveness'))).toHaveLength(0);
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            characterName: 'Cleric1',
            abilityName: 'Fireball',
            targetName: 'Player One',
            saveDc: 15,
            saveType: 'DEX',
        });
        expect(refusedRows()[1].description).toMatch(/Fireball — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(`[SaveAttackAoeModal] External clear detected — the save prompt for Player One can no longer be answered; refusing the stranded prompt.`);
        // Cancel exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('picker lane: the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        const onClose = vi.fn();
        const prompts = await armPickerLanePrompts(['Player One'], onClose);
        const prompt = prompts[0];

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo). The healthy
        // resolution opens the summary face.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: prompt.promptId, targetName: 'Player One', success: true, roll: 15, total: 19, saveBonus: 4, rawDamage: 12 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });
        await screen.findByRole('button', { name: /Close/ });

        // The trailing hygiene echo for the SAME key arrives.
        await dispatchRetireEcho(prompt);

        // INERT: the summary face still shows the NORMAL resolved row — no
        // refusal, no external-clear face, no save_refused rows. The
        // membership check (the promptId already drained from the LOCAL queue)
        // is the falsifier.
        expect(document.body.textContent).toMatch(/Fireball — Results/);
        expect(document.body.textContent).not.toMatch(/Save refused/);
        expect(screen.queryByTestId('external-clear-refusal')).not.toBeInTheDocument();
        expect(refusedRows()).toHaveLength(0);
        expect(screen.getByRole('button', { name: /Close/ })).toBeInTheDocument();
    });

    it('picker lane: two orphaned prompts drain one echo each but raise the face EXACTLY ONCE — the aggregate disclosure row is never doubled', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        // Sequential pinned randoms so the two promptIds are distinct (the
        // player-save lane's idiom): two prompts sharing a promptId would
        // drain together (the refuse drain filters by promptId).
        const rolls = [0.5, 0.75];
        vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
        const onClose = vi.fn();
        const prompts = await armPickerLanePrompts(['Player One', 'Player Two'], onClose);
        expect(prompts).toHaveLength(2);
        expect(prompts[0].promptId).not.toBe(prompts[1].promptId);

        await dispatchRetireEcho(prompts[0]);
        expect(document.body.textContent).toMatch(/Player One: Save refused — no effect/);

        // Echo 2 — Player Two's key: refuse P2; the face (and its aggregate
        // row) is raised EXACTLY ONCE — the synchronous ref gate survives the
        // flush (the claimedPromptIdsRef same-flush doctrine).
        await dispatchRetireEcho(prompts[1]);

        expect(document.body.textContent).toMatch(/Player Two: Save refused — no effect/);
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Close/ })).not.toBeInTheDocument();
        // The log: TWO per-prompt refusals + ONE aggregate disclosure.
        expect(refusedRows()).toHaveLength(3);
        const aggregateRows = refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));
        expect(aggregateRows).toHaveLength(1);
        const perPromptRows = refusedRows().filter(e => e.automationDetail === 'save_refused');
        expect(perPromptRows).toHaveLength(2);
    });

    // ── Overlay lane (the base ctx home — overlayLaneRef live-queue mirror) ──

    it('overlay lane: a null retire-echo drains the BASE ctx queue and raises the TERMINAL Cancel-only face', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        render(<SaveAttackAoeModal {...makeProps({
            onClose,
            playerStats: { name: 'Cleric1', level: 12, targetName: 'overlay-sphere-1' },
            activeOverlay: { type: 'sphere' },
        })} />);
        fireEvent.click(checkboxFor('Player One'));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Fireball \(1 target\)/ }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });
        const prompt = savePromptService.sendSavePrompt.mock.calls[0][1];
        expect(document.body.textContent).toMatch(/Waiting for save roll\.\.\./);

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused through the BASE ctx: the waiting row
        // is gone, the refusal row + the honest note render on the base's
        // processing face, and the actions are Cancel-only.
        expect(document.body.textContent).not.toMatch(/Waiting for save roll\.\.\./);
        expect(document.body.textContent).toMatch(/Player One: Save refused — no effect/);
        expect(screen.getByTestId('external-clear-refusal')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(applyDamage.applyDamageToTarget).not.toHaveBeenCalled();
        expect(refusedRows()).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
