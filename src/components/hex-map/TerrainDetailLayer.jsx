// Zoom-gated, viewport-culled terrain texture/decoration layer
// (map-visual-polish Phase 1). Renders the deterministic per-hex motifs from
 // services/maps/terrainDetail.js for the hexes inside the current view window
 // (plus a margin), ABOVE the base terrain fills and BELOW rivers/grid/roads:
 // terrain reads as ground instead of flat mosaic at play zoom, and border
 // decorations bridge terrain seams organically — the 2D counterpart of the 3D
 // diorama's decoration density.
//
// OWNER LAW 2026-12-10 (river-water occlusion): two passes of this one component
// bracket the water fill. The default pass skips water hexes (land motifs stay
// BELOW the river layer); the `waterOnly` pass renders ONLY water motifs and is
// mounted directly ABOVE WaterLayer, so the wave dashes keep reading on the water
// surface after the water fill occludes the rivers underneath it.
//
// Performance law: 19.5k-hex boards pay NOTHING at overview zoom (zoom <
 // DETAIL_MIN_ZOOM renders null) and only the visible window at play zoom —
 // the row/col range is derived from the view bounds directly (no full-board
 // scan per pan/zoom event).
//
// Tile-geometry law (owner 2026-12-08) untouched: this layer never fills,
 // strokes, or overlaps a terrain tile; motifs are decoration inside each hex.

import { useMemo } from 'react';
import { hexToPixel, hexKey } from '../../services/maps/hexMapUtils.js';
import { HEX_SIZE, DEFAULT_TERRAIN } from '../../config/outdoorConfig.js';
import { DETAIL_MIN_ZOOM, detailMotifsForHex } from '../../services/maps/terrainDetail.js';

const COL_W = Math.sqrt(3) * HEX_SIZE;
const ROW_H = 1.5 * HEX_SIZE;
const MARGIN = HEX_SIZE * 2;

function TerrainDetailLayer({ hexCols, hexRows, terrain, zoom, viewBounds, waterOnly = false }) {
    const { x: vbX, y: vbY, w: vbW = 0, h: vbH = 0 } = viewBounds || {};

    const cells = useMemo(() => {
        if (vbX === undefined || vbY === undefined) return [];
        if (!(zoom >= DETAIL_MIN_ZOOM)) return [];
        const out = [];
        const rowMin = Math.max(0, Math.floor((vbY - MARGIN) / ROW_H) - 1);
        const rowMax = Math.min(hexRows - 1, Math.ceil((vbY + vbH + MARGIN) / ROW_H) + 1);
        const colMin = Math.max(0, Math.floor((vbX - MARGIN) / COL_W) - 1);
        const colMax = Math.min(hexCols - 1, Math.ceil((vbX + vbW + MARGIN) / COL_W) + 1);
        for (let row = rowMin; row <= rowMax; row++) {
            for (let col = colMin; col <= colMax; col++) {
                const { x, y } = hexToPixel(col, row, HEX_SIZE);
                if (x < vbX - MARGIN || x > vbX + vbW + MARGIN) continue;
                if (y < vbY - MARGIN || y > vbY + vbH + MARGIN) continue;
                const id = terrain[hexKey(col, row)] || DEFAULT_TERRAIN;
                // Each pass owns one half of the board: the default pass is the
                // land pass (below rivers), waterOnly is the water-surface pass
                // (above WaterLayer's fill) — owner law 2026-12-10.
                if (waterOnly ? id !== 'water' : id === 'water') continue;
                out.push({
                    key: hexKey(col, row),
                    motifs: detailMotifsForHex(id, col, row, HEX_SIZE),
                });
            }
        }
        return out;
    }, [hexCols, hexRows, terrain, zoom, vbX, vbY, vbW, vbH, waterOnly]);

    if (cells.length === 0) return null;

    return (
        <g className="terrain-detail-layer" pointerEvents="none">
            {cells.map(({ key, motifs }) => motifs.map((m, i) => (m.shape === 'circle' ? (
                <circle
                    key={`${key}-${i}`}
                    cx={m.cx}
                    cy={m.cy}
                    r={m.r}
                    fill={m.fill}
                    opacity={m.op === undefined ? 1 : m.op}
                />
            ) : (
                <path
                    key={`${key}-${i}`}
                    d={m.d}
                    fill="none"
                    stroke={m.stroke}
                    strokeWidth={m.sw === undefined ? 1 : m.sw}
                    opacity={m.op === undefined ? 1 : m.op}
                    strokeLinecap="round"
                />
            ))))}
        </g>
    );
}

export default TerrainDetailLayer;
