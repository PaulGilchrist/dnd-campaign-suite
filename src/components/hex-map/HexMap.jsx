import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { autoStartEncounterFromEvent } from '../../services/encounters/autoEncounterService.js';
import { generateWeather } from '../../services/campaign/weatherService.js';
import { isWeatherSoundEnabled, setWeatherSoundEnabled } from '../../services/ui/weatherSoundPrefs.js';
import {
    HEX_SIZE,
    TOOL_NONE, TOOL_PAINT, TOOL_ERASE, TOOL_RIVER, TOOL_PAN, TOOL_TRAVEL, TOOL_ROAD,
    TERRAIN_TYPES, POI_TYPES
} from '../../config/outdoorConfig.js';
import { hexKey, hexToPixel, hexToSVGPath } from '../../services/maps/hexMapUtils.js';
import { VIEW_RESET_ZOOM, HEX_FIT_INSET_PX, HEX_FIT_VERSION, fitHexView, hexGridPixelBounds, isHexPanClampPinned } from '../../services/maps/hexViewMath.js';
import TerrainLayer from './TerrainLayer.jsx';
import WaterLayer from './WaterLayer.jsx';
import TerrainDetailLayer from './TerrainDetailLayer.jsx';
import HexGridLayer from './HexGridLayer.jsx';
import HexMapToolbar from './HexMapToolbar.jsx';
import MapDescriptionPanel from '../common/MapDescriptionPanel.jsx';
import { useDressMount } from '../../hooks/ui/useDressMount.js';
import POILayer from './POILayer.jsx';
import POIPanel from './POIPanel.jsx';
import POIContextMenu from './POIContextMenu.jsx';
import POIPopover from './POIPopover.jsx';
import POIBindModal from './POIBindModal.jsx';
import JourneyTrailLayer from './JourneyTrailLayer.jsx';
import QuestPinLayer from './QuestPinLayer.jsx';
import usePoiWeave from './hooks/usePoiWeave.js';
import MarchingOrderPanel from './MarchingOrderPanel.jsx';
import PartyMarkerLayer from './PartyMarkerLayer.jsx';
import HexMap3D from './HexMap3D/HexMap3D.jsx';
import RiverLayer from './RiverLayer.jsx';
import RoadLayer from './RoadLayer.jsx';
import SettlementSVG from './svg/SettlementSVG.jsx';
import CitySVG from './svg/CitySVG.jsx';
import DungeonSVG from './svg/DungeonSVG.jsx';
import CampSVG from './svg/CampSVG.jsx';
import TowerSVG from './svg/TowerSVG.jsx';
import LoreSiteSVG from './svg/LoreSiteSVG.jsx';
import HazardSVG from './svg/HazardSVG.jsx';
import NaturalWonderSVG from './svg/NaturalWonderSVG.jsx';
import LandmarkSVG from './svg/LandmarkSVG.jsx';
import BridgeSVG from './svg/BridgeSVG.jsx';
import CavernSVG from './svg/CavernSVG.jsx';
import FarmSVG from './svg/FarmSVG.jsx';
import MonolithSVG from './svg/MonolithSVG.jsx';
import OutpostSVG from './svg/OutpostSVG.jsx';
import PortalSVG from './svg/PortalSVG.jsx';
import RuinsSVG from './svg/RuinsSVG.jsx';
import ShipwreckSVG from './svg/ShipwreckSVG.jsx';
import Subscriber from '../common/Subscriber.jsx';
import DeleteFromMapModal from '../map/DeleteFromMapModal.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import useHexMapSSESync from './hooks/useHexMapSSESync.js';
import useTravelManagement from '../../hooks/management/useTravelManagement.js';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import TravelPanel from './TravelPanel.jsx';
import TravelToast from './TravelToast.jsx';
import TravelPathLayer from './TravelPathLayer.jsx';
import TravelRouteCandidatesLayer from './TravelRouteCandidatesLayer.jsx';
import useLog from '../../hooks/runtime/useLog.js';
import useTravelRoutePlanning from './hooks/useTravelRoutePlanning.js';
import useTravelChallengeControls from './hooks/useTravelChallengeControls.js';
import WeatherOverlay from './WeatherOverlay.jsx';
import WeatherAmbience from './WeatherAmbience.jsx';
import EventDialog from './EventDialog.jsx';
import TravelChallengeModal from './TravelChallengeModal.jsx';
import useZoomPan from './hooks/useZoomPan.js';
import useHexHover from './hooks/useHexHover.js';
import useTerrainPainting from './hooks/useTerrainPainting.js';
import usePoiManagement from './hooks/usePoiManagement.js';
import useMapLoader from './hooks/useMapLoader.js';
import useTravelToolSync from './hooks/useTravelToolSync.js';
import useArrivalEchoNotice from './hooks/useArrivalEchoNotice.js';
import { TRIP_ARRIVAL_TOAST_MESSAGE, VISITOR_COMBAT_ACCEPT_REFUSAL } from '../../services/maps/travelSession.js';
import useEncounterGeneration from './hooks/useEncounterGeneration.js';
import MapSaveStatus from '../map/MapSaveStatus.jsx';
import './HexMap.css';

function HexHoverPreview({ hoveredHex, tool, rivers }) {
    if (!hoveredHex) return null;

    const center = hexToPixel(hoveredHex.col, hoveredHex.row, HEX_SIZE);
    const pathD = hexToSVGPath(center.x, center.y, HEX_SIZE);

    if (tool === TOOL_PAINT || tool === TOOL_ERASE) {
        return (
            <path d={pathD} fill="rgba(255,255,255,0.15)" stroke="#FFD700" strokeWidth={1.5} pointerEvents="none" />
        );
    }

    if (tool === TOOL_RIVER) {
        const hasRiver = rivers.includes(hexKey(hoveredHex.col, hoveredHex.row));
        return (
            <path d={pathD} fill={hasRiver ? 'rgba(200,50,50,0.15)' : 'rgba(60,130,210,0.2)'} stroke={hasRiver ? '#c44' : '#4A90D9'} strokeWidth={1.5} pointerEvents="none" />
        );
    }

    return null;
}

// Name the rejected-load notice should quote (backlog
// map-load-notice-slug-naming): the manager row's display name the user just
// clicked wins, then the loaded document's own displayName (POI-entered hexes
// carry no row), then nothing — the loader still falls back to the kebab slug
// for a corrupt/null-content file. Hoisted out of the component so the naming
// branch stays outside HexMap's render complexity.
function rejectedNoticeName(mapDisplayName, parentDisplayName) {
    return mapDisplayName || parentDisplayName;
}

// 2D console ↔ read-only 3D diorama stage (indoor Map.jsx viewMode twin).
// The branch lives HERE — a hoisted component — so the swap never inflates
// HexMap's own render complexity (rejectedNoticeName precedent). In 3D the
// toolbar/canvas/panels subtree is replaced wholesale; every hook above
// (travel, SSE sync, painting) keeps running, so a trip in flight continues
// and its SSE ticks patch the diorama live via HexMap3D's patch lanes.
function HexMapStage({
    viewMode, mapData, hexCols, hexRows, terrain, rivers, roads, pois,
    partyPosition, travelPath, travelPathIndex, weather, isLocalhost,
    onExit, children,
}) {
    if (viewMode !== '3d') return children;
    return (
        <HexMap3D
            displayName={mapData?.displayName}
            hexCols={hexCols}
            hexRows={hexRows}
            terrain={terrain}
            rivers={rivers}
            roads={roads}
            pois={pois}
            partyPosition={partyPosition}
            travelPath={travelPath}
            travelPathIndex={travelPathIndex}
            weather={weather}
            isLocalhost={isLocalhost}
            onExit={onExit}
        />
    );
}

// Resolve the ONE committed travel-open face (improve JT 2026-11-11 parity):
// useTravelToolSync RETURNS `travelPanelOpen` (its synced isTravelActive read)
// and HexMap feeds it to BOTH the toolbar .active/aria-pressed AND the
// TravelPanel mount, so the two faces can never be sampled desynced. The
// sync-value default applies when the hook lane answers nothing (hook-mocked
// container harnesses whose vi.fn() returns undefined): the default is the
// EXACT same synced value the panel mount read directly pre-improve, not a
// fallback game value. Hoisted out of HexMap's render (rejectedNoticeName
// precedent) to keep the component under the complexity ceiling.
function committedTravelFace(syncReturn, travelMgmt) {
    return syncReturn && syncReturn.travelPanelOpen !== undefined
        ? syncReturn.travelPanelOpen
        : travelMgmt.isTravelActive;
}

// Panel chrome-click feedback copy (backlog 2026-11-11 JU). Echoes the
// advance-button tooltip (NO_DESTINATION_TITLE in TravelPanel) — a dead click
// on the panel while it awaits a destination now says so on the .travel-toast
// lane instead of no-op'ing silently.
const AWAITING_DESTINATION_TOAST_MESSAGE = 'Select a destination hex on the map';

// The panel awaits a destination when the committed travel face is open, the
// mode is PLANNING, and no hex is armed yet — the only face whose absorbed
// grid clicks are dead (traveling/paused chrome stays feedback-free). An
// OPEN route picker is not "awaiting a destination": the GM is choosing a
// road, not staring at a dead grid (travel-route-choices plan §3), so the
// candidate count joins the predicate. Mode is compared on the literal like
// the PartyMarkerLayer 'inactive' gate. Hoisted to keep the HexMap body
// inside the statement/complexity ceilings.
const travelAwaitingDestination = (panelOpen, travelMode, destination, candidateCount = 0) =>
    panelOpen && travelMode === 'planning' && !destination && candidateCount === 0;

