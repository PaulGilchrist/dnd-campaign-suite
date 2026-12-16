// @maintained-by-ai 2026-12-16
// Settlement-map document loader (settlement-maps plan §3.3) — the lean twin
// of the hex loader: ONE whole-document state (settlement docs carry no
// derived render fields — the board renders straight off the document), the
// same persistence laws in their simplest honest form:
//
//   • load  — mapsService.loadMapData on (campaign, map); the stored bytes ARE
//     the dirty baseline, so a zero-edit open writes NOTHING (the indoor/hex
//     settled-compare law);
//   • adopt — the `map-data-<campaign>-<map>` SSE frame replaces the document
//     behind an equality guard (the one-connection Subscriber lane), and the
//     adopted bytes become the new baseline so an adopting tab never re-PUTs
//     the server's own truth. While a local edit is queued the local bytes win
//     (the flush publishes; the echo then converges) — Phase 1's editor lanes
//     keep this exact contract.
//   • save  — GM (localhost) only, 1s debounce, dirty-compared against the
//     baseline; a refused/failed PUT keeps the document queued and lights the
//     shared MapSaveStatus strip with its Retry chokepoint (the
//     bug-map-autosave-silent-write-loss law — a failure is never silent).
//     Visitors never write from this lane (the server 403s every editor delta;
//     the all-tab players[] token lane arrives in Phase 2 with its own writer).
//
// Authored timers = the permitted network/save-debounce category (AGENTS.md
// "No Game Timers") — they move no game state.
import { useState, useEffect, useRef, useCallback } from 'react';
import { isEqual } from 'lodash';
import useSSEEqualityGuard from '../../../hooks/runtime/useSSEEqualityGuard.js';
import * as mapsService from '../../../services/maps/mapsService.js';

const AUTOSAVE_DEBOUNCE_MS = 1000;

export default function useSettlementMapLoader({ campaignName, mapName, isLocalhost = true }) {
    const [mapData, setMapDataRaw] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [saveFailed, setSaveFailed] = useState(false);
    // Dirty baseline: the last document bytes this instance knows the server
    // holds (adopted on load/SSE, claimed on every successful flush).
    const lastSavedRef = useRef(null);
    // The document queued for the wire (null when settled) — the retry
    // chokepoint re-sends EXACTLY these bytes.
    const pendingSaveRef = useRef(null);
    const saveTimerRef = useRef(null);
    const inFlightRef = useRef(false);
    const unmountedRef = useRef(false);

    const setMapData = useSSEEqualityGuard(setMapDataRaw);

    // The persistence chokepoint: PUT the queued (or given) document, claim
    // the baseline on success, keep it queued + light the strip on failure.
    const flushSave = useCallback(async (dataToSave) => {
        const payload = dataToSave ?? pendingSaveRef.current;
        if (!payload || inFlightRef.current) return;
        inFlightRef.current = true;
        pendingSaveRef.current = payload;
        try {
            await mapsService.saveMapData(campaignName, mapName, payload);
            if (unmountedRef.current) return;
            lastSavedRef.current = payload;
            pendingSaveRef.current = null;
            setSaveFailed(false);
        } catch (_err) {
            // mapsService owns the ONE service line per failed leg; the strip
            // carries the visibility law and Retry re-runs THIS chokepoint.
            if (unmountedRef.current) return;
            setSaveFailed(true);
        } finally {
            inFlightRef.current = false;
        }
    }, [campaignName, mapName]);

    // Load effect — a (campaign, map) flip fully resets (the #798 remount law
    // rides Map.jsx's key={mapName}, this is the hook-level twin). The stored
    // bytes ride the GUARDED setter so the guard's ref tracks the baseline
    // (the server's echo of an unchanged document then skips cleanly).
    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setLoadError(null);
        mapsService.loadMapData(campaignName, mapName)
            .then((existing) => {
                if (cancelled || unmountedRef.current) return;
                lastSavedRef.current = existing;
                setMapData(existing);
                setLoading(false);
            })
            .catch((err) => {
                if (cancelled || unmountedRef.current) return;
                setLoadError(err.message || 'Failed to load map');
                setLoading(false);
            });
        return () => { cancelled = true; };
    }, [campaignName, mapName, setMapData]);

    // Persistence effect — every mapData change schedules ONE debounced GM
    // write; the dirty compare against the baseline keeps zero-edit opens and
    // SSE adoptions at zero PUTs.
    useEffect(() => {
        if (!mapData || !isLocalhost) return;
        if (isEqual(mapData, lastSavedRef.current)) return;
        pendingSaveRef.current = mapData;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            saveTimerRef.current = null;
            flushSave();
        }, AUTOSAVE_DEBOUNCE_MS);
        return () => {
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
        };
    }, [mapData, isLocalhost, flushSave]);

    useEffect(() => () => { unmountedRef.current = true; }, []);

    // SSE adoption (the Subscriber lane SettlementMap mounts): the frame's
    // document becomes state AND baseline — unless a local edit is queued, in
    // which case the local bytes win and this frame is skipped (its flush
    // publishes; the next echo converges).
    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.data) return;
        const expectedKey = `map-data-${campaignName}-${mapName}`;
        if (event.key !== expectedKey) return;
        if (pendingSaveRef.current) return;
        lastSavedRef.current = event.data;
        setMapData(event.data);
    }, [campaignName, mapName, setMapData]);

    return {
        mapData,
        setMapData,
        loading,
        loadError,
        saveFailed,
        flushSave,
        handleSSEEvent,
    };
}
