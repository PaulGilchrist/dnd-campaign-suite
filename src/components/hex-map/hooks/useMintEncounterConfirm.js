import { useCallback, useState } from 'react';
import { buildEncounterMapDisplayName } from '../../../services/encounters/encounterMapNaming.js';
import { addEntry } from '../../../services/ui/logService.js';

// The party-marker "Start Encounter" door's named-confirm tier + audit row
// (unified confirm family — the arena-mint sibling of PlacedEncounterConfirms
// START and the indoor EncounterTokenConfirmModals pair). Minting an arena map
// is disruptive like the others (a new map enters the Maps list and the board
// chain-navigates into it), so the marker's right-click menu ARMS this pending
// descriptor instead of firing the bare mint. Cancel is inert (zero writes);
// confirm mints through the SAME useEncounterGeneration lane and only then
// writes the ONE audit row. Hoisted out of HexMap's statement ceiling (the
// usePlacedEncounterActions precedent) and composed through the generation
// hook's return — HexMap sits AT its ceiling, so it gets no second hook call.
export default function useMintEncounterConfirm({ campaignName, mapName, parentDisplayName, mintEncounterMap }) {
    // { col, row, arenaName } | null — the staged arena-mint descriptor.
    const [pendingMint, setPendingMint] = useState(null);

    const requestMint = useCallback((col, row, terrainType = null) => {
        // The arena label is built HERE (at arm time) so the confirm names the
        // exact arena the mint will create — the SAME builder the manual
        // branch runs (buildEncounterMapDisplayName, no eventTitle), so the
        // modal, the Maps list, and the audit row name it with identical bytes
        // (backlog 2026-10-25 pm: the Maps list and the log name the arena
        // identically). terrainType rides the descriptor so the confirm tier can
        // show the water transport row (owner 2026-12-31: outside travel mode
        // the door cannot know deck-vs-swim).
        const arenaName = buildEncounterMapDisplayName({ parentMapName: mapName, col, row, parentDisplayName });
        setPendingMint({ col, row, arenaName, terrainType });
    }, [mapName, parentDisplayName]);

    // Cancel is inert: the arm is cleared and nothing else happens — no map,
    // no navigation, no log row.
    const cancelMint = useCallback(() => setPendingMint(null), []);

    const confirmMint = useCallback(async (waterMode = null) => {
        const pending = pendingMint;
        setPendingMint(null);
        if (!pending) return;
        // The fire-and-forget normalization idiom the bare door carried
        // (PartyMarkerLayer, test-maintain-backlog run2#3446), moved here with
        // the mint call: a rejected spawn (e.g. the outdoor generator throwing
        // before the generation hook's own try) is caught loudly and leaves NO
        // audit row. waterMode = the confirm door's declared transport ('boat'
        // | 'swim' | null = fall back to the live travel flag).
        const arenaName = await Promise.resolve(mintEncounterMap(pending.col, pending.row, [], null, waterMode)).catch((e) => {
            console.error('[useMintEncounterConfirm] manual encounter spawn failed:', e);
            return null;
        });
        if (!arenaName) return;
        // The ONE audit row — confirmed door ONLY (none on arm/cancel/
        // rejection). Mirrors the auto-encounter log copy (autoEncounterService
        // 'auto_encounter_started'): type 'automation' + automationType stamp +
        // battleMap field + prose naming the arena identically to the created
        // map ("…find it in the Maps list"), so the Maps list and the log name
        // the arena with the same bytes (backlog 2026-10-25 pm). A failed row
        // write is loud but never unwinds the mint (the auto lane's tolerance).
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'manual_encounter_map_minted',
            battleMap: arenaName,
            description: `Manual encounter map minted: "${arenaName}" — find it in the Maps list.`,
        }).catch((e) => { console.error('[useMintEncounterConfirm] mint audit log failed:', e); });
    }, [pendingMint, campaignName, mintEncounterMap]);

    return { pendingMint, requestMint, cancelMint, confirmMint };
}