// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ─── Lane: POIContextMenu — viewport clamp law ───────────────────────────────
// Backlog 2026-11-17 (indoor ItemContextMenu viewport-clamp improve): the
// shared law — a context menu anchored on a token/POI near a board edge must
// clamp its origin so the ENTIRE menu (Delete, Remove Roads, the open link
// picker included) renders inside the visible board:
//   menuY ∈ [top + 4, bottom − menuHeight − 4], menuX ∈ [left + 4,
//   right − MENU_WIDTH − 4]. The clamp uses the menu's FULL current height
//   (row count + open picker); the origin is untouched when it already fits
//   or when the host passes no viewPortBounds.
//
// NOT OWNED — cited to owner lanes:
//   option census / dispatch / rename editor → POIContextMenu.test.jsx
//   rove/open-focus/focus-restore tier       → POIContextMenu.keyboard.test.jsx
//   Bind… row + row-shift math               → POIContextMenu.bind.test.jsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import POIContextMenu from './POIContextMenu.jsx';
import { HEX_SIZE } from '../../config/outdoorConfig';
import { hexToPixel } from '../../services/maps/hexMapUtils';

const BASE_POI = { id: 'poi-1', type: 'city', col: 0, row: 0, label: 'City A', visible: true, linkedMap: null };

// 1200×941 visible world rect at the page origin — the jsdom analog of the
// live 941-px viewport from the backlog measurement.
const BOUNDS = { left: 0, top: 0, right: 1200, bottom: 941 };

const defaultProps = () => ({
    selectedPoi: { id: 'poi-1', col: 0, row: 0 },
    pois: [BASE_POI],
    onToggleVisibility: vi.fn(),
    onDelete: vi.fn(),
    onRename: vi.fn(),
    onLinkMap: vi.fn(),
    onUnlinkMap: vi.fn(),
    onRemoveRoads: vi.fn(),
    setShowRename: vi.fn(),
    onClose: vi.fn(),
    linkMapsByKind: { indoor: [], settlement: [] },
    viewPortBounds: BOUNDS,
    roads: [],
});

const renderMenu = (props = {}) => render(<POIContextMenu {...defaultProps()} {...props} />);

const panelRect = (container) => container.querySelector('.poi-context-menu rect');
const rectAttrs = (el) => ['x', 'y', 'width', 'height'].reduce(
    (acc, a) => ({ ...acc, [a]: Number(el.getAttribute(a)) }), {});
const rowBaseline = (container, label) => {
    const row = [...container.querySelectorAll('.poi-context-menu [role="menuitem"]')]
        .find(r => r.textContent.trim() === label);
    return Number(row.querySelector('text').getAttribute('y'));
};

// Raw (pre-clamp) anchor the component derives from the POI hex center.
const rawAnchor = (col, row) => {
    const c = hexToPixel(col, row, HEX_SIZE);
    return { x: c.x + 10, y: c.y + 10 };
};

