// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// settlementAuthoring — the pure transform laws behind every GM editing lane
// (settlement-maps plan §9.4): the place law (registry defaults + name +
// autoFacing + road snap), the facing laws (road edits re-anchor, moves
// re-rotate only, manual rotation disarms), the road stroke commit/erase
// register (consecutive-dedupe, run splitting, id churn) and the delete lane.
import { describe, it, expect } from 'vitest';
import {
    createBuildingRow,
    placementAnchorFor,
    resizeFromHandle,
    mergePlayerTokens,
    placeCharacterToken,
    createCreatureTokenRow,
    refaceBuilding,
    refaceRotationOnly,
    rederiveAutoFacing,
    resizeBuilding,
    setBuildingRotation,
    toggleAutoFacing,
    snapToRoad,
    renameBuilding,
    retypeBuilding,
    toggleBuildingVisible,
    deleteBuilding,
    deleteRoad,
    updateBuilding,
    commitRoadStroke,
    eraseCellFromRoads,
} from './settlementAuthoring.js';
import { smoothRoads } from './settlementGeometry.js';

// A road running east along y=10 from x=10 to x=20 (cell centers y=10.5).
const ROAD = {
    id: 'r-main',
    cells: Array.from({ length: 11 }, (_, i) => `${10 + i},10`),
    width: 1,
    surface: 'dirt',
};

describe('placementAnchorFor', () => {
    it('centers the default footprint on the cursor cell', () => {
        // inn = 4×3 → floor(4/2)=2, floor(3/2)=1
        expect(placementAnchorFor('inn', 20, 30, 60)).toEqual({ x: 18, y: 29 });
    });

    it('clamps the footprint on-board', () => {
        expect(placementAnchorFor('temple', 0, 0, 60)).toEqual({ x: 0, y: 0 });
        expect(placementAnchorFor('temple', 59, 59, 60)).toEqual({ x: 55, y: 56 });
    });

    it('returns null for an unknown type (poison guard)', () => {
        expect(placementAnchorFor('dragon', 5, 5, 60)).toBeNull();
    });
});

describe('createBuildingRow — the place law', () => {
    it('stamps registry defaults: name = Title Case label, autoFacing on, visible', () => {
        const row = createBuildingRow({ typeId: 'general_store', x: 30, y: 20, roads: [], gridSize: 60 });
        expect(row.type).toBe('general_store');
        expect(row.name).toBe('General Store');
        expect(row.w).toBe(3);
        expect(row.h).toBe(2);
        expect(row.autoFacing).toBe(true);
        expect(row.visible).toBe(true);
        expect(row.linkedMap).toBeNull();
        expect(typeof row.id).toBe('string');
        expect(row.id.length).toBeGreaterThan(0);
    });

    it('snaps to the nearest road when one exists (rotation + setback anchor)', () => {
        // Cursor well north of the road: the door must face SOUTH (+y) toward
        // it (rotation ≈ 0 = door south), and the anchor moves so the footprint
        // stands off the road, not on it.
        const row = createBuildingRow({ typeId: 'alchemist', x: 15, y: 2, roads: [ROAD], gridSize: 60 });
        expect(row.rotation).toBeCloseTo(0, 0);
        const center = { x: row.x + row.w / 2, y: row.y + row.h / 2 };
        expect(center.y).toBeLessThan(10.5); // stands NORTH of the road line
        expect(10.5 - center.y).toBeGreaterThan(1); // …with a real setback
        expect(Number.isInteger(row.x)).toBe(true);
        expect(Number.isInteger(row.y)).toBe(true);
    });

    it('returns null for an unknown type', () => {
        expect(createBuildingRow({ typeId: 'dragon', x: 1, y: 1, roads: [], gridSize: 60 })).toBeNull();
    });
});

describe('refaceBuilding / refaceRotationOnly — the facing laws', () => {
    const building = { id: 'b1', type: 'inn', name: 'Inn', x: 15, y: 4, w: 4, h: 3, rotation: 90, autoFacing: true, visible: true };

    it('full re-face turns the door toward the road AND re-anchors with setback', () => {
        const refaced = refaceBuilding(building, [ROAD], 60);
        expect(refaced.rotation).toBeCloseTo(0, 0); // door south, toward the road
        const center = { x: refaced.x + refaced.w / 2, y: refaced.y + refaced.h / 2 };
        expect(center.y).toBeLessThan(10.5);
        // The anchor moved toward the road (north side → pulled south to the
        // setback); x stays put for a directly-north road point.
        expect(refaced.y).toBeGreaterThan(building.y);
    });

    it('without any road the row is returned UNCHANGED (no invented facing)', () => {
        expect(refaceBuilding(building, [], 60)).toBe(building);
    });

    it('rotation-only re-face keeps the anchor (the MOVE law)', () => {
        const refaced = refaceRotationOnly(building, [ROAD]);
        expect(refaced.rotation).toBeCloseTo(0, 0);
        expect(refaced.x).toBe(building.x);
        expect(refaced.y).toBe(building.y);
    });

    it('rotation-only returns the same reference when the rotation already matches', () => {
        const faced = { ...building, rotation: 0 };
        expect(refaceRotationOnly(faced, [ROAD])).toBe(faced);
    });
});

