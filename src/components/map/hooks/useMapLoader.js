import { useState, useEffect, useRef, useCallback } from 'react';
import { isEqual } from 'lodash';
import * as mapsService from '../../../services/maps/mapsService';
import { buildMapLoadRejectedNotice, buildTokenEvictionNotice } from '../../../services/maps/mapLoadNotice';
import { isDeterministicSaveRejection, mapSaveFailureCopy } from '../../../services/maps/mapSaveFailure.js';
import { isWallRow } from '../../../services/maps/effectiveWalls.js';

const AUTOSAVE_DEBOUNCE_MS = 1000;

// Failed-write retry ladder (bug-map-autosave-silent-write-loss): the whole-doc
// autosave PUT used to be popped off the queue and CLAIMED as saved before the
// network settled, so a rejected save (dropped network, server restart, lock/
// 403) was never re-attempted — and the settled-compare mistook the unsaved
// document for a saved one while the board kept rendering the optimistic edit.
// A failure now keeps the document queued and retries it with a bounded
// backoff; past the cap the visible save-failure strip (and its Retry control)
// own the recovery, so an offline tab never floods the console with one
// service line per second. Authored timers = permitted network/save-debounce
// category (AGENTS.md "No Game Timers") — they move no game state.
const SAVE_RETRY_BASE_MS = 2000;
const SAVE_RETRY_MAX_DELAY_MS = 30000;
const SAVE_RETRY_MAX_ATTEMPTS = 6;

const retryDelayMs = (attempt) =>
    Math.min(SAVE_RETRY_BASE_MS * 2 ** (attempt - 1), SAVE_RETRY_MAX_DELAY_MS);

// Queue/in-flight key for one document's authoring target.
const docKey = (campaignName, mapName) => `${campaignName}\u0000${mapName}`;

// Drop undefined-valued keys so the payload byte-matches what the server
// stores and echoes back (JSON.stringify omits them). Without this, a fresh
// drop's `rotation: undefined` (useMapDrops.js:83) made the own-write SSE
// echo compare deep-UNEQUAL to the last-saved payload and slip past the
// dirty gate as a byte-identical replay PUT.
function jsonSafeEntry(entry) {
    const out = {};
    for (const [key, value] of Object.entries(entry)) {
        if (value !== undefined) out[key] = value;
    }
    return out;
}

function buildSavePayload(mapData, gridSize, placedItems) {
    return {
        ...mapData,
        gridSize,
        walls: Array.from(mapData.walls || []),
        placedItems: (placedItems || []).map(jsonSafeEntry),
    };
}

// Mount-time players-reconcile (backlog 2026-11-13 CF): drop doc `players`
// whose names miss the campaign roster. Filter logic unchanged — extracted so
// the eviction feedback stays under the load effect's complexity/max-depth
// caps: console.info lists the evicted names and the `notify` toast seam gets
// the count + reason. Returns null when nothing would be evicted (clean open,
// fully silent); otherwise the reconciled array.
function reconcilePlayersWithRoster(existingPlayers, characters, notify) {
    const charNames = new Set(characters.map(c => c.name));
    const reconciled = existingPlayers.filter(p => charNames.has(p.name));
    if (reconciled.length === existingPlayers.length) return null;
    const evictedNames = existingPlayers.filter(p => !charNames.has(p.name)).map(p => p.name);
    console.info('Indoor map editor evicted player tokens with no matching character:', evictedNames);
    if (notify) notify(buildTokenEvictionNotice(evictedNames.length));
    return reconciled;
}

// isWallRow skip (survival, not validation): a document poisoned before the
// server walls guard can carry foreign rows on disk; dropping them at the
// seam where the document enters client state keeps every consumer (2D walls,
// fog, lighting, 3D, save payload) clean — and the next real edit's save PUT
// removes the poison from disk (in-app recovery). Non-array shapes keep the
// old Set-constructor throw → loud rejected-load notice.
function wallSetFromDoc(rows) {
    const kept = Array.isArray(rows) ? rows.filter(isWallRow) : rows;
    return kept ? new Set(kept) : new Set();
}

