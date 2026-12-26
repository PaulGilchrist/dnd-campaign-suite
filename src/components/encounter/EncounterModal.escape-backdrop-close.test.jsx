// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* Lane — overlay dismissal for the Save/Load EncounterModal (2026-11-02 BF
 * backlog: the full-screen z-1000 .ct-modal-overlay swallowed EVERY click
 * incl. sidebar nav and ignored Escape until × was clicked). Escape and a
 * pure backdrop click are both pure onClose — ×-parity: zero action dispatch
 * (no save/load/delete/rename), and the controlled Host proves the overlay's
 * UNMOUNT (the z-1000 interceptor leaving the DOM), not just a spy call. The
 * keydown lane is Escape-ONLY (any other key is inert) and the document
 * listener DETACHES on close — a late Escape never re-fires onClose. The
 * rename sub-form is an inline panel swap (not a dialog): Escape closes the
 * WHOLE modal from it with no rename dispatch (the close→reopen state reset
 * stays in rename-cancel-reset, whose header delegates the dismiss semantics
 * here). Owned by siblings, never re-pinned here: in-panel click inertness
 * (.ct-modal guard) — kit-chrome.test.jsx; the nested delete gate's
 * Escape precedence (dialog answers only, zero-write) —
 * EncounterModal.delete-confirm-modal.test.jsx; load/save/delete/rename
 * action lanes — EncounterModal.test.jsx + delete-close/rename-flow siblings. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const mockOnClose = vi.fn();
const mockOnSave = vi.fn(() => Promise.resolve());
const mockOnLoad = vi.fn();
const mockOnDelete = vi.fn(() => Promise.resolve());
const mockOnRename = vi.fn(() => Promise.resolve());

// Controlled host: the overlay leaves the DOM only when the modal fires onClose.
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
            onSave={mockOnSave}
            onLoad={mockOnLoad}
            onDelete={mockOnDelete}
            onRename={mockOnRename}
            encounters={[
                { name: 'goblin-ambush', effectiveXP: 100 },
                { name: 'dragon-lair', effectiveXP: 1500 },
            ]}
            loading={false}
        />
    );
}

const overlay = () => document.querySelector('.ct-modal-overlay');

describe('EncounterModal — Escape and backdrop close the overlay (×-parity)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    // One execution path, two dismiss faces: both must be pure onClose —
    // zero action dispatch, and the overlay must actually leave the DOM.
    it.each([
        { lane: 'the Escape key', trigger: () => fireEvent.keyDown(document, { key: 'Escape' }) },
        { lane: 'a backdrop click', trigger: () => fireEvent.click(overlay()) },
    ])('$lane closes the open Load modal — onClose once, overlay unmounts, zero action dispatch', ({ trigger }) => {
        render(<Host />);
        expect(overlay()).toBeInTheDocument();

        trigger();

        expect(mockOnClose).toHaveBeenCalledTimes(1);
        expect(overlay()).not.toBeInTheDocument();
        expect(mockOnSave).not.toHaveBeenCalled();
        expect(mockOnLoad).not.toHaveBeenCalled();
        expect(mockOnDelete).not.toHaveBeenCalled();
        expect(mockOnRename).not.toHaveBeenCalled();
    });

    it('non-Escape keys are inert', () => {
        render(<Host />);

        fireEvent.keyDown(document, { key: 'a' });
        fireEvent.keyDown(document, { key: 'Enter' });

        expect(mockOnClose).not.toHaveBeenCalled();
        expect(overlay()).toBeInTheDocument();
    });

    it('Escape still closes the WHOLE modal from the inline rename sub-form (×-parity: no rename dispatch)', () => {
        render(<Host />);
        fireEvent.click(screen.getByRole('button', { name: 'Rename "goblin-ambush"' }));
        expect(screen.getByLabelText('New Name')).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(mockOnClose).toHaveBeenCalledTimes(1);
        expect(overlay()).not.toBeInTheDocument();
        expect(mockOnRename).not.toHaveBeenCalled();
    });

    it('the keydown listener detaches on close — a late Escape never re-fires onClose', () => {
        render(<Host />);
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(mockOnClose).toHaveBeenCalledTimes(1);
        expect(overlay()).not.toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });

        expect(mockOnClose).toHaveBeenCalledTimes(1);
    });
});