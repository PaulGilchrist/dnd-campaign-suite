// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-24
/* Lane — name-gate disabled family (2026-11-16 QA backlog convergence onto
 * the NPCs/Quests disabled majority: `disabled={!name.trim()}` on both commit
 * buttons). OWNED HERE: the #encounter-name save-mode gate and the
 * #encounter-rename gate (via the production pen path) track the LIVE name —
 * disabled on blank/whitespace-only, enabled the instant a non-blank name is
 * typed, re-disabled when blanked again — plus the save-mode button-click
 * commit lane (trimmed payload dispatched once, modal closed once).
 * NOT owned here (sibling coverage, verified 2026-12-24): the blank-Enter
 * inline refusal (error copy + no dispatch + modal held) lives in
 * EncounterModal.error-clears-on-change.test.jsx — the identical
 * `!name.trim()` branch for whitespace and empty; the rename click-commit is
 * pinned by EncounterModal.test.jsx (trim + exact payload via Enter, same
 * handler) and EncounterModal.rename-flow.test.jsx (click lane end-to-end
 * through the real hook, closes on success); the zero-monsters toolbar gate
 * lives in EncounterBuilder.empty-save-gate.test.jsx. Modal internals beyond
 * the gate stay in EncounterModal.test.jsx / escape-backdrop-close.test.jsx. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const mockOnClose = vi.fn();
const mockOnSave = vi.fn(() => Promise.resolve());
const mockOnLoad = vi.fn();
const mockOnDelete = vi.fn();
const mockOnRename = vi.fn(() => Promise.resolve());

const createProps = (overrides = {}) => ({
    isOpen: true,
    onClose: mockOnClose,
    mode: 'save',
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

// Production rename entry point: pen on a load-list row seeds the form.
function openRenameViaPen() {
    render(<EncounterModal {...createProps({ mode: 'load' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename "goblin-ambush"' }));
    return screen.getByLabelText('New Name');
}

describe('EncounterModal — name-gate disabled family', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('save-mode Save tracks the live name: disabled on mount, on empty and whitespace-only names; enabled the instant a non-blank name is typed; re-disabled when blanked again', () => {
        render(<EncounterModal {...createProps({ mode: 'save' })} />);
        const input = screen.getByLabelText('Encounter Name');
        const save = screen.getByRole('button', { name: 'Save' });
        expect(save).toBeDisabled();

        fireEvent.change(input, { target: { value: '   ' } });
        expect(save).toBeDisabled();

        fireEvent.change(input, { target: { value: 'Goblin Ambush' } });
        expect(save).toBeEnabled();

        // Back to blank — the gate tracks the live value, whitespace included.
        fireEvent.change(input, { target: { value: ' \t ' } });
        expect(save).toBeDisabled();
    });

    it('pen-seeded rename field keeps Rename enabled; clearing to empty or whitespace disables it; retyping re-enables', () => {
        const input = openRenameViaPen();
        const rename = screen.getByRole('button', { name: 'Rename' });
        expect(input).toHaveValue('goblin-ambush');
        expect(rename).toBeEnabled();

        fireEvent.change(input, { target: { value: '' } });
        expect(rename).toBeDisabled();

        fireEvent.change(input, { target: { value: '   ' } });
        expect(rename).toBeDisabled();

        fireEvent.change(input, { target: { value: 'Goblin Remix' } });
        expect(rename).toBeEnabled();
    });

    it('a non-blank save commit through the enabled button is unchanged: trimmed payload dispatched once, modal closed once', async () => {
        render(<EncounterModal {...createProps({ mode: 'save' })} />);
        const input = screen.getByLabelText('Encounter Name');
        fireEvent.change(input, { target: { value: '  Goblin Ambush  ' } });
        const save = screen.getByRole('button', { name: 'Save' });
        expect(save).toBeEnabled();
        await act(async () => {
            fireEvent.click(save);
        });
        expect(mockOnSave).toHaveBeenCalledTimes(1);
        expect(mockOnSave).toHaveBeenCalledWith('Goblin Ambush');
        expect(mockOnClose).toHaveBeenCalledTimes(1);
    });
});