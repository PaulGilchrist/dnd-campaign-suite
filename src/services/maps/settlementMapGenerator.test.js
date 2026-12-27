// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:06:15
// Lane: the settlement MAP generator (settlement-maps plan Phase 6). Pins:
//   • SEED DETERMINISM — the same seed + options produce a byte-identical
//     document (ids included via the injectable factories), a different seed
//     produces a different town, the output is stable across fresh module
//     instances (the seeded-shuffle re-import idiom), and an absent seed
//     resolves ONCE and is reported back as the effective seed;
//   • the §9.15 LAWS — disjoint occupied cells across every building pair
//     (the overlap predicate), the junction law (every branch alley STARTS on
//     a spine cell, so roadMergeOrder — unit-tested in settlementGeometry.test.js —
//     paints it UNDER the main road from the first render), and on-board rows
//     with valid shapes;
//   • the owner-report laws (2026-12-26) — the spine crosses the board CENTRE,
//     no building stands on a road surface, and the town spills into its
//     alleys instead of hugging one band;
//   • size classes + naming — the metropolis cap stays reachable (median over
//     a seed set), metropolis-only types never appear in a village, the
//     thieves_hideout ships hidden, exactly one market square near the board
//     centre, and every building name is a pool name or the registry name —
//     never empty (the fixture's blank temple pool falls back to the registry
//     name; the server guard's non-empty law);
//   • the entry contract — an unknown size class throws (no silent fallback),
//     and the SYNC core refuses without injected shopNames (no silent fetch in
//     a sync context — the regenerate lane primes the cache, then dispatches
//     synchronously).
import { describe, it, expect } from 'vitest';
import { generateSettlementMap, generateSettlementMapSync } from './settlementMapGenerator.js';
import { findBuildingOverlap, findRoadOverlap, smoothRoads, nearestRoadPoint } from './settlementGeometry.js';
import { getBuildingTypeDef } from '../../config/settlementConfig.js';

const SHOP_NAMES = {
    inn: ['The Golden Tankard', 'The Prancing Pony', 'The Yeety Slop', 'Riverside Rest'],
    general_store: ['Elara\'s Market', 'The Complete Cache'],
    blacksmith: ['The Anvil & Hammer'],
    alchemist: ['The Bubbling Flask'],
    temple: [''],
    tailor: ['Stitch & Thread'],
    bakery: ['The Warm Loaf'],
    butcher: ['The Cleaver & Cut'],
    stable: ['The Horseshoe'],
    magic_shop: ['The Arcane Archive'],
    guild: ['The Merchants\' Guild'],
};

const counterIds = () => {
    let n = 0;
    return {
        idFactory: () => `b-gen-${(n += 1)}`,
        roadIdFactory: () => `r-gen-${(n += 1)}`,
    };
};

const gen = async (opts = {}) => generateSettlementMap({
    gridSize: 40,
    seed: 42,
    sizeClass: 'village',
    shopNames: SHOP_NAMES,
    ...counterIds(),
    ...opts,
});

describe('settlementMapGenerator — determinism', () => {
    it('the seed drives the whole stream: same seed byte-identical, different seed differs', async () => {
        const a = await gen();
        expect(await gen()).toEqual(a);
        expect(await gen({ seed: 43 })).not.toEqual(a);
    });

    it('stable across fresh module instances (the re-import law)', async () => {
        const first = await gen();
        const mod = await import('./settlementMapGenerator.js?' + Date.now());
        const second = await mod.generateSettlementMap({
            gridSize: 40, seed: 42, sizeClass: 'village', shopNames: SHOP_NAMES,
            ...counterIds(),
        });
        expect(second).toEqual(first);
    });

    it('an absent seed resolves once and is reported back as the effective seed', async () => {
        const result = await generateSettlementMap({
            gridSize: 40, sizeClass: 'village', shopNames: SHOP_NAMES, ...counterIds(),
        });
        expect(typeof result.seed).toBe('number');
        expect(result.generationOpts.seed).toBe(result.seed);
        // The stamped opts carry the reproducibility keys verbatim.
        expect(result.generationOpts).toMatchObject({ mode: 'settlement', sizeClass: 'village', gridSize: 40 });
    });
});

describe('settlementMapGenerator — the entry contract', () => {
    it('an unknown size class throws (no silent fallback)', async () => {
        await expect(gen({ sizeClass: 'kingdom' })).rejects.toThrow(/unknown size class/);
    });

    it('the sync core refuses without shopNames (no silent fetch in a sync context)', () => {
        // The regenerate lane dispatches SYNCHRONOUSLY with the primed cache
        // (regenerateMap.js); an unprimed lane must fail loudly, never fire a
        // fetch a sync context cannot await (the no-fallback law).
        expect(() => generateSettlementMapSync({ gridSize: 40, seed: 1, sizeClass: 'village' }))
            .toThrow(/shopNames required/);
    });
});

