// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:11:31
// travel-route-choices plan §1–§4 — the pure corridor generator's contract:
// determinism (seed = hash(start, end, board)), the three corridor kinds
// (Direct fewest-hexes land-only, Wary hazard-averse, Alternative penalised
// variant), the >70% dedupe, archetype pool law (affinity outranks danger
// bias; Direct skews dangerous, Wary skews safe), the 1–5 danger clamp
// ("never fully safe" = the floor), seeded names, knowledge filtering
// (terrain/POI match, ≤2, distinct abilities, unrolled), and the
// journeyChallenge slot (danger ≥ 4 → interior hex). The LAST describe pins
// the real /data/ pools' integrity (shape + terrain coverage) — the content
// is owner-reviewed, the test keeps it honest.
import { describe, it, expect } from 'vitest';
import {
    routeSeed,
    overlapRatio,
    generateRouteCandidates,
    ROUTE_CANDIDATE_COLORS,
} from './travelRouteService.js';
import { TERRAIN_TYPES } from '../../config/outdoorConfig.js';
import realArchetypes from '../../../public/data/travel-route-archetypes.json';
import realKnowledge from '../../../public/data/travel-route-knowledge.json';

// Fixture pools (single-word name parts → deterministic names regardless of
// the rng draw, so identity assertions stay stable).
const ARCHETYPES = [
    {
        id: 'environmental', label: 'Environmental Hazard', description: 'raw country',
        dangerBias: 1, eventChanceBias: 0.02, eventWeights: { hazard: 2 },
        terrains: ['mountains', 'swamp', 'desert', 'tundra'], poiTypes: ['hazard'],
        namePrefixes: ['Bleak'], nameSuffixes: ['Expanse'],
    },
    {
        id: 'dungeon', label: 'Ruins & Underplaces', description: 'old places',
        dangerBias: 2, eventChanceBias: 0.02, eventWeights: { combat: 1.5 },
        terrains: [], poiTypes: ['dungeon', 'ruins'],
        namePrefixes: ['Sunken'], nameSuffixes: ['Underpass'],
    },
    {
        id: 'wilderness', label: 'Wilderness', description: 'open country',
        dangerBias: 0, eventChanceBias: 0, eventWeights: {},
        terrains: ['plains', 'forest', 'beach', 'hills'], poiTypes: [],
        namePrefixes: ['Open'], nameSuffixes: ['Verge'],
    },
];

const KNOWLEDGE = [
    { id: 'k-mtn-history', ability: 'History', dc: 13, revelation: 'Smuggler road lore.', terrains: ['mountains'], poiTypes: [] },
    { id: 'k-mtn-survival', ability: 'Survival', dc: 12, revelation: 'Safe traverse lore.', terrains: ['mountains'], poiTypes: [] },
    { id: 'k-ruins-history', ability: 'History', dc: 14, revelation: 'Fallen-king lore.', terrains: [], poiTypes: ['ruins'] },
    { id: 'k-plains-nature', ability: 'Nature', dc: 11, revelation: 'Grassland lore.', terrains: ['plains'], poiTypes: [] },
    { id: 'k-desert-survival', ability: 'Survival', dc: 13, revelation: 'Well lore.', terrains: ['desert'], poiTypes: [] },
];

const COLS = 12;
const ROWS = 9;
const START = { col: 1, row: 4 };
const END = { col: 10, row: 4 };

/** An empty-terrain board helper: every hex defaults to plains. */
function flatBoard() {
    return { hexCols: COLS, hexRows: ROWS, terrain: {}, pois: [] };
}

function paint(terrain, cols, rows, terrainId) {
    const next = { ...terrain };
    for (const row of rows) {
        for (const col of cols) {
            next[`${col},${row}`] = terrainId;
        }
    }
    return next;
}

const baseArgs = (overrides = {}) => ({
    start: START,
    end: END,
    boardId: 'test-board',
    pace: 'normal',
    archetypes: ARCHETYPES,
    knowledgePool: KNOWLEDGE,
    ...overrides,
});

