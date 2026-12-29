// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:16:34
// Lane: DeleteConfirmModal — the shared in-app named-delete dialog extracted
// VERBATIM from MapsManager's Delete-map modal (backlog 2026-11-01 AZ2 improve
// "two delete-confirm idioms"). OWNED here: the a11y tier every named-delete
// lane inherits — role="dialog" + aria-modal + labelled heading, initial focus
// inside (Cancel), the two-way Tab trap, the Cancel/confirm callbacks, and the
// neutral modal-shell chrome family (incl. the maps-manager style-bleed
// absence guard below, which every consumer of the dialog inherits).
// MapsManager-side behavior through this dialog stays pinned by
// MapsManager.delete-a11y.test.jsx; map-lane copy + write semantics are pinned
// by DeleteFromMapModal.test.jsx and PlacedItems.delete.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import DeleteConfirmModal from './DeleteConfirmModal.jsx';

const renderModal = (overrides = {}) => render(
    <DeleteConfirmModal
        titleId="titled-dialog"
        title="Delete Thing"
        confirmLabel="Yes, Delete"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
        {...overrides}
    >
        Delete &quot;<strong>Widget</strong>&quot; for good?
    </DeleteConfirmModal>
);

describe('DeleteConfirmModal', () => {
    it('exposes a labelled modal dialog with the named copy and both actions', () => {
        renderModal();
        // The accessible-name query only resolves if aria-labelledby points at
        // the heading carrying the title text — that wiring is the assertion.
        const dialog = screen.getByRole('dialog', { name: 'Delete Thing' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveAttribute('aria-labelledby', 'titled-dialog');
        expect(dialog).toHaveTextContent('Delete "Widget" for good?');
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Yes, Delete' })).toBeInTheDocument();
    });

    // Style-bleed guard (batch #494 COVERAGE GAP — the shared shell owns it for
    // the WHOLE family at once, strictly stronger than per-consumer copies):
    // the modal-shell chrome was copied VERBATIM from MapsManager's
    // `.maps-manager-modal*` CSS, but the neutral shell must NEVER re-adopt a
    // maps-manager class name. Every consumer of this dialog (maps delete,
    // campaign delete, NPC join, friendly fire, upload notices) inherits this
    // absence pin — which is what makes FriendlyFireConfirmModal.test.jsx's
    // header claim ("the maps-manager style-bleed guard … owned by the shared
    // shell at common/DeleteConfirmModal.test.jsx") honest.
    it('renders the neutral shared modal-shell chrome — no maps-manager-* class anywhere in the subtree', () => {
        renderModal();
        const overlay = document.querySelector('.modal-shell-overlay');
        const panel = document.querySelector('.modal-shell');
        expect(overlay).toBeInTheDocument();
        expect(panel).toBeInTheDocument();
        expect(overlay).toContainElement(panel);
        expect(panel.querySelector('.modal-shell-actions')).toBeInTheDocument();
        const offenders = [overlay, ...overlay.querySelectorAll('*')]
            .flatMap(el => [...el.classList])
            .filter(cls => cls.startsWith('maps-manager'));
        expect(offenders).toEqual([]);
    });

    it('moves focus into the dialog on open and traps Tab at both ends', () => {
        renderModal();
        const cancel = screen.getByRole('button', { name: 'Cancel' });
        const confirm = screen.getByRole('button', { name: 'Yes, Delete' });

        expect(cancel).toHaveFocus(); // initial focus lands inside the dialog

        confirm.focus();
        fireEvent.keyDown(confirm, { key: 'Tab' });
        expect(cancel).toHaveFocus(); // forward Tab from the last wraps to the first

        fireEvent.keyDown(cancel, { key: 'Tab', shiftKey: true });
        expect(confirm).toHaveFocus(); // shift+Tab from the first wraps to the last
    });

    // Backlog 2026-11-13 AD: WAI-ARIA modal-dismiss parity inherited by EVERY
    // consumer of the family — Escape and a pure backdrop click route to the
    // inert onCancel; clicks inside the panel and drags that STARTED there
    // never dismiss; the Tab trap and both buttons keep the faces pinned above.
    it('Escape routes to onCancel without touching onConfirm', () => {
        const onCancel = vi.fn();
        const onConfirm = vi.fn();
        renderModal({ onCancel, onConfirm });

        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('a direct backdrop click (mousedown + click on the overlay) routes to onCancel', () => {
        const onCancel = vi.fn();
        const onConfirm = vi.fn();
        renderModal({ onCancel, onConfirm });
        const overlay = document.querySelector('.modal-shell-overlay');

        fireEvent.mouseDown(overlay);
        fireEvent.click(overlay);
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('clicks inside the dialog panel never dismiss', () => {
        const onCancel = vi.fn();
        renderModal({ onCancel });
        const panel = document.querySelector('.modal-shell');

        // bubbling click from the heading / body copy / panel itself
        fireEvent.click(screen.getByRole('heading', { name: 'Delete Thing' }));
        fireEvent.click(panel.querySelector('p'));
        fireEvent.click(panel);
        expect(onCancel).not.toHaveBeenCalled();
    });

    it('a drag that starts inside the panel and ends on the backdrop does not dismiss', () => {
        const onCancel = vi.fn();
        renderModal({ onCancel });
        const overlay = document.querySelector('.modal-shell-overlay');
        const panel = document.querySelector('.modal-shell');

        // e.g. text selected in the body, mouseup released over the backdrop:
        // the click lands on the overlay but the mousedown was inside.
        fireEvent.mouseDown(panel.querySelector('p'));
        fireEvent.click(overlay);
        expect(onCancel).not.toHaveBeenCalled();

        // and the guard resets: the next pure backdrop click still dismisses
        fireEvent.mouseDown(overlay);
        fireEvent.click(overlay);
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    // Sanctioned extension (backlog 2026-11-04 CO, campaign-delete lane):
    // an optional typed-name gate rendered INSIDE the dialog, above the
    // action row, plus inline role="alert" copy that keeps the dialog open.
    // Consumers that omit both props keep the tier above byte-identical.
    // The optional placeholder echo (backlog 2026-11-18 LA — only the
    // campaign-delete host supplies it) is the second face of the same prop.
    it('arms an optional typed-name gate: value, initial focus, onChange, optional placeholder', () => {
        const onChange = vi.fn();
        const typedConfirm = { label: 'Type the exact name:', value: 'draft', onChange };
        const { rerender } = renderModal({ typedConfirm });
        const input = screen.getByLabelText('Type the exact name:');
        expect(input).toHaveValue('draft');
        expect(input).toHaveFocus(); // first focusable element in the dialog
        // No placeholder supplied → the attribute stays absent, so every
        // consumer that omits it renders byte-identical to the original tier.
        expect(input).not.toHaveAttribute('placeholder');
        fireEvent.change(input, { target: { value: 'typed' } });
        expect(onChange).toHaveBeenCalledWith('typed');

        // The campaign-delete host echoes the exact name as a placeholder.
        rerender(
            <DeleteConfirmModal
                titleId="titled-dialog"
                title="Delete Thing"
                confirmLabel="Yes, Delete"
                onCancel={vi.fn()}
                onConfirm={vi.fn()}
                typedConfirm={{ ...typedConfirm, placeholder: 'Widget' }}
            >
                Delete &quot;<strong>Widget</strong>&quot; for good?
            </DeleteConfirmModal>
        );
        expect(screen.getByLabelText('Type the exact name:')).toHaveAttribute('placeholder', 'Widget');
    });

    it('surfaces an inline role="alert" error without altering the action row', () => {
        const onConfirm = vi.fn();
        renderModal({
            typedConfirm: { label: 'Type the exact name:', value: 'wrong', onChange: vi.fn() },
            error: 'Campaign name did not match. Deletion cancelled.',
            onConfirm
        });
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Campaign name did not match. Deletion cancelled.'
        );
        // The error keeps the dialog open with its buttons live — the host
        // owns the close; the modal only surfaces the copy inline and never
        // intercepts the action lane.
        const confirm = screen.getByRole('button', { name: 'Yes, Delete' });
        expect(confirm).toBeEnabled();
        fireEvent.click(confirm);
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    it('routes Cancel and Confirm to their callbacks without invoking window.confirm', () => {
        const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        const onCancel = vi.fn();
        const onConfirm = vi.fn();
        renderModal({ onCancel, onConfirm });

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(confirmSpy).not.toHaveBeenCalled();
        confirmSpy.mockRestore();
    });

    // Optional confirmDisabled (owner decision 2026-11-11, campaign-delete
    // lane flip): hosts gate the destructive button themselves; the dialog
    // renders it natively disabled and the focus trap routes around it.
    // Consumers that omit the prop keep the enabled face pinned above.
    it('renders the confirm disabled when confirmDisabled is set, and the Tab trap skips it', () => {
        const onConfirm = vi.fn();
        renderModal({ confirmDisabled: true, onConfirm });
        const cancel = screen.getByRole('button', { name: 'Cancel' });
        const confirm = screen.getByRole('button', { name: 'Yes, Delete' });

        expect(confirm).toBeDisabled();
        expect(cancel).toHaveFocus(); // initial focus skips the disabled button

        fireEvent.keyDown(cancel, { key: 'Tab' });
        expect(cancel).toHaveFocus(); // only one focusable element — trap wraps

        fireEvent.click(confirm); // React suppresses onClick while disabled
        expect(onConfirm).not.toHaveBeenCalled();
    });

    // Optional hideCancel (improve 2026-12-07 run BR, upload-notice faces):
    // single-CTA notices must not imply an undo — NO Cancel button exists in
    // the DOM at all. onCancel still owns the Escape/backdrop dismiss lanes,
    // and initial focus moves to the lone confirm button. Consumers that
    // omit the prop keep the two-button row (every face above re-pins that).
    it('hideCancel renders a single-button notice: confirm closes, dismiss lanes intact', () => {
        const onCancel = vi.fn();
        const onConfirm = vi.fn();
        const { container } = renderModal({ hideCancel: true, onCancel, onConfirm });

        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
        const buttons = container.querySelectorAll('.modal-shell-actions button');
        expect(buttons).toHaveLength(1);
        const confirm = screen.getByRole('button', { name: 'Yes, Delete' });
        expect(confirm).toBeEnabled();
        expect(confirm).toHaveFocus(); // initial focus lands on the lone button

        // With no Cancel to fall back on, Escape and a pure backdrop click are
        // the ONLY way out — a single-CTA notice must never trap the table open.
        fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
        expect(onCancel).toHaveBeenCalledTimes(1);
        const overlay = document.querySelector('.modal-shell-overlay');
        fireEvent.mouseDown(overlay);
        fireEvent.click(overlay);
        expect(onCancel).toHaveBeenCalledTimes(2);
        expect(onConfirm).not.toHaveBeenCalled();

        // Confirm still closes.
        fireEvent.click(confirm);
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });
});
