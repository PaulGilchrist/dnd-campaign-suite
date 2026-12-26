// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: ClearCombatConfirmModal — the copy/chrome layer for the Initiative
// "Clear" overlay (backlog 2026-11-08 EK, replaces the retired native
// window.confirm in createCreatureHandlers.handleClear). OWNED here: the
// honest question copy (backlog 2026-11-08 EP → re-honestened by backlog
// 2026-11-18: re-baking bare "+NPC" placeholders on Clear is RETIRED, so the
// body promises the whole board empties — placeholder slots included), the
// null-when-idle mount contract, and the title/confirm-label prop wiring
// onto the shared dialog. NOT owned here (sibling coverage, do not re-pin):
// a11y tier internals, Escape/backdrop dismissal, and Cancel/Confirm
// callback routing → common/DeleteConfirmModal.test.jsx; end-to-end
// open/cancel/confirm faces through the real modal → initiative.test.jsx;
// confirmClear factory body → createCreatureHandlers.test.jsx.
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import ClearCombatConfirmModal from './ClearCombatConfirmModal.jsx';

describe('ClearCombatConfirmModal', () => {
    it('renders nothing while no Clear prompt is armed', () => {
        render(<ClearCombatConfirmModal pending={false} onCancel={vi.fn()} onConfirm={vi.fn()} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('arms the dialog with the title, the honest copy, and the distinct confirm label', () => {
        render(<ClearCombatConfirmModal pending onCancel={vi.fn()} onConfirm={vi.fn()} />);
        // The accessible-name query only resolves if the title prop reaches the
        // dialog's labelled heading — the wrapper's title wiring, at unit level
        // (chrome internals themselves: common/DeleteConfirmModal.test.jsx).
        const dialog = screen.getByRole('dialog', { name: 'Clear Initiative Board' });
        expect(within(dialog).getByText(
            'Clear combat status for all creatures? This resets initiative and removes every monster from the board, bare +NPC placeholder slots included. This action is irreversible.'
        )).toBeInTheDocument();
        // Confirm label differs from the "Clear" trigger button so role queries stay unique.
        expect(screen.getByRole('button', { name: 'Yes, Clear Board' })).toBeInTheDocument();
    });
});
