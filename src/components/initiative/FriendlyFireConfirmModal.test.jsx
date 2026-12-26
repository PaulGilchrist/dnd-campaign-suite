// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: FriendlyFireConfirmModal — the copy/chrome layer for the initiative
// friendly-fire overlay (backlog 2026-11-04 CQ, replaces the retired native
// window.confirm in createCreatureHandlers.handleTargetChange). OWNED here:
// the null-when-idle mount contract, the verbatim question copy (byte-identical
// to the native string it replaced, target name first / ally-list owner second),
// the 'Friendly Fire' heading + 'Yes, Arm Target' label derivation, and the
// onCancel/onConfirm pass-through. The a11y tier, modal-shell chrome (incl. the
// maps-manager style-bleed guard) and the family dismissal convention
// (Escape / pure backdrop click → onCancel) are owned by the shared shell at
// common/DeleteConfirmModal.test.jsx. Handler bridge + arm/log contract →
// createCreatureHandlers.friendly-fire.test.js; container wiring + select revert
// → Initiative.friendly-fire.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import FriendlyFireConfirmModal from './FriendlyFireConfirmModal.jsx';

const renderModal = (pending, onCancel = vi.fn(), onConfirm = vi.fn()) => {
    const { container } = render(
        <FriendlyFireConfirmModal pending={pending} onCancel={onCancel} onConfirm={onConfirm} />
    );
    return { container, onCancel, onConfirm };
};

const PENDING = { creatureName: 'Alice', targetName: 'Bob' };

describe('FriendlyFireConfirmModal', () => {
    it('renders nothing while no ally-target prompt is armed', () => {
        const { container } = renderModal(null);
        expect(container.innerHTML).toBe('');
    });

    it('renders the verbatim retired-native copy on the labelled Friendly Fire dialog with explicit actions', () => {
        renderModal(PENDING);
        // The accessible-name query only resolves via aria-labelledby wiring to
        // the 'Friendly Fire' heading — pins the title derivation for this consumer.
        expect(screen.getByRole('dialog', { name: 'Friendly Fire' })).toBeInTheDocument();
        // Byte-identical to the retired native window.confirm string, with the
        // TARGET first and the ally-list OWNER second (a swap would fail here).
        expect(screen.getByText(
            "Friendly fire: Bob is on Alice's ally list. Arm them as the target anyway?"
        )).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Yes, Arm Target' })).toBeInTheDocument();
    });

    it('routes Cancel/Confirm clicks to the parent handlers', () => {
        const { onCancel, onConfirm } = renderModal(PENDING);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Arm Target' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });
});
