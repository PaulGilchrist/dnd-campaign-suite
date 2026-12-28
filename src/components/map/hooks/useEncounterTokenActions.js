// Encounter-token actions (encounter-map-bindings Phase 3): Map.jsx sits at
// its complexity ceiling, so BOTH armed-token confirm lanes live here — the
// pending descriptors + handlers ride out of this hook and Map renders them
// through the hoisted EncounterTokenConfirmModals (the IndoorPoiBindModal
// precedent). The menu rows arrive as props (ItemContextMenu stays
// presentational).
//
// START (owner ruling 4): confirm → startSavedEncounterFromMap (the Phase 0
// shared engine — the WHOLE saved roster joins initiative, not just the
// clicked token) → success toast on the map-notice lane. Catch → toast the
// failure, NO console.error stacking (the failing layers below own their one
// app line — the EB handleJoinEncounter precedent). No auto-navigation
// (ruling 7): the GM stays on the map.
//
// SET DELETE (owner ruling 6): all-or-nothing. The confirm names the ACTUAL
// on-map count of rows carrying the stamp (never the saved roster count);
// confirm removes every stamped row in ONE setPlacedItems write. There is NO
// single-token delete for stamped tokens. The saved encounter record SURVIVES
// — map-side acts never destroy campaign assets.
import { useState } from 'react';
import { startSavedEncounterFromMap } from '../../../services/encounters/startEncounterFromMap.js';
import { formatEncounterName } from '../../../services/encounters/encountersService.js';
import { isEncounterArmed } from '../../../services/maps/encounterDeploy.js';

function useEncounterTokenActions({ campaignName, characters, placedItems, setPlacedItems, setSelectedItem, showMapNotice }) {
    const [pendingStart, setPendingStart] = useState(null);
    const [pendingSetDelete, setPendingSetDelete] = useState(null);

    // Validate-first (no-fallback law): an unarmed ask refuses loud with zero
    // state change. The context menu gates on isEncounterArmed upstream; this
    // is the hook's own contract guard for any direct caller.
    const requestStartEncounter = (item) => {
        if (!isEncounterArmed(item)) {
            console.error('[useEncounterTokenActions] Start Encounter refused — the token carries no encounter stamp');
            return;
        }
        setPendingStart({ encounterName: item.fromEncounter, title: formatEncounterName(item.fromEncounter) });
    };

    const cancelStart = () => setPendingStart(null);

    const confirmStart = async () => {
        if (!pendingStart) return;
        const { encounterName } = pendingStart;
        // Close-then-run (the confirm-once idiom): the descriptor is spent the
        // moment confirm fires, so a double press can never double-join.
        setPendingStart(null);
        setSelectedItem(null);
        try {
            const { title } = await startSavedEncounterFromMap({ campaignName, encounterName, characters });
            showMapNotice(`"${title}" joined initiative`);
        } catch (err) {
            // The failing layers own their one console.error line (single-
            // layer canon); this leg only toasts. An honest Error carries the
            // refusal copy; anything else gets the generic one — never
            // "undefined" on the board. Refusals ride sticky (the denied
            // family: the GM must acknowledge before it clears).
            showMapNotice(err instanceof Error ? err.message : 'Start Encounter failed', { sticky: true });
        }
    };

    const requestSetDelete = (item) => {
        if (!isEncounterArmed(item)) {
            console.error('[useEncounterTokenActions] set delete refused — the token carries no encounter stamp');
            return;
        }
        if (!Array.isArray(placedItems)) {
            console.error('[useEncounterTokenActions] set delete refused — placedItems is not an array');
            showMapNotice('Delete refused — the map tokens are unavailable', { sticky: true });
            return;
        }
        // N = the ACTUAL on-map count of rows carrying the stamp — never the
        // saved roster count (owner ruling 6).
        const count = placedItems.filter(i => i.fromEncounter === item.fromEncounter).length;
        setPendingSetDelete({ encounterName: item.fromEncounter, title: formatEncounterName(item.fromEncounter), count });
    };

    const cancelSetDelete = () => setPendingSetDelete(null);

    const confirmSetDelete = () => {
        if (!pendingSetDelete) return;
        const { encounterName } = pendingSetDelete;
        setPendingSetDelete(null);
        // ONE write: every row on this map carrying the stamp goes together —
        // the autosave PUT lane persists the filtered array (useMapLoader).
        setPlacedItems(prev => prev.filter(i => i.fromEncounter !== encounterName));
        setSelectedItem(null);
    };

    return {
        pendingStart,
        pendingSetDelete,
        requestStartEncounter,
        cancelStart,
        confirmStart,
        requestSetDelete,
        cancelSetDelete,
        confirmSetDelete,
    };
}

export default useEncounterTokenActions;