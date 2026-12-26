// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
/*
 * useMapLoader — init lane (observable state before any load resolves).
 *
 * Owns here: while the initial load is pending the hook reports loading with
 * no map data and persists nothing (the mount-save guard: the `loading` state
 * plus the unclaimed held-bytes name together close every write path), and
 * hexMapNameRef starts NULL — it names the bytes HELD, not the mount prop
 * (#801), and is claimed only when a load's bytes land.
 *
 * Lane map (do NOT duplicate across these files):
 * - post-load setters + envelope persistence        -> useMapLoader.api.test.js
 * - mount/load args + loaded-field application      -> useMapLoader.loadExisting.test.js
 * - create-new-map bytes (real config defaults)     -> useMapLoader.createNew.test.js
 * - travelInit derivation from loaded travelState   -> useMapLoader.travelState.test.js
 *
 * This pass: consolidated the two pre-load tests into one single-render test
 * and removed three raw useRef pass-through assertions (the pre-load
 * hexMapDisplayNameRef seed, needsResetViewRef, travelStateRef) — all
 * unobservable before the load lands: every load path re-claims them before
 * setLoading(false), and the persistence effect that reads displayName is
 * gated on !loading.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import useMapLoader from './useMapLoader.js';

// Fake only the transport seam — config, hexKey, and travelService run real
// (none of them execute while the load is pending, so no fixture drift).
vi.mock('../../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
}));

import * as mapsService from '../../../services/maps/mapsService.js';

const characters = [
    { name: 'Thorin' },
    { name: 'Gandalf' },
];

// Renders the hook with a loadMapData promise that never resolves, so the
// pre-load state is observable deterministically instead of racing timers.
const renderWithPendingLoad = () => {
    mapsService.loadMapData.mockReturnValue(new Promise(() => {}));
    return renderHook(() => useMapLoader('test-campaign', 'test-map', characters));
};

describe('useMapLoader - initial state before load completes', () => {
    it('while the load is pending: loading with no map data, zero writes, held-bytes name unclaimed', () => {
        const { result } = renderWithPendingLoad();

        expect(result.current.loading).toBe(true);
        expect(result.current.mapData).toBeNull();
        expect(mapsService.saveMapData).not.toHaveBeenCalled();

        // #801: hexMapNameRef names the bytes HELD, not the mount prop — it
        // starts null (persistence name guard closed) and is claimed by the
        // load effect only when that load's bytes land, so an in-place
        // mapName change can never stale-close the save guard.
        expect(result.current.hexMapNameRef.current).toBeNull();
    });
});