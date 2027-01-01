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
//     the server's own truth. While a local save is queued the local bytes win
//     (the flush publishes; the echo then converges). Players ride the shipped
//     indoor unflushed-merge law (mergePlayerTokens): a snapshot must not stomp
//     a token this tab moved but has not yet flushed;
//   • save  — GM (localhost) whole-doc lane: 1s debounce, dirty-compared
//     against the baseline; the pending document also rides the unmount +
//     pagehide keepalive flushes below, so a mid-debounce reload or SPA
//     navigation never drops it; a refused/failed PUT keeps the document
//     queued and lights the shared MapSaveStatus strip with its Retry
//     chokepoint (the bug-map-autosave-silent-write-loss law — a failure is
//     never silent);
//   • players[] — the ALL-TAB token lane (ruling 8, plan §9.2 #5): ONE entry
//     point, `updatePlayers`. GM token edits dirty the document and ride the
//     whole-doc lane above; visitors get a NARROW players-only flush whose body
//     is {...baseline, players} — the baseline supplies the editor bytes, so
//     the PUT delta is players-only by construction and settlementEditorDelta
//     passes. A refused narrow flush (the server's editor bytes moved while it
//     was queued — a GM save landed behind the adoption skip) REBASES onto the
//     stashed newest frame and replays; no stash means the honest strip.
//
// Authored timers = the permitted network/save-debounce category (AGENTS.md
// "No Game Timers") — they move no game state.
import { useState, useEffect, useRef, useCallback } from 'react';
import { isEqual } from 'lodash';
import useSSEEqualityGuard from '../../../hooks/runtime/useSSEEqualityGuard.js';
import * as mapsService from '../../../services/maps/mapsService.js';
import { mergePlayerTokens } from '../../../services/maps/settlementAuthoring.js';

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
    // Live document mirror for the seams that read current state outside a
    // render (the adoption merge's prev-players read). Idempotent writes —
    // safe under updater re-invocation.
    const mapDataRef = useRef(null);
    // The narrow players[] lane (visitors): the queued players array, its
    // debounce timer, and its in-flight flag — held apart from the whole-doc
    // refs so the two lanes never share a queue.
    const playerQueueRef = useRef(null);
    const playersTimerRef = useRef(null);
    const playersInFlightRef = useRef(false);
    // The newest map-data frame that landed WHILE a save was queued (adoption
    // skipped): the stale-copy rebase law needs the server's newest truth on
    // hand when a queued flush comes back refused.
    const latestFrameRef = useRef(null);

    const setMapDataGuarded = useSSEEqualityGuard(setMapDataRaw);
    const setMapData = useCallback((next) => {
        setMapDataGuarded((prev) => {
            const value = typeof next === 'function' ? next(prev) : next;
            mapDataRef.current = value;
            return value;
        });
    }, [setMapDataGuarded]);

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

    // ── The narrow players[] lane ────────────────────────────────────────────

    const flushPlayersRef = useRef(null);

    const armPlayersFlush = useCallback((players) => {
        playerQueueRef.current = players;
        if (playersTimerRef.current) clearTimeout(playersTimerRef.current);
        playersTimerRef.current = setTimeout(() => {
            playersTimerRef.current = null;
            flushPlayersRef.current();
        }, AUTOSAVE_DEBOUNCE_MS);
    }, []);

    // Adopt one server frame: players ride the unflushed-merge law (a token
    // this tab moved but has not flushed survives the snapshot), the frame's
    // bytes become the baseline. On a visitor tab a merge that keeps local
    // tokens AHEAD of the frame arms the narrow lane — the owed PUT's delta
    // is players-only by construction (baseline + live players).
    const adoptFrame = useCallback((frame) => {
        const merged = {
            ...frame,
            players: mergePlayerTokens(
                frame.players, mapDataRef.current?.players, lastSavedRef.current?.players,
            ),
        };
        lastSavedRef.current = frame;
        setMapData(merged);
        if (!isLocalhost && !isEqual(merged.players, frame.players)) {
            armPlayersFlush(merged.players);
        }
    }, [isLocalhost, setMapData, armPlayersFlush]);

    const flushPlayers = useCallback(async () => {
        const players = playerQueueRef.current;
        if (!players || playersInFlightRef.current || !lastSavedRef.current) return;
        playersInFlightRef.current = true;
        const body = { ...lastSavedRef.current, players };
        try {
            await mapsService.saveMapData(campaignName, mapName, body);
            if (unmountedRef.current) return;
            lastSavedRef.current = body;
            playerQueueRef.current = null;
            setSaveFailed(false);
        } catch (_err) {
            if (unmountedRef.current) return;
            // Stale-copy law: the server's editor bytes moved while this flush
            // was queued or in flight (a GM save landed; its frame was stashed,
            // adoption skipped behind the pending lane). Rebase onto the
            // stashed frame — a visitor owns no editor edits, so adopting its
            // bytes is lossless — and the merge law replays the live players
            // one debounce later. No stash: honest strip; Retry re-runs THIS
            // chokepoint (the merge law keeps re-arming while tokens stay ahead).
            const frame = latestFrameRef.current;
            if (frame) {
                latestFrameRef.current = null;
                adoptFrame(frame);
            } else {
                setSaveFailed(true);
            }
        } finally {
            playersInFlightRef.current = false;
        }
    }, [campaignName, mapName, adoptFrame]);
    flushPlayersRef.current = flushPlayers;

    // The players[] write seam (plan §9.2 #5): ONE entry point every origin
    // calls; the loader picks the lane. GM edits ride the whole-doc debounce
    // (the dirty compare below sees the players delta); visitors arm the narrow
    // flush — the document update renders the move immediately either way.
    const updatePlayers = useCallback((nextPlayers) => {
        setMapData((prev) => (prev ? { ...prev, players: nextPlayers } : prev));
        if (!isLocalhost) armPlayersFlush(nextPlayers);
    }, [isLocalhost, setMapData, armPlayersFlush]);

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
    // SSE adoptions at zero PUTs. Visitors never write from this lane (the
    // narrow players lane above is theirs).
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

    useEffect(() => () => {
        unmountedRef.current = true;
        if (playersTimerRef.current) clearTimeout(playersTimerRef.current);
    }, []);

    // Unload laws (the hex QE twin, bug-hex-map-unload-drops-pending-autosave,
    // commit 31192a3d3): a QUEUED write must survive SPA navigation (unmount)
    // AND tab close (pagehide) on BOTH lanes — the GM whole-doc lane
    // (pendingSaveRef) and the visitor narrow players[] lane (playerQueueRef).
    // A GM who edits a token altitude or a building and reloads/navigates
    // inside the 1s debounce keeps the edit; a visitor who moves a token
    // likewise. Each GM flush consumes the pending doc (a re-fired pagehide
    // never re-PUTs) and skips while a whole-doc flush is already on the wire
    // (one edit never lands two competing saves). The lanes stay apart: a GM
    // unload never touches the narrow queue and vice versa.
    const unloadFlushRef = useRef(null);
    unloadFlushRef.current = () => {
        if (!isLocalhost) {
            // Visitor narrow players[] lane: the owed {...baseline, players} PUT.
            if (playerQueueRef.current && lastSavedRef.current) {
                void mapsService.saveMapData(campaignName, mapName,
                    { ...lastSavedRef.current, players: playerQueueRef.current });
            }
            return;
        }
        // GM whole-doc lane: flush the pending document through the normal lane
        // (SPA navigation does not kill the request).
        const pending = pendingSaveRef.current;
        if (pending && !inFlightRef.current) {
            pendingSaveRef.current = null;
            void mapsService.saveMapData(campaignName, mapName, pending);
        }
    };
    useEffect(() => () => { unloadFlushRef.current(); }, []);

    const pageHideFlushRef = useRef(null);
    pageHideFlushRef.current = () => {
        if (!isLocalhost) {
            // Visitor narrow players[] lane: keepalive the owed PUT.
            if (playerQueueRef.current && lastSavedRef.current) {
                mapsService.saveMapDataKeepalive(campaignName, mapName,
                    { ...lastSavedRef.current, players: playerQueueRef.current });
            }
            return;
        }
        // GM whole-doc lane: keepalive the pending document through the SAME
        // saveMapDataKeepalive seam so it survives the unload.
        const pending = pendingSaveRef.current;
        if (pending && !inFlightRef.current) {
            pendingSaveRef.current = null;
            mapsService.saveMapDataKeepalive(campaignName, mapName, pending);
        }
    };
    useEffect(() => {
        const onPageHide = () => pageHideFlushRef.current();
        window.addEventListener('pagehide', onPageHide);
        return () => window.removeEventListener('pagehide', onPageHide);
    }, []);

    // SSE adoption (the Subscriber lane SettlementMap mounts): every frame is
    // STASHED first (the rebase law needs the newest server truth), then — if
    // no save is queued on either lane — adopted with the players merge law.
    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.data) return;
        const expectedKey = `map-data-${campaignName}-${mapName}`;
        if (event.key !== expectedKey) return;
        latestFrameRef.current = event.data;
        if (pendingSaveRef.current || playerQueueRef.current) return;
        latestFrameRef.current = null;
        adoptFrame(event.data);
    }, [campaignName, mapName, adoptFrame]);

    return {
        mapData,
        setMapData,
        updatePlayers,
        loading,
        loadError,
        saveFailed,
        flushSave,
        flushPlayers,
        handleSSEEvent,
    };
}
