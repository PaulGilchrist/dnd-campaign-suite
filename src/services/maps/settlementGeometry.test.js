// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:06:02
// Settlement geometry — the PURE seam every settlement surface consumes
// (settlement-maps plan §3.2): cell keys, the free-angle rotation convention
// (owner ruling 2026-12-16: 0° = door faces grid SOUTH, positive = clockwise
// on screen, normal(r) = (-sin r, cos r)), rotated-footprint occupancy
// rasterization, Catmull-Rom road smoothing, the nearest-road query and the
// auto-facing / anchor placement laws. The 2D layers, drag guards and the
// generator own no math of their own — these pins ARE the contract.

import { describe, it, expect } from 'vitest';
import {
    cellKey,
    parseCellKey,
    normalizeRotation,
    doorNormal,
    buildingCenter,
    buildingCorners,
    pointInBuilding,
    occupiedCells,
    footprintFeet,
    isAdjacentToBuilding,
    findBuildingOverlap,
    findRoadOverlap,
    smoothRoadCenterline,
    smoothRoads,
    roadMergeOrder,
    roadRenderPoints,
    nearestRoadPoint,
    autoFacingRotation,
    anchorForFacing,
} from './settlementGeometry.js';
import { ROAD_SETBACK_CELLS } from '../../config/settlementConfig.js';

const building = (over = {}) => ({ id: 'b1', x: 4, y: 6, w: 4, h: 3, rotation: 0, ...over });

describe('cell keys', () => {
    it('round-trips non-negative "x,y" addresses', () => {
        expect(cellKey(7, 2)).toBe('7,2');
        expect(parseCellKey('7,2')).toEqual({ x: 7, y: 2 });
        expect(parseCellKey('0,0')).toEqual({ x: 0, y: 0 });
    });

    it('refuses everything that is not a grid address', () => {
        expect(parseCellKey('a,b')).toBeNull();
        expect(parseCellKey('-1,2')).toBeNull();
        expect(parseCellKey('1')).toBeNull();
        expect(parseCellKey('1,2,3')).toBeNull();
        expect(parseCellKey(42)).toBeNull();
        expect(parseCellKey(null)).toBeNull();
    });
});

describe('rotation convention', () => {
    it('normalizes any degree into 0..360', () => {
        expect(normalizeRotation(0)).toBe(0);
        expect(normalizeRotation(370)).toBe(10);
        expect(normalizeRotation(-90)).toBe(270);
        expect(normalizeRotation(720)).toBe(0);
    });

    it('pins the door-normal law: 0° south, 90° west, 180° north, 270° east (screen y-down, clockwise positive)', () => {
        const near = (v, x, y) => { expect(v.x).toBeCloseTo(x, 9); expect(v.y).toBeCloseTo(y, 9); };
        near(doorNormal(0), 0, 1);
        near(doorNormal(90), -1, 0);
        near(doorNormal(180), 0, -1);
        near(doorNormal(270), 1, 0);
        near(doorNormal(360), 0, 1);
    });

    it('buildingCorners keeps the center fixed and swaps the bounding box at 90°', () => {
        const b = building(); // 4×3 at anchor (4,6) → center (6, 7.5)
        const c = buildingCenter(b);
        expect(c).toEqual({ x: 6, y: 7.5 });

        const straight = buildingCorners(b);
        expect(Math.min(...straight.map(p => p.x))).toBeCloseTo(4, 9);
        expect(Math.max(...straight.map(p => p.x))).toBeCloseTo(8, 9);
        expect(Math.min(...straight.map(p => p.y))).toBeCloseTo(6, 9);
        expect(Math.max(...straight.map(p => p.y))).toBeCloseTo(9, 9);

        const turned = buildingCorners({ ...b, rotation: 90 });
        // Rotated 90° about the center: the 4-wide × 3-deep box becomes 3-wide × 4-deep.
        expect(Math.max(...turned.map(p => p.x)) - Math.min(...turned.map(p => p.x))).toBeCloseTo(3, 9);
        expect(Math.max(...turned.map(p => p.y)) - Math.min(...turned.map(p => p.y))).toBeCloseTo(4, 9);
        const cx = (Math.min(...turned.map(p => p.x)) + Math.max(...turned.map(p => p.x))) / 2;
        const cy = (Math.min(...turned.map(p => p.y)) + Math.max(...turned.map(p => p.y))) / 2;
        expect(cx).toBeCloseTo(6, 9);
        expect(cy).toBeCloseTo(7.5, 9);
    });
});