function useMapLoader({ campaignName, characters, mapName, mapDisplayName, gridSize, setGridSize, isLocalhost = true, onLoadRejected, onTokensEvicted }) {
    const [mapData, setMapData] = useState(null);
    const [placedItems, setPlacedItems] = useState([]);
    const svgLoadInProgressRef = useRef(false);
    const loadedMapNameRef = useRef(null);
    const pendingSaveRef = useRef(null);
    const saveTimerRef = useRef(null);
    // Latest rejection-notice callback, read via ref so the load effect never
    // re-arms on callback identity (inline arrows from the caller would
    // re-trigger whole-document reloads).
    const onLoadRejectedRef = useRef(onLoadRejected);
    onLoadRejectedRef.current = onLoadRejected;
    // Token-eviction notice callback (backlog 2026-11-13 CF), read via ref so
    // an inline arrow from the caller never re-arms the load effect.
    const onTokensEvictedRef = useRef(onTokensEvicted);
    onTokensEvictedRef.current = onTokensEvicted;
    // Display name for the rejected-load notice (backlog
    // map-load-notice-slug-naming): the manager row's name the user clicked,
    // read via ref so a name-identity change never re-arms the load effect.
    // Falls back to the slug (undefined-safe) for POI-entered/corrupt maps.
    const mapDisplayNameRef = useRef(mapDisplayName);
    mapDisplayNameRef.current = mapDisplayName;
    // Dirty-tracking baseline: the last document bytes this instance is known
    // to have given the server (adopted on load, claimed on every flush). The
    // autosave effect compares each candidate payload against it and skips
    // zero-edit writes (mount re-save #800 + SSE-echo re-post churn).
    const lastSavedRef = useRef(null);
    // Documents currently on the wire, keyed by (campaign, map). Held apart
    // from pendingSaveRef so a mid-flight re-render never double-sends the
    // SAME document (that is what absorbs the own-write SSE echo landing
    // before the ack), while a different map's document — a map-switch or
    // unmount flush — is never blocked behind it.
    const inFlightRef = useRef(new Map());
    // Live (campaign, map) target, read by the settle handlers so a flush that
    // lands after a map switch never rewrites the new map's baseline.
    const targetRef = useRef({ campaignName, mapName });
    targetRef.current = { campaignName, mapName };
    // Consecutive failed flushes for the queued document (retry ladder above);
    // reset by every success and by every genuinely new edit.
    const saveRetryRef = useRef(0);
    const unmountedRef = useRef(false);
    // Latest flushSave, read through a ref so armQueuedFlush keeps a stable
    // identity (the same idiom as onLoadRejectedRef above).
    const flushSaveRef = useRef(null);
    // Visible unsaved-changes state (bug-map-autosave-silent-write-loss): the
    // board's only honest signal that the disk does NOT hold what it renders.
    const [saveFailed, setSaveFailed] = useState(false);
    // Strip copy for the failed leg (4xx server refusal naming the rejected
    // fields vs the generic transient copy) — see mapSaveFailure.js.
    const [saveFailureCopy, setSaveFailureCopy] = useState(null);
    // Ladder exhausted (backlog 2026-12-05 run BE): true once the final rung
    // fails and NO further automatic attempts will fire — the strip branches
    // its copy on this so the author knows a manual Retry is the only
    // remaining recovery path. Real state (not ref-only) because the strip
    // must re-render on it; cleared by every seam that restarts the ladder
    // (Retry click, new edit) and by every success.
    const [saveRetryExhausted, setSaveRetryExhausted] = useState(false);

    const clearSaveTimer = () => {
        if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = null;
        }
    };

    // Arms the save timer for whatever document is currently queued. Inert once
    // unmounted or with nothing pending, so the settle handlers below can hand
    // the lane back to the queue without a second branch each.
    const armQueuedFlush = useCallback((delay) => {
        clearSaveTimer();
        if (unmountedRef.current || !pendingSaveRef.current) return;
        saveTimerRef.current = setTimeout(() => flushSaveRef.current(), delay);
    }, []);

    // A rejected document stays queued (unless a newer edit already superseded
    // it — whole-doc PUTs are last-write-wins by design) and the lane shows the
    // shared plain-English failure strip until a flush succeeds. A deterministic
    // 4xx refusal (shape/whitelist 400, GM-guard 403) fails FAST: the same
    // bytes can never pass, so no ladder timer arms — the strip names the
    // server's refusal reason and the visible Retry control owns recovery
    // (one PUT per click, same fail-fast face on repeat refusal).
    const requeueFailedSave = useCallback((pending, error) => {
        if (!pendingSaveRef.current) pendingSaveRef.current = pending;
        saveRetryRef.current += 1;
        setSaveFailed(true);
        setSaveFailureCopy(mapSaveFailureCopy(error));
        if (isDeterministicSaveRejection(error)) return;
        const exhausted = saveRetryRef.current > SAVE_RETRY_MAX_ATTEMPTS;
        setSaveRetryExhausted(exhausted);
        if (exhausted) return;
        armQueuedFlush(retryDelayMs(saveRetryRef.current));
    }, [armQueuedFlush]);

    // options.keepalive routes the pending document through the unload-twin
    // PUT lane (pagehide only — see the flush effect below). options.force
    // skips the in-flight guard (unmount only). Every other caller
    // (pointer-up, map-switch, debounce) omits both.
    const flushSave = useCallback((options) => {
        // Read-only (network) clients never author the map document — flushSave
        // is the sole save chokepoint (autosave debounce + pointer-up/leave +
        // unmount flush all route here). Live in the repro a LAN player tab PUT
        // the whole document seconds after a GM fog reset, resurrecting fogged
        // cells (bug-player-clients-clobber-fog-reset). Players still RECEIVE every
        // change via SSE (useSSESync); they just never WRITE. The server route now
        // 403s indoor-map writes from non-localhost as defense-in-depth.
        if (!isLocalhost) {
            pendingSaveRef.current = null;
            clearSaveTimer();
            return;
        }
        clearSaveTimer();
        const pending = pendingSaveRef.current;
        const inFlight = !options?.force && pending
            && inFlightRef.current.get(docKey(pending.campaignName, pending.mapName));
        if (inFlight) {
            // This document is already on the wire for this (campaign, map).
            // A newer queued copy gets its own debounce; an identical one is
            // answered by the in-flight leg's settle handler.
            if (inFlight !== pending) armQueuedFlush(AUTOSAVE_DEBOUNCE_MS);
            return;
        }
        if (!pending) return;
        pendingSaveRef.current = null;
        if (options?.keepalive) {
            // The page is leaving: nothing on a dying tab awaits this PUT, so
            // there is no result to reconcile — claim the bytes and fire.
            lastSavedRef.current = pending.dataToSave;
            mapsService.saveMapDataKeepalive(pending.campaignName, pending.mapName, pending.dataToSave);
            return;
        }
        const key = docKey(pending.campaignName, pending.mapName);
        inFlightRef.current.set(key, pending);
        // The baseline moves ONLY once the server actually has the bytes:
        // claiming an unsaved document as saved is what let the settled-compare
        // read a lost write as a clean board (bug-map-autosave-silent-write-loss).
        mapsService.saveMapData(pending.campaignName, pending.mapName, pending.dataToSave)
            .then(() => {
                // A flush that lands after a map switch must not move the newly
                // loaded document's baseline (the target's own load seeds it).
                const target = targetRef.current;
                if (target.campaignName === pending.campaignName && target.mapName === pending.mapName) {
                    lastSavedRef.current = pending.dataToSave;
                }
                saveRetryRef.current = 0;
                setSaveFailed(false);
                setSaveFailureCopy(null);
                setSaveRetryExhausted(false);
            })
            // Silent by design: mapsService owns the ONE console line per failed
            // leg ("Error saving map data:") — planner dedupe law (7e7e872ac /
            // 0ed1f5bb8). The old second line here made every lost save two red.
            .catch(error => requeueFailedSave(pending, error))
            .finally(() => {
                inFlightRef.current.delete(key);
                if (saveRetryRef.current === 0) armQueuedFlush(AUTOSAVE_DEBOUNCE_MS);
            });
    }, [isLocalhost, armQueuedFlush, requeueFailedSave]);
    flushSaveRef.current = flushSave;

    // The failure strip's Retry control: clears the backoff cap and pushes the
    // queued document out immediately (no-ops on a clean board). The exhausted
    // flag clears with the cap so the strip drops the stopped-retries copy the
    // moment a fresh ladder starts (backlog 2026-12-05 run BE).
    const retrySave = useCallback(() => {
        saveRetryRef.current = 0;
        setSaveRetryExhausted(false);
        flushSave();
    }, [flushSave]);

    // bug-two-gm-tabs-map-doc-edit-silently-reverted: a foreign full-document
    // snapshot adopted on the map-data SSE echo wholesale-REPLACED `players`,
    // so a drag still sitting inside the 1s autosave debounce was stomped —
    // the board snapped the token back and the tab's next flush replayed the
    // winner's bytes (edit silently lost, zero feedback). The whole-doc lane
    // stays last-write-wins by design (see requeueFailedSave), but on ADOPTION
    // locally-modified tokens are re-applied by token id: tokens whose live
    // rows differ from the last-saved baseline (moved/added) win over the
    // snapshot's rows, locally-deleted tokens are never resurrected, and
    // untouched tokens adopt the snapshot version — disjoint two-tab edits
    // then both reach the next flush. The baseline lives here with the save
    // lane, so the merge is owned by this hook and useSSESync just routes
    // present `players` snapshots through it.
    const mergeUnflushedPlayers = useCallback((snapshotPlayers, localPlayers) => {
        const baselinePlayers = lastSavedRef.current?.players;
        if (!Array.isArray(snapshotPlayers) || !Array.isArray(localPlayers)
            || !Array.isArray(baselinePlayers)) {
            return snapshotPlayers;
        }
        // Clean board (no unflushed token edits): pure snapshot replace, the
        // pre-fix bytes for the echo-suppression and adopt paths.
        if (isEqual(localPlayers, baselinePlayers)) return snapshotPlayers;
        const localById = new Map(localPlayers.map(p => [p.id, p]));
        const baselineById = new Map(baselinePlayers.map(p => [p.id, p]));
        const merged = [];
        for (const token of snapshotPlayers) {
            const local = localById.get(token.id);
            if (local === undefined) {
                // Absent locally: a local DELETE (row was in the baseline) must
                // not be resurrected by the snapshot; a foreign add lands.
                if (!baselineById.has(token.id)) merged.push(token);
                continue;
            }
            const base = baselineById.get(token.id);
            merged.push(base && isEqual(local, base) ? token : local);
        }
        // Local ADDITIONS the snapshot never saw land on top.
        const snapshotIds = new Set(snapshotPlayers.map(t => t.id));
        for (const [id, local] of localById) {
            if (!snapshotIds.has(id) && !baselineById.has(id)) merged.push(local);
        }
        return merged;
    }, []);

    useEffect(() => {
        if (loadedMapNameRef.current === mapName) return;
        loadedMapNameRef.current = mapName;
        svgLoadInProgressRef.current = true;

        const loadMap = async () => {
            let loadRejected = false;
            try {
                const existing = await mapsService.loadMapData(campaignName, mapName);
                if (existing) {
                    const walls = wallSetFromDoc(existing.walls);
                    const loadedData = { ...existing, walls, revealed: existing.revealed || [] };
                    // Canonical read, no fallback (no-legacy law): EVERY creation
                    // path stamps gridSize (server create builders clamp/default
                    // it, the client fresh lane stamps the prop) and the PUT
                    // erasure guard 400s its omission, so a loaded doc always
                    // carries it — census 2026-12-14: 31/31 disk docs numeric.
                    const loadedGridSize = existing.gridSize;
                    const loadedPlacedItems = existing.placedItems || [];
                    setMapData(loadedData);
                    setGridSize(loadedGridSize);
                    setPlacedItems(loadedPlacedItems);
                    // The loaded document IS the server's bytes — seed the dirty
                    // baseline so the autosave effect sees a zero-edit open as clean.
                    lastSavedRef.current = buildSavePayload(loadedData, loadedGridSize, loadedPlacedItems);

                    // The players-reconcile is a PLAYERS-LANE operation: indoor
                    // AND settlement docs always carry `players` (creation
                    // stamps it; the server write seam refuses non-array
                    // shapes), but OUTDOOR docs never do — this loader stays
                    // mounted for the delegated boards (Map.jsx's DelegatedBoard
                    // pattern), so the reconcile SCOPES to docs that HAVE the
                    // lane (a players-less outdoor doc has nothing to reconcile)
                    // instead of tolerating a second "no players" shape inside
                    // it. Regression 1ff0a8a57 removed the bare `|| []` and
                    // blanked every outdoor open post-hydration; the scope
                    // guard is the kind-honest form of that guard.
                    if (characters && characters.length > 0 && Array.isArray(loadedData.players)) {
                        // Eviction feedback (backlog 2026-11-13 CF): filter
                        // behavior untouched — the reconciled array still
                        // autosaves via the normal dirty lane; the helper now
                        // also emits the toast (count + reason) and the
                        // console.info of the evicted names.
                        // Canonical players read (no-legacy law, the gridSize
                        // precedent above): every indoor creation path stamps
                        // `players` and the server write seam refuses non-array
                        // shapes, so a loaded indoor doc always carries the
                        // array.
                        const reconciled = reconcilePlayersWithRoster(
                            loadedData.players, characters, onTokensEvictedRef.current);
                        if (reconciled) {
                            setMapData(prev => ({ ...prev, players: reconciled }));
                        }
                    }
                    return;
                }
            } catch (err) {
                // No-silent-fallback law (fix#337S #798): fall through to empty-map
                // creation, but LOUD — swallowed load errors were invisible before.
                console.error('Failed to load map data (falling through to fresh map):', err);
                loadRejected = true;
            }

            const newData = { players: [], walls: new Set() };
            setMapData(newData);
            setPlacedItems([]);
            if (loadRejected) {
                // A REJECTED load must never auto-persist (bug-hex-poi-enter-
                // deleted-map-phantom-resurrect): entering a stale POI link used
                // to mount this blank document and the open-time save PUT the
                // deleted file back as a nameless/typeless ghost. Render the
                // empty grid, seed the dirty baseline with the exact payload the
                // autosave effect would emit so a zero-edit open writes NOTHING,
                // and let the first real edit persist via the normal debounced
                // lane (user intent re-creates the document on purpose).
                lastSavedRef.current = buildSavePayload(newData, gridSize, []);
                // No-silent-fallback law, USER-facing half (backlog
                // map-fresh-fallback-silent): the console.error above is loud
                // for developers; the user gets a named notice so a dead map
                // never reads as a silently-blank editor. Only this REJECTED
                // lane fires — the falsy-resolve create lane below stays
                // silent.
                if (onLoadRejectedRef.current) {
                    onLoadRejectedRef.current(buildMapLoadRejectedNotice(mapDisplayNameRef.current || mapName));
                }
            } else if (isLocalhost) {
                // A falsy resolve is the legacy "no document yet" create lane
                // (every real create flow POSTs the file first, so its load
                // resolves with bytes). Persist it once — baseline seeded with
                // the SAME builder so the mount re-check compares clean instead
                // of re-PUTting a Set-vs-array-mismatched twin document.
                const dataToSave = buildSavePayload(newData, gridSize, []);
                lastSavedRef.current = dataToSave;
                // A failed create loses the document outright, so it re-queues
                // into the retry ladder + visible strip instead of a second
                // console line (mapsService owns the one service line).
                mapsService.saveMapData(campaignName, mapName, dataToSave)
                    .catch(error => requeueFailedSave({ campaignName, mapName, dataToSave }, error));
            }
            // Read-only (network) clients render the empty grid locally but must
            // not create/overwrite the document (that authorship belongs to the
            // GM). See bug-player-clients-clobber-fog-reset.
        };

        loadMap().finally(() => { svgLoadInProgressRef.current = false; });
    }, [campaignName, characters, mapName, gridSize]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const pending = pendingSaveRef.current;
        if (pending && (pending.mapName !== mapName || pending.campaignName !== campaignName)) {
            flushSave();
        }
        if (!mapData) return;
        if (svgLoadInProgressRef.current) return;
        const dataToSave = buildSavePayload(mapData, gridSize, placedItems);
        // A document already queued OR already on the wire for this
        // (campaign, map) needs no second copy: the in-flight leg is what
        // absorbs the own-write SSE echo landing before the PUT's ack, which
        // would otherwise arm a byte-identical replay PUT.
        const scheduled = pendingSaveRef.current || inFlightRef.current.get(docKey(campaignName, mapName));
        if (scheduled && scheduled.mapName === mapName && scheduled.campaignName === campaignName
            && isEqual(scheduled.dataToSave, dataToSave)) {
            return; // identical document already scheduled (e.g. SSE echo of own
                    // write re-set state) — let the existing debounce fire once
        }
        if (isEqual(dataToSave, lastSavedRef.current)) {
            // Zero-edit state churn (fresh load, echo, undone stroke): nothing
            // is dirtied against the server — drop any stale queue, write
            // nothing (backlog 2026-10-26: mount + echo emitted 2 no-op PUTs).
            pendingSaveRef.current = null;
            clearSaveTimer();
            return;
        }
        pendingSaveRef.current = { campaignName, mapName, dataToSave };
        // A genuinely new document restarts the retry ladder (the stroke is
        // also the author's own retry intent).
        saveRetryRef.current = 0;
        setSaveRetryExhausted(false);
        armQueuedFlush(AUTOSAVE_DEBOUNCE_MS);
    }, [mapData, campaignName, gridSize, placedItems, mapName, flushSave, armQueuedFlush]);

    // Unmount: flush the last document once (SPA navigation) and stop the
    // retry ladder — a timer must never fire into a dead editor. `force`
    // because there is no later seam: the newest bytes must reach the server
    // even if an earlier flush of the same document is still on the wire.
    useEffect(() => () => {
        unmountedRef.current = true;
        flushSave({ force: true });
        clearSaveTimer();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Hard-reload/tab-close safety net (backlog 2026-11-24 QE): the only
    // flush points were pointer-up, SPA unmount and the 1s debounce, so a
    // reload mid-stroke (pointer DOWN, moves already committed to state) or
    // inside the debounce window silently dropped the pending document
    // (witnessed: DOM 15 walls → reload → disk 12). `pagehide` is the last
    // event guaranteed before navigation; the keepalive PUT (mirrors the
    // TV-beacon releaseTvPresenceKeepalive idiom) rides it past the unload.
    // Zero traffic when clean: pointer-up/debounce flushes consume
    // pendingSaveRef, so a quiet mount + reload finds nothing pending and
    // PUTs nothing (and this flush's own consume/move-baseline keeps it
    // idempotent with the other lanes). bfcache resume is unreachable here
    // (live EventSource disqualifies the page — QA law), so no pageshow
    // re-announce twin is needed: a back-nav is always a fresh boot + load.
    useEffect(() => {
        const flushOnPageHide = () => flushSave({ keepalive: true });
        window.addEventListener('pagehide', flushOnPageHide);
        return () => window.removeEventListener('pagehide', flushOnPageHide);
    }, [flushSave]);

    return {
        mapData, setMapData, placedItems, setPlacedItems,
        loadInProgressRef: svgLoadInProgressRef, flushSave, saveFailed, saveFailureCopy, saveRetryExhausted, retrySave,
        mergeUnflushedPlayers,
    };
}

export default useMapLoader;