describe('routeSeed', () => {
    it('is deterministic per (start, end, board) and varies with the board', () => {
        expect(routeSeed(START, END, 'board-a')).toBe(routeSeed(START, END, 'board-a'));
        expect(routeSeed(START, END, 'board-a')).not.toBe(routeSeed(START, END, 'board-b'));
        expect(routeSeed(START, END, 'board-a')).not.toBe(routeSeed({ col: 2, row: 4 }, END, 'board-a'));
    });
});

describe('overlapRatio', () => {
    it('measures the candidate\'s OWN hexes shared with the kept route', () => {
        const kept = [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 2, row: 0 }];
        expect(overlapRatio(kept, kept)).toBe(1);
        expect(overlapRatio([{ col: 0, row: 0 }], kept)).toBe(1);
        expect(overlapRatio([{ col: 5, row: 5 }], kept)).toBe(0);
        // Empty-candidate guard (no division by zero).
        expect(overlapRatio([], kept)).toBe(0);
        // 2 of 4 candidate hexes shared → 0.5 (below the 0.7 reject line)
        expect(overlapRatio(
            [{ col: 0, row: 0 }, { col: 1, row: 0 }, { col: 8, row: 8 }, { col: 9, row: 9 }],
            kept,
        )).toBe(0.5);
    });
});

