// @maintained-by-ai 2026-11-28
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map3D from './Map3D.jsx';

// Map3D container lane. Map.test.jsx (#924) owns the 2D↔3D mount decision and
// props-down bytes; Map.ghost-flip.test.jsx owns Map→Map3D ghostCells handoff;
// Map3D.visitor-census.test.jsx owns per-origin chip wiring (its GM face pins
// the npc/monster bucket split); map3dCensus.test.js owns the counting rules
// themselves. This file owns what Map3D does ONCE MOUNTED: toolbar title +
// counts + exit dispatch, the toolbar chrome contract (hint copy/placement,
// accessible names, default-on toggles), scene lifecycle (viewport identity,
// loading/error states, dispose incl. unmount-during-init), the exact
// mapData→buildMap payload transform, toggle and top-down forwarding, the
// overlays → updateSpellOverlays patch lane (an overlays prop change must
// NEVER reach buildMap — camera-reset bug 2026-10-30), and the keyboard
// camera-lane arming. Overlay SHAPE geometry is owned by ./map3dSpellOverlays
// .test.js — only overlay forwarding is pinned here. Map3DScene is
// mocked with a full call-arg census surface (no undefined proxies); three.js
// is never loaded in this file.

const buildMapMock = vi.fn();
const setTogglesMock = vi.fn();
const updateOverlaysMock = vi.fn();
const topDownMock = vi.fn();
const stepCameraMock = vi.fn();
const disposeMock = vi.fn();
const initMock = vi.fn();
const constructedContainers = [];

// Keyboard lane harness: useHeldKeys is mocked to capture the live opts, so
// the wiring (enabled gating + stepCamera/topDown routing) is asserted
// without any real window listeners or rAF pumps.
const keyLane = vi.hoisted(() => ({ opts: null }));
vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: (opts) => { keyLane.opts = opts; },
}));

vi.mock('./map3dScene.js', () => ({
    Map3DScene: class {
        constructor(container) {
            constructedContainers.push(container);
        }
        init() {
            return initMock();
        }
        buildMap(data) {
            buildMapMock(data);
            // Mirror the real async buildMap contract: resolves `true` when
            // the scene is populated (the dev handle gates on it).
            return Promise.resolve(true);
        }
        setToggles(toggles) {
            setTogglesMock(toggles);
        }
        updateSpellOverlays(overlays) {
            updateOverlaysMock(overlays);
        }
        stepCamera(input) {
            stepCameraMock(input);
        }
        topDown() {
            topDownMock();
        }
        dispose() {
            disposeMock();
        }
    },
}));

const fogSet = new Set(['5,5']);

const createMapData = (overrides = {}) => ({
    displayName: 'Test Map',
    gridSize: 10,
    walls: new Set(['0,0', '1,1']),
    players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }],
    bgFill: '#1a1a1a',
    ...overrides,
});

const defaultPlacedItems = [
    { id: 'i1', type: 'table', name: 'Table', gridX: 2, gridY: 2, visible: true },
    { id: 'i2', type: 'npc', name: 'Orc', gridX: 3, gridY: 3, visible: true },
];

const map3dProps = (overrides = {}) => ({
    campaignName: 'test-campaign',
    mapData: createMapData(),
    placedItems: defaultPlacedItems,
    characters: [{ name: 'Aria', imagePath: 'avatars/aria.png' }],
    isLocalhost: true,
    fog: fogSet,
    npcImages: { Orc: 'https://example.com/orc.jpg' },
    onExit: vi.fn(),
    ...overrides,
});

const renderMap3D = (overrides = {}) => {
    const props = map3dProps(overrides);
    return { ...render(<Map3D {...props} />), props };
};