describe('rederiveAutoFacing — the road-edit re-derive', () => {
    it('re-faces every autoFacing row and leaves manual rows untouched', () => {
        const auto = { id: 'a', type: 'inn', name: 'A', x: 15, y: 4, w: 4, h: 3, rotation: 90, autoFacing: true };
        const manual = { id: 'm', type: 'inn', name: 'M', x: 15, y: 4, w: 4, h: 3, rotation: 90, autoFacing: false };
        const doc = { gridSize: 60, roads: [ROAD], buildings: [auto, manual] };
        const next = rederiveAutoFacing(doc);
        expect(next.buildings[0].rotation).toBeCloseTo(0, 0);
        expect(next.buildings[0].y).not.toBe(4); // re-anchored toward the road
        expect(next.buildings[1]).toBe(manual); // manual row: same reference
    });

    it('returns the SAME document when nothing changes (the save-skip law)', () => {
        const doc = { gridSize: 60, roads: [], buildings: [] };
        expect(rederiveAutoFacing(doc)).toBe(doc);
    });
});

describe('resizeFromHandle — the SE handle law (anchor fixed, cell-stepped)', () => {
    it('measures the pointer from the anchor corner at 0°', () => {
        const row = { id: 'b', type: 'custom', name: 'C', x: 10, y: 10, w: 2, h: 2, rotation: 0, autoFacing: false };
        // Center (11,11); pointer (13, 12.4) → 3 cells right / 2.4 down of the
        // anchor → cell-stepped to 3×2.
        expect(resizeFromHandle(row, 13, 12.4, 60)).toMatchObject({ w: 3, h: 2, x: 10, y: 10 });
    });

    it('inverse-rotates the pointer into the local frame at 90°', () => {
        const row = { id: 'b', type: 'custom', name: 'C', x: 0, y: 0, w: 2, h: 2, rotation: 90, autoFacing: false };
        // Center (1,1). At 90° local +x runs world-DOWN: a pointer 3 cells
        // below center is 4 cells from the anchor along local x, 1 along y.
        expect(resizeFromHandle(row, 1, 4, 60)).toMatchObject({ w: 4, h: 1 });
    });

    it('clamps to a 1-cell minimum when the pointer crosses the anchor', () => {
        const row = { id: 'b', type: 'custom', name: 'C', x: 10, y: 10, w: 2, h: 2, rotation: 0, autoFacing: false };
        expect(resizeFromHandle(row, 9, 9, 60)).toMatchObject({ w: 1, h: 1 });
    });
});

describe('rotation / auto-face / snap controls', () => {
    const row = { id: 'b1', type: 'inn', name: 'Inn', x: 15, y: 4, w: 4, h: 3, rotation: 0, autoFacing: true };

    it('manual rotation normalizes and DISARMS autoFacing', () => {
        const turned = setBuildingRotation(row, 400);
        expect(turned.rotation).toBe(40);
        expect(turned.autoFacing).toBe(false);
    });

    it('arming auto-face re-faces immediately; disarming just records', () => {
        const armed = toggleAutoFacing({ ...row, rotation: 90 }, [ROAD], 60, true);
        expect(armed.autoFacing).toBe(true);
        expect(armed.rotation).toBeCloseTo(0, 0);
        const disarmed = toggleAutoFacing(row, [ROAD], 60, false);
        expect(disarmed.autoFacing).toBe(false);
        expect(disarmed.rotation).toBe(0);
    });

    it('"Snap to road" re-faces a MANUAL building without arming autoFacing', () => {
        const snapped = snapToRoad({ ...row, autoFacing: false, rotation: 90 }, [ROAD], 60);
        expect(snapped.autoFacing).toBe(false);
        expect(snapped.rotation).toBeCloseTo(0, 0);
    });
});

