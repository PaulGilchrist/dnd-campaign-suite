
import { CELL_SIZE } from '../../config/mapConfig';
import { isWallRow } from '../../services/maps/effectiveWalls.js';

const GridAndWalls = ({ gridSize, walls, isLocalhost, fog, bgFill }) => {
    const SVG_SIZE = gridSize * CELL_SIZE;
    const TILE = CELL_SIZE * 2;
    const STONE = CELL_SIZE - 4; // 2px mortar seam per side, as the 3D flagstones

    return (
        <>
            {/* Flagstone floor pattern (map-visual-polish Phase 2 item 13): the
                void-black face was the audit's biggest indoor finding. Two
                stone tones in a checker over a mortar bed, cell-aligned so
                floor stones and the gameplay grid agree — the same language
                the 3D diorama's DataTexture floor carries. Theme law stays:
                .grid-bg CSS picks the pattern (dark) or parchment (light);
                an AUTHORED bgFill is map content and inlines over both. */}
            <defs>
                <pattern id="map-floor-stone" width={TILE} height={TILE} patternUnits="userSpaceOnUse">
                    <rect width={TILE} height={TILE} fill="#1f1f23" />
                    <rect x="2" y="2" width={STONE} height={STONE} fill="#34343c" />
                    <rect x={CELL_SIZE + 2} y="2" width={STONE} height={STONE} fill="#2d2d34" />
                    <rect x="2" y={CELL_SIZE + 2} width={STONE} height={STONE} fill="#2d2d34" />
                    <rect x={CELL_SIZE + 2} y={CELL_SIZE + 2} width={STONE} height={STONE} fill="#34343c" />
                </pattern>
            </defs>

            {/* Grid background — an AUTHORED bgFill is map content and always
                wins; with no authored fill the face is theme-owned CSS (.grid-bg,
                Map.css): flagstone pattern in the dark theme, parchment paper
                under light chrome (Item 7 F4 paper-face parity — the audit-era
                inline `bgFill || '#1a1a1a'` hardcode was what made the indoor
                board ignore the light theme entirely). */}
            <rect x="0" y="0" width={SVG_SIZE} height={SVG_SIZE} className="grid-bg" style={bgFill ? { fill: bgFill } : undefined} />

            {/* Machine-readable cell hitboxes: data-cell="gx,gy" lets automation
                locate a cell by id instead of measuring grid-bg viewBox math.
                fill:none (see .grid-cell) — invisible, pointer-events pass through. */}
            {Array.from({ length: gridSize * gridSize }, (_, i) => {
                const gx = i % gridSize;
                const gy = Math.floor(i / gridSize);
                return (
                    <rect
                        key={`cell-${gx},${gy}`}
                        x={gx * CELL_SIZE}
                        y={gy * CELL_SIZE}
                        width={CELL_SIZE}
                        height={CELL_SIZE}
                        className="grid-cell"
                        data-cell={`${gx},${gy}`}
                    />
                );
            })}

            {/* Vertical grid lines */}
            {Array.from({ length: gridSize + 1 }, (_, i) => (
                <line
                    key={`v-${i}`}
                    x1={i * CELL_SIZE}
                    y1="0"
                    x2={i * CELL_SIZE}
                    y2={SVG_SIZE}
                    className="grid-line"
                />
            ))}

            {/* Horizontal grid lines */}
            {Array.from({ length: gridSize + 1 }, (_, i) => (
                <line
                    key={`h-${i}`}
                    x1="0"
                    y1={i * CELL_SIZE}
                    x2={SVG_SIZE}
                    y2={i * CELL_SIZE}
                    className="grid-line"
                />
            ))}

            {/* Walls */}
            {/* Walls — isWallRow guard (survival, not validation): a foreign
                row can only come from a document poisoned before the server
                walls guard shipped; skipping it keeps one bad row from
                bricking the whole view through the ErrorBoundary (the split
                below throws on anything non-string). */}
            {Array.from(walls).filter(key => isWallRow(key) && (isLocalhost || !fog?.has(key))).map((key) => {
                const [gx, gy] = key.split(',').map(Number);
                return (
                    <rect
                        key={key}
                        x={gx * CELL_SIZE}
                        y={gy * CELL_SIZE}
                        width={CELL_SIZE}
                        height={CELL_SIZE}
                        className="wall-cell"
                        data-cell={key}
                    />
                );
            })}
        </>
    );
};

export default GridAndWalls;
