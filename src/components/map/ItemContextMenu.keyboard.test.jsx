// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 04:29:24
// ─── Lane: ItemContextMenu — keyboard + focus semantics ───────────────────────
// OWNED here (trimmed 2026-12-13 to the indoor-consumer faces only):
//   role=menu on the container, role=menuitem + tabIndex=0 on every row
//   open moves focus to the first entry, zero activation
//   Enter AND Space on a focused row fire the SAME handler as a pointer click
//   (exact args, exactly once, preventDefault-ed) — the per-row handler map is
//   pinned exhaustively by the click lane in ItemContextMenu.test.jsx, so ONE
//   parameterized walk (Hide/Enter, Delete/Space, Rename/Enter) proves the
//   shared MenuOption activation seam here; the Rename row pins the keyboard
//   payload exactly as the click lane minus the event (undefined, selectedItem,
//   name — MenuOption calls onActivate() with no event)
//   Escape = dismiss-zero-write via the window-routed onClose seam (modal-family
//   law of 3f41dc16b): exact anchor bytes, NEVER activates the focused option,
//   and no live listener survives the close
//   ArrowDown/Up rove with wrap — proves the host wires useMenuRoving's handler
//   a row activation in the indoor lane does NOT dismiss: the menu stays open,
//   focus stays inside, a pre-open anchor is not fought
//
// NOT OWNED — cited to owner lanes (mechanism lives in the shared
// src/hooks/ui/useMenuRoving.js seam, pinned through BOTH hosts there):
//   Home/End, ArrowLeft/Right, root-arrow start position, ArrowDown
//   preventDefault, rove row re-query                     → POIContextMenu.keyboard.test.jsx
//   focus restore on close (anchor / ✕ / body-svg fallback /
//   detached-anchor / rename hand-off yield)              → POIContextMenu.keyboard.test.jsx
//   per-row CLICK dispatch args + label census + height   → ItemContextMenu.test.jsx
//   viewport clamp placement                       → ItemContextMenu.viewport-clamp.test.jsx
//   right-click open/swap/close wiring, rename E2E        → Map-context-menus.test.jsx
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useState } from 'react';
import ItemContextMenu from './ItemContextMenu';

const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

const SELECTED = { id: 'item-1', gridX: 0, gridY: 0 };

const createMocks = () => ({
    handleToggleItemVisibility: vi.fn(),
    handleDeleteItem: vi.fn(),
    handleRotate: vi.fn(),
    handleToggleDoor: vi.fn(),
    handleCycleItemLight: vi.fn(),
    handleViewStats: vi.fn(),
    onRenameClicked: vi.fn(),
    onClose: vi.fn(),
});

const placedItem = (overrides = {}) => ({
    id: 'item-1',
    type: 'barrel',
    visible: true,
    open: false,
    name: 'Test NPC',
    ...overrides,
});

const renderMenu = (mocks, props = {}) => render(
    <svg>
        <ItemContextMenu
            selectedItem={SELECTED}
            placedItems={[placedItem()]}
            gridCenterX={gridCenterX}
            gridCenterY={gridCenterY}
            monsterFound={false}
            {...mocks}
            {...props}
        />
    </svg>
);

const menuItems = (container) =>
    Array.from(container.querySelectorAll('[role="menuitem"]'));

// Exact dispatch contract: one callback, once, with exact args; every other handler untouched.
const expectOnlyCall = (mocks, key, args) => {
    expect(mocks[key]).toHaveBeenCalledTimes(1);
    expect(mocks[key]).toHaveBeenCalledWith(...args);
    Object.entries(mocks)
        .filter(([k]) => k !== key)
        .forEach(([, spy]) => expect(spy).not.toHaveBeenCalled());
};

describe('AX roles', () => {
    it('container is role=menu and every row is a tabIndex=0 menuitem', () => {
        const mocks = createMocks();
        const { container } = renderMenu(mocks, {
            placedItems: [placedItem({ type: 'npc', name: 'Marta' })],
        });
        expect(container.querySelector('.item-context-menu')).toHaveAttribute('role', 'menu');
        // npc-not-found state renders 5 rows (Hide/Delete/Light/Rename/✕);
        // the label census itself is owned by ItemContextMenu.test.jsx.
        const rows = menuItems(container);
        expect(rows).toHaveLength(5);
        rows.forEach(row => expect(row).toHaveAttribute('tabindex', '0'));
    });
});

describe('focus on open', () => {
    it('opening the menu moves focus into the first entry with zero activation', () => {
        const mocks = createMocks();
        renderMenu(mocks);
        expect(document.activeElement).toBe(
            screen.getByRole('menuitem', { name: 'Hide', exact: true })
        );
        Object.values(mocks).forEach(spy => expect(spy).not.toHaveBeenCalled());
    });
});

