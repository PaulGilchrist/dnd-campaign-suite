import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import useSSEEqualityGuard from '../../../hooks/runtime/useSSEEqualityGuard.js';
import useDeleteRequest from '../../common/useDeleteRequest.js';
import { fetchSpellOverlays } from '../../../services/maps/spellOverlayService.js';
import { SHAPE_LABELS } from '../../../models/SpellOverlay.js';

/**
 * WARNING: SSE re-render loop risk
 * All setters in handleSSEEvent must use equality guards to prevent loops when
 * an echoed-back event triggers the same handler.  See useSSEEqualityGuard.
 */
const SSE_EVENT_KEY_PREFIX = 'spell-overlay-';
const UPDATE_DEBOUNCE_MS = 150;

// Named-confirm label for a placed overlay (shared-collab board ruling,
// 2026-10-30): destructive lanes name what they destroy — the house pattern
// of usePlacedItems.handleDeleteItem. Unknown ids get the honest generic
// fallback rather than skipping the confirm.
const overlayConfirmLabel = (overlay) =>
    (overlay && (SHAPE_LABELS[overlay.shape] || overlay.shape)) || 'spell';

// Legacy pre-guard disk docs can carry null/undefined rows. They deref `.id`
// inside every merge lane below — BEFORE SpellOverlayRenderer's isValidOverlay
// skip can fire — and the render-phase throw takes the whole map view to the
// ErrorBoundary (bug-overlay-viewer-null-row-crashes-map-view). Drop them here
// with an honest skip log; non-null junk rows/strings stay verbatim in state —
// the renderer and Controls own their fail-soft skip (pinned by the verbatim-
// adoption test in useSpellOverlay.test.js).
const skipNullRows = (rows, lane) => {
    const safe = rows.filter(row => row != null);
    if (safe.length !== rows.length) {
        console.error(`useSpellOverlay: skipping ${rows.length - safe.length} null overlay row(s) (${lane})`);
    }
    return safe;
};

// Unpack an SSE payload once, null-guarding shared rows before any lane
// derefs .id. Non-array payloads pass through — the lanes' own
// `newOverlays?.length` gates own nullish ones; a non-empty STRING payload
// would reach `.filter` and throw, but that face is unreachable in practice:
// the server 400s non-array payloads before broadcast (spell-overlay.js's
// overlayPayloadError add/update law).
const parseOverlayEvent = (data) => {
    const { action, overlays, overlayId, mapName } = data || {};
    return { action, overlayId, mapName, newOverlays: Array.isArray(overlays) ? skipNullRows(overlays, 'SSE') : overlays };
};

