// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-14
/* Lane — the FAILURE leg of the Load-mode delete. After the 2026-12-12
 * improve-and-trim this file owns ONLY what no sibling pins: a rejected
 * onDelete must close ONLY the confirm dialog — the Load modal stays open
 * showing the leaf-owned .encounter-modal-error (the server's message, or the
 * generic 'Failed to delete encounter' copy when the rejection carries none),
 * never fires onClose, and leaves every row offered (server truth unchanged).
 * The parent chain (EncounterBuilder.handleDeleteEncounter →
 * useEncounterManagement.handleDelete) reloads the list before resolving and
 * rethrows on non-2xx/network error, so a rejection here is a genuine failure.
 * 2026-12-14 pass: delete lane converged onto the single-layer logging canon
 * (c5d784d1f, the rename fingerprint) — the service owns the one console.error
 * (pinned in encountersService.test.js), so this file now ALSO censuses the
 * wrapper silence: a failed delete emits ZERO app console lines through the
 * hook + modal (was THREE: service + hook + modal, two identical prefixes).
 * Every other former test here was a strictly weaker duplicate of a sibling's
 * stronger version — do NOT re-add:
 *   delete close-on-success (raw payload once + dialog/overlay unmount) —
 *     EncounterModal.delete-confirm-modal.test.jsx (now the SOLE owner);
 *   Cancel/Escape/backdrop zero-write dismiss — delete-confirm-modal sibling;
 *   save close-on-success (trimmed payload + onClose once) —
 *     EncounterModal.name-gate.test.jsx;
 *   rename close-on-success + failed-rename inline error + console silence —
 *     EncounterModal.rename-flow.test.jsx (full stack) + rename-cancel-reset.
 * Confirm-text/sorting/single-confirm ownership stays in EncounterModal.test.jsx
 * + EncounterBuilder.delete-confirmation.test.jsx. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const mockOnClose = vi.fn();
const mockOnDelete = vi.fn(() => Promise.resolve());

const createProps = (overrides = {}) => ({
    isOpen: true,
    onClose: mockOnClose,
    mode: 'load',
    onSave: vi.fn(() => Promise.resolve()),
    onLoad: vi.fn(),
    onDelete: mockOnDelete,
    onRename: vi.fn(() => Promise.resolve()),
    encounters: [
        { name: 'goblin-ambush', effectiveXP: 100 },
        { name: 'dragon-lair', effectiveXP: 1500 },
    ],
    loading: false,
    ...overrides,
});

describe('EncounterModal — failed delete keeps the Load modal open with inline error', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockOnDelete.mockImplementation(() => Promise.resolve());
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // The modal's catch renders `err.message || 'Failed to delete encounter'` —
    // both faces of that fallback are user-facing copy, so both are pinned in
    // one parameterized run (same execution path, different rejection face).
    it.each([
        { face: 'server-message rejection', rejection: 'Server said no', copy: 'Server said no' },
        { face: 'message-less rejection', rejection: '', copy: 'Failed to delete encounter' },
    ])('a FAILED delete ($face) closes only the dialog — modal stays open, no onClose, rows intact', async ({ rejection, copy }) => {
        const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mockOnDelete.mockRejectedValueOnce(new Error(rejection));
        const { container } = render(<EncounterModal {...createProps()} />);

        fireEvent.click(screen.getByRole('button', { name: 'Delete "goblin-ambush"' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Yes, Delete Permanently/i }));
        });

        expect(mockOnDelete).toHaveBeenCalledTimes(1);
        expect(mockOnDelete).toHaveBeenCalledWith('goblin-ambush');
        // Dialog dismissed; the Load modal itself NEVER closes — onClose silent.
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mockOnClose).not.toHaveBeenCalled();
        const err = container.querySelector('.encounter-modal-error');
        expect(err).toBeInTheDocument();
        expect(err).toHaveTextContent(copy);
        // Row still offered (server truth unchanged) with the sibling row intact.
        expect(screen.getByRole('button', { name: 'Delete "goblin-ambush"' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Delete "dragon-lair"' })).toBeInTheDocument();
        // Single-layer logging census (mirrors the rename fingerprint in
        // EncounterModal.rename-flow.test.jsx): the service owns the one
        // console.error — neither the hook wrapper nor this modal leaf logs.
        expect(errSpy).not.toHaveBeenCalled();
    });
});