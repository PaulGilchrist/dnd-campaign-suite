// @maintained-by-ai
// Surface ambience beds (owner ruling 2027-01-01 — the audible-ambience
// carry, ruled dispatchable): ONE looping bed per map surface, played under
// the board that owns the surface. The SurfaceAmbience host (components/
// common/) is mounted once per board — Map.jsx (indoor), SettlementMap.jsx
// (settlement), HexMap.jsx (hex) — and drives the SAME audioCues
// startLoop/stopLoop manager the weather beds use: no second audio manager,
// and the gate chain (sfx-enabled + Sound Owner + browser unlock) plus the
// unlock-pending-want law ("locked = remember the CURRENT desired bed, start
// it when the unlock lands") apply to surface beds unchanged.
//
// SURFACE_BED_KEYS is the EAR lane table (the weatherConditions.js
// WEATHER_SOUND_KEYS twin): surface → audioCues bed key. Exactly ONE surface
// bed plays at a time — the three boards are mutually exclusive in the Map
// dispatcher (one surface mounted at any moment), and each host's
// mount/unmount effect starts/stops its bed: leaving a surface stops it,
// re-entry restarts it (gates permitting), and a same-surface doc swap keeps
// the bed running (the wanted key never changes).
//
// SCENE-AWARE INDOOR BEDS (owner feedback 2027-01-01, cycle 18): the indoor
// surface is not always a dungeon. An indoor board whose doc carries
// sceneKind 'shipDeck' or 'underwater' (the canonical signal the encounter
// generators stamp — useEncounterGeneration.js / outdoorEncounterGenerator.js)
// plays INDOOR_SCENE_BED_KEYS' sea/underwater bed instead; every other
// sceneKind value (null / 'biome' / unknown) keeps the plain-dungeon floor.
// sceneKind redirects the INDOOR bed only — settlement + hex keep their
// surface-only beds and never read the field.
//
// MIXING LAW with the weather beds (owner ruling): surface ambience is the
// FLOOR. An ACTIVE weather bed takes precedence on its surface — no
// double-bed stacking. On the hex surface, a weather bed WeatherAmbience
// would actually play (the weather-sound pref ON and the condition resolves
// to a bed key) suppresses the overland bed; every other state (no weather
// yet, unknown condition, weather-sound muted) leaves the floor audible.
// Indoor and settlement surfaces carry no weather lane and never yield.
import { weatherSoundKey } from '../../components/hex-map/weatherConditions.js';

export const SURFACE_BED_KEYS = {
    indoor: 'surface-dungeon',
    settlement: 'surface-tavern',
    hex: 'surface-overland',
};

// Indoor scene-kind → bed overlay (owner feedback 2027-01-01, cycle 18).
// sceneKind is the ONE canonical detection signal (stamped by the encounter
// generators: 'biome' | 'underwater' | 'shipDeck') — never a bgFill color
// heuristic, no second reader. A value absent from this table (null,
// 'biome', any unknown string) leaves the indoor surface on its plain-
// dungeon floor. Settlement + hex never consult sceneKind.
export const INDOOR_SCENE_BED_KEYS = {
    shipDeck: 'surface-sea',
    underwater: 'surface-underwater',
};

/** Which bed (audioCues key) this surface owns, or null for an unknown
 *  surface (silent, honest — the weatherSoundKey shape). `sceneKind` is the
 *  indoor board's doc field (undefined = the doc carries no scene): it
 *  redirects the INDOOR bed only (see INDOOR_SCENE_BED_KEYS); every other
 *  surface ignores it. */
export function surfaceBedKey(surface, sceneKind = null) {
    if (surface === 'indoor' && INDOOR_SCENE_BED_KEYS[sceneKind]) {
        return INDOOR_SCENE_BED_KEYS[sceneKind];
    }
    return SURFACE_BED_KEYS[surface] || null;
}

/** The bed this surface plays RIGHT NOW, or null for silence. `weather` and
 *  `weatherSoundEnabled` are the hex surface's live weather-lane inputs —
 *  the same two values WeatherAmbience consumes — and feed the FLOOR mixing
 *  law above; every other surface ignores them (it passes no weather). */
export function surfaceBedWant({ surface, sceneKind = null, weather = null, weatherSoundEnabled = false }) {
    const weatherBedActive = surface === 'hex'
        && weatherSoundEnabled
        && weatherSoundKey(weather?.condition) !== null;
    return weatherBedActive ? null : surfaceBedKey(surface, sceneKind);
}
