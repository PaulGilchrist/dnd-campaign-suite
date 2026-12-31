// ─── Lane: PlayerContextMenu — viewport clamp law ──────────────────────────────
// The shipped menu clamp (POIContextMenu / ItemContextMenu / PartyMarkerLayer
// family, now the ONE shared helper services/maps/menuViewportClamp.js): a
// player token near the visible board edge anchors the menu at gridCenter +
// 10, and the origin is pulled back into the host's viewPortBounds (the svg
// viewBox Map.jsx computes) by the menu's OWN width/height so the ENTIRE
// panel — the Light row and ✕ included — renders inside the board. No
// viewPortBounds → raw anchor verbatim.
//
// Rendered face: the author-only GM menu (no campaignName → no cosmetics
// block): 120 × 58 — Remove (+24), Light (+46), ✕ (+12).
//
// NOT OWNED — cited to owner lanes:
//   content census / Remove dispatch   → PlayerContextMenu.test.jsx
//   Light row cycle/labels             → PlayerContextMenu.light.test.jsx
//   section gating / cosmetics writes  → PlayerContextMenu.cosmetics.test.jsx
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import PlayerContextMenu from './PlayerContextMenu';

const gridCenterX = (gx) => gx * 40 + 20;
const gridCenterY = (gy) => gy * 40 + 20;

// A board whose visible world rect is 1200×800 at the page origin — the jsdom
// analog of the live viewport the ItemContextMenu clamp lane measures against.
const BOUNDS = { left: 0, top: 0, right: 1200, bottom: 800 };

const defaultPlayer = { id: 'player-1', name: 'FeyRanger', light: 'bright', gridX: 1, gridY: 2 };

const renderMenu = (props = {}) => {
    const player = props.selectedPlayer || defaultPlayer;
    return render(
        <svg>
            <PlayerContextMenu
                selectedPlayer={player}
                players={[player]}
                gridCenterX={gridCenterX}
                gridCenterY={gridCenterY}
                handleRemovePlayer={vi.fn()}
                handleCyclePlayerLight={vi.fn()}
                setSelectedPlayer={vi.fn()}
                {...props}
            />
        </svg>
    );
};

const panelRect = (container) => container.querySelector('.item-context-menu rect');
const attrs = (el) => ['x', 'y', 'width', 'height'].reduce(
    (acc, a) => ({ ...acc, [a]: Number(el.getAttribute(a)) }), {});
// Baselines of every row (Remove / Light / ✕) — the last one is what was
// off-fold before the clamp.
const rowBaselines = (container) =>
    [...container.querySelectorAll('.item-context-menu text')].map(t => Number(t.getAttribute('y')));

describe('viewport clamp — menu fully inside the visible board', () => {
    it('token low on the board: panel AND every row baseline stay within the viewport bottom', () => {
        // gridY 18 → raw menuY = 18*40+20+10 = 750; 750 + 118 (the Phase-6
        // author block: Remove/Light/altitude display/+5/−5) overflows the
        // 800 bottom. Clamp: 800 − 118 − 4 = 678.
        const { container } = renderMenu({
            selectedPlayer: { ...defaultPlayer, gridY: 18 },
            viewPortBounds: BOUNDS,
        });
        const rect = attrs(panelRect(container));
        expect(rect.y).toBe(678);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // The −5 step row is the lowest authoring row (menuY + 102) — it rode
        // the clamped origin, not the raw 750 anchor.
        const maxBaseline = Math.max(...rowBaselines(container));
        expect(maxBaseline).toBe(678 + 102);
        expect(maxBaseline).toBeLessThanOrEqual(BOUNDS.bottom);
    });

    it('raw anchor above a panned board clamps DOWN into view (top ≥ top + 4)', () => {
        // gridY 0 → raw menuY 30, above the visible rect starting at 200.
        const { container } = renderMenu({
            selectedPlayer: { ...defaultPlayer, gridY: 0 },
            viewPortBounds: { left: 0, top: 200, right: 1200, bottom: 1000 },
        });
        expect(attrs(panelRect(container)).y).toBe(204);
    });

    it('menu at the right edge clamps LEFT into view (same x law as the hex menus)', () => {
        // gridX 6 → raw menuX 270; 300 − 120 (width) − 4 = 176.
        const { container } = renderMenu({
            selectedPlayer: { ...defaultPlayer, gridX: 6 },
            viewPortBounds: { left: 0, top: 0, right: 300, bottom: 1000 },
        });
        expect(attrs(panelRect(container)).x).toBe(176);
    });
});

describe('placement untouched when the clamp does not apply', () => {
    it.each([
        ['the raw anchor already fits', { gridX: 5, gridY: 10 }, BOUNDS],
        ['the host passes no viewPortBounds', { gridX: 1, gridY: 18 }, undefined],
    ])('raw anchor is kept verbatim when %s', (_scenario, tokenPos, viewPortBounds) => {
        const player = { ...defaultPlayer, ...tokenPos };
        const { container } = renderMenu({ selectedPlayer: player, viewPortBounds });
        expect(attrs(panelRect(container))).toEqual({
            x: gridCenterX(player.gridX) + 10,
            y: gridCenterY(player.gridY) + 10,
            width: 120,
            height: 118,
        });
    });
});