// @maintained-by-ai 2026-12-16
// SettlementMap — the THIRD map board (settlement-maps plan §3.1). Dispatch
// target for `mapData.type === 'settlement'` from Map.jsx (the HexMap branch
// is the precedent: Map.jsx's indoor loader stays mounted and inert — its
// dirty gate never writes a doc this board owns — and this component carries
// its own loader on the same file + SSE lanes).
//
// Phase 2 face (plan §9.4): the GM authoring lane — road paint/erase, the
// building palette (place/move/resize/rotate/rename/retype/hide/delete),
// auto-facing re-derive on road edits, the ruler with feet conversion, and
// the shared camera (useZoomPan, the indoor twin: WASD pan, wheel zoom,
// stored view trio). Visitors get the read-only face: camera + an honest
// "View only" chip — every mutating control is gated at the handler seams
// (the controls/editing/painting hooks) AND at the server (settlementEditorDelta).
// Phase 3 adds the token layer.
import { useRef, useState, useMemo } from 'react';
import Subscriber from '../common/Subscriber.jsx';
import MapSaveStatus from '../map/MapSaveStatus.jsx';
import MonsterNameAutocomplete from '../common/MonsterNameAutocomplete.jsx';
import { backToMapLabel } from '../../services/maps/backToMapLabel.js';
import {
    SETTLEMENT_CELL_SIZE,
    TOOL_SELECT,
    DEFAULT_ROAD_SURFACE,
    DEFAULT_ROAD_WIDTH,
    getBuildingTypeDef,
} from '../../config/settlementConfig.js';
import { parseCellKey } from '../../services/maps/settlementGeometry.js';
import { settlementSpriteHref } from '../../services/maps/settlementSprites.js';
import { placementAnchorFor } from '../../services/maps/settlementAuthoring.js';
import { buildTokenStackOffsets } from '../../services/maps/tokenStackOffsets.js';
import useZoomPan from '../map/hooks/useZoomPan.js';
import useRuler from '../map/hooks/useRuler.js';
import useNpcImageCache from '../map/hooks/useNpcImageCache.js';
import useSettlementMapLoader from './hooks/useSettlementMapLoader.js';
import useSettlementRoadPainting from './hooks/useSettlementRoadPainting.js';
import useSettlementBuildingEditing from './hooks/useSettlementBuildingEditing.js';
import useSettlementBoardControls from './hooks/useSettlementBoardControls.js';
import useSettlementTokenDragging from './hooks/useSettlementTokenDragging.js';
import useSettlementTokenActions from './hooks/useSettlementTokenActions.js';
import SettlementGridLayer from './SettlementGridLayer.jsx';
import SettlementRoadLayer from './SettlementRoadLayer.jsx';
import SettlementBuildingLayer from './SettlementBuildingLayer.jsx';
import SettlementTokenLayer from './SettlementTokenLayer.jsx';
import SettlementTokenPanel from './SettlementTokenPanel.jsx';
import SettlementTokenContextMenu from './SettlementTokenContextMenu.jsx';
import SettlementMapToolbar from './SettlementMapToolbar.jsx';
import SettlementBuildingPalette from './SettlementBuildingPalette.jsx';
import SettlementBuildingInspector from './SettlementBuildingInspector.jsx';
import SettlementRulerOverlay from './SettlementRulerOverlay.jsx';
import './SettlementMap.css';

// The armed-palette ghost: the type's default footprint (sprite when art
// resolves) centered on the hovered cell, dashed gold outline. The anchor
// comes from the SAME placementAnchorFor the place lane calls — what the GM
// sees under the cursor is exactly what gets written. Self-gating: the
// visibility branches live HERE (its own complexity budget) so the board's
// composition stays flat.
function SettlementPlacementGhost({ isLocalhost, tool, rulerMode, armedType, hoverCell, gridSize }) {
    const visible = isLocalhost && tool === TOOL_SELECT && !rulerMode && armedType && hoverCell;
    const def = visible ? getBuildingTypeDef(armedType) : null;
    const anchor = visible && def
        ? placementAnchorFor(armedType, hoverCell.gx, hoverCell.gy, gridSize)
        : null;
    if (!def || !anchor) return null;
    const { w, h } = def.defaultFootprint;
    const cell = SETTLEMENT_CELL_SIZE;
    const sprite = settlementSpriteHref(armedType);
    return (
        <g
            className="settlement-placement-ghost"
            transform={`translate(${(anchor.x * cell).toFixed(2)}, ${(anchor.y * cell).toFixed(2)})`}
            pointerEvents="none"
            data-testid="settlement-placement-ghost"
        >
            {sprite ? (
                <image href={sprite} x={0} y={0} width={w * cell} height={h * cell} preserveAspectRatio="none" opacity={0.6} />
            ) : (
                <rect x={0} y={0} width={w * cell} height={h * cell} fill={def.roof} opacity={0.5} />
            )}
            <rect x={0} y={0} width={w * cell} height={h * cell} fill="none" stroke="#f0d78c" strokeWidth={2} strokeDasharray="6 4" />
        </g>
    );
}

