// @maintained-by-ai 2026-12-16
// SettlementMap — the THIRD map board (settlement-maps plan §3.1). Dispatch
// target for `mapData.type === 'settlement'` from Map.jsx (the HexMap branch
// is the precedent: Map.jsx's indoor loader stays mounted and inert — its
// dirty gate never writes a doc this board owns — and this component carries
// its own loader on the same file + SSE lanes).
//
// Phase 0 face: read-everywhere board (grid + smoothed roads + building
// footprints), GM save lane behind the loader, shared back-button + save-
// status chrome. Phase 1 adds the authoring tools; Phase 2 the token layer.
import Subscriber from '../common/Subscriber.jsx';
import MapSaveStatus from '../map/MapSaveStatus.jsx';
import { backToMapLabel } from '../../services/maps/backToMapLabel.js';
import { SETTLEMENT_CELL_SIZE } from '../../config/settlementConfig.js';
import useSettlementMapLoader from './hooks/useSettlementMapLoader.js';
import SettlementGridLayer from './SettlementGridLayer.jsx';
import SettlementRoadLayer from './SettlementRoadLayer.jsx';
import SettlementBuildingLayer from './SettlementBuildingLayer.jsx';
import './SettlementMap.css';

function SettlementMap({ campaignName, mapName, parentDisplayName, onBack, backMapTarget, isLocalhost = true }) {
    const {
        mapData, loading, loadError, saveFailed, flushSave, handleSSEEvent,
    } = useSettlementMapLoader({ campaignName, mapName, isLocalhost });

    const backLabel = backToMapLabel(backMapTarget);

    if (loading) {
        return (
            <div className="settlement-map" data-testid="map-editor">
                <div className="settlement-map-loading">Loading settlement map…</div>
            </div>
        );
    }

    if (loadError || !mapData) {
        return (
            <div className="settlement-map" data-testid="map-editor">
                <div className="settlement-map-toolbar">
                    <button onClick={onBack} title={backLabel} aria-label={backLabel} className="no-print">
                        <i className="fa-solid fa-arrow-left"></i>
                    </button>
                    <span className="settlement-map-title">{parentDisplayName || mapName}</span>
                </div>
                <div className="settlement-map-error" role="alert">
                    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                    {' '}{loadError || 'Map could not be loaded.'}
                </div>
            </div>
        );
    }

    const gridSize = mapData.gridSize;
    const svgSize = gridSize * SETTLEMENT_CELL_SIZE;
    const title = mapData.displayName || parentDisplayName || mapName;

    return (
        // data-testid parity with the indoor/hex boards: "map-editor" exists
        // ONLY while a map editor is mounted (the Maps-list Open-navigation
        // proof works identically across all three kinds).
        <div className="settlement-map" data-testid="map-editor">
            <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />
            <div className="settlement-map-toolbar">
                <button onClick={onBack} title={backLabel} aria-label={backLabel} className="no-print">
                    <i className="fa-solid fa-arrow-left"></i>
                </button>
                <span className="settlement-map-title" data-testid="settlement-map-title">{title}</span>
                <span className="settlement-map-scale" data-testid="settlement-map-scale">
                    <i className="fa-solid fa-ruler-combined" aria-hidden="true"></i>
                    {' '}{gridSize}×{gridSize} · {mapData.feetPerCell} ft/cell
                </span>
            </div>
            <div className="settlement-map-board">
                <svg
                    viewBox={`0 0 ${svgSize} ${svgSize}`}
                    className="settlement-map-svg"
                    data-testid="settlement-map-board"
                    role="img"
                    aria-label={`Settlement map of ${title}`}
                >
                    <SettlementGridLayer gridSize={gridSize} />
                    <SettlementRoadLayer roads={mapData.roads} />
                    <SettlementBuildingLayer buildings={mapData.buildings} isLocalhost={isLocalhost} />
                </svg>
            </div>
            <MapSaveStatus saveFailed={saveFailed} onRetry={() => flushSave()} />
        </div>
    );
}

export default SettlementMap;
