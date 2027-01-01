// ─── Lane: SettlementTokenContextMenu — viewport clamp law ─────────────────────
// The shipped menu clamp (POIContextMenu / ItemContextMenu / PartyMarkerLayer
// family, now the ONE shared helper services/maps/menuViewportClamp.js): a
// token near the visible board edge anchors the menu at gridCenter + 10, and
// the origin is pulled back into the host's viewPortBounds (the svg viewBox
// SettlementMap.jsx computes from the same pan/zoom camera) by the menu's OWN
// width/height so the ENTIRE panel — the last row and ✕ included — renders
// inside the board. No viewPortBounds → raw anchor verbatim.
//
// Rendered faces (campaignName absent → no cosmetics block): the GM NPC menu
// is 120 × 70 — Rename (+24), Remove (+46), ✕ (+12); the GM player menu is
// 120 × 96 — Remove (+24), the Phase-6 altitude display (+46) and the two
// 5-ft step rows (+62/+80), ✕ (+12).
//
// NOT OWNED — cited to owner lanes:
//   board render + token menu open/remove/rename lanes →
//   SettlementMap.render.test.jsx (Phase-3 token menus)
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import SettlementTokenContextMenu from './SettlementTokenContextMenu';

// A board whose visible world rect is 1200×800 at the page origin — the jsdom
// analog of the live viewport the indoor clamp lanes measure against.
const BOUNDS = { left: 0, top: 0, right: 1200, bottom: 800 };

const npcToken = (overrides = {}) => ({
    id: 'npc-1', kind: 'npc', name: 'Goblin Chief', gridX: 1, gridY: 2, ...overrides,
});
const playerToken = (overrides = {}) => ({
    id: 'player-1', kind: 'player', name: 'Thorin', gridX: 1, gridY: 2, ...overrides,
});

const renderMenu = (props = {}) => render(
    <svg>
        <SettlementTokenContextMenu
            selectedToken={npcToken()}
            campaignName={null}
            isLocalhost
            onRemovePlayer={vi.fn()}
            onRemoveItem={vi.fn()}
            onRenameItem={vi.fn()}
            setSelectedToken={vi.fn()}
            {...props}
        />
    </svg>
);

const panelRect = (container) => container.querySelector('[data-testid="settlement-token-context-menu"] rect');
const attrs = (el) => ['x', 'y', 'width', 'height'].reduce(
    (acc, a) => ({ ...acc, [a]: Number(el.getAttribute(a)) }), {});
// Baselines of every row (Rename / Remove / ✕) — the last one is what was
// off-fold before the clamp.
const rowBaselines = (container) =>
    [...container.querySelectorAll('[data-testid="settlement-token-context-menu"] text')]
        .map(t => Number(t.getAttribute('y')));

describe('viewport clamp — menu fully inside the visible board', () => {
    it('NPC token low on the board: panel AND every row baseline stay within the viewport bottom', () => {
        // gridY 18 → raw menuY = 18*40+20+10 = 750; 750 + 70 overflows the
        // 800 bottom. Clamp: 800 − 70 − 4 = 726.
        const { container } = renderMenu({ selectedToken: npcToken({ gridY: 18 }), viewPortBounds: BOUNDS });
        const rect = attrs(panelRect(container));
        expect(rect.y).toBe(726);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // Remove is the lowest row (menuY + 46) — it rode the clamped origin,
        // not the raw 750 anchor.
        const maxBaseline = Math.max(...rowBaselines(container));
        expect(maxBaseline).toBe(726 + 46);
        expect(maxBaseline).toBeLessThanOrEqual(BOUNDS.bottom);
    });

    it('player token low on the board clamps by the TALLER player face (96 — the altitude rows)', () => {
        // gridY 19 → raw menuY = 19*40+20+10 = 790; 790 + 96 overflows. Clamp:
        // 800 − 96 − 4 = 700. Pins that the clamp reads the CURRENT face's
        // height, not a fixed menu height — the Phase-6 altitude rows made the
        // player face TALLER than the NPC face, and the clamp follows it.
        const { container } = renderMenu({ selectedToken: playerToken({ gridY: 19 }), viewPortBounds: BOUNDS });
        const rect = attrs(panelRect(container));
        expect(rect.y).toBe(700);
        expect(rect.y + rect.height).toBeLessThanOrEqual(BOUNDS.bottom);
        // The lowest row is the −5 step (menuY + 80) — it rode the clamped
        // origin, not the raw 790 anchor.
        expect(Math.max(...rowBaselines(container))).toBe(700 + 80);
    });

    it('raw anchor above a panned board clamps DOWN into view (top ≥ top + 4)', () => {
        // gridY 0 → raw menuY 30, above the visible rect starting at 200.
        const { container } = renderMenu({
            selectedToken: npcToken({ gridY: 0 }),
            viewPortBounds: { left: 0, top: 200, right: 1200, bottom: 1000 },
        });
        expect(attrs(panelRect(container)).y).toBe(204);
    });

    it('menu at the right edge clamps LEFT into view (same x law as the hex menus)', () => {
        // gridX 6 → raw menuX 270; 300 − 120 (width) − 4 = 176.
        const { container } = renderMenu({
            selectedToken: npcToken({ gridX: 6 }),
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
        const token = npcToken(tokenPos);
        const { container } = renderMenu({ selectedToken: token, viewPortBounds });
        expect(attrs(panelRect(container))).toEqual({
            x: token.gridX * 40 + 20 + 10,
            y: token.gridY * 40 + 20 + 10,
            width: 120,
            height: 70,
        });
    });
});