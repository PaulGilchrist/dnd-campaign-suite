// @maintained-by-ai 2026-12-16
// SettlementMapToolbar (settlement-maps plan §9.4): the authoring chrome —
// select / road-paint / erase tools, the road width + surface picks, the
// buildings palette toggle, the ruler toggle, zoom controls and the hover
// coords chip. Visitors get the read-only face: camera controls only plus an
// honest "View only" chip — every mutating control is GM-gated HERE and again
// at the server seam (settlementEditorDelta), the belt-and-braces law the
// outdoor board ships with.
import {
    TOOL_SELECT,
    TOOL_ROAD,
    TOOL_ERASE,
    ROAD_WIDTHS,
    ROAD_SURFACES,
} from '../../config/settlementConfig.js';
import ResizeControl from '../common/ResizeControl.jsx';
import MapAudioChip from '../common/MapAudioChip.jsx';

const surfaceLabel = { dirt: 'Dirt', cobble: 'Cobble' };

function SettlementMapToolbar({
    isLocalhost,
    tool,
    setTool,
    roadWidth,
    setRoadWidth,
    roadSurface,
    setRoadSurface,
    paletteOpen,
    onTogglePalette,
    tokensOpen,
    onToggleTokens,
    rulerMode,
    onToggleRuler,
    // Resize lane (plan map-resize.md): the campaign + the map's raw file
    // handle + the board size + the host's success toast feed the GM-only
    // resize door in the tool group.
    campaignName,
    mapName,
    gridSize,
    onResized,
    onEnter3D,
    zoomIn,
    zoomOut,
    resetView,
    hoverCell,
    selection,
    onDeleteSelection,
}) {
    const roadOptionsActive = tool === TOOL_ROAD;
    return (
        // The right-hand control cluster — SettlementMap nests this inside its
        // chrome row (back button, title, …, scale readout); the cluster
        // carries the auto-margin that pushes it right.
        <div className="settlement-toolbar-right" data-testid="settlement-map-toolbar">
            {isLocalhost && (
                <div className="settlement-tool-group" role="toolbar" aria-label="Settlement tools">
                    <button
                        type="button"
                        className={tool === TOOL_SELECT ? 'tool-active' : undefined}
                        onClick={() => setTool(TOOL_SELECT)}
                        title="Select / move buildings"
                        aria-pressed={tool === TOOL_SELECT}
                        data-testid="tool-select"
                    >
                        <i className="fa-solid fa-arrow-pointer" aria-hidden="true"></i> <span className="tb-label">Select</span>
                    </button>
                    <button
                        type="button"
                        className={tool === TOOL_ROAD ? 'tool-active' : undefined}
                        onClick={() => setTool(TOOL_ROAD)}
                        title="Paint roads (drag across the board)"
                        aria-pressed={tool === TOOL_ROAD}
                        data-testid="tool-road"
                    >
                        <i className="fa-solid fa-road" aria-hidden="true"></i> <span className="tb-label">Roads</span>
                    </button>
                    <button
                        type="button"
                        className={tool === TOOL_ERASE ? 'tool-active' : undefined}
                        onClick={() => setTool(TOOL_ERASE)}
                        title="Erase road cells"
                        aria-pressed={tool === TOOL_ERASE}
                        data-testid="tool-erase"
                    >
                        <i className="fa-solid fa-eraser" aria-hidden="true"></i> <span className="tb-label">Erase</span>
                    </button>
                    {roadOptionsActive && (
                        <span className="settlement-road-options">
                            <select
                                value={roadWidth}
                                onChange={(e) => setRoadWidth(Number(e.target.value))}
                                title="Road width (cells)"
                                aria-label="Road width"
                                data-testid="road-width"
                            >
                                {ROAD_WIDTHS.map((w) => (
                                    <option key={w} value={w}>{w} cell{w > 1 ? 's' : ''}</option>
                                ))}
                            </select>
                            <select
                                value={roadSurface}
                                onChange={(e) => setRoadSurface(e.target.value)}
                                title="Road surface"
                                aria-label="Road surface"
                                data-testid="road-surface"
                            >
                                {ROAD_SURFACES.map((s) => (
                                    <option key={s} value={s}>{surfaceLabel[s]}</option>
                                ))}
                            </select>
                        </span>
                    )}
                    <button
                        type="button"
                        className={paletteOpen ? 'tool-active' : undefined}
                        onClick={onTogglePalette}
                        title="Building palette"
                        aria-pressed={paletteOpen}
                        data-testid="tool-buildings"
                    >
                        <i className="fa-solid fa-house" aria-hidden="true"></i> <span className="tb-label">Buildings</span>
                    </button>
                    <button
                        type="button"
                        className={tokensOpen ? 'tool-active' : undefined}
                        onClick={onToggleTokens}
                        title="Token panel (characters, NPCs)"
                        aria-pressed={tokensOpen}
                        data-testid="tool-tokens"
                    >
                        <i className="fa-solid fa-chess-pawn" aria-hidden="true"></i> <span className="tb-label">Tokens</span>
                    </button>
                    <button
                        type="button"
                        className={rulerMode ? 'tool-active' : undefined}
                        onClick={onToggleRuler}
                        title="Measure distances (feet)"
                        aria-pressed={rulerMode}
                        data-testid="tool-ruler"
                    >
                        <i className="fa-solid fa-ruler" aria-hidden="true"></i> <span className="tb-label">Ruler</span>
                    </button>
                    {/* Directional resize door (plan map-resize.md) — the town
                        grows/shrinks toward a corner as the campaign evolves;
                        the server renumbers buildings, roads and tokens. */}
                    <ResizeControl
                        campaignName={campaignName}
                        mapName={mapName}
                        mapType="settlement"
                        gridSize={gridSize}
                        onResized={onResized}
                    />
                    {selection && (
                        <button
                            type="button"
                            className="settlement-delete-selection"
                            onClick={onDeleteSelection}
                            title={selection.kind === 'road' ? 'Delete selected road' : 'Delete selected building'}
                            data-testid="delete-selection"
                        >
                            <i className="fa-solid fa-trash" aria-hidden="true"></i>
                            <span className="tb-label">Delete {selection.kind === 'road' ? 'road' : 'building'}</span>
                        </button>
                    )}
                </div>
            )}
            {!isLocalhost && (
                <span className="settlement-view-only" data-testid="settlement-view-only">
                    <i className="fa-solid fa-eye" aria-hidden="true"></i> View only
                </span>
            )}
            {/* The 3D diorama swap — every origin (the lane-matrix law: 3D is
                per-client VIEW state with no server lane; the hex toolbar's
                "Read-only view, players included" comment is the precedent). */}
            {onEnter3D && (
                <button
                    type="button"
                    onClick={onEnter3D}
                    title="View settlement in 3D"
                    aria-label="View settlement in 3D"
                    data-testid="tool-3d"
                >
                    <i className="fa-solid fa-cube" aria-hidden="true"></i> <span className="tb-label">3D</span>
                </button>
            )}
            {/* On-board audio settings (owner feedback 2027-01-01): the
                per-client SFX + ambience-bed prefs, reachable from the board
                itself. NOT GM-gated — sound is per-seat (the 3D button's
                "every origin" law), GM and LAN visitors alike. */}
            <MapAudioChip />
            <div className="settlement-tool-group settlement-zoom-group">
                <button type="button" onClick={zoomIn} title="Zoom in" aria-label="Zoom in" data-testid="zoom-in">
                    <i className="fa-solid fa-magnifying-glass-plus" aria-hidden="true"></i>
                </button>
                <button type="button" onClick={zoomOut} title="Zoom out" aria-label="Zoom out" data-testid="zoom-out">
                    <i className="fa-solid fa-magnifying-glass-minus" aria-hidden="true"></i>
                </button>
                <button type="button" onClick={resetView} title="Reset view" aria-label="Reset view" data-testid="zoom-reset">
                    <i className="fa-solid fa-expand" aria-hidden="true"></i>
                </button>
            </div>
            <span className="settlement-coords" data-testid="settlement-coords">
                {hoverCell ? `${hoverCell.gx}, ${hoverCell.gy}` : '—'}
            </span>
        </div>
    );
}

export default SettlementMapToolbar;
