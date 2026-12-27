// @maintained-by-ai 2026-12-16
// Settlement building palette (settlement-maps plan §9.4) — the POIPanel
// precedent restated for click-to-place: every registry type as a row (icon +
// Title Case name + description tooltip); clicking arms that type and the
// select lane places it on the next board click (default footprint, name =
// the registry label, autoFacing on). The armed row stays highlighted so the
// GM always knows what the cursor carries; clicking it again disarms.
// Rows render ALPHABETICAL BY NAME (owner 2026-12-27 — the outdoor POI panel's
// sorted-rows ruling restated here); BUILDING_TYPES stays in requirement
// order as the canonical registry.
import { BUILDING_TYPES } from '../../config/settlementConfig.js';

const PALETTE_ORDER = [...BUILDING_TYPES].sort((a, b) => a.name.localeCompare(b.name));

function SettlementBuildingPalette({ armedType, onArmType, onClose }) {
    return (
        <div className="settlement-palette" data-testid="settlement-palette">
            <div className="settlement-palette-header">
                <span>Buildings</span>
                <button type="button" onClick={onClose} title="Close palette" aria-label="Close palette" data-testid="palette-close">
                    <i className="fa-solid fa-times" aria-hidden="true"></i>
                </button>
            </div>
            <div className="settlement-palette-list">
                {PALETTE_ORDER.map((type) => (
                    <button
                        key={type.id}
                        type="button"
                        className={`settlement-palette-item${armedType === type.id ? ' palette-item-armed' : ''}`}
                        onClick={() => onArmType(type.id)}
                        title={type.description}
                        data-building-type={type.id}
                        data-testid={`palette-${type.id}`}
                    >
                        <i className={type.icon} aria-hidden="true"></i>
                        <span className="settlement-palette-name">{type.name}</span>
                        <span className="settlement-palette-footprint">
                            {type.defaultFootprint.w}×{type.defaultFootprint.h}
                        </span>
                    </button>
                ))}
            </div>
            <div className="settlement-palette-hint">
                Click a type, then click the board to place. Esc disarms.
            </div>
        </div>
    );
}

export default SettlementBuildingPalette;
