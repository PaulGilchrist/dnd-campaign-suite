import { useMemo } from 'react';
import { HEX_SIZE } from '../../config/outdoorConfig.js';
import { hexToPixel, offsetNeighbors, isValidHexKey, parseHexKey, decomposeHexChain, buildWindingPathDescriptor } from '../../services/maps/hexMapUtils.js';

function inBounds(n, hexCols, hexRows) {
    return n.col >= 0 && n.col < hexCols && n.row >= 0 && n.row < hexRows;
}

// Legacy/corrupt docs can carry junk rows (objects, stray strings) in
// rivers — pre-screen with the shared validator so one bad row skips itself
// instead of throwing and hard-locking the editor behind the ErrorBoundary
// (backlog 2026-11-02 BD).
function toRiverKeys(rivers) {
    return rivers.filter((key) => {
        if (isValidHexKey(key)) return true;
        console.error(`RiverLayer: skipping malformed river entry ${JSON.stringify(key) ?? String(key)} (expected a "col,row" hex-key string)`);
        return false;
    });
}

function buildRiverChains(rivers, hexCols, hexRows) {
    const keys = toRiverKeys(rivers);
    const riverSet = new Set(keys);
    const visited = new Set();
    const chains = [];

    // Group into connected chains
    for (const key of keys) {
        if (visited.has(key)) continue;
        const chain = [];
        const stack = [key];
        visited.add(key);
        while (stack.length > 0) {
            const cur = stack.pop();
            const { col, row } = parseHexKey(cur);
            chain.push({ col, row });
            for (const n of offsetNeighbors(col, row)) {
                if (!inBounds(n, hexCols, hexRows)) continue;
                const nk = `${n.col},${n.row}`;
                if (riverSet.has(nk) && !visited.has(nk)) {
                    visited.add(nk);
                    stack.push(nk);
                }
            }
        }
        chains.push(chain);
    }

    return chains;
}

function buildRiverGraphics(chains) {
    const paths = [];
    const fills = [];

    // Build winding path for each chain plus circle fills for isolated hexes
    for (const [chainIndex, chain] of chains.entries()) {
        if (chain.length === 1) {
            // Isolated hex — just draw a circle fill
            const { col, row } = chain[0];
            const c = hexToPixel(col, row, HEX_SIZE);
            fills.push(
                <circle key={`fill-${col},${row}`} cx={c.x} cy={c.y} r={4} fill="rgba(60, 130, 210, 0.45)" />
            );
            continue;
        }

        // A branching chain decomposes into corridor segments (junction-to-
        // junction), so every tributary keeps its own stroke instead of the
        // single-spine walk dropping everything past the fork; a plain chain
        // yields exactly one segment. Keys are index-based because segments
        // of one fork share their junction start hex.
        decomposeHexChain(chain).forEach((segment, segIndex) => {
            const desc = buildWindingPathDescriptor(segment, HEX_SIZE, '#3A82D2', 2.5, 12);
            if (desc && desc.path) {
                paths.push(
                    <path
                        key={`river-${chainIndex}-${segIndex}`}
                        d={desc.path}
                        fill="none"
                        stroke={desc.stroke}
                        strokeWidth={desc.strokeWidth}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                );
            }
        });

        // Soft fill under each river hex
        for (const h of chain) {
            const c = hexToPixel(h.col, h.row, HEX_SIZE);
            fills.push(
                <circle key={`fill-${h.col},${h.row}`} cx={c.x} cy={c.y} r={4} fill="rgba(60, 130, 210, 0.35)" />
            );
        }
    }

    return { paths, fills };
}

function RiverLayer({ rivers, hexCols, hexRows }) {
    const elements = useMemo(() => {
        if (!rivers || rivers.length === 0) return null;
        const built = buildRiverGraphics(buildRiverChains(rivers, hexCols, hexRows));
        // Every row malformed → nothing left to draw; skip the empty layer
        // entirely, mirroring the empty-array no-op.
        return built.paths.length || built.fills.length ? built : null;
    }, [rivers, hexCols, hexRows]);

    if (!elements) return null;

    return (
        <g className="river-layer">
            {elements.paths}
            {elements.fills}
        </g>
    );
}

export default RiverLayer;