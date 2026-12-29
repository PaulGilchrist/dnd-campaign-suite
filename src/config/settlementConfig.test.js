// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:38:17
// Settlement config invariants (settlement-maps plan §2.2/§2.3): the building
// registry is the ONE vocabulary every surface reads (palette, guards, render,
// generator), so its shape laws are pinned here — unique ids, the owner's
// requirement entries all present, archetypes/footprints/tints well-formed,
// and the scale enums match the server's creation law (server/routes/maps.js
// imports these constants directly — the pins below ARE that law). TOKEN_SCALE
// is NOT re-pinned here: SettlementMap.render.test.jsx pins it exactly through
// the consumer (token r = 40px cell × 0.6 / 2).

import { describe, it, expect } from 'vitest';
import {
    BUILDING_TYPES,
    BUILDING_TYPE_IDS,
    getBuildingTypeDef,
    GENERIC_BUILDING_APPEARANCE,
    FEET_PER_CELL_OPTIONS,
    DEFAULT_FEET_PER_CELL,
    SETTLEMENT_GRID_MIN,
    SETTLEMENT_GRID_MAX,
    DEFAULT_SETTLEMENT_GRID_SIZE,
    ROAD_WIDTHS,
    ROAD_SURFACES,
    ROAD_SURFACE_COLORS,
    ROTATION_STEP_DEGREES,
} from './settlementConfig.js';

describe('BUILDING_TYPES registry', () => {
    it('the id list is EXACTLY the owner’s 29-entry vocabulary (requirement bullets + 2026-12-27 POI expansion) — no strays, no duplicates', () => {
        // The two double-named bullets split into paired ids sharing one
        // archetype (plan §2.3) — every requirement bullet must resolve. The
        // expansion batch (arena/bank/fountain/library/seat_of_power/well,
        // owner-approved 2026-12-27) joins the pinned vocabulary.
        const required = [
            'inn', 'general_store', 'blacksmith', 'alchemist', 'temple',
            'market_square', 'town_hall', 'barracks', 'jail', 'stables',
            'arcane_shop', 'healer', 'bakery', 'butcher', 'tailor', 'mill',
            'warehouse', 'granary', 'guildhall', 'cemetery', 'noble_estate',
            'thieves_hideout', 'custom',
            'arena', 'bank', 'fountain', 'library', 'seat_of_power', 'well',
        ];
        expect(BUILDING_TYPE_IDS).toEqual(expect.arrayContaining(required));
        expect(BUILDING_TYPE_IDS.length).toBe(required.length);
        // containing + equal length ⇒ the id list is exactly the required
        // vocabulary: no stray ids and no duplicates.
        expect(new Set(BUILDING_TYPE_IDS).size).toBe(BUILDING_TYPE_IDS.length);
    });

    it('every entry is well-formed (kind, archetype, footprint, tints, icon)', () => {
        for (const type of BUILDING_TYPES) {
            expect(['building', 'area']).toContain(type.kind);
            expect(typeof type.archetype).toBe('string');
            expect(type.archetype.length).toBeGreaterThan(0);
            expect(Number.isInteger(type.defaultFootprint.w)).toBe(true);
            expect(Number.isInteger(type.defaultFootprint.h)).toBe(true);
            expect(type.defaultFootprint.w).toBeGreaterThanOrEqual(1);
            expect(type.defaultFootprint.h).toBeGreaterThanOrEqual(1);
            expect(type.roof).toMatch(/^#[0-9a-f]{6}$/i);
            expect(type.wall).toMatch(/^#[0-9a-f]{6}$/i);
            expect(type.icon).toMatch(/^fa-solid fa-/);
            expect(typeof type.name).toBe('string');
            expect(typeof type.description).toBe('string');
        }
    });

    it('every archetype belongs to the Phase-4 mesh-family set; areas use the prop-set families', () => {
        // The Blender art contract (plan §Phase 4 + the 2026-12-27 expansion):
        // roofed mesh families + area prop-sets. A new archetype means a new
        // mesh — pin the set so the registry can never drift ahead of the art
        // pipeline silently.
        const MESH_FAMILIES = new Set([
            'tavern', 'shop', 'workshop', 'cottage', 'temple', 'hall',
            'barracks', 'jail', 'stable', 'tower', 'mill', 'warehouse',
            'manor', 'generic',
            // 2026-12-27 POI expansion — bespoke families, one per type.
            'bank', 'library', 'seat_of_power',
        ]);
        const AREA_FAMILIES = new Set(['plaza', 'graveyard', 'arena', 'fountain', 'well']);
        for (const type of BUILDING_TYPES) {
            if (type.kind === 'area') {
                expect(AREA_FAMILIES.has(type.archetype)).toBe(true);
            } else {
                expect(MESH_FAMILIES.has(type.archetype)).toBe(true);
            }
        }
        expect(BUILDING_TYPES.filter((t) => t.kind === 'area').map((t) => t.id).sort())
            .toEqual(['arena', 'cemetery', 'fountain', 'market_square', 'well']);
    });

    it('getBuildingTypeDef resolves known ids and nulls unknown ones (never a crash)', () => {
        expect(getBuildingTypeDef('inn').name).toBe('Inn / Tavern');
        expect(getBuildingTypeDef('custom').archetype).toBe('generic');
        expect(getBuildingTypeDef('dragon')).toBeNull();
        expect(getBuildingTypeDef(undefined)).toBeNull();
    });

    it('the generic shell fallback matches the custom entry', () => {
        const custom = getBuildingTypeDef('custom');
        expect(GENERIC_BUILDING_APPEARANCE).toMatchObject({
            archetype: custom.archetype,
            roof: custom.roof,
            wall: custom.wall,
            icon: custom.icon,
        });
    });
});

describe('scale + road enums', () => {
    it('feetPerCell options carry the owner ruling (5/10/15/20, default 10)', () => {
        expect(FEET_PER_CELL_OPTIONS).toEqual([5, 10, 15, 20]);
        expect(DEFAULT_FEET_PER_CELL).toBe(10);
    });

    it('grid bounds carry the owner ruling (20..120 cells, default 60)', () => {
        // server/routes/maps.js clampSettlementGridSize clamps with these
        // exact constants — a drift here is a drift in the server creation law.
        expect(SETTLEMENT_GRID_MIN).toBe(20);
        expect(SETTLEMENT_GRID_MAX).toBe(120);
        expect(DEFAULT_SETTLEMENT_GRID_SIZE).toBe(60);
    });

    it('road widths/surfaces are closed enums with exactly one color per surface', () => {
        expect(ROAD_WIDTHS).toEqual([1, 1.5, 2]);
        expect(ROAD_SURFACES).toEqual(['dirt', 'cobble']);
        // Closed in BOTH directions: every surface has a color, no orphan colors.
        expect(Object.keys(ROAD_SURFACE_COLORS).sort()).toEqual([...ROAD_SURFACES].sort());
        for (const surface of ROAD_SURFACES) {
            expect(ROAD_SURFACE_COLORS[surface]).toBeDefined();
        }
    });

    it('rotation step is 45° and divides 360 (the snap grid tiles the circle)', () => {
        // SettlementBuildingInspector's rotate buttons hardcode "Rotate 45°"
        // in their labels/titles — the constant and the copy must agree.
        expect(ROTATION_STEP_DEGREES).toBe(45);
        expect(360 % ROTATION_STEP_DEGREES).toBe(0);
    });
});
