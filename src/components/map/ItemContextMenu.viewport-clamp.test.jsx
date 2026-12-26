// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// ─── Lane: ItemContextMenu — viewport clamp law ──────────────────────────────
// Backlog 2026-11-17 (live FI): a token low on the board anchored the SVG menu
// so its tail rows rendered BELOW the visible board — clipped by the svg
// viewport, unreachable by mouse (locator clicks intercepted on `.map`). The
// menu now clamps its origin into `viewPortBounds` — the visible world rect
// (the viewBox) that Map.jsx computes — carrying the SAME law the hex
// POIContextMenu has shipped:
//   menuY ∈ [top + 4, bottom − height − 4] (and menuX ∈ [left + 4,
//   right − MENU_WIDTH − 4]); an origin that already fits is untouched.
// Because every row offset is menuY-relative, clamping the origin keeps the
// WHOLE menu — last entry included — inside the viewport.
//
// NOT OWNED — cited to owner lanes:
//   label census / heights / dispatch args   → ItemContextMenu.test.jsx
//   focus/rove/Escape tier (position-        → ItemContextMenu.keyboard.test.jsx
//   independent of the clamp)
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import ItemContextMenu from './ItemContextMenu';

const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

const mocks = () => ({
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

const renderMenu = (props = {}, m = mocks()) => {
    const utils = render(
        <svg>
            <ItemContextMenu
                selectedItem={{ id: 'item-1', gridX: 0, gridY: 0 }}
                placedItems={[placedItem()]}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                monsterFound={false}
                {...m}
                {...props}
            />
        </svg>
    );
    return { ...utils, m };
};

const panelRect = (container) => container.querySelector('.item-context-menu rect');
const attrs = (el) => ['x', 'y', 'width', 'height'].reduce(
    (acc, a) => ({ ...acc, [a]: Number(el.getAttribute(a)) }), {});
// Baselines of every row (entries + ✕) — the last one is what was off-fold.
const rowBaselines = (container) =>
    [...container.querySelectorAll('.item-context-menu text')].map(t => Number(t.getAttribute('y')));

// A board whose visible world rect is 1200×800 at the page top (jsdom analog of
// the live 941-px viewport: rows must land above `bottom`).
const BOUNDS = { left: 0, top: 0, right: 1200, bottom: 800 };

describe('viewport clamp — menu fully inside the visible board', () => {
    it('token low on the board: panel AND every row baseline stay within the viewport bottom', () => {
        // npc + found monster → tallest family (height 138: 160 with the
        // plan-C Light row, minus the 22px Rotate slot creature tokens never
        // render). gridY 18 anchors raw menuY = 18*40+20+10 = 750; 750 + 138
        // overflows the 800 bottom.
        const { container } = renderMenu({
            selectedItem: { id: 'item-1', gridX: 0, gridY: 18 },
            placedItems: [placedItem({ type: 'npc' })],
            monsterFound: true,
            viewPortBounds: BOUNDS,
        });
        const rect = attrs(panelRect(container));
        // Clamped to bottom − height − 4 = 800 − 138 − 4 = 658.
        expect(rect.y).toBe(658);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // Last entry (View Stats at menuY + 108) lands fully inside — proves
        // the rows rode the clamped origin, not the raw 750 anchor.
        const maxBaseline = Math.max(...rowBaselines(container));
        expect(maxBaseline).toBe(658 + 108);
        expect(maxBaseline).toBeLessThanOrEqual(BOUNDS.bottom);
    });

    // The top bracket, both ways it can win. A min-only clamp fails both rows
    // (nothing pulls the origin down to top + 4); a max-only clamp fails both
    // too (nothing pulls an overflowing anchor back up from the bottom).
    it.each([
        ['menu taller than the visible slot pins to the top edge (both brackets compete, top wins)',
            { id: 'item-1', gridX: 0, gridY: 40 }, { left: 0, top: 50, right: 1200, bottom: 90 }, 54],
        ['raw anchor above a panned board clamps DOWN into view (top ≥ 0)',
            { id: 'item-1', gridX: 0, gridY: 0 }, { left: 0, top: 200, right: 1200, bottom: 1000 }, 204],
    ])('%s', (_scenario, selectedItem, viewPortBounds, expectedY) => {
        // Slot case: raw menuY 1630, bottom bracket 90 − 76 − 4 = 10 sits
        // below top + 4 = 54 → the top bracket wins. Panned case: raw menuY
        // 30 is above the visible rect → clamps down to 200 + 4.
        const { container } = renderMenu({ selectedItem, viewPortBounds });
        expect(attrs(panelRect(container)).y).toBe(expectedY);
    });

    it('menu at the right edge clamps LEFT into view (same x law as the hex menu)', () => {
        const { container } = renderMenu({
            selectedItem: { id: 'item-1', gridX: 6, gridY: 0 },
            viewPortBounds: { left: 0, top: 0, right: 300, bottom: 1000 },
        });
        // raw menuX = 270; 300 − 120 (width) − 4 = 176.
        expect(attrs(panelRect(container)).x).toBe(176);
    });
});

describe('placement untouched when the clamp does not apply', () => {
    it.each([
        ['the raw anchor already fits', { id: 'item-1', gridX: 5, gridY: 10 }, BOUNDS],
        ['the host passes no viewPortBounds', { id: 'item-1', gridX: 0, gridY: 18 }, undefined],
    ])('raw anchor is kept verbatim when %s', (_scenario, selectedItem, viewPortBounds) => {
        const { container } = renderMenu({ selectedItem, viewPortBounds });
        expect(attrs(panelRect(container))).toEqual({
            x: gridCenterX(selectedItem.gridX) + 10,
            y: gridCenterY(selectedItem.gridY) + 10,
            width: 120,
            height: 76,
        });
    });
});