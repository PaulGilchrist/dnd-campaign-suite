import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Subscriber from '../common/Subscriber.jsx';
import MapToolbar from './MapToolbar.jsx';
import { useDressMount } from '../../hooks/ui/useDressMount.js';
import { loadMonsters } from '../../services/ui/dataLoader.js';
import { computeEffectiveWalls } from '../../services/maps/effectiveWalls.js';
import { visibleWorldRect } from '../../services/maps/menuViewportClamp.js';
import MonsterCardModal from '../encounter/MonsterCardModal.jsx';
import './Map.css';
import ItemsPanel from './ItemsPanel.jsx';
import BarrelSVG from './BarrelSVG.jsx';
import TableSVG from './TableSVG.jsx';
import BedSVG from './BedSVG.jsx';
import FirePitSVG from './FirePitSVG.jsx';
import DoorSVG from './DoorSVG.jsx';
import SecretDoorSVG from './SecretDoorSVG.jsx';
import TrapSVG from './TrapSVG.jsx';
import PillarSVG from './PillarSVG.jsx';
import StairsSVG from './StairsSVG.jsx';
import AltarSVG from './AltarSVG.jsx';
import ArrowSlitWallSVG from './ArrowSlitWallSVG.jsx';
import BookshelfSVG from './BookshelfSVG.jsx';
import ChairSVG from './ChairSVG.jsx';
import ChestSVG from './ChestSVG.jsx';
import CrateSVG from './CrateSVG.jsx';
import FountainSVG from './FountainSVG.jsx';
import SkeletonSVG from './SkeletonSVG.jsx';
import StatueSVG from './StatueSVG.jsx';
import TorchSVG from './TorchSVG.jsx';
import WebSVG from './WebSVG.jsx';
import TreeSVG from './TreeSVG.jsx';
import BoulderSVG from './BoulderSVG.jsx';
import BushSVG from './BushSVG.jsx';
import GenericPropSVG from './GenericPropSVG.jsx';
import PlacedItems from './PlacedItems.jsx';
import IndoorPoiLayer from './IndoorPoiLayer.jsx';
import IndoorPoiContextMenu from './IndoorPoiContextMenu.jsx';
import LandmarkSVG from '../hex-map/svg/LandmarkSVG.jsx';
import GridAndWalls from './GridAndWalls.jsx';
import Players from './Players.jsx';
import TokenStatusLayer from './TokenStatusLayer.jsx';
import FogOverlay from './FogOverlay.jsx';
import LightingOverlay from './LightingOverlay.jsx';
import ItemContextMenu from './ItemContextMenu.jsx';
import ItemDetailsDock from './ItemDetailsDock.jsx';
import DeleteFromMapModal from './DeleteFromMapModal.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import SpellOverlayConfirmModal from './SpellOverlayConfirmModal.jsx';
import MapDescriptionPanel from '../common/MapDescriptionPanel.jsx';
import SurfaceAmbience from '../common/SurfaceAmbience.jsx';
import MonsterNameAutocomplete from '../common/MonsterNameAutocomplete.jsx';
import usePlacedItems from './hooks/usePlacedItems.js';
import { buildTokenStackOffsets } from '../../services/maps/tokenStackOffsets.js';
import usePlayerDragging from './hooks/usePlayerDragging';
import { commitTokenMove } from '../../services/maps/tokenMoveCommit.js';
import { onTokenMoveLanded } from '../../services/combat/opportunityTrigger.js';
import useItemDragging from './hooks/useItemDragging';
import useNpcImageCache from './hooks/useNpcImageCache';
import useSSESync from './hooks/useSSESync';
import useIndoorPois from './hooks/useIndoorPois';
import useFogOfWar from './hooks/useFogOfWar';
import useLighting from './hooks/useLighting';
import useLastKnownPositions from './hooks/useLastKnownPositions.js';
import useSpellOverlay from './hooks/useSpellOverlay';
import SpellOverlayRenderer from './SpellOverlayRenderer.jsx';
import RulerOverlay from './RulerOverlay.jsx';
import CoordinateLegend from './CoordinateLegend.jsx';
import MapSnapToast from './MapSnapToast.jsx';
import MapNoticeToast from './MapNoticeToast.jsx';
import MapSaveStatus from './MapSaveStatus.jsx';
import { OverlayShape, DEFAULTS } from '../../models/SpellOverlay.js';
import HexMap from '../hex-map/HexMap';
import POIBindModal from '../hex-map/POIBindModal.jsx';
import '../hex-map/HexMap.css';
import SettlementMap from '../settlement-map/SettlementMap.jsx';
import PlayerContextMenu from './PlayerContextMenu.jsx';
import useMapLoader from './hooks/useMapLoader';
import useEphemeralToast from './hooks/useEphemeralToast';
import useZoomPan from './hooks/useZoomPan';
import Map3D from './Map3D/Map3D.jsx';
import useWallDrawing from './hooks/useWallDrawing';
import useSelectMove from './hooks/useSelectMove';
import useRuler from './hooks/useRuler';
import useSpellHandlers from './hooks/useSpellHandlers';
import useMapDrops from './hooks/useMapDrops';
import useEncounterTokenActions from './hooks/useEncounterTokenActions.js';
import { addEntry } from '../../services/ui/logService.js';
import { chargeMovement } from '../../services/combat/chargeEconomy.js';
import { resolveAltitudeStep } from '../../services/maps/altitudeCommit.js';
import { CELL_SIZE, TOOL_NONE, TOOL_PAINT, TOOL_ERASE, TOOL_SELECT, TOOL_MARKER } from '../../config/mapConfig';
import {
    SelectionPreviewRect,
    SelectionOutline,
    MovePreview,
    SelectedWalls,
    SelectedItemHighlights,
} from './MapSelectionLayers.jsx';

function getCursor({ panning, rulerMode, tool, moveOffset }) {
    if (panning) return 'grabbing';
    if (rulerMode) return 'crosshair';
    if (tool === TOOL_NONE) return 'grab';
    if (tool === TOOL_SELECT) return moveOffset ? 'grabbing' : 'crosshair';
    // Manual marker placement (dungeons-lane plan Phase 3): crosshair signals
    // "click a cell to drop the marker here".
    if (tool === TOOL_MARKER) return 'crosshair';
    return 'default';
}

// Drag-hint-shape (cone/line/cube) render draft. The shared
// SpellOverlayRenderer guard (isValidOverlay, per-active-map scope law
// 2026-12-06) screens this draft like every committed row, so it carries the
// active map's slug too (bug-overlay-pending-draft-missing-mapname). The
// draft is board-local render input only — the committed add builds its own
// fresh row via createOverlay and useSpellOverlay stamps mapName at the wire
// seam, so the placed bytes are untouched.
function buildPendingOverlay(spellDraft, spellMode, shapeParams, mapName) {
    if (!spellDraft) return null;
    return { ...spellDraft, shape: spellMode, ...shapeParams, id: 'pending', mapName };
}

// Click-select discriminator for placed items (backlog 2026-10-25: token
// delete was contextmenu-only). A hit-area press records the item + cell +
// pixel at pointerdown (PlacedItems.jsx forwards through the tracked handler);
// browsers retarget the captured pointer's click to the svg root, so Map's
// svg onClick consumes it here. Same cell + sub-5px movement → a click:
// select the item (surfaces ItemDetailsDock). A drag repositions and NEVER
// selects; paint/erase/ruler/spell lanes never record a press at all.
const ITEM_CLICK_MOVE_PX = 5;

function resolveItemClick(press, e, placedItems) {
    if (!press) return null;
    if (Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > ITEM_CLICK_MOVE_PX) return null;
    const item = (placedItems || []).find(i => i.id === press.itemId);
    if (!item) return null;
    if (item.gridX !== press.gridX || item.gridY !== press.gridY) return null;
    return { id: item.id, gridX: item.gridX, gridY: item.gridY };
}

// Which affordance chrome the current selection renders (hoisted to keep Map
// under the complexity cap). Two mutually exclusive lanes:
//   via === 'click'  → visible ItemDetailsDock (2D + GM only), NO svg menu
//   otherwise        → byte-identical right-click lane (svg menu, no dock)
// The dock item is derived (id lookup in placedItems): delete or deselect
// nulls it automatically — no stale control is possible.
function selectionChromeFor(selectedItem, placedItems, viewMode, isLocalhost) {
    const clickSelected = selectedItem?.via === 'click';
    const placed = clickSelected ? (placedItems.find(i => i.id === selectedItem.id) || null) : null;
    const chromeVisible = viewMode === '2d' && isLocalhost && placed;
    return {
        menuSelection: clickSelected ? null : selectedItem,
        dockItem: chromeVisible ? placed : null,
    };
}

// Delegated board kinds (settlement-maps plan §3.1): everything that is NOT
// the indoor editor renders through DelegatedBoard below, keeping Map's body
// under its complexity ceiling. Both delegation branches share one contract:
// Map's indoor loader stays mounted and INERT on the document (its dirty gate
// never writes a doc the delegated board owns — the outdoor branch proved the
// pattern), and the delegated board carries its own loader on the same file +
// SSE lanes.
const DELEGATED_BOARD_TYPES = new Set(['outdoor', 'settlement']);