function useSpellOverlay(campaignName, mapName, { onWriteRejected } = {}) {
    const [overlays, setOverlays] = useState([]);
    const setOverlaysG = useSSEEqualityGuard(setOverlays);
    const debounceTimerRef = useRef(null);
    const pendingRef = useRef(null);
    const campaignRef = useRef(campaignName);
    campaignRef.current = campaignName;
    // Per-active-map scope law (owner ruling 2026-12-06, run BH): the
    // transport is campaign-wide, but every row carries the slug of the
    // board it was placed on and this board's view is the rows stamped with
    // ITS mapName. The ref keeps the write lanes stable across map switches.
    const mapRef = useRef(mapName);
    mapRef.current = mapName;
    const withMap = useCallback((overlay) => ({ ...overlay, mapName: mapRef.current }), []);

    const visibleOverlays = useMemo(
        () => (mapName ? overlays.filter(o => o.mapName === mapName) : []),
        [overlays, mapName],
    );
    // Mirror of this board's overlays so the destructive-lane confirms can
    // name the count/shape at click time without re-binding the useCallbacks
    // — and so Clear All arms with the count the panel actually shows.
    const overlaysRef = useRef(visibleOverlays);
    overlaysRef.current = visibleOverlays;

    useEffect(() => {
        if (!campaignName) return;
        let cancelled = false;
        (async () => {
            const loaded = skipNullRows(await fetchSpellOverlays(campaignName), 'load');
            if (loaded.length && !cancelled) {
                setOverlays(prev => {
                    const existingIds = new Set(prev.map(o => o.id));
                    const unique = loaded.filter(n => !existingIds.has(n.id));
                    return unique.length ? [...prev, ...unique] : prev;
                });
            }
        })();
        return () => { cancelled = true; };
    }, [campaignName]);

    // Returns the server's plain-English refusal copy when the write was
    // NAMED-refused (a non-OK response — the server fail-closes, persists
    // nothing, and publishes no SSE frame, so the writer's optimistic row
    // is a ghost only it ever saw), or null when accepted. Transport
    // failure stays null: whether the request landed is unknown, and the
    // pinned law keeps optimistic rows there (useSpellOverlay.refusal-rollback
    // .test.js "keeps the row and shows no notice on transport failure
    // (pinned keep-optimistic law)").
    const sendAction = useCallback(async (action, data = {}) => {
        try {
            const res = await fetch(`/spell-overlay?campaign=${encodeURIComponent(campaignName)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action, ...data }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                const refusal = (typeof body?.error === 'string' && body.error)
                    || `Spell overlay ${action} refused (${res.status}) — nothing was saved.`;
                console.error(`Spell overlay ${action} refused (${res.status}):`, refusal);
                return refusal;
            }
            return null;
        } catch (err) {
            console.error('Spell overlay API error:', err);
            return null;
        }
    }, [campaignName]);

    // Named-refusal rollback (bug-overlay-falsy-param-placement-silent-ghost):
    // a refused add used to leave its optimistic row in local store forever —
    // never rendered, never in the panel count, zero visible feedback. The
    // fail-fast-4xx posture every other write lane carries: roll the ghost
    // back by id and surface the server's own copy on the shared map-notice
    // toast (Map.jsx wires showMapNotice as onWriteRejected).
    // The placing client stamps the active map's slug (per-map scope law).
    const addOverlay = useCallback((overlay) => {
        const row = withMap(overlay);
        setOverlays(prev => [...prev, row]);
        sendAction('add', { overlays: [row] }).then(refusal => {
            if (!refusal) return;
            setOverlays(prev => prev.filter(o => o.id !== row.id));
            onWriteRejected?.(refusal);
        });
    }, [sendAction, onWriteRejected, withMap]);

    const updateOverlay = useCallback((overlay) => {
        const row = withMap(overlay);
        setOverlays(prev => prev.map(o => o.id === row.id ? row : o));
        pendingRef.current = row;
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
            pendingRef.current = null;
            sendAction('update', { overlays: [row] });
        }, UPDATE_DEBOUNCE_MS);
    }, [sendAction, withMap]);

    // Benign UI-category timer cleanup (fix#337S #914): a pending debounce must
    // never POST after unmount — clear the timer and drop the pending payload.
    useEffect(() => () => {
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        pendingRef.current = null;
    }, []);

    const updateOverlayImmediate = useCallback((overlay) => {
        const row = withMap(overlay);
        setOverlays(prev => prev.map(o => o.id === row.id ? row : o));
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        pendingRef.current = null;
        sendAction('update', { overlays: [row] });
    }, [sendAction, withMap]);

    // The board is a party-collab space (owner ruling 2026-10-30): every tab
    // may remove/clear, but both lanes are destructive to EVERYONE's overlays,
    // so each pays a named confirm (backlog 2026-11-01 BA: no longer a NATIVE
    // confirm — the request STAGES as a pendingDelete descriptor
    // { kind, label|count, confirm } and Map.jsx renders it through
    // SpellOverlayConfirmModal over the shared DeleteConfirmModal role=dialog
    // tier). Cancel is fully inert — the staged closure never runs, so no
    // local state write, no POST, SSE stays quiet. Accept fires it exactly once.
    const {
        pendingDelete: pendingOverlayAction,
        requestDelete,
        cancelDelete: cancelOverlayAction,
        confirmDelete: confirmOverlayAction,
    } = useDeleteRequest();

    const removeOverlay = useCallback((overlayId) => {
        const overlay = overlaysRef.current.find(o => o.id === overlayId);
        // Unknown ids still arm honestly with the generic fallback (house
        // pattern: usePlacedItems' 'placed item' label for miss-named tokens).
        requestDelete({
            kind: 'remove',
            label: overlayConfirmLabel(overlay),
            confirm: () => {
                setOverlays(prev => prev.filter(o => o.id !== overlayId));
                sendAction('remove', { overlayId });
            },
        });
    }, [requestDelete, sendAction]);

    const clearOverlays = useCallback(() => {
        // Count read at arm time from THIS board's view — Clear All is
        // board-scoped (owner ruling 2026-12-06): it clears only the active
        // map's rows, other maps' rows survive. The count-noun gate
        // (cosmetic, backlog 2026-10-30) lives in the modal copy: 1 overlay
        // reads "1 spell overlay", never "1 spell overlays".
        requestDelete({
            kind: 'clear',
            count: overlaysRef.current.length,
            confirm: () => {
                const clearedMap = mapRef.current;
                setOverlays(prev => prev.filter(o => o.mapName !== clearedMap));
                sendAction('clear', { mapName: clearedMap });
            },
        });
    }, [requestDelete, sendAction]);

    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.key || !event.key.startsWith(SSE_EVENT_KEY_PREFIX)) return;
        if (event.key !== `${SSE_EVENT_KEY_PREFIX}${campaignName}`) return;

        const { action, newOverlays, overlayId, mapName: eventMapName } = parseOverlayEvent(event.data);
        switch (action) {
            case 'add':
                if (newOverlays?.length) {
                    setOverlaysG(prev => {
                        const existingIds = new Set(prev.map(o => o.id));
                        const unique = newOverlays.filter(n => !existingIds.has(n.id));
                        return unique.length ? [...prev, ...unique] : prev;
                     });
                   }
                break;
            case 'update':
                if (newOverlays?.length) {
                    setOverlaysG(prev => prev.map(o => {
                        const replacement = newOverlays.find(n => n.id === o.id);
                        return replacement || o;
                     }));
                   }
                break;
            case 'remove':
                if (overlayId) {
                    setOverlaysG(prev => prev.filter(o => o.id !== overlayId));
                  }
                break;
            case 'clear':
                // Board-scoped clear (owner ruling 2026-12-06): the frame
                // names the map that was cleared, so other maps' rows stay.
                if (eventMapName) {
                    setOverlaysG(prev => prev.filter(o => o.mapName !== eventMapName));
                }
                break;
            default:
                break;
           }
        }, [campaignName, setOverlaysG]);

    return {
        // This board's view: campaign-wide store filtered to rows stamped
        // with the active map's slug (per-map scope law).
        overlays: visibleOverlays,
        addOverlay,
        updateOverlay,
        updateOverlayImmediate,
        removeOverlay,
        clearOverlays,
        pendingOverlayAction,
        cancelOverlayAction,
        confirmOverlayAction,
        handleSSEEvent,
    };
}

export default useSpellOverlay;