describe('pointInBuilding / occupiedCells', () => {
    it('0° occupancy is EXACTLY the anchor rectangle (cell centers inside)', () => {
        const cells = occupiedCells(building()); // x 4..7, y 6..8
        expect(cells.size).toBe(4 * 3);
        for (let gx = 4; gx <= 7; gx++) {
            for (let gy = 6; gy <= 8; gy++) expect(cells.has(cellKey(gx, gy))).toBe(true);
        }
        expect(cells.has(cellKey(3, 6))).toBe(false);
        expect(cells.has(cellKey(8, 6))).toBe(false);
        expect(cells.has(cellKey(4, 9))).toBe(false);
    });

    it('90° occupancy is the w/h-swapped box about the same center', () => {
        const cells = occupiedCells(building({ rotation: 90 }));
        // Center (6, 7.5); the rotated box spans x 4.5..7.5, y 5.5..9.5 →
        // cell centers land on gx 4..7 × gy 5..9 (boundary centers included
        // by the pointInBuilding epsilon law).
        expect(cells.size).toBe(4 * 5);
        expect(cells.has(cellKey(4, 5))).toBe(true);
        expect(cells.has(cellKey(7, 9))).toBe(true);
        expect(cells.has(cellKey(3, 5))).toBe(false);
        expect(cells.has(cellKey(8, 9))).toBe(false);
    });

    it('45° occupancy stays inside the axis-aligned bounding box and covers the inner core', () => {
        const b = building({ rotation: 45 });
        const cells = occupiedCells(b);
        const corners = buildingCorners(b);
        const minX = Math.min(...corners.map(p => p.x));
        const maxX = Math.max(...corners.map(p => p.x));
        const minY = Math.min(...corners.map(p => p.y));
        const maxY = Math.max(...corners.map(p => p.y));
        expect(cells.size).toBeGreaterThan(0);
        for (const key of cells) {
            const { x, y } = parseCellKey(key);
            expect(x + 0.5).toBeGreaterThanOrEqual(minX - 1);
            expect(x + 0.5).toBeLessThanOrEqual(maxX + 1);
            expect(y + 0.5).toBeGreaterThanOrEqual(minY - 1);
            expect(y + 0.5).toBeLessThanOrEqual(maxY + 1);
        }
        // The center cell region is always covered.
        expect(pointInBuilding(b, buildingCenter(b).x, buildingCenter(b).y)).toBe(true);
    });

    it('pointInBuilding is exact on the boundary and outside it', () => {
        const b = building(); // [4,8]×[6,9]
        expect(pointInBuilding(b, 4, 6)).toBe(true);   // corner
        expect(pointInBuilding(b, 8, 9)).toBe(true);   // opposite corner
        expect(pointInBuilding(b, 3.999, 7.5)).toBe(false);
        expect(pointInBuilding(b, 6, 9.001)).toBe(false);
    });
});

describe('footprintFeet', () => {
    it('converts cells through the doc’s OWN feetPerCell', () => {
        expect(footprintFeet(building({ w: 4, h: 3 }), 10)).toEqual({ wFeet: 40, hFeet: 30 });
        expect(footprintFeet(building({ w: 2, h: 2 }), 5)).toEqual({ wFeet: 10, hFeet: 10 });
    });
});

