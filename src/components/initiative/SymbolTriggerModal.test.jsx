// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 06:33:33
// THEME 3 (owner ruling 2026-12-21 — Symbol build) — SymbolTriggerModal pins:
// the GM trigger surface. Host contract only: the picker dispatches
// triggerSymbolGlyph with the exact bytes; the resolving stage renders the
// outcome rows; the fleet save-prompt lanes (save-result / save-dismissed /
// retire-echo, Eyebite twin incl. the claimedPromptIdsRef same-flush claim)
// drain the player prompts through resolveSymbolTargetSave. The picker's own
// internals (selection, refusal-note transport) are owned by
// CreatureSelectionModal.test.jsx; the service internals by
// symbolHandler.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

vi.mock('../../services/automation/handlers/spells/symbolHandler.js', async (importActual) => {
    const actual = await importActual();
    return {
        ...actual,
        triggerSymbolGlyph: vi.fn(),
        resolveSymbolTargetSave: vi.fn(),
    };
});

vi.mock('../../services/automation/common/savePrompt.js', () => ({
    logSaveDismissed: vi.fn(async () => {}),
    parseRetiredSavePromptEcho: vi.fn(() => null),
    findPendingSavePromptByKeySuffix: vi.fn(() => null),
    logSaveRefusedExternally: vi.fn(async () => {}),
    registerLiveSaveListener: vi.fn(),
    unregisterLiveSaveListener: vi.fn(),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: ({ handleEvent }) => (
        <button data-testid="retire-echo-stub" onClick={() => handleEvent({ detail: { campaignName: 'test-campaign' } })}>
            retire-echo
        </button>
    ),
}));

// The harness captures the onConfirm promise so a test can pin the refusal
// copy the modal rides back to the picker (the UnpaidRefusalNote contract).
const pickerHarness = vi.hoisted(() => ({ confirmResult: undefined }));

vi.mock('../char-sheet/modals/shared/CreatureSelectionModal.jsx', () => ({
    default: ({ title, description, onConfirm, onSkip }) => (
        <div data-testid="picker-stub">
            <span data-testid="picker-title">{title}</span>
            <span data-testid="picker-description">{description}</span>
            <button data-testid="picker-confirm" onClick={() => { pickerHarness.confirmResult = onConfirm(['Goblin', 'Fighter1']); }}>confirm</button>
            <button data-testid="picker-skip" onClick={onSkip}>skip</button>
        </div>
    ),
}));

import SymbolTriggerModal from './SymbolTriggerModal.jsx';
import { triggerSymbolGlyph, resolveSymbolTargetSave } from '../../services/automation/handlers/spells/symbolHandler.js';
import * as savePrompt from '../../services/automation/common/savePrompt.js';

const CAMPAIGN = 'test-campaign';

const DEATH_RECORD = {
    name: 'Symbol (Death)',
    effect: 'symbol',
    glyph: 'death',
    label: 'Death',
    saveType: 'CON',
    dcSuccess: 'half',
    teKey: null,
    condition: null,
    damageExpression: '10d10',
    damageType: 'Necrotic',
    durationText: null,
    saveDc: 17,
    slotLevel: 7,
    caster: 'Wizard1',
    armedRound: 1,
    phase: 'armed',
    activeRound: null,
};

function makeProps(overrides = {}) {
    return {
        record: DEATH_RECORD,
        casterName: 'Wizard1',
        campaignName: CAMPAIGN,
        creatures: [
            { name: 'Goblin', type: 'monster' },
            { name: 'Fighter1', type: 'player' },
        ],
        characters: [{ name: 'Fighter1' }],
        onClose: vi.fn(),
        ...overrides,
    };
}

function pendingDescriptor() {
    return { promptId: 'p1', targetName: 'Fighter1', saveType: 'CON', saveDc: 17 };
}

