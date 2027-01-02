import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import * as mapsService from '../../services/maps/mapsService.js';
import { autoStartEncounterFromEvent } from '../../services/encounters/autoEncounterService.js';
import { generateWeather } from '../../services/campaign/weatherService.js';
import { weatherRowFor } from './weatherConditions.js';
import { isWeatherSoundEnabled, setWeatherSoundEnabled } from '../../services/ui/weatherSoundPrefs.js';
import {
    HEX_SIZE,
    TOOL_NONE, TOOL_PAINT, TOOL_ERASE, TOOL_RIVER, TOOL_PAN, TOOL_TRAVEL, TOOL_ROAD,
    TERRAIN_TYPES, POI_TYPES
} from '../../config/outdoorConfig.js';
import { hexKey, hexToPixel, hexToSVGPath, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { poiEnterable } from '../../services/maps/poiEnterable.js';
import { VIEW_RESET_ZOOM, HEX_FIT_INSET_PX, HEX_FIT_VERSION, fitHexView, hexGridPixelBounds, isHexPanClampPinned } from '../../services/maps/hexViewMath.js';
import TerrainLayer from './TerrainLayer.jsx';
import WaterLayer from './WaterLayer.jsx';
import TerrainDetailLayer from './TerrainDetailLayer.jsx';
import TerrainKeyLegend from './TerrainKeyLegend.jsx';
import HexGridLayer from './HexGridLayer.jsx';
import HexMapToolbar from './HexMapToolbar.jsx';
import MapDescriptionPanel from '../common/MapDescriptionPanel.jsx';
import { useDressMount } from '../../hooks/ui/useDressMount.js';
import POILayer from './POILayer.jsx';
import POIPanel from './POIPanel.jsx';
import POIContextMenu from './POIContextMenu.jsx';
import POIPopover from './POIPopover.jsx';
import POIBindModal from './POIBindModal.jsx';
import PoiLootModal from './PoiLootModal.jsx';
import EncounterPanel from './EncounterPanel.jsx';
import PlacedEncounterLayer from './PlacedEncounterLayer.jsx';
import PlacedEncounterContextMenu from './PlacedEncounterContextMenu.jsx';
import PlacedEncounterConfirms from './PlacedEncounterConfirms.jsx';
import MintEncounterConfirm from './MintEncounterConfirm.jsx';
import JourneyTrailLayer from './JourneyTrailLayer.jsx';
import QuestPinLayer from './QuestPinLayer.jsx';
import usePoiWeave from './hooks/usePoiWeave.js';
import MarchingOrderPanel from './MarchingOrderPanel.jsx';
import PartyMarkerLayer from './PartyMarkerLayer.jsx';
import HexStepCostBadges from './HexStepCostBadges.jsx';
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
import HermitSVG from './svg/HermitSVG.jsx';
import LairSVG from './svg/LairSVG.jsx';
import Subscriber from '../common/Subscriber.jsx';
import SurfaceAmbience from '../common/SurfaceAmbience.jsx';
import DeleteFromMapModal from '../map/DeleteFromMapModal.jsx';
import DeleteConfirmModal from '../common/DeleteConfirmModal.jsx';
import useHexMapSSESync from './hooks/useHexMapSSESync.js';
import useTravelManagement from '../../hooks/management/useTravelManagement.js';
import { useMonstersData } from '../../hooks/ui/useMonstersData.js';
import { loadEncounter, formatEncounterName } from '../../services/encounters/encountersService.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import TravelPanel from './TravelPanel.jsx';
import TravelToast from './TravelToast.jsx';
import TravelRouteCandidatesLayer from './TravelRouteCandidatesLayer.jsx';
import useLog from '../../hooks/runtime/useLog.js';
import useTravelRoutePlanning from './hooks/useTravelRoutePlanning.js';
import useTravelChallengeControls from './hooks/useTravelChallengeControls.js';
import useHexMapToast from './hooks/useHexMapToast.js';
import WeatherOverlay from './WeatherOverlay.jsx';
import WeatherAmbience from './WeatherAmbience.jsx';
import EventDialog from './EventDialog.jsx';
import TravelChallengeModal from './TravelChallengeModal.jsx';
import useZoomPan from './hooks/useZoomPan.js';
import useHexHover from './hooks/useHexHover.js';
import useTerrainPainting from './hooks/useTerrainPainting.js';
import usePoiManagement from './hooks/usePoiManagement.js';
import usePlacedEncounterActions from './hooks/usePlacedEncounterActions.js';
import useMapLoader from './hooks/useMapLoader.js';
import useTravelToolSync from './hooks/useTravelToolSync.js';
import { VISITOR_COMBAT_ACCEPT_REFUSAL } from '../../services/maps/travelSession.js';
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

// Phase-4 3D popover anchor (plan 3d-gameplay.md): the picked model's click
// point in ROOT CSS px, clamped with the 2D lane's margins (8px edge, the
// 300px card width, a reserved header band — the popoverScreenAnchor
// heuristics) so the card's header + close button stay on-screen at any
// board edge. Hoisted per the rejectedNoticeName max-statements precedent.
function poiPickAnchorPoint(rect, clientX, clientY) {
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const left = Math.min(Math.max(clientX - rect.left + 12, 8), Math.max(8, rect.width - 308));
    const top = Math.min(Math.max(clientY - rect.top + 12, 8), Math.max(8, rect.height - 128));
    return { left, top };
}

// 2D console ↔ read-only 3D diorama stage (indoor Map.jsx viewMode twin).
// The branch lives HERE — a hoisted component — so the swap never inflates
// HexMap's own render complexity (rejectedNoticeName precedent). In 3D the
// toolbar/canvas/panels subtree is replaced wholesale; every hook above
// (travel, SSE sync, painting) keeps running, so a trip in flight continues
// and its SSE ticks patch the diorama live via HexMap3D's patch lanes. The
// play-time faces (travel console, event/challenge dialogs, POI popover)
// mount OUTSIDE this swap — see the Phase-4 lane in the render below.
function HexMapStage({
    viewMode, mapData, hexCols, hexRows, terrain, rivers, roads, pois,
    partyPosition, weather, isLocalhost,
    travelActive, onToggleTravel, onPoiPick, onBoardPick, stepCostEntries,
    onPickWeather,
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
            weather={weather}
            isLocalhost={isLocalhost}
            travelActive={travelActive}
            onToggleTravel={onToggleTravel}
            onPoiPick={onPoiPick}
            onBoardPick={onBoardPick}
            onPickWeather={onPickWeather}
            stepCostEntries={stepCostEntries}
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

// R12 badge-entries face (hex-crawl-travel-rework Phase 1.5): empty when
// travel mode is NOT active on this client — the question "which adjacent
// hex?" is live only while traveling (owner ruling 2026-12-27). Hoisted out
// of HexMap's render (the complexity ceiling).
function stepCostBadgeEntries(travelPanelOpen, travelMgmt) {
    return travelPanelOpen ? travelMgmt.stepCostEntries() : [];
}

// GM weather picker write (owner decision 2027-01-01): the pick rides the
// EXISTING setWeather lane — weatherRowFor is the roll's shape law (condition
// + its authoritative WEATHER_EFFECTS row), so the picker's selection writes
// the SAME weather object generateWeather rolls: no fabricated labels/icons,
// no new doc field, no new write path. An unknown condition refuses loudly
// inside weatherRowFor and writes NOTHING here (no-fallback law). Hoisted out
// of HexMap's render (the statement ceiling) — the toolbar/stage props ride
// the inline-arrow idiom the weather-sound toggle already uses.
function applyWeatherPick(condition, setWeather) {
    const row = weatherRowFor(condition);
    if (row) setWeather(row);
}

// Opt-in travel-row fields (the log lane's byte-identical-shape law): only the
// keys the caller actually supplied land on the entry — `note` rides the
// authored `message` face (R10's dismount/beach lines, and from Phase 2 the
// lost-roll detail) through TravelEntry's existing message line. Hoisted out
// of logTravel (the complexity ceiling).
function travelRowExtras({ battleMap, linkedMap, refusal, note, lost, evt }) {
    return {
        ...(battleMap ? { battleMap } : {}),
        ...(linkedMap ? { linkedMap } : {}),
        ...(refusal ? { refusal } : {}),
        ...(note ? { message: note } : {}),
        ...(lost ? { lost } : {}),
        // Owner 2026-12-27 (Chronicle-as-story): the fired event's description
        // prose rides every row that carries the event (advance_with_event /
        // event_accept / event_skip / event_reroll) — the Chronicle reads as
        // the STORY, not just a title stamp. Rows without a described event
        // keep their byte-identical shape (the spread is opt-in like the rest).
        ...(evt && typeof evt.description === 'string' && evt.description
            ? { eventDescription: evt.description }
            : {}),
    };
}

// R5 render-lane ring law (owner ruling 2026-12-27): the party marker and the
// step-adjacency click lane ring the BELIEVED position while a trip is live —
// idle (no believed face) the ring is the actual position. File-local pure
// helper (the hexTerrainAt precedent).
function travelRenderPos(believed, actual) {
    return believed || actual;
}

// R5 GM ghost gate: the actual-position ghost overlay shows ONLY on a GM
// client AND only while the believed and actual faces diverge (the party is
// lost) — players never see the truth face (the one GM-private face in the
// travel lane). Plain field compare (two integers, no lodash dependency).
function lostGhostPos(isLocalhost, believed, actual) {
    if (!isLocalhost || !believed || !actual) return null;
    return believed.col === actual.col && believed.row === actual.row ? null : actual;
}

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

// Journey-trail append at the step seam (map-campaign-weave §4): the hex
// just entered joins the persistent record (+ any POI standing on it —
// landmarks the party passed). Hoisted module pair so handleStep carries
// zero branches of its own; appended at the STEP seam only (the plan's
// no-timers law: never a clock) — every moved press records its hex. The
// loader stamps the trail onto the document's travelState
// and one autosave PUT rides the debounce.
function poisOnHex(pois, hex) {
    return pois.filter(p => p.col === hex.col && p.row === hex.row).map(p => p.id);
}

function recordTrailStep(result, nextHex, pois, appendJourneyTrail) {
    if (!result.moved || !nextHex) return;
    // R5 (Phase 2): the trail is the ACTUAL path — a drifted step appends the
    // hex the party LANDED on (result.actual always rides the step result; on
    // every oriented step it equals the clicked hex), never the hex it meant.
    const landed = result.actual;
    appendJourneyTrail({ hex: landed, poiIds: poisOnHex(pois, landed) });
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

// Loot-door mount (story-campaign-commands WS3): the same internal-gate reason
// as BindModalMount — the door stays out of HexMap's render budget while closed
// and mounts PoiLootModal (the outdoor twin of the indoor chest dock) only for
// the POI the menu's "Chest contents" row armed.
function LootDoorMount({ campaignName, poi, onClose, onApplyLoot }) {
    if (!poi) return null;
    return (
        <PoiLootModal
            campaignName={campaignName}
            poi={poi}
            onClose={onClose}
            onApplyLoot={onApplyLoot}
        />
    );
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
    // auto-fit one-shot (consumeMountFit below); hexMapRootRef: the ROOT
    // element the Phase-4 popover anchors convert into (the card mounts
    // outside the 2D/3D swap — the svg-space projection needs the offset).
    // One statement to keep HexMap inside its max-statements ceiling.
    const svgRef = useRef(null), autoFitArmedRef = useRef(true), hexMapRootRef = useRef(null);

    // ── Display-only map toast (arrival + POI-enter refusal + rejected-load
    // notice share one slot) ──
    // ARRIVAL flips travel-mode inactive and TravelPanel unmounts, taking its
    // lastMessage with it — this top-level toast keeps "travel complete" legible
    // when the panel auto-closes (backlog 2026-10-25 pm). The stale-linked-POI
    // refusal (bug-hex-poi-enter-deleted-map-phantom-resurrect) rides the same
    // lane with a longer read window. Local ephemeral UI feedback (never game
    // state); the timer only hides the display. Declared BEFORE the loader so
    // the rejected-load notice below can wire into it (map-fresh-fallback-
    // silent). Single-slot state + the sticky refusal lane live in
    // useHexMapToast (hoisted to keep the body under the max-statements cap;
    // backlog 2027-01-01: the encounter-start refusal stays until dismissed —
    // the indoor token-menu door's acknowledgement posture).
    const {
        message: mapToast, sticky: mapToastSticky, show: showMapToast, dismiss: dismissMapToast,
    } = useHexMapToast();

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
        placedEncounters, setPlacedEncounters,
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
    const zoomPan = useZoomPan({ svgRef, hexCols, hexRows, zoom, setZoom, panX, setPanX, panY, setPanY, keyboardEnabled: viewMode === '2d', storedViewRef, partyPosition });
    const { svgWidth, svgHeight, zoomIn, zoomOut, resetView, centerOnParty, clampPan, centerView,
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
        [encounterPanelOpen, setEncounterPanelOpen] = useState(false),
        [weatherSoundOn, setWeatherSoundOn] = useState(isWeatherSoundEnabled),
        // Placed-encounter marker actions (encounter-map-bindings Phase 1)
        // ride the shared declarator (the svgRef/autoFitArmedRef precedent —
        // the board body lives at its max-statements ceiling): the marker
        // menu, the drop-door branch, the two confirm tiers, and the
        // POI-popover start door all resolve through this one hook.
        placedActions = usePlacedEncounterActions({
            campaignName, characters, isLocalhost, placedEncounters, setPlacedEncounters, showMapToast,
        });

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
        weather, monsters, playerLevels, roads, rivers, characters, campaignName,
        // R7 (Phase 3): the map document's placements — the pressure counter's
        // freeze gate + the fire lane's placed roll read them (B's loader slot).
        placedEncounters,
        // R8 (Phase 4): the marching order — the party size camp consumes
        // rations at (the forage refill pays at the same count).
        marchingOrder,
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
    // The manual-door mint-confirm tier (pendingMint/requestMint/cancelMint/
    // confirmMint — the party-marker Start Encounter door's unified confirm
    // family) rides the SAME hook: HexMap sits AT its statement/complexity
    // ceiling, so the tier is composed through the generation hook's return
    // instead of a second hook call (the usePlacedEncounterActions precedent).
    const { generateMonsterPlacements, handleStartEncounter, pendingMint, requestMint, cancelMint, confirmMint } = useEncounterGeneration({
        campaignName, mapName, terrain, marchingOrder, boat: travelMgmt.boat, onEncounterCreated, parentDisplayName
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
    // `note` (R10, hex-crawl-travel-rework) rides the step row's authored
    // `message` face — the mutual-exclusion dismount/beach lines and, from
    // Phase 2, the lost-roll detail — through TravelEntry's existing message
    // line (no new travel action, no TRAVEL_ACTION_CONFIG churn).
    const logTravel = useCallback((action, hex, tileTerrain, w, opts = {}) => {
        const { evt } = opts;
        addEntry({
            type: 'travel', action,
            hex: hex || null,
            terrain: tileTerrain || null,
            weather: w?.label || null,
            weatherIcon: w?.icon || null,
            eventType: evt?.type || null,
            eventTitle: evt?.title || null,
            ...travelRowExtras(opts),
        });
    }, [addEntry]);

    // ── Travel challenge controls (travel-events-expansion plan) ──
    // The modal/panel orchestration + the challenge audit rows (opened / roll /
    // resolved / provoked) — they carry challenge identity fields the generic
    // logTravel shape does not, so the hook owns them (the useTravelRoutePlanning
    // precedent). logChallengeOpened is returned for handleStep /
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

    // The camp seam (owner asks 2027-01-02): the camp beat — the exhausted-day
    // camp refresh (the night watch's owed beat rides the enforced forage
    // instance when the watch is owed; the GM's force door lives ON that camp
    // modal, not here). Roll the new day's weather FIRST and hand it to
    // forceCamp explicitly — setWeather above is not visible to the hook's
    // weather closure in this tick, and a budget computed from the pre-roll
    // weather lands one weather generation stale (camp-reroll-stale-weather-
    // budget bug).
    const handleForceCamp = useCallback(() => {
        const newWeather = handleGenerateWeather();
        const nightEvent = travelMgmt.forceCamp(newWeather);
        const pos = travelMgmt.currentPosition || partyPosition;
        const tileTerrain = hexTerrainAt(terrain, pos);
        // R8 (Phase 4): the camp row carries the ration warning when the pool
        // crossed into the very-low/out-of faces (the banners are the panel's;
        // the LOG names them once per camp — automation-must-log). The post-
        // camp pool reads the STORE synchronously (the camp wrote it this tick;
        // the synced React value lags).
        const rations = getRuntimeValue('campaign', 'travel-partyRations');
        const daysLeft = travelMgmt.partySize > 0 && Number.isFinite(rations)
            ? Math.floor(rations / travelMgmt.partySize) : null;
        const rationNote = daysLeft === 0
            ? 'Out of rations — the next camp enforces a forage challenge.'
            : (daysLeft !== null && daysLeft <= 3)
                ? `Very low rations — ${daysLeft} day${daysLeft === 1 ? '' : 's'} left.`
                : null;
        logTravel('camp', pos, tileTerrain, weather,
            { ...(rationNote ? { note: rationNote } : {}) });
        // The enforced forage challenge's opened row (log honesty — EVERY other
        // challenge seam mints challenge_opened; the camp enforcement is a
        // challenge opening too). The store read is synchronous (the camp
        // opened it this tick); only a source:'camp' instance counts — a
        // wander/journey challenge left open from an earlier tick is not this
        // camp's doing.
        const forageChallenge = getRuntimeValue('campaign', 'travel-activeChallenge');
        if (forageChallenge && forageChallenge.source === 'camp') {
            logChallengeOpened(forageChallenge, pos, tileTerrain);
        }
        // The night watch row (placed_fired precedent — the camp row is the day
        // refresh, THIS row is the night's arrival): the fired encounter's own
        // title/description prose rides the row (Chronicle-as-story law). Only
        // the IMMEDIATE watch lands here — an owed beat behind the enforced
        // forage fires when the adjudication lands (the resolve lane's row).
        if (nightEvent) {
            logTravel('camp_encounter', pos, tileTerrain, weather, { evt: nightEvent });
        }
    }, [travelMgmt, handleGenerateWeather, partyPosition, terrain, weather, logTravel, logChallengeOpened]);

    // The camp modal's GM force door (owner clarification 2027-01-02): arm the
    // owed night watch's forced encounter on the open camp instance — the beat
    // fires, forced, when the foraging adjudication lands. The door itself is
    // gated on the owed camp face inside the modal (CampNightWatchRow); this
    // handler is the validate-first belt.
    const handleForceCampEncounter = useCallback(() => {
        const armed = travelMgmt.forceCampNightWatch();
        if (!armed) {
            showMapToast('The camp night watch has no owed beat to force.', 4000);
        }
    }, [travelMgmt, showMapToast]);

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

    // R7 (Phase 3): a FIRED placement starts the SAVED encounter at the travel
    // hex — resolve the roster through the encounters lane (loud refusal when
    // the saved row is gone or roster-less: never fabricate a fight), spawn
    // through the event-accept idiom, and mint the audit row naming it. The
    // advance row the step seam already logged speaks the march, never the
    // ambush; this row is the ambush.
    // FIELD-NAME FIX (2026-12-28, encounter-map-bindings): the canonical
    // saved-row roster is `selectedMonsters` (the encounters POST lane stamps
    // it; every consumer reads it) — the original `saved.monsters` /
    // `saved.title` reads named fields the row never carried, so the fire
    // lane always took the refusal branch. The display name is
    // formatEncounterName(saved.name) (the repo's display idiom; the row's
    // `name` IS the placement's encounterId).
    const startPlacedEncounter = useCallback(async (entry, hex) => {
        try {
            const saved = await loadEncounter(campaignName, entry.encounterId);
            if (!saved || !Array.isArray(saved.selectedMonsters)) {
                console.error('[HexMap] placed encounter refused — no saved encounter with a monster roster named', entry.encounterId);
                return;
            }
            const monsterItems = generateMonsterPlacements(saved.selectedMonsters, 30);
            const title = formatEncounterName(saved.name);
            await handleStartEncounter(hex.col, hex.row, monsterItems, title);
            logTravel('placed_fired', hex, hexTerrainAt(terrain, hex), weather,
                { note: `Placed encounter "${title}" fired at the traveled hex.` });
        } catch (err) {
            console.error('[HexMap] placed encounter start failed:', err);
        }
    }, [campaignName, generateMonsterPlacements, handleStartEncounter, logTravel, terrain, weather]);

    // THE step lane (owner ruling R1, hex-crawl-travel-rework): a click on an
    // adjacent hex steps the party there — no path, no arrival. The log row
    // keeps the established `advance` action (the party advanced one hex);
    // the `arrived` action is GONE with the arrival seam. Refusals log EXACTLY
    // what stepToHex refused on (the reason field) — a blocked press never
    // mints a row the log would read as a march or a spent day.
    const handleStep = useCallback((hex) => {
        const result = travelMgmt.stepToHex(hex);

        if (result.moved) {
            const tileTerrain = hexTerrainAt(terrain, hex);
            const action = result.event ? 'advance_with_event' : 'advance';
            // R10 (owner ruling 2026-12-27): the step seam cleared an
            // out-of-context transport boolean (stepping into water dismounts,
            // stepping onto land beaches the boat) — the row carries the note
            // through the log lane's authored-message face. Mutually exclusive
            // by terrain: a hex is water or it is not.
            const note = result.dismounted
                ? 'Horses refuse the water — the party dismounts.'
                : result.beached
                    ? 'The party leaves the boat beached at the shore.'
                    : null;
            // R5 (Phase 2): the lost check's structured detail rides the row's
            // own `lost` field (TravelEntry's lost line speaks it) — whose roll,
            // the roll vs the terrain DC, and where a failure drifted the party.
            logTravel(action, hex, tileTerrain, weather, {
                evt: result.event,
                ...(note ? { note } : {}),
                ...(result.lost ? { lost: result.lost } : {}),
            });
            recordTrailStep(result, hex, pois, appendJourneyTrail);
            // A fired CHALLENGE rides a plain 'advance' row (the party moved) +
            // its own challenge_opened row (the narration stub speaks the
            // challenge — never the event descriptor's double speak).
            if (result.challenge) logChallengeOpened(result.challenge, hex, tileTerrain);
            // R7 (Phase 3): a fired placement starts the saved encounter at
            // the travel hex (its own audit row names it).
            if (result.placed) startPlacedEncounter(result.placed, hex);
        } else if (result.reason === 'day_exhausted' || result.reason === 'extreme_weather') {
            // Both blocked-day banner rows carry WHERE the party stands (bug
            // 2026-10-27-G for extreme_weather; banner-row terrain parity
            // owner ruling 2026-12-08 for day_exhausted): one pos/terrain
            // derivation, the same currentPosition || partyPosition lane and
            // hexTerrainAt seam the event_skip/event_reroll twins use.
            const pos = travelMgmt.currentPosition || partyPosition;
            const tileTerrain = hexTerrainAt(terrain, pos);
            logTravel(result.reason, pos, tileTerrain, weather);
        }

        return result;
    }, [travelMgmt, weather, terrain, partyPosition, logTravel, logChallengeOpened, pois, appendJourneyTrail, startPlacedEncounter]);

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
                mapsService.mapExists(campaignName, name).then(exists => (exists ? name : null))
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
        lootPoi, handleOpenLoot, handleCloseLoot, handleApplyPoiLoot,
        bigPicture, handleToggleBigPicture,
        trailReset, journeyTrailSize, handleRequestTrailReset,
    } = usePoiWeave({
        campaignName, pois, setPois,
        journeyTrail, resetJourneyTrail,
        partyPosition, validLinkedMaps,
        hexCols, hexRows, setZoom, setPanX, setPanY, svgRef,
        panX, panY, zoom, svgWidth, svgHeight,
    });

    // ── Phase-4 story-popover anchor lane (plan 3d-gameplay.md) ───────────
    // ONE open lane for every surface: each open resets the anchor first —
    // null = the 2D svg-projection lane inside POIPopover (byte-identical to
    // the pre-Phase-4 face), a point = the 3D pick's clamped click anchor —
    // so a stale anchor can never leak across the 2D/3D boundary. State +
    // opener share ONE declarator (the file's ceiling law).
    const [poiPickAnchor, setPoiPickAnchor] = useState(null),
        openPoiPopover = useCallback((poi, anchor = null) => {
            setPoiPickAnchor(anchor);
            handlePoiActivate(poi);
        }, [handlePoiActivate]);

    // ── Outdoor loot door (story-campaign-commands WS3) ────────────────────
    // State + apply lane live in usePoiWeave (the POI weave hook already owns
    // the bind door's state and the ONE setPois merge); HexMap destructures
    // lootPoi/handleOpenLoot/handleCloseLoot/handleApplyPoiLoot from it and
    // renders <LootDoorMount> below — kept out of this body for the statement
    // and complexity ceilings.

    // ── SSE sync ──
    const { handleSSEEvent: handleMapDataEvent } = useHexMapSSESync({
        campaignName, mapName, setGridSize, setHexCols, setTerrain, setRivers, setRoads, setPois, setPlacedEncounters,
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
                // Existence mirrors the probe URL: mapsService.mapExists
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
                // The row's own `message` rides TravelEntry's authored-prose
                // face (event_accept_refused precedent): the refusal reason +
                // the linked-map name reach the Log view instead of hiding
                // behind the advance fallback.
                logTravel('enter_refused', refusalPos, refusalTerrain, weather, {
                    linkedMap, refusal: 'missing',
                    note: `POI enter refused — the linked map "${linkedMap}" no longer exists; the Enter link was cleared.`,
                });
            })
            .catch(() => {
                showMapToast(`Could not verify linked map "${linkedMap}" — try again.`, 4000);
                // Same authored-prose face — the unverified-map reason + name.
                logTravel('enter_refused', refusalPos, refusalTerrain, weather, {
                    linkedMap, refusal: 'unreachable',
                    note: `POI enter refused — the linked map "${linkedMap}" could not be verified; nothing was changed.`,
                });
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
            // The row's own `message` rides TravelEntry's authored-prose face
            // (route_refused precedent): the gm-only refusal reason reaches the
            // Log view instead of hiding behind the advance fallback.
            logTravel('event_accept_refused', pos, hexTerrainAt(terrain, pos), weather, {
                evt: pending, refusal: 'gm-only',
                note: 'Combat accept refused — visitor origin (combat accept is a GM-only feature). Nothing was changed.',
            });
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

    // Event resolution twins share ONE declarator (the file's ceiling law).
    const handleEventSkip = useCallback(() => {
        const evt = travelMgmt.pendingEvent;
        travelMgmt.skipEvent();
        const pos = travelMgmt.currentPosition || partyPosition;
        logTravel('event_skip', pos, hexTerrainAt(terrain, pos), weather, { evt });
    }, [travelMgmt, partyPosition, terrain, weather, logTravel]),
        handleEventReroll = useCallback(() => {
            const evt = travelMgmt.pendingEvent;
            const fired = travelMgmt.rerollEvent();
            // A refused press (no charge left, no position, or the pool declined)
            // changed NO game state — the hook returns null on every refusal path
            // and keeps the charge honest. A refused press must not mint an
            // event_reroll row: the Log view and Chronicle read that action as
            // "the party re-rolled", so logging the refusal would have the log
            // claim a re-roll the dialog simultaneously reports as a no-op (same
            // event on screen, charge untouched). Same gate shape as
            // handleForcedMarch's marched check and handleProvoke's fired check.
            if (!fired) return;
            const pos = travelMgmt.currentPosition || partyPosition;
            logTravel('event_reroll', pos, hexTerrainAt(terrain, pos), weather, { evt });
            // A re-roll that lands on a CHALLENGE opens the modal (the legacy
            // pending event it replaces is consumed by the lane) — the opened row
            // speaks through the narration stub like every other challenge seam.
            if (fired.challenge) logChallengeOpened(fired.challenge, pos, hexTerrainAt(terrain, pos));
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
        // Same gate shape as handleStep's result.moved check.
        const marched = travelMgmt.forcedMarch();
        if (!marched) return;
        const pos = travelMgmt.currentPosition || partyPosition;
        logTravel('forced_march', pos, hexTerrainAt(terrain, pos), weather);
    }, [travelMgmt, partyPosition, terrain, weather, logTravel]);

    // ── Travel hex click (SVG click) — the manual-step lane (owner ruling
    // R1): ADJACENT clicks STEP the party (arm first when travel is idle —
    // stepToHex reads the store synchronously, so the arm+step same-tick race
    // is handled inside the seam); FAR clicks route to the route ADVISOR
    // (journey route choices: corridors from the clicked destination — the
    // GM reads the advice and steps hex by hex). Own-hex clicks stay a
    // machine-lane no-op (zero change-data/log writes); they only flip the
    // local hint flag so the panel explains the dead click.
    const handleTravelHexClick = useCallback((hex) => {
        if (!partyPosition || !hex) return;
        if (hex.col < 0 || hex.col >= hexCols || hex.row < 0 || hex.row >= hexRows) return;
        // R5 ring law (owner ruling 2026-12-27): the own-hex check AND the
        // step-adjacency ring read the BELIEVED position while a trip is live
        // — the GM steps from what the party thinks it stands on; the actual
        // face diverges only after a drifted step (the GM ghost shows it).
        const ring = travelRenderPos(travelMgmt.believedPosition, partyPosition);
        if (hex.col === ring.col && hex.row === ring.row) {
            if (travelMgmt.isTravelActive) setOwnHexHint(true);
            return;
        }
        setOwnHexHint(false);
        if (!travelMgmt.isTravelActive) {
            travelMgmt.startPlanning();
        }
        const adjacent = offsetNeighbors(ring.col, ring.row)
            .some(nb => nb.col === hex.col && nb.row === hex.row);
        if (adjacent) {
            handleStep(hex);
            return;
        }
        routePlanning.planRouteChoice(hex);
    }, [partyPosition, hexCols, hexRows, travelMgmt, handleStep, routePlanning]);

    // ── Phase-4 3D pick handlers (plan 3d-gameplay.md) — ONE declarator ──
    // handlePoiPick3D: ONE interpretation of the POI click semantics, shared
    // with POILayer's routing law — a BOUND POI opens the read-only popover
    // (anchored at the clamped click point); an unbound POI enters only
    // under the shared poiEnterable predicate (the golden-ring law); anything
    // else is inert (the 2D dead drag has no 3D counterpart — authoring stays
    // 2D). Hidden rows need no gate here: the scene never builds them for LAN
    // clients, and the GM's dimmed hidden rows fail poiEnterable's visible
    // check exactly like POILayer's.
    // handle3DBoardPick: the diorama's empty-board click mirrors the 2D svg
    // click — retire any open popover, and while the travel tool is armed
    // (the SAME gate the 2D onClick reads) route the hex to the step/route
    // lane. Owner ruling R1 semantics ride unchanged: the handler owns the
    // ring/budget/adjacency law, this is only the seam.
    const handlePoiPick3D = useCallback(({ poiId, clientX, clientY }) => {
        const poi = pois.find((p) => p.id === poiId);
        if (!poi) return;
        if (poiStory.boundPoiIds.has(poi.id)) {
            openPoiPopover(poi, poiPickAnchorPoint(hexMapRootRef.current?.getBoundingClientRect(), clientX, clientY));
            return;
        }
        if (poiEnterable(poi, validLinkedMaps, partyPosition)) handlePoiEnter(poi);
    }, [pois, poiStory.boundPoiIds, openPoiPopover, validLinkedMaps, partyPosition, handlePoiEnter]),
        handle3DBoardPick = useCallback((hex) => {
            closePopover();
            if (tool === TOOL_TRAVEL) handleTravelHexClick(hex);
        }, [closePopover, tool, handleTravelHexClick]);

    // R5 (Phase 2): a GM marker drag is a DELIBERATE reposition — it re-orients
    // the party (believed = actual; a lost party does not stay lost across a GM
    // move). Idle (no trip): the believed key stays untouched — it is a
    // trip-lifetime face (COMPLETED_TRIP_KEYS retires it on both exits).
    const handlePartyReposition = useCallback((pos) => {
        setPartyPosition(pos);
        if (travelMgmt.isTravelActive) travelMgmt.setBelievedPosition(pos);
    }, [setPartyPosition, travelMgmt]);

    // ── POI / encounter drop from panel ──
    const handleDrop = useCallback((e) => {
        e.preventDefault();
        const dragData = e.dataTransfer.getData('text/plain');
        if (!dragData) return;

        const hex = getHexFromEvent(e);
        if (!hex) return;
        if (hex.col < 0 || hex.col >= hexCols || hex.row < 0 || hex.row >= hexRows) return;

        // Encounter chip (encounter-map-bindings, owner ruling 2026-12-28):
        // the hook owns the branch (row shape + the hidden default + the
        // empty-payload refusal) — a handled payload stops here, before the
        // POI branch. The retired builder modal wrote the same rows through
        // the same lane; this door lets the GM place while LOOKING at the map.
        if (placedActions.handleEncounterDrop(dragData, hex)) return;

        const poiType = POI_TYPES.find(t => t.id === dragData);
        if (!poiType) return;

        if (pois.some(p => p.col === hex.col && p.row === hex.row)) return;

        setPois(prev => [...prev, {
            id: `poi-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
            type: poiType.id, col: hex.col, row: hex.row,
            visible: true, label: poiType.name,
        }]);
    }, [pois, getHexFromEvent, hexCols, hexRows, setPois, placedActions]);

    return (
        // data-testid: outdoor twin of the Map.jsx mount-proof hook — the maps
        // list "Open" lane asserts [data-testid="map-editor"] for any mounted
        // map editor, indoor or outdoor.
        <div className="hex-map" data-testid="map-editor" ref={hexMapRootRef}>
            <Subscriber campaignName={campaignName} handleEvent={handleSSEEvent} />
            {/* Surface ambience (owner ruling 2027-01-01): the hex board's
                overland bed — the FLOOR under the weather beds. Mounted at
                the board root OUTSIDE HexMapStage so the 2D↔3D swap (which
                retires the 2D subtree wholesale, WeatherAmbience included)
                never kills the surface bed: the surface has not changed.
                The weather inputs are the SAME two values WeatherAmbience
                consumes; surfaceBedWant yields the floor to an active
                weather bed (no double-bed stacking). */}
            <SurfaceAmbience surface="hex" weather={weather} weatherSoundEnabled={weatherSoundOn} />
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
                weather={weather}
                isLocalhost={isLocalhost}
                travelActive={travelPanelOpen}
                onToggleTravel={() => setTool(tool === TOOL_TRAVEL ? TOOL_NONE : TOOL_TRAVEL)}
                onPoiPick={handlePoiPick3D}
                onBoardPick={handle3DBoardPick}
                // GM weather picker (owner decision 2027-01-01) — the 3D
                // toolbar mounts the SAME picker the 2D sidebar owns; the pick
                // rides the existing setWeather lane through applyWeatherPick.
                onPickWeather={(condition) => applyWeatherPick(condition, setWeather)}
                // The R12 decision face's entries — the SAME seam the 2D
                // HexStepCostBadges layer reads (travelPanelOpen-gated).
                stepCostEntries={stepCostBadgeEntries(travelPanelOpen, travelMgmt)}
                // Entering/leaving 3D retires any open story popover: its 2D
                // anchor (or 3D click anchor) belongs to the surface it was
                // opened on, and the swap makes the old face meaningless.
                onExit={() => { closePopover(); setViewMode('2d'); }}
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
                zoomIn={zoomIn} zoomOut={zoomOut} resetView={resetView} centerOnParty={centerOnParty}
                zoom={zoom}
                poiPanelOpen={poiPanelOpen} setPoiPanelOpen={setPoiPanelOpen}
                encounterPanelOpen={encounterPanelOpen} setEncounterPanelOpen={setEncounterPanelOpen}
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
                // GM weather picker (owner decision 2027-01-01) — the choose
                // face beside the travel panel's roll die; the select mirrors
                // the doc's current weather and the pick rides the existing
                // setWeather lane through applyWeatherPick (roll-parity shape).
                weather={weather}
                onPickWeather={(condition) => applyWeatherPick(condition, setWeather)}
                // Big-picture atlas toggle (map-campaign-weave §4) — every
                // origin; the trail-reset control inside the mode is the only
                // GM-gated piece.
                bigPicture={bigPicture}
                onToggleBigPicture={handleToggleBigPicture}
                onEnter3D={() => { closePopover(); setViewMode('3d'); }}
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
                            <HermitSVG id="poi-hermit" />
                            <LairSVG id="poi-lair" />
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
                            onPoiActivate={openPoiPopover}
                            bigPicture={bigPicture}
                            boardWidth={svgWidth}
                            boardHeight={svgHeight}
                        />
                        {/* Placed-encounter markers (encounter-map-bindings
                            Phase 1) — the map-side face of the R7 rows:
                            crosshairs in the placed_fired log color, the POI
                            visibility law (hidden = GM-dimmed, LAN-invisible),
                            spent one-shots dimmer. Right-click (GM-gated at
                            this wire) opens the marker menu. */}
                        <PlacedEncounterLayer
                            placedEncounters={placedEncounters}
                            consumedPlacements={travelMgmt.consumedPlacements}
                            isLocalhost={isLocalhost}
                            onMarkerContextMenu={placedActions.openPlacedMenu}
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
                            position={travelRenderPos(travelMgmt.believedPosition, partyPosition)}
                            HEX_SIZE={HEX_SIZE}
                            hexCols={hexCols} hexRows={hexRows}
                            onPositionChange={handlePartyReposition}
                            svgRef={svgRef}
                            // The Start Encounter menu item ARMS the mint confirm
                            // (unified confirm family) and closes the marker menu —
                            // the bare fire-and-forget mint door is gone; confirm
                            // mints + writes the audit row in useMintEncounterConfirm.
                            onEncounter={(col, row) => { requestMint(col, row, terrain[hexKey(col, row)] || 'plains'); setPartyContextMenu(null); }}
                            contextMenuOpen={partyContextMenu !== null && partyContextMenu.col === (travelRenderPos(travelMgmt.believedPosition, partyPosition)?.col) && partyContextMenu.row === (travelRenderPos(travelMgmt.believedPosition, partyPosition)?.row)}
                            onContextMenu={(col, row) => setPartyContextMenu({ col, row })}
                            travelMode={travelMgmt.travelMode}
                            onCamp={handleForceCamp}
                            onCancelTravel={travelMgmt.cancelTravel}
                            // R5 (Phase 2): the GM-only ghost overlay — the
                            // ACTUAL position, shown only while it diverges from
                            // the believed face the marker rings (players never
                            // see the truth face; the one GM-private face in the
                            // travel lane).
                            ghostPosition={lostGhostPos(isLocalhost, travelMgmt.believedPosition, partyPosition)}
                            viewPortBounds={viewPortBounds}
                        />
                        {/* R12 shared decision face (owner ruling 2026-12-27):
                            a cost chip on every adjacent hex of the party's
                            position, rendered for EVERY origin while travel
                            mode is active — the players declare the next hex,
                            so every option's price (red = over the day's
                            remaining budget) is visible before anyone commits.
                            Chrome only (pointerEvents none — the hex's own
                            click lane stays the only hit target); entries come
                            from the hook's stepCostEntries read seam (same
                            cost+floor formula as the step). Phase 2 rings the
                            BELIEVED position (the step seam's ring swaps with
                            it). */}
                        <HexStepCostBadges
                            center={partyPosition}
                            entries={stepCostBadgeEntries(travelPanelOpen, travelMgmt)}
                            HEX_SIZE={HEX_SIZE}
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
                            // Chest contents row (story-campaign-commands WS3) —
                            // GM only, same gate: the `loot` row is GM-authored.
                            onLootChestContents={handleOpenLoot}
                        />

                        {/* Placed-encounter marker menu (encounter-map-bindings
                            Phase 1) — GM-gated at the open wire above; the
                            entry is the LIVE row (an SSE mutation mid-open
                            re-renders the rows honestly; a vanished row
                            resolves to null and the menu renders nothing). */}
                        <PlacedEncounterContextMenu
                            entry={placedActions.placedMenuEntry}
                            viewPortBounds={viewPortBounds}
                            onStart={() => placedActions.requestStart(placedActions.placedMenuEntry.id)}
                            onToggleRepeat={() => placedActions.toggleRepeat(placedActions.placedMenuEntry.id)}
                            onToggleVisible={() => placedActions.toggleVisible(placedActions.placedMenuEntry.id)}
                            onDelete={() => placedActions.requestDelete(placedActions.placedMenuEntry.id)}
                            onClose={placedActions.closePlacedMenu}
                        />
                    </svg>

                    {/* P2-03: the terrain key card — colour→biome key over the
                        2D board (collapsible, per-client state; the 3D stage
                        swaps this subtree wholesale so the card is 2D-only). */}
                    <TerrainKeyLegend />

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

                    {/* The placed-encounter marker confirm tiers
                        (encounter-map-bindings Phase 1) — Start (joining
                        initiative is never a bare right-click) + Delete (the
                        row leaves the map; the saved encounter survives). */}
                    <PlacedEncounterConfirms
                        pendingStart={placedActions.pendingStart}
                        pendingDelete={placedActions.pendingDelete}
                        onStartCancel={placedActions.cancelStart}
                        onStartConfirm={placedActions.confirmStart}
                        onDeleteCancel={placedActions.cancelDelete}
                        onDeleteConfirm={placedActions.confirmDelete}
                    />

                    {/* Journey-trail reset confirm + the
                        big-picture summary chip (map-campaign-weave §2/§4) —
                        each gate lives INSIDE its hoisted component (the
                        DeleteFromMapModal pending precedent), so this render
                        stays branch-free: the confirm stages through the
                        shared DeleteConfirmModal tier, and the chip carries
                        the journey count + the GM-only reset. The story
                        popover + the party-marker mint confirm moved to the
                        Phase-4 always-mounted play lane below — both faces
                        must survive the 2D/3D swap (the popover's Start-
                        Encounter door stages the mint tier). */}
                    <JourneyTrailResetConfirm
                        pending={trailReset.pendingDelete}
                        journeyTrail={journeyTrail}
                        onCancel={trailReset.cancelDelete}
                        onConfirm={trailReset.confirmDelete}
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

            {/* Encounter panel (encounter-map-bindings) — the GM gate lives on
                the toolbar toggle (it rides the editor-tools isLocalhost gate)
                and the server 403s any LAN placedEncounters write; the open
                gate lives INSIDE the component (the DeleteFromMapModal
                precedent) so this render stays branch-free. */}
            <EncounterPanel
                campaignName={campaignName}
                open={encounterPanelOpen}
                onClose={() => setEncounterPanelOpen(false)}
            />

            {/* 2D authoring doors stay INSIDE the swap (they are staged only
                from the 2D POI context menu). The play-time faces — travel
                console, event/challenge dialogs, story popover, mint confirm
                — moved to the Phase-4 always-mounted lane after
                </HexMapStage>. */}
            <div className="no-print">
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
                {/* Outdoor loot door (story-campaign-commands WS3) — mounts only
                    while a POI's Chest contents door is open (the mount gates
                    internally so HexMap's render stays branch-free). */}
                <LootDoorMount
                    campaignName={campaignName}
                    poi={lootPoi}
                    onClose={handleCloseLoot}
                    onApplyLoot={handleApplyPoiLoot}
                />
            </div>
            </HexMapStage>
            {/* Phase-4 play-time lane (plan 3d-gameplay.md): the travel
                console + its two interrupt dialogs + the story popover + the
                mint confirm mount OUTSIDE the 2D/3D swap (the TravelToast
                law) — a trip in flight keeps its full face while the
                diorama dwells: stepping/pace/event-pause without leaving 3D,
                and the 3D POI pick's popover with its Start-Encounter mint
                tier. Every face is null-gated when idle, so the 2D DOM
                renders the same pixels as before (the popover's svg-space
                projection converts into root-space via anchorBaseRef; the 3D
                pick anchors at its clamped click point via anchorPoint). */}
            <div className="no-print">
                <TravelPanel
                    travelMode={travelMgmt.travelMode}
                    travelPace={travelMgmt.travelPace}
                    destination={travelMgmt.destination}
                    currentPosition={travelMgmt.currentPosition}
                    accruedCost={travelMgmt.accruedCost}
                    dailyBudget={travelMgmt.dailyBudget}
                    dayExhausted={travelMgmt.dayExhausted}
                    lastMessage={travelMgmt.lastMessage}
                    proposedBy={travelMgmt.proposedBy}
                    paceInfo={travelMgmt.paceInfo}
                    // One committed state (improve JT 2026-11-11 parity): the
                    // panel mounts on the SAME boolean the 2D toolbar button's
                    // AND the 3D toolbar's Travel toggle read (the committed
                    // face — travelPanelOpen).
                    isTravelActive={travelPanelOpen}
                    pendingEvent={travelMgmt.pendingEvent}
                    terrain={terrain}
                    eventFrequency={travelMgmt.eventFrequency}
                    showOwnHexHint={ownHexHint}
                    hoveredHex={hoveredHex}
                    onChangePace={travelMgmt.changePace}
                    onCancel={travelMgmt.cancelTravel}
                    onForceCamp={handleForceCamp}
                    onForcedMarch={handleForcedMarch}
                    weather={weather}
                    onReRollWeather={handleReRollWeather}
                    onSetEventFrequency={travelMgmt.setEventFrequency}
                    horseback={travelMgmt.horseback}
                    onSetHorseback={travelMgmt.setHorseback}
                    boat={travelMgmt.boat}
                    onSetBoat={travelMgmt.setBoat}
                    // R11 pre-commit read seam (owner 2026-12-27): the hover
                    // row's cost leg + exceeds warning ride the hook's
                    // stepPreview — the panel never re-derives economics.
                    stepPreview={travelMgmt.stepPreview}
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
                    // R6 (Phase 3): the Events row's base leg climbs from the
                    // pressure counter — the roll reads the SAME breakdown.
                    pressureCounter={travelMgmt.pressureCounter}
                    // R8 (Phase 4): the rations row — pool + party size (the
                    // days-remaining readout divides by it). READ-ONLY (the
                    // pool consolidates the bags; nobody sets it).
                    partyRations={travelMgmt.partyRations}
                    partySize={travelMgmt.partySize}
                />

                <EventDialog
                    event={travelMgmt.pendingEvent}
                    rerollsRemaining={travelMgmt.rerollsRemaining}
                    isLocalhost={isLocalhost}
                    onAccept={handleEventAccept}
                    onSkip={handleEventSkip}
                    onReroll={handleEventReroll}
                    onAdjustMonster={travelMgmt.adjustPendingEventMonster}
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
                    // The camp night watch's GM force door (owner clarification
                    // 2027-01-02) rides the camp modal: while the foraging
                    // waits, the GM may arm the owed night beat's forced
                    // encounter (the row itself is gated on the owed camp face).
                    onForceCampEncounter={handleForceCampEncounter}
                />

                {/* The party-marker Start Encounter door's mint confirm — the
                    arena-mint tier of the unified confirm family (same chrome,
                    same "Yes, Start" CTA). The gate lives INSIDE the hoisted
                    component (the PlacedEncounterConfirms precedent), so this
                    render stays branch-free: Cancel is inert, confirm mints the
                    arena + writes the one audit row (useMintEncounterConfirm).
                    It mounts here because the story popover's Start door (a
                    play-time face) stages it — on either surface. */}
                <MintEncounterConfirm
                    pending={pendingMint}
                    onCancel={cancelMint}
                    onConfirm={confirmMint}
                    boat={Boolean(travelMgmt.boat)}
                />

                <POIPopover
                    poi={popoverPoi}
                    story={popoverStory}
                    view={popoverView}
                    svgRef={svgRef}
                    // Phase-4 anchor lane: anchorBaseRef converts the 2D
                    // svg-space projection into root-space (the card's
                    // offsetParent); anchorPoint (set only by a 3D POI pick,
                    // reset by every open) wins while it is present.
                    anchorBaseRef={hexMapRootRef}
                    anchorPoint={poiPickAnchor}
                    isLocalhost={isLocalhost}
                    onOpenSettlements={onOpenSettlements}
                    onOpenDungeons={onOpenDungeons}
                    enterable={popoverEnterable}
                    onEnter={() => handlePoiEnter(popoverPoi)}
                    // The popover's Encounter-section Start door
                    // (encounter-map-bindings Phase 2): the raw saved
                    // name stages the shared confirm tier, and arming
                    // retires the popover (the one-modal-surface law the
                    // settlement lane ships).
                    onStartEncounter={(encounterName) => {
                        placedActions.requestStartByName(encounterName);
                        closePopover();
                    }}
                    onClose={closePopover}
                />
            </div>
            {/* Arrival/refusal toasts ride the always-mounted lane (outside the
                2D/3D swap) so a trip completing while the GM watches the
                diorama still lands. The encounter-start refusal rides the SAME
                slot STICKY (backlog 2027-01-01) — TravelToast renders the amber
                × dismiss face; every other lane keeps the auto-hide face. */}
            <div className="no-print">
                <TravelToast message={mapToast} sticky={mapToastSticky} onDismiss={dismissMapToast} />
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
