// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import HexMap3D from './HexMap3D.jsx';

// HexMap3D container lane (outdoor twin of Map3D.test.jsx). Map3D.test owns
// the INDOOR shell; the dev census handle (globalThis.__hexmap3d) is owned by
// ./HexMap3D.dev-census.test.jsx and the scene class by ./hex3dScene*.test.js.
// This file owns what HexMap3D does ONCE MOUNTED: toolbar title + exit
// dispatch, the counts line (singular/plural + hidden-POI table), the
// camera-hint placement, the a11y tier, scene lifecycle (loading/error,
// late-init release, dispose-once), the exact structural → buildMap payload,
// the patch lanes (party/travelPath/weather/toggles) that must NEVER reach
// buildMap (the indoor camera-reset bug class), and the ready-gated camera
// controls.
// hex3dScene.js is mocked with a full call-arg census surface; three.js is
// never loaded in this file.

const buildMapMock = vi.fn();
const setTogglesMock = vi.fn();
const updatePartyMock = vi.fn();
const updateTravelPathMock = vi.fn();
const setWeatherMock = vi.fn();
const topDownMock = vi.fn();
const stepCameraMock = vi.fn();
const disposeMock = vi.fn();
const initMock = vi.fn();
const constructedContainers = [];

// Keyboard lane harness (indoor Map3D.test twin): mocked useHeldKeys captures
// the live opts so wiring — ready-gating + stepCamera/topDown routing — is
// asserted without real listeners or rAF pumps. The hook's own guards are
// pinned in src/hooks/ui/useHeldKeys.test.js.
const keyLane = vi.hoisted(() => ({ opts: null }));
vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: (opts) => { keyLane.opts = opts; },
}));

vi.mock('./hex3dScene.js', () => ({
    Hex3DScene: class {
        constructor(container) {
            constructedContainers.push(container);
        }
        init() {
            return initMock();
        }
        buildMap(data) {
            // Return the spy's value so per-test overrides (e.g.
            // mockRejectedValueOnce) flow through; the default
            // mockResolvedValue(true) mirrors the real async buildMap
            // contract — resolves `true` when the scene is populated (the
            // dev handle gates on it).
            return buildMapMock(data);
        }
        setToggles(toggles) {
            setTogglesMock(toggles);
        }
        updateParty(partyPosition) {
            updatePartyMock(partyPosition);
        }
        updateTravelPath(path, pathIndex) {
            updateTravelPathMock(path, pathIndex);
        }
        setWeather(weather) {
            setWeatherMock(weather);
        }
        stepCamera(input) {
            stepCameraMock(input);
        }
        topDown() {
            topDownMock();
        }
        dispose() {
            // Mirror the real scene's idempotent dispose guard: HexMap3D's
            // late-init leg can reach dispose twice (unmount cleanup + the
            // post-await disposed branch) and the second call must be a no-op.
            if (this.disposed) return;
            this.disposed = true;
            disposeMock();
        }
    },
}));

const terrain = { '0,0': 'forest', '1,1': 'water' };
const roads = [{ id: 'r1', hexes: ['0,0', '1,0'] }];
const pois = [{ id: 'p1', type: 'city', col: 2, row: 2, visible: true, label: 'Metropolis' }];

const hex3dProps = (overrides = {}) => ({
    displayName: 'North Reach',
    hexCols: 60,
    hexRows: 30,
    terrain,
    rivers: ['5,5', '6,5'],
    roads,
    pois,
    partyPosition: { col: 3, row: 3 },
    travelPath: [],
    travelPathIndex: 0,
    weather: null,
    isLocalhost: true,
    onExit: vi.fn(),
    ...overrides,
});

const renderHex3D = (overrides = {}) => {
    const props = hex3dProps(overrides);
    return { ...render(<HexMap3D {...props} />), props };
};