describe('rename / retype / visibility / resize', () => {
    const row = { id: 'b1', type: 'inn', name: 'The Prancing Pony', x: 10, y: 26, w: 4, h: 3, rotation: 32, autoFacing: false, visible: true };

    it('rename sets the name', () => {
        expect(renameBuilding(row, 'The Gilded Lion').name).toBe('The Gilded Lion');
    });

    it('retype PERSISTS name, footprint and rotation (plan §4)', () => {
        const retyped = retypeBuilding(row, 'blacksmith');
        expect(retyped.type).toBe('blacksmith');
        expect(retyped.name).toBe('The Prancing Pony');
        expect(retyped.w).toBe(4);
        expect(retyped.h).toBe(3);
        expect(retyped.rotation).toBe(32);
    });

    it('visibility toggles', () => {
        expect(toggleBuildingVisible(row).visible).toBe(false);
        expect(toggleBuildingVisible({ ...row, visible: false }).visible).toBe(true);
    });

    it('resize is cell-stepped, keeps the anchor, and honors the board + cap', () => {
        expect(resizeBuilding(row, 5, 4, 60)).toMatchObject({ w: 5, h: 4, x: 10, y: 26 });
        expect(resizeBuilding(row, 0, 0, 60)).toMatchObject({ w: 1, h: 1 });
        // board clamp: x=10 on a 12-grid may not exceed 2 cells wide
        expect(resizeBuilding(row, 9, 1, 12).w).toBe(2);
    });
});

describe('updateBuilding / delete lane', () => {
    const doc = {
        gridSize: 60,
        roads: [ROAD],
        buildings: [
            { id: 'b1', type: 'inn', name: 'One', x: 1, y: 1, w: 2, h: 2, rotation: 0, autoFacing: false, visible: true },
            { id: 'b2', type: 'mill', name: 'Two', x: 5, y: 5, w: 3, h: 3, rotation: 0, autoFacing: false, visible: true },
        ],
    };

    it('updateBuilding transforms exactly one row', () => {
        const next = updateBuilding(doc, 'b2', (row) => ({ ...row, name: 'Renamed' }));
        expect(next.buildings[0]).toBe(doc.buildings[0]);
        expect(next.buildings[1].name).toBe('Renamed');
    });

    it('deleteBuilding / deleteRoad remove by id', () => {
        expect(deleteBuilding(doc, 'b1').buildings).toHaveLength(1);
        expect(deleteRoad(doc, 'r-main').roads).toHaveLength(0);
    });
});

describe('commitRoadStroke — the paint commit', () => {
    it('appends ONE row with the stroke cells, width and surface', () => {
        const roads = commitRoadStroke([], ['5,5', '6,5', '7,6'], { width: 2, surface: 'cobble' });
        expect(roads).toHaveLength(1);
        expect(roads[0].cells).toEqual(['5,5', '6,5', '7,6']);
        expect(roads[0].width).toBe(2);
        expect(roads[0].surface).toBe('cobble');
    });

    it('drops consecutive duplicates (a held-still cursor)', () => {
        const roads = commitRoadStroke([], ['5,5', '5,5', '6,5'], {});
        expect(roads[0].cells).toEqual(['5,5', '6,5']);
    });

    it('an empty stroke writes NOTHING', () => {
        expect(commitRoadStroke([], [], {})).toEqual([]);
        const existing = [ROAD];
        expect(commitRoadStroke(existing, [], {})).toBe(existing);
    });
});

describe('eraseCellFromRoads — the erase register', () => {
    it('removes the cell from every road carrying it', () => {
        const roads = [ROAD, { id: 'r2', cells: ['15,10', '15,11'], width: 1, surface: 'dirt' }];
        const next = eraseCellFromRoads(roads, '15,10');
        const main = next.find((r) => r.id === 'r-main');
        expect(main.cells).not.toContain('15,10');
        // r2 split: the first surviving run keeps the id, the tail is new
        const r2rows = next.filter((r) => r.cells.includes('15,11'));
        expect(r2rows).toHaveLength(1);
        expect(r2rows[0].cells).toEqual(['15,11']);
    });

    it('a middle-cell erase SPLITS the run into two roads', () => {
        const roads = [{ id: 'r1', cells: ['5,5', '6,5', '7,5', '8,5'], width: 1, surface: 'dirt' }];
        const next = eraseCellFromRoads(roads, '6,5');
        expect(next).toHaveLength(2);
        expect(next[0].cells).toEqual(['5,5']);
        expect(next[0].id).toBe('r1'); // first surviving run keeps the id
        expect(next[1].cells).toEqual(['7,5', '8,5']);
        expect(next[1].id).not.toBe('r1');
    });

    it('erasing the only cell drops the row entirely', () => {
        const roads = [{ id: 'r1', cells: ['5,5'], width: 1, surface: 'dirt' }];
        expect(eraseCellFromRoads(roads, '5,5')).toHaveLength(0);
    });

    it('a miss returns the SAME register (no churn)', () => {
        const roads = [ROAD];
        expect(eraseCellFromRoads(roads, '99,99')).toBe(roads);
    });
});