describe('generateRouteCandidates — corridors (plan §1)', () => {
    it('offers a candidate on a flat board with a valid start→end corridor carrying the event-bias payload', () => {
        const candidates = generateRouteCandidates(baseArgs(flatBoard()));
        expect(candidates.length).toBeGreaterThanOrEqual(1);
        for (const c of candidates) {
            expect(c.hexes[0]).toEqual(START);
            expect(c.hexes[c.hexes.length - 1]).toEqual(END);
            expect(['direct', 'wary', 'alternative']).toContain(c.id);
            // The archetype is a row of the INJECTED pool (pass-through, not
            // fabricated content), and the payload the randomEventService
            // lanes read is normalised to their expected shapes.
            expect(ARCHETYPES.map(a => a.id)).toContain(c.archetype.id);
            expect(typeof c.archetype.eventChanceBias).toBe('number');
            expect(typeof c.archetype.eventWeights).toBe('object');
        }
        // First kept corridor is always Direct (the dedupe anchor).
        expect(candidates[0].id).toBe('direct');
        expect(new Set(candidates.map(c => c.id)).size).toBe(candidates.length);
    });

    it('Direct crosses a mountain wall (fewest hexes); Wary routes around it (longer, safer)', () => {
        // A partial wall (rows 2–6 of cols 5–6) — gaps above and below exist,
        // so the hazard-averse corridor genuinely detours instead of paying ×3.
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(board));
        const direct = candidates.find(c => c.id === 'direct');
        const wary = candidates.find(c => c.id === 'wary');
        expect(direct).toBeDefined();
        expect(wary).toBeDefined();
        const wallKeys = new Set(['5,2', '6,2', '5,3', '6,3', '5,4', '6,4', '5,5', '6,5', '5,6', '6,6']);
        const crossesWall = (hexes) => hexes.some(h => wallKeys.has(`${h.col},${h.row}`));
        expect(crossesWall(direct.hexes)).toBe(true);
        expect(crossesWall(wary.hexes)).toBe(false);
        expect(wary.hexes.length).toBeGreaterThan(direct.hexes.length);
    });

    it('Direct never enters water (the water law is unchanged — crossings stay deliberate)', () => {
        const board = { ...flatBoard(), terrain: paint({}, [4, 5, 6, 7], [3, 4, 5], 'water') };
        const candidates = generateRouteCandidates(baseArgs(board));
        for (const c of candidates.filter(c => c.id === 'direct')) {
            expect(c.hexes.some(h => board.terrain[`${h.col},${h.row}`] === 'water')).toBe(false);
        }
    });

    it('no candidate promises a drift-terrain hex (unknown id = impassable — fixpass#445)', () => {
        // A drift id ('ocean' — outside the 9 known set; the paint UI can
        // never author it, stored-map JSON can carry it) in a partial wall
        // across the straight line: every corridor kind must route around it.
        // The candidate's hexes ARE the proposed corridor the GM commits
        // (commitRoute carries the route identity; the party then steps hex
        // by hex), and the step lane refuses a drift hex (stepToHex →
        // effectiveHexCost → null) — a picker that offered one would promise
        // a step the party cannot take.
        const driftKeys = new Set(['5,2', '5,3', '5,4', '5,5', '5,6']);
        const board = { ...flatBoard(), terrain: paint({}, [5], [2, 3, 4, 5, 6], 'ocean') };
        const candidates = generateRouteCandidates(baseArgs(board));
        expect(candidates.length).toBeGreaterThanOrEqual(1);
        for (const c of candidates) {
            expect(c.hexes.some(h => driftKeys.has(`${h.col},${h.row}`))).toBe(false);
        }
        const direct = candidates.find(c => c.id === 'direct');
        expect(direct).toBeDefined();
        // Internal consistency: with no drift hex on the path, estHours
        // covers EVERY entered hex (the getHexTravelTime skip lane is no
        // longer load-bearing) — 2h per plains hex at normal pace
        // (hoursPerHex 2 × plains move cost 1.0, the R2 table).
        expect(direct.estHours).toBeCloseTo((direct.hexes.length - 1) * 2, 6);
    });

    it('declines honestly when drift terrain seals every corridor (the caller\'s today\'s-commit lane)', () => {
        // A FULL column of drift id (every row) between start and end: no
        // corridor kind has a domain through it — the generator returns []
        // (the established decline idiom: the feature declines the board),
        // and useTravelRoutePlanning falls back to setDestination (the plain
        // advisor target — the party steps hex by hex, and the step seam
        // refuses a drift hex via its own cost-null channel).
        const sealed = paint({}, [5], Array.from({ length: ROWS }, (_, r) => r), 'ocean');
        const board = { ...flatBoard(), terrain: sealed };
        expect(generateRouteCandidates(baseArgs(board))).toEqual([]);
    });

    it('every later candidate stays under the >70% dedupe line vs each earlier kept route', () => {
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(board));
        expect(candidates.length).toBeGreaterThanOrEqual(2);
        // The dedupe rule is asymmetric: candidate j is rejected when it
        // shares >70% of ITS OWN hexes with an earlier kept route — this
        // asserts the rule holds for every surviving pair, whichever kinds
        // dedupe leaves on this board.
        for (let j = 1; j < candidates.length; j += 1) {
            for (let i = 0; i < j; i += 1) {
                expect(overlapRatio(candidates[j].hexes, candidates[i].hexes)).toBeLessThanOrEqual(0.7);
            }
        }
    });

    it('adjacent A/B affords exactly ONE corridor (the dedupe edge — today\'s behavior)', () => {
        // Every corridor kind collapses onto the same 2-hex path; wary and
        // alternative are rejected by the >70% overlap rule.
        const candidates = generateRouteCandidates(baseArgs({ ...flatBoard(), end: { col: 2, row: 4 } }));
        expect(candidates).toHaveLength(1);
        expect(candidates[0].id).toBe('direct');
        expect(candidates[0].hexes).toHaveLength(2);
        expect(candidates[0].journeyChallenge).toBeNull();
    });

    it('returns [] when the archetype pool is unusable (the feature declines the board)', () => {
        expect(generateRouteCandidates(baseArgs({ ...flatBoard(), archetypes: [] }))).toEqual([]);
        expect(generateRouteCandidates(baseArgs({ ...flatBoard(), archetypes: 'not-an-array' }))).toEqual([]);
        expect(generateRouteCandidates(baseArgs({ ...flatBoard(), archetypes: [{ id: 'x' }] }))).toEqual([]);
    });
});

