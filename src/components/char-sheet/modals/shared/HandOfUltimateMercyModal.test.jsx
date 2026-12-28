// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:39:04
// HandOfUltimateMercyModal — the in-sheet corpse chooser host. This file owns
// the host-side chrome and dismiss/resolve contracts: the SHARED
// SecondaryTargetModal renders inside the borrowed .short-rest-modal dialog
// tier (role/aria-modal + accessible name through the chooser's own title —
// same chrome as the Hand of Healing picker, no new modal/CSS family), the
// decline controls are the zero-spend `Cancel`/Escape law (never `Skip`, never
// a commit route), a refusal from confirmResurrect stays inline and inert (the
// note shows; nothing dismisses or resolves), and a success forwards the popup
// payload to onResolved while the committed face keeps the dialog's accessible
// name. Owned elsewhere, never restated here: the same-tick double-press latch
// + refusal/reject retry faces — HandOfUltimateMercyModal.double-press.test
// .jsx; the commit contract — handOfUltimateMercyHandler.test.js; the opener
// wiring — useCharActionsAutomation.houm-chooser.test.js; generic picker
// rows/aria/labels — SecondaryTargetModal.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../services/maps/spellOverlayService.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, getTargetMapStatuses: vi.fn().mockResolvedValue(null) };
});

// The rows' liveHp tier subscribes through useRuntimeValue; the store seam is
// inert here (zero game-state writes are asserted against these mocks).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
    useRuntimeValue: vi.fn(() => undefined),
    getRuntimeValue: vi.fn(() => null),
    setRuntimeValue: vi.fn(),
    setRuntimeBatch: vi.fn(),
}));

import * as useRuntimeState from '../../../../hooks/runtime/useRuntimeState.js';
import HandOfUltimateMercyModal from './HandOfUltimateMercyModal.jsx';

const CAMPAIGN = 'test-campaign';

const corpseTargets = [
    { name: 'CorpseAlly', type: 'player', currentHp: 0, maxHp: 90 },
    { name: 'DeadRug', type: 'npc', currentHp: 0, maxHp: 21 },
];

function makeProps(overrides = {}) {
    return {
        featureName: 'Hand of Ultimate Mercy',
        casterName: 'Disciplined_Monk',
        costAmount: 5,
        creatureTargets: corpseTargets,
        confirmResurrect: vi.fn().mockResolvedValue({
            popup: { type: 'automation_info', name: 'Hand of Ultimate Mercy', description: 'Returns to life with 31 HP. Expended 5 Focus Points.' },
        }),
        campaignName: CAMPAIGN,
        onResolved: vi.fn(),
        onClose: vi.fn(),
        ...overrides,
    };
}

const confirmButton = () => screen.getByRole('button', { name: /Revive/ });
const selectCorpse = () => fireEvent.click(document.querySelector('.secondary-target-row'));

describe('HandOfUltimateMercyModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRuntimeState.setRuntimeValue.mockResolvedValue(undefined);
    });

    it('renders the shared chooser in the HoH-parity dialog tier with corpse-only rows', () => {
        render(<HandOfUltimateMercyModal {...makeProps()} />);

        // The borrowed shell IS the dialog root and names itself through the
        // chooser's own title (role + aria-modal + the titleId wiring, asserted
        // observably as the dialog's accessible name — no structural probe).
        const dialog = screen.getByRole('dialog', { name: /Choose corpse for Hand of Ultimate Mercy/ });
        expect(dialog).toHaveAttribute('aria-modal', 'true');

        const radios = document.querySelectorAll('input[name="secondaryTarget"]');
        expect(radios).toHaveLength(2);
        expect(radios[0]).toHaveAccessibleName('Select CorpseAlly, 0 of 90 HP');
        expect(radios[1]).toHaveAccessibleName('Select DeadRug, 0% HP');
        expect(screen.getByText(/Costs 5 Focus Points\./)).toBeInTheDocument();
    });

    it('Cancel is a pure zero-spend dismiss: onClose only, never confirm/onResolved, no store write', () => {
        const confirmResurrect = vi.fn();
        const props = makeProps({ confirmResurrect });
        render(<HandOfUltimateMercyModal {...props} />);

        selectCorpse(); // a selection must not change the dismiss semantics
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(confirmResurrect).not.toHaveBeenCalled();
        expect(props.onResolved).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeValue).not.toHaveBeenCalled();
        expect(useRuntimeState.setRuntimeBatch).not.toHaveBeenCalled();
        // The shared chooser's Skip face is relabeled — no second decline route.
        expect(screen.queryByRole('button', { name: 'Skip' })).not.toBeInTheDocument();
    });

    it('Escape dismisses zero-spend through the same onClose lane', () => {
        const props = makeProps();
        render(<HandOfUltimateMercyModal {...props} />);

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(props.onClose).toHaveBeenCalledTimes(1);
        expect(props.confirmResurrect).not.toHaveBeenCalled();
        expect(props.onResolved).not.toHaveBeenCalled();
    });

    it('confirm commits the selected corpse once and forwards the success popup to onResolved', async () => {
        const props = makeProps();
        render(<HandOfUltimateMercyModal {...props} />);

        expect(confirmButton()).toBeDisabled();
        selectCorpse();
        expect(confirmButton()).not.toBeDisabled();
        fireEvent.click(confirmButton());

        await waitFor(() => expect(props.onResolved).toHaveBeenCalledTimes(1));
        expect(props.confirmResurrect).toHaveBeenCalledTimes(1);
        expect(props.confirmResurrect).toHaveBeenCalledWith('CorpseAlly');
        expect(props.onResolved).toHaveBeenCalledWith(expect.objectContaining({
            type: 'automation_info',
            description: 'Returns to life with 31 HP. Expended 5 Focus Points.',
        }));
        // The committed face keeps the dialog's accessible name: its h3 rides
        // the shell's titleId (mutually exclusive with the picker's title — no
        // duplicate id), so the dialog is never name-orphaned mid-dispatch.
        expect(screen.getByRole('dialog', { name: 'Hand of Ultimate Mercy' })).toBeInTheDocument();
    });

    it('a commit refusal stays inline and inert — the note shows, nothing dismisses or resolves', async () => {
        const props = makeProps({ confirmResurrect: vi.fn().mockResolvedValue({ refusal: 'CorpseAlly is not at 0 Hit Points.' }) });
        render(<HandOfUltimateMercyModal {...props} />);

        selectCorpse();
        fireEvent.click(confirmButton());

        await waitFor(() => {
            expect(screen.getByText('CorpseAlly is not at 0 Hit Points.')).toHaveClass('healing-restriction-note');
        });
        // A refusal is NOT a dismiss and NOT a resolve — the picker's world
        // stays intact (latch release + retry face: the double-press file).
        expect(props.onResolved).not.toHaveBeenCalled();
        expect(props.onClose).not.toHaveBeenCalled();
    });
});
