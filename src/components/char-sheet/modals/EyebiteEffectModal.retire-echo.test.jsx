// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// EyebiteEffectModal — fixpass#871 (:1127 BATCH-4 fleet adoption of the
// fixpass#816 retire-echo honest-exit idiom). The admin-clear / campaign-
// DELETE lanes null-echo every live savePrompt-* key before the wipe
// (campaigns-admin.js publishPromptRetireEchoes) and SavePromptModal retires
// its queued prompt SILENTLY on that echo — no save-result / save-dismissed
// reaches the producer, so the pending row used to strand with NO face at all
// (the SecondaryTargetModal face stays inert and the spell silently resolves
// nothing). The modal detects a null echo naming a PENDING prompt and exits
// honestly: refuse-drain (queue drain + save_refused per-prompt log row) +
// this file's OWN popup terminal (the dismiss lane's vocabulary — the refusal
// popup + the Done exit; no condition applied) + the once-per-face
// synchronous claim gate (the aggregate disclosure row never doubles — pinned
// same-flush below). The detection's false-positive guard is the live-queue
// membership check — the post-drain falsifier pin below proves a normal
// resolve is never mistaken for a clear. Harness mirrors
// EyebiteEffectModal.player-save (the SecondaryTargetModal stub + the
// pinned-guid flow).
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import EyebiteEffectModal from './EyebiteEffectModal.jsx';

vi.mock('./shared/SecondaryTargetModal.jsx', () => {
    return {
        default: vi.fn(({ targets, onTargetSelected, onSkip, confirmLabel }) => {
            const firstTargetName = targets.length > 0 ? targets[0].name : null;
            return (
                <div data-testid="secondary-target-modal">
                    <button onClick={() => onTargetSelected(firstTargetName)} data-testid="stm-confirm" type="button">
                        {confirmLabel}
                    </button>
                    <button onClick={onSkip} data-testid="stm-skip" type="button">
                        Skip
                    </button>
                </div>
            );
        }),
    };
});

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/automation/common/damageRollback.js', () => ({
    storeSpellLastAttack: vi.fn(),
    addTargetResult: vi.fn(),
}));

vi.mock('../../../services/rules/effects/expirations.js', () => ({
    addExpiration: vi.fn(),
}));

vi.mock('../../../services/dice/diceRoller.js', () => ({
    rollD20: vi.fn(() => 15),
}));

vi.mock('../../../services/combat/automation/automationService.js', () => ({
    playerIsImmuneToCondition: vi.fn(() => false),
}));

vi.mock('../../../services/ui/utils.js', () => ({
    default: {
        getName: (name) => name,
        guid: vi.fn(() => 'test-guid-123'),
    },
}));

vi.mock('../../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../../services/combat/conditions/savePromptService.js', () => ({
    sendSavePrompt: vi.fn(),
    sendSaveResult: vi.fn(),
}));

vi.mock('../../../services/combat/auras/auraConditionImmunity.js', () => ({
    getAuraConditionImmunities: vi.fn(() => Promise.resolve({ immunities: [], immunitySources: {} })),
    auraCoversCondition: vi.fn(() => false),
    logAuraConditionImmunity: vi.fn(),
}));

// fixpass#871: the detection lane rides the ONE shared campaign SSE
// connection via Subscriber — mocked here so the lane can DRIVE the
// cleared-key echo (the established subscribeToSSE handler-capture idiom).
// Subscriber holds the handler in a ref and stays mounted across the popup
// terminal, so the captured wrapper always routes to the component's LIVE
// handler — a resolved prompt's trailing hygiene echo misses the drained
// queue's membership check and stays inert (the falsifier below).
vi.mock('../../../services/ui/sseClient.js', () => ({
    subscribeToSSE: vi.fn(() => vi.fn()),
}));

import * as runtime from '../../../hooks/runtime/useRuntimeState.js';
import * as logService from '../../../services/ui/logService.js';
import * as savePromptService from '../../../services/combat/conditions/savePromptService.js';
import { subscribeToSSE } from '../../../services/ui/sseClient.js';

const PLAYER = 'Elf Mage';
const CASTER = 'Witch1';
const CAMPAIGN = 'test-campaign';
const SAVE_DC = 13;
const PROMPT_ID = 'test-guid-123';

const ASLEEP = { label: 'Asleep', key: 'asleep', condition: 'unconscious' };

function makeProps(overrides = {}) {
    return {
        combatSummary: { creatures: [{ name: PLAYER, type: 'player', saveBonuses: { wis: 1 } }] },
        attackerName: CASTER,
        saveDc: SAVE_DC,
        campaignName: CAMPAIGN,
        onClose: vi.fn(),
        characters: [],
        featureName: 'Eyebite',
        rangeFeet: 60,
        durationRounds: 10,
        expirationUntil: 'combat',
        ...overrides,
    };
}

