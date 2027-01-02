// @maintained-by-ai 2026-12-16
// The settlement board's story-weave subsystem (settlement-maps plan §4
// items 5.2/5.4) — the usePoiWeave precedent restated for building rows: the
// board lanes + the resolved story index over `buildings[]`, the
// read-only building popover, the GM bind editor, and the building→interior
// link lane (indoor-map picker source, validity probe, Enter law). Hoisted
// out of SettlementMap's body per the complexity-ceiling law — the board
// wires the hook's faces into the render and nothing more.
//
// The encounters lane (encounter-map-bindings Phase 2) rides usePoiStoryData
// + buildPoiStory UNCHANGED — building rows resolve `encounter` through the
// same index the hex board uses; the Start door lives in SettlementMap (the
// host owns confirm + service + toast), not here.
//
// Laws encoded here:
//  • The popover is read-only on EVERY origin and resolves bindings through
//    buildPoiStory UNCHANGED (building rows carry the same binding keys;
//    dangling ids resolve to nothing and the section is omitted).
//  • Bindings are GM-authored: the inspector's button is the only door;
//    apply rides rowWithBindings (absence is the canonical unbound shape).
//  • The Enter lane mirrors the hex stale-gate law: the golden affordance
//    needs linkedMap + a live validity probe; the click re-checks the LIVE
//    maps list before navigating; a confirmed-missing target retires the
//    link (GM self-heals the row; a visitor — whose unlink write would 403
//    as an editor delta — is refused with the honest copy).
//  • Visitor Enter is adjacency-gated (owner contract): their own token
//    (players row named localCharacterName) must stand ON a cell that
//    touches the building's occupied cells (isAdjacentToBuilding). GM is
//    free — the GM runs the table, not a token.
//  • The maps-list SSE frame bumps the version so the picker list AND the
//    probe refresh live (a deleted interior never leaves a ghost Enter).

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import * as mapsService from '../../../services/maps/mapsService.js';
import { buildPoiStory, rowWithBindings } from '../../../services/maps/poiStory.js';
import { isAdjacentToBuilding } from '../../../services/maps/settlementGeometry.js';
import usePoiStoryData from '../../hex-map/hooks/usePoiStoryData.js';

// Stable empty fallback (a fresh [] per render would churn every derived
// memo/effect dep on the loading window).
const EMPTY_BUILDINGS = Object.freeze([]);

