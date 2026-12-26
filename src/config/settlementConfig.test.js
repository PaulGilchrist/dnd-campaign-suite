// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// Settlement config invariants (settlement-maps plan §2.2/§2.3): the building
// registry is the ONE vocabulary every surface reads (palette, guards, render,
// generator), so its shape laws are pinned here — unique ids, the owner's
// requirement entries all present, archetypes/footprints/tints well-formed,
// and the scale enums match the server's creation law.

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
    ROTATION_STEP_DEGREES,
    TOKEN_SCALE,
} from './settlementConfig.js';

describe('BUILDING_TYPES registry', () => {
    it('carries the owner’s requirement vocabulary (21 bullets → 23 ids)', () => {
        // The two double-named bullets split into paired ids sharing one
        // archetype (plan §2.3) — every requirement bullet must resolve.
        const required = [
            'inn', 'general_store', 'blacksmith', 'alchemist', 'temple',
            'market_square', 'town_hall', 'barracks', 'jail', 'stables',
            'arcane_shop', 'healer', 'bakery', 'butcher', 'tailor', 'mill',
            'warehouse', 'granary', 'guildhall', 'cemetery', 'noble_estate',
            'thieves_hideout', 'custom',
        ];
        expect(BUILDING_TYPE_IDS).toEqual(expect.arrayContaining(required));
        expect(BUILDING_TYPE_IDS.length).toBe(required.length);
    });

    it('ids are unique', () => {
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
        // The Blender art contract (plan §Phase 4): 14 roofed mesh families +
        // 2 area prop-sets. A new archetype means a new mesh — pin the set so
        // the registry can never drift ahead of the art pipeline silently.
        const MESH_FAMILIES = new Set([
            'tavern', 'shop', 'workshop', 'cottage', 'temple', 'hall',
            'barracks', 'jail', 'stable', 'tower', 'mill', 'warehouse',
            'manor', 'generic',
        ]);
        const AREA_FAMILIES = new Set(['plaza', 'graveyard']);
        for (const type of BUILDING_TYPES) {
            if (type.kind === 'area') {
                expect(AREA_FAMILIES.has(type.archetype)).toBe(true);
            } else {
                expect(MESH_FAMILIES.has(type.archetype)).toBe(true);
            }
        }
        expect(BUILDING_TYPES.filter((t) => t.kind === 'area').map((t) => t.id).sort())
            .toEqual(['cemetery', 'market_square']);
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
        expect(FEET_PER_CELL_OPTIONS).toContain(DEFAULT_FEET_PER_CELL);
    });

    it('grid bounds bracket the default board', () => {
        expect(DEFAULT_SETTLEMENT_GRID_SIZE).toBeGreaterThanOrEqual(SETTLEMENT_GRID_MIN);
        expect(DEFAULT_SETTLEMENT_GRID_SIZE).toBeLessThanOrEqual(SETTLEMENT_GRID_MAX);
        expect(SETTLEMENT_GRID_MIN).toBeLessThan(SETTLEMENT_GRID_MAX);
    });

    it('road widths/surfaces are closed enums', () => {
        expect(ROAD_WIDTHS).toEqual([1, 1.5, 2]);
        expect(ROAD_SURFACES).toEqual(['dirt', 'cobble']);
    });

    it('token scale sits under the cell (shared-square law) and rotation steps divide 360', () => {
        expect(TOKEN_SCALE).toBeGreaterThan(0);
        expect(TOKEN_SCALE).toBeLessThan(1);
        expect(360 % ROTATION_STEP_DEGREES).toBe(0);
    });
});
