import { useMemo } from 'react';
import { HEX_SIZE, TERRAIN_TYPES } from '../../config/outdoorConfig.js';
import { getAllHexes, hexKey, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { tintedTerrainFill, shoreTerrainFill, midShoreTerrainFill } from '../../services/maps/hexColors.js';

// Water half of the terrain board (owner law 2026-12-10, river-water occlusion):
// rendered ABOVE RiverLayer in HexMap so a river entering a lake is covered by
// the water fill at the shoreline — the river reads as flowing INTO the water
// with ZERO overlap of the two blues, no muddy bank halo and no blunt stroke cap
// mid-lake. Water hemmed only by board edges stays open-water fill; a water hex
// touching ANY land neighbour (inside the board) paints the lifted shore tint.
// Fill-level only — the owner law 2026-12-08 tile geometry (one colour per
// bordered hex, zero overlap, nominal HEX_SIZE) is untouched.
//
// P2-03 coast blending: the shore band gains a MID tier — water hexes TWO steps
// from land get half the lift (midShoreTerrainFill), so a coast reads as a soft
// gradient across hex steps (open → mid → shore) instead of one lifted band cut
// against flat blue. Deterministic, fill-level only, same law as the shore tint.
//
// Water wave dashes are NOT drawn here: they ride the waterOnly
// TerrainDetailLayer pass mounted directly above this layer, so the surface
// texture survives the occlusion without duplicating the culling/zoom-gate math.

const WATER_FILL = TERRAIN_TYPES.find(t => t.id === 'water').fill;

// Is ANY land hex within `maxSteps` hops (board-interior neighbours only)?
// Breadth-first over the offset lattice; the seen-set keeps a 2-step probe to
// one pass per hex. maxSteps 1 reproduces the old touchesLand rule exactly.
// `bounds` carries the grid so the signature stays under the params ratchet.
function touchesLandWithin(terrain, col, row, bounds, maxSteps) {
    let frontier = [[col, row]];
    const seen = new Set([hexKey(col, row)]);
    for (let step = 1; step <= maxSteps; step += 1) {
        const next = [];
        for (const [c, r] of frontier) {
            for (const n of offsetNeighbors(c, r)) {
                if (n.col < 0 || n.col >= bounds.hexCols || n.row < 0 || n.row >= bounds.hexRows) continue;
                const k = hexKey(n.col, n.row);
                if (seen.has(k)) continue;
                seen.add(k);
                if (terrain[k] !== 'water') return true;
                next.push([n.col, n.row]);
            }
        }
        frontier = next;
    }
    return false;
}

// The three-tier water fill law (P2-03): shore (1 step from land) → mid (2
// steps) → open. Module-level so the useMemo body stays a map call.
function waterFillFor(terrain, bounds, col, row) {
    if (touchesLandWithin(terrain, col, row, bounds, 1)) {
        return shoreTerrainFill(WATER_FILL, col, row);
    }
    if (touchesLandWithin(terrain, col, row, bounds, 2)) {
        return midShoreTerrainFill(WATER_FILL, col, row);
    }
    return tintedTerrainFill(WATER_FILL, col, row);
}

function WaterLayer({ hexCols, hexRows, terrain }) {
    const hexes = useMemo(() => {
        const bounds = { hexCols, hexRows };
        const allHexes = getAllHexes(hexCols, hexRows);
        return allHexes.reduce((out, { col, row }) => {
            const key = hexKey(col, row);
            if (terrain[key] !== 'water') return out;
            const center = hexToPixel(col, row, HEX_SIZE);
            const d = hexToSVGPath(center.x, center.y, HEX_SIZE);
            out.push({ key, d, fill: waterFillFor(terrain, bounds, col, row) });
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