describe('the geometry contract the transforms ride', () => {
    it('smoothRoads feeds the facing math the smoothed centerline (sanity pin)', () => {
        const smoothed = smoothRoads([ROAD]);
        expect(smoothed[0].id).toBe('r-main');
        expect(smoothed[0].points.length).toBeGreaterThan(11); // sampled, not just cells
    });
});

describe('mergePlayerTokens — the unflushed-players law (indoor bdbdb850d twin)', () => {
    const tok = (id, gridX, extra = {}) => ({ id, name: id, gridX, gridY: 4, ...extra });

    it('a clean board (live === baseline) is a pure snapshot replace', () => {
        const base = [tok('a', 1)];
        expect(mergePlayerTokens([tok('a', 9)], base, base)).toEqual([tok('a', 9)]);
    });

    it('a locally-moved token wins over the snapshot row', () => {
        const base = [tok('a', 1), tok('b', 2)];
        const local = [tok('a', 7), tok('b', 2)];
        const snap = [tok('a', 5), tok('b', 2)];
        expect(mergePlayerTokens(snap, local, base)).toEqual([tok('a', 7), tok('b', 2)]);
    });

    it('an untouched token adopts the SNAPSHOT version (server truth)', () => {
        const base = [tok('a', 1), tok('b', 2)];
        const local = [tok('a', 7), tok('b', 2)];
        const snap = [tok('a', 5), tok('b', 2, { name: 'Bee' })];
        expect(mergePlayerTokens(snap, local, base)).toEqual([tok('a', 7), tok('b', 2, { name: 'Bee' })]);
    });

    it('a locally-deleted token is never resurrected', () => {
        const base = [tok('a', 1), tok('b', 2)];
        const local = [tok('a', 1)];
        const snap = [tok('a', 1), tok('b', 2)];
        expect(mergePlayerTokens(snap, local, base)).toEqual([tok('a', 1)]);
    });

    it('a foreign add lands; a local add lands on top', () => {
        const base = [tok('a', 1)];
        const local = [tok('a', 1), tok('c', 3)];
        const snap = [tok('a', 1), tok('b', 2)];
        expect(mergePlayerTokens(snap, local, base)).toEqual([
            tok('a', 1), tok('b', 2), tok('c', 3),
        ]);
    });

    it('non-array inputs pass the snapshot through', () => {
        expect(mergePlayerTokens(null, [], [])).toBe(null);
        expect(mergePlayerTokens([{ id: 'a' }], null, [])).toEqual([{ id: 'a' }]);
    });
});

describe('placeCharacterToken / createCreatureTokenRow — the chip-drop lane', () => {
    const DOC = {
        players: [{ id: 'thorin', name: 'Thorin', gridX: 15, gridY: 35 }],
        buildings: [{ id: 'b1', x: 20, y: 20, w: 4, h: 4, rotation: 0 }],
    };

    it('places the kebab-id row at the drop cell when clear', () => {
        expect(placeCharacterToken(DOC, 'Boromir Of Gondor', 30, 30, 60)).toEqual({
            id: 'boromir-of-gondor', name: 'Boromir Of Gondor', gridX: 30, gridY: 30,
        });
    });

    it('snaps OFF a building-occupied cell to the nearest free one', () => {
        // b1 occupies (20..23, 20..23); the drop inside it moves outward.
        const row = placeCharacterToken(DOC, 'Gimli', 21, 21, 60);
        const distance = Math.abs(row.gridX - 21) + Math.abs(row.gridY - 21);
        expect(distance).toBeGreaterThan(0);
    });

    it('dedupes by name and refuses blank names', () => {
        expect(placeCharacterToken(DOC, 'Thorin', 5, 5, 60)).toBeNull();
        expect(placeCharacterToken(DOC, '   ', 5, 5, 60)).toBeNull();
    });

    it('createCreatureTokenRow stamps the indoor drop-lane shape', () => {
        const row = createCreatureTokenRow('npc', 12, 34, { idFactory: () => 't-1' });
        expect(row).toEqual({ id: 't-1', type: 'npc', gridX: 12, gridY: 34, visible: true, name: 'NPC' });
    });
});
