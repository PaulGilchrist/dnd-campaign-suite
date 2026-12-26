// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
// Lane: POI overview tier scale (map-visual-polish Phase 3, audit item 18) —
// the pure size-hierarchy law behind POILayer's overview wrapper.
import { describe, it, expect } from 'vitest';
import { poiTierScale, POI_TIER_SCALE, POI_OVERVIEW_ZOOM } from './poiTiers.js';

describe('poiTierScale', () => {
    it('leaves the world-size sprite untouched at/above the overview threshold', () => {
        for (const type of Object.keys(POI_TIER_SCALE)) {
            expect(poiTierScale(type, POI_OVERVIEW_ZOOM)).toBe(1);
            expect(poiTierScale(type, 4)).toBe(1);
        }
    });

    it('scales by tier below the threshold, capitals hardest', () => {
        expect(poiTierScale('city', 0.46)).toBe(POI_TIER_SCALE.city);
        expect(poiTierScale('settlement', 0.46)).toBe(POI_TIER_SCALE.settlement);
        expect(poiTierScale('city', 0.46)).toBeGreaterThan(poiTierScale('settlement', 0.46));
        expect(poiTierScale('settlement', 0.46)).toBeGreaterThan(poiTierScale('tower', 0.46));
    });

    it('unknown types ride 1x (the tier table is known rules data)', () => {
        expect(poiTierScale('void-gate', 0.46)).toBe(1);
        expect(poiTierScale(undefined, 0.2)).toBe(1);
    });
});
