// @maintained-by-ai 2026-12-16
// Settlement building layer (settlement-maps plan §3.1 + Phase 1 art): each
// building renders its Phase-1 top-down ORTHOGRAPHIC sprite (settlementSprites)
// when art exists, else the generic tinted footprint face (the poison guard —
// unknown/un-arted types, never a crash). The sprite is stretched across the
// w×h footprint inside the rotated group, so the free-angle rotation (ruling 7)
// turns the whole plan view about the footprint center; the ortho projection is
// what keeps that rotation geometrically true at any angle.
//
// Hidden buildings follow the shared HIDDEN_MARKER law (mapConfig.js): players
// never see the row at all; the GM sees it dimmed — the thieves'-hideout
// "legitimate front" mechanism.
import {
    getBuildingTypeDef,
    GENERIC_BUILDING_APPEARANCE,
    SETTLEMENT_CELL_SIZE,
} from '../../config/settlementConfig.js';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig.js';
import { buildingCenter } from '../../services/maps/settlementGeometry.js';
import { settlementSpriteHref } from '../../services/maps/settlementSprites.js';

const AREA_ARCHETYPES = new Set(['plaza', 'graveyard']);
const ROOF_EDGE = '#26221c';
const DOOR_GOLD = '#f0d78c';

// The footprint face: sprite art when it resolves, else the generic tinted
// rect (+ ridge line and door tick for roofed kinds). Area kinds (market
// square, cemetery) render as dashed ground treatments, never a roofed face.
// Hoisted out of the map callback to keep the layer under the complexity cap.
function SettlementBuildingFace({ building, def, isArea, cell }) {
    const sprite = settlementSpriteHref(building.type);
    const w = building.w * cell;
    const h = building.h * cell;
    if (sprite) {
        return (
            <image
                className="settlement-building-sprite"
                href={sprite}
                x={-w / 2}
                y={-h / 2}
                width={w}
                height={h}
                preserveAspectRatio="none"
            />
        );
    }
    return (
        <>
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
        </>
    );
}

// Phase 2 authoring props (plan §9.4): `onBuildingPointerDown` arms the
// select-lane drag/selection (the GM only — the visitor's press rides the
// SAME seam into the read-only popover lane in the board controls, since a
// click event can never survive the pan's pointer capture); `selectedId`
// draws the selection outline; `dragPreview` ({ id, x, y } — the live anchor
// mid-drag) overrides ONE building's anchor so the drag follows the cursor
// without touching the document; `onResizePointerDown` arms the SE corner
// handle (plan §4 "cell-step handles") — the anchor corner is the resize's
// fixed point.
function SettlementBuildingLayer({
    buildings, isLocalhost, onBuildingPointerDown, onResizePointerDown, selectedId, dragPreview,
}) {
    return (
        <g className="settlement-building-layer" data-testid="settlement-building-layer">
            {(buildings || []).map((building) => {
                if (building.visible === false && !isLocalhost) return null;
                const def = getBuildingTypeDef(building.type) || GENERIC_BUILDING_APPEARANCE;
                const isArea = AREA_ARCHETYPES.has(def.archetype);
                const hidden = building.visible === false;
                const cell = SETTLEMENT_CELL_SIZE;
                const preview = dragPreview && dragPreview.id === building.id ? dragPreview : null;
                const center = buildingCenter(preview ? { ...building, x: preview.x, y: preview.y } : building);
                const rotation = Number.isFinite(building.rotation) ? building.rotation : 0;
                const selected = selectedId === building.id;
                return (
                    <g
                        key={building.id}
                        className={`settlement-building${selected ? ' settlement-building-selected' : ''}`}
                        data-building-type={building.type}
                        data-building-id={building.id}
                        transform={`translate(${(center.x * cell).toFixed(2)}, ${(center.y * cell).toFixed(2)}) rotate(${rotation})`}
                        opacity={hidden ? HIDDEN_MARKER_OPACITY : undefined}
                        onPointerDown={onBuildingPointerDown ? (e) => onBuildingPointerDown(e, building) : undefined}
                    >
                        <SettlementBuildingFace building={building} def={def} isArea={isArea} cell={cell} />
                        {selected && (
                            <rect
                                className="settlement-selection-outline"
                                x={-building.w * cell / 2}
                                y={-building.h * cell / 2}
                                width={building.w * cell}
                                height={building.h * cell}
                                rx={3}
                            />
                        )}
                        {selected && onResizePointerDown && (
                            <rect
                                className="settlement-resize-handle"
                                data-testid="building-resize-handle"
                                x={building.w * cell / 2 - 6}
                                y={building.h * cell / 2 - 6}
                                width={12}
                                height={12}
                                onPointerDown={(e) => onResizePointerDown(e, building)}
                            />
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