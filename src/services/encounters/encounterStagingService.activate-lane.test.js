// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:17:21
// Active-map single source of truth (backlog 2026-11-11 split-brain improve):
// the staging lane must END on the `/activate` lane — the same client path
// the Maps-manager Activate button rides — so the server-owned `activeMaps`
// (which renders the list's ACTIVE chip) and `__map__` (stampActiveMapContext)
// match the board the GM navigated to after an accepted COMBAT travel event.
// Non-combat accepts never reach this service at all (routing is pinned in
// components/hex-map/HexMap.additional.test.jsx), so they activate nothing.
//
// Create/reuse/cover semantics stay in encounterStagingService.test.js;
// this file owns ONLY the activate-lane leg: invocation order on both legs,
// failure propagation, and the awaited-write-before-activate guarantee.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as mapsService from '../maps/mapsService.js';
import {
    STAGING_MAP_NAME,
    STAGING_MAP_SLUG,
    stageEventEncounterMap,
} from './encounterStagingService.js';

vi.mock('../maps/mapsService.js', async () => {
    const actual = await vi.importActual('../maps/mapsService.js');
    return {
        ...actual,
        loadMaps: vi.fn(),
        createMap: vi.fn(),
        saveMapData: vi.fn(),
        activateMap: vi.fn(),
    };
});

const CN = 'test-campaign';
const BASELINE_MAPS = [{ name: 'Test Map', fileName: 'test-map.json', type: 'indoor' }];
const STAGING_ROW = { name: STAGING_MAP_NAME, fileName: `${STAGING_MAP_SLUG}.json`, type: 'indoor' };

// Shared call recorder: proves invocation ORDERING (activate rides AFTER the
// authoritative PUT) across the individual vi.fn mocks. The completion
// guarantee (activate waits for the PUT to RESOLVE) is the gated test below.
let calls;
const track = () => {
    calls = [];
    mapsService.loadMaps.mockImplementation(async () => ({ maps: BASELINE_MAPS }));
    mapsService.createMap.mockImplementation(async () => { calls.push('create'); return {}; });
    mapsService.saveMapData.mockImplementation(async () => { calls.push('put'); return {}; });
    mapsService.activateMap.mockImplementation(async () => { calls.push('activate'); return {}; });
};

beforeEach(() => {
    vi.clearAllMocks();
    track();
});

describe('stageEventEncounterMap — activate lane (split-brain fix)', () => {
    it.each([
        {
            leg: 'first accept (create leg)',
            maps: BASELINE_MAPS,
            ordering: ['create', 'put', 'activate'],
        },
        {
            leg: 'reuse accept (no re-create)',
            maps: [...BASELINE_MAPS, STAGING_ROW],
            ordering: ['put', 'activate'],
        },
    ])('$leg — activates the stage ONCE, after the authoritative PUT, by its canonical name', async ({ maps, ordering }) => {
        mapsService.loadMaps.mockImplementation(async () => ({ maps }));

        await stageEventEncounterMap({ campaignName: CN, rng: () => 0.5 });

        expect(mapsService.activateMap).toHaveBeenCalledTimes(1);
        expect(mapsService.activateMap).toHaveBeenCalledWith(CN, STAGING_MAP_NAME);
        // The recorder pins the whole lane per leg: create (first leg only)
        // → PUT → activate — a re-create on the reuse leg shows up here.
        expect(calls).toEqual(ordering);
    });

    it('a FAILED activation rejects the staging (no silently-stale ACTIVE chip)', async () => {
        mapsService.activateMap.mockImplementation(async () => { throw new Error('activate 403'); });

        await expect(
            stageEventEncounterMap({ campaignName: CN, rng: () => 0.5 })
        ).rejects.toThrow('activate 403');
    });

    it('activation never fires before the document write LANDS (awaited, not merely invoked)', async () => {
        // Gate the authoritative PUT: while its promise is still pending,
        // activation must NOT have fired. A missing `await` on saveMapData
        // would let /activate race the write — the exact split-brain shape
        // this lane exists to prevent (activating an unwritten document).
        let releasePut;
        const putPending = new Promise((resolve) => { releasePut = resolve; });
        let markPutInvoked;
        const putInvoked = new Promise((resolve) => { markPutInvoked = resolve; });
        mapsService.saveMapData.mockImplementation(async () => {
            markPutInvoked();
            await putPending;
            return {};
        });

        const staging = stageEventEncounterMap({ campaignName: CN, rng: () => 0.5 });
        await putInvoked; // the PUT is in flight — it has NOT resolved yet
        expect(mapsService.activateMap).not.toHaveBeenCalled();

        releasePut();
        await staging;
        expect(mapsService.activateMap).toHaveBeenCalledTimes(1);
    });
});