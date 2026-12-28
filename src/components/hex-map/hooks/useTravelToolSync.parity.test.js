// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 14:15:49
// Improve JT 2026-11-11 — travel-tool/panel PARITY state machine at the hook
// seam. The desynced faces (pressed=true + panel absent, panel mounted +
// pressed=false) rode on the two-channel split: the toolbar button read the
// LOCAL `tool` useState while the TravelPanel mounted on the SYNCED
// travel-active value, with useTravelToolSync's effect passes reconciling one
// into the other — every settle gap between the two reads was a window where
// a harness/user could sample a lying face (worse: the absorbed-first-press
// flipped .active on without ever landing the trip).
// The fix collapses both faces onto ONE committed boolean the hook RETURNS:
// `travelPanelOpen` — the synced travelMgmt.isTravelActive value, read at
// render (same synced-value pattern as the 0cceb2c36 cross-client backfill;
// never through a ref), fed by HexMap to BOTH the toolbar .active/aria-pressed
// AND the TravelPanel mount. Panel open ⇔ aria-pressed=true is then true BY
// CONSTRUCTION in every commit. Pinned here:
//   • the returned face always equals the synced value, never the tool byte
//     (the source branches only on tool === TOOL_TRAVEL, so the face matrix
//     pins the pressed/unpressed axis once per synced state);
//   • a press whose activation has not landed shows the coherent CLOSED face
//     (the absorbed-press law is now aria-honest), and the landing echo opens
//     BOTH faces in the same value;
//   • arrival auto-unpress clears the face AND force-toggles the tool off
//     (so the next press toggles toward TOOL_TRAVEL — single-press re-entry).
// Sibling owners (do not duplicate here): useTravelToolSync.test.js — the
// no-lane activation/weather/cancel/mirror seam; .shared-trip.test.js — wired
// foreign-trip adopt/hold; .mount-window.test.js — UNKNOWN-authority sightings.
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import useTravelToolSync from './useTravelToolSync.js';
import { TOOL_TRAVEL, TOOL_NONE } from '../../../config/outdoorConfig.js';

vi.mock('../../../hooks/runtime/useRuntimeState.js', () => ({
    getRuntimeValue: vi.fn(() => undefined),
}));

vi.mock('../../../services/maps/travelSession.js', () => ({
    getSessionId: vi.fn(() => 'tab-MINE'),
    getTripOwner: vi.fn(() => ''),
}));

describe('useTravelToolSync — committed parity face (travelPanelOpen)', () => {
    // Mirrors useTravelManagement: isTravelActive is DERIVED from travelMode
    // (travelMode !== 'inactive') — the fixture derives it so contradictory
    // combinations are unrepresentable.
    const createTravelMgmt = (travelMode = 'inactive') => ({
        travelMode,
        isTravelActive: travelMode !== 'inactive',
        startPlanning: vi.fn(),
        cancelTravel: vi.fn(),
    });

    const renderSync = ({ tool, travelMgmt, handleGenerateWeather = vi.fn(), setTool = vi.fn(), hasPersistedWeather = true, hasLoadedTrip = false }) => {
        const initialProps = { tool, travelMgmt, weatherHandler: handleGenerateWeather, setTool, hasPersistedWeather, hasLoadedTrip };
        const utils = renderHook(
            (p) => useTravelToolSync(p.tool, p.travelMgmt, p.weatherHandler, p.setTool, { hasPersistedWeather: p.hasPersistedWeather, hasLoadedTrip: p.hasLoadedTrip }),
            { initialProps }
        );
        const rerender = (changes) => utils.rerender({ ...initialProps, ...changes });
        return { ...utils, rerender };
    };

    it.each`
        scenario                                              | tool        | mode        | open
        ${'tool unpressed while travel is idle reads CLOSED'}  | ${TOOL_NONE}   | ${'inactive'}   | ${false}
        ${'tool pressed while activation has not landed reads CLOSED (absorbed-press: no ghost .active face)'} | ${TOOL_TRAVEL} | ${'inactive'}   | ${false}
        ${'unpressed live trip (adopted/resumed at mount) reads OPEN'} | ${TOOL_NONE}   | ${'traveling'}  | ${true}
        ${'pressed live trip reads OPEN'}                      | ${TOOL_TRAVEL} | ${'paused'}     | ${true}
    `('face equals the SYNCED value, never the tool byte — $scenario', ({ tool, mode, open }) => {
        const { result } = renderSync({ tool, travelMgmt: createTravelMgmt(mode) });
        expect(result.current.travelPanelOpen).toBe(open);
    });

    it('press → unlanded activation stays CLOSED coherently, then the landing echo OPENS in one value', () => {
        const idle = createTravelMgmt('inactive');
        const setTool = vi.fn();
        const { result, rerender } = renderSync({ tool: TOOL_NONE, travelMgmt: idle, setTool });

        // Press: activation dispatches; until the synced byte commits, BOTH
        // faces (this value feeds toolbar AND panel) stay closed together.
        rerender({ tool: TOOL_TRAVEL, travelMgmt: idle });
        expect(idle.startPlanning).toHaveBeenCalledTimes(1);
        expect(result.current.travelPanelOpen).toBe(false);

        // Activation echo commits planning — the one boolean both faces read.
        rerender({ tool: TOOL_TRAVEL, travelMgmt: createTravelMgmt('planning') });
        expect(result.current.travelPanelOpen).toBe(true);
        expect(idle.cancelTravel).not.toHaveBeenCalled();
    });

    it('arrival auto-unpress clears the face AND force-toggles the tool toward a single-press re-entry', () => {
        // Live trip while pressed → arrival (mode byte flips inactive): the
        // OPEN face closes on the same synced value the panel unmounts on,
        // and the tool is cleared to NONE so the NEXT toolbar press toggles
        // toward TOOL_TRAVEL — press 1 lands (no press-probe-press dance).
        const live = createTravelMgmt('traveling');
        const setTool = vi.fn();
        const { result, rerender } = renderSync({ tool: TOOL_TRAVEL, travelMgmt: live, setTool });
        expect(result.current.travelPanelOpen).toBe(true);

        const arrived = createTravelMgmt('inactive');
        rerender({ tool: TOOL_TRAVEL, travelMgmt: arrived });
        expect(result.current.travelPanelOpen).toBe(false);
        expect(setTool).toHaveBeenCalledWith(TOOL_NONE); // tool re-armed for one-press re-entry

        // Re-entry press: the toolbar applies the force-off (tool → NONE),
        // then the single re-entry press toggles NONE → TOOL_TRAVEL over an
        // idle trip = activation, exactly one press needed.
        rerender({ tool: TOOL_NONE, travelMgmt: arrived });
        rerender({ tool: TOOL_TRAVEL, travelMgmt: arrived });
        expect(arrived.startPlanning).toHaveBeenCalledTimes(1);
    });
});
