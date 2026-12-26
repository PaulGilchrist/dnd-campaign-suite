// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-21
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
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: ({ handleEvent }) => (
        <button data-testid="retire-echo-stub" onClick={() => handleEvent({ detail: { campaignName: 'test-campaign' } })}>
            retire-echo
        </button>
    ),
}));

vi.mock('../char-sheet/modals/shared/CreatureSelectionModal.jsx', () => ({
    default: ({ title, description, onConfirm, onSkip }) => (
        <div data-testid="picker-stub">
            <span data-testid="picker-title">{title}</span>
            <span data-testid="picker-description">{description}</span>
            <button data-testid="picker-confirm" onClick={() => onConfirm(['Goblin', 'Fighter1'])}>confirm</button>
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

    it('a latch refusal keeps the picker open (zero resolving stage, zero Done)', async () => {
        triggerSymbolGlyph.mockResolvedValue({
            triggered: false,
            popup: { type: 'popup', payload: { description: 'Symbol (Death) can only be used once per turn.' } },
        });
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });

        expect(screen.getByTestId('picker-stub')).toBeInTheDocument();
        expect(screen.queryByTestId('symbol-trigger-outcomes')).not.toBeInTheDocument();
    });

    it('a player save-result resolves through resolveSymbolTargetSave and drains to the resolved note', async () => {
        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: true, results: [], pending: [pendingDescriptor()] });
        resolveSymbolTargetSave.mockResolvedValue({ targetName: 'Fighter1', text: 'Fighter1 fails the save — the Death glyph deals half.' });
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5, saveBonus: 0 } }));
        });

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

    it('the same-flush duplicate save-result resolves EXACTLY ONCE (the claimedPromptIdsRef claim — fixpass#507 idiom)', async () => {
        triggerSymbolGlyph.mockResolvedValue({ triggered: true, glowArmed: true, results: [], pending: [pendingDescriptor()] });
        resolveSymbolTargetSave.mockResolvedValue({ targetName: 'Fighter1', text: 'ok' });
        render(<SymbolTriggerModal {...makeProps()} />);

        await act(async () => {
            fireEvent.click(screen.getByTestId('picker-confirm'));
        });
        await act(async () => {
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5 } }));
            window.dispatchEvent(new CustomEvent('save-result', { detail: { promptId: 'p1', success: false, roll: 4, total: 5 } }));
        });

        expect(resolveSymbolTargetSave).toHaveBeenCalledTimes(1);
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