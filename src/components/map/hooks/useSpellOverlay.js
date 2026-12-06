import { useState, useCallback, useEffect, useRef } from 'react';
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
// `newOverlays?.length` gates own them.
const parseOverlayEvent = (data) => {
    const { action, overlays, overlayId } = data || {};
    return { action, overlayId, newOverlays: Array.isArray(overlays) ? skipNullRows(overlays, 'SSE') : overlays };
};

function useSpellOverlay(campaignName, _mapName, { onWriteRejected } = {}) {
    const [overlays, setOverlays] = useState([]);
    const setOverlaysG = useSSEEqualityGuard(setOverlays);
    const [pendingOverlay, setPendingOverlay] = useState(null);
    const debounceTimerRef = useRef(null);
    const pendingRef = useRef(null);
    const campaignRef = useRef(campaignName);
    campaignRef.current = campaignName;
    // Mirror of current overlays so the destructive-lane confirms can name the
    // count/shape at click time without re-binding the useCallbacks.
    const overlaysRef = useRef(overlays);
    overlaysRef.current = overlays;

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
    // pinned law keeps optimistic rows there (useSpellOverlay.test.js
    // "logs and keeps optimistic state when the transport fails").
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
    const addOverlay = useCallback((overlay) => {
        setOverlays(prev => [...prev, overlay]);
        sendAction('add', { overlays: [overlay] }).then(refusal => {
            if (!refusal) return;
            setOverlays(prev => prev.filter(o => o.id !== overlay.id));
            onWriteRejected?.(refusal);
        });
    }, [sendAction, onWriteRejected]);

    const updateOverlay = useCallback((overlay) => {
        setOverlays(prev => prev.map(o => o.id === overlay.id ? overlay : o));
        pendingRef.current = overlay;
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = setTimeout(() => {
            pendingRef.current = null;
            sendAction('update', { overlays: [overlay] });
        }, UPDATE_DEBOUNCE_MS);
    }, [sendAction]);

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
        setOverlays(prev => prev.map(o => o.id === overlay.id ? overlay : o));
        if (debounceTimerRef.current) {
            clearTimeout(debounceTimerRef.current);
            debounceTimerRef.current = null;
        }
        pendingRef.current = null;
        sendAction('update', { overlays: [overlay] });
    }, [sendAction]);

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
        // Count read at arm time; the count-noun gate (cosmetic, backlog
        // 2026-10-30) lives in the modal copy: 1 overlay reads "1 spell
        // overlay", never "1 spell overlays".
        requestDelete({
            kind: 'clear',
            count: overlaysRef.current.length,
            confirm: () => {
                setOverlays([]);
                sendAction('clear');
            },
        });
    }, [requestDelete, sendAction]);

    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.key || !event.key.startsWith(SSE_EVENT_KEY_PREFIX)) return;
        if (event.key !== `${SSE_EVENT_KEY_PREFIX}${campaignName}`) return;

        const { action, newOverlays, overlayId } = parseOverlayEvent(event.data);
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
                setOverlaysG([]);
                break;
            default:
                break;
           }
        }, [campaignName, setOverlaysG]);

    return {
        overlays,
        pendingOverlay,
        setPendingOverlay,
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
