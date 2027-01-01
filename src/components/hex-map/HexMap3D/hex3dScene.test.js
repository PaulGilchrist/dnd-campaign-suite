// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
import { describe, it, expect } from 'vitest';
import {
    noiseAt,
    elevationAt,
    ridgeWeight,
    quantizeElevation,
    contourShade,
    collectRelief,
    chainRiverHexes,
    weatherParticlesFor,
    poiShapeSpec,
    labelSpriteLayout,
    labelHeightForSpan,
    aggregateCorner,
    edgeFaceCounts,
    skyGradientStops,
    TERRAIN_BASE,
    TERRAIN_RELIEF,
    CONTOUR_BAND,
} from './hex3dScene.js';
import { TERRAIN_TYPES, POI_TYPES, DEFAULT_TERRAIN } from '../../../config/outdoorConfig.js';

// Pure-lane unit tests for the hex 3D scene: everything the class builds on
// that needs no WebGL. Geometry/lifecycle is smoke-tested live (same posture
// as the indoor map3dScene), so only the deterministic helpers are pinned
// here. three.js is never imported (init()'s dynamic import never runs).
// Class-surface lanes (buildMap/getCensus/patch) live in
// ./hex3dScene.census.test.js; the React shell in ./HexMap3D.test.jsx.

describe('elevation model', () => {
    it('defines base + relief for every authored terrain type, mountains highest and water lowest', () => {
        for (const t of TERRAIN_TYPES) {
            expect(TERRAIN_BASE[t.id], `base for ${t.id}`).toBeTypeOf('number');
            expect(TERRAIN_RELIEF[t.id], `relief for ${t.id}`).toBeTypeOf('number');
        }
        const bases = Object.values(TERRAIN_BASE);
        expect(TERRAIN_BASE.mountains).toBe(Math.max(...bases));
        expect(TERRAIN_BASE.water).toBe(Math.min(...bases));
    });

    it('noiseAt is deterministic and bounded to [0,1)', () => {
        expect(noiseAt(3, 4)).toBe(noiseAt(3, 4));
        expect(noiseAt(3, 4)).not.toBe(noiseAt(9, -2));
        for (let q = 0; q < 12; q++) {
            for (let r = 0; r < 12; r++) {
                const v = noiseAt(q, r);
                expect(v).toBeGreaterThanOrEqual(0);
                expect(v).toBeLessThan(1);
            }
        }
    });

    it('elevationAt stays within base ± relief and defaults unknown ids', () => {
        for (let q = 0; q < 8; q++) {
            const e = elevationAt('mountains', q, 2);
            expect(e).toBeGreaterThanOrEqual(TERRAIN_BASE.mountains - TERRAIN_RELIEF.mountains);
            expect(e).toBeLessThanOrEqual(TERRAIN_BASE.mountains + TERRAIN_RELIEF.mountains);
        }
        expect(elevationAt('astral-sea', 1, 1)).toBeCloseTo(elevationAt(DEFAULT_TERRAIN, 1, 1));
        expect(elevationAt(undefined, 1, 1)).toBeCloseTo(elevationAt(DEFAULT_TERRAIN, 1, 1));
    });

    it('ridgeWeight corrugates only spines: 1 in a massif, 0 on the flat', () => {
        const massif = { '5,5': 'mountains', '5,6': 'mountains', '6,5': 'hills' };
        expect(ridgeWeight(5, 5, massif)).toBe(1);          // mountain with mountain neighbours
        expect(ridgeWeight(6, 5, massif)).toBeCloseTo(0.55); // hill riding the spine's shoulder
        expect(ridgeWeight(7, 5, massif)).toBe(0);           // one step too far — flat
        expect(ridgeWeight(0, 0, {})).toBe(0);               // open plains — flat
    });

    it('quantizeElevation terraces onto CONTOUR_BAND steps (the contour lines)', () => {
        expect(quantizeElevation(0)).toBe(CONTOUR_BAND / 2); // floored, never below zero
        expect(quantizeElevation(-40)).toBe(CONTOUR_BAND / 2);
        expect(quantizeElevation(CONTOUR_BAND * 3 + 3) % CONTOUR_BAND).toBe(CONTOUR_BAND / 2);
        // Monotone: higher input never lowers the terrace.
        let prev = -1;
        for (let e = 0; e <= 200; e += 3) {
            const y = quantizeElevation(e);
            expect(y).toBeGreaterThanOrEqual(prev);
            prev = y;
        }
    });

    it('contourShade darkens alternate terrace bands', () => {
        const even = contourShade(quantizeElevation(TERRAIN_BASE.plains));
        const nextBand = contourShade(quantizeElevation(TERRAIN_BASE.plains) + CONTOUR_BAND);
        const sameBand = contourShade(quantizeElevation(TERRAIN_BASE.plains) + 2);
        expect(even).toBe(sameBand);
        expect(nextBand).not.toBe(even);
        expect(Math.min(even, nextBand)).toBeGreaterThan(0.5);
        expect(Math.max(even, nextBand)).toBe(1);
    });
});