describe('smoothRoadCenterline', () => {
    it('passes a one-cell stub through as its center point (no invented geometry)', () => {
        expect(smoothRoadCenterline(['3,4'])).toEqual([{ x: 3.5, y: 4.5 }]);
        expect(smoothRoadCenterline([])).toEqual([]);
    });

    it('dedupes consecutive duplicate cells before smoothing', () => {
        const deduped = smoothRoadCenterline(['1,1', '1,1', '2,1', '2,1', '3,1']);
        const plain = smoothRoadCenterline(['1,1', '2,1', '3,1']);
        expect(deduped).toEqual(plain);
    });

    it('a straight run stays collinear with exact endpoints', () => {
        const pts = smoothRoadCenterline(['0,5', '1,5', '2,5', '3,5']);
        expect(pts[0]).toEqual({ x: 0.5, y: 5.5 });
        expect(pts[pts.length - 1]).toEqual({ x: 3.5, y: 5.5 });
        for (const p of pts) expect(p.y).toBeCloseTo(5.5, 9);
    });

    it('a curved run keeps exact endpoints and interpolates every stored cell center', () => {
        const pts = smoothRoadCenterline(['0,0', '2,0', '2,2', '4,2']);
        expect(pts[0]).toEqual({ x: 0.5, y: 0.5 });
        expect(pts[pts.length - 1]).toEqual({ x: 4.5, y: 2.5 });
        // Catmull-Rom interpolates the stored points: the two middle cell
        // centers lie exactly on the drawn curve — an L bends THROUGH its
        // corner, never around it.
        const hits = (x, y) => pts.some((p) => Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9);
        expect(hits(2.5, 0.5)).toBe(true);
        expect(hits(2.5, 2.5)).toBe(true);
    });

    it('skips unparseable cells without throwing (render-side leniency; the server guard owns refusal)', () => {
        expect(smoothRoadCenterline(['nope', '1,1', '2,1'])).toEqual(smoothRoadCenterline(['1,1', '2,1']));
    });
});

describe('smoothRoads / nearestRoadPoint', () => {
    const roads = smoothRoads([
        { id: 'r1', cells: ['2,10', '3,10', '4,10', '5,10'] },  // horizontal
        { id: 'r2', cells: ['20,2', '20,3', '20,4'] },          // vertical, far away
    ]);

    it('carries the road id, its width (documented default when absent) and a sampled centerline per row', () => {
        expect(roads.map(r => r.id)).toEqual(['r1', 'r2']);
        expect(roads[0].points.length).toBeGreaterThan(4);
        expect(roads[0].width).toBe(1); // DEFAULT_ROAD_WIDTH — the render law's default
        const wide = smoothRoads([{ id: 'r3', cells: ['2,10', '3,10'], width: 2 }]);
        expect(wide[0].width).toBe(2);
    });

    it('finds the nearest point with its segment tangent (horizontal road → unit x tangent)', () => {
        const hit = nearestRoadPoint(roads, 3.5, 13);
        expect(hit.roadId).toBe('r1');
        expect(hit.point.x).toBeCloseTo(3.5, 6);
        expect(hit.point.y).toBeCloseTo(10.5, 6);
        expect(Math.abs(hit.tangent.x)).toBeCloseTo(1, 6);
        expect(hit.tangent.y).toBeCloseTo(0, 6);
        expect(hit.distance).toBeCloseTo(2.5, 6);
        expect(hit.halfWidth).toBeCloseTo(0.5, 6); // width-1 default
    });

    it('picks the CLOSEST road — segment or clamped end — and reports its surface half width', () => {
        const mixed = smoothRoads([
            { id: 'thin', cells: ['2,10', '3,10', '4,10', '5,10'] },           // centerline y=10.5, half width 0.5
            { id: 'wide', cells: ['2,14', '3,14', '4,14', '5,14'], width: 2 }, // centerline y=14.5, half width 1
        ]);
        // Mid-span query: thin is nearer (1.5 vs 2.5).
        const near = nearestRoadPoint(mixed, 3.5, 12);
        expect(near.roadId).toBe('thin');
        expect(near.halfWidth).toBeCloseTo(0.5, 6);
        // Past both roads' ends: the clamped endpoint projections still pick
        // the closest (thin at 2.5 vs wide at ~4.7).
        expect(nearestRoadPoint(mixed, 8, 10.5).roadId).toBe('thin');
        // Near the wide road: its own surface reach rides along (the facing
        // math clears the SURFACE, not just the centerline).
        const byWide = nearestRoadPoint(mixed, 3.5, 15);
        expect(byWide.roadId).toBe('wide');
        expect(byWide.halfWidth).toBeCloseTo(1, 6);
    });

    it('returns null with no roads or no usable segments', () => {
        expect(nearestRoadPoint([], 1, 1)).toBeNull();
        expect(nearestRoadPoint(smoothRoads([{ id: 'stub', cells: ['1,1'] }]), 1, 1)).toBeNull();
    });
});

