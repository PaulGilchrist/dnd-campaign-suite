/**
 * Journey route choices (travel-route-choices plan, 2026-12-09 program) — the
 * pure corridor generator behind the GM route picker. Given a start hex, a
 * destination hex and the board, it offers up to THREE distinct corridors
 * (owner ruling: max 3), each carrying a seeded name, a challenge archetype,
 * a 1–5 danger rating, and 1–2 knowledge hooks filtered from the shared
 * /data/travel-route-knowledge.json pool:
 *
 *  - `direct`      — fewest-hexes corridor (uniform hop cost; water is NOT
 *                    part of this corridor's cost domain — the water law is
 *                    unchanged, a lake crossing stays a deliberate choice,
 *                    never the "short way").
 *  - `wary`        — hazard-penalised A* (mountains/swamp/desert ×3, plus an
 *                    adjacency penalty for hazard/dungeon POIs) → longer,
 *                    safer; water stays passable at its movement cost.
 *  - `alternative` — penalty-based variant of Direct: its two harshest hexes
 *                    are penalised and the uniform A* re-run → a genuinely
 *                    different land corridor.
 *
 * Dedupe rule (plan §1): a candidate sharing >70% of ITS OWN hexes with a
 * kept route is rejected — a board that affords one distinct corridor offers
 * one (the caller commits it directly; today's behavior).
 *
 * Determinism (repo RNG law): one mulberry32 stream seeded from
 * hash(start, end, boardId) drives every seeded choice (archetype ties,
 * names, knowledge picks) — the same uncommitted A→B plan re-opens with
 * identical options. Seeded shuffles ride rng.js `shuffle` (Fisher-Yates),
 * never a random comparator. No React, no DOM, no side effects: the pools
 * (archetypes + knowledge JSON) are injected by the caller.
 */
import { offsetNeighbors, offsetDistance } from './hexMapUtils.js';
import { TERRAIN_MOVE_COST, getHexTravelTime } from '../campaign/travelService.js';
import { DEFAULT_TERRAIN } from '../../config/outdoorConfig.js';
import { mulberry32, pick, shuffle } from './rng.js';

// Candidate line hues — distinct from the gold committed path (#FFD700) and
// from the weather overlay palette. Index-aligned with the candidate order
// (direct, wary, alternative): one source for the SVG layer AND the panel
// swatches so a route reads as the same color on both surfaces.
export const ROUTE_CANDIDATE_COLORS = ['#6ec6ff', '#b388ff', '#ff8a65'];

// Plan §1 hazard domain: the Wary corridor triples these terrain costs and
// penalises hexes adjacent to hazard/dungeon POIs.
const HAZARD_TERRAINS = new Set(['mountains', 'swamp', 'desert']);
const HAZARD_TERRAIN_MULTIPLIER = 3;
const DUNGEON_POI_TYPES = new Set(['hazard', 'dungeon']);
const POI_ADJACENCY_PENALTY = 2;

// The Alternative corridor penalises Direct's two harshest hexes (by terrain
// move cost) enough to genuinely divert the uniform re-run.
const ALTERNATIVE_HEX_PENALTY = 4;
const ALTERNATIVE_HARSHEST_COUNT = 2;

// Dedupe threshold (plan §1): reject a candidate sharing MORE than 70% of its
// own hexes with a kept route.
const OVERLAP_REJECT_RATIO = 0.7;

// Danger rating inputs (plan §2): kind base + terrain harshness + archetype
// bias, clamped 1–5. The floor of 1 IS the "never fully safe" law — the long
// route skews safe, never zero-risk.
const KIND_BASE_DANGER = { direct: 2, wary: 1, alternative: 2 };
const HARSH_MOVE_COST_FLOOR = 1.5; // swamp/mountains/tundra/water in TERRAIN_MOVE_COST
const MIN_DANGER = 1;
const MAX_DANGER = 5;

