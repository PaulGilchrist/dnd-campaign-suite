import { useCallback, useState } from 'react';
import { startSavedEncounterFromMap } from '../../../services/encounters/startEncounterFromMap.js';
import { formatEncounterName } from '../../../services/encounters/encountersService.js';

// Placed-encounter marker actions (encounter-map-bindings Phase 1) — the hex
// menu's four rows + the two named-confirm tiers, hoisted out of HexMap's
// statement ceiling (the usePoiManagement precedent). Writes ride
// setPlacedEncounters (the map-doc whole-envelope lane — the loader carries
// the field through every PUT and the SSE sync adopts remote edits).
//
// Owner rulings 2026-12-28 pinned here:
//  • START rides the shared start engine (the EB Join-Encounter lane) and
//    NEVER consumes the placement — manual start is an override ("they spot
//    the campfire and choose to engage"); deletion stays explicit.
//  • DELETE removes the placement ROW only — the saved encounter survives
//    (map-side acts never destroy campaign assets).
//  • Reveal/Hide is the POI visibility law on the row's `visible` flag
//    (absent/false = hidden, the drop default).
export default function usePlacedEncounterActions({
    campaignName, characters, isLocalhost, placedEncounters, setPlacedEncounters, showMapToast,
}) {
    // { id } | null — the open marker menu (the POI menu's {id,col,row}
    // shape narrowed: the menu reads the LIVE row by id, so an SSE mutation
    // mid-open re-renders the rows honestly instead of a stale snapshot).
    const [placedMenuId, setPlacedMenuId] = useState(null);
    // { encounterId, title } | null — the staged confirm descriptors.
    const [pendingStart, setPendingStart] = useState(null);
    const [pendingDelete, setPendingDelete] = useState(null);

    const findEntry = useCallback(
        (entryId) => (placedEncounters || []).find((p) => p.id === entryId) || null,
        [placedEncounters],
    );

    const openPlacedMenu = useCallback((entryId) => {
        // GM-gated here (the single gate for the marker menu): placement is a
        // GM act, so a LAN visitor's right-click on a REVEALED marker arms
        // nothing — the row's state never mutates for a non-GM origin.
        if (!isLocalhost) return;
        if (!findEntry(entryId)) return;
        setPlacedMenuId(entryId);
    }, [isLocalhost, findEntry]);

    // The hex drop door's encounter branch (encounter-map-bindings): a
    // `encounter:<name>` chip appends the canonical placement row — HIDDEN by
    // default (the ambush-safe owner ruling 2026-12-28; the marker menu
    // reveals). Returns true when the payload WAS an encounter chip (handled,
    // or refused-empty exactly like an unknown POI type) so the host's drop
    // handler stops before its POI branch. Multiple placements may share a
    // hex (independent rows; the fire lane picks the highest chance).
    const handleEncounterDrop = useCallback((dragData, hex) => {
        if (!dragData.startsWith('encounter:')) return false;
        const encounterId = dragData.slice('encounter:'.length);
        if (!encounterId) return true;
        setPlacedEncounters((prev) => [...prev, {
            id: `place-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
            encounterId,
            col: hex.col,
            row: hex.row,
            repeat: false,
            visible: false,
        }]);
        return true;
    }, [setPlacedEncounters]);

    const closePlacedMenu = useCallback(() => setPlacedMenuId(null), []);

    const toggleRepeat = useCallback((entryId) => {
        setPlacedEncounters((prev) => prev.map((p) => (
            p.id === entryId ? { ...p, repeat: p.repeat !== true } : p
        )));
        setPlacedMenuId(null);
    }, [setPlacedEncounters]);

    const toggleVisible = useCallback((entryId) => {
        setPlacedEncounters((prev) => prev.map((p) => (
            p.id === entryId ? { ...p, visible: p.visible !== true } : p
        )));
        setPlacedMenuId(null);
    }, [setPlacedEncounters]);

    const requestStart = useCallback((entryId) => {
        const entry = findEntry(entryId);
        if (!entry) {
            console.error('[usePlacedEncounterActions] start refused — no placement with id', entryId);
            return;
        }
        setPendingStart({ encounterId: entry.encounterId, title: formatEncounterName(entry.encounterId) });
        setPlacedMenuId(null);
    }, [findEntry]);

    // The POI-popover door (Phase 2 wiring): the popover hands the RAW saved
    // encounter name — there is no placement row behind it — so the confirm
    // stages from the name directly. SAME pendingStart slot, SAME confirm
    // modal, SAME engine call as the marker-menu door (one start path, three
    // doors). The host retires the popover when it arms the confirm.
    const requestStartByName = useCallback((encounterName) => {
        if (typeof encounterName !== 'string' || encounterName === '') {
            console.error('[usePlacedEncounterActions] start refused — the popover handed no encounter name');
            return;
        }
        setPendingStart({ encounterId: encounterName, title: formatEncounterName(encounterName) });
    }, []);

    const confirmStart = useCallback(async () => {
        const pending = pendingStart;
        setPendingStart(null);
        if (!pending) return;
        try {
            const result = await startSavedEncounterFromMap({
                campaignName,
                encounterName: pending.encounterId,
                characters,
            });
            showMapToast(`"${result.title}" joined initiative`, 4000);
        } catch (err) {
            // The failing layer owns the one app line (single-layer logging
            // canon — the EB handleJoinEncounter precedent): the service
            // logged the roster refusal, the encounters lane logged the
            // network/404 line. The toast is this face's feedback, and the
            // placement is UNTOUCHED (start never consumes). An honest Error
            // carries the refusal copy — the indoor token-menu door's idiom
            // (owner ruling 2027-01-01: the unresolved-row refusal reads
            // honestly at EVERY map door, naming the row); anything else gets
            // the generic one. Refusals ride STICKY (backlog 2027-01-01: the
            // GM must acknowledge before it clears — the indoor door's
            // posture; the success leg above keeps the 4000ms auto-hide).
            showMapToast(err instanceof Error ? err.message : 'Failed to start encounter', 4000, { sticky: true });
        }
    }, [pendingStart, campaignName, characters, showMapToast]);

    const cancelStart = useCallback(() => setPendingStart(null), []);

    const requestDelete = useCallback((entryId) => {
        const entry = findEntry(entryId);
        if (!entry) {
            console.error('[usePlacedEncounterActions] delete refused — no placement with id', entryId);
            return;
        }
        setPendingDelete({ entryId: entry.id, title: formatEncounterName(entry.encounterId) });
        setPlacedMenuId(null);
    }, [findEntry]);

    const confirmDelete = useCallback(() => {
        const pending = pendingDelete;
        setPendingDelete(null);
        if (!pending) return;
        setPlacedEncounters((prev) => prev.filter((p) => p.id !== pending.entryId));
    }, [pendingDelete, setPlacedEncounters]);

    const cancelDelete = useCallback(() => setPendingDelete(null), []);

    // The LIVE row behind the open menu (the POI menu's live-row lookup: an
    // SSE mutation mid-open re-renders the rows honestly instead of a stale
    // snapshot; a row deleted under the menu resolves to null and the menu
    // component's own guard renders nothing).
    const placedMenuEntry = placedMenuId
        ? (placedEncounters || []).find((p) => p.id === placedMenuId) || null
        : null;

    return {
        placedMenuId, placedMenuEntry, openPlacedMenu, closePlacedMenu, handleEncounterDrop,
        pendingStart, requestStart, requestStartByName, confirmStart, cancelStart,
        pendingDelete, requestDelete, confirmDelete, cancelDelete,
        toggleRepeat, toggleVisible,
    };
}