describe('autoFacingRotation', () => {
    it('faces a building SOUTH of a horizontal road NORTH (door normal (0,-1) → 180°)', () => {
        const roads = smoothRoads([{ id: 'r', cells: ['2,10', '3,10', '4,10', '5,10'] }]);
        const b = building({ x: 4, y: 13, w: 2, h: 2 }); // center (5, 14), road at y≈10.5
        expect(autoFacingRotation(b, roads)).toBeCloseTo(180, 6);
    });

    it('faces a building WEST of a vertical road EAST (door normal (1,0) → 270°)', () => {
        const roads = smoothRoads([{ id: 'r', cells: ['10,2', '10,3', '10,4', '10,5'] }]);
        const b = building({ x: 6, y: 4, w: 2, h: 2 }); // center (7, 5), road at x≈10.5
        expect(autoFacingRotation(b, roads)).toBeCloseTo(270, 6);
    });

    it('returns null with no roads and when the center sits exactly on one', () => {
        const roads = smoothRoads([{ id: 'r', cells: ['2,10', '3,10', '4,10'] }]);
        expect(autoFacingRotation(building(), [])).toBeNull();
        const onRoad = building({ x: 2.5, y: 9.5, w: 1, h: 1 }); // center exactly (3, 10)... road centers y=10.5
        expect(autoFacingRotation(onRoad, roads)).not.toBeNull();
        const centered = building({ x: 2.5, y: 10, w: 1, h: 1 }); // center exactly (3, 10.5) = road centerline
        expect(autoFacingRotation(centered, roads)).toBeNull();
    });
});

describe('anchorForFacing', () => {
    it('places a 180°-faced (door north) building behind the road SURFACE — half width + setback, at every street width', () => {
        const b = building({ x: 0, y: 0, w: 4, h: 3, rotation: 180 });
        // A width-1 road: its surface reaches 0.5 cells from the centerline.
        const anchor = anchorForFacing(b, { point: { x: 10, y: 10 }, halfWidth: 0.5 });
        // support 1.5 + halfWidth 0.5 + setback 0.5 = 2.5 from the centerline
        // → center (10, 12.5) → anchor (8, 11).
        expect(anchor.x).toBeCloseTo(8, 6);
        expect(anchor.y).toBeCloseTo(11, 6);
        // The whole footprint sits behind the road's surface edge.
        for (const corner of buildingCorners({ ...b, ...anchor })) {
            expect(corner.y).toBeGreaterThanOrEqual(10 + 0.5 + ROAD_SETBACK_CELLS - 1e-9);
        }
        // A width-2 street pushes the anchor a FULL half width further back
        // (the frontage never sits on the cobbles): support 1.5 + 1.0 + 0.5 =
        // 3.0 → center (10, 13) → anchor (8, 11.5).
        const wide = anchorForFacing(b, { point: { x: 10, y: 10 }, halfWidth: 1 });
        expect(wide.x).toBeCloseTo(8, 6);
        expect(wide.y).toBeCloseTo(11.5, 6);
    });

    it('holds the setback guarantee at a free angle (32°)', () => {
        const b = building({ x: 0, y: 0, w: 3, h: 2, rotation: 32 });
        const roadPoint = { x: 20, y: 15 };
        const anchor = anchorForFacing(b, { point: roadPoint, halfWidth: 0.5 });
        const placed = { ...b, ...anchor };
        const normal = doorNormal(placed.rotation);
        // Every corner's projection along the door normal stays ≤ roadPoint's
        // projection minus the half width plus the setback (the building never
        // crosses the road's surface edge plane).
        const roadProjection = roadPoint.x * normal.x + roadPoint.y * normal.y;
        for (const corner of buildingCorners(placed)) {
            const projection = corner.x * normal.x + corner.y * normal.y;
            expect(projection).toBeLessThanOrEqual(roadProjection - 0.5 - ROAD_SETBACK_CELLS + 1e-9);
        }
    });

    it('returns null without a road point', () => {
        expect(anchorForFacing(building(), null)).toBeNull();
    });

    it('throws when the hit carries no half width (no fabricated zero — the no-fallback law)', () => {
        const b = building({ rotation: 180 });
        expect(() => anchorForFacing(b, { point: { x: 10, y: 10 } })).toThrow(/halfWidth/);
    });
});

