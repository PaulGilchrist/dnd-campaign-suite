// Token altitude (Phase 6 flight, owner ruling 2026-12-31 question round):
// the ONE reading of a map token's `altitudeFt` row field. Altitude is MAP
// state (a flyer's height changes per encounter), not character state — it
// lives on the players[] row of the map document and rides the map-data PUT
// lane like gridX/gridY.
//
// Field law (no-legacy, clean-start): `altitudeFt` is OPTIONAL on stored rows
// (no row on disk carries it yet); ABSENT or non-finite reads as 0 (the
// ground band) through getAltitudeFt — the single default reader, the same
// shape as DEFAULT_SPEED_FEET. New rows written by the app carry the field
// explicitly. There is exactly ONE canonical shape: { altitudeFt: number }.
//
// Units: feet in 5-ft steps (owner ruling — the grid's foot quantum, parity
// with the overlay heightFt field). The step is enforced by the INPUT
// surfaces (token menu + 3D stepper); the server guard polices the shape
// (finite, >= 0) in playerTokenAltitudeError (server/routes/maps.js).
export const ALTITUDE_STEP_FT = 5;
export const GROUND_ALTITUDE_FT = 0;

/** Legal stored feet (a real NUMBER, ground or above), else null. Strings/
 *  null/NaN are NOT coerced: the server guard refuses them at the write seam
 *  and getAltitudeFt reads them as the ground band — coercion here would let
 *  a hand-authored "20" string pass as legal at both ends. */
function finiteFeet(value) {
    if (typeof value !== 'number') return null;
    return Number.isFinite(value) && value >= GROUND_ALTITUDE_FT ? value : null;
}

/**
 * The token's altitude in feet — ABSENT/junk reads as the ground band (0).
 * The single default reader every surface (badge, stepper, 3D lift, future
 * occupancy banding) MUST go through; never read `row.altitudeFt` raw.
 */
export function getAltitudeFt(row) {
    return finiteFeet(row?.altitudeFt) ?? GROUND_ALTITUDE_FT;
}

/** Is the value a legal stored altitude (finite feet, ground or above)? */
export function isAltitudeLegal(value) {
    return finiteFeet(value) !== null;
}

/**
 * Stepper math: one 5-ft step up/down, floored at the ground band. Pure —
 * the caller persists the result; this never writes.
 */
export function stepAltitude(currentFt, direction) {
    const base = finiteFeet(currentFt) ?? GROUND_ALTITUDE_FT;
    return Math.max(GROUND_ALTITUDE_FT, base + direction * ALTITUDE_STEP_FT);
}

/** Is the token in the airborne band (owner ruling: occupancy bands are ground vs airborne)? */
export function isAirborne(row) {
    return getAltitudeFt(row) > GROUND_ALTITUDE_FT;
}

/**
 * The occupancy band (owner ruling 2026-12-31, Q3): ground vs airborne — the
 * ONE reading the occupancy/redirect law applies per band. A flyer may occupy
 * the cell above a walker (the bands differ, so neither blocks the other);
 * two tokens in the SAME band still cannot share a cell (the redirect law
 * verbatim, per band). Junk/absent altitude reads as the ground band through
 * getAltitudeFt — never a fabricated band.
 */
export function altitudeBand(row) {
    return isAirborne(row) ? 'airborne' : 'ground';
}
