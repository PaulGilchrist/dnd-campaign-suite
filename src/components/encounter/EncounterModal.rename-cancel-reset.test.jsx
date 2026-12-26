// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/* Lane — transient state resets on the close→reopen lane
 * (bug-encounter-modal-rename-target-sticky: the Load-mode pen sets modal-local
 * renameTarget while the parent's mode prop stays 'load', and only a SUCCESSFUL
 * rename cleared it. Because the modal hides without unmounting
 * (`if (!isOpen) return null` keeps the instance — and its state — alive),
 * a cancelled rename stranded the target: the next toolbar Load reopened
 * straight into the Rename Encounter form with the load list unreachable until
 * a page reload). The fix clears renameTarget/newName/error in the !isOpen
 * branch of the dismissal effect; rerender() preserves component state across
 * isOpen flips, so it drives the exact prod hide-not-unmount lane.
 *
 * DISMISS SEMANTICS are NOT re-pinned here: Escape/×/backdrop all fire the same
 * onClose prop with zero action dispatch — escape-backdrop-close.test.jsx owns
 * that ×-parity for every lane (incl. "Escape from the rename sub-form never
 * dispatches a rename"), so one dismiss lane suffices to exercise the single
 * reset effect below. This file owns ONLY the post-dismiss RESET, driven from
 * the one story that leaves the MOST transient state behind — a FAILED rename
 * (stranded target + typed name + inline error) cancelled by Escape, then
 * reopened: the reopen must show the fresh load list with neither the rename
 * form nor the stale error. Keystroke error-clearing stays in
 * error-clears-on-change.test.jsx; the success dispatch in rename-flow. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const mockOnClose = vi.fn();
const mockOnSave = vi.fn(() => Promise.resolve());
const mockOnLoad = vi.fn();
const mockOnDelete = vi.fn(() => Promise.resolve());
const mockOnRename = vi.fn(() => Promise.resolve());

const createProps = (overrides = {}) => ({
    isOpen: true,
    onClose: mockOnClose,
    mode: 'load',
    onSave: mockOnSave,
    onLoad: mockOnLoad,
    onDelete: mockOnDelete,
    onRename: mockOnRename,
    encounters: [
        { name: 'goblin-ambush', savedAt: '2024-01-01T00:00:00Z' },
        { name: 'dragon-lair', savedAt: '2024-01-02T00:00:00Z' },
    ],
    loading: false,
    ...overrides,
});

describe('EncounterModal — a cancelled rename leaves no transient state on the next open', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('failed rename → Escape cancel → reopen renders the fresh load list: no stranded rename form, no stale error', async () => {
        mockOnRename.mockRejectedValueOnce(new Error('An encounter with this name already exists'));
        const { rerender } = render(<EncounterModal {...createProps()} />);

        // Pen on a load-list row opens the seeded rename form (production lane).
        fireEvent.click(screen.getByRole('button', { name: 'Rename "goblin-ambush"' }));
        expect(screen.getByRole('heading', { name: 'Rename Encounter' })).toBeInTheDocument();
        expect(screen.getByLabelText('New Name')).toHaveValue('goblin-ambush');

        // The failing submit leaves the inline error and holds the modal open for retry.
        fireEvent.change(screen.getByLabelText('New Name'), { target: { value: 'dragon-lair' } });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
        });
        expect(screen.getByText('An encounter with this name already exists')).toBeInTheDocument();
        expect(mockOnClose).not.toHaveBeenCalled();

        // Escape cancels; the parent hides the modal but the instance survives (prod).
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(mockOnClose).toHaveBeenCalledTimes(1);
        expect(mockOnRename).toHaveBeenCalledTimes(1); // the failed submit was the only dispatch
        rerender(<EncounterModal {...createProps({ isOpen: false })} />);

        // Reopened in Load mode: the list is back, the stranded rename form and the
        // stale error are both gone (pre-fix: straight back into Rename Encounter).
        rerender(<EncounterModal {...createProps()} />);
        expect(screen.getByRole('heading', { name: 'Load Encounter' })).toBeInTheDocument();
        expect(screen.queryByRole('heading', { name: 'Rename Encounter' })).not.toBeInTheDocument();
        expect(screen.queryByLabelText('New Name')).not.toBeInTheDocument();
        expect(screen.queryByText('An encounter with this name already exists')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Load "goblin-ambush"' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Load "dragon-lair"' })).toBeInTheDocument();
    });
});