import { useMemo } from 'react';
import { HEX_SIZE, TERRAIN_TYPES, DEFAULT_TERRAIN, isKnownTerrain } from '../../config/outdoorConfig.js';
import { getAllHexes, hexKey, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill, shoreTerrainFill } from '../../services/maps/hexColors.js';

const terrainLookup = {};
TERRAIN_TYPES.forEach(t => {
    terrainLookup[t.id] = { fill: t.fill, stroke: t.stroke };
});

// OWNER LAW 2026-12-08: one terrain colour per bordered hex, ZERO tile overlap — fill tiles stay at nominal HEX_SIZE (04fa9fdde seam-overlap fully rolled back; faint AA seams accepted by owner, never re-add overlap/clip/stroke workarounds).

// Shoreline rule (map-visual-polish Phase 1): a water hex touching ANY land
// neighbour (inside the board) paints the lifted shore tint; water hemmed only
// by board edges stays open-water fill. Fill-level only — tile geometry law
// above untouched. Missing/unknown neighbour ids fall back to plains = land,
// matching the base-fill fallback below.
function touchesLand(terrain, col, row, hexCols, hexRows) {
    for (const n of offsetNeighbors(col, row)) {
        if (n.col < 0 || n.col >= hexCols || n.row < 0 || n.row >= hexRows) continue;
        if (terrain[hexKey(n.col, n.row)] !== 'water') return true;
    }
    return false;
}

function TerrainLayer({ hexCols, hexRows, terrain }) {
    const hexes = useMemo(() => {
        const allHexes = getAllHexes(hexCols, hexRows);
        return allHexes.map(({ col, row }) => {
            const key = hexKey(col, row);
            const storedId = terrain[key];
            const terrainId = storedId || DEFAULT_TERRAIN;
            const colors = terrainLookup[terrainId] || terrainLookup[DEFAULT_TERRAIN];
            const center = hexToPixel(col, row, HEX_SIZE);
            const d = hexToSVGPath(center.x, center.y, HEX_SIZE);

            const fill = terrainId === 'water' && touchesLand(terrain, col, row, hexCols, hexRows)
                ? shoreTerrainFill(colors.fill, col, row)
                : tintedTerrainFill(colors.fill, col, row);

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
