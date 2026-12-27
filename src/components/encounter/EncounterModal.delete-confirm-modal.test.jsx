// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:00:18
/* Lane — pool-row DELETE on the shared DeleteConfirmModal a11y tier (QA backlog
 * 2026-11-24: the Load-picker row trash retired its native window.confirm, which
 * blocked the whole automation lane until handled and gave the destructive action
 * no initial-focus-safe default). The row trash now opens the same role="dialog"
 * confirm every sibling destructive lane rides (MapsManager's DeleteMapModal is
 * the mirrored pattern).
 * OWNED HERE (2026-12-27 improve-and-trim: 8 tests → 4 definitions — the four
 * dismiss faces consolidated into ONE parameterized zero-write test): the leaf
 * wiring — trash opens the dialog (never a native prompt), the dialog names the
 * encounter (display case), initial focus lands on Cancel, EVERY dismiss face
 * (Escape from the focused Cancel, Escape at document, Cancel, backdrop) closes
 * ZERO-WRITE (Load overlay and row intact, no onDelete, no onClose), confirming
 * dispatches onDelete with the RAW name and closes on success (SOLE owner of
 * delete close-on-success), and the dialog rides as a fragment SIBLING of
 * .ct-modal-overlay so its own backdrop never closes the Load picker underneath.
 * NOT here (sibling-owned — do NOT re-add): the shared dialog's internals —
 * aria-modal/labelledby plumbing, Tab trap, generic Cancel/backdrop wiring —
 * common/DeleteConfirmModal.test.jsx (the leaf's former aria-modal +
 * shell-overlay assertions were constant-attribute duplicates of it); the
 * no-dialog Escape ×-parity close of the Load overlay —
 * EncounterModal.escape-backdrop-close.test.jsx (this file's former
 * "×-parity preserved" test was a strictly weaker duplicate of its parameterized
 * Escape face); failed-delete error copy — EncounterModal.delete-close.test.jsx;
 * full-stack single-confirm + raw dispatch + Cancel re-arm —
 * EncounterBuilder.delete-confirmation.test.jsx. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const mockOnClose = vi.fn();
const mockOnDelete = vi.fn(() => Promise.resolve());

// Controlled host: closing the Load overlay requires onClose, so the
// dialog-only dismissals below are proven zero-write by the overlay SURVIVING.
function Host() {
    const [isOpen, setIsOpen] = useState(true);
    return (
        <EncounterModal
            isOpen={isOpen}
            onClose={() => {
                mockOnClose();
                setIsOpen(false);
            }}
            mode="load"
            onSave={vi.fn(() => Promise.resolve())}
            onLoad={vi.fn()}
            onDelete={mockOnDelete}
            onRename={vi.fn(() => Promise.resolve())}
            encounters={[
                { name: 'test-encounter', effectiveXP: 100 },
                { name: 'dragon-lair', effectiveXP: 1500 },
            ]}
            loading={false}
        />
    );
}

const dialogShellOverlay = () => document.querySelector('.modal-shell-overlay');

// A native confirm that FIRES during these lanes is a regression — make it loud.
function forbidNativeConfirm() {
    return vi.spyOn(window, 'confirm').mockImplementation(() => {
        throw new Error('native window.confirm fired on the pool-delete path');
    });
}

function openDeleteDialog() {
    const utils = render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete "test-encounter"' }));
    return utils;
}

describe('EncounterModal — pool-row delete rides the shared DeleteConfirmModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockOnDelete.mockImplementation(() => Promise.resolve());
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('the trash opens the shared dialog naming the encounter in display case — zero native confirm', () => {
        const confirmSpy = forbidNativeConfirm();
        openDeleteDialog();

        // The accessible-name query only resolves through the labelled heading;
        // the shared shell's aria-modal/labelledby wiring itself is constant for
        // every consumer and owned by common/DeleteConfirmModal.test.jsx.
        const dialog = screen.getByRole('dialog', { name: 'Delete Encounter' });
        // Display-cased name in the confirm copy (the RAW name lives in the payload).
        expect(dialog).toHaveTextContent('Test Encounter');
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    it('initial focus lands on Cancel (the non-destructive default)', () => {
        openDeleteDialog();
        expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    });

    // One behavioral law, four trigger faces — every dismiss path must be a
    // ZERO-WRITE close: dialog gone, Load overlay + row intact, no onDelete,
    // no onClose. The two Escape faces exercise EncounterModal's document-
    // CAPTURE guard that consumes the keystroke for the dialog only (live-proved
    // 2026-11-24: a plain bubbling listener let one keystroke — after React's
    // synchronous discrete flush re-attached the closed-state handler mid-
    // dispatch — close dialog AND overlay together; the focus-stranded
    // document-targeted face is the live Playwright repro). Cancel and backdrop
    // ride the shared dialog's own onCancel wiring.
    it.each([
        {
            lane: 'Escape with focus on Cancel (the real lane)',
            dismiss: () => fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Escape' }),
        },
        {
            lane: 'Escape dispatched at document (focus-stranded face, the live Playwright repro)',
            dismiss: () => fireEvent.keyDown(document, { key: 'Escape' }),
        },
        {
            lane: 'the Cancel button',
            dismiss: () => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })),
        },
        {
            lane: 'a pure backdrop click on the dialog shell (never reaching the Load overlay underneath)',
            dismiss: () => fireEvent.click(dialogShellOverlay()),
        },
    ])('$lane closes the confirm zero-write — Load overlay and row intact', ({ dismiss }) => {
        const { container } = openDeleteDialog();

        dismiss();

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mockOnDelete).not.toHaveBeenCalled();
        expect(mockOnClose).not.toHaveBeenCalled();
        expect(container.querySelector('.ct-modal-overlay')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Delete "test-encounter"' })).toBeInTheDocument();
    });

    it('confirming dispatches onDelete with the RAW name once and unmounts both dialog and Load overlay', async () => {
        const confirmSpy = forbidNativeConfirm();
        const { container } = openDeleteDialog();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Yes, Delete Permanently/i }));
        });

        expect(mockOnDelete).toHaveBeenCalledTimes(1);
        expect(mockOnDelete).toHaveBeenCalledWith('test-encounter');
        expect(confirmSpy).not.toHaveBeenCalled();
        expect(dialogShellOverlay()).not.toBeInTheDocument();
        // Close-on-success (d4da4ebc1): the Load modal closes with the dialog —
        // this file is the SOLE owner of that close (per delete-close's header).
        expect(container.querySelector('.ct-modal-overlay')).not.toBeInTheDocument();
    });
});