// Outdoor hex maps render entirely through HexMap; settlement maps render
// entirely through SettlementMap (the third kind, settlement-maps plan §3.1).
// The loaded document's authored displayName flows to the arena-spawn naming
// so "QA Hex 2" never re-title-cases into "Qa Hex 2" (backlog 2026-10-25
// eve); a blank one falls back inside buildEncounterMapDisplayName to the
// title-cased slug.
// key={mapName} (#798): a same-kind flip must remount the board so its
// loader guard resets and reloads — without the key the same instance keeps
// the previous map's terrain/pois (or settlement roads/buildings) on screen.
function DelegatedBoard({
    mapData, campaignName, mapName, mapDisplayName, onBack, backMapTarget,
    characters, onEncounterCreated, onPoiEntered, isLocalhost,
    localCharacterName, onOpenSettlements, onOpenDungeons,
}) {
    if (mapData.type === 'outdoor') {
        return (
            <HexMap
                key={mapName}
                campaignName={campaignName}
                mapName={mapName}
                parentDisplayName={mapData.displayName}
                mapDisplayName={mapDisplayName}
                onBack={onBack}
                backMapTarget={backMapTarget}
                characters={characters}
                onEncounterCreated={onEncounterCreated}
                isLocalhost={isLocalhost}
                onPoiEntered={onPoiEntered}
                // This device's sidebar-selected character (the ownership-tint
                // identity) — the travel challenge modal rolls approaches AS this
                // character (travel-events-expansion plan §1: "their character,
                // their bonus", from their own device).
                localCharacterName={localCharacterName}
                // POI popover deep link (map-campaign-weave §2): the GM-only
                // "Open in Settlements" button on a settlement-bound POI's card
                // navigates to the Settlements planner (the sidebar's view
                // handler — the popover renders the button GM-only, matching
                // the planner's localhostOnly lane).
                onOpenSettlements={onOpenSettlements}
                // The dungeon-bound POI's "Open in Dungeons" twin (dungeons-lane
                // plan Phase 2) — same GM-only deep-link lane.
                onOpenDungeons={onOpenDungeons}
            />
        );
    }
    return (
        <SettlementMap
            key={mapName}
            campaignName={campaignName}
            mapName={mapName}
            parentDisplayName={mapData.displayName}
            onBack={onBack}
            backMapTarget={backMapTarget}
            isLocalhost={isLocalhost}
            // Phase 3 token lane (plan §9.2 #1): the campaign roster feeds the
            // token panel's "not yet on the map" chips + the portrait join, and
            // the sidebar-selected character is the ownership identity (the
            // visitor drags ONLY their own token — ruling 8's client convention).
            characters={characters}
            localCharacterName={localCharacterName}
            // Phase 4 weave (plan §4 items 5.2/5.3): the building→interior
            // Enter rides the SAME shared-history chain the outdoor POI lane
            // uses (App pushes the board's history entry + switches views);
            // the "Part of" chip's deep link is the Settlements planner hop.
            onPoiEntered={onPoiEntered}
            onOpenSettlements={onOpenSettlements}
        />
    );
}

function getWalls(mapData) {
    return mapData?.walls;
}

// Null-safe read of the last-known-position doc flag (mirrors getWalls): keeps
// the hoisted useLastKnownPositions call below the Map function's complexity
// cap (an inline `mapData?.…` chain costs a branch inside Map).
function getLastKnownMode(mapData) {
    return mapData?.lastKnownMode;
}

// Returns the revealed set (as an array) with every cell from `visible` merged
// in, or null when nothing new was revealed. Fog of war is persistent: a cell
// that has ever been seen stays seen, so we only ever grow the revealed set.
function mergeNewlyRevealed(visible, revealed) {
    const current = new Set(revealed || []);
    let grew = false;
    for (const key of visible) {
        if (!current.has(key)) {
            grew = true;
            break;
        }
    }
    if (!grew) return null;
    for (const key of visible) current.add(key);
    return Array.from(current);
}

// The GM story-bind modal for indoor POIs (dungeons-lane plan Phase 2) —
// hoisted so Map's body renders it unconditionally and does NOT carry the
// null-guard branch (Map sits at its complexity ceiling). null when no POI is
// being bound. The shared .poi-bind-* styles ride HexMap.css (Map imports it).
function IndoorPoiBindModal({ campaignName, bindPoi, onClose, onApply }) {
    if (!bindPoi) return null;
    return (
        <POIBindModal
            campaignName={campaignName}
            entity={bindPoi}
            onClose={onClose}
            onApply={onApply}
        />
    );
}

// localCharacterName: this device's sidebar-selected character name
// (App-level activeCharacter — per-client local state only, never synced).
// Threaded to Players for the visitor ownership tint (roadmap Item 6);
// undefined on the GM lane keeps every token neutral.
// Rail-mode description chrome (map-controls-sidebar plan, owner 2026-12-26):
// the 📜 toggle + its overlay card own their per-client open flag HERE (the
// MapDeactivatedHint hoist precedent) so the Map host stays under its eslint
// cap. ≥1024px CSS hides the toggle and the overlay (the sidebar's inline
// panel is the face); below that the toggle opens the card over the board.
// UI state only — never persisted, never synced.
function MapDescRailZone({ mapData }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                className="map-desc-rail-toggle no-print"
                onClick={() => setOpen((prev) => !prev)}
                aria-pressed={open}
                aria-label="Toggle map description"
                title="Show the map description"
            >
                <i className="fa-solid fa-scroll" aria-hidden="true"></i>
            </button>
            {open && (
                <div className="map-desc-overlay no-print">
                    <button
                        type="button"
                        className="map-desc-overlay-close"
                        onClick={() => setOpen(false)}
                        aria-label="Close description"
                        title="Close"
                    >
                        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                    </button>
                    <MapDescriptionPanel mapData={mapData} />
                </div>
            )}
        </>
    );
}

// The encounter-token confirm pair (encounter-map-bindings Phase 3) —
// hoisted so Map's body stays at its complexity ceiling: BOTH pending
// descriptors + handlers are owned by useEncounterTokenActions (the
// armed-token menu rows ride in as props), and this component only renders
// the two named confirms — Start (ruling 4: the WHOLE saved roster joins
// initiative) and the all-or-nothing set delete (ruling 6: the confirm names
// the ACTUAL on-map count; the saved encounter survives).
function EncounterTokenConfirmModals({ actions }) {
    const { pendingStart, pendingSetDelete } = actions;
    return (
        <>
            {pendingStart && (
                <DeleteConfirmModal
                    titleId="encounter-start-confirm-title"
                    title="Start Encounter?"
                    confirmLabel="Yes, Start"
                    onCancel={actions.cancelStart}
                    onConfirm={actions.confirmStart}
                >
                    Start &quot;{pendingStart.title}&quot;? Its monsters join the initiative board.
                </DeleteConfirmModal>
            )}
            {pendingSetDelete && (
                <DeleteConfirmModal
                    titleId="encounter-set-delete-confirm-title"
                    title="Delete Encounter Tokens?"
                    confirmLabel="Delete"
                    onCancel={actions.cancelSetDelete}
                    onConfirm={actions.confirmSetDelete}
                >
                    Delete &quot;{pendingSetDelete.title}&quot; — {pendingSetDelete.count} token{pendingSetDelete.count === 1 ? '' : 's'} on this map? The saved encounter stays in the Encounter Builder.
                </DeleteConfirmModal>
            )}
        </>
    );
}

// Named export (the CharSheet.modals.jsx co-located-export precedent): the
// focused confirm-CTA pin rides Map.encounter-token-confirms.test.jsx
// without re-driving the full container harness. The confirm CTA bytes are
// unified app-wide at "Yes, Start" (hex PlacedEncounterConfirms + the
// settlement dock + this pair — encounter-map-bindings cosmetic
// unification, 2026-12-29).
export { EncounterTokenConfirmModals };

// Phase 6 flight (owner ruling 2026-12-31): the ONE altitude-step commit both
// doors ride — the 2D token-menu rows and the 3D selected-token stepper. The
// decision (fly gate, face-value charge, refusal-never-snap) lives in
// resolveAltitudeStep (pure + runtime reads); this seam performs the players[]
// write and the chargeMovement billing so a refusal can never half-write. A
// refusal is loud where the lane makes noise: a named enforcement_denied row
// in the move lane's own denial family (source 'altitude-step'); the altitude
// simply does not move (honest absence on every face — the toast sink is
// drag-hook-local and drilling it into two menus for a rare refusal is
// disproportionate, recorded as a known limit). Module scope keeps the Map
// component inside its statement budget.
function commitAltitudeStep({ player, direction, campaignName, characters, monsters, inWater, setMapData }) {
    const decision = resolveAltitudeStep({ player, direction, campaignName, characters, monsters, inWater });
    if (!decision.ok) {
        addEntry(campaignName, {
            type: 'enforcement_denied',
            creature: player.name || player.id,
            bucket: 'movement',
            rule: 'movementBudget',
            source: 'altitude-step',
            reason: decision.denial.reason,
        }).catch((e) => console.error('[Map:altitude-log]', e));
        return;
    }
    setMapData((prev) => ({
        ...prev,
        players: prev.players.map((c) => (c.id === player.id
            ? { ...c, altitudeFt: decision.altitudeFt }
            : c)),
    }));
    if (decision.budgetActive && decision.feet > 0) {
        chargeMovement({ creatureName: player.name || player.id, feet: decision.feet, campaignName });
    }
}

