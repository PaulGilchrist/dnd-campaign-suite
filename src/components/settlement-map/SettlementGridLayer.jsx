// @maintained-by-ai 2026-12-16
// Settlement grid layer (settlement-maps plan §3.1): the ground fill + the
// square cell grid. One pattern tile serves every board size (a 120×120 board
// is ONE rect, not 242 line elements). Cell hover/coord readout arrives with
// the Phase-1 toolbar.
//
// P2-04: the ground gains a SUBTLE texture hint — a hand-authored deterministic
// mottle pattern (dark/light grass patches + dry specks, all inset from the
// tile edges so the 8-cell repeat never shows a cut seam) under the same grid.
// 2D is the AUTHORING surface (plan Phase 2 law): the mottle stays low-contrast
// so roads, footprints and the grid keep every pixel of priority. Hand-authored
// bytes (no runtime noise, no assets) — the SVG twin of the 3D settlement_ground
// kit's read, not its source.
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';

const GRID_PATTERN_ID = 'settlement-grid-pattern';
const GROUND_PATTERN_ID = 'settlement-ground-pattern';

// One 8×8-cell tile (320px): every shape inset ≥20px from the tile edges.
const GROUND_TILE = SETTLEMENT_CELL_SIZE * 8;
const GROUND_BASE = '#3e4636';
const GROUND_DARK = '#363e2d';
const GROUND_LIGHT = '#48523c';
const GROUND_SPECK = '#5a6349';

const GROUND_SHAPES = [
    { type: 'e', cx: 62, cy: 54, rx: 36, ry: 20, fill: GROUND_DARK, op: 0.45 },
    { type: 'e', cx: 196, cy: 110, rx: 42, ry: 24, fill: GROUND_DARK, op: 0.45 },
    { type: 'e', cx: 96, cy: 236, rx: 32, ry: 18, fill: GROUND_DARK, op: 0.45 },
    { type: 'e', cx: 258, cy: 262, rx: 38, ry: 22, fill: GROUND_DARK, op: 0.45 },
    { type: 'e', cx: 160, cy: 40, rx: 28, ry: 16, fill: GROUND_DARK, op: 0.4 },
    { type: 'e', cx: 120, cy: 80, rx: 30, ry: 18, fill: GROUND_LIGHT, op: 0.38 },
    { type: 'e', cx: 240, cy: 60, rx: 26, ry: 16, fill: GROUND_LIGHT, op: 0.38 },
    { type: 'e', cx: 60, cy: 160, rx: 34, ry: 20, fill: GROUND_LIGHT, op: 0.38 },
    { type: 'e', cx: 200, cy: 200, rx: 30, ry: 18, fill: GROUND_LIGHT, op: 0.38 },
    { type: 'e', cx: 280, cy: 150, rx: 24, ry: 14, fill: GROUND_LIGHT, op: 0.34 },
    { type: 'e', cx: 140, cy: 270, rx: 32, ry: 20, fill: GROUND_LIGHT, op: 0.38 },
    { type: 'c', cx: 40, cy: 110, r: 4, fill: GROUND_SPECK, op: 0.3 },
    { type: 'c', cx: 150, cy: 160, r: 3.5, fill: GROUND_SPECK, op: 0.3 },
    { type: 'c', cx: 230, cy: 30, r: 4, fill: GROUND_SPECK, op: 0.3 },
    { type: 'c', cx: 300, cy: 220, r: 3.5, fill: GROUND_SPECK, op: 0.3 },
    { type: 'c', cx: 80, cy: 290, r: 4, fill: GROUND_SPECK, op: 0.3 },
    { type: 'c', cx: 270, cy: 90, r: 3.5, fill: GROUND_SPECK, op: 0.3 },
];

function SettlementGridLayer({ gridSize }) {
    const size = gridSize * SETTLEMENT_CELL_SIZE;
    return (
        <g className="settlement-grid-layer">
            <defs>
                <pattern
                    id={GROUND_PATTERN_ID}
                    width={GROUND_TILE}
                    height={GROUND_TILE}
                    patternUnits="userSpaceOnUse"
                >
                    <rect width={GROUND_TILE} height={GROUND_TILE} fill={GROUND_BASE} />
                    {GROUND_SHAPES.map((s, i) => (s.type === 'e' ? (
                        <ellipse
                            key={i}
                            cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry}
                            fill={s.fill} opacity={s.op}
                        />
                    ) : (
                        <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill} opacity={s.op} />
                    )))}
                </pattern>
                <pattern
                    id={GRID_PATTERN_ID}
                    width={SETTLEMENT_CELL_SIZE}
                    height={SETTLEMENT_CELL_SIZE}
                    patternUnits="userSpaceOnUse"
                >
                    <path
                        d={`M ${SETTLEMENT_CELL_SIZE} 0 L 0 0 0 ${SETTLEMENT_CELL_SIZE}`}
                        fill="none"
                        stroke="rgba(255, 255, 255, 0.09)"
                        strokeWidth={1}
                    />
                </pattern>
            </defs>
            <rect width={size} height={size} fill={`url(#${GROUND_PATTERN_ID})`} data-testid="settlement-ground" />
            <rect width={size} height={size} fill={`url(#${GRID_PATTERN_ID})`} data-testid="settlement-grid" />
        </g>
    );
}

export default SettlementGridLayer;