// The building-vs-road law (the overlap law's twin on the street side): the
// generator's placement guard refuses any candidate whose occupied cells stand
// ON a road's surface band (centerline ± half width).
describe('findRoadOverlap — the building-vs-road law', () => {
    const road = { id: 'r-main', cells: ['2,10', '3,10', '4,10', '5,10', '6,10'], width: 2, surface: 'cobble' };
    const row = (over = {}) => ({ id: 'b1', type: 'inn', name: 'Inn', x: 3, y: 11, w: 2, h: 2, rotation: 0, autoFacing: true, visible: true, linkedMap: null, ...over });

    it('refuses rows standing on the surface band and accepts ones clear of it (widths 2 and 1)', () => {
        // Width-2 cobble: centerline y=10.5, band reaches y=11.5. The row at
        // y=11 puts its front cell centers (y=11.5/12.5) ON the cobbles — the
        // exact artifact the 2026-12-26 owner report flagged.
        const onCobbles = findRoadOverlap(row(), [road]);
        expect(onCobbles.roadId).toBe('r-main');
        expect(onCobbles.cells.length).toBeGreaterThan(0);
        // Row y=13: centers y=13.5/14.5 — clear of the band's 11.5 reach.
        expect(findRoadOverlap(row({ y: 13 }), [road])).toBeNull();

        // Width-1 dirt: the band reaches only 0.5 from the centerline.
        const dirt = { id: 'r-dirt', cells: ['2,10', '3,10', '4,10', '5,10'], width: 1, surface: 'dirt' };
        // Row y=10: center y=10.5 sits ON the centerline (dist 0).
        const onDirt = findRoadOverlap(row({ y: 10 }), [dirt]);
        expect(onDirt.roadId).toBe('r-dirt');
        expect(onDirt.cells.length).toBeGreaterThan(0);
        // Row y=8: centers y=8.5/9.5 — the nearest center is 1.0 from the
        // centerline, clear of the 0.5 band reach.
        expect(findRoadOverlap(row({ y: 8 }), [dirt])).toBeNull();
    });

    it('a one-cell road has no ribbon and no band (the one-cell law)', () => {
        const stub = { id: 'r-stub', cells: ['3,10'], width: 1, surface: 'dirt' };
        expect(findRoadOverlap(row({ x: 2, y: 9 }), [stub])).toBeNull();
    });

    it('returns null for a null row and for an empty network', () => {
        expect(findRoadOverlap(null, [road])).toBeNull();
        expect(findRoadOverlap(row(), [])).toBeNull();
    });
});

// The building-adjacency law (settlement-maps plan §4 item 5.2): the visitor
// building-Enter gate — a cell touches the building at Chebyshev ≤ 1 from any
// occupied cell (diagonals count; the outdoor offsetDistance===1 twin).
describe('settlementGeometry — isAdjacentToBuilding', () => {
    const building = (overrides = {}) => ({
        id: 'b1', type: 'inn', name: 'Inn', x: 10, y: 26, w: 4, h: 3,
        rotation: 0, autoFacing: false, visible: true, linkedMap: null, ...overrides,
    });

    it('a cell touching at Chebyshev ≤ 1 is adjacent — orthogonal AND diagonal', () => {
        const b = building(); // occupies x 10..13, y 26..28
        expect(isAdjacentToBuilding(9, 27, b)).toBe(true);   // west edge
        expect(isAdjacentToBuilding(14, 27, b)).toBe(true);  // east edge
        expect(isAdjacentToBuilding(11, 25, b)).toBe(true);  // north edge
        expect(isAdjacentToBuilding(11, 29, b)).toBe(true);  // south edge
        expect(isAdjacentToBuilding(9, 25, b)).toBe(true);   // NW diagonal
        expect(isAdjacentToBuilding(14, 29, b)).toBe(true);  // SE diagonal
    });

    it('a cell two rings out is NOT adjacent', () => {
        const b = building();
        expect(isAdjacentToBuilding(8, 27, b)).toBe(false);
        expect(isAdjacentToBuilding(11, 30, b)).toBe(false);
    });

    it('follows the ROTATED footprint (occupancy-derived, never the anchor rect)', () => {
        // A 90°-rotated 4×3 at anchor (10,26): the rasterized occupancy spans
        // y 25..29 while the anchor rect covers only y 26..28. Cell (10,24) is
        // two rings north of the ANCHOR RECT (not adjacent under it) but
        // touches the rotated occupancy cell (10,25) — adjacency must read the
        // rasterized cells, never the anchor rectangle.
        const rotated = building({ rotation: 90 });
        expect(isAdjacentToBuilding(10, 24, rotated)).toBe(true);
        // Far from EVERY occupied cell → not adjacent.
        expect(isAdjacentToBuilding(16, 31, rotated)).toBe(false);
    });

    it('refuses malformed inputs honestly (null building, non-integer coords)', () => {
        const b = building();
        expect(isAdjacentToBuilding(9, 27, null)).toBe(false);
        expect(isAdjacentToBuilding(9.5, 27, b)).toBe(false);
        expect(isAdjacentToBuilding(NaN, 27, b)).toBe(false);
    });
});

