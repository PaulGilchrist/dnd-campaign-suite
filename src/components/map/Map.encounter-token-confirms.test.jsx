// ─── Lane: indoor armed-encounter confirm tier (Map.jsx named export) ───────
// OWNED here — the EncounterTokenConfirmModals host chrome: the START tier's
// unified confirm CTA ("Yes, Start" — byte-identical with the hex
// PlacedEncounterConfirms door and the settlement dock door; encounter-map-
// bindings cosmetic unification, 2026-12-29), the set-delete tier's CTA +
// its "the saved encounter survives" copy, both named-confirm bodies (the
// set-delete names the ACTUAL on-map count), the cancel/confirm callback
// routing (Cancel never fires confirm), and the null-armed guards.
//
// NOT OWNED — cited to owner lanes (do not re-pin here):
//   menu row label + row dispatch              → ItemContextMenu.test.jsx
//   pending-descriptor production + engine leg → hooks/useEncounterTokenActions.test.js
//   shared dialog chrome (a11y/trap/backdrop)  → common/DeleteConfirmModal.test.jsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { EncounterTokenConfirmModals } from './Map.jsx';

const START_PENDING = { encounterName: 'goblin-ambush', title: 'Goblin Ambush' };
const DELETE_PENDING = { encounterName: 'goblin-ambush', title: 'Goblin Ambush', count: 3 };

function renderConfirms({ pendingStart = null, pendingSetDelete = null } = {}) {
    const actions = {
        pendingStart,
        pendingSetDelete,
        cancelStart: vi.fn(),
        confirmStart: vi.fn(),
        cancelSetDelete: vi.fn(),
        confirmSetDelete: vi.fn(),
    };
    render(<EncounterTokenConfirmModals actions={actions} />);
    return actions;
}

describe('EncounterTokenConfirmModals — null guards', () => {
    it('renders NO dialog while nothing is armed', () => {
        renderConfirms();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('EncounterTokenConfirmModals — the START tier', () => {
    it('arms a named confirm carrying the UNIFIED "Yes, Start" CTA (same bytes as the hex + settlement doors)', () => {
        renderConfirms({ pendingStart: START_PENDING });
        const dialog = screen.getByRole('dialog', { name: 'Start Encounter?' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        // The named-confirm discipline: the body names the encounter.
        expect(dialog).toHaveTextContent('Start "Goblin Ambush"? Its monsters join the initiative board.');
        // The unified CTA — the byte-identical pin across all three hosts.
        expect(screen.getByRole('button', { name: 'Yes, Start' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('routes confirm and cancel to their own handlers — Cancel never leaks into confirm', () => {
        const actions = renderConfirms({ pendingStart: START_PENDING });
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Start' }));
        expect(actions.confirmStart).toHaveBeenCalledTimes(1);
        expect(actions.cancelStart).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(actions.cancelStart).toHaveBeenCalledTimes(1);
        expect(actions.confirmStart).toHaveBeenCalledTimes(1);
    });
});

describe('EncounterTokenConfirmModals — the SET-DELETE tier', () => {
    it('arms a named confirm naming the ACTUAL on-map token count, keeping the saved encounter alive', () => {
        renderConfirms({ pendingSetDelete: DELETE_PENDING });
        const dialog = screen.getByRole('dialog', { name: 'Delete Encounter Tokens?' });
        expect(dialog).toHaveTextContent('Delete "Goblin Ambush" — 3 tokens on this map? The saved encounter stays in the Encounter Builder.');
        expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    });

    it('pluralizes the on-map count — a ONE-token encounter reads "1 token", never "1 tokens"', () => {
        renderConfirms({ pendingSetDelete: { encounterName: 'ogre-drill', title: 'Ogre Drill', count: 1 } });
        const dialog = screen.getByRole('dialog', { name: 'Delete Encounter Tokens?' });
        expect(dialog).toHaveTextContent('Delete "Ogre Drill" — 1 token on this map? The saved encounter stays in the Encounter Builder.');
        // The buggy hardcoded plural must be absent at count 1.
        expect(dialog.textContent).not.toContain('1 tokens');
    });

    it('routes confirm and cancel independently of the START tier', () => {
        const actions = renderConfirms({ pendingSetDelete: DELETE_PENDING });
        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
        expect(actions.confirmSetDelete).toHaveBeenCalledTimes(1);
        expect(actions.cancelSetDelete).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(actions.cancelSetDelete).toHaveBeenCalledTimes(1);
        expect(actions.confirmSetDelete).toHaveBeenCalledTimes(1);
    });
});