describe('viewport clamp — menu fully inside the visible board', () => {
    it('POI low on the board: panel AND last row clamp above the viewport bottom', () => {
        // col=0 row=20 → center y = 45*20 = 900 → raw menuY 910; the 4-row
        // menu (height 4*22+8 = 96) would end at 1006 — below the 941 fold.
        const { container } = renderMenu({
            selectedPoi: { id: 'poi-1', col: 0, row: 20 },
            pois: [{ ...BASE_POI, col: 0, row: 20 }],
        });
        const rect = rectAttrs(panelRect(container));
        // Clamp: bottom − height − 4 = 941 − 96 − 4 = 841.
        expect(rect.y).toBe(841);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // Delete is the last row of an unlinked, road-free POI — it rides the
        // panel up (menuY + 86).
        expect(rowBaseline(container, 'Delete')).toBe(841 + 86);
    });

    it('a linked POI allocates the SAME 4-row height as an unlinked one (Link/Unlink share one slot — no dead space)', () => {
        // Same low POI, but linked: LinkOption renders ONE row in both states
        // (Unlink here, Link there — both at menuY + 64), so the menu is still
        // 4 rows → height 4*22+8 = 96 → clamp 941 − 96 − 4 = 841. The retired
        // hasLink ternary allocated height for a phantom 5th row here (118 →
        // clamp 819): 22px of dead space below Delete on every linked menu.
        const { container } = renderMenu({
            selectedPoi: { id: 'poi-1', col: 0, row: 20 },
            pois: [{ ...BASE_POI, col: 0, row: 20, linkedMap: 'dungeon-map.json' }],
        });
        const rect = rectAttrs(panelRect(container));
        expect(rect).toEqual({ x: 10, y: 841, width: 160, height: 96 });
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // The rendered rows ride the panel: Unlink at the LinkOption slot,
        // Delete as the last row — nothing allocates space past it.
        expect(rowBaseline(container, 'Unlink Map (Dungeon Map)')).toBe(841 + 64);
        expect(rowBaseline(container, 'Delete')).toBe(841 + 86);
    });

    it('a taller menu (roads row + open link picker) clamps by its FULL height', () => {
        // Same low POI with roads attached AND the picker opened: 5 rows +
        // 1 picker item → height = 5*22+8 + (1*20+8) = 146 → clamp
        // 941 − 146 − 4 = 791. Pins that the clamp accounts for EVERY row,
        // not a fixed menu height.
        const { container } = renderMenu({
            selectedPoi: { id: 'poi-1', col: 0, row: 20 },
            pois: [{ ...BASE_POI, col: 0, row: 20 }],
            roads: [{ fromPoiId: 'poi-1', toPoiId: 'poi-2' }],
            linkMapsByKind: { indoor: [], settlement: ['dungeon-map.json'] },
        });
        fireEvent.click(screen.getByText('Link to Map...'));
        const rect = rectAttrs(panelRect(container));
        expect(rect.y).toBe(791);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // The bottom row rides up with the panel: Remove Roads sits at
        // menuY + 108 + picker offset 20.
        expect(rowBaseline(container, 'Remove Roads (1)')).toBe(791 + 128);
    });

    it('POI above-right of the viewport: top AND right clamps pull the panel back in', () => {
        // col=30 row=4 → raw anchor (≈1569, 190): past the right edge of a
        // {200,300 → 1400,1200} window and above its top. 4-row menu, 96 tall.
        const { container } = renderMenu({
            selectedPoi: { id: 'poi-1', col: 30, row: 4 },
            pois: [{ ...BASE_POI, col: 30, row: 4 }],
            viewPortBounds: { left: 200, top: 300, right: 1400, bottom: 1200 },
        });
        const rect = rectAttrs(panelRect(container));
        expect(rect.x).toBe(1236); // right − MENU_WIDTH(160) − 4
        expect(rect.y).toBe(304);  // top + 4
        expect(rect.x + rect.width).toBeLessThanOrEqual(1400);
        expect(rect.y + rect.height).toBeLessThanOrEqual(1200);
    });

    it('POI left of the viewport: the left clamp pulls the panel back in', () => {
        // Board scrolled far right: window starts at left=2000 while the POI
        // anchor sits at raw x=10 — the left clamp must lift it to left+4.
        const { container } = renderMenu({
            selectedPoi: { id: 'poi-1', col: 0, row: 4 },
            pois: [{ ...BASE_POI, col: 0, row: 4 }],
            viewPortBounds: { left: 2000, top: 0, right: 3200, bottom: 1200 },
        });
        const rect = rectAttrs(panelRect(container));
        expect(rect.x).toBe(2004); // left + 4 — the raw x=10 anchor is pulled back in
    });
});

describe('placement untouched when the clamp does not apply', () => {
    it.each([
        { name: 'the raw anchor already fits', col: 0, row: 5, bounds: BOUNDS },
        { name: 'the host passes no viewPortBounds', col: 0, row: 20, bounds: null },
    ])('raw anchor is kept verbatim when %s', ({ col, row, bounds }) => {
        const { container } = renderMenu({
            selectedPoi: { id: 'poi-1', col, row },
            pois: [{ ...BASE_POI, col, row }],
            viewPortBounds: bounds,
        });
        const raw = rawAnchor(col, row);
        expect(rectAttrs(panelRect(container))).toEqual({ x: raw.x, y: raw.y, width: 160, height: 96 });
    });
});
