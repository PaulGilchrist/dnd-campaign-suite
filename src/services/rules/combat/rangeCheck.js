import { loadMapData } from '../../maps/mapsService.js';
import { getDistanceFeet } from './rangeValidation.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

/**
 * Universal range check — single source of truth.
 * ALL range checks in the codebase must go through this function.
 *
 * Owner ruling 2026-12-29 ("unplaced creature should be in range"): maps are
 * OPTIONAL (Theater of the Mind) — this check is FAIL-OPEN whenever distance
 * cannot be measured and returns TRUE (in range) unless BOTH endpoints are
 * genuinely placed on the active map AND farther apart than inRangeDistance.
 *
 * @param {string} sourceName
 * @param {string} targetName
 * @param {number|null} inRangeDistance — in feet, null means always in range
 * @returns {Promise<boolean>}
 */
export async function isWithinRange(sourceName, targetName, inRangeDistance) {
  const campaignName = getRuntimeValue('__campaign__', 'campaignName');
  const activeMapName = getRuntimeValue('__map__', 'activeMapName');
  if (!activeMapName) return true;
  if (inRangeDistance == null) return true;
  try {
    const data = await loadMapData(campaignName, activeMapName);
    if (!data) return true;
    const tokens = [...(data.players || []), ...(data.placedItems || [])];
    const hasPosition = t => !!t && Number.isFinite(t.gridX) && Number.isFinite(t.gridY);
    // Gridless fallback: an active map with no positioned tokens cannot measure distance.
    if (!tokens.some(hasPosition)) return true;
    const source = tokens.find(t => t.name === sourceName);
    const target = tokens.find(t => t.name === targetName);
    // Owner ruling 2026-12-29 ("unplaced creature should be in range"): maps
    // are OPTIONAL (Theater of the Mind) — an attacker/target NOT FOUND on the
    // map (or present but unplaced) makes distance UNMEASURABLE, so the check
    // is IN RANGE. This matches every other fail-open face in this function
    // (no active map, null range, no map data, no positioned tokens, null
    // distance, catch). The distance comparison below runs ONLY when BOTH
    // endpoints are placed; a genuinely-placed pair beyond inRangeDistance is
    // the one legitimate out-of-range (false). NEVER make this fail-closed.
    if (!hasPosition(source) || !hasPosition(target)) return true;
    const dist = getDistanceFeet(source, target);
    if (dist == null) return true;
    return dist <= inRangeDistance;
  } catch {
    return true;
  }
}

/**
 * Pure distance comparator — for cases where distance is already computed.
 * Internal use only; prefer isWithinRange for all new code.
 */
export function isDistanceInRange(dist, rangeFt) {
  if (rangeFt == null) return true;
  return dist == null || dist <= rangeFt;
}

/**
 * Check if targetName is within range of referenceName's position.
 * Useful for effects that radiate from a target (not the caster).
 *
 * @param {string} referenceName - The creature/item whose position is the center
 * @param {string} targetName - The creature to check
 * @param {number|null} rangeFt - Range in feet, null means always in range
 * @returns {Promise<boolean>}
 */
export async function isWithinRangeOf(referenceName, targetName, rangeFt) {
  return isWithinRange(referenceName, targetName, rangeFt);
}