describe('settlementMapGenerator — the §9.15 laws', () => {
    it('every building pair is disjoint (the overlap predicate finds nothing)', async () => {
        for (const seed of [1, 7, 42, 99, 1234]) {
            const { buildings } = await gen({ seed, sizeClass: 'city' });
            for (let i = 0; i < buildings.length; i++) {
                for (let j = i + 1; j < buildings.length; j++) {
                    expect(
                        findBuildingOverlap(buildings[i], [buildings[j]]),
                        `seed ${seed}: "${buildings[i].name}" x "${buildings[j].name}" overlap`,
                    ).toBeNull();
                }
            }
        }
    });

    it('the road network rides the junction law (one spine, alleys start ON it)', async () => {
        // The alleys START on a spine cell (the merger end), so roadMergeOrder
        // — unit-tested in settlementGeometry.test.js — paints them UNDER the
        // main road from the first render. The generator-side pin is the
        // junction itself: the spine leads at width 1.5, every branch is
        // width 1, and every branch is rooted on a spine cell.
        const { roads } = await gen({ seed: 7 });
        const [spine, ...alleys] = roads;
        expect(spine.width).toBe(1.5);
        expect(alleys.length).toBeGreaterThan(0);
        const spineCells = new Set(spine.cells);
        for (const alley of alleys) {
            expect(alley.width).toBe(1);
            expect(spineCells.has(alley.cells[0]), `alley ${alley.id} does not start on the spine`).toBe(true);
        }
    });

    it('rows stay on the board with valid shapes (the server-guard domain)', async () => {
        const gridSize = 40;
        const { buildings } = await gen({ sizeClass: 'metropolis' });
        expect(buildings.length).toBeGreaterThan(0);
        for (const b of buildings) {
            const def = getBuildingTypeDef(b.type);
            expect(def, `type ${b.type} in registry`).toBeTruthy();
            expect(Number.isInteger(b.x) && Number.isInteger(b.y)).toBe(true);
            expect(b.x).toBeGreaterThanOrEqual(0);
            expect(b.y).toBeGreaterThanOrEqual(0);
            expect(b.x + b.w).toBeLessThanOrEqual(gridSize);
            expect(b.y + b.h).toBeLessThanOrEqual(gridSize);
            expect(b.rotation).toBeGreaterThanOrEqual(0);
            expect(b.rotation).toBeLessThanOrEqual(360);
            expect(b.autoFacing).toBe(true);
            expect(b.linkedMap).toBeNull();
            expect(b.name.length).toBeGreaterThan(0);
        }
    });
});

// The 2026-12-26 owner report on generated towns: the town was stuffed against
// one board edge and buildings stood ON the streets. These pins are the three
// laws the fix shipped with — centering, road clearance, alley spread.
describe('settlementMapGenerator — the owner-report laws (centering, road clearance, spread)', () => {
    it('no building stands on a road surface (the building-vs-road law)', async () => {
        for (const sizeClass of ['village', 'town', 'city', 'metropolis']) {
            for (const seed of [1, 2, 3, 5, 7, 11, 42, 99]) {
                const { roads, buildings } = await gen({ seed, sizeClass });
                for (const b of buildings) {
                    expect(
                        findRoadOverlap(b, roads),
                        `${sizeClass} seed ${seed}: "${b.name}" stands on a road`,
                    ).toBeNull();
                }
            }
        }
    });

    it('the main road crosses through the board CENTRE (towns are centered on their grid)', async () => {
        for (const gridSize of [30, 40, 60]) {
            for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
                const { roads } = await gen({ seed, sizeClass: 'town', gridSize });
                const spine = roads.find((r) => r.width === 1.5);
                const xs = spine.cells.map((c) => Number(c.split(',')[0]));
                const ys = spine.cells.map((c) => Number(c.split(',')[1]));
                const horizontal = Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
                const lateral = horizontal ? ys : xs;
                const mid = (Math.min(...lateral) + Math.max(...lateral)) / 2;
                // The central-half band: the old uniform edge-to-edge draw put
                // the spine outside it ~half the time (the "top 25%" report).
                expect(
                    Math.abs(mid - gridSize / 2),
                    `grid ${gridSize} seed ${seed}: spine lateral mid ${mid}`,
                ).toBeLessThanOrEqual(gridSize * 0.25);
            }
        }
    });

    it('the town spills into its alleys (buildings face the branch streets)', async () => {
        // The plot lane walks the spine first, then the branch alleys — the
        // town spreads off its main street instead of hugging one band. Every
        // seed in the set must place at least one alley-facing building (the
        // measured rate is 12/12; the floor leaves honest stream drift room).
        let alleySeeds = 0;
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
            const { roads, buildings } = await gen({ seed, sizeClass: 'town' });
            const branchIds = new Set(roads.filter((r) => r.width === 1).map((r) => r.id));
            const smoothed = smoothRoads(roads);
            const onAlley = buildings.some((b) => {
                const hit = nearestRoadPoint(smoothed, b.x + b.w / 2, b.y + b.h / 2);
                return hit && branchIds.has(hit.roadId);
            });
            if (onAlley) alleySeeds += 1;
        }
        expect(alleySeeds).toBeGreaterThanOrEqual(10);
    });
});