describe('HexMap3D', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        buildMapMock.mockResolvedValue(true);
        constructedContainers.length = 0;
    });

    it('renders the toolbar name — falling back to "3D Map" when unnamed — and fires onExit from the 2D button', () => {
        const { props } = renderHex3D();
        expect(screen.getByText('North Reach')).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('Back to 2D map'));
        expect(props.onExit).toHaveBeenCalledTimes(1);

        cleanup();
        renderHex3D({ displayName: undefined });
        expect(screen.getByText('3D Map')).toBeInTheDocument();
    });

    // Backlog 2026-11-02 BD: the counts line pluralizes each slot honestly
    // (1 → singular, 0/≥2 → plural, byte-matching the old rendering for 0/≥2)
    // and the POI slot is visibility-aware — LAN counts only visible POIs
    // (mesh lane skips hidden), GM counts all and qualifies the hidden ones.
    describe('counts line singular/plural + hidden-POI table', () => {
        const renderCounts = (overrides = {}) => {
            cleanup();
            render(<HexMap3D {...hex3dProps(overrides)} />);
            return screen.getByText(/hex(es)? ·/).textContent;
        };

        const hiddenPoi = { id: 'p0', type: 'town', col: 0, row: 0, visible: false, label: 'Secret' };

        it('pluralizes every slot: singular at exactly 1, plural at 0 and ≥2 (byte-stable)', () => {
            expect(renderCounts({
                hexCols: 0,
                hexRows: 30,
                pois: [],
                roads: [],
                rivers: [],
            })).toBe('0 hexes · 0 POIs · 0 roads · 0 river hexes');

            expect(renderCounts({
                hexCols: 1,
                hexRows: 1,
                pois: [pois[0]],
                roads: [roads[0]],
                rivers: ['5,5'],
            })).toBe('1 hex · 1 POI · 1 road · 1 river hex');

            expect(renderCounts({
                hexCols: 2,
                hexRows: 3,
                pois: [pois[0], { ...pois[0], id: 'p2' }],
                roads: [roads[0], { id: 'r2', hexes: [] }],
                rivers: ['5,5', '6,5', '7,5'],
            })).toBe('6 hexes · 2 POIs · 2 roads · 3 river hexes');
        });

        it('GM face counts hidden POIs in the total with a "(N hidden)" qualifier — and carries none when nothing is hidden', () => {
            expect(renderCounts({
                hexCols: 1,
                hexRows: 2,
                pois: [pois[0], hiddenPoi],
                isLocalhost: true,
            })).toBe('2 hexes · 2 POIs (1 hidden) · 1 road · 2 river hexes');

            expect(renderCounts({
                hexCols: 1,
                hexRows: 1,
                pois: [hiddenPoi],
                roads: [],
                rivers: [],
                isLocalhost: true,
            })).toBe('1 hex · 1 POI (1 hidden) · 0 roads · 0 river hexes');

            expect(renderCounts({ isLocalhost: true })).not.toMatch(/hidden/);
        });

        it('LAN face counts only visible POIs and never leaks the hidden qualifier', () => {
            expect(renderCounts({
                hexCols: 1,
                hexRows: 2,
                pois: [pois[0], hiddenPoi],
                isLocalhost: false,
            })).toBe('2 hexes · 1 POI · 1 road · 2 river hexes');

            expect(renderCounts({
                hexCols: 1,
                hexRows: 1,
                pois: [hiddenPoi],
                roads: [],
                rivers: [],
                isLocalhost: false,
            })).toBe('1 hex · 0 POIs · 0 roads · 0 river hexes');
        });

        it('treats pois with visible undefined as visible on both faces (POILayer parity)', () => {
            const unpinned = { id: 'p3', type: 'town', col: 1, row: 1, label: 'Old' };
            expect(renderCounts({ pois: [unpinned], isLocalhost: true })).toBe(
                '1800 hexes · 1 POI · 1 road · 2 river hexes'
            );
            expect(renderCounts({ pois: [unpinned], isLocalhost: false })).toBe(
                '1800 hexes · 1 POI · 1 road · 2 river hexes'
            );
        });
    });

    it('toolbar chrome: exact camera-hint copy outside the viewport, every control by accessible name', () => {
        const { container } = renderHex3D();
        const hint = container.querySelector('.hex3d-hint');
        expect(hint).toBeTruthy();
        expect(hint.textContent).toBe('Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down');
        // Sibling of the viewport, never inside it — the hint must not sit
        // over the canvas and eat pointer events (indoor .map3d-hint idiom).
        expect(hint.closest('.hex3d-viewport')).toBeNull();

        // a11y tier mirrors Map3D.jsx (backlog 2026-11-01 AZ2): aria-label
        // mirrors the title so icon-ish text buttons expose a meaningful
        // accessible name; titles stay for hover tooltips.
        const exit = screen.getByRole('button', { name: 'Back to 2D map' });
        expect(exit).toHaveAttribute('aria-label', 'Back to 2D map');
        expect(exit).toHaveAttribute('title', 'Back to 2D map');
        const topDown = screen.getByRole('button', { name: 'Top-down view' });
        expect(topDown).toHaveAttribute('aria-label', 'Top-down view');
        expect(topDown).toHaveAttribute('title', 'Top-down view');
    });

    it('holds the viewport loading state until init resolves, then builds the exact scene payload', async () => {
        const { container } = renderHex3D();
        expect(screen.getByText('Loading 3D map…')).toBeInTheDocument();
        expect(buildMapMock).not.toHaveBeenCalled();

        await act(async () => {});

        expect(screen.queryByText('Loading 3D map…')).not.toBeInTheDocument();
        expect(constructedContainers).toHaveLength(1);
        expect(constructedContainers[0]).toBe(container.querySelector('.hex3d-viewport'));
        expect(buildMapMock).toHaveBeenCalledWith({
            hexCols: 60,
            hexRows: 30,
            terrain,
            rivers: ['5,5', '6,5'],
            roads,
            pois,
            isLocalhost: true,
        });
        expect(setTogglesMock).toHaveBeenCalledWith({ showLabels: true, showWeather: true });
        // Patch lanes paint once ready.
        expect(updatePartyMock).toHaveBeenCalledWith({ col: 3, row: 3 });
        expect(updateTravelPathMock).toHaveBeenCalledWith([], 0);
        expect(setWeatherMock).toHaveBeenCalledWith(null);
    });

    it('shows the init error in the viewport and never builds when init rejects', async () => {
        initMock.mockRejectedValueOnce(new Error('no webgl'));
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderHex3D();
        await act(async () => {});
        expect(screen.getByText('The 3D view could not be initialized.')).toBeInTheDocument();
        expect(screen.queryByText('Loading 3D map…')).not.toBeInTheDocument();
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(spy).toHaveBeenCalled();
        // B7-B #45: the rejected-init leg must RELEASE the scene — a late
        // throw leaves the WebGLRenderer allocated (hex3dScene.js:521) and an
        // undisposed context is the renderer-leak class (the browser's
        // ~16-context cap starves later mounts). Exactly one dispose: the
        // component stays mounted here, so the unmount cleanup adds none.
        expect(disposeMock).toHaveBeenCalledTimes(1);
        spy.mockRestore();
    });

    it('releases a scene whose init resolves AFTER unmount — exactly one dispose, no late build', async () => {
        let resolveInit;
        initMock.mockReturnValueOnce(new Promise((resolve) => { resolveInit = resolve; }));
        const { unmount } = renderHex3D();
        // Unmount while init is still in flight: the cleanup disposes the
        // partially-initialized scene immediately.
        unmount();
        expect(disposeMock).toHaveBeenCalledTimes(1);
        // The late init resolution must NOT resurrect the scene: the
        // component's disposed branch disposes again (a no-op on the real
        // idempotent guard) and never calls buildMap.
        await act(async () => { resolveInit(undefined); });
        expect(disposeMock).toHaveBeenCalledTimes(1);
        expect(buildMapMock).not.toHaveBeenCalled();
    });

    it('logs honestly and keeps the live view when a structural rebuild rejects', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { props, rerender } = renderHex3D();
        await act(async () => {});
        buildMapMock.mockRejectedValueOnce(new Error('build failed'));
        await act(async () => {
            rerender(<HexMap3D {...props} terrain={{ ...terrain, '2,2': 'hills' }} />);
        });
        // The rejected build is an honest console.error, never silent, and
        // must not tear down the view (no loading/error state swap).
        expect(spy).toHaveBeenCalled();
        expect(screen.queryByText('Loading 3D map…')).not.toBeInTheDocument();
        expect(screen.queryByText('The 3D view could not be initialized.')).not.toBeInTheDocument();
        spy.mockRestore();
    });

    it('patches party, travel path and weather WITHOUT a scene rebuild', async () => {
        const { props, rerender } = renderHex3D();
        await act(async () => {});
        expect(buildMapMock).toHaveBeenCalledTimes(1);
        buildMapMock.mockClear();
        setTogglesMock.mockClear();

        const pathB = [{ col: 3, row: 3 }, { col: 4, row: 3 }];
        const weatherB = { label: 'Rain', icon: 'cloud-rain' };
        await act(async () => {
            rerender(
                <HexMap3D
                    {...props}
                    partyPosition={{ col: 4, row: 3 }}
                    travelPath={pathB}
                    travelPathIndex={1}
                    weather={weatherB}
                />
            );
        });
        expect(updatePartyMock).toHaveBeenLastCalledWith({ col: 4, row: 3 });
        expect(updateTravelPathMock).toHaveBeenLastCalledWith(pathB, 1);
        expect(setWeatherMock).toHaveBeenLastCalledWith(weatherB);
        // The camera-reset bug class: patch lanes must NEVER full-rebuild.
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(setTogglesMock).not.toHaveBeenCalled();
    });

    it('rebuilds the board when a structural input changes', async () => {
        const { props, rerender } = renderHex3D();
        await act(async () => {});
        buildMapMock.mockClear();
        const terrainB = { ...terrain, '2,2': 'hills' };
        await act(async () => {
            rerender(<HexMap3D {...props} terrain={terrainB} />);
        });
        expect(buildMapMock).toHaveBeenCalledTimes(1);
        expect(buildMapMock).toHaveBeenCalledWith(expect.objectContaining({ terrain: terrainB }));
    });

    it('forwards label and weather toggle changes to the scene as exact state', async () => {
        renderHex3D();
        await act(async () => {});
        setTogglesMock.mockClear();
        buildMapMock.mockClear();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Labels' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Weather' }));
        expect(setTogglesMock).toHaveBeenNthCalledWith(1, { showLabels: false, showWeather: true });
        expect(setTogglesMock).toHaveBeenNthCalledWith(2, { showLabels: false, showWeather: false });
        expect(buildMapMock).not.toHaveBeenCalled();
    });

    it('arms the camera lanes only once the scene is ready: the top-down button and R action reach the scene, held-key frames step the camera', async () => {
        renderHex3D();
        // The keyboard lane is gated on readiness — nothing is hijacked
        // before the scene is live.
        expect(keyLane.opts.enabled).toBe(false);

        await act(async () => {});
        expect(keyLane.opts.enabled).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: 'Top-down view' }));
        expect(topDownMock).toHaveBeenCalledTimes(1);

        const input = { forward: 0, strafe: 1, zoom: 1, shift: false, dt: 0.04 };
        act(() => keyLane.opts.onFrame(input));
        expect(stepCameraMock).toHaveBeenCalledWith(input);

        act(() => keyLane.opts.onAction('reset'));
        expect(topDownMock).toHaveBeenCalledTimes(2);
    });

    it('disposes the scene exactly once on unmount', async () => {
        const { unmount } = renderHex3D();
        await act(async () => {});
        disposeMock.mockClear();
        unmount();
        expect(disposeMock).toHaveBeenCalledTimes(1);
    });
});