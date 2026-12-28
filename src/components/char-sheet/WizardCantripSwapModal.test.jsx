// WizardCantripSwapModal isolated lane (the High Elf wizard-cantrip swap picker
// — owner ruling 2026-12-27, PARITY): the picker's current-cantrip display, the
// eligible Wizard-cantrip list, the current-cantrip-disabled face (the book
// replaces it with a DIFFERENT cantrip), cancel, the committed latch during the
// host confirm, and the honest loading / empty-list faces. The host
// (CharSpecialActions.jsx useLineageConfirms) awaits changeElfisLineageCantrip
// with this modal still open and unmounts LAST — the ref latch guards same-tick
// re-entry. The handler module is mocked (the picker's data legs live in
// elfishLineageHandler.test.js).
// Owned elsewhere (do not re-pin here):
// - elfishLineageHandler.test.js — handle() routing, getElfisLineageWizardCantrip,
//   getWizardCantripOptions, changeElfisLineageCantrip validate-first pins.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/automation/handlers/class-other/elfishLineageHandler.js', () => ({
    getElfisLineageWizardCantrip: vi.fn(),
    getWizardCantripOptions: vi.fn(),
    resolveElfishLineage: vi.fn(),
}));

import WizardCantripSwapModal from './WizardCantripSwapModal.jsx';
import {
    getElfisLineageWizardCantrip,
    getWizardCantripOptions,
    resolveElfishLineage,
} from '../../services/automation/handlers/class-other/elfishLineageHandler.js';

const playerStats = { name: 'TestCharacter', rules: '2024' };
const campaignName = 'test-campaign';
const WIZARD_CANTRIPS = ['Fire Bolt', 'Minor Illusion', 'Prestidigitation'];

function makePayload() {
    return {
        action: { name: 'Elfish Lineage', automation: { type: 'elfish_lineage' } },
        playerStats,
        campaignName,
    };
}

function renderModal(overrides = {}) {
    const handleWizardCantripSwapConfirm = vi.fn().mockResolvedValue(undefined);
    const handleWizardCantripSwapSkip = vi.fn();
    render(
        <WizardCantripSwapModal
            wizardCantripSwapModal={makePayload()}
            handleWizardCantripSwapConfirm={handleWizardCantripSwapConfirm}
            handleWizardCantripSwapSkip={handleWizardCantripSwapSkip}
            {...overrides}
        />
    );
    return { handleWizardCantripSwapConfirm, handleWizardCantripSwapSkip };
}

const cantripButton = (name) => screen.getByRole('button', { name });
const cancelButton = () => screen.getByRole('button', { name: 'Cancel' });

describe('WizardCantripSwapModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getElfisLineageWizardCantrip.mockReturnValue('Prestidigitation');
        getWizardCantripOptions.mockResolvedValue(WIZARD_CANTRIPS);
        resolveElfishLineage.mockReturnValue('High Elf');
    });

    it('renders the lineage + current cantrip, one button per Wizard cantrip, and Cancel', async () => {
        renderModal();
        await waitFor(() => {
            expect(cantripButton('Fire Bolt')).toBeInTheDocument();
        });
        expect(screen.getByText(/High Elf lineage/)).toBeInTheDocument();
        expect(screen.getByText(/current cantrip:/)).toBeInTheDocument();
        expect(cancelButton()).toBeInTheDocument();
        expect(screen.queryByText(/already committed/)).not.toBeInTheDocument();
    });

    it('disables the currently-known cantrip (the book replaces it with a DIFFERENT one)', async () => {
        renderModal();
        await waitFor(() => {
            expect(cantripButton('Fire Bolt')).toBeInTheDocument();
        });
        expect(cantripButton('Prestidigitation')).toBeDisabled();
        expect(cantripButton('Fire Bolt')).toBeEnabled();
        expect(cantripButton('Minor Illusion')).toBeEnabled();
    });

    it('clicking a cantrip confirms through the host with the cantrip + playerStats + campaignName', async () => {
        const { handleWizardCantripSwapConfirm } = renderModal();
        await waitFor(() => {
            expect(cantripButton('Fire Bolt')).toBeInTheDocument();
        });
        fireEvent.click(cantripButton('Fire Bolt'));
        expect(handleWizardCantripSwapConfirm).toHaveBeenCalledTimes(1);
        expect(handleWizardCantripSwapConfirm).toHaveBeenCalledWith('Fire Bolt', playerStats, campaignName);
    });

    it('cancel closes through the host skip without confirming', () => {
        const { handleWizardCantripSwapConfirm, handleWizardCantripSwapSkip } = renderModal();
        fireEvent.click(cancelButton());
        expect(handleWizardCantripSwapSkip).toHaveBeenCalledTimes(1);
        expect(handleWizardCantripSwapConfirm).not.toHaveBeenCalled();
    });

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom — the
    // lineage-confirm twins): the host awaits changeElfisLineageCantrip with this
    // modal open and unmounts LAST. The ref guards same-tick re-entry; the state
    // drives every face's disabled + the committed note. HELD: the confirm cannot
    // reject (validate-then-sync setRuntimeValue legs only — #519 assessment).
    describe('Committed latch during dispatch', () => {
        it('same-tick double-press dispatches once, commits every face inert, and holds through the settle', async () => {
            let resolve;
            const promise = new Promise(r => { resolve = r; });
            const handleWizardCantripSwapConfirm = vi.fn(() => promise);
            render(
                <WizardCantripSwapModal
                    wizardCantripSwapModal={makePayload()}
                    handleWizardCantripSwapConfirm={handleWizardCantripSwapConfirm}
                    handleWizardCantripSwapSkip={vi.fn()}
                />
            );
            await waitFor(() => {
                expect(cantripButton('Fire Bolt')).toBeInTheDocument();
            });

            // Same-tick double-press: both clicks dispatch BEFORE React can re-render
            // the committed state — the ref latch is the only guard in this window.
            act(() => {
                const btn = cantripButton('Fire Bolt');
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
                btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            });
            expect(handleWizardCantripSwapConfirm).toHaveBeenCalledTimes(1);
            expect(handleWizardCantripSwapConfirm).toHaveBeenCalledWith('Fire Bolt', playerStats, campaignName);

            // Committed face: every cantrip + Cancel inert for the whole pending
            // window, plus the family committed-note.
            expect(cantripButton('Fire Bolt')).toBeDisabled();
            expect(cantripButton('Minor Illusion')).toBeDisabled();
            expect(cancelButton()).toBeDisabled();
            expect(screen.getByText(/this choice is already committed/)).toBeInTheDocument();

            // The confirm resolves: the HELD latch survives the settle flush (the
            // host unmount is outside this island) — no further dispatch lands.
            await act(async () => {
                resolve(undefined);
            });
            expect(handleWizardCantripSwapConfirm).toHaveBeenCalledTimes(1);
            expect(cantripButton('Fire Bolt')).toBeDisabled();
        });
    });

    it('shows an honest loading face while the Wizard spell list resolves', () => {
        getWizardCantripOptions.mockReturnValue(new Promise(() => {})); // never settles
        renderModal();
        expect(screen.getByText(/Loading the Wizard spell list/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Fire Bolt' })).not.toBeInTheDocument();
    });

    it('shows an honest absence when no Wizard cantrips are available', async () => {
        getWizardCantripOptions.mockResolvedValue([]);
        renderModal();
        await waitFor(() => {
            expect(screen.getByText(/No Wizard cantrips are available/)).toBeInTheDocument();
        });
        expect(screen.queryByRole('button', { name: 'Fire Bolt' })).not.toBeInTheDocument();
    });
});