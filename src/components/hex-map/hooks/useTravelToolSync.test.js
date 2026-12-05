// @maintained-by-ai 2026-11-28
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import useTravelToolSync from './useTravelToolSync.js';
import { TOOL_TRAVEL, TOOL_NONE, TOOL_PAINT } from '../../../config/outdoorConfig.js';

// This file owns the LEGACY no-lane seam (campaignName empty ⇒ the shared-trip
// authority is never consulted): the mount guard, the activation/weather lane,
// the no-lane cancel + toggle-mirror laws, and the two resume gates
// (hasLoadedTrip / mounted-live). Sibling owners: useTravelToolSync.shared-trip
// .test.js and .mount-window.test.js own the wired-lane authority (foreign
// adopt/hold, UNKNOWN-authority adopt); .parity.test.js owns the committed
// travelPanelOpen face, including the arrival auto-unpress that force-toggles
// the tool to TOOL_NONE and the single-press re-entry it arms.
//
// Source contract (useTravelToolSync.js): one effect with three top-level
// branches after a mount guard, keyed ONLY on tool === TOOL_TRAVEL,
// travelMgmt.travelMode === 'inactive', travelMgmt.isTravelActive, and the
// resume/adoption session gate (openedLive || hasLoadedTrip). Other tool
// identities and other travelMode values are indistinguishable to the source,
// so each branch is pinned once instead of per-permutation.
describe('useTravelToolSync — no-lane travel<->tool sync seam', () => {
    // Mirrors useTravelManagement: isTravelActive is derived from travelMode.
    const createTravelMgmt = (travelMode = 'inactive', isTravelActive = travelMode !== 'inactive') => ({
        travelMode,
        isTravelActive,
        startPlanning: vi.fn(),
        cancelTravel: vi.fn(),
    });

    // Threads every hook argument through props (like the real HexMap.jsx),
    // so rerender can change any single input while keeping the others stable.
    // hasPersistedWeather defaults false (a map file with no weather object).
    const renderSync = ({ tool, travelMgmt, handleGenerateWeather = vi.fn(), setTool = vi.fn(), hasPersistedWeather = false, hasLoadedTrip = false }) => {
        const initialProps = { tool, travelMgmt, weatherHandler: handleGenerateWeather, setTool, hasPersistedWeather, hasLoadedTrip };
        const utils = renderHook(
            (p) => useTravelToolSync(p.tool, p.travelMgmt, p.weatherHandler, p.setTool, { hasPersistedWeather: p.hasPersistedWeather, hasLoadedTrip: p.hasLoadedTrip }),
            { initialProps }
        );
        const rerender = (changes) => utils.rerender({ ...initialProps, ...changes });
        return { ...utils, rerender };
    };

    const noCalls = (travelMgmt, handleGenerateWeather, setTool) => {
        expect(travelMgmt.startPlanning).not.toHaveBeenCalled();
        expect(travelMgmt.cancelTravel).not.toHaveBeenCalled();
        expect(handleGenerateWeather).not.toHaveBeenCalled();
        expect(setTool).not.toHaveBeenCalled();
    };

    it.each`
        scenario                                                        | tool           | travelMode
        ${'travel tool pre-selected while travel is inactive'}          | ${TOOL_TRAVEL} | ${'inactive'}
        ${'a non-travel tool pre-selected while travel is active'}     | ${TOOL_PAINT}  | ${'active'}
    `('mount is a no-op even though branch conditions match: $scenario', ({ tool, travelMode }) => {
        // Without the toolInitRef guard, mount would fire setTool('none')
        // (travel+inactive) or cancelTravel (paint+active).
        const travelMgmt = createTravelMgmt(travelMode);
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();

        renderSync({ tool, travelMgmt, handleGenerateWeather, setTool });

        noCalls(travelMgmt, handleGenerateWeather, setTool);
    });

    it('starts planning and generates weather exactly once when the travel tool activates while inactive', () => {
        const travelMgmt = createTravelMgmt('inactive');
        // Day-pool fold (improve 2026-12-05 run-BA backlog): the press rolls
        // FIRST and hands the fresh roll to startPlanning EXPLICITLY — the
        // arm batch stamps travel-dailyBudget from the same weather the
        // panel will show (setWeather is invisible to the hook's closure
        // this tick). Pin the hand-off byte, not just the counts.
        const ROLLED = { condition: 'storm', label: 'Storm', budgetMod: 0.75 };
        const handleGenerateWeather = vi.fn(() => ROLLED);
        const setTool = vi.fn();

        const { rerender } = renderSync({ tool: TOOL_PAINT, travelMgmt, handleGenerateWeather, setTool });

        rerender({ tool: TOOL_TRAVEL });

        expect(travelMgmt.startPlanning).toHaveBeenCalledTimes(1);
        expect(travelMgmt.startPlanning).toHaveBeenCalledWith(ROLLED);
        expect(handleGenerateWeather).toHaveBeenCalledTimes(1);
        expect(travelMgmt.cancelTravel).not.toHaveBeenCalled();
        expect(setTool).not.toHaveBeenCalled();
    });

    // Backlog 2026-10-26-C: persisted (map-file) weather is deliberate GM
    // state. Tool activation surfaces it unchanged — suppression is a property
    // of the flag, not a one-shot budget consumed by the first activation, so
    // it holds across a full close-tool/reopen-tool cycle too.
    it('never re-rolls persisted weather, on first activation or after a close/reopen cycle', () => {
        const travelMgmt = createTravelMgmt('inactive');
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();

        const { rerender } = renderSync({
            tool: TOOL_NONE, travelMgmt, handleGenerateWeather, setTool, hasPersistedWeather: true,
        });

        rerender({ tool: TOOL_TRAVEL });
        expect(travelMgmt.startPlanning).toHaveBeenCalledTimes(1);
        // Persisted weather: no roll, so the arm takes the hook's closure
        // weather (null override) — the fold never re-rolls the GM's bytes.
        expect(travelMgmt.startPlanning).toHaveBeenCalledWith(null);
        expect(handleGenerateWeather).not.toHaveBeenCalled();
        expect(travelMgmt.cancelTravel).not.toHaveBeenCalled();
        expect(setTool).not.toHaveBeenCalled();

        rerender({ tool: TOOL_NONE });
        rerender({ tool: TOOL_TRAVEL });

        expect(travelMgmt.startPlanning).toHaveBeenCalledTimes(2);
        expect(handleGenerateWeather).not.toHaveBeenCalled();
    });

    it('does not restart planning when the travel tool activates while travel is already in progress', () => {
        // Source compares travelMode === 'inactive' only; any other mode
        // (planning/active/paused) takes the same inert path.
        const travelMgmt = createTravelMgmt('planning');
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();

        const { rerender } = renderSync({ tool: TOOL_NONE, travelMgmt, handleGenerateWeather, setTool });

        rerender({ tool: TOOL_TRAVEL });

        noCalls(travelMgmt, handleGenerateWeather, setTool);
    });

    it.each`
        travelMode    | isTravelActive | expectedCancelCalls | expectedTo
        ${'active'}   | ${true}        | ${1}                | ${'cancels running travel'}
        ${'inactive'} | ${false}       | ${0}                | ${'does nothing when travel is inactive'}
        ${'active'}   | ${false}       | ${0}                | ${'does not cancel on travelMode alone'}
        ${'inactive'} | ${true}        | ${1}                | ${'cancels on isTravelActive alone'}
    `('switching travel -> paint $expectedTo ($travelMode/$isTravelActive)', ({ travelMode, isTravelActive, expectedCancelCalls }) => {
        const travelMgmt = createTravelMgmt(travelMode, isTravelActive);
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();

        const { rerender } = renderSync({ tool: TOOL_TRAVEL, travelMgmt, handleGenerateWeather, setTool });

        rerender({ tool: TOOL_PAINT });

        expect(travelMgmt.cancelTravel).toHaveBeenCalledTimes(expectedCancelCalls);
        expect(travelMgmt.startPlanning).not.toHaveBeenCalled();
        expect(handleGenerateWeather).not.toHaveBeenCalled();
        expect(setTool).not.toHaveBeenCalled();
    });

    it('does nothing when travel advances externally while the travel tool stays selected, even with fresh collaborator identities', () => {
        // SSE-echo case: travelMgmt and callback identities churn, mode goes
        // inactive -> planning, tool stays selected — no branch may fire.
        const initialTravelMgmt = createTravelMgmt('inactive');
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();

        const { rerender } = renderSync({ tool: TOOL_TRAVEL, travelMgmt: initialTravelMgmt, handleGenerateWeather, setTool });

        const advancedTravelMgmt = createTravelMgmt('planning');
        const freshWeather = vi.fn();
        const freshSetTool = vi.fn();
        rerender({ travelMgmt: advancedTravelMgmt, handleGenerateWeather: freshWeather, setTool: freshSetTool });

        noCalls(initialTravelMgmt, handleGenerateWeather, setTool);
        noCalls(advancedTravelMgmt, freshWeather, freshSetTool);
    });

    it.each`
        gate                                                                                  | mountMode      | hasLoadedTrip
        ${'map-file trip adoption: hasLoadedTrip, trip materializes a beat AFTER mount'}     | ${'inactive'}  | ${true}
        ${'reopen-resume: trip live at mount with the tool NONE (mid-trip reload)'}          | ${'traveling'} | ${false}
    `('resume gate — $gate: live-trip churn never cancels, each pass mirrors the toggle, and intent still cancels', ({ mountMode, hasLoadedTrip }) => {
        // Improve 2026-10-26-D: post-load re-renders hand in fresh travelMgmt
        // identities; the immunity is session-sticky, not one-pass.
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();
        const mountMgmt = createTravelMgmt(mountMode);
        const { rerender } = renderSync({ tool: TOOL_NONE, travelMgmt: mountMgmt, handleGenerateWeather, setTool, hasLoadedTrip });

        const adopted = createTravelMgmt('traveling');
        rerender({ travelMgmt: adopted });
        const echoed = createTravelMgmt('planning');
        rerender({ travelMgmt: echoed });

        for (const mgmt of [mountMgmt, adopted, echoed]) {
            expect(mgmt.cancelTravel).not.toHaveBeenCalled();
            expect(mgmt.startPlanning).not.toHaveBeenCalled();
        }
        expect(handleGenerateWeather).not.toHaveBeenCalled();
        // Toggle-mirror (backlog 2026-10-27-G): every post-mount pass that
        // sees a live trip with the tool unselected auto-presses TOOL_TRAVEL
        // so the toolbar .active/aria-pressed state mirrors the mounted
        // panel — one press per live pass; the mount pass itself stays inert.
        expect(setTool).toHaveBeenCalledTimes(2);
        expect(setTool).toHaveBeenCalledWith(TOOL_TRAVEL);

        // Resume immunity must not extend to an intentional exit: pressing
        // then leaving the travel tool still cancels.
        rerender({ tool: TOOL_TRAVEL, travelMgmt: adopted });
        rerender({ tool: TOOL_PAINT, travelMgmt: adopted });
        expect(adopted.cancelTravel).toHaveBeenCalledTimes(1);
    });

    it('cancels externally-started travel when a non-travel tool is selected (no-lane legacy contract)', () => {
        // The cancel branch triggered by travelMgmt identity (SSE-driven
        // travel start) rather than a tool switch. Wired-lane counterparts
        // (confirmed-inactive still cancels; UNKNOWN adopts) are pinned in
        // useTravelToolSync.mount-window.test.js.
        const initialTravelMgmt = createTravelMgmt('inactive');
        const handleGenerateWeather = vi.fn();
        const setTool = vi.fn();

        const { rerender } = renderSync({ tool: TOOL_PAINT, travelMgmt: initialTravelMgmt, handleGenerateWeather, setTool });

        const startedTravelMgmt = createTravelMgmt('planning');
        rerender({ travelMgmt: startedTravelMgmt });

        expect(startedTravelMgmt.cancelTravel).toHaveBeenCalledTimes(1);
        expect(startedTravelMgmt.startPlanning).not.toHaveBeenCalled();
        expect(initialTravelMgmt.cancelTravel).not.toHaveBeenCalled();
        expect(handleGenerateWeather).not.toHaveBeenCalled();
        expect(setTool).not.toHaveBeenCalled();
    });
});
