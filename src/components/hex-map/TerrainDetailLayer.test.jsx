// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// TerrainDetailLayer (map-visual-polish Phase 1): the zoom-gated, viewport-culled
// texture/decoration layer. Oracle discipline: ZERO module mocks — the rendered
// node set is compared across two independent renders for determinism (the
// motifs derive only from (terrainId, col, row) via mulberry32), and culling is
// proved by node-count ordering between a tiny window and a full-board window.
// Hosted in a real <svg> like the app (bare <g> in a div logs React noise).

import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import TerrainDetailLayer from './TerrainDetailLayer.jsx';
import { hexToPixel } from '../../services/maps/hexMapUtils.js';
import { DETAIL_MIN_ZOOM, detailMotifsForHex } from '../../services/maps/terrainDetail.js';
import { HEX_SIZE } from '../../config/outdoorConfig.js';

const host = (props) => (
    <svg>
        <TerrainDetailLayer {...props} />
    </svg>
);

// A window comfortably covering a 3×2 board at HEX_SIZE 30.
const BOARD_BOUNDS = { x: -100, y: -100, w: 500, h: 400 };

const nodesOf = container =>
    [...container.querySelectorAll('.terrain-detail-layer *')].map(n => n.outerHTML);

describe('TerrainDetailLayer', () => {
    it('renders nothing without view bounds, and nothing below the detail zoom gate', () => {
        const { container } = render(host({ hexCols: 3, hexRows: 2, terrain: { '0,0': 'forest' }, zoom: 2 }));
        expect(container.querySelector('.terrain-detail-layer')).toBeNull();

        const { container: low } = render(host({
            hexCols: 3, hexRows: 2, terrain: { '0,0': 'forest' },
            zoom: DETAIL_MIN_ZOOM - 0.05, viewBounds: BOARD_BOUNDS,
        }));
        expect(low.querySelector('.terrain-detail-layer')).toBeNull();
    });

    it('paints motifs at the zoom-gate boundary and is byte-deterministic across renders', () => {
        const props = {
            hexCols: 3,
            hexRows: 2,
            terrain: { '0,0': 'forest', '1,0': 'mountains', '2,0': 'water', '0,1': 'plains', '1,1': 'swamp' },
            // Exactly at the gate pins the >= boundary; well-above zoom is
            // covered by the culling/pointer/split tests below.
            zoom: DETAIL_MIN_ZOOM,
            viewBounds: BOARD_BOUNDS,
        };
        const a = render(host(props));
        const b = render(host(props));
        const nodesA = nodesOf(a.container);
        expect(nodesA.length).toBeGreaterThan(0);
        expect(nodesA).toEqual(nodesOf(b.container));
        // every motif node is decoration inside the layer, never a tile fill
        expect(a.container.querySelectorAll('.terrain-detail-layer circle, .terrain-detail-layer path').length)
            .toBe(nodesA.length);
    });

    it('culls hexes outside the view bounds (tiny window << full board)', () => {
        const { x, y } = hexToPixel(0, 0, HEX_SIZE);
        const base = { hexCols: 6, hexRows: 6, terrain: {}, zoom: 2 };
        const { container } = render(host({
            ...base,
            viewBounds: { x: x - 10, y: y - 10, w: 20, h: 20 },
        }));
        const tiny = container.querySelectorAll('.terrain-detail-layer *').length;
        expect(tiny).toBeGreaterThan(0);
        const { container: full } = render(host({ ...base, viewBounds: { x: 0, y: 0, w: 4000, h: 4000 } }));
        expect(tiny).toBeLessThan(full.querySelectorAll('.terrain-detail-layer *').length);
    });

    it('never intercepts pointer events (decoration only)', () => {
        const { container } = render(host({
            hexCols: 3, hexRows: 2, terrain: { '0,0': 'forest' }, zoom: 2, viewBounds: BOARD_BOUNDS,
        }));
        const layer = container.querySelector('.terrain-detail-layer');
        expect(layer).not.toBeNull();
        expect(layer.getAttribute('pointer-events')).toBe('none');
    });

    // Owner law 2026-12-10 (river-water occlusion): the default pass is the
    // LAND pass (mounts below RiverLayer); the waterOnly pass mounts above
    // WaterLayer's fill so wave dashes survive the occlusion. Each pass owns
    // exactly one half of the board — oracle counts derive from the motif
    // generators directly.
    it('splits the board in half: default pass skips water hexes, waterOnly pass renders only water motifs', () => {
        const props = {
            hexCols: 2,
            hexRows: 1,
            terrain: { '0,0': 'plains', '1,0': 'water' },
            zoom: 2,
            viewBounds: BOARD_BOUNDS,
        };
        const land = render(host(props));
        const water = render(host({ ...props, waterOnly: true }));

        const landNodes = nodesOf(land.container);
        const waterNodes = nodesOf(water.container);
        expect(landNodes.length).toBe(detailMotifsForHex('plains', 0, 0, HEX_SIZE).length);
        expect(waterNodes.length).toBe(detailMotifsForHex('water', 1, 0, HEX_SIZE).length);
        expect(landNodes.length).toBeGreaterThan(0);
        expect(waterNodes.length).toBeGreaterThan(0);
        // Disjoint halves: no node rendered by one pass appears in the other.
        expect(landNodes.filter(n => waterNodes.includes(n))).toEqual([]);
    });
});
