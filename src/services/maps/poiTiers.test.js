// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:44:23
// Lane: POI overview tier scale (map-visual-polish Phase 3, audit item 18) —
// the pure size-hierarchy law behind POILayer's overview wrapper. Rendered
// behavior (sprite presence, wrapper scope) is pinned by
// src/components/hex-map/POILayer.test.jsx; this suite pins the pure function.
import { describe, it, expect } from 'vitest';
import { poiTierScale, POI_TIER_SCALE, POI_OVERVIEW_ZOOM } from './poiTiers.js';

describe('poiTierScale', () => {
    it('leaves every sprite untouched at or above the overview threshold', () => {
        // Known tiered types plus untiered/fallback types: the threshold
        // return is type-blind, and it is inclusive at the boundary.
        for (const type of [...Object.keys(POI_TIER_SCALE), 'tower', 'void-gate']) {
            expect(poiTierScale(type, POI_OVERVIEW_ZOOM)).toBe(1);
            expect(poiTierScale(type, 4)).toBe(1);
        }
    });

    it('below the threshold the tier table decides: capitals hardest, untiered types ride 1x', () => {
        const city = poiTierScale('city', 0.46);
        const settlement = poiTierScale('settlement', 0.46);
        const landmark = poiTierScale('landmark', 0.46);
        const tower = poiTierScale('tower', 0.46);
        // The function returns the table's own value for a tiered type…
        expect(city).toBe(POI_TIER_SCALE.city);
        // …and the hierarchy is capitals > settlements > landmarks > 1x.
        // tower === 1 pins the table-miss (?? 1) contract for untiered types.
        expect(city).toBeGreaterThan(settlement);
        expect(settlement).toBeGreaterThan(landmark);
        expect(landmark).toBeGreaterThan(tower);
        expect(tower).toBe(1);
    });
});
