// @maintained-by-ai 2026-12-16
// Settlement grid layer (settlement-maps plan §3.1): the ground fill + the
// square cell grid. One pattern tile serves every board size (a 120×120 board
// is ONE rect, not 242 line elements). Cell hover/coord readout arrives with
// the Phase-1 toolbar.
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';

const GRID_PATTERN_ID = 'settlement-grid-pattern';

function SettlementGridLayer({ gridSize }) {
    const size = gridSize * SETTLEMENT_CELL_SIZE;
    return (
        <g className="settlement-grid-layer">
            <defs>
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
            <rect width={size} height={size} fill="#3e4636" />
            <rect width={size} height={size} fill={`url(#${GRID_PATTERN_ID})`} data-testid="settlement-grid" />
        </g>
    );
}

export default SettlementGridLayer;