describe('Map3D', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        constructedContainers.length = 0;
    });

    it('renders toolbar name, exact counts, and fires onExit from the 2D button, falling back to "3D Map"', () => {
        const { props } = renderMap3D();
        expect(screen.getByText('Test Map')).toBeInTheDocument();
        expect(screen.getByText('2 walls · 1 item · 1 player · 1 npc · 0 monsters')).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('Back to 2D map'));
        expect(props.onExit).toHaveBeenCalledTimes(1);

        renderMap3D({ mapData: createMapData({ displayName: undefined }) });
        expect(screen.getByText('3D Map')).toBeInTheDocument();
    });

    it('toolbar chrome: exact camera-hint copy outside the viewport, every control by accessible name, toggles default on', () => {
        const { container } = renderMap3D();
        const hint = container.querySelector('.map3d-hint');
        expect(hint.textContent).toBe('Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down');
        // Sibling of the viewport, never inside it — the hint must not sit over
        // the canvas where it could eat OrbitControls pointer events.
        expect(hint.closest('.map3d-viewport')).toBeNull();

        // a11y parity (backlog 2026-11-01 AZ2, 8b8897db3 MusicPlayer pattern):
        // the role+name queries ARE the contract — the buttons' accessible
        // names come from aria-label (visible "2D"/"Top-down" is a poor name),
        // and title is kept for the hover tooltip.
        const exit = screen.getByRole('button', { name: 'Back to 2D map' });
        expect(exit).toHaveAttribute('title', 'Back to 2D map');
        const topDown = screen.getByRole('button', { name: 'Top-down view' });
        expect(topDown).toHaveAttribute('title', 'Top-down view');
        // The only other controls are the label-wrapped checkboxes — visible
        // text names them — and both view flags start ON.
        expect(screen.getByRole('checkbox', { name: 'Labels' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Torch light' })).toBeChecked();
    });

    it('holds the viewport loading state until init resolves, then builds the exact scene payload', async () => {
        const { container } = renderMap3D();
        expect(screen.getByText('Loading 3D map…')).toBeInTheDocument();
        expect(buildMapMock).not.toHaveBeenCalled();

        await act(async () => {});

        expect(screen.queryByText('Loading 3D map…')).not.toBeInTheDocument();
        expect(constructedContainers).toHaveLength(1);
        expect(constructedContainers[0]).toBe(container.querySelector('.map3d-viewport'));
        expect(setTogglesMock).toHaveBeenCalledWith({ showLabels: true, showTorch: true });
        expect(buildMapMock).toHaveBeenCalledWith({
            gridSize: 10,
            walls: ['0,0', '1,1'],
            items: defaultPlacedItems,
            players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }],
            fog: fogSet,
            isLocalhost: true,
            npcImages: { Orc: 'https://example.com/orc.jpg' },
            playerAvatars: { p1: 'campaigns/test-campaign/avatars/aria.png' },
            bgFill: '#1a1a1a',
            // Last-seen ghost lane: no ghostCells prop (GM/no-mode default) → null.
            lastKnown: null,
        });
        // Overlays are NOT part of the full-build payload (they patch in place).
        expect(buildMapMock.mock.calls[0][0]).not.toHaveProperty('overlays');
        // An empty overlays prop still paints the (empty) sub-layer once ready.
        expect(updateOverlaysMock).toHaveBeenCalledWith([]);
    });

    it('forwards the hoisted ghostCells memory to the scene as lastKnown, and repaints on memory change', async () => {
        // Item 7 3D parity: Map3D is a pure CONSUMER of the ghostCells value
        // derived once in Map.jsx (useLastKnownPositions hoisted above the
        // viewMode conditional — the handoff itself is pinned by
        // Map.ghost-flip.test.jsx) — it lands in the full-build payload under
        // the scene vocabulary `lastKnown` (never the fallback-prop "ghost"
        // word) and a memory change rebuilds so the ghost face follows the
        // pin law.
        const memory = new Map([['i2', { gridX: 6, gridY: 6 }]]);
        const { props, rerender } = renderMap3D({ ghostCells: memory });
        await act(async () => {});
        expect(buildMapMock.mock.calls[0][0].lastKnown).toBe(memory);

        buildMapMock.mockClear();
        const memory2 = new Map([['i2', { gridX: 7, gridY: 1 }]]);
        await act(async () => { rerender(<Map3D {...props} ghostCells={memory2} />); });
        expect(buildMapMock).toHaveBeenCalledTimes(1);
        expect(buildMapMock.mock.calls[0][0].lastKnown).toBe(memory2);
    });

    it('shows the WebGL error in the viewport and never builds when init rejects', async () => {
        initMock.mockRejectedValueOnce(new Error('no webgl'));
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderMap3D();
        await act(async () => {});
        expect(screen.getByText('WebGL is not available in this browser.')).toBeInTheDocument();
        expect(screen.queryByText('Loading 3D map…')).not.toBeInTheDocument();
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(spy).toHaveBeenCalled();
        spy.mockRestore();
    });

    it('unmounts cleanly while init is still pending: the scene is disposed and a late resolve never builds', async () => {
        // Fast-exit race: leaving the 3D view mid-WebGL-init must tear the
        // half-built scene down and the resolving init must not paint into an
        // unmounted tree (ready is gated on the disposed flag).
        let resolveInit;
        initMock.mockReturnValue(new Promise((res) => { resolveInit = res; }));
        const { unmount } = renderMap3D();
        expect(screen.getByText('Loading 3D map…')).toBeInTheDocument();

        unmount();
        expect(disposeMock).toHaveBeenCalledTimes(1);

        await act(async () => { resolveInit(); });
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(updateOverlaysMock).not.toHaveBeenCalled();
        expect(stepCameraMock).not.toHaveBeenCalled();
    });

    it('patches overlays via updateSpellOverlays WITHOUT a scene rebuild when only overlays change', async () => {
        const overlaysA = [{ id: 'o1', shape: 'sphere', startGridX: 1, startGridY: 1, radiusFt: 20 }];
        const { props, rerender } = renderMap3D({ overlays: overlaysA });
        await act(async () => {});
        expect(buildMapMock).toHaveBeenCalledTimes(1);
        expect(updateOverlaysMock).toHaveBeenLastCalledWith(overlaysA);
        // Fresh-mount ordering: the full build sizes the grid BEFORE the
        // sub-layer paints, so overlay world positions are never NaN.
        expect(buildMapMock.mock.invocationCallOrder[0])
            .toBeLessThan(updateOverlaysMock.mock.invocationCallOrder[0]);

        buildMapMock.mockClear();
        setTogglesMock.mockClear();
        updateOverlaysMock.mockClear();
        const overlaysB = [
            ...overlaysA,
            { id: 'o2', shape: 'line', startGridX: 2, startGridY: 2, distanceFt: 60 },
        ];
        await act(async () => {
            rerender(<Map3D {...props} overlays={overlaysB} />);
        });
        expect(updateOverlaysMock).toHaveBeenCalledTimes(1);
        expect(updateOverlaysMock).toHaveBeenCalledWith(overlaysB);
        // The camera-reset bug class: overlays must NEVER full-rebuild.
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(setTogglesMock).not.toHaveBeenCalled();
    });

    it('forwards label and torch toggle changes to the scene as exact state', async () => {
        renderMap3D();
        await act(async () => {});
        setTogglesMock.mockClear();
        buildMapMock.mockClear();
        updateOverlaysMock.mockClear();
        fireEvent.click(screen.getByRole('checkbox', { name: 'Labels' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Torch light' }));
        expect(setTogglesMock).toHaveBeenNthCalledWith(1, { showLabels: false, showTorch: true });
        expect(setTogglesMock).toHaveBeenNthCalledWith(2, { showLabels: false, showTorch: false });
        // The camera-reset bug class: toggles must NEVER full-rebuild or repaint.
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(updateOverlaysMock).not.toHaveBeenCalled();
    });

    it('requests the top-down view from the scene once ready', async () => {
        renderMap3D();
        await act(async () => {});
        fireEvent.click(screen.getByRole('button', { name: 'Top-down view' }));
        expect(topDownMock).toHaveBeenCalledTimes(1);
    });

    it('disposes the scene exactly once on unmount', async () => {
        const { unmount } = renderMap3D();
        await act(async () => {});
        disposeMock.mockClear();
        unmount();
        expect(disposeMock).toHaveBeenCalledTimes(1);
    });

    it('arms the keyboard camera lane only once the scene is ready, routing frames to stepCamera and R to top-down', async () => {
        renderMap3D();
        expect(keyLane.opts.enabled).toBe(false);
        await act(async () => {});
        expect(keyLane.opts.enabled).toBe(true);
        const input = { forward: 1, strafe: 0, zoom: -1, shift: true, dt: 0.05 };
        act(() => keyLane.opts.onFrame(input));
        expect(stepCameraMock).toHaveBeenCalledWith(input);
        act(() => keyLane.opts.onAction('reset'));
        expect(topDownMock).toHaveBeenCalledTimes(1);
    });
});