describe('collectRelief', () => {
    it('produces one center per hex with terraced-ready samples', () => {
        const { centers } = collectRelief(4, 3, { '1,1': 'mountains' });
        expect(centers.size).toBe(12);
        const peak = centers.get('1,1');
        expect(peak.id).toBe('mountains');
        expect(peak.e).toBeCloseTo(elevationAt('mountains', 1, 1, { '1,1': 'mountains' }));
        expect(peak.rgb.r).toBeGreaterThan(0);
        // Unset hexes default to plains terrain.
        expect(centers.get('0,0').id).toBe(DEFAULT_TERRAIN);
    });

    it('merges shared hex corners into multi-sample lists (topography continuity)', () => {
        const { corners } = collectRelief(3, 3, {});
        const counts = [...corners.values()].map((s) => s.length);
        // Interior junctions merge (2–3 hexes meet); border tips stand alone.
        expect(counts.some((n) => n > 1)).toBe(true);
        expect(counts.some((n) => n === 1)).toBe(true);
        expect(Math.max(...counts)).toBeLessThanOrEqual(3);
        // Conservation: every hex contributes exactly 6 corner samples.
        expect(counts.reduce((a, b) => a + b, 0)).toBe(9 * 6);
    });
});

describe('aggregateCorner (shoreline law)', () => {
    const sample = (id, e, rgb) => ({ id, e, rgb, x: 0, z: 0 });
    const GREEN = { r: 120, g: 160, b: 90 };
    const BLUE = { r: 60, g: 120, b: 200 };

    it('averages pure corners: land gradients blend, pure water stays water', () => {
        const out = aggregateCorner([sample('plains', 20, GREEN), sample('plains', 20, GREEN), sample('forest', 30, GREEN)]);
        expect(out.e).toBeCloseTo((20 + 20 + 30) / 3, 6);
        // Linear-space mean of identical samples equals the single-sample value.
        const single = aggregateCorner([sample('plains', 20, GREEN)]);
        const same = aggregateCorner([sample('plains', 20, GREEN), sample('plains', 20, GREEN), sample('plains', 20, GREEN)]);
        expect(same.rgb.r).toBeCloseTo(single.rgb.r, 9);
        expect(out.rgb.r).toBeCloseTo(single.rgb.r, 6); // identical tint → mean is that tint
        // Pure water (no land samples) rides the averaging branch too — no snap
        // side effects even when the water samples disagree (mean, not first pick).
        const water = aggregateCorner([sample('water', 4, BLUE), sample('water', 6, BLUE)]);
        expect(water.e).toBe(5);
    });

    it('snaps mixed water/land corners to the majority side (crisp shoreline)', () => {
        // 2 water of 3 → water wins: elevation and tint come from a water sample.
        const waterWins = aggregateCorner([sample('water', 4, BLUE), sample('water', 4, BLUE), sample('beach', 12, GREEN)]);
        expect(waterWins.e).toBe(4);
        // 1 water of 3 → land wins.
        const landWins = aggregateCorner([sample('water', 4, BLUE), sample('beach', 12, GREEN), sample('plains', 20, GREEN)]);
        expect(landWins.e).toBe(12);
        // Tie (2 of 4) goes to water so lakes never erode at narrow corners.
        const tie = aggregateCorner([
            sample('water', 4, BLUE), sample('water', 4, BLUE),
            sample('plains', 20, GREEN), sample('plains', 20, GREEN),
        ]);
        expect(tie.e).toBe(4);
    });
});

