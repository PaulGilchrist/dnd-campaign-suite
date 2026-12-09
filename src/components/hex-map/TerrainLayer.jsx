import { useMemo } from 'react';
import { HEX_SIZE, TERRAIN_TYPES, DEFAULT_TERRAIN, isKnownTerrain } from '../../config/outdoorConfig.js';
import { getAllHexes, hexKey, hexToPixel, hexToSVGPath } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill } from '../../services/maps/hexColors.js';

const terrainLookup = {};
TERRAIN_TYPES.forEach(t => {
    terrainLookup[t.id] = { fill: t.fill, stroke: t.stroke };
});

// AA seam overlap (QA 2026-12-08 run BY, 130×150 max board): adjacent opaque
// hex fills tile the board edge-to-edge, and at fit-regime zoom the rasterizer
// under-covers the anti-aliased edges where three hexes meet at a zigzag
// vertex on SOME row boundaries — the dark page background leaks through as
// faint horizontal seam lines across the whole board (measured: fill at 75-81%
// coverage on those rows vs 100% elsewhere). Drawing each terrain hex 15%
// oversized about its centre makes neighbours OVERLAP instead of touch:
// overlapping opaque fills have no coverage deficit, so the seams die at every
// zoom >= fit (the overshoot in device pixels grows with zoom). 4.5 SVG units
// ≈ 1 device pixel at fit zoom — invisible; a same-colour stroke cannot cover
// the deficit (measured: width-2 stroke left it untouched) because the deficit
// zone is wider than a stroke's bleed. The grid stroke, hover preview and
// click mapping stay at nominal HEX_SIZE — only the fill tiles overlap.
export const TERRAIN_SEAM_OVERLAP = 1.15;
const TERRAIN_DRAW_SIZE = HEX_SIZE * TERRAIN_SEAM_OVERLAP;

function TerrainLayer({ hexCols, hexRows, terrain }) {
    const hexes = useMemo(() => {
        const allHexes = getAllHexes(hexCols, hexRows);
        return allHexes.map(({ col, row }) => {
            const key = hexKey(col, row);
            const storedId = terrain[key];
            const terrainId = storedId || DEFAULT_TERRAIN;
            const colors = terrainLookup[terrainId] || terrainLookup[DEFAULT_TERRAIN];
            const center = hexToPixel(col, row, HEX_SIZE);
            // Oversized about the nominal centre — see TERRAIN_SEAM_OVERLAP.
            const d = hexToSVGPath(center.x, center.y, TERRAIN_DRAW_SIZE);

            const fill = tintedTerrainFill(colors.fill, col, row);

            // Editor drift signal: a stored id outside TERRAIN_TYPES still fills
            // as plains (byte-identical fallback), but gets a ⚠ glyph so legacy /
            // API-injected unknown ids are visible instead of silent.
            const warning = storedId && !isKnownTerrain(storedId)
                ? { x: center.x, y: center.y }
                : null;

            return {
                key,
                d,
                fill,
                warning,
            };
        });
    }, [hexCols, hexRows, terrain]);

    return (
        <g className="terrain-layer">
            {hexes.map(({ key, d, fill }) => (
                <path
                    key={key}
                    d={d}
                    fill={fill}
                />
            ))}
            {hexes.filter(hex => hex.warning).map(({ key, warning }) => (
                <text
                    key={`warn-${key}`}
                    className="terrain-unknown-warning"
                    x={warning.x}
                    y={warning.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                >
                    ⚠
                </text>
            ))}
        </g>
    );
}

export default TerrainLayer;
