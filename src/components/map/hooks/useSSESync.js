import { useCallback } from 'react';
import useSSEEqualityGuard from '../../../hooks/runtime/useSSEEqualityGuard';
import { isWallRow } from '../../../services/maps/effectiveWalls.js';

// map-data-* payloads are FULL map-document snapshots published verbatim by the
// server (server/routes/maps.js:170 PUT /maps/:mapname body, :303 description
// re-read from disk), consumed with the house patch-tolerant law shared by every
// map SSE sibling (useHexMapSSESync.js:45 per-field `!== undefined`):
//  - a key PRESENT in the snapshot LANDS, including honest clears (null / []);
//    null is coerced to the field's empty domain ([] / new Set()) so consumers
//    only ever see arrays/Sets — the same normalization useMapLoader.js:46 and
//    useFogOfWar.js:14 rely on;
//  - a key ABSENT preserves prev, because snapshots legitimately omit fields
//    (outdoor maps carry no walls/players/revealed — maps.js:67-77).
// One predicate for all three merged fields — kills the #915 split where
// players `||` swallowed an honest null clear into stale prev while revealed
// `!== undefined` landed revealed:null as a non-array.
const mergedField = (value, prevValue) => (value !== undefined ? value : prevValue) ?? [];

// The present-lands lanes, hoisted out of the SSE callback to keep it under the
// complexity ceiling. A PRESENT key lands (null/undefined coerced to the field's
// honest empty domain — items/pois/fog/paintCells/rooms are arrays, terrain is
// an object); an ABSENT key is OMITTED so the caller's `...prev` spread preserves
// it. The two GM boolean flags normalize to strict booleans (a flag left out of
// this seam keeps a stale value in the mounted tab's mapData, which its next
// autosave PUT would write back over the GM's press). The items/pois lanes are
// the dress/add/remove document lanes (an AI Dress applied while this editor is
// open arrives as a snapshot; leaving them out let the debounced autosave re-PUT
// stale rows back). fog/paintCells/terrain/rooms ride here too so a server-side
// resize's renumbered lanes LAND (plan map-resize.md) instead of this tab's next
// autosave PUTting the pre-resize bytes back. gridSize deliberately does NOT
// merge — it lives in the separate gridSize state slot the 2D board reads (the
// present-lands law the merge tests pin); Map3D's mapData.gridSize read self-
// heals on the next remount.
const EMPTY_DOMAIN = {
    items: [], pois: [], fog: [], paintCells: [], rooms: [], terrain: {},
};
function presentLands(data) {
    const landed = {};
    for (const [key, empty] of Object.entries(EMPTY_DOMAIN)) {
        if (data[key] !== undefined) landed[key] = data[key] ?? empty;
    }
    if (data.lastKnownMode !== undefined) landed.lastKnownMode = !!data.lastKnownMode;
    if (data.lighting !== undefined) landed.lighting = !!data.lighting;
    return landed;
}

/**
 * WARNING: SSE re-render loop risk
 * All setters called in this handler are wrapped with useSSEEqualityGuard so
 * that echoed-back updates identical to current state are ignored.  This prevents
 * re-render loops when the local client's own changes come back through publish().
 */
function useSSESync({ campaignName, mapName, setGridSize, setMapData, setPlacedItems, mergeUnflushedPlayers }) {
    const setGridSizeGuarded = useSSEEqualityGuard(setGridSize);
    const setMapDataGuarded = useSSEEqualityGuard(setMapData);
    const setPlacedItemsGuarded = useSSEEqualityGuard(setPlacedItems);

    const handleSSEEvent = useCallback((event) => {
        if (!event || !event.data) return;
        const expectedKey = `map-data-${campaignName}-${mapName}`;
        if (event.key !== expectedKey) return;

        const data = event.data;
        if (data.gridSize !== undefined) {
            setGridSizeGuarded(data.gridSize);
          }
        setMapDataGuarded((prev) => {
            // Players keep the id-keyed unflushed-edit law
            // (bug-two-gm-tabs-map-doc-edit-silently-reverted): a snapshot
            // that LANDS (present key) must not stomp a token this tab moved
            // but has not yet flushed — useMapLoader's merge re-applies the
            // live-vs-baseline delta by token id before the next autosave.
            const players = mergedField(data.players, prev?.players).map(({ ...rest }) => rest);
            return {
                ...prev,
                players: data.players !== undefined && mergeUnflushedPlayers
                    ? mergeUnflushedPlayers(players, prev?.players)
                    : players,
                // isWallRow skip on the echo seam — the twin of the useMapLoader
                // load-seam guard: a snapshot carrying a foreign row (historically
                // poisoned disk, re-broadcast by the description lane) never enters
                // client state, so the mounted view adopts cleanly instead of
                // crashing through the ErrorBoundary. Spread first so a
                // non-iterable value keeps the same throw the Set had before.
                walls: new Set([...mergedField(data.walls, prev?.walls)].filter(isWallRow)),
                revealed: mergedField(data.revealed, prev?.revealed),
                // The present-lands lanes (items/pois/fog/paintCells/terrain/
                // rooms + the boolean flags + gridSize) — see presentLands.
                ...presentLands(data),
            };
        });
        if (data.placedItems !== undefined) {
            setPlacedItemsGuarded(data.placedItems);
          }
      }, [campaignName, mapName, setGridSizeGuarded, setMapDataGuarded, setPlacedItemsGuarded, mergeUnflushedPlayers]);

    return { handleSSEEvent };
}

export default useSSESync;
