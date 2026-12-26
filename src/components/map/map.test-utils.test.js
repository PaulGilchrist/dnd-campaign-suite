// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Behavioral coverage for src/components/map/map.test-utils.js — the shared mock
// rig behind the map component tests. Pinned here (the helper's only real logic):
//   • createDefaultMocks / createZoomPanMocks — fixture defaults + override spread
//   • mockGridCenterX/Y — the g * 40 + 20 grid-center math, wired as the
//     zoomPan fixture's gridCenterX/gridCenterY defaults
//   • createSelectMoveMocks — independent Sets per call (value ↔ ref, call ↔ call)
//   • setupMapMocks — service-stub registration + override threading into hook mocks
// The remaining createXMocks factories are pure vi.fn()/literal passthrough stubs;
// vi.fn() call-recording is vitest semantics, not helper behavior. Real hook
// behavior canonical owners: the ./hooks/*.test.js lanes (useMapLoader, useZoomPan,
// useWallDrawing, useSelectMove, useRuler, useSpellOverlay, useSpellHandlers,
// usePlayerDragging, useItemDragging, useNpcImageCache, useSSESync, useFogOfWar,
// useMapDrops).
//
// Mechanism notes (verified against the vitest 5 mocker, probe 2026-12-11):
//   • setupMapMocks aliases `vi` as `_vi`, so its vi.mock calls do NOT match
//     vitest's hoist transform — they register in the mocker at CALL time. Only
//     modules imported AFTER the call (dynamic import) see them; a test file's
//     static imports, evaluated earlier, keep the real modules.
//   • Network isolation does not depend on this helper: src/test/setup.js already
//     installs inert global fetch + EventSource for every test file, so the
//     service pins below are what prove the helper's own stubs are registered.
import { describe, it, expect, vi } from 'vitest';
import {
    createDefaultMocks,
    createZoomPanMocks,
    createSelectMoveMocks,
    setupMapMocks,
} from './map.test-utils.js';

describe('mapTestUtils', () => {
    it('createDefaultMocks builds the default fixture and replaces only overridden keys', () => {
        const mocks = createDefaultMocks();
        expect(mocks.mapData).toEqual({ players: [], walls: new Set() });
        expect(mocks.placedItems).toEqual([]);
        expect(typeof mocks.setMapData).toBe('function');
        expect(typeof mocks.setPlacedItems).toBe('function');

        const customFn = vi.fn();
        const overridden = createDefaultMocks({
            mapData: { players: [{ name: 'Test' }], walls: new Set(['1,1-2,2']) },
            setMapData: customFn,
        });
        expect(overridden.mapData.players).toEqual([{ name: 'Test' }]);
        expect(overridden.mapData.walls.has('1,1-2,2')).toBe(true);
        expect(overridden.setMapData).toBe(customFn);
        // non-overridden keys keep defaults
        expect(overridden.placedItems).toEqual([]);
    });

    it('createZoomPanMocks defaults wire the g * 40 + 20 grid-center math and apply overrides', () => {
        const mocks = createZoomPanMocks();
        expect(mocks.zoom).toBe(1);
        expect(mocks.panX).toBe(0);
        expect(mocks.panY).toBe(0);
        expect(mocks.panning).toBe(false);
        expect(mocks.getGridFromEvent()).toEqual({ gridX: 5, gridY: 5 });
        // gridCenterX/gridCenterY defaults ARE the exported 40px-center helpers
        expect(mocks.gridCenterX(0)).toBe(20);
        expect(mocks.gridCenterX(1)).toBe(60);
        expect(mocks.gridCenterX(-1)).toBe(-20);
        expect(mocks.gridCenterY(2)).toBe(100);
        expect(mocks.gridCenterY(-5)).toBe(-180);

        const customFn = vi.fn(() => ({ gridX: 10, gridY: 10 }));
        const overridden = createZoomPanMocks({ zoom: 2, getGridFromEvent: customFn });
        expect(overridden.zoom).toBe(2);
        expect(overridden.panX).toBe(0); // non-overridden key kept
        expect(overridden.getGridFromEvent()).toEqual({ gridX: 10, gridY: 10 });
    });

    it('createSelectMoveMocks returns independent Sets per call (value ↔ ref and call ↔ call)', () => {
        const mocks = createSelectMoveMocks();
        expect(mocks.selectionRect).toBeNull();
        expect(mocks.moveOffset).toBeNull();
        expect(mocks.mapDataRef.current).toBeNull();

        // value and ref are distinct instances within one fixture
        mocks.selectedWalls.add('wall1');
        expect(mocks.selectedWallsRef.current.has('wall1')).toBe(false);
        mocks.selectedWallsRef.current.add('wall2');
        expect(mocks.selectedWalls.has('wall2')).toBe(false);

        // two calls never share state — no cross-test pollution through the fixture
        const other = createSelectMoveMocks();
        expect(other.selectedWalls.has('wall1')).toBe(false);
        expect(other.selectedWallsRef.current.has('wall2')).toBe(false);
    });

    it('setupMapMocks registers service stubs and threads overrides into hook mocks', async () => {
        setupMapMocks({
            mapLoader: { mapData: { players: [{ name: 'A' }], walls: new Set(['1,1-2,2']) } },
            zoomPan: { zoom: 3 },
        });

        // Service pins are discriminating: without the helper's registration the
        // REAL modules run against setup.js's inert fetch and return `{}` / `{}`
        // — not null / [] — failing these. Mocks register at call time, so the
        // imports must be dynamic (see mechanism notes above).
        const { loadMapData } = await import('../../services/maps/mapsService.js');
        expect(await loadMapData('test-campaign', 'test-map')).toBeNull();

        const { loadMonsters } = await import('../../services/ui/dataLoader.js');
        expect(await loadMonsters()).toEqual([]);

        // Overrides thread through the hook mock factories: the real hooks would
        // throw outside a component, so these pins fail if the mocks are absent.
        const useMapLoader = (await import('./hooks/useMapLoader.js')).default;
        expect(useMapLoader().mapData.players).toEqual([{ name: 'A' }]);
        expect(useMapLoader().mapData.walls.has('1,1-2,2')).toBe(true);

        const useZoomPan = (await import('./hooks/useZoomPan.js')).default;
        expect(useZoomPan().zoom).toBe(3);
    });
});