// journeyChallenge (plan §4): high-danger routes mark one mid-route hex; the
// producer machinery is the travel-events-expansion plan — this slot is the
// interlock, filled here and consumed there.
const JOURNEY_CHALLENGE_DANGER_FLOOR = 4;

// A* heuristic scale: a constant per-hex charge admissible under the R2 cost
// table (cheapest edge = plains/road 1.0; the Wary domain's tripled harsh
// costs only raise edges). 0.75 stays admissible for all three corridor kinds
// (0.75 <= 1.0) so the search remains exact — the scale is deliberately kept
// BELOW the table minimum so no future cost re-balance silently breaks
// admissibility; do not raise it to 1.0 without re-deriving the corridor pins.
const HEURISTIC_SCALE = 0.75;

const hexKeyOf = (col, row) => `${col},${row}`;

/**
 * Deterministic board seed: FNV-1a over the canonical "col,row>col,row>board"
 * string. Same start/end/board ⇒ same seed ⇒ same names, archetypes and
 * knowledge picks on every re-open of the uncommitted plan.
 * @param {{ col: number, row: number }} start
 * @param {{ col: number, row: number }} end
 * @param {string} boardId - the map's stable identity (slug)
 * @returns {number} uint32 seed for mulberry32
 */
export function routeSeed(start, end, boardId) {
    const text = `${start.col},${start.row}>${end.col},${end.row}>${boardId ?? ''}`;
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/**
 * Weighted A* over OFFSET hex addresses (the stored coordinate space).
 * `costFn(col, row, terrain)` returns the step cost or null for an
 * impassable hex (out-of-bounds and corridor-specific domains ride the same
 * null channel). Deterministic: fixed neighbor order + strict-min open-set
 * scan.
 * @returns {Array<{ col: number, row: number }> | null}
 */
function cheapestOpenKey(openSet, fScore) {
    let current = null;
    let currentF = Infinity;
    for (const k of openSet) {
        const f = fScore[k] ?? Infinity;
        if (f < currentF) {
            currentF = f;
            current = k;
        }
    }
    return current;
}

function reconstructPathFrom(cameFrom, endKey, end) {
    const path = [{ col: end.col, row: end.row }];
    let c = endKey;
    while (cameFrom[c]) {
        // Walk the PREDECESSOR chain (cameFrom[c], not c — the hexMapUtils
        // reconstructHexPath law): unshifting `c` itself would drop the start
        // hex and duplicate the end hex (travelRouteService first-ride catch).
        const [col, row] = cameFrom[c].split(',').map(Number);
        path.unshift({ col, row });
        c = cameFrom[c];
    }
    return path;
}

function astarHexPath(start, end, hexCols, hexRows, costFn) {
    const startKey = hexKeyOf(start.col, start.row);
    const endKey = hexKeyOf(end.col, end.row);
    if (startKey === endKey) return [start];

    const openSet = new Set([startKey]);
    const cameFrom = {};
    const gScore = { [startKey]: 0 };
    const fScore = { [startKey]: offsetDistance(start, end) * HEURISTIC_SCALE };

    while (openSet.size > 0) {
        const current = cheapestOpenKey(openSet, fScore);

        if (current === endKey) return reconstructPathFrom(cameFrom, endKey, end);

        openSet.delete(current);
        const [col, row] = current.split(',').map(Number);

        for (const n of offsetNeighbors(col, row)) {
            if (n.col < 0 || n.col >= hexCols || n.row < 0 || n.row >= hexRows) continue;
            const cost = costFn(n.col, n.row);
            if (cost === null) continue;
            const nk = hexKeyOf(n.col, n.row);
            const tentative = (gScore[current] ?? Infinity) + cost;
            if (tentative >= (gScore[nk] ?? Infinity)) continue;
            cameFrom[nk] = current;
            gScore[nk] = tentative;
            fScore[nk] = tentative + offsetDistance(n, end) * HEURISTIC_SCALE;
            openSet.add(nk);
        }
    }
    return null;
}

/** Set of "col,row" keys carrying a hazard/dungeon POI (the Wary adjacency source). */
function dungeonPoiKeys(pois) {
    const keys = new Set();
    for (const poi of pois || []) {
        if (poi && DUNGEON_POI_TYPES.has(poi.type)) keys.add(hexKeyOf(poi.col, poi.row));
    }
    return keys;
}

/** True when the hex or any of its 6 neighbors carries a hazard/dungeon POI. */
function adjacentToDungeonPoi(col, row, poiKeys) {
    if (poiKeys.size === 0) return false;
    if (poiKeys.has(hexKeyOf(col, row))) return true;
    return offsetNeighbors(col, row).some(n => poiKeys.has(hexKeyOf(n.col, n.row)));
}

const terrainAt = (terrain, col, row) => terrain[hexKeyOf(col, row)] || DEFAULT_TERRAIN;

// fixpass#445 — the move-cost lookup's null channel: an unknown (drift)
// terrain id misses TERRAIN_MOVE_COST as undefined, so NO rules-defined cost
// exists and none may be fabricated (cost 1 is no one's cost — the
// no-fallback constitution). The fleet refuses the same lookup with == null
// (travelService's getHexTravelTime / getHexMoveCost), and the step lane
// refuses a step into one (stepToHex → effectiveHexCost → null → { moved: false }) — so a corridor may not promise
// one either: drift hexes ride the A* null channel, exactly as water does in
// the uniform domains. MISSING hexes still resolve to DEFAULT_TERRAIN at
// terrainAt — the established design, a different case from a drift id.
const moveCostAt = (terrain, col, row) => TERRAIN_MOVE_COST[terrainAt(terrain, col, row)] ?? null;

/** Direct: uniform hop cost; water and unknown terrain absent from the domain. */
function directCostFn(terrain) {
    // fixpass#445: the drift id joins water on the null channel — the
    // committed path stays walkable (the walk lane refuses a drift hex).
    return (col, row) => (terrainAt(terrain, col, row) === 'water' || moveCostAt(terrain, col, row) === null ? null : 1);
}

/** Wary: movement cost × hazard multiplier + hazard/dungeon POI adjacency penalty. */
function waryCostFn(terrain, poiKeys) {
    return (col, row) => {
        const terrainId = terrainAt(terrain, col, row);
        const base = moveCostAt(terrain, col, row);
        // fixpass#445: unknown id = no rules-defined cost — refuse via the
        // null channel (the fleet == null law at this lookup), never fabricate.
        if (base === null) return null;
        const hazard = HAZARD_TERRAINS.has(terrainId) ? HAZARD_TERRAIN_MULTIPLIER : 1;
        return base * hazard + (adjacentToDungeonPoi(col, row, poiKeys) ? POI_ADJACENCY_PENALTY : 0);
    };
}

/** Direct's two harshest hexes (terrain move cost, path order breaks ties). */
function harshestHexes(path, terrain) {
    if (!path || path.length < ALTERNATIVE_HARSHEST_COUNT + 1) return new Set();
    return new Set(
        path
            .map((h, index) => ({ h, index, cost: moveCostAt(terrain, h.col, h.row) }))
            .sort((a, b) => b.cost - a.cost || a.index - b.index)
            .slice(0, ALTERNATIVE_HARSHEST_COUNT)
            .map(({ h }) => hexKeyOf(h.col, h.row)),
    );
}

/** Alternative: the uniform Direct domain with Direct's harshest hexes penalised. */
function alternativeCostFn(terrain, penalised) {
    return (col, row) => {
        // fixpass#445: water + drift id both join the null channel — the
        // same uniform-domain law as Direct.
        if (terrainAt(terrain, col, row) === 'water' || moveCostAt(terrain, col, row) === null) return null;
        return 1 + (penalised.has(hexKeyOf(col, row)) ? ALTERNATIVE_HEX_PENALTY : 0);
    };
}

/** Fraction of a candidate's own hexes also present in a kept route (0–1). */
export function overlapRatio(candidateHexes, keptHexes) {
    if (!Array.isArray(candidateHexes) || candidateHexes.length === 0) return 0;
    const kept = new Set((keptHexes || []).map(h => hexKeyOf(h.col, h.row)));
    const shared = candidateHexes.filter(h => kept.has(hexKeyOf(h.col, h.row))).length;
    return shared / candidateHexes.length;
}

/** Distinct terrain ids a corridor crosses (composition for archetype/knowledge). */
function terrainMix(hexes, terrain) {
    const counts = new Map();
    for (const h of hexes) {
        const id = terrainAt(terrain, h.col, h.row);
        counts.set(id, (counts.get(id) || 0) + 1);
    }
    return counts;
}

/** POI types sitting on or adjacent to a corridor (affinity + knowledge filter). */
function routePoiTypes(hexes, pois) {
    if (!pois || pois.length === 0) return new Set();
    const onRoute = new Set(hexes.map(h => hexKeyOf(h.col, h.row)));
    const types = new Set();
    for (const poi of pois) {
        if (!poi || !poi.type) continue;
        const key = hexKeyOf(poi.col, poi.row);
        const near = onRoute.has(key)
            || offsetNeighbors(poi.col, poi.row).some(n => onRoute.has(hexKeyOf(n.col, n.row)));
        if (near) types.add(poi.type);
    }
    return types;
}

/**
 * Archetype score (plan §2 pool law): terrain + POI affinity (weighted ×2 —
 * the land the route ACTUALLY crosses outranks a pure danger-bias pull, so a
 * mountain road reads Environmental, never "Ruins & Underplaces" without
 * ruins nearby), then the kind bias — Direct favors high-danger archetypes,
 * Wary favors low-danger ones. Ties break on the seeded rng.
 */
function archetypeScore(archetype, mix, poiTypes, kind) {
    let affinity = 0;
    for (const t of archetype.terrains || []) {
        if (mix.has(t)) affinity += 1;
    }
    for (const p of archetype.poiTypes || []) {
        if (poiTypes.has(p)) affinity += 1;
    }
    const bias = Number.isFinite(archetype.dangerBias) ? archetype.dangerBias : 0;
    let score = affinity * 2;
    if (kind === 'direct') score += bias;
    if (kind === 'wary') score += 2 - bias;
    return score;
}

/** Highest-scoring archetype; ties broken by the seeded rng (deterministic). */
function chooseArchetype(archetypes, mix, poiTypes, kind, rng) {
    let best = null;
    let bestScore = -Infinity;
    const tied = [];
    for (const archetype of archetypes) {
        const score = archetypeScore(archetype, mix, poiTypes, kind);
        if (score > bestScore) {
            bestScore = score;
            tied.length = 0;
            tied.push(archetype);
            best = archetype;
        } else if (score === bestScore) {
            tied.push(archetype);
        }
    }
    if (tied.length > 1) {
        best = shuffle([...tied], rng)[0];
    }
    return best;
}

/**
 * Danger rating 1–5 (plan §2): kind base + terrain harshness (share of hexes
 * at move cost ≥ 1.5) + archetype bias, clamped. The 1-floor is the "never
 * fully safe" law on the long route.
 */
function dangerForRoute(kind, hexes, terrain, archetype) {
    const harsh = hexes.filter(h => moveCostAt(terrain, h.col, h.row) >= HARSH_MOVE_COST_FLOOR).length;
    const harshFrac = hexes.length > 0 ? harsh / hexes.length : 0;
    const bias = Number.isFinite(archetype?.dangerBias) ? archetype.dangerBias : 0;
    const base = KIND_BASE_DANGER[kind] ?? 2;
    return Math.max(MIN_DANGER, Math.min(MAX_DANGER, Math.round(base + harshFrac * 2 + bias)));
}

/** Seeded route name from the archetype's prefix/suffix pools. */
function routeName(archetype, rng) {
    return `${pick(archetype.namePrefixes, rng)} ${pick(archetype.nameSuffixes, rng)}`;
}

/**
 * Knowledge hooks (plan §2): pool rows whose terrains or POI types the route
 * crosses, seeded-shuffled, at most 2, one per ability (the card's testids
 * key on ability — duplicates would collide). Each row ships unrolled; the
 * GM's roll stamps { roll, success } (useTravelManagement.rollRouteKnowledge
 * post-commit, the planning hook pre-commit).
 */
function knowledgeHooks(pool, mix, poiTypes, rng) {
    const matching = (pool || []).filter(hook => {
        const terrainHit = (hook.terrains || []).some(t => mix.has(t));
        const poiHit = (hook.poiTypes || []).some(p => poiTypes.has(p));
        return terrainHit || poiHit;
    });
    const chosen = [];
    const usedAbilities = new Set();
    for (const hook of shuffle([...matching], rng)) {
        if (chosen.length >= 2) break;
        if (usedAbilities.has(hook.ability)) continue;
        usedAbilities.add(hook.ability);
        const row = {
            id: hook.id,
            ability: hook.ability,
            dc: hook.dc,
            revelation: hook.revelation,
            roll: null,
            success: null,
        };
        if (typeof hook.effectHint === 'string' && hook.effectHint.trim().length > 0) {
            row.effectHint = hook.effectHint;
        }
        // Machine-readable effect marker (travel-events-expansion plan): the
        // promise hook ("first journey challenge starts with 1 success") is
        // READ by the journeyChallenge slot at fire time — the display copy
        // (effectHint) rides above it, the mechanics ride here. Absent on every
        // hook without one (no-legacy: one canonical optional field).
        if (typeof hook.effect === 'string' && hook.effect.length > 0) {
            row.effect = hook.effect;
        }
        chosen.push(row);
    }
    return chosen;
}

/** Estimated walking hours at the party's pace (canonical getHexTravelTime math). */
function estimateHours(hexes, terrain, pace, horseback) {
    let hours = 0;
    for (let i = 1; i < hexes.length; i += 1) {
        const t = getHexTravelTime(terrainAt(terrain, hexes[i].col, hexes[i].row), pace, horseback);
        if (typeof t === 'number') hours += t;
    }
    return hours;
}

/**
 * The mid-route hex for the journeyChallenge slot (plan §4): an INTERIOR hex
 * (never start/end); null on routes too short to host one. The slot rides the
 * committed travel-route for the travel-events-expansion plan to consume.
 */
function journeyChallengeSlot(danger, hexes) {
    if (danger < JOURNEY_CHALLENGE_DANGER_FLOOR || hexes.length < 3) return null;
    const index = Math.min(Math.max(1, Math.floor((hexes.length - 1) / 2)), hexes.length - 2);
    return { hex: { ...hexes[index] } };
}

// Input shape-reads (owner-reviewed pools, but a corrupt fetch degrades to
// "no candidates" — the feature does not engage — never a crash or a junk
// route). A row must carry the fields the generator and the card read.
function shapeReadArchetypes(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.filter(a => a
        && typeof a.id === 'string'
        && typeof a.label === 'string'
        && typeof a.description === 'string'
        && Array.isArray(a.terrains) && Array.isArray(a.poiTypes)
        && Array.isArray(a.namePrefixes) && a.namePrefixes.length > 0
        && Array.isArray(a.nameSuffixes) && a.nameSuffixes.length > 0);
}

function shapeReadKnowledge(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.filter(h => h
        && typeof h.id === 'string'
        && typeof h.ability === 'string'
        && Number.isFinite(h.dc)
        && typeof h.revelation === 'string'
        && Array.isArray(h.terrains) && Array.isArray(h.poiTypes));
}

/**
 * The three corridors of one A→B plan (plan §1), in canonical kind order —
 * the rng stream downstream stays stable regardless of which corridors
 * survive dedupe. A null hexes leg = no corridor in that kind's cost domain.
 */
function generateCorridors({ start, end, hexCols, hexRows, terrain, poiKeys }) {
    const directPath = astarHexPath(start, end, hexCols, hexRows, directCostFn(terrain));
    return [
        { kind: 'direct', hexes: directPath },
        { kind: 'wary', hexes: astarHexPath(start, end, hexCols, hexRows, waryCostFn(terrain, poiKeys)) },
        {
            kind: 'alternative',
            hexes: directPath
                ? astarHexPath(start, end, hexCols, hexRows, alternativeCostFn(terrain, harshestHexes(directPath, terrain)))
                : null,
        },
    ];
}

/**
 * Dedupe (plan §1): keep Direct first; reject later candidates sharing >70%
 * of their own hexes with any kept route.
 */
function dedupeCorridors(corridors) {
    const kept = [];
    for (const corridor of corridors) {
        if (!corridor.hexes || corridor.hexes.length < 2) continue;
        if (kept.some(k => overlapRatio(corridor.hexes, k.hexes) > OVERLAP_REJECT_RATIO)) continue;
        kept.push(corridor);
    }
    return kept;
}

/**
 * Generate the route candidates for one A→B plan (the picker's content).
 *
 * @param {object} args
 * @param {{ col: number, row: number }} args.start - the party's hex
 * @param {{ col: number, row: number }} args.end - the clicked destination
 * @param {number} args.hexCols
 * @param {number} args.hexRows
 * @param {Record<string, string>} args.terrain - hex key → terrain id
 * @param {Array<{ type: string, col: number, row: number }>} [args.pois]
 * @param {string} args.boardId - stable board identity for the seed
 * @param {string} args.pace - travel pace id (est. hours)
 * @param {boolean} [args.horseback]
 * @param {Array} args.archetypes - /data/travel-route-archetypes.json rows
 * @param {Array} args.knowledgePool - /data/travel-route-knowledge.json rows
 * @returns {Array<object>} 1–3 candidates; [] when the pools are unusable or
 *   no corridor exists (the caller falls back to today's single-path commit)
 */
export function generateRouteCandidates({
    start, end, hexCols, hexRows, terrain = {}, pois = [], boardId = '',
    pace = 'normal', horseback = false, archetypes = [], knowledgePool = [],
} = {}) {
    const archetypePool = shapeReadArchetypes(archetypes);
    if (!start || !end || archetypePool.length === 0) return [];
    const knowledge = shapeReadKnowledge(knowledgePool);

    const rng = mulberry32(routeSeed(start, end, boardId));
    const kept = dedupeCorridors(generateCorridors({
        start, end, hexCols, hexRows, terrain, poiKeys: dungeonPoiKeys(pois),
    }));

    return kept.map(({ kind, hexes }) => buildCandidate(kind, hexes, {
        terrain, pois, pace, horseback, archetypePool, knowledge, rng,
    }));
}

/** One kept corridor → the full candidate (identity + content, plan §2). */
function buildCandidate(kind, hexes, ctx) {
    const { terrain, pois, pace, horseback, archetypePool, knowledge, rng } = ctx;
    const mix = terrainMix(hexes, terrain);
    const poiTypes = routePoiTypes(hexes, pois);
    const archetype = chooseArchetype(archetypePool, mix, poiTypes, kind, rng);
    const danger = dangerForRoute(kind, hexes, terrain, archetype);
    return {
        id: kind,
        kind,
        name: routeName(archetype, rng),
        archetype: {
            id: archetype.id,
            label: archetype.label,
            description: archetype.description,
            eventChanceBias: Number.isFinite(archetype.eventChanceBias) ? archetype.eventChanceBias : 0,
            eventWeights: archetype.eventWeights && typeof archetype.eventWeights === 'object'
                ? archetype.eventWeights
                : {},
        },
        danger,
        hexes,
        estHours: estimateHours(hexes, terrain, pace, horseback),
        knowledge: knowledgeHooks(knowledge, mix, poiTypes, rng),
        journeyChallenge: journeyChallengeSlot(danger, hexes),
    };
}