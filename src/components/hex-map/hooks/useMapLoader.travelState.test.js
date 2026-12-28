// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 08:48:04
/*
 * useMapLoader — travelInit derivation lane.
 *
 * Owns here: the loaded map's travelState block → travelInit exact shape —
 * verbatim restore, fresh defaults, the inactive/destination OR-gate,
 * junk/null field coercion, and dailyBudget resolution (explicit numeric
 * wins — even over a persisted weather mod; zero survives the typeof guard;
 * missing/junk re-derives from pace × weather budgetMod).
 *
 * HEX-CRAWL REWORK (owner ruling 2026-12-27): travelInit is the REDUCED
 * snapshot shape { travelMode, travelPace, destination, accruedCost,
 * dailyBudget, dayExhausted, forcedMarchHours, believedPosition } — the
 * path/pathIndex lane is GONE. A legacy disk doc carrying path bytes still
 * LOADS; the keys are simply ignored (the verbatim-restore test below pins
 * the ignoring).
 *
 * Lane map (do NOT duplicate across these files):
 * - mount/load args + loaded-field application  -> useMapLoader.loadExisting.test.js
 * - pre-load defaults and ref seeding           -> useMapLoader.init.test.js
 * - create-new-map bytes (miss / load reject)   -> useMapLoader.createNew.test.js
 * - setTravelInit / setTravelStateRef + persistence -> useMapLoader.api.test.js
 * - live-store trip adoption/reconcile          -> useMapLoader.quiet-adopt-reconcile.test.js
 *
 * Fake only the transport seam (#791). Config, hexKey, and travelService run
 * real (#800/#802), so the budget bytes surfaced by this lane are pinned to
 * actual rules once: normal 4, fast 5. The full pace table belongs to
 * travelService's own tests, not this merge arm. Passthrough vs recomputation
 * is proven by value (12 ≠ fast-derived 5; 0 ≠ 5), so no call-count
 * assertions on the real service are needed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import useMapLoader from './useMapLoader.js';

vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
}));

import * as mapsService from '../../../services/maps/mapsService.js';

const CAMPAIGN = 'test-campaign';
const MAP = 'test-map';

const characters = [
    { name: 'Thorin' },
    { name: 'Gandalf' },
];

const createMapData = (overrides = {}) => ({
    terrain: {},
    rivers: [],
    roads: [],
    pois: [],
    gridSize: 10,
    zoom: 2,
    panX: 0,
    panY: 0,
    marchingOrder: [],
    partyPosition: null,
    weather: null,
    ...overrides,
});

// Renders the hook against a map whose load resolves and waits for the load
// to finish with waitFor (no fixed timers, #783), so the post-load state is
// observed deterministically.
const renderLoadedMap = async (mapDataOverrides) => {
    mapsService.loadMapData.mockResolvedValue(createMapData(mapDataOverrides));
    const { result } = renderHook(() => useMapLoader(CAMPAIGN, MAP, characters));
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result;
};

describe('useMapLoader - travel state', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    // Budget-at-mount weather seed (improve 2026-10-26-E budget-at-mount):
    // an explicit numeric dailyBudget in the file is the stamped resume
    // authority — it survives untouched, never re-derived from pace or from
    // the persisted weather's budgetMod (run-E one-frame-off fix).
    it('restores a full travel block verbatim — an explicit numeric dailyBudget survives both pace derivation and a weather mod', async () => {
        const result = await renderLoadedMap({
            weather: { condition: 'storm', label: 'Storm', budgetMod: 0.75 },
            travelState: {
                travelMode: 'active',
                travelPace: 'fast',
                forcedMarchHours: 2,
                accruedCost: 10,
                dailyBudget: 12,
                destination: 'City A',
                // Legacy path bytes on a disk doc: the manual-step model
                // (owner ruling 2026-12-27) deleted the path lane — the file
                // still LOADS, the keys are simply ignored (pinned below:
                // neither key rides the adopted snapshot).
                path: [{ col: 0, row: 0 }],
                pathIndex: 3,
                dayExhausted: true,
                believedPosition: { col: 7, row: 3 },
            },
        });

        // Explicit 12 survives the typeof-number branch untouched: the
        // weather-modded fast-derived counterfactual is floor(5 × 0.75) = 3.
        // The reduced snapshot shape carries ONLY the trip's day-state fields
        // — the ignored path/pathIndex bytes above are absent. The R5 believed
        // position resumes verbatim (Phase 2 passthrough).
        expect(result.current.travelInit).toEqual({
            travelMode: 'active',
            travelPace: 'fast',
            forcedMarchHours: 2,
            accruedCost: 10,
            dailyBudget: 12,
            destination: 'City A',
            dayExhausted: true,
            believedPosition: { col: 7, row: 3 },
        });
    });

    it.each([
        ['absent', {}],
        ['empty', { travelState: {} }],
        ['inactive without a destination', { travelState: { travelMode: 'inactive', destination: null } }],
    ])('keeps travelInit null when travelState is %s', async (_label, overrides) => {
        const result = await renderLoadedMap(overrides);

        expect(result.current.travelInit).toBeNull();
    });

    // The positive side of the same gate, consolidated into one parameterized
    // test: EITHER witness — a destination under inactive mode, or an active
    // mode with no destination — makes the block a live trip. The gate is
    // mode OR destination, not AND; both rows take the identical derivation
    // path (full defaults) and pin the identical full shape.
    it.each([
        ['a destination-only block', { travelState: { destination: 'City' } }, 'inactive', 'City'],
        ['an active trip with no destination', { travelState: { travelMode: 'active' } }, 'active', null],
    ])('derives the full default shape for %s', async (_label, overrides, travelMode, destination) => {
        const result = await renderLoadedMap(overrides);

        // Pins normal-pace budget 4 from the real travelService: a
        // gate-witnessing block is a live trip with every missing field
        // defaulted; the witness fields themselves ride verbatim.
        expect(result.current.travelInit).toEqual({
            travelMode,
            travelPace: 'normal',
            forcedMarchHours: 0,
            accruedCost: 0,
            dailyBudget: 4,
            destination,
            dayExhausted: false,
            believedPosition: null,
        });
    });

    it('coerces null and junk travel fields to defaults, recomputing a junk dailyBudget from the preserved pace', async () => {
        const result = await renderLoadedMap({
            travelState: {
                travelMode: 'active',
                travelPace: 'fast',
                forcedMarchHours: null,
                accruedCost: 'not a number',
                dailyBudget: 'not a number',
                destination: '',
            },
        });

        // The preserved truthy pace 'fast' drives the junk-budget recompute
        // (real fast budget is 5, not normal's 4); every invalid sibling
        // field falls back to its default.
        expect(result.current.travelInit).toEqual({
            travelMode: 'active',
            travelPace: 'fast',
            forcedMarchHours: 0,
            accruedCost: 0,
            dailyBudget: 5,
            destination: null,
            dayExhausted: false,
            believedPosition: null,
        });
    });

    it('keeps an explicit zero dailyBudget instead of recomputing it', async () => {
        const result = await renderLoadedMap({
            travelState: { travelMode: 'active', destination: 'City', travelPace: 'fast', dailyBudget: 0 },
        });

        // Zero survives the typeof guard (fast-derived would be 5).
        expect(result.current.travelInit.dailyBudget).toBe(0);
    });

    // The re-derive arm of the weather seed: the persisted weather's
    // budgetMod applies to a trip MISSING a numeric dailyBudget — it never
    // adopts the un-modded base (run-E one-frame-off fix). The immunity arm
    // (explicit numeric survives the mod) is proven by the verbatim-restore
    // test above, whose full-shape pin carries dailyBudget 12 under mod 0.75.
    it('re-derives a missing dailyBudget with the file weather mod applied', async () => {
        const result = await renderLoadedMap({
            weather: { condition: 'storm', label: 'Storm', budgetMod: 0.75 },
            travelState: { travelMode: 'active', destination: 'City', travelPace: 'normal' },
        });

        // floor(4 × 0.75) = 3 — never the un-modded base 4.
        expect(result.current.travelInit.dailyBudget).toBe(3);
    });
});
