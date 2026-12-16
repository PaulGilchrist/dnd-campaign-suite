// @maintained-by-ai 2026-11-28
/*
 * useMapLoader — travelInit derivation lane.
 *
 * Owns here: the loaded map's travelState block → travelInit exact shape —
 * verbatim restore, fresh defaults, the inactive/destination OR-gate,
 * junk/null field coercion, and dailyBudget resolution (explicit numeric
 * wins — even over a persisted weather mod; zero survives the typeof guard;
 * missing/junk re-derives from pace × weather budgetMod).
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

    it('restores a full travel block verbatim, keeping an explicit numeric dailyBudget over pace derivation', async () => {
        const result = await renderLoadedMap({
            travelState: {
                travelMode: 'active',
                travelPace: 'fast',
                forcedMarchHours: 2,
                accruedCost: 10,
                dailyBudget: 12,
                destination: 'City A',
                path: [{ col: 0, row: 0 }],
                pathIndex: 3,
                dayExhausted: true,
            },
        });

        // dailyBudget 12 ≠ the fast-derived 5, proving the explicit value wins.
        expect(result.current.travelInit).toEqual({
            travelMode: 'active',
            travelPace: 'fast',
            forcedMarchHours: 2,
            accruedCost: 10,
            dailyBudget: 12,
            destination: 'City A',
            path: [{ col: 0, row: 0 }],
            pathIndex: 3,
            dayExhausted: true,
        });
    });

    it('derives fresh defaults from a destination-only travel block', async () => {
        const result = await renderLoadedMap({
            travelState: { destination: 'City' },
        });

        // Pins normal-pace budget 4 from the real travelService: an
        // inactive-but-destined block is a live trip with every missing
        // field defaulted.
        expect(result.current.travelInit).toEqual({
            travelMode: 'inactive',
            travelPace: 'normal',
            forcedMarchHours: 0,
            accruedCost: 0,
            dailyBudget: 4,
            destination: 'City',
            path: [],
            pathIndex: 0,
            dayExhausted: false,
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

    it('surfaces an exact travelInit for an active trip without a destination — the live-trip gate is mode OR destination, not AND', async () => {
        const result = await renderLoadedMap({
            travelState: { travelMode: 'active' },
        });

        expect(result.current.travelInit).toEqual({
            travelMode: 'active',
            travelPace: 'normal',
            forcedMarchHours: 0,
            accruedCost: 0,
            dailyBudget: 4,
            destination: null,
            path: [],
            pathIndex: 0,
            dayExhausted: false,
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
                path: 'not an array',
                pathIndex: null,
            },
        });

        // A truthy-but-invalid pace is preserved and drives the recompute
        // (real fast budget is 5); everything invalid falls back to defaults.
        expect(result.current.travelInit).toEqual({
            travelMode: 'active',
            travelPace: 'fast',
            forcedMarchHours: 0,
            accruedCost: 0,
            dailyBudget: 5,
            destination: null,
            path: [],
            pathIndex: 0,
            dayExhausted: false,
        });
    });

    it('keeps an explicit zero dailyBudget instead of recomputing it', async () => {
        const result = await renderLoadedMap({
            travelState: { travelMode: 'active', destination: 'City', travelPace: 'fast', dailyBudget: 0 },
        });

        // Zero survives the typeof guard (fast-derived would be 5).
        expect(result.current.travelInit.dailyBudget).toBe(0);
    });

    // Budget-at-mount weather seed (improve 2026-10-26-E): the persisted
    // weather's budgetMod applies ONLY to the re-derive arm — a trip missing
    // a numeric dailyBudget never adopts the un-modded base (run-E
    // one-frame-off fix), while an explicit numeric budget is the stamped
    // resume authority and is never re-derived.
    it.each([
        ['a missing dailyBudget re-derives weather-modded from the file weather', {}, 3],
        ['an explicit dailyBudget survives untouched even under a weather mod', { dailyBudget: 12 }, 12],
    ])('%s', async (_label, travelStateOverrides, expectedBudget) => {
        const result = await renderLoadedMap({
            weather: { condition: 'storm', label: 'Storm', budgetMod: 0.75 },
            travelState: { travelMode: 'active', destination: 'City', travelPace: 'normal', ...travelStateOverrides },
        });

        // floor(4 × 0.75) = 3 on the re-derive arm; 12 ≠ floor(12 × 0.75) = 9.
        expect(result.current.travelInit.dailyBudget).toBe(expectedBudget);
    });
});
