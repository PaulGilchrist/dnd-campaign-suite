import { useState, useCallback, useMemo } from 'react';
import { HEX_SIZE } from '../../../config/outdoorConfig';
import { hexToPixel, offsetDistance } from '../../../services/maps/hexMapUtils';
import { HEX_FIT_INSET_PX, fitHexView, fitPointSetView, hexGridPixelBounds } from '../../../services/maps/hexViewMath';
import usePoiStoryData from './usePoiStoryData.js';
import { buildPoiStory, rowWithBindings } from '../../../services/maps/poiStory.js';
import useDeleteRequest from '../../common/useDeleteRequest.js';

// ── Outdoor loot door pure helpers (story-campaign-commands WS3) ───────────
// Hoisted out of the hook body for its complexity ceiling: the armed POI row
// for the loot door (null when the door is closed OR the POI row vanished),
// and the ONE row merge — absence-is-unbound, an undefined loot DELETES the
// key so the canonical empty chest is the only "empty" shape on disk.
const lootPoiFor = (pois, lootPoiId) => (lootPoiId ? (pois.find((p) => p.id === lootPoiId) || null) : null);

function poiRowWithLoot(row, poiId, loot) {
    if (row.id !== poiId) return row;
    const next = { ...row };
    if (loot === undefined) delete next.loot;
    else next.loot = loot;
    return next;
}

/**
 * The map story-weave subsystem (map-campaign-weave plan) — the one hook that
 * owns every stateful piece of the weave: the four board lanes + the resolved
 * story index, the POI popover, the GM bind editor, big-picture mode and the
 * journey-trail reset staging. Hoisted out of HexMap's body per the
 * rejectedNoticeName max-statements precedent — HexMap wires the hook's faces
 * into the render and nothing more.
 *
 * Laws encoded here:
 *  • The popover is read-only on EVERY origin and only ever arms on a BOUND
 *    POI (unbound clicks keep today's behavior — POILayer routes them).
 *  • Bindings are GM-authored: handleOpenBind is the only door (the context
 *    menu's Bind… row, itself isLocalhost-gated); handleApplyBinding writes
 *    through the ONE setPois merge — unbinding DELETES the keys (the
 *    canonical unbound shape is absence; JSON drops undefined, so the stored
 *    row and the in-memory row never carry a second "empty" shape).
 *  • Big-picture mode is per-client display state (the 3D viewMode
 *    precedent — never persisted); pressing ON frames trail + party + story
 *    anchors via fitPointSetView (whole-board fit fallback); pressing OFF
 *    leaves the view where the user left it.
 *  • The trail reset is the deliberate GM action (plan §4) staged through the
 *    shared DeleteConfirmModal tier (useDeleteRequest) — cancel is fully
 *    inert; nothing here ever clears the trail on a timer or a trip seam.
 */

