// @maintained-by-ai 2026-12-16
// SettlementBuildingInspector (settlement-maps plan §9.4) — the selected
// building's edit panel: inline rename, Change type… (retype persists
// name/footprint/rotation), free-angle rotation (slider + 45° steps, which
// disarm autoFacing), the Auto-face toggle + one-shot "Snap to road" for
// manual buildings, cell-step resize steppers, footprint in FEET (through the
// doc's own feetPerCell — never a second scale source), hide/reveal and
// delete. Every control routes through the authoring service via callbacks —
// the panel holds no document logic of its own.
import {
    BUILDING_TYPES,
    getBuildingTypeDef,
    ROTATION_STEP_DEGREES,
} from '../../config/settlementConfig.js';
import { footprintFeet } from '../../services/maps/settlementGeometry.js';

function SettlementBuildingInspector({
    building,
    feetPerCell,
    indoorMaps = [],
    onRename,
    onRetype,
    onRotate,
    onToggleAutoFacing,
    onSnapToRoad,
    onResize,
    onToggleVisible,
    onLinkMap,
    onOpenBind,
    onDelete,
    onClose,
}) {
    const def = getBuildingTypeDef(building.type);
    const feet = footprintFeet(building, feetPerCell);
    const rotation = Number.isFinite(building.rotation) ? building.rotation : 0;
    const autoFacing = building.autoFacing === true;
    const hidden = building.visible === false;
    // The dangling-link face: a linkedMap the indoor list no longer carries
    // (deleted under the board) still shows in the select — honestly marked —
    // so the GM can see and clear it instead of it vanishing.
    const dangling = !!building.linkedMap && !indoorMaps.includes(building.linkedMap);

    return (
        <div className="settlement-inspector" data-testid="settlement-inspector">
            <div className="settlement-inspector-header">
                <i className={def ? def.icon : 'fa-solid fa-building'} aria-hidden="true"></i>
                <span>{def ? def.name : 'Unknown type'}</span>
                <button type="button" onClick={onClose} title="Close inspector" aria-label="Close inspector" data-testid="inspector-close">
                    <i className="fa-solid fa-times" aria-hidden="true"></i>
                </button>
            </div>

            <label className="settlement-inspector-field">
                <span>Name</span>
                <input
                    type="text"
                    value={building.name}
                    onChange={(e) => onRename(e.target.value)}
                    data-testid="inspector-name"
                />
            </label>

            <label className="settlement-inspector-field">
                <span>Type</span>
                <select
                    value={building.type}
                    onChange={(e) => onRetype(e.target.value)}
                    data-testid="inspector-type"
                >
                    {BUILDING_TYPES.map((type) => (
                        <option key={type.id} value={type.id}>{type.name}</option>
                    ))}
                </select>
            </label>

            <div className="settlement-inspector-field">
                <span>Rotation — {Math.round(rotation)}°</span>
                <div className="settlement-rotation-row">
                    <button type="button" onClick={() => onRotate(rotation - ROTATION_STEP_DEGREES)} title="Rotate 45° counter-clockwise" aria-label="Rotate 45 degrees counter-clockwise" data-testid="rotate-ccw">
                        <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
                    </button>
                    <input
                        type="range"
                        min="0"
                        max="359"
                        step="1"
                        value={Math.round(rotation)}
                        onChange={(e) => onRotate(Number(e.target.value))}
                        aria-label="Building rotation"
                        data-testid="inspector-rotation"
                    />
                    <button type="button" onClick={() => onRotate(rotation + ROTATION_STEP_DEGREES)} title="Rotate 45° clockwise" aria-label="Rotate 45 degrees clockwise" data-testid="rotate-cw">
                        <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
                    </button>
                </div>
            </div>

            <div className="settlement-inspector-toggles">
                <label>
                    <input
                        type="checkbox"
                        checked={autoFacing}
                        onChange={(e) => onToggleAutoFacing(e.target.checked)}
                        data-testid="inspector-autofacing"
                    />
                    {' '}Auto-face nearest road
                </label>
                {!autoFacing && (
                    <button type="button" onClick={onSnapToRoad} title="Face the nearest road once (stays manual)" data-testid="inspector-snap">
                        Snap to road
                    </button>
                )}
            </div>

            <div className="settlement-inspector-field">
                <span>Footprint — {building.w}×{building.h} cells · {feet.wFeet}×{feet.hFeet} ft</span>
                <div className="settlement-resize-row">
                    <button type="button" onClick={() => onResize(building.w - 1, building.h)} disabled={building.w <= 1} title="Narrower" aria-label="Narrower" data-testid="resize-w-dec">
                        <i className="fa-solid fa-left-right" aria-hidden="true"></i> −
                    </button>
                    <button type="button" onClick={() => onResize(building.w + 1, building.h)} title="Wider" aria-label="Wider" data-testid="resize-w-inc">
                        <i className="fa-solid fa-left-right" aria-hidden="true"></i> +
                    </button>
                    <button type="button" onClick={() => onResize(building.w, building.h - 1)} disabled={building.h <= 1} title="Shallower" aria-label="Shallower" data-testid="resize-h-dec">
                        <i className="fa-solid fa-up-down" aria-hidden="true"></i> −
                    </button>
                    <button type="button" onClick={() => onResize(building.w, building.h + 1)} title="Deeper" aria-label="Deeper" data-testid="resize-h-inc">
                        <i className="fa-solid fa-up-down" aria-hidden="true"></i> +
                    </button>
                </div>
            </div>

            {/* The building→interior link (settlement-maps plan §4 item 5.2):
                the picker offers INDOOR maps only (the clean hierarchy —
                settlement maps are reached from the outdoor POI lane, never
                from a building). The canonical unlinked shape is null. */}
            <div className="settlement-inspector-field">
                <span>Linked interior map</span>
                <select
                    value={building.linkedMap || ''}
                    onChange={(e) => onLinkMap(e.target.value || null)}
                    data-testid="inspector-linked-map"
                    aria-label="Linked interior map"
                >
                    <option value="">— None —</option>
                    {indoorMaps.map((m) => (
                        <option key={m} value={m}>{m}</option>
                    ))}
                    {dangling && (
                        <option value={building.linkedMap}>{building.linkedMap} (no longer exists)</option>
                    )}
                </select>
            </div>

            <div className="settlement-inspector-actions">
                <button type="button" onClick={onToggleVisible} data-testid="inspector-visibility">
                    <i className={`fa-solid ${hidden ? 'fa-eye' : 'fa-eye-slash'}`} aria-hidden="true"></i>
                    {' '}{hidden ? 'Reveal to players' : 'Hide from players'}
                </button>
                {typeof onOpenBind === 'function' && (
                    <button type="button" onClick={onOpenBind} data-testid="inspector-bind">
                        <i className="fa-solid fa-link" aria-hidden="true"></i> Story bindings…
                    </button>
                )}
                <button type="button" className="settlement-inspector-delete" onClick={onDelete} data-testid="inspector-delete">
                    <i className="fa-solid fa-trash" aria-hidden="true"></i> Delete
                </button>
            </div>
        </div>
    );
}

export default SettlementBuildingInspector;
