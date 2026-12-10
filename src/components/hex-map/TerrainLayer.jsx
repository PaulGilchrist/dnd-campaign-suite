import { useMemo } from 'react';
import { HEX_SIZE, TERRAIN_TYPES, DEFAULT_TERRAIN, isKnownTerrain } from '../../config/outdoorConfig.js';
import { getAllHexes, hexKey, hexToPixel, hexToSVGPath } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill } from '../../services/maps/hexColors.js';

const terrainLookup = {};
TERRAIN_TYPES.forEach(t => {
    terrainLookup[t.id] = { fill: t.fill, stroke: t.stroke };
});

// OWNER LAW 2026-12-08: one terrain colour per bordered hex, ZERO tile overlap — fill tiles stay at nominal HEX_SIZE (04fa9fdde seam-overlap fully rolled back; faint AA seams accepted by owner, never re-add overlap/clip/stroke workarounds).

// OWNER LAW 2026-12-10 (river-water occlusion): this layer paints the LAND half
// of the board only. Water hexes (stored id 'water') render NOTHING here —
// WaterLayer draws them ABOVE RiverLayer so a river entering a lake is occluded
// by the water fill at the shoreline instead of overlapping it with a muddy
// bank halo (the river look law's Phase-1 palette was tuned against land
// backgrounds and collapsed over water). Land motifs stay in TerrainDetailLayer;
// water wave dashes ride the waterOnly TerrainDetailLayer pass above WaterLayer.

function TerrainLayer({ hexCols, hexRows, terrain }) {
    const hexes = useMemo(() => {
        const allHexes = getAllHexes(hexCols, hexRows);
        return allHexes.reduce((out, { col, row }) => {
            const key = hexKey(col, row);
            const storedId = terrain[key];
            if (storedId === 'water') return out; // WaterLayer owns water hexes from 2026-12-10
            const terrainId = storedId || DEFAULT_TERRAIN;
            const colors = terrainLookup[terrainId] || terrainLookup[DEFAULT_TERRAIN];
            const center = hexToPixel(col, row, HEX_SIZE);
            const d = hexToSVGPath(center.x, center.y, HEX_SIZE);

            // Editor drift signal: a stored id outside TERRAIN_TYPES still fills
            // as plains (byte-identical fallback), but gets a ⚠ glyph so legacy /
            // API-injected unknown ids are visible instead of silent.
            const warning = storedId && !isKnownTerrain(storedId)
                ? { x: center.x, y: center.y }
                : null;

            out.push({ key, d, fill: tintedTerrainFill(colors.fill, col, row), warning });
            return out;
        }, []);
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
