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
import { useRef, useState, useMemo, useCallback } from 'react';
import Subscriber from '../common/Subscriber.jsx';
import SurfaceAmbience from '../common/SurfaceAmbience.jsx';
import MapSaveStatus from '../map/MapSaveStatus.jsx';
import MonsterNameAutocomplete from '../common/MonsterNameAutocomplete.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import POIBindModal from '../hex-map/POIBindModal.jsx';
import { startSavedEncounterFromMap } from '../../services/encounters/startEncounterFromMap.js';
import { formatEncounterName } from '../../services/encounters/encountersService.js';
import { backToMapLabel } from '../../services/maps/backToMapLabel.js';
import { hasAnyBinding } from '../../services/maps/poiStory.js';
import {
    SETTLEMENT_CELL_SIZE,
    TOOL_SELECT,
    DEFAULT_ROAD_SURFACE,
    DEFAULT_ROAD_WIDTH,
    BUILDING_OVERLAP_STROKE,
    getBuildingTypeDef,
} from '../../config/settlementConfig.js';
import { parseCellKey, findBuildingOverlap } from '../../services/maps/settlementGeometry.js';
import { settlementSpriteHref } from '../../services/maps/settlementSprites.js';
import { placementAnchorFor, createBuildingRow } from '../../services/maps/settlementAuthoring.js';
import { buildTokenStackOffsets } from '../../services/maps/tokenStackOffsets.js';
import { visibleWorldRect } from '../../services/maps/menuViewportClamp.js';
import useZoomPan from '../map/hooks/useZoomPan.js';
import useRuler from '../map/hooks/useRuler.js';
import useNpcImageCache from '../map/hooks/useNpcImageCache.js';
import useSettlementMapLoader from './hooks/useSettlementMapLoader.js';
import useSettlementRoadPainting from './hooks/useSettlementRoadPainting.js';
import useSettlementBuildingEditing from './hooks/useSettlementBuildingEditing.js';
import useSettlementBoardControls from './hooks/useSettlementBoardControls.js';
import useSettlementTokenDragging from './hooks/useSettlementTokenDragging.js';
import useSettlementTokenActions from './hooks/useSettlementTokenActions.js';
import useSettlementWeave from './hooks/useSettlementWeave.js';
import SettlementGridLayer from './SettlementGridLayer.jsx';
import SettlementPropLayer from './SettlementPropLayer.jsx';
import SettlementRoadLayer from './SettlementRoadLayer.jsx';
import SettlementBuildingLayer from './SettlementBuildingLayer.jsx';
import SettlementTokenLayer from './SettlementTokenLayer.jsx';
import SettlementTokenPanel from './SettlementTokenPanel.jsx';
import SettlementTokenContextMenu from './SettlementTokenContextMenu.jsx';
import SettlementBuildingPopover from './SettlementBuildingPopover.jsx';
import SettlementMapToolbar from './SettlementMapToolbar.jsx';
import SettlementBuildingPalette from './SettlementBuildingPalette.jsx';
import SettlementBuildingInspector from './SettlementBuildingInspector.jsx';
import SettlementRulerOverlay from './SettlementRulerOverlay.jsx';
import Settlement3D from './Settlement3D/Settlement3D.jsx';
import './SettlementMap.css';

// 2D authoring console ↔ read-only 3D diorama stage (the HexMapStage twin —
// settlement-maps Phase 5). The branch lives HERE — a hoisted component — so
// the swap never inflates SettlementMap's own render complexity. In 3D the
// toolbar/board/panels subtree is replaced wholesale; every hook above keeps
// running, so SSE keeps flowing and token ticks patch the diorama live via
// Settlement3D's patch lane. The swap is per-client view state (lane matrix:
// no server lane, every origin gets 3D).
function SettlementStage({
    viewMode, title, campaignName, mapData, characters, npcImages, tokenOffsets, isLocalhost,
    onExit, children,
}) {
    if (viewMode !== '3d') return children;
    return (
        <Settlement3D
            title={title}
            campaignName={campaignName}
            mapData={mapData}
            characters={characters}
            npcImages={npcImages}
            tokenOffsets={tokenOffsets}
            isLocalhost={isLocalhost}
            onExit={onExit}
        />
    );
}