export default function usePoiWeave({
    campaignName, pois, setPois,
    journeyTrail, resetJourneyTrail,
    partyPosition, validLinkedMaps,
    hexCols, hexRows, setZoom, setPanX, setPanY, svgRef,
    panX, panY, zoom, svgWidth, svgHeight,
}) {
    // ── Board lanes + resolved story index ──
    const storyData = usePoiStoryData(campaignName);
    const poiStory = useMemo(() => buildPoiStory(pois, storyData.lanes), [pois, storyData.lanes]);

    // ── POI popover (read-only, every origin) ──
    // Id-keyed so the row resolves LIVE (a GM edit under an open card
    // re-renders it; a deleted POI renders null).
    const [popoverPoiId, setPopoverPoiId] = useState(null);
    const popoverPoi = popoverPoiId ? (pois.find((p) => p.id === popoverPoiId) || null) : null;
    // The open card's resolved story — looked up HERE so HexMap's render
    // carries no lookup branch of its own (Map.get on a miss answers
    // undefined; the component defaults it).
    const popoverStory = popoverPoi ? poiStory.byPoi.get(popoverPoi.id) : null;
    const handlePoiActivate = useCallback((poi) => setPopoverPoiId(poi.id), []);
    const closePopover = useCallback(() => setPopoverPoiId(null), []);
    const popoverView = useMemo(
        () => ({ panX, panY, zoom, svgWidth, svgHeight }),
        [panX, panY, zoom, svgWidth, svgHeight],
    );
    // The card's Enter button mirrors POILayer's isEnterable law exactly
    // (visible + linked + valid target + party adjacency): a bound POI keeps
    // its enter lane through the popover.
    const popoverEnterable = !!popoverPoi
        && popoverPoi.visible !== false
        && !!popoverPoi.linkedMap
        && validLinkedMaps.has(popoverPoi.linkedMap)
        && !!partyPosition
        && offsetDistance(partyPosition, { col: popoverPoi.col, row: popoverPoi.row }) === 1;

    // ── Bind editor (GM only) ──
    const [bindPoiId, setBindPoiId] = useState(null);
    const bindPoi = bindPoiId ? (pois.find((p) => p.id === bindPoiId) || null) : null;
    const closeBind = useCallback(() => setBindPoiId(null), []);
    // The context menu closes itself (its onClose nulls the menu + rename)
    // before this fires, so the door only arms the modal + retires the
    // popover.
    const handleOpenBind = useCallback((poiId) => {
        setPopoverPoiId(null);
        setBindPoiId(poiId);
    }, []);
    const handleApplyBinding = useCallback((poiId, draft) => {
        setPois((prev) => prev.map((p) => (p.id === poiId ? rowWithBindings(p, draft) : p)));
        setBindPoiId(null);
    }, [setPois]);

    // ── Outdoor loot door (story-campaign-commands WS3) ────────────────────
    // The POI menu's "Chest contents" row arms PoiLootModal for the chosen
    // POI; the editor commits live through the ONE setPois merge (the
    // bind-apply precedent above) and the hex autosave PUT carries the
    // `loot` row. Absence-is-unbound: an undefined loot DELETES the key (the
    // canonical empty chest — no second "empty" shape ever reaches disk).
    const [lootPoiId, setLootPoiId] = useState(null);
    const lootPoi = lootPoiFor(pois, lootPoiId);
    const handleCloseLoot = useCallback(() => setLootPoiId(null), []);
    const handleOpenLoot = useCallback((poiId) => setLootPoiId(poiId), []);
    const handleApplyPoiLoot = useCallback((poiId, loot) => {
        setPois((prev) => prev.map((p) => poiRowWithLoot(p, poiId, loot)));
    }, [setPois]);

    // ── Big-picture mode ──
    const [bigPicture, setBigPicture] = useState(false);
    const handleToggleBigPicture = useCallback(() => {
        const next = !bigPicture;
        setBigPicture(next);
        if (!next) return;
        const points = [];
        for (const hex of (Array.isArray(journeyTrail?.visitedHexes) ? journeyTrail.visitedHexes : [])) {
            points.push(hexToPixel(hex.col, hex.row, HEX_SIZE));
        }
        if (partyPosition) points.push(hexToPixel(partyPosition.col, partyPosition.row, HEX_SIZE));
        for (const poi of pois) {
            if (poiStory.boundPoiIds.has(poi.id)) points.push(hexToPixel(poi.col, poi.row, HEX_SIZE));
        }
        const boardBounds = hexGridPixelBounds(hexCols, hexRows);
        const rect = svgRef.current?.getBoundingClientRect();
        // Whole-board fallback: BOTH dims must clear 2×HEX_FIT_INSET_PX —
        // the same two-dim law as HexMap.jsx's consumeMountFit (fixpass#264
        // owner ruling; a height-degenerate rect would otherwise reach
        // fitHexView and commit a degenerate zoom).
        const fit = fitPointSetView(points, boardBounds)
            || (rect && rect.width > 2 * HEX_FIT_INSET_PX && rect.height > 2 * HEX_FIT_INSET_PX
                ? fitHexView(hexCols, hexRows, rect.width, rect.height)
                : null);
        if (fit) {
            setZoom(fit.zoom);
            setPanX(fit.panX);
            setPanY(fit.panY);
        }
    }, [bigPicture, journeyTrail, partyPosition, pois, poiStory, hexCols, hexRows, setZoom, setPanX, setPanY, svgRef]);

    // ── Journey-trail reset (the deliberate GM action) ──
    const trailReset = useDeleteRequest();
    const journeyTrailSize = (Array.isArray(journeyTrail?.visitedHexes) ? journeyTrail.visitedHexes.length : 0)
        + (Array.isArray(journeyTrail?.visitedPois) ? journeyTrail.visitedPois.length : 0);
    const handleRequestTrailReset = useCallback(() => {
        trailReset.requestDelete({ confirm: () => resetJourneyTrail() });
    }, [trailReset, resetJourneyTrail]);

    return {
        poiStory,
        handleLaneFrame: storyData.handleLaneFrame,
        popoverPoi, popoverStory, popoverView, popoverEnterable,
        handlePoiActivate, closePopover,
        bindPoi, handleOpenBind, handleApplyBinding, closeBind,
        lootPoi, handleOpenLoot, handleCloseLoot, handleApplyPoiLoot,
        bigPicture, handleToggleBigPicture,
        trailReset, journeyTrailSize, handleRequestTrailReset,
    };
}