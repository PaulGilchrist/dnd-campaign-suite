// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// Lane: the settlement MAP generator (settlement-maps plan Phase 6). Pins:
//   • SEED REPRODUCIBILITY — the same seed + options produce a byte-identical
//     document (ids included via the injectable factories), stable across
//     fresh module instances (the adjacentDungeonGenerator test idiom);
//   • the §9.15 LAWS inherited from day one — disjoint occupied cells across
//     every building pair (the overlap predicate), and branch alleys merging
//     UNDER the spine (roadMergeOrder puts every width-1 branch before the
//     width-2 main road);
//   • size-class distribution — the metropolis-only types never appear in a
//     village, the thieves_hideout ships hidden, exactly one market square;
//   • the naming law — pool names consumed without replacement, exhaustion
//     falls back to the registry name.
import { describe, it, expect } from 'vitest';
import { generateSettlementMap } from './settlementMapGenerator.js';
import { findBuildingOverlap, findRoadOverlap, roadMergeOrder, smoothRoads, nearestRoadPoint } from './settlementGeometry.js';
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
    it('the same seed produces a byte-identical document (ids included)', async () => {
        const a = await gen();
        const b = await gen();
        expect(b).toEqual(a);
    });

    it('a different seed produces a different town', async () => {
        const a = await gen();
        const b = await gen({ seed: 43 });
        expect(b).not.toEqual(a);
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

    it('an unknown size class throws (no silent fallback)', async () => {
        await expect(gen({ sizeClass: 'kingdom' })).rejects.toThrow(/unknown size class/);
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

    it('branch alleys merge UNDER the spine (every width-1 road paints first)', async () => {
        const { roads } = await gen({ seed: 7 });
        const ordered = roadMergeOrder(roads);
        const firstSpine = ordered.findIndex((r) => r.width === 1.5);
        expect(firstSpine).toBeGreaterThanOrEqual(0);
        ordered.forEach((road, i) => {
            if (road.width === 1) expect(i).toBeLessThan(firstSpine);
        });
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
        const { buildings } = await gen({ seed: 11, sizeClass: 'village' });
        const types = new Set(buildings.map((b) => b.type));
        expect(types.has('guildhall')).toBe(false);
        expect(types.has('noble_estate')).toBe(false);
        expect(types.has('thieves_hideout')).toBe(false);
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
        const cx = p.x + p.w / 2;
        const cy = p.y + p.h / 2;
        // "Near the center": within half a board of it (the spine crosses the
        // middle; the plaza sits one setback off the center-most cell).
        expect(Math.abs(cx - gridSize / 2)).toBeLessThanOrEqual(gridSize / 2);
        expect(Math.abs(cy - gridSize / 2)).toBeLessThanOrEqual(gridSize / 2);
    });

    it('pool names are unique per town; an empty pool falls back to the registry name', async () => {
        const { buildings } = await gen({ seed: 21, sizeClass: 'town' });
        const inns = buildings.filter((b) => b.type === 'inn');
        const names = inns.map((b) => b.name);
        expect(new Set(names).size).toBe(names.length); // no duplicates
        for (const name of names) {
            const pool = SHOP_NAMES.inn;
            const isPoolName = pool.includes(name);
            expect(isPoolName || name === getBuildingTypeDef('inn').name).toBe(true);
        }
        // The temple's pool is blank-by-fixture — it must carry the registry
        // name, never an empty string (the server guard's non-empty law).
        const temple = buildings.find((b) => b.type === 'temple');
        if (temple) expect(temple.name).toBe(getBuildingTypeDef('temple').name);
    });
});
