// Lane: PlacedEncounterContextMenu — the four-row marker menu
// (encounter-map-bindings Phase 1). Pinned: the row faces (labels flip with
// the row's repeat/visible state), every row's activation routing, the null
// entry guard, the Escape-rides-onclose law (dismiss NEVER activates), and
// the viewport clamp for a marker anchored low/right on the board.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import PlacedEncounterContextMenu from './PlacedEncounterContextMenu.jsx';

const ENTRY = { id: 'p1', encounterId: 'goblin-ambush', col: 2, row: 3, repeat: false, visible: false };

function renderMenu(overrides = {}) {
    const handlers = {
        onStart: vi.fn(), onToggleRepeat: vi.fn(), onToggleVisible: vi.fn(),
        onDelete: vi.fn(), onClose: vi.fn(), ...overrides.handlers,
    };
    render(
        <svg>
            <PlacedEncounterContextMenu
                entry={overrides.entry === undefined ? ENTRY : overrides.entry}
                viewPortBounds={overrides.viewPortBounds}
                {...handlers}
            />
        </svg>
    );
    return handlers;
}

const rowByText = (text) => screen.queryByText(text)?.closest('[role="menuitem"]');

describe('PlacedEncounterContextMenu — the row faces', () => {
    it('renders the four rows with state-flipped labels for a hidden, non-repeat placement', () => {
        renderMenu();
        expect(screen.getByRole('menu')).toBeTruthy();
        expect(rowByText('Start Encounter')).toBeTruthy();
        expect(rowByText('Repeat: off')).toBeTruthy();
        expect(rowByText('Reveal')).toBeTruthy();   // hidden row offers Reveal
        expect(rowByText('Delete')).toBeTruthy();
    });

    it('the labels flip for a revealed, repeat placement', () => {
        renderMenu({ entry: { ...ENTRY, repeat: true, visible: true } });
        expect(rowByText('Repeat: on')).toBeTruthy();
        expect(rowByText('Hide')).toBeTruthy();     // revealed row offers Hide
    });

    it('renders NOTHING for a null entry (a row deleted under the open menu)', () => {
        renderMenu({ entry: null });
        expect(screen.queryByRole('menu')).toBeNull();
    });
});

describe('PlacedEncounterContextMenu — activation routing', () => {
    it('each row activates its handler; the ✕ closes', () => {
        const handlers = renderMenu();
        fireEvent.click(rowByText('Start Encounter').querySelector('text'));
        fireEvent.click(rowByText('Repeat: off').querySelector('text'));
        fireEvent.click(rowByText('Reveal').querySelector('text'));
        fireEvent.click(rowByText('Delete').querySelector('text'));
        expect(handlers.onStart).toHaveBeenCalledTimes(1);
        expect(handlers.onToggleRepeat).toHaveBeenCalledTimes(1);
        expect(handlers.onToggleVisible).toHaveBeenCalledTimes(1);
        expect(handlers.onDelete).toHaveBeenCalledTimes(1);

        fireEvent.click(document.querySelector('text.menu-close'));
        expect(handlers.onClose).toHaveBeenCalledTimes(1);
    });

    it('Escape dismisses through the plain close handler and NEVER activates (modal-family law)', () => {
        const handlers = renderMenu();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(handlers.onClose).toHaveBeenCalledTimes(1);
        expect(handlers.onStart).not.toHaveBeenCalled();
        expect(handlers.onDelete).not.toHaveBeenCalled();
    });
});

describe('PlacedEncounterContextMenu — the viewport clamp', () => {
    it('clamps a low/right marker anchor inside the visible viewBox (exact clamp values)', () => {
        // hex (7, 9) anchors the raw menu far past right-400/bottom-300 minus
        // the menu box (MENU_WIDTH 168, MENU_HEIGHT 114) — the clamp must
        // pull it to exactly the boundary values.
        renderMenu({
            entry: { ...ENTRY, col: 7, row: 9 },
            viewPortBounds: { left: 0, top: 0, right: 400, bottom: 300 },
        });
        const rect = document.querySelector('.placed-encounter-menu rect');
        expect(Number(rect.getAttribute('x'))).toBe(400 - 168 - 4);
        expect(Number(rect.getAttribute('y'))).toBe(300 - 114 - 4);
    });
});