async function armPlayerPrompt(onClose) {
    render(<EyebiteEffectModal {...makeProps({ onClose })} />);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${ASLEEP.label}`) }));
    const confirm = await screen.findByTestId('stm-confirm');
    await act(async () => {
        fireEvent.click(confirm);
    });
    return savePromptService.sendSavePrompt.mock.calls[0][1];
}

function retireEchoHandler() {
    return subscribeToSSE.mock.calls.at(-1)[1];
}

const retireEchoKey = (promptData) => `change-${CAMPAIGN}-savePrompt-${promptData.targetName}-${promptData.promptId}`;

const dispatchRetireEcho = (promptData) => act(async () => {
    retireEchoHandler()({ key: retireEchoKey(promptData), data: null });
    await new Promise(resolve => setTimeout(resolve, 0));
});

const automationRows = () => logService.addEntry.mock.calls.map(c => c[1]).filter(e => e && e.type === 'automation');
const refusedRows = () => automationRows().filter(e => e.automationType === 'save_refused');
const aggregateRows = () => refusedRows().filter(e => /the campaign was cleared or deleted externally while a save prompt was in flight\. The outstanding prompt/.test(e.description));

describe('EyebiteEffectModal — external-clear retire-echo honest exit (fixpass#871)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        logService.addEntry.mockResolvedValue(undefined);
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('a null retire-echo naming a PENDING prompt refuses the stranded save and raises this file\'s OWN popup terminal — no condition, Done-only exit', async () => {
        const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        const prompt = await armPlayerPrompt(onClose);

        await dispatchRetireEcho(prompt);

        // The stranded prompt is refused: this file's OWN popup terminal (the
        // dismiss lane's vocabulary) carries the honest external-clear copy.
        expect(screen.getByText(`${PLAYER}'s save was refused — the campaign state was cleared or deleted externally while the save prompt was in flight. No effect applied.`)).toBeInTheDocument();
        // Done-only exit (the popup face's single exit — no Retry re-entry).
        expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
        // Zero game-state writes — the refusal wrote the log and NOTHING
        // else: no condition applied.
        expect(runtime.setRuntimeValue).not.toHaveBeenCalled();
        // The durable record — EXACTLY two rows: the per-prompt save_refused
        // refusal + the once-per-face aggregate disclosure.
        expect(refusedRows()).toHaveLength(2);
        expect(refusedRows()[0]).toMatchObject({
            automationType: 'save_refused',
            characterName: CASTER,
            abilityName: 'Eyebite',
            targetName: PLAYER,
            saveDc: SAVE_DC,
            saveType: 'WIS',
        });
        expect(refusedRows()[1].description).toMatch(/Eyebite — the campaign was cleared or deleted externally while a save prompt was in flight/);
        expect(consoleSpy).toHaveBeenCalledWith(`[eyebiteEffectModal] External clear detected — the save prompt for ${PLAYER} can no longer be answered; refusing the stranded prompt.`);
        // Done exits cleanly — the player is never stranded.
        fireEvent.click(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('the post-drain hygiene echo of a NORMAL resolve is INERT — the drain precedes the DELETE echo, so the external-clear face never false-positives on a healthy resolution (the falsifier)', async () => {
        const onClose = vi.fn();
        const prompt = await armPlayerPrompt(onClose);

        // The player rolls — the result resolves through the NORMAL lane (the
        // drain runs synchronously on the window event, before SavePromptModal's
        // clearPrompt DELETE could publish the cleared-key echo).
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', {
                detail: { promptId: PROMPT_ID, targetName: PLAYER, success: true, roll: 12, total: 13 },
            }));
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The trailing hygiene echo for the SAME key arrives.
        await dispatchRetireEcho(prompt);

        // INERT: the normal outcome popup stands — no refusal, no save_refused
        // rows. The membership check (the promptId already drained from the
        // LOCAL queue) is the falsifier.
        expect(screen.getByText(`${PLAYER} succeeded on WIS save against Eyebite. Unaffected.`)).toBeInTheDocument();
        expect(document.body.textContent).not.toMatch(/save was refused/);
        expect(refusedRows()).toHaveLength(0);
        expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    });

    it('two retire echoes for the SAME pending prompt in ONE flush raise the aggregate disclosure EXACTLY ONCE — the once-per-face claim gate (the same-flush doctrine)', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const onClose = vi.fn();
        const prompt = await armPlayerPrompt(onClose);

        // BOTH echoes land inside ONE act flush: React has not re-rendered
        // yet, so the handler's closure still sees the prompt as PENDING and
        // BOTH calls pass the membership check — only the synchronous
        // clearedExternallyRaisedRef gate can keep the aggregate disclosure
        // row from doubling (the claimedPromptIdsRef same-flush doctrine).
        const echo = { key: retireEchoKey(prompt), data: null };
        act(() => {
            retireEchoHandler()(echo);
            retireEchoHandler()(echo);
        });
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 0));
        });

        // The aggregate disclosure row: EXACTLY ONCE despite two detections.
        expect(aggregateRows()).toHaveLength(1);
        // The per-prompt refuse-drain record rides EACH detection (the proven
        // shape's own per-drain record, shared with the landed #816
        // reference) — two detections = two per-prompt rows + one aggregate.
        expect(refusedRows()).toHaveLength(3);
        // The terminal face stands: honest refusal copy, Done-only exit.
        expect(screen.getByText(`${PLAYER}'s save was refused — the campaign state was cleared or deleted externally while the save prompt was in flight. No effect applied.`)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
    });
});