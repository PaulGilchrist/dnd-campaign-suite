// Lane: PlacedEncounterConfirms — the two named-confirm tiers for the hex
// placed-encounter marker (encounter-map-bindings Phase 1). OWNED here: the
// START tier's unified confirm CTA ("Yes, Start" — byte-identical with the
// settlement dock door and the indoor EncounterTokenConfirmModals pair;
// encounter-map-bindings cosmetic unification, 2026-12-29), the DELETE
// tier's CTA + its "the saved encounter survives" copy, the named-confirm
// bodies (both tiers name the placement's encounter), the cancel/confirm
// callback routing, and the null-armed guards.
//
// NOT OWNED — cited to owner lanes (do not re-pin here):
//   menu row labels + activation routing   → PlacedEncounterContextMenu.test.jsx
//   shared dialog chrome (a11y/trap/blur)  → common/DeleteConfirmModal.test.jsx
//   pending-descriptor production + engine → usePlacedEncounters / the EB join lane
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlacedEncounterConfirms from './PlacedEncounterConfirms.jsx';

const START_DESC = { title: 'Goblin Ambush' };
const DELETE_DESC = { title: 'Goblin Ambush' };

function renderConfirms({ pendingStart = null, pendingDelete = null } = {}) {
    const handlers = {
        onStartCancel: vi.fn(), onStartConfirm: vi.fn(),
        onDeleteCancel: vi.fn(), onDeleteConfirm: vi.fn(),
    };
    render(
        <PlacedEncounterConfirms
            pendingStart={pendingStart}
            pendingDelete={pendingDelete}
            onStartCancel={handlers.onStartCancel}
            onStartConfirm={handlers.onStartConfirm}
            onDeleteCancel={handlers.onDeleteCancel}
            onDeleteConfirm={handlers.onDeleteConfirm}
        />
    );
    return handlers;
}

describe('PlacedEncounterConfirms — null guards', () => {
    it('renders NO dialog while nothing is armed', () => {
        renderConfirms();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('PlacedEncounterConfirms — the START tier', () => {
    it('arms a named confirm carrying the UNIFIED "Yes, Start" CTA (same bytes as the settlement + indoor doors)', () => {
        renderConfirms({ pendingStart: START_DESC });
        const dialog = screen.getByRole('dialog', { name: 'Start Encounter' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        // The named-confirm discipline: the body names the encounter.
        expect(dialog).toHaveTextContent('Start "Goblin Ambush"? Its monsters join the initiative board.');
        // The unified CTA — the byte-identical pin across all three hosts.
        expect(screen.getByRole('button', { name: 'Yes, Start' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('routes confirm and cancel to their own handlers — neither leaks into the other', () => {
        const handlers = renderConfirms({ pendingStart: START_DESC });
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Start' }));
        expect(handlers.onStartConfirm).toHaveBeenCalledTimes(1);
        expect(handlers.onStartCancel).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(handlers.onStartCancel).toHaveBeenCalledTimes(1);
        // Cancel stays inert: the confirm handler never fired through it.
        expect(handlers.onStartConfirm).toHaveBeenCalledTimes(1);
    });
});

describe('PlacedEncounterConfirms — the DELETE tier', () => {
    it('arms a named confirm whose copy keeps the saved encounter alive', () => {
        renderConfirms({ pendingDelete: DELETE_DESC });
        const dialog = screen.getByRole('dialog', { name: 'Delete Placement' });
        expect(dialog).toHaveTextContent('Delete the "Goblin Ambush" placement from this map? The saved encounter stays in the Encounter Builder.');
        expect(screen.getByRole('button', { name: 'Yes, Delete' })).toBeInTheDocument();
    });

    it('routes confirm and cancel independently of the START tier', () => {
        const handlers = renderConfirms({ pendingDelete: DELETE_DESC });
        fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
        expect(handlers.onDeleteConfirm).toHaveBeenCalledTimes(1);
        expect(handlers.onDeleteCancel).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(handlers.onDeleteCancel).toHaveBeenCalledTimes(1);
        expect(handlers.onDeleteConfirm).toHaveBeenCalledTimes(1);
    });
});