// ── The overlap law (owner ruling 2026-12-16, plan §9.14) ──────────────────
// Occupied cells are DISJOINT across ALL building rows — buildings AND areas,
// one rule. These pins ARE the predicate the four editing choke points, the
// placement ghost and the server backstop all share.

describe('findBuildingOverlap — the disjoint-cells law', () => {
    it('is null when occupied cells are disjoint (touching edges are NOT overlap)', () => {
        const a = building({ x: 4, y: 6, w: 4, h: 3 }); // cells x4–7
        const b = building({ id: 'b2', x: 8, y: 6, w: 4, h: 3 }); // cells x8–11
        expect(findBuildingOverlap(a, [b])).toBeNull();
    });

    it('names the neighbor and the shared cells on a collision', () => {
        const a = building({ x: 4, y: 6, w: 4, h: 3 });
        const b = building({ id: 'b2', name: 'Neighbour', x: 7, y: 6, w: 4, h: 3 });
        const hit = findBuildingOverlap(a, [b]);
        expect(hit.building.id).toBe('b2');
        expect(hit.cells).toContain('7,6'); // a's last column = b's first
        expect(hit.cells.length).toBe(3);
    });

    it('skips the row itself (same id — the check runs a candidate against its document)', () => {
        const a = building({ x: 4, y: 6, w: 4, h: 3 });
        expect(findBuildingOverlap(a, [a])).toBeNull();
    });

    it('sees an overlap a rotation creates (the 45° bar reaches a cell the axis-aligned one misses)', () => {
        const bar = building({ x: 4, y: 6, w: 6, h: 2, rotation: 45 });
        const b = building({ id: 'b2', x: 9, y: 8, w: 2, h: 2 });
        expect(findBuildingOverlap(bar, [b])).not.toBeNull();
        // The same bar at 0° stands clear of the very same neighbor.
        expect(findBuildingOverlap({ ...bar, rotation: 0 }, [b])).toBeNull();
    });

    it('applies to area rows exactly like buildings (one rule, no kiosk-in-plaza exception)', () => {
        const plaza = { id: 'p1', type: 'market_square', name: 'Market Square', x: 4, y: 6, w: 6, h: 6, rotation: 0 };
        const kiosk = { id: 'k1', type: 'bakery', name: 'Kiosk', x: 9, y: 8, w: 2, h: 2, rotation: 0 };
        expect(findBuildingOverlap(kiosk, [plaza])).not.toBeNull();
        expect(findBuildingOverlap(plaza, [kiosk])).not.toBeNull();
    });

    it('tolerates an empty/absent row list', () => {
        const a = building();
        expect(findBuildingOverlap(a, [])).toBeNull();
        expect(findBuildingOverlap(a, null)).toBeNull();
        expect(findBuildingOverlap(null, [a])).toBeNull();
    });
});

// ── The junction laws (authoring-polish pass, plan §9.14) ──────────────────
// RENDER-ONLY: paint order (a merger ends under its target) + tip burial (a
// short tip is drawn to the target's centerline). Stored cells are untouched.
// Geometry note: cell-center tips meet a straight axis-aligned centerline at
// whole-cell distances, so burial fires on diagonal/bent networks and near
// target ends — the pins below use exactly those cases.

const road = (id, cells, width = 1) => ({ id, cells, width });