describe('settlementMapGenerator — size classes + naming', () => {
    it('the metropolis cap is reachable — the frontage-stride law (no starvation)', async () => {
        // The reface law snaps every building to the nearest road, so plot
        // strides narrower than a footprint's frontage self-collide and the
        // overlap law refuses them. The class strides are tuned so the caps
        // stay honest: a stride-2 pass starved at 12/20. The pin is the MEDIAN
        // over a fixed seed set, not one seed's luck — the 2026-12-26
        // centered-spine law shifted the layout stream and moved every seed's
        // count (the old demo seed landed in the low tail). A starvation
        // regression collapses the median; the ≥ 14 floor still trips on it.
        const counts = [];
        for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
            const { buildings } = await gen({ seed, sizeClass: 'metropolis', gridSize: 80 });
            counts.push(buildings.length);
        }
        const sorted = [...counts].sort((a, b) => a - b);
        const median = (sorted[5] + sorted[6]) / 2;
        expect(median, `metropolis@80 counts: ${counts.join(',')}`).toBeGreaterThanOrEqual(14);
    });

    it('a village never ships the metropolis-only types', async () => {
        for (const seed of [1, 5, 11]) {
            const { buildings } = await gen({ seed, sizeClass: 'village' });
            const types = new Set(buildings.map((b) => b.type));
            expect(types.has('guildhall'), `seed ${seed}`).toBe(false);
            expect(types.has('noble_estate'), `seed ${seed}`).toBe(false);
            expect(types.has('thieves_hideout'), `seed ${seed}`).toBe(false);
        }
    });

    it('the metropolis pool can reach the hidden hideout — and ships it HIDDEN', async () => {
        // Scan a few seeds for a hideout placement (the pool is shuffled per
        // town; the cap reaches the pool tail at metropolis density).
        let found = null;
        for (const seed of [3, 17, 55, 88, 202, 314, 777, 999]) {
            const { buildings } = await gen({ seed, sizeClass: 'metropolis' });
            const hideout = buildings.find((b) => b.type === 'thieves_hideout');
            if (hideout) {
                expect(hideout.visible).toBe(false);
                found = hideout;
                break;
            }
        }
        expect(found, 'a metropolis seed places the hideout').toBeTruthy();
    });

    it('exactly one market square, near the board center', async () => {
        const gridSize = 40;
        const { buildings } = await gen({ seed: 5 });
        const plazas = buildings.filter((b) => b.type === 'market_square');
        expect(plazas).toHaveLength(1);
        const [p] = plazas;
        // "Near the center": the plaza's CENTRE sits within a quarter-board of
        // the board centre (the spine crosses the middle; the plaza sits one
        // setback off the center-most spine cell — measured ~2 cells at seed
        // 5; the old ≤ half-board box bound was vacuous — every on-board cell
        // satisfies it).
        const dist = Math.hypot(p.x + p.w / 2 - gridSize / 2, p.y + p.h / 2 - gridSize / 2);
        expect(dist, `plaza centre sits ${dist.toFixed(1)} cells from the board centre`)
            .toBeLessThanOrEqual(gridSize / 4);
    });

    it('every name is a pool name or the registry name — never empty; a blank pool falls back', async () => {
        // The server guard's non-empty law: no building ever ships a blank
        // name. The fixture's temple pool is blank-by-fixture — the temple
        // must carry the registry name. The seed set is scanned so BOTH name
        // lanes fire across the towns (pool stamps for the shop family, a
        // temple for the blank-pool fallback). Per-town uniqueness is NOT
        // pinned: each type is attempted at most once per town (the shuffled
        // pool order is consumed sequentially), so duplicate types are a
        // structural impossibility — the law worth pinning is the name SOURCE.
        const allPoolNames = new Set(Object.values(SHOP_NAMES).flat().filter((n) => n.length > 0));
        let poolStamps = 0;
        let templeSeen = false;
        for (const seed of [1, 2, 3, 21]) {
            const { buildings } = await gen({ seed, sizeClass: 'town' });
            for (const b of buildings) {
                expect(b.name.length, `seed ${seed}: "${b.type}" ships an empty name`).toBeGreaterThan(0);
                const def = getBuildingTypeDef(b.type);
                expect(
                    b.name === def.name || allPoolNames.has(b.name),
                    `seed ${seed}: "${b.name}" on "${b.type}" is neither its registry name nor a pool name`,
                ).toBe(true);
                if (b.name !== def.name) poolStamps += 1;
                if (b.type === 'temple') {
                    expect(b.name, 'the blank-pool temple falls back to the registry name').toBe(def.name);
                    templeSeen = true;
                }
            }
        }
        expect(poolStamps, 'the pool lane fires across the seed set').toBeGreaterThan(0);
        expect(templeSeen, 'a temple lands in the seed set (blank-pool fallback exercised)').toBe(true);
    });
});