// The armed-palette ghost: the type's default footprint (sprite when art
// resolves) centered on the hovered cell, dashed gold outline — RED when the
// place would be refused by the overlap law (plan §9.14). The anchor comes
// from the SAME placementAnchorFor the place lane calls — what the GM sees
// under the cursor is exactly what gets written. Self-gating: the visibility
// branches live HERE (its own complexity budget) so the board's composition
// stays flat.
function SettlementPlacementGhost({
    isLocalhost, tool, rulerMode, armedType, hoverCell, gridSize, buildings, roads,
}) {
    const visible = isLocalhost && tool === TOOL_SELECT && !rulerMode && armedType && hoverCell;
    const def = visible ? getBuildingTypeDef(armedType) : null;
    const anchor = visible && def
        ? placementAnchorFor(armedType, hoverCell.gx, hoverCell.gy, gridSize)
        : null;
    if (!def || !anchor) return null;
    // The tint answers "will this placement be refused?" — so the candidate is
    // the REAL row the place lane would write (createBuildingRow re-faces
    // toward the nearest road), not the drawn unrotated footprint.
    const candidate = createBuildingRow({
        typeId: armedType, x: anchor.x, y: anchor.y, roads, gridSize,
    });
    const overlap = candidate ? findBuildingOverlap(candidate, buildings) : null;
    const { w, h } = def.defaultFootprint;
    const cell = SETTLEMENT_CELL_SIZE;
    const sprite = settlementSpriteHref(armedType);
    return (
        <g
            className="settlement-placement-ghost"
            transform={`translate(${(anchor.x * cell).toFixed(2)}, ${(anchor.y * cell).toFixed(2)})`}
            pointerEvents="none"
            data-testid="settlement-placement-ghost"
            data-overlap={overlap ? 'true' : undefined}
        >
            {sprite ? (
                <image href={sprite} x={0} y={0} width={w * cell} height={h * cell} preserveAspectRatio="none" opacity={0.6} />
            ) : (
                <rect x={0} y={0} width={w * cell} height={h * cell} fill={def.roof} opacity={0.5} />
            )}
            <rect
                x={0}
                y={0}
                width={w * cell}
                height={h * cell}
                fill="none"
                stroke={overlap ? BUILDING_OVERLAP_STROKE : '#f0d78c'}
                strokeWidth={2}
                strokeDasharray="6 4"
            />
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

// The "Part of <settlement>" chip (settlement-maps plan §4 item 5.3),
// hoisted for the board body's complexity budget: the bound settlement name
// reads on EVERY origin (settlement names are public via the board lane);
// the deep-link button rides the POIPopover "Open in Settlements" precedent —
// GM-only. Null when the document carries no settlementId.
function SettlementPartOfChip({ settlementId, isLocalhost, onOpenSettlements }) {
    if (!settlementId) return null;
    return (
        <span className="settlement-partof-chip" data-testid="settlement-partof-chip">
            <i className="fa-solid fa-city" aria-hidden="true"></i>
            {' '}Part of {settlementId}
            {isLocalhost && typeof onOpenSettlements === 'function' && (
                <button
                    type="button"
                    className="settlement-partof-open"
                    data-testid="settlement-partof-open"
                    onClick={onOpenSettlements}
                    title="Open in Settlements"
                    aria-label="Open in Settlements"
                >
                    <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i>
                </button>
            )}
        </span>
    );
}

// The weave dock (settlement-maps plan §4 items 5.2/5.4, hoisted for the
// board body's complexity ceiling): the read-only story popover, the GM bind
// editor, the Start-Encounter named confirm (encounter-map-bindings Phase 2)
// and the transient notice strip — each gate lives INSIDE the mount
// condition, and every face is null when its state is.
function SettlementWeaveDock({
    campaignName, popoverBuilding, popoverStory, popoverView, svgRef,
    isLocalhost, onOpenSettlements, onStartEncounter, popoverEnterable, onEnterBuilding, onClosePopover,
    bindBuilding, onCloseBind, onApplyBinding,
    pendingStartEncounter, onCancelStartEncounter, onConfirmStartEncounter, notice,
}) {
    return (
        <>
            {popoverBuilding && (
                <SettlementBuildingPopover
                    building={popoverBuilding}
                    story={popoverStory}
                    view={popoverView}
                    svgRef={svgRef}
                    isLocalhost={isLocalhost}
                    onOpenSettlements={onOpenSettlements}
                    onStartEncounter={onStartEncounter}
                    enterable={popoverEnterable}
                    onEnter={() => onEnterBuilding(popoverBuilding)}
                    onClose={onClosePopover}
                />
            )}
            {bindBuilding && (
                <POIBindModal
                    campaignName={campaignName}
                    entity={bindBuilding}
                    onClose={onCloseBind}
                    onApply={onApplyBinding}
                />
            )}
            {/* The start confirm (owner ruling 5: every map-side Start sits
                behind a named-confirm tier — joining initiative is the most
                disruptive act in the game). The board owns the service call
                + the toast; the dock only stages the dialog. */}
            {pendingStartEncounter && (
                <DeleteConfirmModal
                    titleId="settlement-start-encounter-title"
                    title="Start Encounter"
                    confirmLabel="Yes, Start"
                    onCancel={onCancelStartEncounter}
                    onConfirm={onConfirmStartEncounter}
                >
                    Start "{formatEncounterName(pendingStartEncounter)}"? Its monsters join the initiative board.
                </DeleteConfirmModal>
            )}
            {notice && (
                <div className="settlement-map-notice" data-testid="settlement-map-notice" role="status">
                    {notice}
                </div>
            )}
        </>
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
    characters = [], localCharacterName = null, onPoiEntered, onOpenSettlements,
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

    // ── Phase 4 weave lane (plan §4 items 5.2/5.4) ─────────────────────────
    // The story index + popover + bind editor + building-Enter law all live
    // in useSettlementWeave (the usePoiWeave precedent) — the board wires its
    // faces into the render and nothing more. The faces are destructured so
    // the board's callbacks carry stable identities (no `weave.` member reads
    // inside dep arrays).
    const {
        popoverBuilding, popoverStory, popoverEnterable,
        openPopover, closePopover,
        indoorMaps, handleEnterBuilding,
        bindBuilding, openBind, closeBind, handleApplyBinding,
        handleWeaveEvent, notice, showNotice,
    } = useSettlementWeave({
        campaignName, mapData, setMapData,
        isLocalhost, localCharacterName, onEnterBuilding: onPoiEntered,
    });

    // The overlap law's feedback (plan §9.14): every refused placement/move/
    // resize/transform names the neighbor in the notice strip — refusal is
    // never silent.
    const handleOverlapRefused = useCallback((neighbor) => {
        showNotice(`Blocked — the footprint overlaps ${neighbor.name}.`, 3000);
    }, [showNotice]);

    // The GM's pure click (press + release with no drag movement) opens the
    // read-only popover ALONGSIDE the selection — the authoring preview of
    // the player face. The drag itself never arms it (moved = no popover).
    const handlePureBuildingSelect = useCallback((id) => {
        const building = (mapData?.buildings || []).find((b) => b.id === id);
        if (building) openPopover(building);
    }, [mapData, openPopover]);

    // The visitor's building lane is the read-only story popover — armed on
    // the PRESS (the pan's pointer capture would retarget any click event to
    // the svg — the POILayer hit-area law), content-gated so clicking bare
    // architecture opens nothing. The GM gate lives HERE (a nested branch in
    // the render would ride the board's complexity budget).
    const handleVisitorBuildingPress = useCallback((building) => {
        if (isLocalhost) return;
        if (!hasAnyBinding(building) && !building.linkedMap) return;
        openPopover(building);
    }, [isLocalhost, openPopover]);

    // ── Start Encounter from the building popover (encounter-map-bindings
    // Phase 2) ── The popover only OFFERS the button (GM + host-handler
    // gated); this door owns the confirm tier + the shared start engine +
    // the notice toast (caller law: catch → toast — the failing layer below
    // owns the one console line). Arming retires the popover first (the
    // bind door's one-modal-surface-at-a-time precedent).
    const [pendingStartEncounter, setPendingStartEncounter] = useState(null);
    const handleStartEncounterRequest = useCallback((encounterName) => {
        closePopover();
        setPendingStartEncounter(encounterName);
    }, [closePopover]);
    const handleConfirmStartEncounter = useCallback(async () => {
        const encounterName = pendingStartEncounter;
        if (!encounterName) return;
        setPendingStartEncounter(null);
        try {
            const { title, count } = await startSavedEncounterFromMap({ campaignName, encounterName, characters });
            showNotice(`${title} — ${count} monster${count === 1 ? '' : 's'} joined the initiative board`, 4000);
        } catch (err) {
            showNotice(err.message, 4000);
        }
    }, [campaignName, characters, pendingStartEncounter, showNotice]);
    const handleCancelStartEncounter = useCallback(() => setPendingStartEncounter(null), []);

    // The popover anchor's projection inputs (the board is square: the
    // viewBox window is svgSize on both axes).
    const viewDims = mapData ? mapData.gridSize * SETTLEMENT_CELL_SIZE : 0;
    const popoverView = useMemo(
        () => ({ panX, panY, zoom, svgWidth: viewDims, svgHeight: viewDims }),
        [panX, panY, zoom, viewDims],
    );

    // ONE funnel for the board's Subscriber: the loader's map-data adoption
    // AND the weave's lane frames + maps-list version bump.
    const handleBoardEvent = useCallback((event) => {
        handleSSEEvent(event);
        handleWeaveEvent(event);
    }, [handleSSEEvent, handleWeaveEvent]);

    const [tool, setTool] = useState(TOOL_SELECT);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [roadWidth, setRoadWidth] = useState(DEFAULT_ROAD_WIDTH);
    const [roadSurface, setRoadSurface] = useState(DEFAULT_ROAD_SURFACE);
    // 2D authoring ↔ read-only 3D diorama (Phase 5; the HexMap viewMode twin,
    // per-client view state — never written to the doc).
    const [viewMode, setViewMode] = useState('2d');

    const editing = useSettlementBuildingEditing({
        mapData, setMapData, isLocalhost, getGridFromEvent, svgRef,
        onPureSelect: handlePureBuildingSelect,
        onOverlapRefused: handleOverlapRefused,
    });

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
        onVisitorBuildingPress: handleVisitorBuildingPress,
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
        // Phase 6 flight (owner ruling 2027-01-01 "fix both now"): the
        // altitude commit seam reads the campaign lane (enforcement/turnState
        // runtime reads + the log row) and the roster (fly-speed sheet lookup
        // after the row's own field).
        campaignName, characters,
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
            <Subscriber campaignName={campaignName} handleEvent={handleBoardEvent} />
            {/* Surface ambience (owner ruling 2027-01-01): the settlement
                board's tavern bed. Board-root mount OUTSIDE the 2D↔3D stage
                swap; the loading/error early-returns above mount NO host, so
                the bed only sounds while the settlement surface is really
                rendered — and the Map dispatcher guarantees exactly one
                surface board (hence one bed) at a time. */}
            <SurfaceAmbience surface="settlement" />
            <SettlementStage
                viewMode={viewMode}
                title={title}
                campaignName={campaignName}
                mapData={mapData}
                characters={characters}
                npcImages={npcImages}
                tokenOffsets={tokenStackOffsets}
                isLocalhost={isLocalhost}
                onExit={() => setViewMode('2d')}
            >
            {/* Docked sidebar + full-height board column (map-controls-sidebar
                plan, owner 2026-12-26): the board is the flex remainder of a
                ROW, so the chrome row no longer eats board height. Below
                1024px the sidebar collapses to a 48px icon rail. */}
            <div className="settlement-map-layout">
            <aside className="settlement-map-toolbar">
                <div className="settlement-map-toolbar-header">
                    <button onClick={onBack} title={backLabel} aria-label={backLabel} className="no-print">
                        <i className="fa-solid fa-arrow-left"></i>
                    </button>
                    <span className="settlement-map-title" data-testid="settlement-map-title">{title}</span>
                    <SettlementPartOfChip
                        settlementId={mapData.settlementId}
                        isLocalhost={isLocalhost}
                        onOpenSettlements={onOpenSettlements}
                    />
                </div>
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
                    // Resize lane (plan map-resize.md): the town grows/shrinks
                    // toward a corner; the host's notice strip carries the
                    // confirmation toast.
                    campaignName={campaignName}
                    mapName={mapName}
                    gridSize={gridSize}
                    onResized={(result) => showNotice(`${result.message} — now ${result.gridSize}×${result.gridSize} cells`, 4000)}
                    onEnter3D={() => setViewMode('3d')}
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
            </aside>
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
                    {/* P2-04: the seeded grove as family sprites — under the
                        roads/buildings/tokens, pointer-transparent (the
                        authoring surface keeps every press). */}
                    <SettlementPropLayer
                        gridSize={gridSize}
                        roads={mapData.roads}
                        buildings={mapData.buildings}
                    />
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
                        buildings={mapData.buildings}
                        roads={mapData.roads}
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
                            // Phase 6 parity (the indoor menu's live-row re-read):
                            // the altitude rows name the CURRENT stored altitude,
                            // so the menu re-reads the live players[] doc by id —
                            // every press relabels the display row in place while
                            // the menu stays open.
                            players={mapData.players}
                            campaignName={campaignName}
                            isLocalhost={isLocalhost}
                            localCharacterName={localCharacterName}
                            onRemovePlayer={tokenActions.removePlayerToken}
                            onRemoveItem={tokenActions.removeItemToken}
                            onRenameItem={tokenActions.openRename}
                            onAltitudeStep={tokenActions.commitAltitudeStep}
                            setSelectedToken={tokenActions.setSelectedToken}
                            // Visible world rect = the svg's viewBox — the same
                            // pan/zoom camera law Map.jsx feeds its menus
                            // (backlog 2026-11-17 viewport-clamp family): the
                            // menu clamps its origin into this rect so a token
                            // near the visible edge keeps its whole panel
                            // on-board.
                            viewPortBounds={visibleWorldRect(panX, panY, zoom, svgSize)}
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
                        indoorMaps={indoorMaps}
                        onOpenBind={() => openBind(editing.selectedBuilding.id)}
                        {...editing.inspector}
                        onClose={() => editing.setSelection(null)}
                    />
                )}
                <SettlementWeaveDock
                    campaignName={campaignName}
                    popoverBuilding={popoverBuilding}
                    popoverStory={popoverStory}
                    popoverView={popoverView}
                    svgRef={svgRef}
                    isLocalhost={isLocalhost}
                    onOpenSettlements={onOpenSettlements}
                    onStartEncounter={handleStartEncounterRequest}
                    popoverEnterable={popoverEnterable}
                    onEnterBuilding={handleEnterBuilding}
                    onClosePopover={closePopover}
                    bindBuilding={bindBuilding}
                    onCloseBind={closeBind}
                    onApplyBinding={handleApplyBinding}
                    pendingStartEncounter={pendingStartEncounter}
                    onCancelStartEncounter={handleCancelStartEncounter}
                    onConfirmStartEncounter={handleConfirmStartEncounter}
                    notice={notice}
                />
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
            </div>
            </SettlementStage>
            <MapSaveStatus saveFailed={saveFailed} onRetry={() => { flushSave(); flushPlayers(); }} />
        </div>
    );
}

export default SettlementMap;