export default function useSettlementWeave({
    campaignName, mapData, setMapData,
    isLocalhost, localCharacterName, onEnterBuilding,
}) {
    // ── Board lanes + resolved story index over building rows ──
    const storyData = usePoiStoryData(campaignName);
    const buildings = mapData?.buildings || EMPTY_BUILDINGS;
    const buildingStory = useMemo(
        () => buildPoiStory(buildings, storyData.lanes),
        [buildings, storyData.lanes],
    );

    // ── Building popover (read-only, every origin) ──
    // Id-keyed so the row resolves LIVE (a GM edit under an open card
    // re-renders it; a deleted building renders null).
    const [popoverBuildingId, setPopoverBuildingId] = useState(null);
    const popoverBuilding = popoverBuildingId
        ? (buildings.find((b) => b.id === popoverBuildingId) || null)
        : null;
    const popoverStory = popoverBuilding
        ? (buildingStory.byPoi.get(popoverBuilding.id) || null)
        : null;
    const openPopover = useCallback((building) => setPopoverBuildingId(building.id), []);
    const closePopover = useCallback(() => setPopoverBuildingId(null), []);

    // ── Notice strip (the hex showMapToast idiom — display only) ──
    const [notice, setNotice] = useState(null);
    const noticeTimerRef = useRef(null);
    const showNotice = useCallback((message, duration = 2500) => {
        clearTimeout(noticeTimerRef.current);
        setNotice(message);
        // notice auto-hide (display only, no game state)
        noticeTimerRef.current = setTimeout(() => setNotice(null), duration);
    }, []);
    useEffect(() => () => clearTimeout(noticeTimerRef.current), []);

    // ── Link options + validity probe (the hex stale-gate twins) ──
    const [indoorMaps, setIndoorMaps] = useState([]);
    const validLinkedRef = useRef(new Set());
    const [validLinkedBuildings, setValidLinkedBuildings] = useState(new Set());
    // Bumped by every maps-list SSE event so BOTH the picker list and the
    // probe refresh live — the ghost-Enter exit criterion's live leg.
    const [mapsListVersion, setMapsListVersion] = useState(0);

    useEffect(() => {
        let cancelled = false;
        mapsService.loadMaps(campaignName).then((result) => {
            if (cancelled) return;
            setIndoorMaps(result.maps.filter((m) => m.type === 'indoor').map((m) => m.name));
        }).catch((err) => console.error('[SettlementWeave] Failed to load indoor maps:', err));
        return () => { cancelled = true; };
    }, [campaignName, mapsListVersion]);

    useEffect(() => {
        const linked = [...new Set(buildings.filter((b) => b.linkedMap).map((b) => b.linkedMap))];
        if (linked.length === 0) {
            validLinkedRef.current = new Set();
            setValidLinkedBuildings(new Set());
            return undefined;
        }
        let cancelled = false;
        Promise.allSettled(
            linked.map((name) =>
                mapsService.mapExists(campaignName, name).then((exists) => (exists ? name : null)))
        ).then((results) => {
            if (cancelled) return;
            const valid = new Set(
                results.filter((r) => r.status === 'fulfilled' && r.value).map((r) => r.value));
            validLinkedRef.current = valid;
            setValidLinkedBuildings(valid);
        });
        return () => { cancelled = true; };
    }, [campaignName, buildings, mapsListVersion]);

    // ── The Enter law ──
    // A player may enter only while their OWN token touches the building
    // (the players row named localCharacterName); the GM is free.
    const ownTokenAdjacent = useCallback((building) => {
        const token = (mapData?.players || []).find((p) => p.name === localCharacterName);
        return !!token && isAdjacentToBuilding(token.gridX, token.gridY, building);
    }, [mapData?.players, localCharacterName]);

    const popoverEnterable = !!popoverBuilding
        && !!popoverBuilding.linkedMap
        && validLinkedBuildings.has(popoverBuilding.linkedMap)
        && (isLocalhost || ownTokenAdjacent(popoverBuilding));

    const enterCheckingRef = useRef(false);
    const handleEnterBuilding = useCallback((building) => {
        if (!building || !building.linkedMap || !onEnterBuilding) return;
        if (!validLinkedRef.current.has(building.linkedMap)) return;
        if (!isLocalhost && !ownTokenAdjacent(building)) return;
        if (enterCheckingRef.current) return;
        const linkedMap = building.linkedMap;
        enterCheckingRef.current = true;
        mapsService.loadMaps(campaignName)
            .then((result) => {
                // Existence mirrors the probe URL: mapsService.mapExists
                // resolves by toKebabCase(displayName) → the row's slug.
                const slug = mapsService.toKebabCase(linkedMap);
                const exists = (result.maps || []).some(
                    (m) => m.slug === slug || m.name === linkedMap);
                if (exists) {
                    onEnterBuilding(linkedMap);
                    return;
                }
                // Confirmed missing: retire the chip at once and self-heal
                // the row — GM only (a visitor's unlink is an editor delta
                // the server 403s), and a failed GET is never proof anyway.
                validLinkedRef.current.delete(linkedMap);
                setValidLinkedBuildings((prev) => {
                    const next = new Set(prev);
                    next.delete(linkedMap);
                    return next;
                });
                if (isLocalhost) {
                    setMapData((prev) => ({
                        ...prev,
                        buildings: (prev.buildings || []).map((b) => (
                            b.id === building.id ? { ...b, linkedMap: null } : b
                        )),
                    }));
                    showNotice(`Linked map "${linkedMap}" no longer exists — Enter link cleared.`, 4000);
                } else {
                    showNotice(`Linked map "${linkedMap}" is no longer available.`, 4000);
                }
            })
            .catch(() => {
                showNotice(`Could not verify linked map "${linkedMap}" — try again.`, 4000);
            })
            .finally(() => { enterCheckingRef.current = false; });
    }, [campaignName, isLocalhost, onEnterBuilding, ownTokenAdjacent, setMapData, showNotice]);

    // ── Bind editor (GM only — the inspector is the only door) ──
    const [bindBuildingId, setBindBuildingId] = useState(null);
    const bindBuilding = bindBuildingId
        ? (buildings.find((b) => b.id === bindBuildingId) || null)
        : null;
    const openBind = useCallback((buildingId) => {
        setPopoverBuildingId(null);
        setBindBuildingId(buildingId);
    }, []);
    const closeBind = useCallback(() => setBindBuildingId(null), []);
    const handleApplyBinding = useCallback((buildingId, draft) => {
        setMapData((prev) => ({
            ...prev,
            buildings: (prev.buildings || []).map((b) => (
                b.id === buildingId ? rowWithBindings(b, draft) : b
            )),
        }));
        setBindBuildingId(null);
    }, [setMapData]);

    // ── ONE funnel: the board's Subscriber routes every frame here ──
    const handleWeaveEvent = useCallback((event) => {
        storyData.handleLaneFrame(event);
        if (event && event.key === `maps-list-${campaignName}`) {
            setMapsListVersion((v) => v + 1);
        }
    }, [campaignName, storyData]);

    return {
        popoverBuilding, popoverStory, popoverEnterable,
        openPopover, closePopover,
        indoorMaps, validLinkedBuildings, handleEnterBuilding,
        bindBuilding, openBind, closeBind, handleApplyBinding,
        handleWeaveEvent, notice, showNotice,
    };
}
