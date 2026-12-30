// Lane: MintEncounterConfirm — the party-marker Start Encounter door's
// named-confirm chrome (unified confirm family — the arena-mint sibling of
// PlacedEncounterConfirms). OWNED here: the null-armed guard, the unified
// "Yes, Start" CTA bytes (byte-identical with the placed-encounter and indoor
// hosts), the arena-naming body copy, and the cancel/confirm callback routing
// (cancel stays inert — the confirm handler never fires through it).
//
// NOT OWNED — cited to owner lanes (do not re-pin here):
//   pending-descriptor production + audit row → useMintEncounterConfirm.test.js
//   the menu click that arms the door         → PartyMarkerLayer.test.jsx
//   shared dialog chrome (a11y/trap/blur)    → common/DeleteConfirmModal.test.jsx
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MintEncounterConfirm from './MintEncounterConfirm.jsx';

const PENDING = { col: 5, row: 3, arenaName: 'Test Map - Encounter at (5,3)' };

function renderConfirm({ pending = null } = {}) {
    const handlers = { onCancel: vi.fn(), onConfirm: vi.fn() };
    render(
        <MintEncounterConfirm
            pending={pending}
            onCancel={handlers.onCancel}
            onConfirm={handlers.onConfirm}
        />
    );
    return handlers;
}

describe('MintEncounterConfirm — null guards', () => {
    it('renders NO dialog while nothing is armed', () => {
        renderConfirm();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});

describe('MintEncounterConfirm — the mint tier', () => {
    it('arms a named confirm carrying the UNIFIED "Yes, Start" CTA and names the arena', () => {
        renderConfirm({ pending: PENDING });
        const dialog = screen.getByRole('dialog', { name: 'Start Encounter' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        // The named-confirm discipline: the body names the arena the mint
        // creates (the label embeds the hex coords).
        expect(dialog).toHaveTextContent('Create the encounter arena "Test Map - Encounter at (5,3)"? It opens as a new map.');
        // The unified CTA — the byte-identical pin across the family hosts.
        expect(screen.getByRole('button', { name: 'Yes, Start' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    });

    it('routes confirm and cancel to their own handlers — cancel stays inert', () => {
        const handlers = renderConfirm({ pending: PENDING });
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(handlers.onCancel).toHaveBeenCalledTimes(1);
        // Cancel stays inert: the confirm handler never fired through it.
        expect(handlers.onConfirm).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Start' }));
        expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
        expect(handlers.onCancel).toHaveBeenCalledTimes(1);
    });
});