describe('Enter/Space activation (same handler as a pointer click)', () => {
    // All three rows hit the SAME branch of MenuOption's keydown handler, and
    // the per-row handler map is pinned exhaustively by the click lane in
    // ItemContextMenu.test.jsx — this one parameterized walk proves the
    // keyboard seam routes to it here (args, once, preventDefault-ed). The
    // Rename row carries the distinct keyboard payload: MenuOption calls
    // onActivate() with NO event, so the handler receives undefined where the
    // click lane's handler receives the click event (Map.jsx ignores it).
    it.each([
        ['Hide', 'handleToggleItemVisibility', ['item-1'], 'Enter', {}],
        ['Delete', 'handleDeleteItem', ['item-1'], ' ', {}],
        ['Rename', 'onRenameClicked', [undefined, SELECTED, 'Goblin'], 'Enter',
            { placedItems: [placedItem({ type: 'npc', name: 'Goblin' })] }],
    ])('%s via %s fires the same handler as a click, once, preventDefault-ed', (label, spyKey, args, key, props) => {
        const mocks = createMocks();
        renderMenu(mocks, props);
        const row = screen.getByRole('menuitem', { name: label, exact: true });
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        row.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expectOnlyCall(mocks, spyKey, args);
    });
});

describe('Escape dismissal (zero-write)', () => {
    it('Escape from a focused row dismisses via onClose with the anchor bytes and zero activation', () => {
        const mocks = createMocks();
        renderMenu(mocks);
        const row = screen.getByRole('menuitem', { name: 'Delete', exact: true });
        row.focus();
        // The listener rides window, so a keydown from any focused surface
        // (menuitem, menu root, the board behind) reaches it — the menuitem
        // face is the realistic one. expectOnlyCall pins that the focused
        // Delete option is NEVER activated on the way out.
        fireEvent.keyDown(row, { key: 'Escape' });
        expectOnlyCall(mocks, 'onClose', [30, 30]);
    });

    it('leaves no live listener once the menu is closed (Escape dispatches nothing)', () => {
        const mocks = createMocks();
        const { rerender } = renderMenu(mocks);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(mocks.onClose).toHaveBeenCalledTimes(1);
        rerender(
            <svg>
                <ItemContextMenu
                    {...mocks}
                    selectedItem={null}
                    placedItems={[placedItem()]}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    monsterFound={false}
                />
            </svg>
        );
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(mocks.onClose).toHaveBeenCalledTimes(1);
    });
});

describe('arrow-key roving navigation', () => {
    // The rove machinery (wrap math, Home/End, root-arrow start) is pinned in
    // POIContextMenu.keyboard.test.jsx through the shared useMenuRoving seam;
    // this test proves THIS host wires the handler and wraps its own rows.
    it('ArrowDown/ArrowUp walk the rows and wrap at both ends', () => {
        const mocks = createMocks();
        const { container } = renderMenu(mocks);
        const rows = menuItems(container); // Hide, Delete, Rotate, ✕
        expect(rows).toHaveLength(4);
        expect(document.activeElement).toBe(rows[0]);
        fireEvent.keyDown(rows[0], { key: 'ArrowDown' });
        expect(document.activeElement).toBe(rows[1]);
        fireEvent.keyDown(rows[1], { key: 'ArrowDown' });
        expect(document.activeElement).toBe(rows[2]);
        fireEvent.keyDown(rows[2], { key: 'ArrowDown' });
        expect(document.activeElement).toBe(rows[3]);
        fireEvent.keyDown(rows[3], { key: 'ArrowDown' }); // wrap to top
        expect(document.activeElement).toBe(rows[0]);
        fireEvent.keyDown(rows[0], { key: 'ArrowUp' }); // wrap to bottom
        expect(document.activeElement).toBe(rows[3]);
    });
});

describe('non-dismissal: a row activation keeps the menu open', () => {
    // The indoor visibility lane does NOT close the menu on activation (unlike
    // the hex lane), so menuOpen stays true and the shared hook's restore tier
    // never fires — focus stays inside the menu and a pre-open anchor is never
    // fought. The restore tiers themselves are pinned in
    // POIContextMenu.keyboard.test.jsx.
    const focusAnchor = () => {
        const anchor = document.createElement('button');
        anchor.textContent = 'pre-open anchor';
        anchor.dataset.focusAnchor = '';
        document.body.appendChild(anchor);
        anchor.focus();
        return anchor;
    };
    afterEach(() => {
        document.querySelectorAll('[data-focus-anchor]').forEach((el) => el.remove());
    });

    // Stateful parent mirrors Map.jsx: onClose nulls the selection.
    function Board({ mocks }) {
        const [selected, setSelected] = useState(SELECTED);
        return (
            <svg>
                <ItemContextMenu
                    {...mocks}
                    selectedItem={selected}
                    placedItems={[placedItem()]}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    monsterFound={false}
                    onClose={() => setSelected(null)}
                />
            </svg>
        );
    }

    // Restore lands in a microtask — let it run before asserting.
    const flushRestore = () => act(async () => {});

    it('activating Hide leaves the menu mounted with focus inside, not pulled to the anchor', async () => {
        const anchor = focusAnchor();
        const mocks = createMocks();
        const { container } = render(<Board mocks={mocks} />);
        expect(document.activeElement).toBe(
            screen.getByRole('menuitem', { name: 'Hide', exact: true })
        );
        fireEvent.keyDown(document.activeElement, { key: 'Enter' });
        expect(mocks.handleToggleItemVisibility).toHaveBeenCalledTimes(1);
        expect(container.querySelector('.item-context-menu')).toBeInTheDocument();
        await flushRestore();
        expect(container.querySelector('.item-context-menu')).toContainElement(document.activeElement);
        expect(document.activeElement).not.toBe(anchor);
    });
});