describe('edgeFaceCounts (skirt rim source)', () => {
    it('counts each undirected edge by its referencing triangles, keyed canonically (a<b)', () => {
        // Two triangles sharing edge 1-2: the shared edge reads 2, the rest 1.
        const counts = edgeFaceCounts([0, 1, 2, 2, 1, 3]);
        expect(counts.get('1|2')).toBe(2);
        expect(counts.get('0|1')).toBe(1);
        expect(counts.get('0|2')).toBe(1);
        expect(counts.get('1|3')).toBe(1);
        expect(counts.get('2|3')).toBe(1);
        // Reversed winding keys the shared edge identically (0|3, never 3|0).
        const flipped = edgeFaceCounts([3, 0, 1, 0, 3, 2]);
        expect([...flipped.keys()].sort()).toEqual(['0|1', '0|2', '0|3', '1|3', '2|3']);
        expect(flipped.get('0|3')).toBe(2);
    });

    it('marks a closed surface edge-free: every edge shared by exactly two faces', () => {
        // Tetrahedron: 4 triangles, 6 edges, all count 2 → no skirt rim.
        const counts = edgeFaceCounts([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]);
        expect(counts.size).toBe(6);
        expect([...counts.values()].every((n) => n === 2)).toBe(true);
    });
});

describe('weatherParticlesFor', () => {
    it('maps weatherService icons to particle lanes; only a truly icon-less sky stays particle-free', () => {
        const lane = (icon) => weatherParticlesFor({ icon });
        expect(lane('cloud-rain')).toBe('rain');
        expect(lane('bolt')).toBe('rain');
        expect(lane('snowflake')).toBe('snow');
        expect(lane('smog')).toBe('fog');
        // 2027-01-01 parity lanes (owner decision): the 2D OVERLAY_CONFIG
        // particle languages — cloud shadow drift, wind gust streaks, extreme
        // storm front — now have 3D treatments; they are no longer the null
        // gap this pin recorded pre-parity.
        expect(lane('cloud')).toBe('cloud');
        expect(lane('wind')).toBe('wind');
        expect(lane('triangle-exclamation')).toBe('extreme');
        // Only clear's sun stays particle-free.
        expect(lane('sun')).toBeNull();
        // No weather object at all is honest null, never a throw.
        expect(weatherParticlesFor(null)).toBeNull();
        expect(weatherParticlesFor(undefined)).toBeNull();
    });
});

describe('poiShapeSpec', () => {
    it('gives every POI_TYPES id a non-empty, well-formed part list', () => {
        for (const poi of POI_TYPES) {
            const parts = poiShapeSpec(poi.id);
            expect(parts.length, `parts for ${poi.id}`).toBeGreaterThan(0);
            for (const part of parts) {
                expect(['cone', 'cylinder', 'box']).toContain(part.shape);
                expect(part.cy).toBeTypeOf('number');
                expect(part.h).toBeGreaterThan(0);
                expect(part.color).toBeTypeOf('number');
            }
        }
    });

    it('falls back to a grey box for unknown types (never an empty group)', () => {
        const parts = poiShapeSpec('void-gate');
        expect(parts).toHaveLength(1);
        expect(parts[0].shape).toBe('box');
    });
});

describe('chainRiverHexes', () => {
    // Chains carry RAW members: the renderer decomposes them into corridor
    // segments (decomposeHexChain builds its own adjacency from the member
    // set), so member ORDER is not the contract — membership is.
    const members = (chain) => new Set(chain.map((h) => `${h.col},${h.row}`));

    it('flood-fills connected keys into ONE raw chain of numeric {col,row} members', () => {
        const chains = chainRiverHexes(['0,0', '1,0', '2,0'], 10, 10);
        expect(chains).toHaveLength(1);
        expect(members(chains[0])).toEqual(new Set(['0,0', '1,0', '2,0']));
        expect(chains[0].every((h) => Number.isInteger(h.col) && Number.isInteger(h.row))).toBe(true);
    });

    it('keeps every hex of a branching chain (no spine truncation)', () => {
        // bug-river-branches-dropped-by-orderHexPath: chains used to come back
        // pre-ordered through orderHexPath, dropping every hex past a junction
        // (Faerûn lost 61 of 234). Chains now carry RAW members; the renderers
        // decompose them into corridor segments (decomposeHexChain).
        const chains = chainRiverHexes(['3,5', '4,5', '5,5', '6,5', '5,6', '5,7', '5,8'], 10, 10);
        expect(chains).toHaveLength(1);
        expect(chains[0]).toHaveLength(7);
        expect(members(chains[0]))
            .toEqual(new Set(['3,5', '4,5', '5,5', '6,5', '5,6', '5,7', '5,8']));
    });

    it('keeps disconnected groups separate; a lone hex stays its own length-1 chain', () => {
        const chains = chainRiverHexes(['0,0', '1,0', '7,7'], 10, 10);
        expect(chains).toHaveLength(2);
        expect(chains.map((c) => c.length).sort()).toEqual([1, 2]);
        // The pool lane: an isolated hex is a chain of exactly one member.
        const solo = chainRiverHexes(['4,4'], 10, 10);
        expect(solo).toHaveLength(1);
        expect(solo[0]).toHaveLength(1);
    });

    it('ignores out-of-bounds neighbours and tolerates empty input', () => {
        const chains = chainRiverHexes(['0,0', '0,1'], 1, 10);
        expect(chains).toHaveLength(1);
        expect(chains[0]).toHaveLength(2);
        expect(chainRiverHexes([], 10, 10)).toEqual([]);
        expect(chainRiverHexes(undefined, 10, 10)).toEqual([]);
    });
});

