// ─── Lane: IndoorPoiContextMenu — viewport clamp law ───────────────────────────
// The shipped menu clamp (POIContextMenu / ItemContextMenu / PartyMarkerLayer
// family, now the ONE shared helper services/maps/menuViewportClamp.js): a POI
// near the visible board edge anchors the menu at gridCenter + 10, and the
// origin is pulled back into the host's viewPortBounds (the svg viewBox
// Map.jsx computes) by the menu's OWN width/height so the ENTIRE panel —
// Delete included — renders inside the board. No viewPortBounds → raw anchor
// verbatim.
//
// Rendered face: fixed 120 × 76 — Bind… (+20), Hide/Show (+42), Delete (+64),
// ✕ (+12).
//
// NOT OWNED — cited to owner lanes:
//   POI render + manage lane (menu open/delete-arms/Hide persistence) →
//   Map.indoor-pois.test.jsx
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import IndoorPoiContextMenu from './IndoorPoiContextMenu';

const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

// A board whose visible world rect is 1200×800 at the page origin — the jsdom
// analog of the live viewport the ItemContextMenu clamp lane measures against.
const BOUNDS = { left: 0, top: 0, right: 1200, bottom: 800 };

const basePoi = (overrides = {}) => ({
    id: 'poi-1', label: 'QA Fix Shrine', visible: true, gridX: 1, gridY: 2, ...overrides,
});

const renderMenu = (props = {}) => {
    const poi = props.selectedPoi || basePoi();
    return render(
        <svg>
            <IndoorPoiContextMenu
                selectedPoi={poi}
                pois={[poi]}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                handleTogglePoiVisibility={vi.fn()}
                handleDeletePoi={vi.fn()}
                onBind={vi.fn()}
                onClose={vi.fn()}
                {...props}
            />
        </svg>
    );
};

const panelRect = (container) => container.querySelector('.poi-context-menu rect');
const attrs = (el) => ['x', 'y', 'width', 'height'].reduce(
    (acc, a) => ({ ...acc, [a]: Number(el.getAttribute(a)) }), {});
// Baselines of every row (Bind… / Hide / Delete / ✕) — the last one is what
// was off-fold before the clamp.
const rowBaselines = (container) =>
    [...container.querySelectorAll('.poi-context-menu text')].map(t => Number(t.getAttribute('y')));

describe('viewport clamp — menu fully inside the visible board', () => {
    it('POI low on the board: panel AND every row baseline stay within the viewport bottom', () => {
        // gridY 18 → raw menuY = 18*40+20+10 = 750; 750 + 76 overflows the
        // 800 bottom. Clamp: 800 − 76 − 4 = 720.
        const { container } = renderMenu({
            selectedPoi: basePoi({ gridY: 18 }),
            viewPortBounds: BOUNDS,
        });
        const rect = attrs(panelRect(container));
        expect(rect.y).toBe(720);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // Delete is the lowest row (menuY + 64) — it rode the clamped origin,
        // not the raw 750 anchor.
        const maxBaseline = Math.max(...rowBaselines(container));
        expect(maxBaseline).toBe(720 + 64);
        expect(maxBaseline).toBeLessThanOrEqual(BOUNDS.bottom);
    });

    it('raw anchor above a panned board clamps DOWN into view (top ≥ top + 4)', () => {
        // gridY 0 → raw menuY 30, above the visible rect starting at 200.
        const { container } = renderMenu({
            selectedPoi: basePoi({ gridY: 0 }),
            viewPortBounds: { left: 0, top: 200, right: 1200, bottom: 1000 },
        });
        expect(attrs(panelRect(container)).y).toBe(204);
    });

    it('menu at the right edge clamps LEFT into view (same x law as the hex menus)', () => {
        // gridX 6 → raw menuX 270; 300 − 120 (width) − 4 = 176.
        const { container } = renderMenu({
            selectedPoi: basePoi({ gridX: 6 }),
            viewPortBounds: { left: 0, top: 0, right: 300, bottom: 1000 },
        });
        expect(attrs(panelRect(container)).x).toBe(176);
    });
});

describe('placement untouched when the clamp does not apply', () => {
    it.each([
        ['the raw anchor already fits', { gridX: 5, gridY: 10 }, BOUNDS],
        ['the host passes no viewPortBounds', { gridX: 1, gridY: 18 }, undefined],
    ])('raw anchor is kept verbatim when %s', (_scenario, poiPos, viewPortBounds) => {
        const poi = basePoi(poiPos);
        const { container } = renderMenu({ selectedPoi: poi, viewPortBounds });
        expect(attrs(panelRect(container))).toEqual({
            x: gridCenterX(poi.gridX) + 10,
            y: gridCenterY(poi.gridY) + 10,
            width: 120,
            height: 76,
        });
    });
});