describe('SymbolTriggerModal — the GM trigger surface', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        pickerHarness.confirmResult = undefined;
    });

    it('the picker carries the glyph name + the save clause; confirm dispatches triggerSymbolGlyph with the exact bytes and shows the outcomes', async () => {
        triggerSymbolGlyph.mockResolvedValue({
            triggered: true,
            glowArmed: true,
            results: [{ targetName: 'Goblin', text: 'Goblin takes 55 Necrotic from the Death glyph (full — the save failed).' }],
            pending: [pendingDescriptor()],
        });
        const props = makeProps();
        render(<SymbolTriggerModal {...props} />);

        expect(screen.getByTestId('picker-title')).toHaveTextContent('Symbol (Death)');
        expect(screen.getByTestId('picker-description')).toHaveTextContent(/CON save \(DC 17\)/);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });

        expect(triggerSymbolGlyph).toHaveBeenCalledWith({
            casterName: 'Wizard1',
            glyphKey: 'death',
            campaignName: CAMPAIGN,
            targetNames: ['Goblin', 'Fighter1'],
            characters: [{ name: 'Fighter1' }],
        });
        expect(screen.queryByTestId('picker-stub')).not.toBeInTheDocument();
        expect(screen.getByTestId('symbol-trigger-outcomes')).toHaveTextContent(/Goblin takes 55 Necrotic/);
        expect(screen.getByTestId('symbol-trigger-pending')).toHaveTextContent(/Waiting on 1 player save/);
    });

    it('a latch refusal keeps the picker open and rides the honest copy back to it (zero resolving stage)', async () => {
        triggerSymbolGlyph.mockResolvedValue({
            triggered: false,
            popup: { type: 'popup', payload: { description: 'Symbol (Death) can only be used once per turn.' } },
        });
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });

        // The picker's UnpaidRefusalNote contract: on refusal the modal RETURNS
        // the copy string — "picker stays open" alone would pass a broken
        // transport that leaves the GM with no note.
        expect(await pickerHarness.confirmResult).toBe('Symbol (Death) can only be used once per turn.');
        expect(screen.getByTestId('picker-stub')).toBeInTheDocument();
        expect(screen.queryByTestId('symbol-trigger-outcomes')).not.toBeInTheDocument();
    });

    it('a player save-result resolves EXACTLY ONCE through resolveSymbolTargetSave and drains to the resolved note — the same-flush duplicate dies on the claimedPromptIdsRef claim (fixpass#507)', async () => {
        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: true, results: [], pending: [pendingDescriptor()] });
        resolveSymbolTargetSave.mockResolvedValue({ targetName: 'Fighter1', text: 'Fighter1 fails the save — the Death glyph deals half.' });
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        // Both dispatches ride ONE flush: the second arrives before the first
        // resolution's state update lands, so it must die on the claim — not
        // on the pending find — or the save resolves twice.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5, saveBonus: 0 } }));
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5, saveBonus: 0 } }));
        });

        expect(resolveSymbolTargetSave).toHaveBeenCalledTimes(1);
        expect(resolveSymbolTargetSave).toHaveBeenCalledWith({
            record: DEATH_RECORD,
            targetName: 'Fighter1',
            success: false,
            detail: { roll: 4, total: 5, saveBonus: 0 },
            characters: [{ name: 'Fighter1' }],
            campaignName: CAMPAIGN,
        });
        expect(screen.getByTestId('symbol-trigger-outcomes')).toHaveTextContent(/half/);
        expect(screen.getByTestId('symbol-trigger-resolved')).toBeInTheDocument();
    });

    it('a dismissed prompt drains with the shared save_dismissed row (no effect)', async () => {
        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: true, results: [], pending: [pendingDescriptor()] });
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-dismissed', { detail: { promptId: 'p1' } }));
        });

        expect(savePrompt.logSaveDismissed).toHaveBeenCalledWith(CAMPAIGN, {
            casterName: 'Wizard1',
            abilityName: 'Symbol (Death)',
            targetName: 'Fighter1',
            saveDc: 17,
            saveType: 'CON',
            logPrefix: '[symbolTriggerModal]',
        });
        expect(resolveSymbolTargetSave).not.toHaveBeenCalled();
        expect(screen.getByTestId('symbol-trigger-outcomes')).toHaveTextContent(/dismissed — Fighter1 is unaffected/);
        // Drained: the pending note must be gone, not merely annotated.
        expect(screen.queryByTestId('symbol-trigger-pending')).not.toBeInTheDocument();
    });

    it('the retire-echo refuses a stranded prompt with the shared rows (fixpass#871 honest exit)', async () => {
        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: true, results: [], pending: [pendingDescriptor()] });
        savePrompt.parseRetiredSavePromptEcho.mockReturnValue('Fighter1-p1');
        savePrompt.findPendingSavePromptByKeySuffix.mockReturnValue(pendingDescriptor());
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        await act(async () => {
            fireEvent.click(screen.getByTestId('retire-echo-stub'));
        });

        expect(savePrompt.logSaveRefusedExternally).toHaveBeenCalledWith(CAMPAIGN, {
            casterName: 'Wizard1',
            abilityName: 'Symbol (Death)',
            targetName: 'Fighter1',
            saveDc: 17,
            saveType: 'CON',
            logPrefix: '[symbolTriggerModal]',
        });
        expect(screen.getByTestId('symbol-trigger-outcomes')).toHaveTextContent(/refused — the campaign state was cleared or deleted externally/);
        // Drained: the stranded prompt is gone, not merely annotated.
        expect(screen.queryByTestId('symbol-trigger-pending')).not.toBeInTheDocument();
    });

    // The false-refusal race the SURVIVING modal exposed (bug-symbol-trigger-
    // modal-vanishes-player-saves-unresolvable): the arrival-key DELETE a
    // normal resolve issues publishes the SAME null echo the retire lane reads,
    // and it can land while the async resolution is still awaiting (the modal
    // drains pendingPrompts only AFTER resolveSymbolTargetSave). The prompt is
    // CLAIMED (handleSaveResult claimed it synchronously), so the retire lane
    // must STAND DOWN — the pre-fix lane refused it and stamped a lying
    // "refused / No effect applied" save_refused row beside the real
    // resolution (the effect WAS landing). The stranded-prompt exit above is
    // the byte-unchanged contrast (no claim → honest refusal).
    it('a retire-echo for a CLAIMED (mid-resolution) prompt stands down — no save_refused row, no false "refused" outcome beside the real resolution', async () => {
        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: true, results: [], pending: [pendingDescriptor()] });
        resolveSymbolTargetSave.mockResolvedValue({ targetName: 'Fighter1', text: 'Fighter1 fails the save — the glyph takes hold.' });
        // The retire lane's detectors are forced to the "found a stranded prompt"
        // state so the CLAIM gate is the only thing standing between the echo
        // and a false refusal — exactly the race window.
        savePrompt.parseRetiredSavePromptEcho.mockReturnValue('Fighter1-p1');
        savePrompt.findPendingSavePromptByKeySuffix.mockReturnValue(pendingDescriptor());
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        // The save is answered: handleSaveResult CLAIMS p1 synchronously, then
        // resolves through the fleet lane.
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5, saveBonus: 0 } }));
        });
        // The arrival-key DELETE's null echo arrives while p1 is claimed.
        await act(async () => {
            fireEvent.click(screen.getByTestId('retire-echo-stub'));
        });

        // The retire lane stood down: no refusal row, no false outcome…
        expect(savePrompt.logSaveRefusedExternally).not.toHaveBeenCalled();
        expect(screen.queryByText(/refused — the campaign state was cleared/i)).not.toBeInTheDocument();
        // …and the real resolution is the only outcome on the face.
        expect(resolveSymbolTargetSave).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('symbol-trigger-outcomes')).toHaveTextContent(/fails the save — the glyph takes hold/);
    });

    it('Skip and Done both close the modal', async () => {
        const props = makeProps();
        const first = render(<SymbolTriggerModal {...props} />);
        fireEvent.click(screen.getByTestId('picker-skip'));
        expect(props.onClose).toHaveBeenCalledTimes(1);
        first.unmount();

        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: false, results: [], pending: [] });
        const props2 = makeProps();
        render(<SymbolTriggerModal {...props2} />);
        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        fireEvent.click(screen.getByRole('button', { name: /Done/ }));
        expect(props2.onClose).toHaveBeenCalledTimes(1);
    });
});