function Map({ campaignName, characters, isLocalhost, mapName, mapDisplayName, mapIsActive, localCharacterName, onViewNewMap, onBack, backMapTarget, onEncounterCreated, onPoiEntered, onOpenSettlements, onOpenDungeons }) {
    const [gridSize, setGridSize] = useState(30);
    const SVG_SIZE = gridSize * CELL_SIZE;
    const svgRef = useRef(null);

    const [tool, setTool] = useState(TOOL_NONE);
    const [itemsPanelOpen, setItemsPanelOpen] = useState(false);
    const [selectedItem, setSelectedItem] = useState(null);
    const [renamePopover, setRenamePopover] = useState(null);
    // Stat-block modal open state is per-client presentation (was a synced
    // campaign key — a GM "View Stats" press SSE-broadcast the open card to
    // every player tab).
    const [viewingMonster, setViewingMonster] = useState(null);
    const [monstersLoaded, setMonstersLoaded] = useState([]);
    const [selectedPlayer, setSelectedPlayer] = useState(null);
    const [spellMode, setSpellMode] = useState(null);
    const [selectedShape, setSelectedShape] = useState(OverlayShape.SPHERE);
    const [shapeParams, setShapeParams] = useState(DEFAULTS.sphere);
    const [viewMode, setViewMode] = useState('2d');
    // Coordinate legend (backlog 2026-11-21): pure per-client view state, the
    // exact idiom of rulerMode/3D — local useState, default OFF on every
    // mount, never POSTed, never game state, never a GM-only lane.
    const [coordsMode, setCoordsMode] = useState(false);

    // Shared map-notice channel (display-only ephemeral UI — never game
    // state; rendered by MapNoticeToast.jsx on the .map-toast slot). Fed by
    // the rejected-load notice (backlog map-fresh-fallback-silent: a named
    // map whose load 404s/aborts/corrupts opens a fresh copy — the loader
    // reports it here so the user sees WHY the editor is blank) AND by the
    // §8.4 opportunity-attack advisories: `showMapNotice` threads into all
    // three move lanes (usePlayerDragging/useItemDragging/useSelectMove) as
    // `setPopupHtml`, so enforcement_triggered/denied text renders visibly
    // on the board instead of living only in the campaign log. Those
    // producers pass { sticky: true } (backlog 2026-11-03 CN) — the advisory
    // stays until dismissed; the rejected-load lane keeps the 4000ms timer.
    // The token-eviction lane (backlog 2026-11-13 CF) also feeds it: mount
    // reconcile dropping roster-less player tokens announces the count/reason
    // instead of vanishing them silently.
    const {
        message: mapNotice,
        sticky: mapNoticeSticky,
        show: showMapNotice,
        dismiss: dismissMapNotice,
    } = useEphemeralToast(4000);

    const {
        mapData, setMapData, placedItems, setPlacedItems, flushSave,
        saveFailed, saveFailureCopy, saveRetryExhausted, retrySave, mergeUnflushedPlayers,
    } = useMapLoader({
        campaignName, characters, mapName, mapDisplayName, gridSize, setGridSize, isLocalhost,
        onLoadRejected: showMapNotice,
        onTokensEvicted: showMapNotice,
    });

    // Adopt-on-mount trio (owner ruling 2026-12-07, backlog run BS): the doc's
    // flat zoom/panX/panY initialize the 2D camera; committed gestures ride
    // back down through setMapData → the EXISTING debounced whole-doc PUT
    // lane (GM-origin only — flushSave drops every visitor write). The inline
    // callback identity is irrelevant: the hook reads it through a ref.
    const {
        zoom, panX, panY,
        zoomIn, zoomOut, resetView,
        gridCenterX, gridCenterY,
        getGridFromEvent,
        panning, handlePanStart, handlePanMove, handlePanEnd,
        clientToSVG,
    } = useZoomPan(svgRef, {
        keyboardEnabled: viewMode !== '3d',
        storedView: mapData
            ? { zoom: mapData.zoom, panX: mapData.panX, panY: mapData.panY }
            : null,
        viewKey: mapName,
        onViewCommit: (nextZoom, nextPanX, nextPanY) => setMapData(prev => (
            !prev || (prev.zoom === nextZoom && prev.panX === nextPanX && prev.panY === nextPanY)
                ? prev
                : { ...prev, zoom: nextZoom, panX: nextPanX, panY: nextPanY }
        )),
    });

    // Item/token removal staging (backlog 2026-11-01 AZ2): the named confirm
    // is the in-app DeleteFromMapModal tier — a delete request STAGES as a
    // pendingDelete descriptor (usePlacedItems), cancel is fully inert,
    // confirm runs the writer exactly once. Mounted once below, so BOTH the
    // SVG context menus and the ItemDetailsDock ride it. Declared BEFORE the
    // indoor POI lane so its requestDelete seam can arm the SAME dialog.
    const {
        handleToggleItemVisibility,
        handleDeleteItem,
        handleToggleDoor,
        handlePatchItem,
        handleCycleItemLight,
        handleCyclePlayerLight,
        handleRotate,
        requestDelete,
        pendingDelete,
        cancelDelete,
        confirmDelete,
    } = usePlacedItems(setPlacedItems, setSelectedItem, placedItems, setMapData);

    // Indoor POI lane (marker render + right-click hide/delete) — see
    // hooks/useIndoorPois.js; document edits ride setMapData's autosave.
    // Delete arms the SAME requestDelete dialog tier as the token/prop/
    // player lanes (backlog 2026-11-01 BA).
    const {
        selectedPoi,
        closePoiMenu,
        handlePoiContextMenu,
        handleTogglePoiVisibility,
        handleDeletePoi,
        bindPoi,
        openBind,
        closeBind,
        applyBinding,
        handleAddPoi,
        handleRenamePoi,
    } = useIndoorPois({ setMapData, mapData, requestDelete });

    const {
        painting,
        handleGridPointerDown,
        handleGridPointerMove,
        handleGridPointerUp,
        handleGridPointerLeave,
    } = useWallDrawing({ isLocalhost, tool, getGridFromEvent, svgRef });

    const {
        selectionRect, selectedWalls, selectedItems, moveOffset,
        selectedWallsRef, selectedItemsRef, selectStart, moveStartGrid,
        placedItemsRef, mapDataRef,
        handleSelectPointerDown, handleSelectPointerMove, handleSelectPointerUp,
    } = useSelectMove({ isLocalhost, tool, getGridFromEvent, svgRef, campaignName, characters, monsters: monstersLoaded, setPopupHtml: showMapNotice });

    const {
        rulerMode, setRulerMode,
        rulerStart, rulerEnd, rulerPreview,
        resetRuler,
        handleRulerPointerDown, handleRulerPointerMove, handleRulerPointerUp,
    } = useRuler();

    const {
        overlays,
        addOverlay,
        updateOverlay,
        updateOverlayImmediate,
        removeOverlay,
        clearOverlays,
        pendingOverlayAction,
        cancelOverlayAction,
        confirmOverlayAction,
        handleSSEEvent: handleSpellOverlayEvent,
        // Named-refusal surface (bug-overlay-falsy-param-placement-silent-
        // ghost): a refused overlay write rolls back its optimistic row and
        // the server's plain-English 400 copy shows on the shared
        // map-notice toast (same producer pattern as useMapLoader's
        // onLoadRejected/onTokensEvicted above).
    } = useSpellOverlay(campaignName, mapName, { onWriteRejected: showMapNotice });

    const {
        spellDraft,
        dragOverlay, rotateOverlay,
        spellDragActiveRef,
        handleSpellPointerDown, handleSpellPointerMove, handleSpellPointerUp,
        handleSpellRotateStart,
        handleSpellDragMove, handleSpellDragEnd,
    } = useSpellHandlers({
        rulerMode, getGridFromEvent, clientToSVG,
        addOverlay, shapeParams, updateOverlay, updateOverlayImmediate, svgRef,
    });

    // ONE VariableStatement, TWO hooks — Map sits at its max-statements cap,
    // and a second declarator reclaims the room the encounter-token lane needs
    // (the IndoorPoiBindModal/MapDescRailZone hoist family). useMapDrops gains
    // the campaign + notice sink for its `encounter:` deploy leg;
    // useEncounterTokenActions owns BOTH armed-confirm lanes (Start + set
    // delete) rendered by the hoisted EncounterTokenConfirmModals below.
    const { handleDrop } = useMapDrops({ isLocalhost, getGridFromEvent, setMapData, setPlacedItems, placedItems, gridSize, campaignName, showMapNotice }),
        encounterTokenActions = useEncounterTokenActions({ campaignName, characters, placedItems, setPlacedItems, setSelectedItem, showMapNotice });

    useEffect(() => {
        loadMonsters().then(setMonstersLoaded).catch((e) => { console.error("[Map] Error:", e); });
    }, []);

    const handleViewStats = useCallback((itemId) => {
        const item = placedItems.find(i => i.id === itemId);
        if (!item || item.type !== 'npc') return;
        const baseName = (item.name || '').replace(/\s+\d+$/, '');
        const monster = (monstersLoaded || []).find(
            m => m.name.toLowerCase() === baseName.toLowerCase()
        );
        if (monster) {
            setViewingMonster(monster);
        }
    }, [placedItems, monstersLoaded]);

    const monsterFound = useMemo(() => {
        if (!selectedItem) return false;
        const item = placedItems.find(i => i.id === selectedItem.id);
        if (!item || item.type !== 'npc') return false;
        const baseName = (item.name || '').replace(/\s+\d+$/, '');
        return (monstersLoaded || []).some(
            m => m.name.toLowerCase() === baseName.toLowerCase()
        );
    }, [selectedItem, placedItems, monstersLoaded]);

    const { handleSSEEvent: handleMapSSEEvent } = useSSESync({
        campaignName, mapName, setGridSize, setMapData, setPlacedItems,
        mergeUnflushedPlayers,
    });

    const handleSSEEvent = useCallback((event) => {
        handleMapSSEEvent(event);
        handleSpellOverlayEvent(event);
    }, [handleMapSSEEvent, handleSpellOverlayEvent]);

    const { dragging, snapToast, showSnapToast, handlePointerDown, handlePointerMove, handlePointerUp } = usePlayerDragging({
        svgRef, mapData, gridSize, panX, panY, setMapData, gridCenterX, gridCenterY, rulerMode, spellMode, tool, campaignName,
        isLocalhost, walls: getWalls(mapData), placedItems, characters, monsters: monstersLoaded, setPopupHtml: showMapNotice,
    });

    const { itemDragging, handleItemPointerDown, handleItemPointerMove, handleItemPointerUp: handleItemPointerUpHook, handleItemPointerLeave } = useItemDragging({
        svgRef, placedItems, setPlacedItems, gridSize, gridCenterX, gridCenterY, rulerMode, spellMode, tool, campaignName, mapData,
        setPopupHtml: showMapNotice,
    });

    // Same-cell token stacking (GA 2026-11-10 drag-ambiguity fix): deterministic
    // micro-offsets so overlapping tokens stay visibly distinct and the token
    // VISIBLE under the pointer is the one the paint-order hit-test grabs.
    // See services/maps/tokenStackOffsets.js for the paint-order contract.
    const tokenStackOffsets = useMemo(
        () => buildTokenStackOffsets({ mapData, placedItems, dragging, itemDragging }),
        [mapData, placedItems, dragging, itemDragging]
    );

    // Click-select press recorder (see resolveItemClick): the left-button
    // drag hook stopPropagations pointerdown, so a press on a token never
    // routes to the pan/paint lanes — the wrapper records at the target phase
    // BEFORE delegating. Recorded ONLY in the default (pan) mode: paint/erase/
    // select tools and ruler/spell lanes record nothing, so their clicks can
    // never select. The svg's own onClick (React bubble phase — click is NOT
    // suppressed by the hook's pointerdown preventDefault/capture; verified
    // live 2026-10-25) consumes-and-clears the press on every gesture, so a
    // stale press can never select a different item later.
    const itemPressRef = useRef(null);
    const handleItemPointerDownTracked = useCallback((e, itemId) => {
        if (e.button === 0 && tool === TOOL_NONE && !rulerMode && !spellMode) {
            const item = (placedItems || []).find(i => i.id === itemId);
            itemPressRef.current = item
                ? { itemId, gridX: item.gridX, gridY: item.gridY, clientX: e.clientX, clientY: e.clientY }
                : null;
        } else {
            itemPressRef.current = null;
        }
        handleItemPointerDown(e, itemId);
    }, [tool, rulerMode, spellMode, placedItems, handleItemPointerDown]);

    // Exploration memory: merge newly revealed cells into the persisted set so
    // uncovered areas stay uncovered. GM (localhost) only — the write PUTs the
    // whole map document (useMapLoader autosave) and is idempotent ONLY when the
    // client is the single author. A read-only (network) client that merges its
    // own line-of-sight back in resurrects cells the GM just fogged: live
    // 2026-10-24 a LAN player tab PUT revealed=400 seconds after a GM fog reset
    // (bug-player-clients-clobber-fog-reset). Players still mirror every map
    // change they DO receive via SSE (useSSESync); they just never author it.
    // ONE destructure feeds the revealed read and both derived-overlay
    // hooks — Map sits at its eslint max-statements/complexity ceilings, so
    // these must share a statement and avoid per-call `?.` (byte-identical
    // reads either way).
    const overlaysSource = mapData || {}, revealed = overlaysSource.revealed;
    const { fog, visible } = useFogOfWar(overlaysSource.players, overlaysSource.walls, placedItems, gridSize, revealed);

    // Dynamic lighting veil (deferred plan C): per-map document flag (same
    // absent-means-OFF lane as lastKnownMode — the GM press rides the ~1s
    // autosave PUT, players adopt on the map-data SSE echo). OFF ⇒ the hook
    // computes nothing and the overlay renders no DOM: today's map, byte-
    // identical. Read-only spectacle — no rules lane consults light (v1 law).
    const lighting = useLighting(overlaysSource.lighting, overlaysSource.players, overlaysSource.walls, placedItems, gridSize);

    // Last-known-position ghosts (roadmap Item 7): the per-client position
    // memory is HOISTED here from PlacedItems so it survives a 2D→3D→2D view
    // flip — Map stays mounted while the whole 2D tree (PlacedItems included)
    // unmounts, so a creature still in fog re-enters 2D ghosting at its
    // last-seen cell immediately, with no live re-sighting. This is still
    // page-local derived state (a ref cache inside the hook, fed only by data
    // this client already received): a reload or map navigation unmounts Map
    // and drops it exactly as before, and the hook returns null on the GM
    // lane and while the toggle is OFF (cache dropped — re-arm never ghosts
    // from stale pre-toggle knowledge). No new persisted state of any kind.
    const ghostCells = useLastKnownPositions(placedItems, fog, getLastKnownMode(mapData), isLocalhost);

    useEffect(() => {
        if (!isLocalhost) return;
        const next = mergeNewlyRevealed(visible, revealed);
        if (next) {
            setMapData(prev => ({ ...prev, revealed: next }));
        }
    }, [isLocalhost, visible, revealed, setMapData]);

    // GM: wipe exploration memory, leaving only the current line of sight
    // uncovered (the map's starting state).
    const resetFog = useCallback(() => {
        if (!isLocalhost) return;
        setMapData(prev => ({ ...prev, revealed: Array.from(visible) }));
    }, [isLocalhost, visible, setMapData]);

    const { npcImages, setNpcImages } = useNpcImageCache(placedItems, campaignName);

    // Rename by the token's stable id, never by name: duplicate-named tokens
    // (every unnamed palette NPC displays "NPC") used to ALL rename together
    // when one was edited (bug-map-rename-all-same-named-tokens). Mirrors the
    // sibling id-matched ops in ItemContextMenu (delete/rotate/visibility).
    // The npcImages reset stays keyed on the new name so a renamed token never
    // inherits an image cached under that name from a different NPC.
    const handleRenameItem = useCallback((id, newName) => {
        if (!id || !newName || !newName.trim()) return;
        setPlacedItems(prev =>
            prev.map(item =>
                item.id === id ? { ...item, name: newName.trim() } : item
            )
        );
        setRenamePopover(null);
        setSelectedItem(null);
        setNpcImages(prev => ({ ...prev, [newName.trim()]: null }));
    }, [setNpcImages, setPlacedItems, setRenamePopover, setSelectedItem]);

    // Player-token removal rides the SAME in-app named-confirm modal as the
    // placed-item lane (backlog 2026-11-01 AZ2): stage `Remove "<name>" from
    // the map?` via requestDelete (verb on the descriptor); the setMapData
    // edit only fires on confirm — cancel writes nothing to the autosave PUT
    // lane. The menu still closes at the request (the dialog owns the
    // decision now; same net UX as the retired native confirm).
    const handleRemovePlayer = useCallback((playerId) => {
        const player = mapData.players.find(p => p.id === playerId);
        requestDelete({
            action: 'Remove',
            label: (player && (player.name || player.id)) || 'player',
            confirm: () => setMapData(prev => ({
                ...prev,
                players: prev.players.filter(p => p.id !== playerId),
            })),
        });
        setSelectedPlayer(null);
    }, [mapData, setMapData, requestDelete, setSelectedPlayer]);

    const handleCloseMenu = useCallback(() => {
        setSelectedItem(null);
        setSelectedPlayer(null);
        setRenamePopover(null);
        closePoiMenu();
        itemPressRef.current = null;
    }, [setSelectedItem, setSelectedPlayer, setRenamePopover, closePoiMenu]);

    // Left-click / tap on a placed item selects it (backlog 2026-10-25:
    // delete was contextmenu-only). The captured pointer's click lands on the
    // svg root (Playwright-verified 2026-10-25), so this single svg handler is
    // the consumption seam: a same-cell, near-zero-movement press becomes a
    // { id, gridX, gridY, via: 'click' } selection that surfaces the visible
    // ItemDetailsDock; anything else (empty canvas, drag) keeps the existing
    // close-on-click behavior. The `via` marker keeps the right-click lane
    // byte-identical (no marker → SVG context menu exactly as before).
    const handleSvgClick = useCallback((e) => {
        if (e.button !== 0) return;
        const press = itemPressRef.current;
        itemPressRef.current = null;
        const clicked = resolveItemClick(press, e, placedItems);
        if (clicked) setSelectedItem({ ...clicked, via: 'click' });
        else handleCloseMenu();
    }, [placedItems, setSelectedItem, handleCloseMenu]);

    const handleRenameClicked = (event, item, defaultName) => {
        if (!svgRef.current) return;
        const svgRect = svgRef.current.getBoundingClientRect();
        const placedItem = placedItems.find(i => i.id === item.id);
        const vbX = panX;
        const vbY = panY;
        const scaleX = svgRect.width / (SVG_SIZE / zoom);
        const scaleY = svgRect.height / (SVG_SIZE / zoom);
        const menuSvgX = gridCenterX(item.gridX) + 10;
        const menuSvgY = gridCenterY(item.gridY) + 10;
        const domX = svgRect.left + (menuSvgX - vbX) * scaleX;
        const domY = svgRect.top + (menuSvgY - vbY) * scaleY + 80;
        setSelectedItem(null);
        // id is threaded straight through to the commit handler so the rename
        // targets exactly this token even when other placedItems share its name.
        setRenamePopover({ id: item.id, name: defaultName || placedItem?.name || 'NPC', position: { left: `${domX}px`, top: `${domY}px` } });
    };

    // Mirror latest state into the refs the select-move lane reads mid-gesture.
    // The DOCUMENT/selection mirrors are consolidated into ONE effect
    // (idempotent .current writes — no ordering need) to hold Map at its
    // max-statements cap (one statement reclaimed for the coords-legend flag).
    useEffect(() => {
        placedItemsRef.current = placedItems;
        mapDataRef.current = mapData;
        selectedWallsRef.current = selectedWalls;
        selectedItemsRef.current = selectedItems;
    }, [placedItems, mapData, selectedWalls, selectedItems, placedItemsRef, mapDataRef, selectedWallsRef, selectedItemsRef]);

    const handleToolPanStart = useCallback((e) => {
        if (spellDragActiveRef.current) return;
        // Manual marker placement (dungeons-lane plan Phase 3): with the
        // TOOL_MARKER tool armed, the next left-click DROPS a labeled landmark
        // at that cell and immediately arms the rename popover (the GM names the
        // marker at placement time), then resets to TOOL_NONE. Intercepted
        // BEFORE the pan/tool lanes so a placement never pans or paints. The
        // rename-popover DOM-anchor math mirrors handleRenameClicked; tagged
        // `kind: 'poi'` so the commit branches to handleRenamePoi.
        if (tool === TOOL_MARKER) {
            if (e.button !== 0) return;
            const cell = getGridFromEvent(e);
            if (cell && svgRef.current) {
                const gridX = Math.floor(cell.gridX);
                const gridY = Math.floor(cell.gridY);
                const newId = handleAddPoi(gridX, gridY);
                const svgRect = svgRef.current.getBoundingClientRect();
                const scaleX = svgRect.width / (SVG_SIZE / zoom);
                const scaleY = svgRect.height / (SVG_SIZE / zoom);
                const domX = svgRect.left + (gridCenterX(gridX) + 10 - panX) * scaleX;
                const domY = svgRect.top + (gridCenterY(gridY) + 10 - panY) * scaleY + 80;
                setRenamePopover({ id: newId, name: 'Marker', position: { left: `${domX}px`, top: `${domY}px` }, kind: 'poi' });
            }
            setTool(TOOL_NONE);
            return;
        }
        // Back-stop interlock: with the ruler armed, a canvas gesture is a
        // measurement and must NEVER mutate the map document. The toolbar
        // interlock prevents dual-arming; this lane defends the map file
        // regardless of how tool and rulerMode got armed together. Pan still
        // runs so the measurement view stays draggable.
        if (!rulerMode) {
            if (tool === TOOL_PAINT || tool === TOOL_ERASE) {
                handleGridPointerDown(e, setMapData);
                return;
            }
            if (tool === TOOL_SELECT) {
                handleSelectPointerDown(e, placedItems, mapData);
                return;
            }
        }
        handlePanStart(e, panX, panY);
    }, [tool, getGridFromEvent, handleAddPoi, svgRef, SVG_SIZE, zoom, gridCenterX, gridCenterY, panX, panY, setTool, setRenamePopover, rulerMode, handleGridPointerDown, handleSelectPointerDown, handlePanStart, placedItems, mapData, setMapData, spellDragActiveRef]);

    const handleToolPointerMove = useCallback((e) => {
        handlePointerMove(e);
        handleItemPointerMove(e);
        handleGridPointerMove(e, setMapData, painting, tool);
        handleSelectPointerMove(e);
        handlePanMove(e);
        handleSpellPointerMove(e, spellDraft);
        handleSpellDragMove(e, dragOverlay, rotateOverlay, overlays, getGridFromEvent, clientToSVG, updateOverlay);
        handleRulerPointerMove(e, rulerMode, rulerStart, rulerEnd, getGridFromEvent);
    }, [handlePointerMove, handleItemPointerMove, handleGridPointerMove, handleSelectPointerMove, handlePanMove, handleSpellPointerMove, handleSpellDragMove, handleRulerPointerMove, setMapData, painting, tool, spellDraft, dragOverlay, rotateOverlay, overlays, getGridFromEvent, clientToSVG, updateOverlay, rulerMode, rulerStart, rulerEnd]);

    const handleToolPointerUp = useCallback((e) => {
        // Token-drag persistence-order fix (Item 6 #1, witnessed live 2026-11-25):
        // the player-drag lane is the ONLY stroke lane that rewrites the document
        // AT RELEASE (occupied-cell/wall snaps redirect the token in
        // handlePointerUp). Flushing FIRST serialized the stale pre-commit ghost
        // document; that PUT's own map-data SSE echo then overwrote the snapped
        // commit and the newer pending write was cancelled as zero-edit churn —
        // the token landed on the snap cell for a heartbeat, then teleported back
        // onto the occupier (same root-cause family as L5-002's budget race,
        // whose ghost-side gate can never cover the occupied legs: walking OVER
        // occupied cells mid-drag is legal). While a token drag completes this
        // pointer-up, skip the pre-commit flush; the committed doc rides the
        // normal 1s autosave (and the pagehide safety net). Every other stroke —
        // paint/walls/items/select, whose final write already happened during
        // pointermove — keeps the up-time flush byte-identically.
        if (!dragging) flushSave();
        handlePointerUp(e);
        handleItemPointerUpHook(e);
        handleGridPointerUp(e);
        handleSelectPointerUp(e, placedItems, mapData, setMapData, setPlacedItems);
        handlePanEnd(e);
        handleSpellPointerUp(e, spellDraft, spellMode, addOverlay, shapeParams);
        handleSpellDragEnd(e, dragOverlay, rotateOverlay, overlays, getGridFromEvent, clientToSVG, updateOverlayImmediate, svgRef);
        handleRulerPointerUp(e, rulerMode, svgRef);
    }, [dragging, flushSave, handlePointerUp, handleItemPointerUpHook, handleGridPointerUp, handleSelectPointerUp, handlePanEnd, handleSpellPointerUp, handleSpellDragEnd, handleRulerPointerUp, placedItems, mapData, setMapData, setPlacedItems, spellDraft, spellMode, addOverlay, shapeParams, dragOverlay, rotateOverlay, overlays, getGridFromEvent, clientToSVG, updateOverlayImmediate, rulerMode, svgRef]);

    const handleToolPointerLeave = useCallback((e) => {
        // ONE flush per stroke (backlog 2026-12-06 run BF twin census, live-
        // proved): the pointer-up above already committed the stroke document,
        // and a pointerleave that follows a completed up — an inter-stroke
        // harness/pointer move, or the boundary events a pointer-capture
        // release re-fires — must NEVER flush a second time. On a healthy lane
        // the up-flush consumes pendingSaveRef and the leave flush was an
        // invisible no-op; on a FAILING lane `requeueFailedSave` has restored
        // the rejected document to the queue and the 2 s ladder owns it, so the
        // unconditional leave flush re-PUT the SAME bytes ~20–40 ms after the
        // up leg — doubling the red console and eating ladder rung 1. Only a
        // leave that IS the gesture's commit seam (a gesture still live when the
        // pointer left the canvas — the capture-loss fallback) may flush.
        // Persistence is otherwise unchanged: every queued document still rides
        // the 1 s autosave debounce, the unmount flush and the pagehide
        // keepalive safety net.
        if (painting || dragging || itemDragging || selectStart.current || moveStartGrid.current) {
            flushSave();
        }
        // The event must ride: useItemDragging's leave leg dereferences
        // e.pointerId to release capture, so an eventless invocation
        // TypeErrors whenever the pointer leaves mid-item-drag (the
        // capture-loss fallback lane this flush exists for).
        handleItemPointerLeave(e);
        handleGridPointerLeave(e);
        handleSelectPointerUp(e, placedItems, mapData, setMapData, setPlacedItems);
    }, [painting, dragging, itemDragging, selectStart, moveStartGrid, flushSave, handleItemPointerLeave, handleGridPointerLeave, handleSelectPointerUp, placedItems, mapData, setMapData, setPlacedItems]);

    const handleSetRulerMode = useCallback((value) => {
        setRulerMode(value);
        if (value) {
            setSpellMode(null);
            // Interlock: arming the ruler disarms the paint/erase/select tools
            // too (mirrors the spell clear above). Without it a dual-armed
            // canvas click both measured AND committed wall edits to the map
            // file (ruler-not-interlocked bug, face b).
            setTool(TOOL_NONE);
            resetRuler();
        }
    }, [setRulerMode, setSpellMode, setTool, resetRuler]);

    // AI Dress in-view mount (backlog ai-dress-belongs-in-map-view): the hook
    // owns the ops mirror + GM gating and hands back the ready toolbar button
    // and canvas overlay elements (both null-wiped on close/Apply/unmount).
    const dress = useDressMount({
        surface: 'square', campaignName, mapName, mapDisplayName, isLocalhost,
        mapData, placedItems, gridSize, gridCenterX, gridCenterY,
    });

    if (!mapData) return null;

    // Outdoor + settlement boards delegate entirely (see DelegatedBoard);
    // everything below is the indoor branch.
    if (DELEGATED_BOARD_TYPES.has(mapData.type)) {
        return (
            <DelegatedBoard
                mapData={mapData}
                campaignName={campaignName}
                mapName={mapName}
                mapDisplayName={mapDisplayName}
                onBack={onBack}
                backMapTarget={backMapTarget}
                characters={characters}
                onEncounterCreated={onEncounterCreated}
                onPoiEntered={onPoiEntered}
                isLocalhost={isLocalhost}
                localCharacterName={localCharacterName}
                onOpenSettlements={onOpenSettlements}
                onOpenDungeons={onOpenDungeons}
            />
        );
    }

    // Click-select details dock / contextmenu menu split — see selectionChromeFor.
    const { menuSelection, dockItem } = selectionChromeFor(selectedItem, placedItems, viewMode, isLocalhost);

    return (
        // data-testid: mount-proof hook for automation — present ONLY while an
        // indoor map editor is mounted (root renders null until mapData loads,
        // and HexMap carries the same id for outdoor maps). Proves the maps
        // list "Open" click actually navigated, without polling for tokens.
        <div className="map" data-testid="map-editor">
            <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />
            {/* Surface ambience (owner ruling 2027-01-01): the indoor board's
                bed — dungeon floor, or the sea/underwater bed for a
                generator-stamped sceneKind scene (owner feedback 2027-01-01
                cycle 18; surfaceAmbience.js owns the table). Mounted at the
                board root OUTSIDE the 2D↔3D swap (the surface is unchanged
                by the view toggle) and inside the indoor branch only — a
                delegated outdoor/settlement board mounts its own host, so
                exactly ONE surface bed ever plays. */}
            <SurfaceAmbience surface="indoor" sceneKind={mapData.sceneKind} />
            {viewMode === '3d' ? (
                <Map3D
                    campaignName={campaignName}
                    mapData={mapData}
                    placedItems={placedItems}
                    characters={characters}
                    isLocalhost={isLocalhost}
                    fog={fog}
                    npcImages={npcImages}
                    // Size-aware 3D footprints (owner request 2026-12-31): the
                    // scene's token builders scale the body in all three
                    // dimensions from the same bestiary the 2D lanes read.
                    monsters={monstersLoaded}
                    overlays={overlays}
                    // Overlay manage lane (backlog 2026-12-06 BI): the 3D card
                    // removes/clears through the SAME hook handlers the 2D
                    // panel arms — the overlays prop is already the hook's
                    // board-scoped view, and the named-confirm modal mounts at
                    // this root outside the viewMode branch. Manage-only: the
                    // wand/params placement lanes stay 2D.
                    onRemoveOverlay={removeOverlay}
                    onClearOverlays={clearOverlays}
                    // Phase 6 flight: the 3D selected-token altitude stepper
                    // writes through the SAME hook handler the 2D token-menu
                    // rows ride (setMapData autosave lane).
                    onAltitudeStep={(player, direction) => commitAltitudeStep({ player, direction, campaignName, characters, monsters: monstersLoaded, inWater: mapData?.sceneKind === 'underwater', setMapData })}
                    // Hoisted last-known lane (Item 7): the exact ghostCells
                    // value the 2D PlacedItems receives — the 3D ghost face is
                    // the same derived memory, never a second tracker.
                    ghostCells={ghostCells}
                    // Phase-2 click-to-move commit lane (plan 3d-gameplay.md):
                    // the 3D selection routes through the SAME shared commit
                    // service the 2D drag runs — one move pipeline, one set of
                    // log rows, one toast channel.
                    onTokenMove={({ player, requestedX, requestedY, startX, startY, unconstrained, reachable }) => commitTokenMove({
                        player, mapData, gridSize, walls: getWalls(mapData), placedItems,
                        campaignName, characters, monsters: monstersLoaded, requestedX, requestedY, startX, startY,
                        unconstrained, reachable, setMapData, showSnapToast, setPopupHtml: showMapNotice,
                    })}
                    // Phase-3 creature move lane (owner: "monster should be
                    // movable in 3D by the GM"): the GM-free-move law verbatim —
                    // clamp to the board, write the placedItems row, run the
                    // opportunity trigger for the mover (moverIsPlayer false).
                    // No budget clamp, no occupancy redirect (the settled 2D
                    // useItemDragging law, owner decision 2026-11-10).
                    onMonsterMove={({ item, requestedX, requestedY, startX, startY }) => {
                        const clampedX = Math.max(0, Math.min(gridSize - 1, requestedX));
                        const clampedY = Math.max(0, Math.min(gridSize - 1, requestedY));
                        if (startX === clampedX && startY === clampedY) return;
                        setPlacedItems((prev) => prev.map((i) => (
                            i.id === item.id ? { ...i, gridX: clampedX, gridY: clampedY } : i
                        )));
                        onTokenMoveLanded({
                            campaignName,
                            moverName: item.name || item.id,
                            moverIsPlayer: false,
                            fromCell: { gridX: startX, gridY: startY },
                            toCell: { gridX: clampedX, gridY: clampedY },
                            mapData,
                            setPopupHtml: showMapNotice,
                        }).catch((err) => console.error('[Map:onMonsterMove opportunity-trigger]', err));
                    }}
                    // Phase-3 wand lane (plan 3d-gameplay.md): the 3D chrome
                    // mounts the SAME wand card and commits through the SAME
                    // addOverlay handler; spellMode/shape state is SHARED with
                    // the 2D sidebar (one armed wand across view modes — arm in
                    // 2D, switch to 3D, the wand is still armed). onPlaceOverlay
                    // is the hook's addOverlay; Map3D builds the row with the
                    // canonical createOverlay builder (one row shape, both surfaces).
                    spellMode={spellMode}
                    setSpellMode={setSpellMode}
                    selectedShape={selectedShape}
                    setSelectedShape={setSelectedShape}
                    shapeParams={shapeParams}
                    setShapeParams={setShapeParams}
                    onPlaceOverlay={addOverlay}
                    onExit={() => setViewMode('2d')}
                />
            ) : (
                <>
            {/* Docked sidebar + full-height board column (map-controls-sidebar
                plan, owner 2026-12-26): the board is the flex remainder of a
                ROW, so the toolbar stack no longer eats the square map's
                height. The sidebar collapses to an icon rail below 1024px. */}
            <div className="map-layout">
            <aside className="map-sidebar">
            <MapToolbar
                mapName={mapName}
                displayName={mapData.displayName}
                isLocalhost={isLocalhost}
                // Deactivated-map advisory flag (App '__map__' seam) — the
                // toolbar renders the subtle header hint when false.
                mapIsActive={mapIsActive}
                // Opt-in jump to the map the GM just activated while this
                // orphaned board stayed open (visitor-only, App-derived);
                // undefined keeps the advisory button-free.
                onViewNewMap={onViewNewMap}
                tool={tool}
                setTool={setTool}
                gridSize={gridSize}
                // Resize lane (plan map-resize.md): the campaign + the host's
                // success toast feed the GM-only resize door (MapDocControls).
                campaignName={campaignName}
                onResized={(result) => showMapNotice(`${result.message} — now ${result.gridSize}×${result.gridSize} cells`, 4000)}
                itemsPanelOpen={itemsPanelOpen}
                setItemsPanelOpen={setItemsPanelOpen}
                zoomIn={zoomIn}
                zoomOut={zoomOut}
                resetView={resetView}
                resetFog={resetFog}
                onBack={onBack}
                backMapTarget={backMapTarget}
                rulerMode={rulerMode}
                setRulerMode={handleSetRulerMode}
                coordsMode={coordsMode}
                onToggleCoords={() => setCoordsMode(prev => !prev)}
                onEnter3D={() => setViewMode('3d')}
                // Last-known-position mode (roadmap Item 7): the flag lives ON
                // THE MAP DOCUMENT (default absent = OFF), so every client
                // renders the same rule — the GM press rides setMapData's
                // ~1s autosave PUT, players receive it on the map-data SSE
                // echo (useSSESync). GM-only control (toolbar gates it);
                // outdoor maps never reach this branch (HexMap above).
                lastKnownMode={!!mapData.lastKnownMode}
                onToggleLastKnown={() => setMapData(prev => ({ ...prev, lastKnownMode: !prev.lastKnownMode }))}
                floorStyle={mapData.floorStyle}
                onFloorStyleChange={(v) => setMapData(prev => ({ ...prev, floorStyle: v }))}
                // Wall-style toggle (owner 2026-12-26): the same document-flag
                // lane as floorStyle — the pick rides setMapData's autosave PUT
                // and every client adopts it over the SSE echo. RENDERING only:
                // walls stay cell keys; paint/erase/fog never consult it.
                wallStyle={mapData.wallStyle}
                onWallStyleChange={(v) => setMapData(prev => ({ ...prev, wallStyle: v }))}
                lightingMode={!!mapData.lighting}
                onToggleLighting={() => setMapData(prev => ({ ...prev, lighting: !prev.lighting }))}
                spellOverlayState={{
                    spellMode,
                    setSpellMode,
                    selectedShape,
                    setSelectedShape,
                    shapeParams,
                    setShapeParams,
                    overlays,
                    removeOverlay,
                    clearOverlays,
                }}
                // AI Dress in the map-view toolbar (GM-only like the other
                // authoring tools) — same component as the list-row shortcut,
                // docked variant; its ops drive the canvas overlay preview.
                // The hook already nulls both pieces for LAN players.
                dressButton={dress.button}
            />
            {/* Read-only description panel (backlog 2026-10-26) — the sidebar's
                CSS order lifts it visually to the TOP (right under the header,
                above the tool groups): readable width, scrolls with the
                sidebar, never crushed by the board column (owner 2026-12-26,
                map-controls-sidebar plan). Self-gates on empty description. */}
            <MapDescriptionPanel mapData={mapData} />
            {/* Rail-mode description chrome (map-controls-sidebar plan): the 📜
                toggle + overlay card own their per-client state inside the
                hoisted zone (hidden ≥1024px where the inline panel above is
                the face). Hoisted so Map stays under its eslint cap. */}
            <MapDescRailZone mapData={mapData} />
            </aside>
            <div className="map-board">
            {/* Keyboard + wheel camera hint (owner 2026-11-25, trackpad
                game-day; wheel wording folded to hex-chip parity 2026-12-08,
                run BW): the .map3d-hint idiom on the 2D board — muted one-liner
                so the WASD/arrow/+/-/R and plain-wheel zoom lanes are
                discovered, not memorized. FLOATING over the board corner
                (settlement idiom) so it never eats the square map's height. */}
            <div className="map-keyboard-hint no-print">
                <i className="fa-solid fa-circle-info"></i>
                <span>WASD/arrows to pan · Scroll or +/- to zoom · Shift 2× pan · R to reset view</span>
            </div>
            <svg
                ref={svgRef}
                viewBox={`${panX} ${panY} ${SVG_SIZE / zoom} ${SVG_SIZE / zoom}`}
                className="grid-svg"
                // 5' grid law (owner 2026-12-09): the authored floor material
                // tints the grid lines per style so the distance/movement
                // grid stays readable over every face (Map.css).
                data-floor={mapData.floorStyle || undefined}
                onPointerDown={(e) => { handleSpellPointerDown(e, spellMode, overlays); handleRulerPointerDown(e, { rulerMode, rulerStart, rulerEnd, getGridFromEvent, svgRef }); handleToolPanStart(e); }}
                onPointerMove={handleToolPointerMove}
                onPointerUp={handleToolPointerUp}
                onPointerLeave={handleToolPointerLeave}
                onContextMenu={(e) => e.preventDefault()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={handleSvgClick}
                style={{ cursor: getCursor({ panning, rulerMode, tool, moveOffset }) }}
            >
                <defs>
                    <BarrelSVG id="barrel" />
                    <TableSVG id="table" />
                    <BedSVG id="bed" />
                    <FirePitSVG id="firepit" />
                    <DoorSVG id="door" />
                    <SecretDoorSVG id="secretDoor" />
                    <TrapSVG id="trap" />
                    <PillarSVG id="pillar" />
                    <StairsSVG id="stairs" />
                    <AltarSVG id="altar" />
                    <ArrowSlitWallSVG id="arrowSlitWall" />
                    <BookshelfSVG id="bookshelf" />
                    <ChairSVG id="chair" />
                    <ChestSVG id="chest" />
                    <CrateSVG id="crate" />
                    <FountainSVG id="fountain" />
                    <SkeletonSVG id="skeleton" />
                    <StatueSVG id="statue" />
                    <TorchSVG id="torch" />
                    <WebSVG id="web" />
                    <TreeSVG id="tree" />
                    <BoulderSVG id="boulder" />
                    <BushSVG id="bush" />
                    {/* Shared "?" placeholder — PlacedItems renders it for
                        placed-item rows whose type is unknown to the app
                        (legacy or AI-Dress-invented), so ghosts stay visible
                        and selectable instead of silently disappearing. */}
                    <GenericPropSVG id="generic-prop" />
                    {/* Shared POI marker (hex-map/svg) — the indoor pois lane
                        (AI Dress writes landmark rows) renders through this id,
                        same href as the outdoor POILayer. */}
                    <LandmarkSVG id="poi-landmark" />
                </defs>

                <GridAndWalls
                    gridSize={gridSize}
                    // Single-use derive at the consumer (Map sits at its
                    // max-statements cap since the ghost-cache hoist landed).
                    walls={computeEffectiveWalls(mapData.walls, placedItems)}
                    isLocalhost={isLocalhost}
                    fog={fog}
                    bgFill={mapData.bgFill}
                    sceneArt={mapData.sceneArt}
                    floorStyle={mapData.floorStyle}
                    wallStyle={mapData.wallStyle}
                />

                <Players
                    players={mapData.players}
                    characters={characters}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    isLocalhost={isLocalhost}
                    fog={fog}
                    dragging={dragging}
                    handlePointerDown={handlePointerDown}
                    selectedPlayer={selectedPlayer}
                    setSelectedPlayer={setSelectedPlayer}
                    campaignName={campaignName}
                    tokenOffsets={tokenStackOffsets.players}
                    localCharacterName={localCharacterName}
                    // Select-tool marquee exclusion cue (backlog RH 2026-11-24):
                    // the tool string flows down so Players can gate the
                    // "not group-selectable" ring+title on TOOL_SELECT alone.
                    tool={tool}
                />

                <PlacedItems
                    placedItems={placedItems}
                    isLocalhost={isLocalhost}
                    fog={fog}
                    campaignName={campaignName}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    setSelectedItem={setSelectedItem}
                    npcImages={npcImages}
                    itemDragging={itemDragging}
                    handleItemPointerDown={handleItemPointerDownTracked}
                    tokenOffsets={tokenStackOffsets.items}
                    // Size-aware creature footprints (owner request 2026-12-31):
                    // the SAME bestiary load the View Stats lane uses — the token
                    // disc scales with the creature's D&D size.
                    monsters={monstersLoaded}
                    // Computed at Map level so the memory survives the 3D
                    // flip (see useLastKnownPositions call above); null on
                    // the GM lane and while the toggle is OFF.
                    ghostCells={ghostCells}
                />

                {/* Token status chips (Item 6) paint in their own layer ABOVE
                    every token disc (backlog RG 2026-11-19: chips inside the
                    token <g> were occluded by any later-drawn disc — every
                    monster paints after every player). Rows are positioned at
                    their own token's cell centre with the same stack offset;
                    the drawn-last placement mirrors the fog/spell/ruler
                    top-layer idiom below. */}
                <TokenStatusLayer
                    campaignName={campaignName}
                    players={mapData.players}
                    placedItems={placedItems}
                    isLocalhost={isLocalhost}
                    fog={fog}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    playerOffsets={tokenStackOffsets.players}
                    itemOffsets={tokenStackOffsets.items}
                    // Size-aware rows (owner request 2026-12-31): the ring +
                    // chip row hug the sized disc — same bestiary as the disc.
                    monsters={monstersLoaded}
                />

                {/* Indoor POIs (labelled points of interest, same lane the
                    hex maps draw via POILayer): GM sees hidden ones dimmed
                    with a right-click menu; LAN players see hidden/fogged
                    ones not at all. */}
                <IndoorPoiLayer
                    pois={mapData.pois}
                    isLocalhost={isLocalhost}
                    fog={fog}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    selectedPoi={selectedPoi}
                    handlePoiContextMenu={handlePoiContextMenu}
                />

                <SelectionPreviewRect visible={selectStart.current} rect={selectionRect} className="selection-preview" />

                {/* Above map content so fogged areas cover their walls/items
                    for players; GM sees through the veil */}
                <FogOverlay
                    fog={fog}
                    isLocalhost={isLocalhost}
                />

                {/* Lighting veil (plan C) paints ABOVE fog but BELOW the
                    selection chrome, context menus and spell overlays — zones
                    keep reading in the dark. Null off ⇒ zero DOM. */}
                <LightingOverlay lighting={lighting} gridSize={gridSize} isLocalhost={isLocalhost} />

                <SelectionOutline
                    selectionActive={selectStart.current}
                    moveActive={moveStartGrid.current}
                    selectedWalls={selectedWalls}
                    selectedItems={selectedItems}
                    placedItems={placedItems}
                    monsters={monstersLoaded}
                />

                <SelectedWalls selectedWalls={selectedWalls} />

                <SelectedItemHighlights selectedItems={selectedItems} placedItems={placedItems} monsters={monstersLoaded} />

                <MovePreview
                    moveOffset={moveOffset}
                    selectedWalls={selectedWalls}
                    selectedItems={selectedItems}
                    placedItems={placedItems}
                    monsters={monstersLoaded}
                />

                <ItemContextMenu
                    selectedItem={menuSelection}
                    placedItems={placedItems}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    handleToggleItemVisibility={handleToggleItemVisibility}
                    handleDeleteItem={handleDeleteItem}
                    handleToggleDoor={handleToggleDoor}
                    handleRotate={handleRotate}
                    handleCycleItemLight={handleCycleItemLight}
                    handleViewStats={handleViewStats}
                    monsterFound={monsterFound}
                    onRenameClicked={handleRenameClicked}
                    onClose={handleCloseMenu}
                    // Armed-encounter lanes (encounter-map-bindings Phase 3):
                    // both ride in as props — the menu stays presentational.
                    // Start arms the named-confirm start door; Delete on a
                    // stamped token routes to the all-or-nothing set delete.
                    onStartEncounter={encounterTokenActions.requestStartEncounter}
                    onDeleteEncounterSet={encounterTokenActions.requestSetDelete}
                    onChestLootClicked={() => {
                        // Chest contents (story-campaign-commands WS3): hand the
                        // selection to the CLICK chrome — the details dock (loot
                        // editor + Award lane) opens; the svg menu unmounts on
                        // its own once `via` flips to 'click'.
                        if (menuSelection) setSelectedItem({ ...menuSelection, via: 'click' });
                    }}
                    // Visible world rect = the svg's viewBox; the square
                    // .grid-svg (aspect-ratio: 1) maps it 1:1 onto the
                    // on-screen board. The menu clamps its origin into this
                    // rect so a token low on the board never renders the
                    // menu's tail rows off-viewport (backlog 2026-11-17
                    // viewport-clamp improve, same value/law as HexMap's
                    // viewPortBounds). Derived per render (no memo): no lane
                    // keys on the object identity — the clamp reads it during
                    // render and the effects depend only on the numbers.
                    viewPortBounds={visibleWorldRect(panX, panY, zoom, SVG_SIZE)}
                />

                <PlayerContextMenu
                    selectedPlayer={selectedPlayer}
                    players={mapData.players}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    handleRemovePlayer={handleRemovePlayer}
                    handleCyclePlayerLight={handleCyclePlayerLight}
                    // Phase 6 flight: inline bind of the module-scope commit
                    // seam (a component-scope const would spend Map's
                    // statement budget on the bind alone).
                    handleAltitudeStep={(player, direction) => commitAltitudeStep({ player, direction, campaignName, characters, monsters: monstersLoaded, inWater: mapData?.sceneKind === 'underwater', setMapData })}
                    setSelectedPlayer={setSelectedPlayer}
                    // Token cosmetics (Item 5): the menu gates its sections on
                    // the real origin (authoring rows GM-only; the visitor's
                    // own-token open shows only the cosmetics controls, which
                    // write the character runtime bucket — a lane every origin
                    // can genuinely persist) and on this device's sidebar
                    // identity (localCharacterName) for the ownership law.
                    campaignName={campaignName}
                    isLocalhost={isLocalhost}
                    localCharacterName={localCharacterName}
                    // Viewport clamp (the family law ItemContextMenu rides):
                    // the visible world rect keeps the whole panel inside the
                    // board's viewBox.
                    viewPortBounds={visibleWorldRect(panX, panY, zoom, SVG_SIZE)}
                />

                {/* POI right-click menu (Hide/Show + Delete → in-app named
                    confirm via requestDelete/DeleteFromMapModal) — the only
                    authoring lane for indoor pois. */}
                <IndoorPoiContextMenu
                    selectedPoi={selectedPoi}
                    pois={mapData.pois}
                    gridCenterX={gridCenterX}
                    gridCenterY={gridCenterY}
                    handleTogglePoiVisibility={handleTogglePoiVisibility}
                    handleDeletePoi={handleDeletePoi}
                    onBind={openBind}
                    onClose={closePoiMenu}
                    // Viewport clamp (the family law ItemContextMenu rides).
                    viewPortBounds={visibleWorldRect(panX, panY, zoom, SVG_SIZE)}
                />

                <SpellOverlayRenderer
                    overlays={overlays}
                    pendingOverlay={buildPendingOverlay(spellDraft, spellMode, shapeParams, mapName)}
                    onRotateStart={handleSpellRotateStart}
                />

                <RulerOverlay
                    start={rulerStart}
                    end={rulerEnd || rulerPreview}
                    cellSize={CELL_SIZE}
                />

                {/* AI Dress overlay preview — above fog/tokens/spell layers so
                    every proposed cell reads; null-wiped by the hook on
                    close/Apply (zero residue, criterion 5). */}
                {dress.overlay}

                {/* Coordinate legend (backlog 2026-11-21): drawn LAST so the
                    edge digits read above fog/tokens/overlays; it lives in
                    grid units, so the viewBox carries it through zoom/pan, and
                    .coord-legend is pointer-events:none — every drag/pan/
                    ruler/spell gesture is untouched. Renders null while OFF
                    (the default): zero legend DOM, zero layout shift. */}
                <CoordinateLegend gridSize={gridSize} enabled={coordsMode} />
            </svg>
            </div>
            </div>
            {/* Enforcement snap-back toast (display-only visibility for the
                movement-budget clamp — see MapSnapToast.jsx) */}
            <MapSnapToast snapToast={snapToast} />
                </>
            )}

            {/* Click-select details dock — visible Delete affordance anchored
                to the map chrome (backlog 2026-10-25). selectionChromeFor
                already nulls it off the 2D/GM lanes and on deselect. */}
            <ItemDetailsDock
                item={dockItem}
                handleDeleteItem={handleDeleteItem}
                onDismiss={handleCloseMenu}
                campaignName={campaignName}
                onPatchItem={handlePatchItem}
            />

            {/* In-app named-delete confirm for BOTH removal lanes (backlog
                2026-11-01 AZ2) — token/prop/item deletes staged by
                usePlacedItems and the player-token "Remove from Map" ride the
                MapsManager Delete-map dialog's role=dialog tier; null when
                nothing is armed. Replaces the native window.confirm. */}
            <DeleteFromMapModal
                pending={pendingDelete}
                onCancel={cancelDelete}
                onConfirm={confirmDelete}
            />

            {/* Spell-overlay destructive lanes (Remove / Clear All) ride the
                same role=dialog tier via their own copy layer (backlog
                2026-11-01 BA) — armed by useSpellOverlay, null when idle. */}
            <SpellOverlayConfirmModal
                pending={pendingOverlayAction}
                onCancel={cancelOverlayAction}
                onConfirm={confirmOverlayAction}
            />

            {/* Encounter-token confirms (encounter-map-bindings Phase 3): the
                hoisted pair renders from useEncounterTokenActions' pending
                descriptors — Start (ruling 4) and the all-or-nothing set
                delete (ruling 6). Null when neither lane is armed. */}
            <EncounterTokenConfirmModals actions={encounterTokenActions} />

            {/* GM story-bind modal (dungeons-lane plan Phase 2) — armed by the
                indoor POI context menu's Bind… row. The hoisted component
                returns null when no POI is bound (Map renders it
                unconditionally to stay under its complexity ceiling). GM-only
                (the marker hit area is isLocalhost-gated upstream); Apply
                writes through the shared rowWithBindings merge onto the one
                setMapData autosave chokepoint (useIndoorPois). */}
            <IndoorPoiBindModal
                campaignName={campaignName}
                bindPoi={bindPoi}
                onClose={closeBind}
                onApply={applyBinding}
            />

            {viewMode === '2d' && renamePopover && (
                <MonsterNameAutocomplete
                    key={renamePopover.name}
                    value={renamePopover.name}
                    position={renamePopover.position}
                    // Explicit caret arm: this popover mounts on a user Rename
                    // gesture (context-menu row / ✎), the one lane where a fresh
                    // mount legitimately owns the caret (board-card mounts are
                    // intent-gated — see the focus law in MonsterNameAutocomplete).
                    initialFocus
                    onCommit={(newName) => {
                        // kind 'poi' → the marker rename leg (dungeons-lane
                        // plan Phase 3); the item/NPC rename clears the popover
                        // itself, so the POI leg clears it here.
                        if (renamePopover.kind === 'poi') {
                            handleRenamePoi(renamePopover.id, newName);
                            setRenamePopover(null);
                        } else {
                            handleRenameItem(renamePopover.id, newName);
                        }
                    }}
                />
            )}

            {isLocalhost && itemsPanelOpen && viewMode === '2d' && (
                <ItemsPanel
                    itemsPanelOpen={itemsPanelOpen}
                    placedItems={placedItems}
                    onToggleItemVisibility={handleToggleItemVisibility}
                    onClose={() => setItemsPanelOpen(false)}
                    characters={characters}
                    players={mapData.players}
                    mapVariant={mapData.parentHex ? 'outdoor' : 'indoor'}
                    campaignName={campaignName}
                    // The panel's Encounters section (Phase 3) gates on the
                    // real origin itself — the host gate above is the mount
                    // gate, this is the section gate (one canonical read).
                    isLocalhost={isLocalhost}
                />
            )}

            {viewingMonster && (
                <MonsterCardModal
                    monster={viewingMonster}
                    onClose={() => setViewingMonster(null)}
                    campaignName={campaignName}
                    mapName={mapName}
                    characters={characters}
                />
            )}

            {/* Map notices (display-only — see MapNoticeToast.jsx): rejected
                map loads AND §8.4 opportunity-attack advisories from the
                three move lanes' setPopupHtml sink (enforcement advisories
                arrive sticky — dismiss ×, no auto-hide). */}
            <MapNoticeToast message={mapNotice} sticky={mapNoticeSticky} onDismiss={dismissMapNotice} />
            {/* Unsaved-changes strip (bug-map-autosave-silent-write-loss): the
                board's honest flag that a whole-doc autosave was REFUSED — the
                loader keeps the document queued and retries, and this clears
                itself the moment a flush succeeds. */}
            <MapSaveStatus saveFailed={saveFailed} failureCopy={saveFailureCopy} retryExhausted={saveRetryExhausted} onRetry={retrySave} />
        </div>
    );
}

export default Map;
