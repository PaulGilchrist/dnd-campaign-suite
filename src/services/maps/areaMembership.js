import { getActiveMapName } from './spellOverlayService.js';
import { loadMapData } from './mapsService.js';

/**
 * Pure cube-area membership for the Forcecage picker's in-modal area helper
 * (roster-picker prisons, backlog 2026-12-01 run D). No engine imports, no
 * store reads — the caller carries the active map document, mirroring the
 * sync aura lanes (coronaAuraUtils.getCoronaSaveDisadvantageSync) that take
 * mapData and apply the pure comparator.
 *
 * Membership rule (Forcecage, 5e SRD + 2024 text): "any creature that is
 * COMPLETELY INSIDE the cage's area is trapped. Creatures only PARTIALLY
 * WITHIN the area ... are pushed away from the center of the area until they
 * are completely outside" — so a partially covered creature is NOT trapped.
 * Tokens are cell-centered, so a candidate counts as inside only when its
 * ENTIRE grid cell fits within the cube footprint (sideFt × sideFt square
 * centered on the center token's cell):
 *     max(|dx|, |dy|) × gridSize + gridSize / 2 ≤ sideFt / 2
 * The comparison is INCLUSIVE at exact equality: a cell whose face sits
 * flush on the cube wall is completely inside (e.g. one 20-ft cell — the
 * battle-arena's gridSize — fully fills a 20-ft Forcecage footprint, so the
 * center token's own cell reads inside and every adjacent cell reads outside).
 * Candidates with no positioned token are `unknown` (position unverifiable —
 * they stay manually selectable, the lenient tokenless law auras follow:
 * coronaAuraUtils "phantom/tokenless targets CANNOT be gated").
 */

const hasGridPos = t => !!t && Number.isFinite(t.gridX) && Number.isFinite(t.gridY);

function mapTokens(mapData) {
    if (!mapData) return [];
    return [...(mapData.players || []), ...(mapData.placedItems || [])];
}

function findToken(mapData, name) {
    return mapTokens(mapData).find(t => t.name === name && hasGridPos(t)) || null;
}

/**
 * Parse the DISK row's authored area into a cube side in feet (data-authority:
 * the JSON row is canonical). Handles both authored shapes:
 *   5e   public/data/spells.json  area_of_effect {type:'cube', size:20}
 *   2024 public/data/2024/spells.json {shape:'cage', size:'20 feet on a side'}
 * Returns null for non-cube shapes, unparseable sizes, and absent rows — the
 * caller then keeps today's free roster pick (no spatial data → no helper).
 */
export function authoredCubeSideFt(areaOfEffect) {
    if (!areaOfEffect || typeof areaOfEffect !== 'object') return null;
    const shape = String(areaOfEffect.type || areaOfEffect.shape || '').toLowerCase();
    if (shape !== 'cube' && shape !== 'cage') return null;
    const size = typeof areaOfEffect.size === 'number'
        ? areaOfEffect.size
        : parseInt(areaOfEffect.size, 10);
    return Number.isFinite(size) && size > 0 ? size : null;
}

/** Candidate names that hold a positioned token on the map document. */
export function listTokenCandidates(mapData, candidateNames) {
    return candidateNames.filter(name => !!findToken(mapData, name));
}

/**
 * Classify candidates against a sideFt cube centered on centerName's token
 * cell. Returns { inside, outside, unknown } name arrays, or null when the
 * area is unmeasurable (no positioned center token, missing/garbage gridSize —
 * the caller degrades to the free roster pick exactly as today).
 */
export function computeCubeMembership(mapData, candidateNames, centerName, sideFt) {
    const gridSize = Number(mapData?.gridSize);
    if (!Number.isFinite(gridSize) || gridSize <= 0) return null;
    if (!Number.isFinite(sideFt) || sideFt <= 0) return null;
    const center = findToken(mapData, centerName);
    if (!center) return null;

    const halfFt = sideFt / 2;
    const inside = [];
    const outside = [];
    const unknown = [];
    for (const name of candidateNames) {
        const token = findToken(mapData, name);
        if (!token) {
            unknown.push(name);
            continue;
        }
        const reachFt = Math.max(
            Math.abs(token.gridX - center.gridX),
            Math.abs(token.gridY - center.gridY)
        ) * gridSize + gridSize / 2;
        (reachFt <= halfFt ? inside : outside).push(name);
    }
    return { inside, outside, unknown };
}

/**
 * Load the ACTIVE INDOOR map document for a helper pass. Returns null (never
 * throws) when no map is active, the active map is outdoor, or the fetch
 * fails — every null face means "no spatial data → today's free roster pick".
 */
export async function loadActiveIndoorMap(campaignName) {
    if (!campaignName) return null;
    const activeMapName = getActiveMapName(campaignName);
    if (!activeMapName) return null;
    try {
        const data = await loadMapData(campaignName, activeMapName);
        if (!data || data.type !== 'indoor') return null;
        return data;
    } catch {
        // loadMapData already logs its own fetch failures; the helper simply
        // stands down — the picker must never block a cast on map I/O.
        return null;
    }
}
