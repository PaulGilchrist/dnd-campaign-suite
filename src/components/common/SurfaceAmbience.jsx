// @maintained-by-ai
// Surface ambience host (owner ruling 2027-01-01): the map-surface twin of
// WeatherAmbience.jsx — same shape, same manager (audioCues startLoop/
// stopLoop), same gate chain. The global sfx-enabled pref, the Sound Owner
// law, and the browser unlock all gate inside audioCues, and the
// unlock-pending-want law applies unchanged (a bed wanted while locked is
// remembered as the CURRENT desired bed and starts at unlock). NO new
// controls: the EXISTING sound-gate system governs this lane.
//
// Mounted ONCE per board at the board root — Map.jsx (indoor),
// SettlementMap.jsx (settlement), HexMap.jsx (hex) — OUTSIDE the 2D↔3D stage
// swap, so the bed survives the view-mode toggle: the SURFACE has not
// changed. Lifecycle is pure mount/prop-driven (the WeatherAmbience
// precedent): start the surface's bed when its key lands, swap the instant
// the wanted key changes (on hex, the FLOOR yields to an active weather bed
// — surfaceBedWant owns that law, no double-bed stacking), stop the instant
// the host unmounts / the surface is left. Instant start/stop — no
// clock-based fades (AGENTS No Game Timers; Audio.loop itself is a browser
// media API, not a scheduled callback).
//
// `sceneKind` (owner feedback 2027-01-01, cycle 18 + the outdoor-sound
// ruling) is the indoor board's doc field — Map.jsx passes mapData.sceneKind,
// the settlement/hex hosts pass nothing: it redirects the INDOOR bed to the
// generator-stamped scene's bed (shipDeck → sea, underwater → underwater,
// biome — a land arena the party is still outside on — → the overland bed;
// surfaceBedWant owns that law); a plain dungeon doc keeps the dungeon floor.
import { useEffect } from 'react';
import { startLoop, stopLoop } from '../../services/ui/audioCues.js';
import { surfaceBedWant } from '../../services/ui/surfaceAmbience.js';

export default function SurfaceAmbience({ surface, sceneKind = null, weather = null, weatherSoundEnabled = false }) {
    // One source of truth: the bed key this render wants. null = silence
    // (unknown surface, or the hex floor yielding to an active weather bed).
    const bedKey = surfaceBedWant({ surface, sceneKind, weather, weatherSoundEnabled });

    useEffect(() => {
        if (!bedKey) return undefined;
        startLoop(bedKey);
        return () => stopLoop(bedKey);
    }, [bedKey]);

    return null;
}
