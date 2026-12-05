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
                // items (legacy creature-token lane — AI-Dress tokens now land in
                // the rendered placedItems lane instead, but generator-era docs
                // still carry rows here) and pois are full-array document
                // lanes the dress/add/remove flows author: an AI Dress applied
                // while this editor is open arrives as a snapshot, and leaving
                // these out let the debounced autosave re-PUT the stale rows
                // back to disk (dress-remove resurrected live 2026-11-01).
                // Conditional present-lands (a PRESENT key lands, null coerced
                // to the honest [] domain; an ABSENT key preserves prev via the
                // spread) — unlike the legacy three, they are only emitted when
                // carried, so documents without those lanes keep their shape.
                ...(data.items !== undefined ? { items: data.items ?? [] } : {}),
                ...(data.pois !== undefined ? { pois: data.pois ?? [] } : {}),
                // Last-known-position mode (roadmap Item 7) and the dynamic
                // lighting veil (deferred plan C): GM-authored boolean flags on
                // the document — same present-lands law, normalized to a strict
                // boolean; an absent key preserves the client's current rule
                // (documents predating a toggle press are honestly OFF via the
                // mapData default). Both must merge: a flag left out of this
                // seam keeps a stale value in the mounted tab's mapData, which
                // its next autosave PUT would write back over the GM's press
                // (the items/pois stomp class above), and the veil never
                // reaches that tab live (Map.jsx "players adopt on the
                // map-data SSE echo").
                ...(data.lastKnownMode !== undefined ? { lastKnownMode: !!data.lastKnownMode } : {}),
                ...(data.lighting !== undefined ? { lighting: !!data.lighting } : {}),
            };
        });
        if (data.placedItems !== undefined) {
            setPlacedItemsGuarded(data.placedItems);
          }
      }, [campaignName, mapName, setGridSizeGuarded, setMapDataGuarded, setPlacedItemsGuarded, mergeUnflushedPlayers]);

    return { handleSSEEvent };
}

export default useSSESync;