// Pre-load stand-in: the token hooks run BEFORE the loading early-return
// (hook order is law), so they read a frozen empty doc instead of ternary-
// guarding the live one at every call site (the complexity ceiling counts
// each ternary). Post-load, `mapData || EMPTY_TOKEN_DOC` IS mapData.
const EMPTY_TOKEN_DOC = Object.freeze({
    gridSize: 0, players: [], placedItems: [], buildings: [],
});

// The board title law (displayName → parent display name → slug), hoisted so
// the ||-chain rides ONE place instead of the component's complexity budget.
const boardTitle = (doc, parentDisplayName, mapName) => doc.displayName || parentDisplayName || mapName;

// The error face (hoisted for the same ceiling): back button + title + the
// honest alert. Only rendered when the load failed or returned nothing.
function SettlementBoardError({ backLabel, onBack, parentDisplayName, mapName, loadError }) {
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

// The DOM token chrome (hoisted for the complexity ceiling): the GM token
// panel + the rename autocomplete popover, both anchored in the board
// container (the SVG menu lives INSIDE the svg — it cannot ride this dock).
function SettlementTokenDock({
    tokensOpen, characters, players, campaignName, onCloseTokens, renamePopover, onRenameCommit,
}) {
    return (
        <>
            {tokensOpen && (
                <SettlementTokenPanel
                    characters={characters}
                    players={players}
                    campaignName={campaignName}
                    onClose={onCloseTokens}
                />
            )}
            {renamePopover && (
                <MonsterNameAutocomplete
                    key={renamePopover.id}
                    value={renamePopover.name}
                    position={{ x: renamePopover.x, y: renamePopover.y }}
                    initialFocus
                    onCommit={onRenameCommit}
                />
            )}
        </>
    );
}

function SettlementMap({
    campaignName, mapName, parentDisplayName, onBack, backMapTarget, isLocalhost = true,
    characters = [], localCharacterName = null,
}) {
    const {
        mapData, setMapData, updatePlayers, loading, loadError, saveFailed, flushSave, flushPlayers, handleSSEEvent,
    } = useSettlementMapLoader({ campaignName, mapName, isLocalhost });
    const svgRef = useRef(null);
    const doc = mapData || EMPTY_TOKEN_DOC;

    // The shared camera (the indoor useZoomPan, adopted unchanged — the
    // settlement cell size equals the indoor CELL_SIZE, and the doc's stored
    // zoom/panX/panY trio rides the same adopt-on-mount + persist-on-gesture
    // lane; visitor gestures stay local, the loader's GM gate drops them).
    const {
        zoom, panX, panY,
        zoomIn, zoomOut, resetView,
        getGridFromEvent,
        handlePanStart, handlePanMove, handlePanEnd,
    } = useZoomPan(svgRef, {
        keyboardEnabled: true,
        storedView: mapData
            ? { zoom: mapData.zoom, panX: mapData.panX, panY: mapData.panY }
            : null,
        viewKey: mapName,
        // The hook's effect fires only when a camera value actually changed,
        // so the trio lands as ONE doc write per gesture (no equality guard
        // needed — the loader's dirty compare is the second gate).
        onViewCommit: (nextZoom, nextPanX, nextPanY) => setMapData((prev) => (
            prev ? { ...prev, zoom: nextZoom, panX: nextPanX, panY: nextPanY } : prev
        )),
    });

    const {
        rulerMode, setRulerMode,
        rulerStart, rulerEnd, rulerPreview,
        handleRulerPointerDown, handleRulerPointerMove, handleRulerPointerUp,
    } = useRuler();

    const [tool, setTool] = useState(TOOL_SELECT);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [roadWidth, setRoadWidth] = useState(DEFAULT_ROAD_WIDTH);
    const [roadSurface, setRoadSurface] = useState(DEFAULT_ROAD_SURFACE);

    const editing = useSettlementBuildingEditing({ mapData, setMapData, isLocalhost, getGridFromEvent, svgRef });

    const painting = useSettlementRoadPainting({
        getGridFromEvent,
        gridSize: mapData ? mapData.gridSize : 0,
        enabled: isLocalhost,
        roadWidth,
        roadSurface,
        setMapData,
        svgRef,
    });

    const {
        hoverCell,
        handleBoardPointerDown, handleBoardPointerMove, handleBoardPointerUp,
        handleBuildingPress, handleResizePress, handleRoadPress,
    } = useSettlementBoardControls({
        isLocalhost,
        tool,
        panX,
        panY,
        handlePanStart,
        handlePanMove,
        handlePanEnd,
        getGridFromEvent,
        rulerMode,
        rulerStart,
        rulerEnd,
        handleRulerPointerMove,
        handleRulerPointerUp,
        svgRef,
        painting,
        editing,
        setPaletteOpen,
    });

    // ── Phase 3 token lane ──────────────────────────────────────────────────
    const [tokensOpen, setTokensOpen] = useState(false);

    const tokenDrag = useSettlementTokenDragging({
        svgRef,
        mapData: doc,
        gridSize: doc.gridSize,
        updatePlayers,
        setMapData,
        isLocalhost,
        localCharacterName,
        rulerMode,
        tool,
        getGridFromEvent,
    });

    // The shared-square fan rides the indoor builder UNCHANGED (the cell size
    // matches, so the offsets are pixel-identical across the two boards).
    const tokenStackOffsets = useMemo(() => buildTokenStackOffsets({
        mapData: doc,
        placedItems: doc.placedItems,
        dragging: tokenDrag.dragging,
        itemDragging: tokenDrag.itemDragging,
    }), [doc, tokenDrag.dragging, tokenDrag.itemDragging]);

    const { npcImages, setNpcImages } = useNpcImageCache(doc.placedItems, campaignName);

    const tokenActions = useSettlementTokenActions({
        mapData, setMapData, updatePlayers, getGridFromEvent, isLocalhost, setNpcImages,
    });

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
            <SettlementBoardError
                backLabel={backLabel}
                onBack={onBack}
                parentDisplayName={parentDisplayName}
                mapName={mapName}
                loadError={loadError}
            />
        );
    }

    const gridSize = mapData.gridSize;
    const svgSize = gridSize * SETTLEMENT_CELL_SIZE;
    const title = boardTitle(mapData, parentDisplayName, mapName);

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
                <SettlementMapToolbar
                    isLocalhost={isLocalhost}
                    tool={tool}
                    setTool={setTool}
                    roadWidth={roadWidth}
                    setRoadWidth={setRoadWidth}
                    roadSurface={roadSurface}
                    setRoadSurface={setRoadSurface}
                    paletteOpen={paletteOpen}
                    onTogglePalette={() => setPaletteOpen((open) => !open)}
                    tokensOpen={tokensOpen}
                    onToggleTokens={() => setTokensOpen((open) => !open)}
                    rulerMode={rulerMode}
                    onToggleRuler={() => setRulerMode(!rulerMode)}
                    zoomIn={zoomIn}
                    zoomOut={zoomOut}
                    resetView={resetView}
                    hoverCell={hoverCell}
                    selection={editing.selection}
                    onDeleteSelection={editing.deleteSelection}
                />
                <span className="settlement-map-scale" data-testid="settlement-map-scale">
                    <i className="fa-solid fa-ruler-combined" aria-hidden="true"></i>
                    {' '}{gridSize}×{gridSize} · {mapData.feetPerCell} ft/cell
                </span>
            </div>
            <div className="settlement-map-board">
                {/* Game-day camera discoverability (the indoor/hex hint idiom):
                    WASD/arrows pan, wheel or +/- zooms, R resets — muted,
                    pointer-events:none, never eats a board gesture. */}
                <div className="settlement-keyboard-hint no-print">
                    <i className="fa-solid fa-circle-info" aria-hidden="true"></i>
                    <span>WASD/arrows to pan · Scroll or +/- to zoom · Shift 2× pan · R to reset view</span>
                </div>
                <svg
                    ref={svgRef}
                    viewBox={`${panX} ${panY} ${svgSize / zoom} ${svgSize / zoom}`}
                    className="settlement-map-svg"
                    data-testid="settlement-map-board"
                    role="img"
                    aria-label={`Settlement map of ${title}`}
                    onPointerDown={(e) => {
                        handleRulerPointerDown(e, { rulerMode, rulerStart, rulerEnd, getGridFromEvent, svgRef });
                        handleBoardPointerDown(e);
                    }}
                    onPointerMove={(e) => {
                        tokenDrag.handleTokenPointerMove(e);
                        handleBoardPointerMove(e);
                    }}
                    onPointerUp={(e) => {
                        tokenDrag.handleTokenPointerUp(e);
                        handleBoardPointerUp(e);
                    }}
                    onDragOver={tokenActions.handleDragOver}
                    onDrop={tokenActions.handleDrop}
                    onContextMenu={(e) => e.preventDefault()}
                >
                    <SettlementGridLayer gridSize={gridSize} />
                    <SettlementRoadLayer
                        roads={mapData.roads}
                        onRoadPointerDown={handleRoadPress}
                        selectedRoadId={editing.selectedRoadId}
                    />
                    <SettlementBuildingLayer
                        buildings={mapData.buildings}
                        isLocalhost={isLocalhost}
                        onBuildingPointerDown={handleBuildingPress}
                        onResizePointerDown={handleResizePress}
                        selectedId={editing.selectedBuilding ? editing.selectedBuilding.id : null}
                        dragPreview={editing.dragPreview}
                    />
                    <SettlementTokenLayer
                        mapData={mapData}
                        characters={characters}
                        campaignName={campaignName}
                        isLocalhost={isLocalhost}
                        localCharacterName={localCharacterName}
                        npcImages={npcImages}
                        tokenOffsets={tokenStackOffsets}
                        tokenPreview={tokenDrag.tokenPreview}
                        onTokenPointerDown={tokenDrag.handleTokenPointerDown}
                        onTokenContextMenu={tokenActions.setSelectedToken}
                    />
                    {painting.strokePreview.map((key) => {
                        const p = parseCellKey(key);
                        if (!p) return null;
                        return (
                            <rect
                                key={key}
                                className="settlement-stroke-preview"
                                x={p.x * SETTLEMENT_CELL_SIZE}
                                y={p.y * SETTLEMENT_CELL_SIZE}
                                width={SETTLEMENT_CELL_SIZE}
                                height={SETTLEMENT_CELL_SIZE}
                                pointerEvents="none"
                            />
                        );
                    })}
                    <SettlementPlacementGhost
                        isLocalhost={isLocalhost}
                        tool={tool}
                        rulerMode={rulerMode}
                        armedType={editing.armedType}
                        hoverCell={hoverCell}
                        gridSize={gridSize}
                    />
                    <SettlementRulerOverlay
                        rulerStart={rulerStart}
                        rulerEnd={rulerEnd}
                        rulerPreview={rulerPreview}
                        feetPerCell={mapData.feetPerCell}
                    />
                    {tokenActions.selectedToken && (
                        <SettlementTokenContextMenu
                            selectedToken={tokenActions.selectedToken}
                            campaignName={campaignName}
                            isLocalhost={isLocalhost}
                            localCharacterName={localCharacterName}
                            onRemovePlayer={tokenActions.removePlayerToken}
                            onRemoveItem={tokenActions.removeItemToken}
                            onRenameItem={tokenActions.openRename}
                            setSelectedToken={tokenActions.setSelectedToken}
                        />
                    )}
                </svg>
                {paletteOpen && (
                    <SettlementBuildingPalette
                        armedType={editing.armedType}
                        onArmType={(typeId) => {
                            editing.setArmedType((prev) => (prev === typeId ? null : typeId));
                            setTool(TOOL_SELECT);
                            setPaletteOpen(false);
                        }}
                        onClose={() => setPaletteOpen(false)}
                    />
                )}
                {editing.selectedBuilding && (
                    <SettlementBuildingInspector
                        building={editing.selectedBuilding}
                        feetPerCell={mapData.feetPerCell}
                        {...editing.inspector}
                        onClose={() => editing.setSelection(null)}
                    />
                )}
                <SettlementTokenDock
                    tokensOpen={tokensOpen}
                    characters={characters}
                    players={mapData.players}
                    campaignName={campaignName}
                    onCloseTokens={() => setTokensOpen(false)}
                    renamePopover={tokenActions.renamePopover}
                    onRenameCommit={tokenActions.commitRename}
                />
            </div>
            <MapSaveStatus saveFailed={saveFailed} onRetry={() => { flushSave(); flushPlayers(); }} />
        </div>
    );
}

export default SettlementMap;