// Mount auto-fit branch of the view-normalize layout pass (XF backlog
// 2026-11-16): ONLY an UNSTAMPED-or-stale document (heldFitVersion differs
// from HEX_FIT_VERSION — the loader's raw stored stamp, absent reads as
// stale-by-shape) earns the one-shot whole-board fit; a stamped document's
// stored view is CANONICAL and every mount applies its zoom/pan VERBATIM
// (the loader already settled those bytes, and the per-commit clamp pass is
// an identity on them). When the fit lands, claimMountFitStamp restamps the
// session's carried copy in the same commit as the fit's zoom/pan setters,
// so view + fitVersion persist together in ONE write and every subsequent
// mount is byte-neutral. Armed once per mount and re-armed only when the
// loader re-enters loading (map switch), so a fit never follows pan/zoom
// interactions. Never fits against fake dimensions (hidden mount / jsdom
// harness). Hoisted out of HexMap's body per the rejectedNoticeName
// max-statements precedent.
function consumeMountFit({
    loading, svgRef, hexCols, hexRows, heldFitVersion, claimMountFitStamp,
    autoFitArmedRef, needsResetViewRef, storedViewRef, setZoom, setPanX, setPanY,
}) {
    if (loading) { autoFitArmedRef.current = true; return false; }
    if (!autoFitArmedRef.current || !svgRef.current) return false;
    if (heldFitVersion === HEX_FIT_VERSION) return false;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 2 * HEX_FIT_INSET_PX || rect.height <= 2 * HEX_FIT_INSET_PX) return false;
    autoFitArmedRef.current = false;
    needsResetViewRef.current = false;
    const fit = fitHexView(hexCols, hexRows, rect.width, rect.height);
    claimMountFitStamp();
    // The fitted bytes ARE this doc's mount-adopted view from here on (they
    // persist with the stamp): restate the R/reset target in the same commit
    // (unified hex R law, owner 2026-11-26).
    storedViewRef.current = fit;
    setZoom(fit.zoom);
    setPanX(fit.panX);
    setPanY(fit.panY);
    return true;
}

// Class for the keyboard-hint chip's pan clause (hex WSAD hint backlog
// 2026-11-26): at fit-regime zoom BOTH clampHexPan brackets are inverted, so
// WASD/arrows honestly move nothing — the clause dims to signal that. The
// predicate reads the SAME pure clamp math as the pan handler (via
// hexViewMath), derives from live zoom, and un-dims the moment zooming in
// frees an axis. Hoisted out of HexMap's body per the consumeMountFit
// max-statements precedent.
function hintPanClauseClass(hexCols, hexRows, zoom) {
    return isHexPanClampPinned(hexGridPixelBounds(hexCols, hexRows), zoom)
        ? 'hex-map-hint-pan hex-map-hint-pan-pinned'
        : 'hex-map-hint-pan';
}

// The one view-normalize layout pass (was inline in HexMap's body; hoisted per
// the rejectedNoticeName max-statements precedent): mount auto-fit first, then
// the legacy one-shot centering reset, then the per-commit pan clamp.
function applyHexViewPass({
    loading, svgRef, hexCols, hexRows, zoom, panX, panY, heldFitVersion, claimMountFitStamp,
    autoFitArmedRef, needsResetViewRef, storedViewRef, clampPan, centerView, setZoom, setPanX, setPanY,
}) {
    if (consumeMountFit({
        loading, svgRef, hexCols, hexRows, heldFitVersion, claimMountFitStamp,
        autoFitArmedRef, needsResetViewRef, storedViewRef, setZoom, setPanX, setPanY,
    })) return;
    if (needsResetViewRef.current) {
        needsResetViewRef.current = false;
        const clamped = centerView(VIEW_RESET_ZOOM);
        setZoom(VIEW_RESET_ZOOM);
        setPanX(clamped.x);
        setPanY(clamped.y);
        return;
    }
    const clamped = clampPan(zoom, panX, panY);
    if (clamped.x !== panX) setPanX(clamped.x);
    if (clamped.y !== panY) setPanY(clamped.y);
}

// Audit-seam terrain label shared by every current-hex travel row (the three
// event resolutions accept / skip / reroll and the camp / day_exhausted /
// forced_march / extreme_weather banner rows): the party's current hex's
// authored terrain, same "col,row" key + 'plains' fallback as the advance row
// derivation — so these rows name their hex like event_accept/advance do
// (bug-travel-event-skip-reroll-rows-null-terrain; banner-row terrain parity
// owner ruling 2026-12-08). File-local pure helper; a null/absent pos keeps
// the historical null terrain.
function hexTerrainAt(terrain, pos) {
    const terrainKey = pos ? hexKey(pos.col, pos.row) : null;
    return terrainKey ? terrain[terrainKey] || 'plains' : null;
}

// Visitor-origin combat-accept gate (bug-visitor-travel-event-accept-half-
// applies): a combat event's Accept consequences straddle gated and open
// server lanes — the battle-map spawn 403s and the activeCreatureName write
// 400s for network origins, while the shared combatSummary replace, the
// sessionState phase flip and the event consumption all LAND. One visitor
// click used to half-apply (GM roster evicted, ghost turn pointer, zero
// visible feedback). The handler refuses these presses BEFORE anything
// consumes travel-pendingEvent; Skip/Reroll stay shared adjudication by
// design, and non-combat Accept is unchanged on every origin. Hoisted to
// module scope (file-local pure predicate) to keep the handler inside the
// eslint complexity ceiling.
function isVisitorCombatAccept(pendingEvent, isLocalhost) {
    return !!pendingEvent && pendingEvent.type === 'combat' && !isLocalhost;
}

// Journey-trail append at the advance seam (map-campaign-weave §4): the hex
// just entered joins the persistent record (+ any POI standing on it —
// landmarks the party passed). Hoisted module pair so handleAdvance carries
// zero branches of its own; appended at the ADVANCE seam only (the plan's
// no-timers law: never a clock), covering the arrival hex too (arrival IS a
// moved press). The loader stamps the trail onto the document's travelState
// and one autosave PUT rides the debounce.
function poisOnHex(pois, hex) {
    return pois.filter(p => p.col === hex.col && p.row === hex.row).map(p => p.id);
}

function recordTrailStep(result, nextHex, pois, appendJourneyTrail) {
    if (!result.moved || !nextHex) return;
    appendJourneyTrail({ hex: nextHex, poiIds: poisOnHex(pois, nextHex) });
}

// Journey-so-far summary chip (map-campaign-weave §4): the trail count every
// origin reads while big-picture mode is on + the GM-only reset button (the
// deliberate trail action, staged through the shared confirm tier). Internal
// `open` gate — HexMap's render stays branch-free (the ceiling law).
function JourneyTrailSummary({ open, journeyTrail, isLocalhost, journeyTrailSize, onReset }) {
    if (!open) return null;
    const hexCount = Array.isArray(journeyTrail?.visitedHexes) ? journeyTrail.visitedHexes.length : 0;
    const poiCount = Array.isArray(journeyTrail?.visitedPois) ? journeyTrail.visitedPois.length : 0;
    return (
        <div className="journey-trail-summary no-print" data-testid="journey-trail-summary">
            <i className="fa-solid fa-shoe-prints"></i>
            <span>Journey so far — {hexCount} hexes · {poiCount} landmarks</span>
            {isLocalhost && journeyTrailSize > 0 && (
                <button
                    type="button"
                    className="journey-trail-reset"
                    data-testid="journey-trail-reset"
                    onClick={onReset}
                    title="Reset the journey trail (GM)"
                >
                    <i className="fa-solid fa-rotate-left"></i> Reset trail
                </button>
            )}
        </div>
    );
}

// Journey-trail reset confirm — the shared DeleteConfirmModal tier with the
// trail's own copy (DeleteFromMapModal's copy is map-removal-specific). The
// internal pending gate is the DeleteFromMapModal precedent.
function JourneyTrailResetConfirm({ pending, journeyTrail, onCancel, onConfirm }) {
    if (!pending) return null;
    const hexCount = Array.isArray(journeyTrail?.visitedHexes) ? journeyTrail.visitedHexes.length : 0;
    const poiCount = Array.isArray(journeyTrail?.visitedPois) ? journeyTrail.visitedPois.length : 0;
    return (
        <DeleteConfirmModal
            titleId="journey-trail-reset-title"
            title="Reset Journey Trail"
            confirmLabel="Yes, Reset"
            onCancel={onCancel}
            onConfirm={onConfirm}
        >
            Reset the journey trail ({hexCount} hexes, {poiCount} landmarks visited)? Every other map field is kept — only the trail record clears, and this cannot be undone.
        </DeleteConfirmModal>
    );
}

// Bind-modal mount: the internal poi gate keeps POIBindModal's lane-load
// hooks from running on every board open (an always-mounted modal would
// fetch the four GM lanes per mount) — and keeps HexMap's render branch-free.
function BindModalMount({ campaignName, poi, onClose, onApply }) {
    if (!poi) return null;
    return <POIBindModal campaignName={campaignName} entity={poi} onClose={onClose} onApply={onApply} />;
}

// Atlas-derivation flag for the resize door (plan map-resize.md): a carved
// Faerûn section / the published overview carries `worldAtlas` and gets no
// resize control. Hoisted so the optional-chain stays out of the HexMap
// component's own complexity budget (this file sits at its ceiling).
function atlasLockedFlag(mapData) {
    return Boolean(mapData && mapData.worldAtlas);
}