describe('label sizing & sprite layout', () => {
    it('scales world label height with board span (screen-constant at default framing)', () => {
        expect(labelHeightForSpan(1830)).toBeCloseTo(1830 * 0.015, 6);
        // Monotone: a bigger board always gets bigger world labels.
        expect(labelHeightForSpan(4000)).toBeGreaterThan(labelHeightForSpan(1000));
    });

    it('keeps the legacy 512×128 canvas + 64×16 sprite for short names; an explicit world height rides through', () => {
        const l = labelSpriteLayout(200);
        expect(l.canvasWidth).toBe(512);
        expect(l.canvasHeight).toBe(128);
        expect(l.centerX).toBe(256);
        expect(l.centerY).toBe(64);
        expect(l.spriteScaleX).toBe(64);
        expect(l.spriteScaleY).toBe(16); // the default world height for short names
        // The span law's output rides through the explicit parameter unchanged.
        expect(labelSpriteLayout(100, 32).spriteScaleY).toBe(32);
    });

    it('widens the canvas past text + outline + padding for long names', () => {
        // The clip regression (CV 2026-11-05): names wider than the old fixed
        // 512px canvas lost their first/last glyphs ("he Watcher Ston").
        const l = labelSpriteLayout(620); // "The Watcher Stone" at bold 64px
        expect(l.canvasWidth).toBeGreaterThanOrEqual(620 + 10 + 24 * 2);
        expect(l.centerX).toBe(l.canvasWidth / 2);
        // Half the outline + padding survives on each side of the glyphs.
        expect(l.centerX - 620 / 2).toBeGreaterThanOrEqual(24 + 5);
    });

    it('keeps sprite aspect proportional to canvas aspect at any world height (no stretch)', () => {
        for (const w of [100, 512, 620, 1200]) {
            for (const h of [16, 32]) {
                const l = labelSpriteLayout(w, h);
                expect(l.spriteScaleX / l.spriteScaleY).toBeCloseTo(l.canvasWidth / l.canvasHeight, 6);
                expect(l.spriteScaleY).toBe(h); // glyph height constant per lane
            }
        }
    });
});
// Sky mood palette (backlog 2026-12-31 sky-mood lane): the hex diorama's
// cool highland-teal identity, pinned at the pure seam _makeSkyTexture
// paints from. The seam law (table rim fade meets the backdrop horizon) is
// carried by the stop list itself — the last two stops share SKY_HORIZON.
describe('sky mood palette (hex identity)', () => {
    it('pins the gradient stops: zenith band, horizon reached by 10% of frame height', () => {
        const stops = skyGradientStops();
        expect(stops.map((s) => s.offset)).toEqual([0, 0.1, 1]);
        expect(stops[0].color).not.toBe(stops[1].color);
        // Seam law: the backdrop and the table rim fade share ONE horizon tone.
        expect(stops[1].color).toBe(stops[2].color);
    });

    it('is deterministic across calls (the texture build never drifts)', () => {
        expect(skyGradientStops()).toEqual(skyGradientStops());
    });

    it('carries the cool highland-teal identity: horizon mist reads blue/green over red', () => {
        const horizon = skyGradientStops()[1].color;
        const r = (horizon >> 16) & 0xff;
        const g = (horizon >> 8) & 0xff;
        const b = horizon & 0xff;
        expect(b).toBeGreaterThan(r); // teal mist, never the settlement's warm cream
        expect(g).toBeGreaterThan(r);
    });
});
