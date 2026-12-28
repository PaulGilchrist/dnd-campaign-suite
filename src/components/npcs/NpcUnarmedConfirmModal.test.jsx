// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:03:07
// Lane: NpcUnarmedConfirmModal — the copy layer for the campaign-NPC unarmed
// join-confirm (backlog 2026-11-17 EG, replaces the INVERTED native
// window.confirm retired from npcCombatService). OWNED here: the null-when-idle
// mount contract, the honest situation copy (no weapons/attacks + Unarmed
// Strike outcome, with a regression guard that the inverted native sentence
// never resurfaces), the explicit `Add anyway` / `Cancel` button labels, the
// consumer's 'No Weapons or Attacks' title derivation, and the
// onCancel/onConfirm pass-through wiring. The shared DeleteConfirmModal tier —
// a11y wiring, modal-shell chrome, Escape/backdrop dismissal — is owned by
// common/DeleteConfirmModal.test.jsx (same convention as
// initiative/FriendlyFireConfirmModal.test.jsx). Service refusal + addUnarmed
// join bytes → npcCombatService.test.js; host wiring (row + save-and-add +
// quick action) → NPCs.test.jsx + Sessions.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import NpcUnarmedConfirmModal from './NpcUnarmedConfirmModal.jsx';

const renderModal = (pending, onCancel = vi.fn(), onConfirm = vi.fn()) => {
    render(
        <NpcUnarmedConfirmModal pending={pending} onCancel={onCancel} onConfirm={onConfirm} />
    );
    return { onCancel, onConfirm };
};

const PENDING = { name: 'Goblin' };

describe('NpcUnarmedConfirmModal', () => {
    it('renders nothing while no unarmed join is armed', () => {
        const { container } = render(
            <NpcUnarmedConfirmModal pending={null} onCancel={vi.fn()} onConfirm={vi.fn()} />
        );
        expect(container.innerHTML).toBe('');
    });

    it('states the situation honestly on the labelled dialog with explicit Add anyway / Cancel buttons — no inverted sentence', () => {
        renderModal(PENDING);
        // The accessible-name query only resolves via aria-labelledby wiring to
        // the 'No Weapons or Attacks' heading — pins the title derivation for
        // this consumer.
        expect(screen.getByRole('dialog', { name: 'No Weapons or Attacks' })).toBeInTheDocument();
        expect(screen.getByText(
            'Goblin has no weapons or attacks. If you add them to Initiative now, they will fight with an Unarmed Strike.'
        )).toBeInTheDocument();
        // The retired native confirm was INVERTED (told the GM to pick its
        // Cancel button to proceed) — this sentence must never resurface.
        expect(screen.queryByText(/choose cancel/i)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel', exact: true })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Add anyway', exact: true })).toBeInTheDocument();
    });

    it('routes Cancel/Add anyway clicks to the parent handlers', () => {
        const { onCancel, onConfirm } = renderModal(PENDING);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel', exact: true }));
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Add anyway', exact: true }));
        expect(onConfirm).toHaveBeenCalledTimes(1);
    });
});
