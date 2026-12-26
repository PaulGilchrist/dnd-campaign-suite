// The Dungeons → map deep-link lane (dungeons-lane plan Phase 1) — hoisted out
// of App's body per the statement-ceiling precedent, mirroring
// useSettlementMapNavigation.js. Owns the create-intent state and the two
// navigation handlers the Dungeons row chip + editor sections ride:
//
//   • handleOpenDungeonMap — the 1-hit landing: the ACTIVATE already happened
//     in Dungeons (the GM lane); this is the navigate half, the same mapsView
//     contract the manager's Open row uses;
//   • handleCreateDungeonMap — the 0-hit offer: stage the pre-filled create
//     intent (indoor type + the dungeon link) and land on the manager;
//     MapsManager consumes the intent once armed.
//
// The difference from the settlement twin: a dungeon is N maps → 1 dungeon (a
// multi-level dungeon names several boards), so the intent carries only the
// dungeon name (no size class — indoor maps have no size knob).
import { useState, useCallback } from 'react';

export default function useDungeonMapNavigation({ setMapsView, setActiveMapName, setActiveView }) {
  const [dungeonMapIntent, setDungeonMapIntent] = useState(null);

  const handleOpenDungeonMap = useCallback((mapRow) => {
    setMapsView({ type: 'map', mapName: mapRow.slug, mapDisplayName: mapRow.name });
    setActiveMapName(mapRow.slug);
    setActiveView('mapsManager');
  }, [setMapsView, setActiveMapName, setActiveView]);

  const handleCreateDungeonMap = useCallback((dungeonName) => {
    setDungeonMapIntent({ type: 'dungeon', dungeonId: dungeonName });
    // The manager LISTING must be armed alongside the view (the
    // handleMapsClick lockstep law): arriving from another view, mapsView can
    // still be 'none' — and MapsAreaView renders null for the GM on 'none'.
    setMapsView({ type: 'manager' });
    setActiveView('mapsManager');
  }, [setMapsView, setActiveView]);

  const consumeCreateIntent = useCallback(() => setDungeonMapIntent(null), []);

  return { dungeonMapIntent, handleOpenDungeonMap, handleCreateDungeonMap, consumeCreateIntent };
}
