// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/* Lane — disabled-row-actions-while-loading gate in the Load modal
 * (QA 2026-10-24 night backlog: a synthetic pen click landing on a
 * just-reloaded row list could silently close the modal — the click hit a
 * stale node in the reload window and the queued onClose swallowed the
 * effect with zero feedback). EncounterModal renders the row list DURING
 * a refresh with every row action `disabled`, and re-enables them the
 * moment loading clears; "Loading..." still owns the zero-rows case.
 * Hook side (useEncounterManagement.loadEncounterList / openLoadModal) is
 * pinned in ../../hooks/management/useEncounterManagement.test.js.
 * Owned here: disabled state during loading, click-absence during loading
 * (the behavioral proof the disabled attribute absorbs both synthetic and
 * trusted clicks), re-enable + working Load after the load resolves
 * (raw-payload dispatch — SOLE owner per EncounterModal.test.jsx lane
 * header), the loading placeholder face for zero rows, and the
 * delete-commit reload-window interleave.
 * NOT re-pinned here (2026-12-12 improve-and-trim — siblings own these):
 *   Print-button disabled during loading — EncounterModal.print-sheet;
 *   delete dialog naming/copy, Cancel/Escape/backdrop zero-write, raw
 *     payload, no-native-confirm — EncounterModal.delete-confirm-modal;
 *   pen seed-open of the rename form — EncounterModal.test.jsx +
 *     rename-flow;
 *   save/delete/rename close-on-success — name-gate / delete-confirm-modal /
 *     rename-flow. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import EncounterModal from './EncounterModal.jsx';

vi.mock('../common/MarkdownPreview.jsx', () => ({
    default: ({ text }) => <div data-testid="markdown-preview">{text}</div>,
}));

const mockOnClose = vi.fn();
const mockOnLoad = vi.fn();
const mockOnDelete = vi.fn(() => Promise.resolve());
const mockOnRename = vi.fn(() => Promise.resolve());

const encounters = [
    { name: 'goblin-ambush', effectiveXP: 100 },
    { name: 'dragon-lair', effectiveXP: 1500 },
];

const createProps = (overrides = {}) => ({
    isOpen: true,
    onClose: mockOnClose,
    mode: 'load',
    onSave: vi.fn(() => Promise.resolve()),
    onLoad: mockOnLoad,
    onDelete: mockOnDelete,
    onRename: mockOnRename,
    encounters,
    loading: false,
    ...overrides,
});

// Every row action button across the list — Load + Rename + Delete per row
// (Print's loading-disable lives in the print-sheet sibling).
const rowActionButtons = () =>
    encounters.flatMap((enc) => [
        screen.getByRole('button', { name: `Load "${enc.name}"` }),
        screen.getByRole('button', { name: `Rename "${enc.name}"` }),
        screen.getByRole('button', { name: `Delete "${enc.name}"` }),
    ]);

describe('EncounterModal — row actions are disabled while the load list is loading', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // The reload-window test swaps in a pending promise; reset so test
        // ordering can never leak it into the next run.
        mockOnDelete.mockImplementation(() => Promise.resolve());
    });

    it('renders the rows during a refresh with ALL row actions disabled', () => {
        render(<EncounterModal {...createProps({ loading: true })} />);
        expect(screen.getByRole('heading', { name: 'Load Encounter' })).toBeInTheDocument();
        const buttons = rowActionButtons();
        expect(buttons).toHaveLength(6);
        buttons.forEach((btn) => expect(btn).toBeDisabled());
    });

    it('clicks inside the loading window dispatch NOTHING and cannot close the modal', () => {
        const { container } = render(<EncounterModal {...createProps({ loading: true })} />);

        fireEvent.click(screen.getByRole('button', { name: 'Load "goblin-ambush"' }));
        fireEvent.click(screen.getByRole('button', { name: 'Rename "goblin-ambush"' }));
        fireEvent.click(screen.getByRole('button', { name: 'Delete "dragon-lair"' }));

        expect(mockOnLoad).not.toHaveBeenCalled();
        expect(mockOnDelete).not.toHaveBeenCalled();
        expect(mockOnRename).not.toHaveBeenCalled();
        // No rename form and no delete dialog opened from the absorbed clicks…
        expect(screen.getByRole('heading', { name: 'Load Encounter' })).toBeInTheDocument();
        expect(screen.queryByLabelText('New Name')).not.toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        // …and no silent close — the overlay survives every click.
        expect(mockOnClose).not.toHaveBeenCalled();
        expect(container.querySelector('.ct-modal-overlay')).toBeInTheDocument();
    });

    it('the loading placeholder still owns the zero-rows case (no rows to disable)', () => {
        render(<EncounterModal {...createProps({ loading: true, encounters: [] })} />);
        expect(screen.getByText('Loading...')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /^Load / })).not.toBeInTheDocument();
        expect(screen.queryByText('No saved encounters yet.')).not.toBeInTheDocument();
    });

    it('once loading resolves the row actions re-enable and Load dispatches the raw name', () => {
        const { rerender } = render(<EncounterModal {...createProps({ loading: true })} />);
        rowActionButtons().forEach((btn) => expect(btn).toBeDisabled());

        rerender(<EncounterModal {...createProps({ loading: false })} />);
        rowActionButtons().forEach((btn) => expect(btn).not.toBeDisabled());

        // The re-enabled Load action works — raw name payload (sole owner).
        fireEvent.click(screen.getByRole('button', { name: 'Load "goblin-ambush"' }));
        expect(mockOnLoad).toHaveBeenCalledTimes(1);
        expect(mockOnLoad).toHaveBeenCalledWith('goblin-ambush');
    });

    it('a delete committed before the reload window survives the re-render: dialog and rows persist, success closes once', async () => {
        let resolveDelete;
        mockOnDelete.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveDelete = resolve;
                })
        );
        const { container, rerender } = render(<EncounterModal {...createProps({})} />);

        // Commit: parent's onDelete (DELETE + list reload) is pending. The
        // hook's reload sets loading=true — the open dialog and the surviving
        // rows both ride through the re-render, rows now disabled.
        fireEvent.click(screen.getByRole('button', { name: 'Delete "goblin-ambush"' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Yes, Delete Permanently/i }));
        });
        rerender(<EncounterModal {...createProps({ loading: true })} />);
        expect(screen.getByRole('dialog', { name: 'Delete Encounter' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Rename "dragon-lair"' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Delete "dragon-lair"' })).toBeDisabled();

        // Reload resolves → the pending delete still completes: dialog
        // unmounts, onClose fires exactly once. (Uncontrolled host: isOpen
        // stays true, so the Load overlay itself persists.)
        await act(async () => {
            resolveDelete();
        });
        expect(mockOnDelete).toHaveBeenCalledWith('goblin-ambush');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(mockOnClose).toHaveBeenCalledTimes(1);
        expect(container.querySelector('.ct-modal-overlay')).toBeInTheDocument();
    });
});