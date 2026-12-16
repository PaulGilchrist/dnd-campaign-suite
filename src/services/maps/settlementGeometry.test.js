// @maintained-by-ai 2026-12-16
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
    smoothRoadCenterline,
    smoothRoads,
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

    it('is deterministic — two passes over the same building yield equal sets', () => {
        const b = building({ rotation: 32 });
        expect([...occupiedCells(b)].sort()).toEqual([...occupiedCells(b)].sort());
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

    it('a curved run keeps its endpoints and bows between them', () => {
        const pts = smoothRoadCenterline(['0,0', '2,0', '2,2', '4,2']);
        expect(pts[0]).toEqual({ x: 0.5, y: 0.5 });
        expect(pts[pts.length - 1]).toEqual({ x: 4.5, y: 2.5 });
        // The middle of an L-shaped run must leave the straight chord.
        const mid = pts[Math.floor(pts.length / 2)];
        const onChord = Math.abs((mid.y - 0.5)) < 1e-9 || Math.abs((mid.x - 0.5) - (mid.y - 0.5)) < 1e-9;
        expect(onChord).toBe(false);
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

    it('carries the road id and a sampled centerline per row', () => {
        expect(roads.map(r => r.id)).toEqual(['r1', 'r2']);
        expect(roads[0].points.length).toBeGreaterThan(4);
    });

    it('finds the nearest point with its segment tangent (horizontal road → unit x tangent)', () => {
        const hit = nearestRoadPoint(roads, 3.5, 13);
        expect(hit.roadId).toBe('r1');
        expect(hit.point.x).toBeCloseTo(3.5, 6);
        expect(hit.point.y).toBeCloseTo(10.5, 6);
        expect(Math.abs(hit.tangent.x)).toBeCloseTo(1, 6);
        expect(hit.tangent.y).toBeCloseTo(0, 6);
        expect(hit.distance).toBeCloseTo(2.5, 6);
    });

    it('picks the CLOSEST road when several qualify', () => {
        const hit = nearestRoadPoint(roads, 20.5, 10.5);
        expect(hit.roadId).toBe('r2');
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
    it('places a 180°-faced (door north) building a setback SOUTH of the road point', () => {
        const b = building({ x: 0, y: 0, w: 4, h: 3, rotation: 180 });
        const anchor = anchorForFacing(b, { x: 10, y: 10 });
        expect(anchor.x).toBeCloseTo(8, 6);   // center (10, 12) → anchor (8, 10.5)
        expect(anchor.y).toBeCloseTo(10.5, 6);
        // The whole footprint sits behind the road point's normal plane.
        for (const corner of buildingCorners({ ...b, ...anchor })) {
            expect(corner.y).toBeGreaterThanOrEqual(10 + ROAD_SETBACK_CELLS - 1e-9);
        }
    });

    it('holds the setback guarantee at a free angle (32°)', () => {
        const b = building({ x: 0, y: 0, w: 3, h: 2, rotation: 32 });
        const roadPoint = { x: 20, y: 15 };
        const anchor = anchorForFacing(b, roadPoint);
        const placed = { ...b, ...anchor };
        const normal = doorNormal(placed.rotation);
        // Every corner's projection along the door normal stays ≤ roadPoint's
        // projection minus the setback (the building never crosses the plane).
        const roadProjection = roadPoint.x * normal.x + roadPoint.y * normal.y;
        for (const corner of buildingCorners(placed)) {
            const projection = corner.x * normal.x + corner.y * normal.y;
            expect(projection).toBeLessThanOrEqual(roadProjection - ROAD_SETBACK_CELLS + 1e-9);
        }
    });

    it('returns null without a road point', () => {
        expect(anchorForFacing(building(), null)).toBeNull();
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

    it('a cell on any of the four edges is adjacent (orthogonal touch)', () => {
        const b = building(); // occupies x 10..13, y 26..28
        expect(isAdjacentToBuilding(9, 27, b)).toBe(true);   // west edge
        expect(isAdjacentToBuilding(14, 27, b)).toBe(true);  // east edge
        expect(isAdjacentToBuilding(11, 25, b)).toBe(true);  // north edge
        expect(isAdjacentToBuilding(11, 29, b)).toBe(true);  // south edge
    });

    it('a DIAGONAL corner cell is adjacent (Chebyshev touch)', () => {
        const b = building();
        expect(isAdjacentToBuilding(9, 25, b)).toBe(true);
        expect(isAdjacentToBuilding(14, 29, b)).toBe(true);
    });

    it('a cell two rings out is NOT adjacent', () => {
        const b = building();
        expect(isAdjacentToBuilding(8, 27, b)).toBe(false);
        expect(isAdjacentToBuilding(11, 30, b)).toBe(false);
    });

    it('an interior cell satisfies the ring trivially (the token drag obstacle keeps tokens off occupied cells anyway)', () => {
        const b = building();
        expect(isAdjacentToBuilding(11, 27, b)).toBe(true);
    });

    it('follows the ROTATED footprint (occupancy-derived, never the anchor rect)', () => {
        // A 90°-rotated 4×3 building swaps its occupied span; the ring test
        // reads the rasterized cells, so adjacency moves with the rotation.
        const rotated = building({ rotation: 90 });
        const cells = [...occupiedCells(rotated)];
        expect(cells.length).toBeGreaterThan(0);
        const [firstKey] = cells;
        const [fx, fy] = firstKey.split(',').map(Number);
        // A cell one step out from an occupied cell is adjacent…
        expect(isAdjacentToBuilding(fx + 2, fy, rotated)).toBe(true);
        // …and a cell far from EVERY occupied cell is not.
        expect(isAdjacentToBuilding(fx + 6, fy + 6, rotated)).toBe(false);
    });

    it('refuses malformed inputs honestly (null building, non-integer coords)', () => {
        const b = building();
        expect(isAdjacentToBuilding(9, 27, null)).toBe(false);
        expect(isAdjacentToBuilding(9.5, 27, b)).toBe(false);
        expect(isAdjacentToBuilding(NaN, 27, b)).toBe(false);
    });
});
