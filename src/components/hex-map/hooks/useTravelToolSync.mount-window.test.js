// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 22:28:32
// Regression lock for bug-hex-mount-window-silent-trip-cancel.md: during the
// fresh-boot mount/hydration window a client could silently DESTROY a live
// trip. Branch 3 of useTravelToolSync fell to its legacy `cancel` action when
// the LOCAL useSyncedState channel (travelMgmt.isTravelActive) still rendered
// a live trip (its declared default `init.travelMode`, e.g. a file-carried or
// just-claimed mode) while the SHARED authority read `getRuntimeValue('campaign',
// 'travel-mode')` momentarily returned null/missing — the boot change-data seed
// had not landed, or a null change-echo REMOVED the key. Two live sightings,
// both landing the exact cancelTravel byte signature with zero user cancel.
//
// Fix: the shared authority read is THREE-valued — live / CONFIRMED 'inactive'
// / UNKNOWN (missing). An UNKNOWN read is never authority to destroy a trip;
// branch 3 ADOPTs (settles, keeps the trip) instead of cancelling. This file
// pins the two UNKNOWN sightings and the tri-state boundary — a CONFIRMED
// 'inactive' byte still cancels. The other sanctioned cancels are pinned in
// siblings: the deliberate own-trip exit and the no-lane legacy contract in
// useTravelToolSync.shared-trip.test.js, the no-lane seam itself in
// useTravelToolSync.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useTravelToolSync from './useTravelToolSync.js';
import { TOOL_TRAVEL, TOOL_NONE } from '../../../config/outdoorConfig.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => undefined),
}));

vi.mock('../../../services/maps/travelSession.js', () => ({
    getSessionId: vi.fn(() => 'tab-MINE'),
    getTripOwner: vi.fn(() => ''),
}));

import { getTripOwner } from '../../../services/maps/travelSession.js';

describe('useTravelToolSync — mount-window silent trip cancel (authority UNKNOWN ≠ trip-over)', () => {
    const createTravelMgmt = (travelMode, isTravelActive = travelMode !== 'inactive') => ({
        travelMode,
        isTravelActive,
        startPlanning: vi.fn(),
        cancelTravel: vi.fn(),
    });

    const renderSync = ({ tool, travelMgmt, handleGenerateWeather = vi.fn(), setTool = vi.fn(), hasPersistedWeather = true, hasLoadedTrip = false, campaignName = 'test' }) => {
        const initialProps = { tool, travelMgmt, weatherHandler: handleGenerateWeather, setTool, hasPersistedWeather, hasLoadedTrip, campaignName };
        const utils = renderHook(
            (p) => useTravelToolSync(p.tool, p.travelMgmt, p.weatherHandler, p.setTool, { hasPersistedWeather: p.hasPersistedWeather, hasLoadedTrip: p.hasLoadedTrip, campaignName: p.campaignName }),
            { initialProps }
        );
        return { ...utils, rerender: (changes) => utils.rerender({ ...initialProps, ...changes }) };
    };

    beforeEach(() => {
        getRuntimeValue.mockReset();
        getRuntimeValue.mockReturnValue(undefined);
        getTripOwner.mockReset();
        getTripOwner.mockReturnValue('');
    });

    it('sighting 1: fresh-boot reopen, local active + authority UNKNOWN ⇒ NO cancelTravel (adopts)', () => {
        // Fresh boot: mounted idle (no resume immunity). A trip lands in the
        // LOCAL mirror (isTravelActive true via file/SSE default) while the
        // shared travel-mode read is still missing (boot seed lag / null-echo
        // key removal) — the exact two-channel divergence the clobber rode.
        getRuntimeValue.mockReturnValue(null); // UNKNOWN authority
        const idle = createTravelMgmt('inactive');
        const setTool = vi.fn();
        const { rerender } = renderSync({ tool: TOOL_NONE, travelMgmt: idle, setTool });

        const live = createTravelMgmt('traveling');
        rerender({ travelMgmt: live }); // tool stays NONE, local flips active

        expect(live.cancelTravel).not.toHaveBeenCalled();
        expect(live.startPlanning).not.toHaveBeenCalled();
        expect(setTool).toHaveBeenCalledWith(TOOL_TRAVEL); // adopted, not destroyed
    });

    it('sighting 2: own-press then desync to NONE while authority UNKNOWN ⇒ NO cancel (recovers the press)', () => {
        // First-press-after-fresh-boot: press runs startPlanning (claims
        // ownership), then mid-churn the tool desyncs back to NONE with the
        // trip still live locally but travel-mode absent — pre-fix the
        // prevTool===TOOL_TRAVEL leg cancelled the just-claimed trip.
        const idle = createTravelMgmt('inactive');
        const setTool = vi.fn();
        const { rerender } = renderSync({ tool: TOOL_NONE, travelMgmt: idle, setTool });

        // Press: local still inactive for the activation branch, owner claim runs.
        getRuntimeValue.mockReturnValue('planning');
        rerender({ tool: TOOL_TRAVEL });
        expect(idle.startPlanning).toHaveBeenCalledTimes(1);

        // Churn: tool desynced to NONE, local renders the just-claimed trip
        // live, but the shared authority key is momentarily missing.
        getRuntimeValue.mockReturnValue(null);
        const planning = createTravelMgmt('planning');
        rerender({ tool: TOOL_NONE, travelMgmt: planning });

        expect(planning.cancelTravel).not.toHaveBeenCalled();
        expect(setTool).toHaveBeenLastCalledWith(TOOL_TRAVEL); // press recovered
    });

    it('CONFIRMED inactive authority still honours the pinned external-start cancel', () => {
        // The tri-state boundary: an explicit 'inactive' byte IS a confirmed
        // trip-over, so the legacy non-resume external-start cancel stands —
        // only UNKNOWN (missing) reads are held inert.
        getRuntimeValue.mockReturnValue('inactive');
        const idle = createTravelMgmt('inactive');
        const { rerender } = renderSync({ tool: TOOL_NONE, travelMgmt: idle });

        const external = createTravelMgmt('traveling'); // local says live
        rerender({ travelMgmt: external });

        expect(external.cancelTravel).toHaveBeenCalledTimes(1);
    });
});