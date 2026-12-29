// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:43:32
// Lane: SpellOverlayConfirmModal — the descriptor→copy seam for the spell
// overlay destructive lanes (backlog 2026-11-01 BA, replaces the retired
// native confirms in useSpellOverlay). OWNED here: the verbatim copy both
// lanes show (`Remove this <Shape> overlay?` and `Clear all N spell
// overlay(s)? This removes overlays placed by everyone.` — count-noun gate
// included), the heading/confirm-label derivation per kind, the
// null-when-idle mount contract, and the onCancel/onConfirm pass-through
// (proven by clicking each derived button, including the clear lane's
// "Yes, Clear All" confirm routing no sibling test clicks). The a11y tier
// of the underlying dialog → common/DeleteConfirmModal.test.jsx; descriptor
// arming + the generic 'spell' fallback label → hooks/useSpellOverlay.test.js;
// Map mount → Map.spell-overlay-confirm.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import SpellOverlayConfirmModal from './SpellOverlayConfirmModal.jsx';

const renderModal = (pending, onCancel = vi.fn(), onConfirm = vi.fn()) => {
    render(
        <SpellOverlayConfirmModal pending={pending} onCancel={onCancel} onConfirm={onConfirm} />
    );
    return { onCancel, onConfirm };
};

describe('SpellOverlayConfirmModal', () => {
    it('renders nothing while no overlay action is armed', () => {
        const { container } = render(
            <SpellOverlayConfirmModal pending={null} onCancel={vi.fn()} onConfirm={vi.fn()} />
        );
        expect(container.innerHTML).toBe('');
    });

    it('remove descriptor → "Remove Overlay" dialog naming the shape, buttons routed to the parent handlers', () => {
        const { onCancel, onConfirm } = renderModal({ kind: 'remove', label: 'Sphere', confirm: vi.fn() });
        const dialog = screen.getByRole('dialog', { name: 'Remove Overlay' });
        expect(dialog).toHaveTextContent('Remove this Sphere overlay?');
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Remove' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('clear descriptor → "Clear All Overlays" dialog naming the count and the everyone-scope, buttons routed to the parent handlers', () => {
        const { onCancel, onConfirm } = renderModal({ kind: 'clear', count: 2, confirm: vi.fn() });
        const dialog = screen.getByRole('dialog', { name: 'Clear All Overlays' });
        expect(dialog).toHaveTextContent(
            'Clear all 2 spell overlays? This removes overlays placed by everyone.'
        );
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Clear All' }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
        expect(onCancel).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('count-noun gate: exactly 1 reads singular', () => {
        renderModal({ kind: 'clear', count: 1, confirm: vi.fn() });
        expect(screen.getByRole('dialog')).toHaveTextContent(
            'Clear all 1 spell overlay? This removes overlays placed by everyone.'
        );
    });
});