// Rail-mode description chrome (map-controls-sidebar plan, owner 2026-12-26):
// the 📜 toggle + its overlay card own their per-client open flag HERE (the
// BigPictureToggle hoist precedent) so the HexMap host stays under its eslint
// cap. ≥1024px CSS hides the toggle and the overlay (the sidebar's inline
// panel is the face); below that the toggle opens the card over the board.
// UI state only — never persisted, never synced.
function HexDescRailZone({ mapData }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button
                type="button"
                className="hex-desc-rail-toggle no-print"
                onClick={() => setOpen((prev) => !prev)}
                aria-pressed={open}
                aria-label="Toggle map description"
                title="Show the map description"
            >
                <i className="fa-solid fa-scroll" aria-hidden="true"></i>
            </button>
            {open && (
                <div className="hex-desc-overlay no-print">
                    <button
                        type="button"
                        className="hex-desc-overlay-close"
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

function HexMap({ campaignName, mapName, onBack, backMapTarget, characters = [], onEncounterCreated, isLocalhost = false, onPoiEntered, parentDisplayName, mapDisplayName, localCharacterName, onOpenSettlements, onOpenDungeons }) {
    // svgRef: the viewBox coordinate transforms; autoFitArmedRef: the mount
    // auto-fit one-shot (consumeMountFit below) — one statement to keep HexMap
    // inside its max-statements ceiling.
    const svgRef = useRef(null), autoFitArmedRef = useRef(true);

    // ── Display-only map toast (arrival + POI-enter refusal + rejected-load
    // notice share one slot) ──
    // ARRIVAL flips travel-mode inactive and TravelPanel unmounts, taking its
    // lastMessage with it — this top-level toast keeps "travel complete" legible
    // when the panel auto-closes (backlog 2026-10-25 pm). The stale-linked-POI
    // refusal (bug-hex-poi-enter-deleted-map-phantom-resurrect) rides the same
    // lane with a longer read window. Local ephemeral UI feedback (never game
    // state); the timer only hides the display. Declared BEFORE the loader so
    // the rejected-load notice below can wire into it (map-fresh-fallback-
    // silent).
    const [mapToast, setMapToast] = useState(null);
    const mapToastTimerRef = useRef(null);
    const showMapToast = useCallback((message, duration = 2500) => {
        clearTimeout(mapToastTimerRef.current);
        setMapToast(message);
        // toast auto-hide (display only, no game state)
        mapToastTimerRef.current = setTimeout(() => setMapToast(null), duration);
    }, []);
    useEffect(() => () => clearTimeout(mapToastTimerRef.current), []);

    // Rejected-load notice (backlog map-fresh-fallback-silent): a named map
    // whose load 404s/aborts/corrupts opens a fresh copy — the loader reports
    // it here so the user sees WHY the editor is blank (only the falsy-resolve
    // "no document yet" create lane stays silent).
    const handleLoadRejected = useCallback((message) => showMapToast(message, 4000), [showMapToast]);

    // ── Core map data (load/init/save) ──
    // 5th arg (backlog map-load-notice-slug-naming): name the rejected-load
    // notice should display — resolution in rejectedNoticeName above; the
    // loader still falls back to the slug if both are absent.
    const mapLoader = useMapLoader(campaignName, mapName, characters, handleLoadRejected, rejectedNoticeName(mapDisplayName, parentDisplayName));
    const {
        loading, setMapData,
        gridSize, setGridSize,
        hexCols, setHexCols,
        adoptResizedTravelState,
        miPerHex,
        terrain, setTerrain,
        rivers, setRivers,
        roads, setRoads,
        pois, setPois,
        marchingOrder, setMarchingOrder,
        partyPosition, setPartyPosition,
        weather, setWeather,
        travelInit, setTravelInit,
        setTravelStateRef,
        journeyTrail, appendJourneyTrail, resetJourneyTrail, adoptJourneyTrailFromDoc,
        zoom, setZoom,
        panX, setPanX,
        panY, setPanY,
        heldFitVersion, claimMountFitStamp,
        needsResetViewRef, storedViewRef,
        mergeUnflushedMarchingOrder,
    } = mapLoader;

    // The board's column count is the DOCUMENT's own stored hexCols (offset
    // board law, plan hex-offset-rectangular-map.md §5=C) — never derived
    // from gridSize, so square-law docs and the 2:1 Faerûn overview coexist.
    const hexRows = gridSize;

    // ── Zoom/pan interaction ──
    // 2D editor ↔ read-only 3D diorama swap (indoor Map.jsx viewMode twin).
    // Pure per-client display state — never persisted, never game state.
    // Declared ABOVE the zoom lane so the keyboard camera keys arm ONLY in
    // 2D mode (the 3D diorama runs its own key lane).
    const [viewMode, setViewMode] = useState('2d');
    const zoomPan = useZoomPan({ svgRef, hexCols, hexRows, zoom, setZoom, panX, setPanX, panY, setPanY, keyboardEnabled: viewMode === '2d', storedViewRef });
    const { svgWidth, svgHeight, zoomIn, zoomOut, resetView, clampPan, centerView,
        panning, handlePanStart, handlePanMove, handlePanEnd } = zoomPan;

    // ── Hex hover & coordinate conversion ──
    const hexHover = useHexHover(svgRef, hexCols, hexRows);
    const { hoveredHex, setHoveredHex, getHexFromEvent, handleHexHover } = hexHover;

    // ── Tool state ──
    const [tool, setTool] = useState(TOOL_NONE);
    const [selectedTerrain, setSelectedTerrain] = useState(TERRAIN_TYPES[0].id);
    const [poiPanelOpen, setPoiPanelOpen] = useState(false);
    // The overlay-open flags + the weather-sound listening pref share ONE
    // declarator statement (the svgRef/autoFitArmedRef precedent) — the hex
    // board body lives at its max-statements ceiling and every new statement
    // has to earn its place. The weather-sound pref (owner ruling
    // 2026-12-10) is a per-client localStorage UI pref (default ON): the
    // toolbar toggle flips it, the WeatherAmbience bed gates on it.
    const [marchingOpen, setMarchingOpen] = useState(false),
        [partyContextMenu, setPartyContextMenu] = useState(null),
        [weatherSoundOn, setWeatherSoundOn] = useState(isWeatherSoundEnabled);

    // ── Terrain painting ──
    const terrainPainting = useTerrainPainting({ hexCols, hexRows, getHexFromEvent, selectedTerrain, setTerrain, setRivers });
    const { handleTerrainPointerDown, handleTerrainPointerMove, handleTerrainPointerUp } = terrainPainting;

    // AI Dress in-view mount (backlog ai-dress-belongs-in-map-view): the hook
    // owns the ops mirror + GM gating and hands back the ready toolbar button
    // and canvas overlay elements (hex q,r lane; both null-wiped on
    // close/Apply/unmount).
    const dress = useDressMount({
        surface: 'hex', campaignName, mapName, mapDisplayName, isLocalhost,
        mapData: mapLoader.mapData, pois, terrain,
    });

    // ── Travel management ──
    const { monsters } = useMonstersData();
    const playerLevels = useMemo(() => characters.map(c => c.level || 1), [characters]);

    const travelMgmt = useTravelManagement({
        hexCols, hexRows, terrain, partyPosition,
        onPartyMove: setPartyPosition,
        weather, monsters, playerLevels, roads, characters, campaignName,
        initialTravelState: travelInit,
        onTravelStateChange: setTravelStateRef,
    });

    const handleGenerateWeather = useCallback(() => {
        const terrainKey = partyPosition ? hexKey(partyPosition.col, partyPosition.row) : null;
        const currentTerrain = terrainKey ? terrain[terrainKey] || 'plains' : 'plains';
        const newWeather = generateWeather(currentTerrain);
        setWeather(newWeather);
        return newWeather;
    }, [partyPosition, terrain, setWeather]);

    // ── Travel tool sync ──
    // hasPersistedWeather (backlog 2026-10-26-C): a map file that already
    // carries weather keeps it across tool presses — the hook only auto-rolls
    // on activation when weather is absent (first travel).
    // travelPanelOpen (improve JT 2026-11-11 parity): the ONE committed
    // boolean feeding BOTH the toolbar button face (.active/aria-pressed)
    // and the TravelPanel mount — same value, same render commit, desynced
    // faces structurally impossible. Resolution in committedTravelFace.
    const travelPanelOpen = committedTravelFace(useTravelToolSync(tool, travelMgmt, handleGenerateWeather, setTool, {
        hasPersistedWeather: weather != null,
        hasLoadedTrip: mapLoader.resumedTripRef?.current === true,
        // Shared-trip authority (bug-hex-trip-clobbered-by-second-client):
        // outdoor travel is campaign-shared — the hook consults the shared
        // travel-mode store so a second client's press adopts a live trip
        // instead of resetting or cancelling the session that owns it.
        campaignName,
    }), travelMgmt);

    // Shared-adoption arrival notice (backlog JT 2026-11-11): a tab that only
    // WATCHES the shared trip gets the same arrival toast when the echo lane
    // flips travel-mode inactive with the arrival sentence — per-client
    // one-shot, display-only (see hooks/useArrivalEchoNotice.js). The ref
    // marks a LOCAL completing press so the presser keeps the single
    // synchronous toast of handleAdvance untouched.
    const localArrivalRef = useRef(false);
    useArrivalEchoNotice({
        isTripVisible: travelMgmt.isTravelActive,
        lastMessage: travelMgmt.lastMessage,
        localArrivalRef,
        // Inlined one-line wrapper (the hook's effect is ref-guarded and
        // idempotent — exactly-once per trip regardless of this identity).
        onArrival: () => showMapToast(TRIP_ARRIVAL_TOAST_MESSAGE),
    });

    // ── POI management ──
    const poiMgmt = usePoiManagement({ pois, setPois, roads, setRoads, terrain, hexCols, hexRows, getHexFromEvent, tool });
    const {
        selectedPoiMenu, setSelectedPoiMenu,
        showRename, setShowRename,
        poiDragging,
        roadStartPoiId, setRoadStartPoiId,
        handlePoiPointerDown, handlePoiPointerMove, handlePoiPointerUp,
        handlePoiContextMenu, handleTogglePoiVisibility, handleDeletePoi,
        handleRenamePoi, handleLinkMap, handleUnlinkMap, handleRemoveRoads,
        pendingDelete, cancelDelete, confirmDelete,
    } = poiMgmt;

    // ── Encounter generation ──
    const { generateMonsterPlacements, handleStartEncounter } = useEncounterGeneration({
        campaignName, mapName, terrain, marchingOrder, onEncounterCreated, parentDisplayName
    });

    // ── Own-hex dead-click hint (display-only) ──
    // Clicking the destination on the party's CURRENT hex (e.g. stale coords
    // after the party moved) is a deliberate no-op — without feedback the
    // panel just sits in planning (backlog 2026-10-26). This flag surfaces a
    // muted inline hint in the panel. Ephemeral per-client UI state only
    // (never game state, never change-data); no timer — it clears when a
    // valid destination is set, when travel goes inactive (cancel/arrive),
    // and whenever the travel tool is not selected.
    const [ownHexHint, setOwnHexHint] = useState(false);
    useEffect(() => {
        if (!travelMgmt.isTravelActive || tool !== TOOL_TRAVEL) setOwnHexHint(false);
    }, [travelMgmt.isTravelActive, tool]);

    // ── Logging ──
    const { addEntry } = useLog(campaignName);

    // `opts` carries the optional event context and, for accepted combat
    // events, the battleMap label RESOLVED from the spawn result (never a
    // hard-coded string, backlog 2026-10-27 run F); the field stays absent on
    // every other travel row so existing shapes remain byte-identical. The
    // linkedMap/refusal pair names the target and refusal reason on an
    // enter_refused row (stale POI-link gate) with the same opt-in rule.
    const logTravel = useCallback((action, hex, tileTerrain, w, opts = {}) => {
        const { evt, battleMap, linkedMap, refusal } = opts;
        addEntry({
            type: 'travel', action,
            hex: hex || null,
            terrain: tileTerrain || null,
            weather: w?.label || null,
            weatherIcon: w?.icon || null,
            eventType: evt?.type || null,
            eventTitle: evt?.title || null,
            ...(battleMap ? { battleMap } : {}),
            ...(linkedMap ? { linkedMap } : {}),
            ...(refusal ? { refusal } : {}),
        });
    }, [addEntry]);

    // ── Travel challenge controls (travel-events-expansion plan) ──
    // The modal/panel orchestration + the challenge audit rows (opened / roll /
    // resolved / provoked) — they carry challenge identity fields the generic
    // logTravel shape does not, so the hook owns them (the useTravelRoutePlanning
    // precedent). logChallengeOpened is returned for handleAdvance /
    // handleEventReroll, which mint it for the challenge their seams fire.
    const { logChallengeOpened, handleChallengeRoll, handleChallengeResolve, handleProvoke } =
        useTravelChallengeControls({ travelMgmt, addEntry, showMapToast, terrain, weather, partyPosition });

    // ── Journey route choices (travel-route-choices plan) ──
    // The picker orchestration: campaign-meta gate read + ephemeral GM-side
    // candidates + the destination-click branching (feature off / visitor
    // refusal / single auto-commit / picker) + the commit and the knowledge
    // rolls. The hook owns its audit rows (route_committed / knowledge_check
    // / route_refused) — they carry route identity fields the generic
    // logTravel shape does not.
    const routePlanning = useTravelRoutePlanning({
        campaignName, mapName, isLocalhost,
        partyPosition, hexCols, hexRows, terrain, pois, weather,
        travelMgmt, addEntry, showMapToast,
    });

    const handleForceCamp = useCallback(() => {
        // Roll the new day's weather FIRST and hand it to forceCamp explicitly
        // — setWeather above is not visible to the hook's weather closure in
        // this tick, and a budget computed from the pre-roll weather lands one
        // weather generation stale (camp-reroll-stale-weather-budget bug).
        const newWeather = handleGenerateWeather();
        travelMgmt.forceCamp(newWeather);
        const pos = travelMgmt.currentPosition || partyPosition;
        logTravel('camp', pos, hexTerrainAt(terrain, pos), weather);
    }, [travelMgmt, handleGenerateWeather, partyPosition, terrain, weather, logTravel]);

    const handleReRollWeather = useCallback(() => {
        const previousWeather = weather;
        const newWeather = handleGenerateWeather();
        if (travelMgmt.isTravelActive) {
            travelMgmt.changePace(travelMgmt.travelPace, newWeather);
            // Lifting the extreme-weather block clears the stale impossible-
            // travel prompt (bug 2026-10-27-G: it survived un-blocking until
            // some other message write replaced it).
            if (previousWeather?.moveCostMod === null && newWeather?.moveCostMod !== null) {
                travelMgmt.setLastMessage(null);
            }
        }
    }, [handleGenerateWeather, travelMgmt, weather]);

    const handleAdvance = useCallback(() => {
        const nextIdx = travelMgmt.pathIndex + 1;
        const nextHex = travelMgmt.path[nextIdx];
        const result = travelMgmt.advanceOneHex();

        if (result.moved) {
            const terrainKey = nextHex ? hexKey(nextHex.col, nextHex.row) : null;
            const tileTerrain = terrainKey ? terrain[terrainKey] || 'plains' : null;
            const action = result.event ? 'advance_with_event' : (result.arrived ? 'arrived' : 'advance');
            logTravel(action, nextHex, tileTerrain, weather, { evt: result.event });
            recordTrailStep(result, nextHex, pois, appendJourneyTrail);
            // A fired CHALLENGE rides a plain 'advance' row (the party moved) +
            // its own challenge_opened row (the narration stub speaks the
            // challenge — never the event descriptor's double speak).
            if (result.challenge) logChallengeOpened(result.challenge, nextHex, tileTerrain);
            if (result.arrived) {
                // The panel just auto-closed (mode → inactive) — surface the
                // completion where it stays visible (display only, no game
                // state). localArrivalRef tells the echo-notice hook this
                // commit's active→inactive flip is OUR press, already toasted.
                localArrivalRef.current = true;
                showMapToast(TRIP_ARRIVAL_TOAST_MESSAGE);
            }
        } else {
            // Both blocked-day banner rows carry WHERE the party stands (bug
            // 2026-10-27-G for extreme_weather; banner-row terrain parity
            // owner ruling 2026-12-08 for day_exhausted): one pos/terrain
            // derivation, the same currentPosition || partyPosition lane and
            // hexTerrainAt seam the event_skip/event_reroll twins use.
            const pos = travelMgmt.currentPosition || partyPosition;
            const tileTerrain = hexTerrainAt(terrain, pos);
            if (travelMgmt.dayExhausted) {
                logTravel('day_exhausted', pos, tileTerrain, weather);
            } else if (weather?.moveCostMod === null) {
                logTravel('extreme_weather', pos, tileTerrain, weather);
            }
        }

        return result;
    }, [travelMgmt, weather, terrain, partyPosition, logTravel, showMapToast, logChallengeOpened, pois, appendJourneyTrail]);

    // ── Map link sources (settlement-maps plan §4 item 5.1) ──
    // BOTH picker lists load from ONE maps-list fetch: city/settlement POIs
    // link to settlement maps, every other type keeps the indoor list (the
    // poiLinkSourceKind law). The menu picks by the selected POI's type.
    const [linkMapsByKind, setLinkMapsByKind] = useState({ indoor: [], settlement: [] });
    const validLinkedMapsRef = useRef(new Set());
    const [validLinkedMaps, setValidLinkedMaps] = useState(new Set());
    // Bumped by every maps-list SSE event (create/delete/rename/activate from
    // any client) so both the picker list and the linked-map validity probe
    // refresh live (stale-gate layer of bug-hex-poi-enter-deleted-map-phantom-
    // resurrect: a deleted target used to leave the golden Enter chip live
    // until remount because nothing invalidated the mount-time probe).
    const [mapsListVersion, setMapsListVersion] = useState(0);

    useEffect(() => {
        let cancelled = false;
        mapsService.loadMaps(campaignName).then(result => {
            if (cancelled) return;
            setLinkMapsByKind({
                indoor: result.maps.filter(m => m.type === 'indoor').map(m => m.name),
                settlement: result.maps.filter(m => m.type === 'settlement').map(m => m.name),
            });
        }).catch(err => console.error('[HexMap] Failed to load map link sources:', err));
        return () => { cancelled = true; };
    }, [campaignName, mapsListVersion]);

    useEffect(() => {
        const linkedMaps = pois.filter(p => p.linkedMap).map(p => p.linkedMap);
        const unique = [...new Set(linkedMaps)];
        if (unique.length === 0) {
            validLinkedMapsRef.current = new Set();
            setValidLinkedMaps(new Set());
            return;
        }
        let cancelled = false;
        Promise.allSettled(
            unique.map(name =>
                mapsService.loadMapData(campaignName, name).then(() => name).catch(() => null)
            )
        ).then(results => {
            if (cancelled) return;
            const valid = new Set(results.filter(r => r.status === 'fulfilled' && r.value).map(r => r.value));
            validLinkedMapsRef.current = valid;
            setValidLinkedMaps(valid);
        });
        return () => { cancelled = true; };
    }, [campaignName, pois, mapsListVersion]);

    // ── Map story weave (map-campaign-weave plan) ──
    // The WHOLE weave subsystem lives in usePoiWeave (board lanes + resolved
    // story index, the read-only POI popover, the GM bind editor, big-picture
    // mode, trail-reset staging) — hoisted out of this body per the
    // rejectedNoticeName max-statements precedent. HexMap wires the hook's
    // faces into the render and routes the SSE lane frames through
    // handleLaneFrame below (ONE connection, ONE funnel).
    const {
        poiStory, handleLaneFrame,
        popoverPoi, popoverStory, popoverView, popoverEnterable,
        handlePoiActivate, closePopover,
        bindPoi, handleOpenBind, handleApplyBinding, closeBind,
        bigPicture, handleToggleBigPicture,
        trailReset, journeyTrailSize, handleRequestTrailReset,
    } = usePoiWeave({
        campaignName, pois, setPois,
        journeyTrail, resetJourneyTrail,
        partyPosition, validLinkedMaps,
        hexCols, hexRows, setZoom, setPanX, setPanY, svgRef,
        panX, panY, zoom, svgWidth, svgHeight,
    });

    // ── SSE sync ──
    const { handleSSEEvent: handleMapDataEvent } = useHexMapSSESync({
        campaignName, mapName, setGridSize, setHexCols, setTerrain, setRivers, setRoads, setPois,
        setZoom, setPanX, setPanY, setMarchingOrder, setPartyPosition, setMapData,
        setWeather,
        mergeUnflushedMarchingOrder,
        onTravelStateChange: (ts) => {
            if (ts) {
                setTravelInit(ts);
            }
            // Journey trail adoption (map-campaign-weave §4): the frame's
            // travelState carries the document's trail bytes — a foreign
            // append (or another tab's GM reset) converges every tab's render
            // state here. The save lane is untouched by adoption (the
            // quiet-board zero-PUT contract); the next local write stamps the
            // adopted trail through syncTrailIntoTravelState.
            adoptJourneyTrailFromDoc(ts);
        },
    });

    // Maps-list events (another tab created/deleted/renamed/activated a map)
    // invalidate the linked-map probe; the own-map map-data lane is unchanged.
    // The four story-lane list frames (map-campaign-weave §2) refresh their
    // board lane through the SAME handler — one SSE connection, one funnel.
    const handleSSEEvent = useCallback((event) => {
        handleMapDataEvent(event);
        // The resize travelState seam (plan map-resize.md): the map-data frame
        // (handled above) adopts the resized geography; this SEPARATE frame
        // carries the shifted travelState into the save ref, so the 1s autosave
        // settle CONVERGES instead of writing the pre-resize trip/trail bytes
        // back over the resize. A distinct event key keeps the marker out of
        // the map-data frame (which other loaders baseline verbatim).
        if (event && event.key === `map-resized-${campaignName}-${mapName}`) {
            adoptResizedTravelState(event.data?.travelState);
        }
        if (event && event.key === `maps-list-${campaignName}`) {
            setMapsListVersion(v => v + 1);
        }
        handleLaneFrame(event);
    }, [campaignName, mapName, handleMapDataEvent, adoptResizedTravelState, handleLaneFrame]);

    // ── View reset on grid size change ──
    // Mount auto-fit (XF backlog 2026-11-16 + fitVersion law, YG backlog
    // 2026-11-16): ONE-time whole-board fit for stamp-less/stale documents
    // only — a doc stamped at HEX_FIT_VERSION mounts verbatim and never fits.
    // See consumeMountFit/applyHexViewPass. Re-armed only while the loader is
    // loading (map switch), never by pan/zoom interactions.
    useLayoutEffect(() => {
        applyHexViewPass({
            loading, svgRef, hexCols, hexRows, zoom, panX, panY,
            heldFitVersion, claimMountFitStamp,
            autoFitArmedRef, needsResetViewRef, storedViewRef, clampPan, centerView, setZoom, setPanX, setPanY,
        });
    }, [loading, zoom, panX, panY, gridSize, hexCols, hexRows, heldFitVersion, claimMountFitStamp, clampPan, centerView, setZoom, setPanX, setPanY, needsResetViewRef, storedViewRef]);

    const viewPortBounds = useMemo(() => ({
        left: panX, top: panY,
        right: panX + svgWidth / zoom,
        bottom: panY + svgHeight / zoom,
    }), [panX, panY, svgWidth, svgHeight, zoom]);

    // ── POI enter handler ──
    // Click-seam freshness gate (bug-hex-poi-enter-deleted-map-phantom-
    // resurrect): validLinkedMaps is a probe snapshot, so a linked map deleted
    // under the mounted editor used to leave the golden chip live — entering
    // the dead link mounted a blank indoor editor whose open-time create-save
    // PUT the deleted file back on disk as a nameless ghost document. Re-check
    // the named target against the LIVE maps list before navigating. Confirmed
    // missing ⇒ honest NAMED refusal, retire the chip at once (gate ref + set)
    // and self-heal the POI by unlinking it (the hex autosave persists the
    // cleared linkedMap). List unreachable (transient blip) ⇒ refuse but keep
    // the link — a failed GET is not proof the GM's link is dead.
    const poiEnterCheckingRef = useRef(false);
    const handlePoiEnter = useCallback((poi) => {
        if (!poi.linkedMap || !onPoiEntered) return;
        if (!validLinkedMapsRef.current.has(poi.linkedMap)) return;
        if (poiEnterCheckingRef.current) return;
        const linkedMap = poi.linkedMap;
        const refusalPos = { col: poi.col, row: poi.row };
        const refusalTerrain = terrain[hexKey(poi.col, poi.row)] || 'plains';
        poiEnterCheckingRef.current = true;
        mapsService.loadMaps(campaignName)
            .then(result => {
                // Existence mirrors the load URL: mapsService.loadMapData
                // resolves by toKebabCase(displayName) → the row's slug.
                const slug = mapsService.toKebabCase(linkedMap);
                const exists = (result.maps || []).some(
                    m => m.slug === slug || m.name === linkedMap
                );
                if (exists) {
                    onPoiEntered(linkedMap);
                    return;
                }
                validLinkedMapsRef.current.delete(linkedMap);
                setValidLinkedMaps(prev => {
                    const next = new Set(prev);
                    next.delete(linkedMap);
                    return next;
                });
                handleUnlinkMap(poi.id);
                showMapToast(`Linked map "${linkedMap}" no longer exists — Enter link cleared.`, 4000);
                logTravel('enter_refused', refusalPos, refusalTerrain, weather, { linkedMap, refusal: 'missing' });
            })
            .catch(() => {
                showMapToast(`Could not verify linked map "${linkedMap}" — try again.`, 4000);
                logTravel('enter_refused', refusalPos, refusalTerrain, weather, { linkedMap, refusal: 'unreachable' });
            })
            .finally(() => { poiEnterCheckingRef.current = false; });
    }, [campaignName, onPoiEntered, handleUnlinkMap, terrain, weather, logTravel, showMapToast]);

    // ── Event handlers ──
    const handleEventAccept = useCallback(() => {
        // Fail-fast BEFORE anything consumes the shared event (see the
        // isVisitorCombatAccept law above): refuse a visitor-origin combat
        // Accept with a visible named refusal + one advisory audit row, and
        // write NOTHING else — the event stays pending for the GM.
        const pending = travelMgmt.pendingEvent;
        if (isVisitorCombatAccept(pending, isLocalhost)) {
            const pos = travelMgmt.currentPosition || partyPosition;
            showMapToast(VISITOR_COMBAT_ACCEPT_REFUSAL, 4000);
            logTravel('event_accept_refused', pos, hexTerrainAt(terrain, pos), weather,
                { evt: pending, refusal: 'gm-only' });
            return;
        }
        const evt = travelMgmt.acceptEvent();
        const pos = travelMgmt.currentPosition || partyPosition;
        const tileTerrain = hexTerrainAt(terrain, pos);
        if (evt?.type === 'combat') {
            // The spawn seam resolves with the authored battle-map display name
            // (null when nothing spawned) so the auto-encounter audit can name
            // the arena the GM is about to fight on (backlog 2026-10-25 pm).
            let mapSpawn = null;
            if (pos && evt.encounter?.monsters) {
                const monsterItems = generateMonsterPlacements(evt.encounter.monsters, 30);
                mapSpawn = handleStartEncounter(pos.col, pos.row, monsterItems, evt.title);
            } else if (pos) {
                mapSpawn = handleStartEncounter(pos.col, pos.row, [], evt.title);
            }
            // L5 §10.2: with enforcement.autoEncounters on, the accepted
            // combat event also starts the initiative tracker (engine rolls)
            // and moves the session phase to `encounter`. Off ⇒ zero writes;
            // the map-only behavior above is unchanged. Chained after the map
            // spawn (fire-and-forget overall) purely so the audit line can
            // carry the map's readable label. The event_accept row rides the
            // SAME chain (backlog 2026-10-27 run F) so it names the arena the
            // fight actually landed on — label derived from the spawn result,
            // absent when staging failed or nothing spawned. Exactly ONE
            // event_accept row per accept: the synchronous log below runs only
            // for non-combat events.
            let acceptLogged = false;
            Promise.resolve(mapSpawn)
                .then((battleMapName) => {
                    acceptLogged = true;
                    logTravel('event_accept', pos, tileTerrain, weather, { evt, battleMap: battleMapName || null });
                    return autoStartEncounterFromEvent({
                        campaignName, event: evt, characters, battleMapName: battleMapName || null,
                    });
                })
                .catch((e) => {
                    // Spawn REJECTED (vs the normal resolve-with-null staging
                    // failure): the row must still record the accept — the
                    // automation-must-log rule — just without a map label.
                    if (!acceptLogged) logTravel('event_accept', pos, tileTerrain, weather, { evt });
                    console.error('[handleEventAccept] auto-encounter failed:', e);
                });
            return;
        }
        if (evt?.type === 'weatherChange') {
            // Same stale-closure lane as camp/manual re-roll: budget must be
            // re-derived from the NEW roll, not the pre-event weather.
            const newWeather = handleGenerateWeather();
            if (travelMgmt.isTravelActive) {
                travelMgmt.changePace(travelMgmt.travelPace, newWeather);
            }
        }
        logTravel('event_accept', pos, tileTerrain, weather, { evt });
    }, [travelMgmt, partyPosition, handleStartEncounter, generateMonsterPlacements, handleGenerateWeather, terrain, weather, logTravel, campaignName, characters, isLocalhost, showMapToast]);

    const handleEventSkip = useCallback(() => {
        const evt = travelMgmt.pendingEvent;
        travelMgmt.skipEvent();
        const pos = travelMgmt.currentPosition || partyPosition;
        logTravel('event_skip', pos, hexTerrainAt(terrain, pos), weather, { evt });
    }, [travelMgmt, partyPosition, terrain, weather, logTravel]);

    const handleEventReroll = useCallback(() => {
        const evt = travelMgmt.pendingEvent;
        const fired = travelMgmt.rerollEvent();
        const pos = travelMgmt.currentPosition || partyPosition;
        logTravel('event_reroll', pos, hexTerrainAt(terrain, pos), weather, { evt });
        // A re-roll that lands on a CHALLENGE opens the modal (the legacy
        // pending event it replaces is consumed by the lane) — the opened row
        // speaks through the narration stub like every other challenge seam.
        if (fired?.challenge) logChallengeOpened(fired.challenge, pos, hexTerrainAt(terrain, pos));
    }, [travelMgmt, partyPosition, terrain, weather, logTravel, logChallengeOpened]);

    const handleForcedMarch = useCallback(() => {
        // forcedMarch() owns the march decision: true = exhaustion charged
        // and the day's budget penalized; false = a refusal (party at max
        // exhaustion OR the day's budget already spent to zero) that changed
        // NO game state — the panel's lastMessage carries the refusal copy.
        // A refused press must not mint a forced_march row: the Log view and
        // Chronicle read that action as "the party marched", so logging the
        // refusal would have the log claim a march the panel simultaneously
        // reports as refused (bug-forced-march-refusal-still-logs-march).
        // Same gate shape as handleAdvance's result.moved check.
        const marched = travelMgmt.forcedMarch();
        if (!marched) return;
        const pos = travelMgmt.currentPosition || partyPosition;
        logTravel('forced_march', pos, hexTerrainAt(terrain, pos), weather);
    }, [travelMgmt, partyPosition, terrain, weather, logTravel]);

    // ── Travel destination selection (SVG click) ──
    // Own-hex clicks stay a machine-lane no-op (zero change-data/log writes);
    // they only flip the local hint flag so the panel explains the dead click.
    // The commit itself delegates to the route-planning hook (journey route
    // choices): feature off → today's single A* commit; visitor → named
    // refusal; GM → generate/commit/picker.
    const handleTravelHexClick = useCallback((hex) => {
        if (!partyPosition || !hex) return;
        if (hex.col < 0 || hex.col >= hexCols || hex.row < 0 || hex.row >= hexRows) return;
        if (hex.col === partyPosition.col && hex.row === partyPosition.row) {
            if (travelMgmt.isTravelActive) setOwnHexHint(true);
            return;
        }
        setOwnHexHint(false);
        if (!travelMgmt.isTravelActive) {
            travelMgmt.startPlanning();
        }
        routePlanning.planRouteChoice(hex);
    }, [partyPosition, hexCols, hexRows, travelMgmt, routePlanning]);

    // ── POI drop from panel ──
    const handleDrop = useCallback((e) => {
        e.preventDefault();
        const dragData = e.dataTransfer.getData('text/plain');
        if (!dragData) return;

        const hex = getHexFromEvent(e);
        if (!hex) return;
        if (hex.col < 0 || hex.col >= hexCols || hex.row < 0 || hex.row >= hexRows) return;

        const poiType = POI_TYPES.find(t => t.id === dragData);
        if (!poiType) return;

        if (pois.some(p => p.col === hex.col && p.row === hex.row)) return;

        setPois(prev => [...prev, {
            id: `poi-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
            type: poiType.id, col: hex.col, row: hex.row,
            visible: true, label: poiType.name,
        }]);
    }, [pois, getHexFromEvent, hexCols, hexRows, setPois]);

    return (
        // data-testid: outdoor twin of the Map.jsx mount-proof hook — the maps
        // list "Open" lane asserts [data-testid="map-editor"] for any mounted
        // map editor, indoor or outdoor.
        <div className="hex-map" data-testid="map-editor">
            <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />
            <HexMapStage
                viewMode={viewMode}
                mapData={mapLoader.mapData}
                hexCols={hexCols}
                hexRows={hexRows}
                terrain={terrain}
                rivers={rivers}
                roads={roads}
                pois={pois}
                partyPosition={partyPosition}
                travelPath={travelMgmt.path}
                travelPathIndex={travelMgmt.pathIndex}
                weather={weather}
                isLocalhost={isLocalhost}
                onExit={() => setViewMode('2d')}
            >
            {/* Docked sidebar + full-height board column (map-controls-sidebar
                plan, owner 2026-12-26): the canvas is the flex remainder of a
                ROW, so the toolbar stack no longer eats board height. Below
                1024px the sidebar collapses to a 48px icon rail. */}
            <div className="hex-map-layout">
            <aside className="hex-map-sidebar">
            <HexMapToolbar
                onBack={onBack}
                backMapTarget={backMapTarget}
                mapName={mapsService.formatMapName(mapName)}
                displayName={mapLoader.mapData?.displayName}
                tool={tool} setTool={setTool}
                selectedTerrain={selectedTerrain} setSelectedTerrain={setSelectedTerrain}
                terrainTypes={TERRAIN_TYPES}
                zoomIn={zoomIn} zoomOut={zoomOut} resetView={resetView}
                zoom={zoom}
                poiPanelOpen={poiPanelOpen} setPoiPanelOpen={setPoiPanelOpen}
                gridSize={gridSize}
                hexCols={hexCols}
                // Resize lane (plan map-resize.md): the raw file handle (the
                // toolbar's `mapName` is the display-formatted title), the
                // atlas-lock flag, and the host's success toast.
                campaignName={campaignName}
                resizeMapName={mapName}
                worldAtlasLocked={atlasLockedFlag(mapLoader.mapData)}
                onResized={(result) => showMapToast(`${result.message} — now ${result.hexCols}×${result.gridSize} hexes`, 4000)}
                marchingOrderOpen={marchingOpen} setMarchingOrderOpen={setMarchingOpen}
                marchingOrder={marchingOrder}
                travelActive={travelPanelOpen}
                // Weather-sound listening toggle (owner ruling 2026-12-10) —
                // per-client, every origin; the same boolean gates the
                // WeatherAmbience bed below (one state, two faces). The
                // toggle writes the localStorage pref, then flips the state.
                weatherSoundOn={weatherSoundOn}
                onToggleWeatherSound={() => {
                    const next = !weatherSoundOn;
                    setWeatherSoundEnabled(next);
                    setWeatherSoundOn(next);
                }}
                // Big-picture atlas toggle (map-campaign-weave §4) — every
                // origin; the trail-reset control inside the mode is the only
                // GM-gated piece.
                bigPicture={bigPicture}
                onToggleBigPicture={handleToggleBigPicture}
                onEnter3D={() => setViewMode('3d')}
                isLocalhost={isLocalhost}
                // AI Dress in the hex toolbar (GM-only, POI/q,r lane) — the
                // same component as the list-row shortcut, docked variant;
                // its ops drive the canvas overlay preview (hook nulls both
                // for LAN players / cleared proposals).
                dressButton={dress.button}
            />
            {/* Read-only description panel (backlog 2026-10-26) — the sidebar's
                CSS order lifts it visually to the TOP (right under the header,
                above the tool body): readable width, scrolls with the sidebar,
                never crushed by the board column (owner 2026-12-26,
                map-controls-sidebar plan). Indoor twin in Map.jsx. */}
            <MapDescriptionPanel mapData={mapLoader.mapData} />
            {/* Rail-mode description chrome (map-controls-sidebar plan): the 📜
                toggle + overlay card own their per-client state inside the
                hoisted zone (hidden ≥1024px where the inline panel above is
                the face). Hoisted so HexMap stays under its eslint cap. */}
            <HexDescRailZone mapData={mapLoader.mapData} />
            </aside>

            {loading ? (
                <div className="hex-map-loading">Loading map...</div>
            ) : (
                <div className="hex-map-canvas">
                    <svg
                        ref={svgRef}
                        viewBox={`${panX} ${panY} ${svgWidth / zoom} ${svgHeight / zoom}`}
                        className={`hex-svg ${panning ? 'hex-cursor-grabbing' : tool === TOOL_PAN || tool === TOOL_NONE ? 'hex-cursor-grab' : 'hex-cursor-crosshair'}`}
                        data-testid="hex-svg"
                        draggable={false}
                        onDragStart={(e) => e.preventDefault()}
                        onPointerDown={(e) => {
                            // Left button runs the active tool; the RIGHT button
                            // always pans (owner 2026-12-07) — even with a paint
                            // tool armed — and handlePanStart accepts 0 and 2.
                            if (e.button === 0 && (tool === TOOL_PAINT || tool === TOOL_ERASE || tool === TOOL_RIVER)) {
                                handleTerrainPointerDown(e, tool);
                                try { svgRef.current.setPointerCapture(e.pointerId); } catch (err) { console.warn('[HexMap] setPointerCapture failed:', err); }
                            } else {
                                handlePanStart(e);
                                try { svgRef.current.setPointerCapture(e.pointerId); } catch (err) { console.warn('[HexMap] setPointerCapture failed:', err); }
                            }
                        }}
                        onPointerMove={(e) => {
                            handlePanMove(e);
                            handleTerrainPointerMove(e, tool);
                            handlePoiPointerMove(e);
                            handleHexHover(e);
                        }}
                        onPointerUp={(e) => {
                            handlePanEnd();
                            handleTerrainPointerUp();
                            handlePoiPointerUp();
                            try { svgRef.current.releasePointerCapture(e.pointerId); } catch (err) { console.warn('[HexMap] releasePointerCapture failed:', err); }
                        }}
                        onPointerLeave={() => {
                            setHoveredHex(null);
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={handleDrop}
                        onContextMenu={(e) => e.preventDefault()}
                        onClick={(e) => {
                            if (e.button === 0) {
                                setSelectedPoiMenu(null);
                                setShowRename(null);
                                setPartyContextMenu(null);
                                closePopover();
                                if (tool === TOOL_ROAD) {
                                    setRoadStartPoiId(null);
                                } else if (tool === TOOL_TRAVEL) {
                                    handleTravelHexClick(getHexFromEvent(e));
                                }
                            }
                        }}
                    >
                        <defs>
                            <CampSVG id="poi-camp" />
                            <CitySVG id="poi-city" />
                            <DungeonSVG id="poi-dungeon" />
                            <HazardSVG id="poi-hazard" />
                            <LandmarkSVG id="poi-landmark" />
                            <LoreSiteSVG id="poi-loreSite" />
                            <NaturalWonderSVG id="poi-naturalWonder" />
                            <SettlementSVG id="poi-settlement" />
                            <TowerSVG id="poi-tower" />
                            <BridgeSVG id="poi-bridge" />
                            <CavernSVG id="poi-cavern" />
                            <FarmSVG id="poi-farm" />
                            <MonolithSVG id="poi-monolith" />
                            <OutpostSVG id="poi-outpost" />
                            <PortalSVG id="poi-portal" />
                            <RuinsSVG id="poi-ruins" />
                            <ShipwreckSVG id="poi-shipwreck" />
                        </defs>

                        <TerrainLayer hexCols={hexCols} hexRows={hexRows} terrain={terrain} />
                        <TerrainDetailLayer
                            hexCols={hexCols}
                            hexRows={hexRows}
                            terrain={terrain}
                            zoom={zoom}
                            viewBounds={{ x: panX, y: panY, w: svgWidth / zoom, h: svgHeight / zoom }}
                        />
                        <RiverLayer rivers={rivers} hexCols={hexCols} hexRows={hexRows} />
                        {/* OWNER LAW 2026-12-10 (river-water occlusion): the water
                            fill renders ABOVE the river layer, so a river entering a
                            lake is covered at the shoreline — it reads as flowing
                            INTO the water with zero overlap of the two blues. The
                            waterOnly detail pass above restores the wave dashes on
                            the water surface (they live below the fill otherwise). */}
                        <WaterLayer hexCols={hexCols} hexRows={hexRows} terrain={terrain} />
                        <TerrainDetailLayer
                            hexCols={hexCols}
                            hexRows={hexRows}
                            terrain={terrain}
                            zoom={zoom}
                            viewBounds={{ x: panX, y: panY, w: svgWidth / zoom, h: svgHeight / zoom }}
                            waterOnly
                        />
                        <HexGridLayer hexCols={hexCols} hexRows={hexRows} />
                        <RoadLayer roads={roads} />
                        {/* Journey-so-far trail (map-campaign-weave §4) — the
                            PERSISTENT breadcrumb record under the POI sprites:
                            chrome, never a hit target, no zoom gating. */}
                        <JourneyTrailLayer trail={journeyTrail} />
                        <POILayer
                            pois={pois}
                            onPoiPointerDown={handlePoiPointerDown}
                            onPoiContextMenu={handlePoiContextMenu}
                            poiDragging={poiDragging}
                            poiHover={null}
                            isLocalhost={isLocalhost}
                            partyPosition={partyPosition}
                            onPoiEnter={handlePoiEnter}
                            validLinkedMaps={validLinkedMaps}
                            roadStartPoiId={roadStartPoiId}
                            zoom={zoom}
                            viewBounds={{ x: panX, y: panY, w: svgWidth / zoom, h: svgHeight / zoom }}
                            // Story weave: bound POIs route their click to the
                            // read-only popover (unbound POIs keep today's
                            // behavior byte-for-byte), and big-picture mode
                            // lifts the label gate for bound POIs only.
                            boundPoiIds={poiStory.boundPoiIds}
                            onPoiActivate={handlePoiActivate}
                            bigPicture={bigPicture}
                            boardWidth={svgWidth}
                            boardHeight={svgHeight}
                        />
                        {/* Quest status pins (map-campaign-weave §3) — above
                            the sprites, zoom-gated like minor labels except in
                            big-picture mode (the atlas view is the point). */}
                        <QuestPinLayer
                            questPins={poiStory.questPins}
                            zoom={zoom}
                            bigPicture={bigPicture}
                        />
                        <PartyMarkerLayer
                            position={partyPosition}
                            HEX_SIZE={HEX_SIZE}
                            hexCols={hexCols} hexRows={hexRows}
                            onPositionChange={setPartyPosition}
                            svgRef={svgRef}
                            onEncounter={handleStartEncounter}
                            contextMenuOpen={partyContextMenu !== null && partyContextMenu.col === (partyPosition?.col) && partyContextMenu.row === (partyPosition?.row)}
                            onContextMenu={(col, row) => setPartyContextMenu({ col, row })}
                            travelMode={travelMgmt.travelMode}
                            onAdvance={handleAdvance}
                            onCancelTravel={travelMgmt.cancelTravel}
                        />
                        <TravelPathLayer
                            path={travelMgmt.path}
                            pathIndex={travelMgmt.pathIndex}
                            partyPosition={partyPosition}
                        />
                        {/* Pre-commit route candidates (travel-route-choices
                            plan §3): dashed hues + name labels + click-to-
                            commit hit-strokes. GM-side only by construction —
                            candidates are generated in the planning hook under
                            the isLocalhost gate, so a visitor board never
                            carries any. */}
                        <TravelRouteCandidatesLayer
                            candidates={routePlanning.routeCandidates}
                            zoom={zoom}
                            onCommit={routePlanning.commitRoute}
                        />

                        <HexHoverPreview hoveredHex={hoveredHex} tool={tool} rivers={rivers} />

                        {/* AI Dress overlay preview — above terrain/POIs so
                            every proposed hex reads; null-wiped by the hook on
                            close/Apply (zero residue). */}
                        {dress.overlay}

                        <POIContextMenu
                            selectedPoi={selectedPoiMenu}
                            pois={pois}
                            showRename={showRename}
                            onToggleVisibility={handleTogglePoiVisibility}
                            onDelete={handleDeletePoi}
                            onRename={handleRenamePoi}
                            onLinkMap={handleLinkMap}
                            onUnlinkMap={handleUnlinkMap}
                            onRemoveRoads={handleRemoveRoads}
                            onClose={() => { setSelectedPoiMenu(null); setShowRename(null); }}
                            setShowRename={setShowRename}
                            linkMapsByKind={linkMapsByKind}
                            viewPortBounds={viewPortBounds}
                            roads={roads}
                            // Bind… row (map-campaign-weave §1) — GM only:
                            // bindings are GM-authored map content.
                            isLocalhost={isLocalhost}
                            onBind={handleOpenBind}
                        />
                    </svg>

                    {/* POI Delete rides the SAME in-app named-confirm modal as
                        the indoor removal lanes (backlog 2026-11-01 BA): the
                        descriptor staged by usePoiManagement renders through
                        DeleteFromMapModal over the shared DeleteConfirmModal
                        role=dialog tier — never a native window.confirm;
                        null when nothing is armed. */}
                    <DeleteFromMapModal
                        pending={pendingDelete}
                        onCancel={cancelDelete}
                        onConfirm={confirmDelete}
                    />

                    {/* Journey-trail reset confirm + the story popover + the
                        big-picture summary chip (map-campaign-weave §2/§4) —
                        each gate lives INSIDE its hoisted component (the
                        DeleteFromMapModal pending precedent), so this render
                        stays branch-free: the confirm stages through the
                        shared DeleteConfirmModal tier, the popover is the
                        read-only card on EVERY origin (unbound POIs never arm
                        it — their click keeps today's behavior), and the chip
                        carries the journey count + the GM-only reset. */}
                    <JourneyTrailResetConfirm
                        pending={trailReset.pendingDelete}
                        journeyTrail={journeyTrail}
                        onCancel={trailReset.cancelDelete}
                        onConfirm={trailReset.confirmDelete}
                    />
                    <POIPopover
                        poi={popoverPoi}
                        story={popoverStory}
                        view={popoverView}
                        svgRef={svgRef}
                        isLocalhost={isLocalhost}
                        onOpenSettlements={onOpenSettlements}
                        onOpenDungeons={onOpenDungeons}
                        enterable={popoverEnterable}
                        onEnter={() => handlePoiEnter(popoverPoi)}
                        onClose={closePopover}
                    />
                    <JourneyTrailSummary
                        open={bigPicture}
                        journeyTrail={journeyTrail}
                        isLocalhost={isLocalhost}
                        journeyTrailSize={journeyTrailSize}
                        onReset={handleRequestTrailReset}
                    />

                    <div className="hex-map-compass no-print">
                        <svg viewBox="0 0 48 48" width="44" height="44">
                            <polygon points="24,2 28,20 46,24 28,28 24,46 20,28 2,24 20,20" fill="#666" stroke="#999" strokeWidth="0.5" />
                            <polygon points="24,2 28,20 24,24 20,20" fill="#c44" />
                            <polygon points="24,46 28,28 24,24 20,28" fill="#555" />
                            <text x="24" y="15" textAnchor="middle" fill="#c44" fontSize="6" fontWeight="bold">N</text>
                        </svg>
                        <div className="hex-map-legend">
                            <div className="hex-map-legend-line">
                                <svg viewBox="0 0 30 12" width="30" height="12">
                                    <line x1="0" y1="6" x2="30" y2="6" stroke="#ccc" strokeWidth="1.5" />
                                    <line x1="0" y1="3" x2="0" y2="9" stroke="#ccc" strokeWidth="1" />
                                    <line x1="30" y1="3" x2="30" y2="9" stroke="#ccc" strokeWidth="1" />
                                </svg>
                            </div>
                            <span className="hex-map-legend-text">1 hex = {miPerHex} miles</span>
                        </div>
                    </div>

                    <div className="no-print"><WeatherOverlay weather={weather} /><WeatherAmbience weather={weather} enabled={weatherSoundOn} /></div>
                </div>
            )}
            </div>
            {/* Keyboard camera hint (owner 2026-11-25) — same chip as the
                indoor 2D/3D lanes; keys work with no pointer focus. The pan
                clause carries a semantic modifier while clampHexPan pins pan
                (fit-regime zoom on small boards) so the chip never advertises
                a keystroke that moves nothing. FLOATING over the board's
                bottom edge (settlement idiom, map-controls-sidebar plan) so
                it never eats canvas height. */}
            <div className="hex-map-keyboard-hint no-print">
                <i className="fa-solid fa-circle-info"></i>
                <span className={hintPanClauseClass(hexCols, hexRows, zoom)}>WASD/arrows to pan</span>
                <span>· Scroll or +/- to zoom · Right-drag to pan · Shift 2× pan · R to reset view</span>
            </div>
            {marchingOpen && (
                <div className="no-print">
                    <MarchingOrderPanel
                        marchingOrder={marchingOrder}
                        setMarchingOrder={setMarchingOrder}
                        characters={characters}
                        campaignName={campaignName}
                        onClose={() => setMarchingOpen(false)}
                    />
                </div>
            )}

            {poiPanelOpen && (
                <div className="no-print">
                    <POIPanel poiPanelOpen={poiPanelOpen} onClose={() => setPoiPanelOpen(false)} />
                </div>
            )}

            <div className="no-print">
                <TravelPanel
                    travelMode={travelMgmt.travelMode}
                    travelPace={travelMgmt.travelPace}
                    destination={travelMgmt.destination}
                    path={travelMgmt.path}
                    pathIndex={travelMgmt.pathIndex}
                    accruedCost={travelMgmt.accruedCost}
                    dailyBudget={travelMgmt.dailyBudget}
                    dayExhausted={travelMgmt.dayExhausted}
                    lastMessage={travelMgmt.lastMessage}
                    proposedBy={travelMgmt.proposedBy}
                    paceInfo={travelMgmt.paceInfo}
                    hexesRemaining={travelMgmt.hexesRemaining}
                    // One committed state (improve JT 2026-11-11 parity): the
                    // panel mounts on the SAME boolean the toolbar button's
                    // pressed face reads.
                    isTravelActive={travelPanelOpen}
                    pendingEvent={travelMgmt.pendingEvent}
                    terrain={terrain}
                    eventFrequency={travelMgmt.eventFrequency}
                    showOwnHexHint={ownHexHint}
                    // Chrome-click feedback (backlog 2026-11-11 JU): dead panel
                    // clicks while awaiting a destination ride the shared
                    // .travel-toast lane (guards live in TravelPanel). An OPEN
                    // route picker is not "awaiting" (the GM is choosing a
                    // road), so the candidate count joins the predicate.
                    awaitingDestination={travelAwaitingDestination(travelPanelOpen, travelMgmt.travelMode, travelMgmt.destination, routePlanning.routeCandidates.length)}
                    onNoDestinationClick={() => showMapToast(AWAITING_DESTINATION_TOAST_MESSAGE)}
                    onChangePace={travelMgmt.changePace}
                    onAdvance={handleAdvance}
                    onCancel={travelMgmt.cancelTravel}
                    onForceCamp={handleForceCamp}
                    onForcedMarch={handleForcedMarch}
                    weather={weather}
                    onReRollWeather={handleReRollWeather}
                    onSetEventFrequency={travelMgmt.setEventFrequency}
                    horseback={travelMgmt.horseback}
                    onToggleHorseback={travelMgmt.toggleHorseback}
                    forcedMarchHours={travelMgmt.forcedMarchHours}
                    partyHasMaxExhaustion={travelMgmt.partyHasMaxExhaustion}
                    // Journey route choices (travel-route-choices plan §3):
                    // GM picker + committed route card + knowledge rolls.
                    isLocalhost={isLocalhost}
                    routeCandidates={routePlanning.routeCandidates}
                    travelRoute={travelMgmt.travelRoute}
                    onCommitRoute={routePlanning.commitRoute}
                    onRollCandidateKnowledge={routePlanning.rollCandidateKnowledge}
                    onRollCommittedKnowledge={routePlanning.rollCommittedKnowledge}
                    // Travel-events-expansion plan §4: the GM-only Provoke Event
                    // affordance + the per-campaign dedupe ledger row + the live
                    // encounter-mod shift (Events-row attribution).
                    onProvokeEvent={handleProvoke}
                    eventsUsed={travelMgmt.eventsUsed}
                    eventModShift={travelMgmt.eventModShift}
                    challengeOpen={!!travelMgmt.activeChallenge}
                />

                <EventDialog
                    event={travelMgmt.pendingEvent}
                    rerollsRemaining={travelMgmt.rerollsRemaining}
                    isLocalhost={isLocalhost}
                    onAccept={handleEventAccept}
                    onSkip={handleEventSkip}
                    onReroll={handleEventReroll}
                />

                {/* The shared challenge modal (travel-events-expansion plan §1):
                    rides travel-activeChallenge on EVERY device — server-first,
                    SSE-synced. Rendered beside the event dialog (the two
                    interrupts are mutually exclusive: a challenge open parks the
                    travel mode and disables Advance). */}
                <TravelChallengeModal
                    challenge={travelMgmt.activeChallenge}
                    characters={characters}
                    localCharacterName={localCharacterName}
                    isLocalhost={isLocalhost}
                    onRoll={handleChallengeRoll}
                    onResolve={handleChallengeResolve}
                />

                {/* Bind editor (map-campaign-weave §1) — GM only (the context
                    menu's Bind… row is the only door). Staged draft: Apply
                    writes the bindings through the ONE setPois merge and the
                    autosave PUT carries them. */}
                <BindModalMount
                    campaignName={campaignName}
                    poi={bindPoi}
                    onClose={closeBind}
                    onApply={handleApplyBinding}
                />
            </div>
            </HexMapStage>
            {/* Arrival/refusal toasts ride the always-mounted lane (outside the
                2D/3D swap) so a trip completing while the GM watches the
                diorama still lands. */}
            <div className="no-print">
                <TravelToast message={mapToast} />
            </div>
            {/* Unsaved-changes strip (hex twin of bug-map-autosave-silent-
                write-loss): the board's honest flag that a whole-doc autosave
                was REFUSED — the loader keeps the document queued and retries
                on the bounded ladder, and this clears itself the moment a
                flush succeeds. Shared indoor component; hex-scoped CSS twin in
                MapSaveStatus.css. */}
            <MapSaveStatus saveFailed={mapLoader.saveFailed} failureCopy={mapLoader.saveFailureCopy} retryExhausted={mapLoader.saveRetryExhausted} onRetry={mapLoader.retrySave} />
        </div>
    );
}

export default HexMap;
