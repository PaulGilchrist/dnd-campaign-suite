import { useMemo } from 'react';
import { HEX_SIZE, TERRAIN_TYPES } from '../../config/outdoorConfig.js';
import { getAllHexes, hexKey, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill, shoreTerrainFill } from '../../services/maps/hexColors.js';

// Water half of the terrain board (owner law 2026-12-10, river-water occlusion):
// rendered ABOVE RiverLayer in HexMap so a river entering a lake is covered by
// the water fill at the shoreline — the river reads as flowing INTO the water
// with ZERO overlap of the two blues, no muddy bank halo and no blunt stroke cap
// mid-lake. Water hemmed only by board edges stays open-water fill; a water hex
// touching ANY land neighbour (inside the board) paints the lifted shore tint.
// Fill-level only — the owner law 2026-12-08 tile geometry (one colour per
// bordered hex, zero overlap, nominal HEX_SIZE) is untouched.
//
// Water wave dashes are NOT drawn here: they ride the waterOnly
// TerrainDetailLayer pass mounted directly above this layer, so the surface
// texture survives the occlusion without duplicating the culling/zoom-gate math.

const WATER_FILL = TERRAIN_TYPES.find(t => t.id === 'water').fill;

function touchesLand(terrain, col, row, hexCols, hexRows) {
    for (const n of offsetNeighbors(col, row)) {
        if (n.col < 0 || n.col >= hexCols || n.row < 0 || n.row >= hexRows) continue;
        if (terrain[hexKey(n.col, n.row)] !== 'water') return true;
    }
    return false;
}

function WaterLayer({ hexCols, hexRows, terrain }) {
    const hexes = useMemo(() => {
        const allHexes = getAllHexes(hexCols, hexRows);
        return allHexes.reduce((out, { col, row }) => {
            const key = hexKey(col, row);
            if (terrain[key] !== 'water') return out;
            const center = hexToPixel(col, row, HEX_SIZE);
            const d = hexToSVGPath(center.x, center.y, HEX_SIZE);
            const fill = touchesLand(terrain, col, row, hexCols, hexRows)
                ? shoreTerrainFill(WATER_FILL, col, row)
                : tintedTerrainFill(WATER_FILL, col, row);
            out.push({ key, d, fill });
            return out;
        }, []);
    }, [hexCols, hexRows, terrain]);

    if (hexes.length === 0) return null;

    return (
        <g className="water-layer">
            {hexes.map(({ key, d, fill }) => (
                <path
                    key={key}
                    d={d}
                    fill={fill}
                />
            ))}
        </g>
    );
}

export default WaterLayer;
