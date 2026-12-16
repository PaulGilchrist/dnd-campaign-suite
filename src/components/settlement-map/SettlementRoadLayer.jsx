// @maintained-by-ai 2026-12-16
// Settlement road layer (settlement-maps plan §3.1): painted CELL runs render
// as smoothed ribbons — the geometry module owns the curve law (Catmull-Rom
// through cell centers), so the render, the auto-facing query and the future
// generator all agree on where a road actually runs. Each road paints an edge
// pass under a surface pass (the round-cap ribbon reads as a worn street);
// width is in cells, surface picks the dirt/cobble treatment (config enums —
// a stored row without them rides the documented render defaults).
import { smoothRoadCenterline } from '../../services/maps/settlementGeometry.js';
import {
    SETTLEMENT_CELL_SIZE,
    ROAD_SURFACE_COLORS,
    DEFAULT_ROAD_SURFACE,
    DEFAULT_ROAD_WIDTH,
} from '../../config/settlementConfig.js';

const pathFromPoints = (points) =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');

function SettlementRoadLayer({ roads }) {
    return (
        <g className="settlement-road-layer" data-testid="settlement-road-layer">
            {(roads || []).map((road) => {
                const points = smoothRoadCenterline(road.cells);
                // A one-cell stub has no segment to smooth or ribbon — the
                // geometry law returns its center point only.
                if (points.length < 2) return null;
                const d = pathFromPoints(points);
                const colors = ROAD_SURFACE_COLORS[road.surface] || ROAD_SURFACE_COLORS[DEFAULT_ROAD_SURFACE];
                const width = (road.width || DEFAULT_ROAD_WIDTH) * SETTLEMENT_CELL_SIZE;
                return (
                    <g key={road.id} className="settlement-road">
                        <path
                            d={d}
                            fill="none"
                            stroke={colors.edge}
                            strokeWidth={width + 4}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                        <path
                            d={d}
                            fill="none"
                            stroke={colors.fill}
                            strokeWidth={width}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </g>
                );
            })}
        </g>
    );
}

export default SettlementRoadLayer;
