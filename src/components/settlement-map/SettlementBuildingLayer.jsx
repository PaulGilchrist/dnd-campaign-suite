// @maintained-by-ai 2026-12-16
// Settlement building layer (settlement-maps plan §3.1): each building row
// renders as its rotated footprint — the anchor cell + w×h cell footprint +
// the FREE-ANGLE rotation (owner ruling 7), drawn about the footprint center
// so any angle stays true. The roof ridge line is what makes rotation legible
// at a glance; the gold door tick sits on the facade the rotation convention
// calls "the door" (local +y = south at 0°). Area kinds (market square,
// cemetery) render as dashed ground treatments, never roofed footprints.
//
// Hidden buildings follow the shared HIDDEN_MARKER law (mapConfig.js):
// players never see the row at all; the GM sees it dimmed — the thieves'-
// hideout "legitimate front" mechanism.
import {
    getBuildingTypeDef,
    GENERIC_BUILDING_APPEARANCE,
    SETTLEMENT_CELL_SIZE,
} from '../../config/settlementConfig.js';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig.js';
import { buildingCenter } from '../../services/maps/settlementGeometry.js';

const AREA_ARCHETYPES = new Set(['plaza', 'graveyard']);
const ROOF_EDGE = '#26221c';
const DOOR_GOLD = '#f0d78c';

function SettlementBuildingLayer({ buildings, isLocalhost }) {
    return (
        <g className="settlement-building-layer" data-testid="settlement-building-layer">
            {(buildings || []).map((building) => {
                if (building.visible === false && !isLocalhost) return null;
                const def = getBuildingTypeDef(building.type) || GENERIC_BUILDING_APPEARANCE;
                const isArea = AREA_ARCHETYPES.has(def.archetype);
                const hidden = building.visible === false;
                const cell = SETTLEMENT_CELL_SIZE;
                const w = building.w * cell;
                const h = building.h * cell;
                const center = buildingCenter(building);
                const rotation = Number.isFinite(building.rotation) ? building.rotation : 0;
                return (
                    <g
                        key={building.id}
                        className="settlement-building"
                        data-building-type={building.type}
                        transform={`translate(${(center.x * cell).toFixed(2)}, ${(center.y * cell).toFixed(2)}) rotate(${rotation})`}
                        opacity={hidden ? HIDDEN_MARKER_OPACITY : undefined}
                    >
                        <rect
                            x={-w / 2}
                            y={-h / 2}
                            width={w}
                            height={h}
                            rx={3}
                            fill={def.roof}
                            stroke={isArea ? def.wall : ROOF_EDGE}
                            strokeWidth={isArea ? 2 : 2.5}
                            strokeDasharray={isArea ? '6 4' : undefined}
                        />
                        {!isArea && (
                            <>
                                <line
                                    x1={-w / 2 + 4}
                                    y1={0}
                                    x2={w / 2 - 4}
                                    y2={0}
                                    stroke={ROOF_EDGE}
                                    strokeWidth={1.5}
                                    opacity={0.55}
                                />
                                <line
                                    x1={-5}
                                    y1={h / 2}
                                    x2={5}
                                    y2={h / 2}
                                    stroke={DOOR_GOLD}
                                    strokeWidth={3.5}
                                    strokeLinecap="round"
                                />
                            </>
                        )}
                        {/* The name counter-rotates about the center — legible
                            at every building angle. */}
                        <text
                            transform={`rotate(${-rotation})`}
                            textAnchor="middle"
                            y={4}
                            className="settlement-building-label"
                        >
                            {building.name}
                        </text>
                    </g>
                );
            })}
        </g>
    );
}

export default SettlementBuildingLayer;
