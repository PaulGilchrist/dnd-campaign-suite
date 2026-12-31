// Phase 6 flight (owner ruling 2026-12-31): the decision face for ONE 5-ft
// altitude step — the economics twin of resolveMovementBudgetDrop (tokenMoveCommit.js).
// Pure decision + runtime reads, NO writes: the caller (Map.jsx) performs the
// players[] write and the chargeMovement billing, so a refusal can never half-write.
//
// The three laws this file owns:
//  1. THE FLY GATE — stepping UP off the ground band requires an authored fly
//     speed (resolveFlySpeedFeet). A ground-only creature cannot take off: the
//     refusal names the missing speed. (Descent/landing stays open — coming
//     down is never the illegal half.)
//  2. FACE-VALUE CHARGING — every step charges |Δaltitude| feet against the
//     creature's per-turn movement pool (owner ruling: vertical feet charge at
//     face value up AND down, hovering free). Charge applies ONLY while the
//     movement-budget enforcement is on (the L5-002 gate): enforcement off is
//     byte-identical passthrough, the same law the move lane lives by.
//  3. REFUSAL, NEVER SNAP — an over-budget step refuses with the named reason
//     the enforcement_denied row stamps. The move lane snaps because a move to
//     a farther cell can clamp to a nearer one; a step is a quantum with no
//     intermediate altitude to clamp to, so a partial climb would fabricate a
//     height the stepper never offered.
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { remainingMovement, resolveFlySpeedFeet, resolveMoveCeilingFeet, resolveSpeedFeet } from '../combat/turnState.js';
import { GROUND_ALTITUDE_FT, getAltitudeFt, stepAltitude } from './tokenAltitude.js';

/**
 * @param {{ id?: string, name?: string, altitudeFt?: number }} player the CURRENT token row
 * @param {1 | -1} direction the stepper direction
 * @param {string|null} campaignName the log/turnState lane (null ⇒ no reads)
 * @param {Array} characters the roster (fly-speed lookup by name)
 * @returns {{ ok: boolean, altitudeFt: number, feet: number, budgetActive: boolean, denial: { reason: string } | null }}
 */
// Underwater-encounters rule B: the fly gate is OPEN in water (a mover can swim
// up and down — underwater acts like flying); on land a ground-only takeoff is
// still refused (the gate names the missing fly speed).
function groundTakeoffBlocked(player, direction, current, characters, inWater) {
    return direction > 0 && current === GROUND_ALTITUDE_FT && !inWater
        && resolveFlySpeedFeet(player, characters) == null;
}

// The vertical ceiling: in water the mode-aware read (swim, or half walk without
// one — rules A/B compose); on land fly speed with the documented walk-degenerate.
function verticalCeiling(player, characters, monsters, inWater) {
    if (inWater) return resolveMoveCeilingFeet(player, characters, { inWater, onBoat: false }, monsters);
    return resolveFlySpeedFeet(player, characters) ?? resolveSpeedFeet(player, characters);
}

export function resolveAltitudeStep({ player, direction, campaignName, characters, monsters, inWater = false }) {
    const creatureName = player.name || player.id;
    const current = getAltitudeFt(player);
    const next = stepAltitude(current, direction);
    const feet = Math.abs(next - current);

    // Underwater-encounters rule B (owner 2026-12-31): underwater ACTS LIKE
    // FLYING — a mover in water can swim up and down, so the fly gate is open
    // in water; on land the gate still demands an authored fly speed.
    if (groundTakeoffBlocked(player, direction, current, characters, inWater)) {
        return {
            ok: false, altitudeFt: current, feet: 0, budgetActive: false,
            denial: { reason: `${creatureName} has no fly speed — cannot take off.` },
        };
    }

    const enforcement = campaignName ? getRuntimeValue('campaign', 'enforcement') : null;
    const budgetActive = Boolean(enforcement && enforcement.mode === 'on' && enforcement.movementBudget);
    if (!budgetActive || feet === 0) {
        return { ok: true, altitudeFt: next, feet, budgetActive, denial: null };
    }

    // The vertical ceiling is the FLY speed; the walk read is the documented
    // degenerate ceiling for the gate-unreachable airborne-without-fly state
    // (the same shape as resolveSpeedFeet's DEFAULT_SPEED_FEET fallback — a
    // known default, never a fabricated number). In water the ceiling is the
    // mode-aware read (swim, or half walk without one) — rule A/B compose.
    const ceiling = verticalCeiling(player, characters, monsters, inWater);
    const remaining = remainingMovement(
        getRuntimeValue('campaign', 'turnState') || {}, creatureName, ceiling);
    if (remaining < feet) {
        return {
            ok: false, altitudeFt: current, feet: 0, budgetActive,
            denial: {
                reason: `Out of movement — ${creatureName} cannot ${direction > 0 ? 'climb' : 'descend'} `
                    + `${feet} ft (${remaining} ft left this turn).`,
            },
        };
    }
    return { ok: true, altitudeFt: next, feet, budgetActive, denial: null };
}
