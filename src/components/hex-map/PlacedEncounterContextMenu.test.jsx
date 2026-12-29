// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 19:54:45
// Lane: PlacedEncounterContextMenu — the four-row marker menu
// (encounter-map-bindings Phase 1). Pinned: the row faces (labels flip with
// the row's repeat/visible state — the flipped labels present AND the stale
// ones absent), every row's activation routing plus the ✕ close, the null
// entry guard, the Escape-rides-onclose law (dismiss NEVER activates), and
// the viewport clamp keeping a low/right marker's menu inside the visible
// viewBox. The shared MenuOption role/tabIndex contract is pinned in
// ItemContextMenu.keyboard.test.jsx, not re-checked here.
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

describe('PlacedEncounterContextMenu — the row faces', () => {
    it.each([
        ['hidden, non-repeat', { ...ENTRY }, ['Repeat: off', 'Reveal'], ['Repeat: on', 'Hide']],
        ['revealed, repeat', { ...ENTRY, repeat: true, visible: true }, ['Repeat: on', 'Hide'], ['Repeat: off', 'Reveal']],
    ])('renders the four rows with state-flipped labels for a %s placement', (_state, entry, present, stale) => {
        renderMenu({ entry });
        expect(screen.getByRole('menu')).toBeInTheDocument();
        expect(screen.getByText('Start Encounter')).toBeInTheDocument();
        expect(screen.getByText('Delete')).toBeInTheDocument();
        for (const text of present) expect(screen.getByText(text)).toBeInTheDocument();
        for (const text of stale) expect(screen.queryByText(text)).not.toBeInTheDocument();
    });

    it('renders NOTHING for a null entry (a row deleted under the open menu)', () => {
        renderMenu({ entry: null });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
});

describe('PlacedEncounterContextMenu — activation routing', () => {
    it('each row activates its handler; the ✕ closes', () => {
        const handlers = renderMenu();
        fireEvent.click(screen.getByText('Start Encounter'));
        fireEvent.click(screen.getByText('Repeat: off'));
        fireEvent.click(screen.getByText('Reveal'));
        fireEvent.click(screen.getByText('Delete'));
        expect(handlers.onStart).toHaveBeenCalledTimes(1);
        expect(handlers.onToggleRepeat).toHaveBeenCalledTimes(1);
        expect(handlers.onToggleVisible).toHaveBeenCalledTimes(1);
        expect(handlers.onDelete).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByText('✕'));
        expect(handlers.onClose).toHaveBeenCalledTimes(1);
    });

    it('Escape dismisses through the plain close handler and NEVER activates (modal-family law)', () => {
        const handlers = renderMenu();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(handlers.onClose).toHaveBeenCalledTimes(1);
        expect(handlers.onStart).not.toHaveBeenCalled();
        expect(handlers.onToggleRepeat).not.toHaveBeenCalled();
        expect(handlers.onToggleVisible).not.toHaveBeenCalled();
        expect(handlers.onDelete).not.toHaveBeenCalled();
    });
});

describe('PlacedEncounterContextMenu — the viewport clamp', () => {
    it('keeps a low/right marker anchor inside the visible viewBox with the 4px margin', () => {
        // hex (7, 9) anchors the raw menu far past the right/bottom edge of
        // the 400x300 viewBox — the clamp must pull the whole menu box back
        // inside, never past the 4px margin on any side. Asserted as
        // containment, not exact pixels: the box geometry belongs to the
        // component; staying inside the visible viewBox is the law.
        renderMenu({
            entry: { ...ENTRY, col: 7, row: 9 },
            viewPortBounds: { left: 0, top: 0, right: 400, bottom: 300 },
        });
        const rect = document.querySelector('.placed-encounter-menu rect');
        const x = Number(rect.getAttribute('x'));
        const y = Number(rect.getAttribute('y'));
        const w = Number(rect.getAttribute('width'));
        const h = Number(rect.getAttribute('height'));
        expect(x).toBeGreaterThanOrEqual(4);
        expect(y).toBeGreaterThanOrEqual(4);
        expect(x + w).toBeLessThanOrEqual(400 - 4);
        expect(y + h).toBeLessThanOrEqual(300 - 4);
    });
});