describe('roadMergeOrder — the junction paint law', () => {
    it('paints an ending road UNDER the road it merges into', () => {
        // Width-2 through (centerline y=10.5, band ±1 + 0.25 tolerance); the
        // stub tip (2.5,11.5) sits 1.0 away → merger. Row order is
        // [through, stub]; the paint order must flip it.
        const through = road('through', ['0,10', '1,10', '2,10', '3,10', '4,10'], 2);
        const stub = road('stub', ['2,13', '2,12', '2,11']);
        expect(roadMergeOrder([through, stub]).map((r) => r.id)).toEqual(['stub', 'through']);
    });

    it('keeps row order among mergers and among non-mergers (stable)', () => {
        const through = road('through', ['0,10', '1,10', '2,10', '3,10'], 2);
        const stubA = road('stubA', ['1,13', '1,12', '1,11']);
        const stubB = road('stubB', ['3,13', '3,12', '3,11']);
        expect(roadMergeOrder([through, stubA, stubB]).map((r) => r.id))
            .toEqual(['stubA', 'stubB', 'through']);
    });

    it('falls back to row order for a mutual-merge pair (the accepted degenerate artifact)', () => {
        // Two width-2 stubs whose near ends each land in the other's band —
        // neither can honestly paint "under", so row order stands.
        const a = road('a', ['4,4', '5,4', '6,4'], 2);
        const b = road('b', ['6,6', '6,5'], 2);
        expect(roadMergeOrder([a, b]).map((r) => r.id)).toEqual(['a', 'b']);
        expect(roadMergeOrder([b, a]).map((r) => r.id)).toEqual(['b', 'a']);
    });

    it('leaves a network with no merges in row order', () => {
        const a = road('a', ['0,0', '1,0', '2,0']);
        const b = road('b', ['8,8', '8,9', '8,10']);
        expect(roadMergeOrder([a, b]).map((r) => r.id)).toEqual(['a', 'b']);
    });

    it('tolerates empty input', () => {
        expect(roadMergeOrder([])).toEqual([]);
        expect(roadMergeOrder(null)).toEqual([]);
    });
});

describe('roadRenderPoints — render-only tip burial', () => {
    // A 45° target (centerline y=x from (0.5,0.5) to (3.5,3.5), width 1) and
    // a stub whose tip (3.5,2.5) sits 1/√2 ≈ 0.707 from it — inside the
    // 0.5+0.25 detection radius but OUTSIDE the 0.5 surface band → burial
    // extends the drawn tip to the projection (3,3).
    const target = road('target', ['0,0', '1,1', '2,2', '3,3']);

    it('extends a merger tip that stopped outside the target band to the projection', () => {
        const stub = road('stub', ['4,2', '3,2']);
        const drawn = roadRenderPoints(stub, [stub, target]);
        const tip = drawn[drawn.length - 1];
        expect(tip.x).toBeCloseTo(3, 6);
        expect(tip.y).toBeCloseTo(3, 6);
    });

    it('buries the START end too when the road is painted toward the junction', () => {
        const stub = road('stub', ['3,2', '4,2']); // first point (3.5,2.5) is the merger end
        const drawn = roadRenderPoints(stub, [stub, target]);
        expect(drawn[0].x).toBeCloseTo(3, 6);
        expect(drawn[0].y).toBeCloseTo(3, 6);
        // The far end is untouched.
        expect(drawn[drawn.length - 1].x).toBeCloseTo(4.5, 6);
    });

    it('leaves a merger tip that already sits inside the target band as painted', () => {
        // Width-2 through (band ±1.0); the stub tip (2.5,9.5) is exactly ON
        // the band edge (distance 1.0) — detected as a merger, but the
        // through road's surface covers it, so nothing is extended.
        const through = road('through', ['0,10', '1,10', '2,10', '3,10', '4,10'], 2);
        const stub = road('stub', ['2,8', '2,9']);
        const plain = smoothRoadCenterline(stub.cells);
        const drawn = roadRenderPoints(stub, [stub, through]);
        expect(drawn).toEqual(plain);
    });

    it('returns the plain smoothed centerline for a non-merger', () => {
        const far = road('far', ['8,8', '9,8', '10,8']);
        expect(roadRenderPoints(far, [far, target])).toEqual(smoothRoadCenterline(far.cells));
    });

    it('a one-cell road has no ribbon and no burial (its center point stands)', () => {
        const single = road('single', ['2,2']);
        expect(roadRenderPoints(single, [single, target])).toEqual([{ x: 2.5, y: 2.5 }]);
        expect(roadMergeOrder([single, target]).map((r) => r.id)).toEqual(['single', 'target']);
    });
});