describe('generateRouteCandidates — identity + content (plan §2)', () => {
    it('is fully deterministic: same inputs → byte-identical candidates', () => {
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const a = generateRouteCandidates(baseArgs(board));
        const b = generateRouteCandidates(baseArgs(board));
        expect(a).toEqual(b);
    });

    it('the seeded stream actually feeds the names (multi-part pools vary by board)', () => {
        // The single-word fixture pools make names seed-invariant by
        // construction; this pins the seed→name leg with a multi-part pool:
        // across boards the generated names cannot all collapse to one string.
        const multiArch = [{
            ...ARCHETYPES[2],
            namePrefixes: ['Open', 'Wide', 'Quiet', 'Far'],
            nameSuffixes: ['Verge', 'Downs', 'Trail', 'Span'],
        }];
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const names = new Set();
        for (let i = 0; i < 10; i += 1) {
            const candidates = generateRouteCandidates(baseArgs({ ...board, boardId: `board-${i}`, archetypes: multiArch }));
            for (const c of candidates) names.add(c.name);
        }
        expect(names.size).toBeGreaterThan(1);
    });

    it('names come from the archetype pools (fixture pools are single-word → stable)', () => {
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(board));
        const direct = candidates.find(c => c.id === 'direct');
        // Direct over mountains: environmental affinity (×2) + danger bias 1
        // beats wilderness (plains-only affinity) — the LOTR shape: the short
        // road through harsh country IS the environmental crossing.
        expect(direct.archetype.id).toBe('environmental');
        expect(direct.name).toBe('Bleak Expanse');
    });

    it('Direct skews dangerous, Wary skews safe; danger is clamped 1–5', () => {
        const wall = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(wall));
        const direct = candidates.find(c => c.id === 'direct');
        const wary = candidates.find(c => c.id === 'wary');
        for (const c of candidates) {
            expect(Number.isInteger(c.danger)).toBe(true);
            expect(c.danger).toBeGreaterThanOrEqual(1);
            expect(c.danger).toBeLessThanOrEqual(5);
        }
        expect(direct.danger).toBeGreaterThan(wary.danger);
        // The long route is never fully safe (the 1-floor IS the law).
        expect(wary.danger).toBeGreaterThanOrEqual(1);
    });

    it('estimates hours at the party\'s pace over the entered hexes (canonical getHexTravelTime math)', () => {
        // RE-DERIVED against the R2 terrain table (owner ruling 2026-12-27):
        // plains move cost is now 1.0 (the old 0.75 floor is gone), so a
        // normal-pace hex = hoursPerHex 2 × 1.0 = 2h. 10-hex straight plains
        // corridor = 9 entered hexes × 2h = 18h (was 9 × 1.5 = 13.5).
        const candidates = generateRouteCandidates(baseArgs(flatBoard()));
        const direct = candidates.find(c => c.id === 'direct');
        expect(direct.estHours).toBeCloseTo(18, 6);
        // Horseback halves it: 18 / 2 = 9.
        const mounted = generateRouteCandidates(baseArgs({ ...flatBoard(), horseback: true }));
        expect(mounted.find(c => c.id === 'direct').estHours).toBeCloseTo(9, 6);
    });
});

