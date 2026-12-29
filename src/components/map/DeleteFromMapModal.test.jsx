// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:47:17
// Lane: DeleteFromMapModal — the descriptor→copy seam for the indoor map
// editor's named confirm (backlog 2026-11-01 AZ2). OWNED here: the verbatim
// copy both removal lanes show (`Delete "<label>" from the map?` for placed
// item/token rows — the label is the ONE placedItemLabel source, cell-anchored
// forms included — and `Remove "<name>" from the map?` for the player lane),
// the heading/action-verb derivation (`action = descriptor.action || 'Delete'`
// drives the dialog title, the confirm button, and the copy), the
// null-when-idle mount contract, and the Cancel/Confirm callback
// pass-through. A11y tier of the underlying dialog (aria-modal, focus/Tab
// trap, Escape/backdrop) → common/DeleteConfirmModal.test.jsx; end-to-end
// delete wiring → PlacedItems.delete.test.jsx and Map-handlers.test.jsx.
// Old→new (this pass): 5 tests → 3. The Delete-face and unnamed-label tests
// consolidated into ONE parameterized descriptor→copy table (the label is an
// opaque string — no branching on its content — and the player lane differs
// only by descriptor.action), keeping both verb faces; the redundant
// aria-modal re-pin moved out (owned by the shared dialog's own lane).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import DeleteFromMapModal from './DeleteFromMapModal.jsx';

const descriptorCases = [
    {
        name: 'placed-item descriptor (no action) keeps the cell-anchored label and the Delete verbs',
        pending: { label: 'barrel (6,6)', confirm: vi.fn() },
        action: 'Delete'
    },
    {
        name: 'player descriptor rides the SAME dialog with the Remove verb',
        pending: { action: 'Remove', label: 'Thorin', confirm: vi.fn() },
        action: 'Remove'
    }
];

describe('DeleteFromMapModal', () => {
    it('renders nothing while no delete is armed', () => {
        const { container } = render(
            <DeleteFromMapModal pending={null} onCancel={vi.fn()} onConfirm={vi.fn()} />
        );
        expect(container.innerHTML).toBe('');
    });

    it.each(descriptorCases)('$name', ({ pending, action }) => {
        render(
            <DeleteFromMapModal
                pending={pending}
                onCancel={vi.fn()}
                onConfirm={vi.fn()}
            />
        );
        // The accessible-name query only resolves through the shared dialog's
        // aria-labelledby → heading wiring: it pins BOTH the derived title and
        // that this lane delegates to common/DeleteConfirmModal.
        const dialog = screen.getByRole('dialog', { name: `${action} from Map` });
        expect(dialog).toHaveTextContent(`${action} "${pending.label}" from the map?`);
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: `Yes, ${action}` })).toBeInTheDocument();
    });

    it('routes Cancel/Confirm clicks to the parent handlers without crossing over', () => {
        const onCancel = vi.fn();
        const onConfirm = vi.fn();
        render(
            <DeleteFromMapModal
                pending={{ label: 'QA Marta', confirm: vi.fn() }}
                onCancel={onCancel}
                onConfirm={onConfirm}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).toHaveBeenCalledTimes(1); // confirming never re-fires cancel
    });
});