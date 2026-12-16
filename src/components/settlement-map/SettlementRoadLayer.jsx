// @maintained-by-ai 2026-12-16
// Settlement road layer (settlement-maps plan §3.1): painted CELL runs render
// as smoothed ribbons — the geometry module owns the curve law (Catmull-Rom
// through cell centers), so the render, the auto-facing query and the future
// generator all agree on where a road actually runs. Each road paints an edge
// pass under a surface pass (the round-cap ribbon reads as a worn street);
// width is in cells, surface picks the dirt/cobble treatment (config enums —
// a stored row without them rides the documented render defaults).
//
// The junction laws (plan §9.14, render-only): roads paint in MERGE ORDER —
// an ending road (its endpoint inside another road's band) paints UNDER the
// road it merges into, so its cap and dark edge never cross the through
// road's surface — and a tip that stopped short of the target's surface band
// is DRAWN extended to the target's centerline (burial), so the through
// road's surface covers the end whatever the paint precision.
import { roadMergeOrder, roadRenderPoints } from '../../services/maps/settlementGeometry.js';
import {
    SETTLEMENT_CELL_SIZE,
    ROAD_SURFACE_COLORS,
    DEFAULT_ROAD_SURFACE,
    DEFAULT_ROAD_WIDTH,
} from '../../config/settlementConfig.js';

// The geometry law returns CELL-space center points (gx+0.5); the board's
// viewBox is in PIXELS — the render layer owns that one conversion (the
// Phase-2 authoring gate caught the layer shipping raw cell coords: the whole
// network collapsed into a corner blob at 40:1).
const pathFromPoints = (points) =>
    points.map((p, i) => {
        const x = p.x * SETTLEMENT_CELL_SIZE;
        const y = p.y * SETTLEMENT_CELL_SIZE;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(' ');

// Phase 2 authoring props (plan §9.4): `onRoadPointerDown` selects the road
// in the select lane (GM only — visitors get no handler); `selectedRoadId`
// brightens the edge pass so the selection reads on dirt AND cobble.
function SettlementRoadLayer({ roads, onRoadPointerDown, selectedRoadId }) {
    const ordered = roadMergeOrder(roads);
    return (
        <g className="settlement-road-layer" data-testid="settlement-road-layer">
            {ordered.map((road) => {
                const points = roadRenderPoints(road, roads);
                // A one-cell stub has no segment to smooth or ribbon — the
                // geometry law returns its center point only.
                if (points.length < 2) return null;
                const d = pathFromPoints(points);
                const colors = ROAD_SURFACE_COLORS[road.surface] || ROAD_SURFACE_COLORS[DEFAULT_ROAD_SURFACE];
                const width = (road.width || DEFAULT_ROAD_WIDTH) * SETTLEMENT_CELL_SIZE;
                const selected = selectedRoadId === road.id;
                return (
                    <g
                        key={road.id}
                        className={`settlement-road${selected ? ' settlement-road-selected' : ''}`}
                        data-road-id={road.id}
                        onPointerDown={onRoadPointerDown ? (e) => onRoadPointerDown(e, road) : undefined}
                    >
                        <path
                            d={d}
                            fill="none"
                            stroke={selected ? '#f0d78c' : colors.edge}
                            strokeWidth={width + (selected ? 7 : 4)}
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