describe('generateRouteCandidates — knowledge hooks (plan §2)', () => {
    it('filters the pool by the terrain the route crosses (≤2, distinct abilities, unrolled)', () => {
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(board));
        const direct = candidates.find(c => c.id === 'direct');
        const ids = direct.knowledge.map(h => h.id);
        expect(ids).toContain('k-mtn-history');
        expect(ids).toContain('k-mtn-survival');
        expect(ids).not.toContain('k-desert-survival');
        expect(direct.knowledge.length).toBeLessThanOrEqual(2);
        const abilities = direct.knowledge.map(h => h.ability);
        expect(new Set(abilities).size).toBe(abilities.length);
        for (const hook of direct.knowledge) {
            expect(hook.roll).toBeNull();
            expect(hook.success).toBeNull();
            expect(typeof hook.revelation).toBe('string');
            expect(Number.isFinite(hook.dc)).toBe(true);
        }
    });

    it('filters by adjacent POI types (the ruins-next-to-the-road hook)', () => {
        const board = {
            ...flatBoard(),
            terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains'),
            pois: [{ id: 'p1', type: 'ruins', col: 6, row: 3 }],
        };
        const candidates = generateRouteCandidates(baseArgs(board));
        const direct = candidates.find(c => c.id === 'direct');
        // Ruins adjacency pulls the dungeon archetype (affinity ×2 beats the
        // environmental pull when a real old place sits on the road).
        expect(direct.archetype.id).toBe('dungeon');
        // The knowledge pool now matches BOTH the mountains AND the ruins —
        // every picked hook must be one of the eligible rows (the ability
        // dedupe picks WHICH; eligibility is the contract).
        const eligible = new Set(['k-mtn-history', 'k-mtn-survival', 'k-ruins-history']);
        for (const hook of direct.knowledge) {
            expect(eligible.has(hook.id)).toBe(true);
        }
    });

    it('a POI-only match selects the POI hook end-to-end', () => {
        // Pool narrowed to the ruins hook alone: the ruins-adjacent Direct
        // route must carry it (terrain-only filtering would drop it).
        const board = {
            ...flatBoard(),
            pois: [{ id: 'p1', type: 'ruins', col: 5, row: 4 }],
            knowledgePool: [KNOWLEDGE.find(h => h.id === 'k-ruins-history')],
        };
        const candidates = generateRouteCandidates(baseArgs(board));
        const direct = candidates.find(c => c.id === 'direct');
        expect(direct.knowledge.map(h => h.id)).toEqual(['k-ruins-history']);
    });

    it('carries effectHint/effect only when the pool row authors them (both directions)', () => {
        const board = { ...flatBoard(), terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(board));
        const direct = candidates.find(c => c.id === 'direct');
        // Fixture rows author neither field — both stay absent (never an
        // empty string, never undefined-in-JSON).
        for (const hook of direct.knowledge) {
            expect(hook.effectHint).toBeUndefined();
            expect(hook.effect).toBeUndefined();
        }
        // A pool row that authors them passes both through untouched.
        const hinted = [
            { ...KNOWLEDGE[0], effectHint: 'Roll with advantage.', effect: 'firstChallengeSuccess' },
        ];
        const authored = generateRouteCandidates(baseArgs({ ...board, knowledgePool: hinted }));
        const authoredDirect = authored.find(c => c.id === 'direct');
        const hook = authoredDirect.knowledge.find(h => h.id === 'k-mtn-history');
        expect(hook).toBeDefined();
        expect(hook.effectHint).toBe('Roll with advantage.');
        expect(hook.effect).toBe('firstChallengeSuccess');
    });

    it('offers no hooks when nothing in the pool matches the route (honest emptiness)', () => {
        // A desert-only pool against a plains board: no match → [].
        const candidates = generateRouteCandidates(baseArgs({
            ...flatBoard(),
            knowledgePool: [KNOWLEDGE.find(h => h.id === 'k-desert-survival')],
        }));
        for (const c of candidates) {
            expect(c.knowledge).toEqual([]);
        }
    });
});

describe('generateRouteCandidates — journeyChallenge slot (plan §4)', () => {
    it('marks an INTERIOR mid-route hex on a high-danger route, never on a safe one', () => {
        // Every hex mountain: Direct is forced through the harshest country —
        // danger clamps to 5 and the slot fills.
        const harsh = { ...flatBoard(), terrain: paint({}, Array.from({ length: COLS }, (_, i) => i), Array.from({ length: ROWS }, (_, r) => r), 'mountains') };
        const candidates = generateRouteCandidates(baseArgs(harsh));
        const direct = candidates.find(c => c.id === 'direct');
        expect(direct.danger).toBe(5);
        expect(direct.journeyChallenge).not.toBeNull();
        const slot = direct.journeyChallenge.hex;
        expect(direct.hexes).toContainEqual(slot);
        expect(slot).not.toEqual(direct.hexes[0]);
        expect(slot).not.toEqual(direct.hexes[direct.hexes.length - 1]);
        // The flat-board direct route stays low-danger → no slot. Non-vacuity
        // guard: the flat board must really afford a <4-danger route so the
        // null-slot assertion below actually runs.
        const flat = generateRouteCandidates(baseArgs(flatBoard()));
        expect(flat.some(c => c.danger < 4)).toBe(true);
        for (const c of flat) {
            if (c.danger < 4) expect(c.journeyChallenge).toBeNull();
        }
    });
});

describe('ROUTE_CANDIDATE_COLORS', () => {
    it('holds three hues distinct from the gold committed path', () => {
        expect(ROUTE_CANDIDATE_COLORS).toHaveLength(3);
        expect(new Set(ROUTE_CANDIDATE_COLORS).size).toBe(3);
        for (const hue of ROUTE_CANDIDATE_COLORS) {
            expect(hue.toLowerCase()).not.toBe('#ffd700');
        }
    });
});

describe('real /data/ pool integrity (owner-reviewed content)', () => {
    it('ships shape-valid archetypes covering the plan\'s five kinds', () => {
        expect(Array.isArray(realArchetypes)).toBe(true);
        const ids = realArchetypes.map(a => a.id);
        expect(ids).toEqual(expect.arrayContaining(['environmental', 'infiltration', 'dungeon', 'social', 'wilderness']));
        for (const a of realArchetypes) {
            expect(typeof a.label).toBe('string');
            expect(typeof a.description).toBe('string');
            expect(Number.isFinite(a.dangerBias)).toBe(true);
            expect(Number.isFinite(a.eventChanceBias)).toBe(true);
            expect(Array.isArray(a.terrains)).toBe(true);
            expect(Array.isArray(a.poiTypes)).toBe(true);
            expect(a.namePrefixes.length).toBeGreaterThan(0);
            expect(a.nameSuffixes.length).toBeGreaterThan(0);
        }
    });

    it('ships shape-valid knowledge hooks covering EVERY terrain id (hooks are never dead content)', () => {
        expect(Array.isArray(realKnowledge)).toBe(true);
        const coveredTerrains = new Set(realKnowledge.flatMap(h => h.terrains));
        for (const t of TERRAIN_TYPES) {
            expect(coveredTerrains.has(t.id)).toBe(true);
        }
        for (const h of realKnowledge) {
            expect(typeof h.id).toBe('string');
            expect(['History', 'Religion', 'Survival', 'Nature', 'Arcana']).toContain(h.ability);
            expect(Number.isFinite(h.dc)).toBe(true);
            expect(typeof h.revelation).toBe('string');
            expect(Array.isArray(h.poiTypes)).toBe(true);
        }
        const ids = realKnowledge.map(h => h.id);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('generates candidates from the REAL pools on a mixed board', () => {
        const board = {
            ...flatBoard(),
            terrain: paint({}, [5, 6], [2, 3, 4, 5, 6], 'mountains'),
            pois: [{ id: 'p1', type: 'ruins', col: 6, row: 3 }],
        };
        const candidates = generateRouteCandidates(baseArgs({ ...board, archetypes: realArchetypes, knowledgePool: realKnowledge }));
        expect(candidates.length).toBeGreaterThanOrEqual(1);
        for (const c of candidates) {
            expect(typeof c.name).toBe('string');
            expect(c.name.length).toBeGreaterThan(0);
            expect(c.danger).toBeGreaterThanOrEqual(1);
            expect(c.knowledge.length).toBeLessThanOrEqual(2);
        }
    });
});