// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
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
// mapData→buildMap payload transform, the whole toolbar-lane dispatch
// (toggle + top-down), the overlays → updateSpellOverlays patch lane (an
// overlays prop change must NEVER reach buildMap — camera-reset bug
// 2026-10-30), the keyboard camera-lane arming, and dispose-on-unmount
// (incl. the mid-init race).
// Overlay SHAPE geometry is owned by ./map3dSpellOverlays.test.js, the
// census-line bytes and .map3d-counts wiring by Map3D.visitor-census.test.jsx
// (+ map3dCensus.test.js for the rules) — only overlay forwarding and the
// toolbar title/exit lane are pinned here. Map3DScene is mocked with a full
// call-arg census surface (no undefined proxies); three.js is never loaded.

const buildMapMock = vi.fn();
const setTogglesMock = vi.fn();
const updateOverlaysMock = vi.fn();
const topDownMock = vi.fn();
const stepCameraMock = vi.fn();
const disposeMock = vi.fn();
const initMock = vi.fn();
const setGridIntensityMock = vi.fn();
const setCoordsModeMock = vi.fn();
const setRulerMock = vi.fn();
const updateTokensMock = vi.fn();
const selectTokenMock = vi.fn();
const clearSelectionMock = vi.fn();
const setOverlayPreviewMock = vi.fn();
// Phase-1 pick lane capture (plan 3d-gameplay.md): the component installs
// {onHover, onPick}; tests drive them to prove the ruler/state routing.
const pickLane = vi.hoisted(() => ({ handlers: null }));
const constructedContainers = [];

// Keyboard lane harness: useHeldKeys is mocked to capture the live opts, so
// the wiring (enabled gating + stepCamera/topDown routing) is asserted
// without any real window listeners or rAF pumps.
const keyLane = vi.hoisted(() => ({ opts: null }));
vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: (opts) => { keyLane.opts = opts; },
}));

vi.mock('./map3dScene.js', async () => {
    // The real module's pure exports (nextGridIntensity and friends) stay real;
    // only the scene CLASS is mocked (three.js is never loaded by these pins).
    const actual = await vi.importActual('./map3dScene.js');
    return {
        ...actual,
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
        setGridIntensity(level) {
            setGridIntensityMock(level);
        }
        setCoordsMode(on) {
            setCoordsModeMock(on);
        }
        setRuler(state) {
            setRulerMock(state);
        }
        updateTokens(data) {
            updateTokensMock(data);
        }
        selectToken(sel) {
            selectTokenMock(sel);
        }
        clearSelection() {
            clearSelectionMock();
        }
        setPickHandlers(handlers) {
            pickLane.handlers = handlers;
        }
        updateSpellOverlays(overlays) {
            updateOverlaysMock(overlays);
        }
        setOverlayPreview(preview) {
            setOverlayPreviewMock(preview);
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
    };
});

const fogSet = new Set(['5,5']);

const createMapData = (overrides = {}) => ({
    displayName: 'Test Map',
    gridSize: 10,
    walls: new Set(['0,0', '1,1']),
    players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }],
    bgFill: '#1a1a1a',
    floorStyle: 'wood',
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

    it('renders the toolbar title (falling back to "3D Map") and fires onExit from the 2D button', () => {
        const { props } = renderMap3D();
        expect(screen.getByText('Test Map')).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('Back to 2D map'));
        expect(props.onExit).toHaveBeenCalledTimes(1);

        renderMap3D({ mapData: createMapData({ displayName: undefined }) });
        expect(screen.getByText('3D Map')).toBeInTheDocument();
    });

    it('toolbar lane: chrome contract (hint copy/placement, accessible names, default-on toggles) and every control dispatching to the scene without a rebuild', async () => {
        const { container } = renderMap3D();
        const hint = container.querySelector('.map3d-hint');
        expect(hint.textContent).toBe('Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down · Click a token, then a cell, to move · Ruler: click two cells');
        // Sibling of the viewport, never inside it — the hint must not sit over
        // the canvas where it could eat OrbitControls pointer events.
        expect(hint.closest('.map3d-viewport')).toBeNull();

        // a11y parity (backlog 2026-11-01 AZ2, 8b8897db3 MusicPlayer pattern):
        // the role+name queries ARE the contract — the buttons' accessible
        // names come from aria-label (visible "2D"/"Top-down" is a poor name),
        // and title is kept for the hover tooltip.
        const exit = screen.getByRole('button', { name: 'Back to 2D map' });
        expect(exit).toHaveAttribute('title', 'Back to 2D map');
        const topDownBtn = screen.getByRole('button', { name: 'Top-down view' });
        expect(topDownBtn).toHaveAttribute('title', 'Top-down view');
        // The display-flag controls are label-wrapped checkboxes — visible text
        // names them — and both view flags start ON. The Phase-1 readability
        // buttons (Grid/Coords/Ruler) carry aria-labels like every other
        // control; their dispatch lanes are pinned in the Phase-1 block below.
        expect(screen.getByRole('checkbox', { name: 'Labels' })).toBeChecked();
        expect(screen.getByRole('checkbox', { name: 'Torch light' })).toBeChecked();

        // Once the scene is ready, every toolbar control dispatches to the
        // scene as exact state — and none of them may full-rebuild or repaint
        // the overlay sub-layer (the camera-reset bug class).
        await act(async () => {});
        setTogglesMock.mockClear();
        buildMapMock.mockClear();
        updateOverlaysMock.mockClear();

        fireEvent.click(screen.getByRole('checkbox', { name: 'Labels' }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'Torch light' }));
        expect(setTogglesMock).toHaveBeenNthCalledWith(1, { showLabels: false, showTorch: true });
        expect(setTogglesMock).toHaveBeenNthCalledWith(2, { showLabels: false, showTorch: false });
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(updateOverlaysMock).not.toHaveBeenCalled();

        fireEvent.click(topDownBtn);
        expect(topDownMock).toHaveBeenCalledTimes(1);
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
            fog: fogSet,
            isLocalhost: true,
            npcImages: { Orc: 'https://example.com/orc.jpg' },
            bgFill: '#1a1a1a',
            floorStyle: 'wood',
            // Last-seen ghost lane: no ghostCells prop (GM/no-mode default) → null.
            lastKnown: null,
        });
        // Overlays are NOT part of the full-build payload (they patch in place).
        expect(buildMapMock.mock.calls[0][0]).not.toHaveProperty('overlays');
        // Phase-2 law: players are NOT part of the full-build payload either —
        // a committed move patches via updateTokens, never a rebuild.
        expect(buildMapMock.mock.calls[0][0]).not.toHaveProperty('players');
        // An empty overlays prop still paints the (empty) sub-layer once ready.
        expect(updateOverlaysMock).toHaveBeenCalledWith([]);
        // The token patch lane seeds once the scene is built.
        expect(updateTokensMock).toHaveBeenCalledWith({
            players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1 }],
            playerAvatars: { p1: 'campaigns/test-campaign/avatars/aria.png' },
            fog: fogSet,
            isLocalhost: true,
        });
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

    it('shows the init error in the viewport and never builds when init rejects', async () => {
        initMock.mockRejectedValueOnce(new Error('no webgl'));
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderMap3D();
        await act(async () => {});
        expect(screen.getByText('The 3D view could not be initialized.')).toBeInTheDocument();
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

describe('Map3D Phase-1 readability lanes (plan 3d-gameplay.md)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('dispatches grid intensity (resting whisper by default), coords mode and ruler state as scene patch lanes — never a rebuild', async () => {
        renderMap3D();
        await act(async () => {});
        expect(setGridIntensityMock).toHaveBeenCalledWith('normal');
        expect(setCoordsModeMock).toHaveBeenCalledWith(false);
        expect(setRulerMock).toHaveBeenCalledWith({ start: null, end: null });

        setGridIntensityMock.mockClear();
        setCoordsModeMock.mockClear();
        setRulerMock.mockClear();
        buildMapMock.mockClear();

        fireEvent.click(screen.getByRole('button', { name: 'Grid lines: normal' }));
        expect(setGridIntensityMock).toHaveBeenCalledWith('strong');
        fireEvent.click(screen.getByRole('button', { name: 'Grid lines: strong' }));
        expect(setGridIntensityMock).toHaveBeenCalledWith('off');

        fireEvent.click(screen.getByRole('button', { name: 'Coords' }));
        expect(setCoordsModeMock).toHaveBeenCalledWith(true);

        expect(buildMapMock).not.toHaveBeenCalled();
    });

    it('installs the pick lane and routes raycast clicks through the 2D ruler state machine', async () => {
        renderMap3D();
        await act(async () => {});
        expect(pickLane.handlers).not.toBeNull();

        // Hover names the cell under the pointer in the viewport chip.
        act(() => pickLane.handlers.onHover({ gridX: 3, gridY: 4 }, 100, 60));
        expect(screen.getByText('(3,4)')).toBeInTheDocument();
        act(() => pickLane.handlers.onHover(null));
        expect(screen.queryByText('(3,4)')).toBeNull();

        // Unarmed ruler: a click acts on nothing.
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        expect(setRulerMock).toHaveBeenCalledTimes(1); // only the initial null state

        fireEvent.click(screen.getByRole('button', { name: 'Ruler' }));
        await act(async () => {});
        setRulerMock.mockClear();

        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 2 }));
        expect(setRulerMock).toHaveBeenCalledWith({ start: { gridX: 2, gridY: 2 }, end: null });
        act(() => pickLane.handlers.onPick({ gridX: 5, gridY: 6 }));
        expect(setRulerMock).toHaveBeenLastCalledWith({ start: { gridX: 2, gridY: 2 }, end: { gridX: 5, gridY: 6 } });
        // Third click restarts the measure (the 2D state machine's law).
        act(() => pickLane.handlers.onPick({ gridX: 8, gridY: 8 }));
        expect(setRulerMock).toHaveBeenLastCalledWith({ start: { gridX: 8, gridY: 8 }, end: null });
    });
});

describe('Map3D Phase-2 click-to-move lane (plan 3d-gameplay.md)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('clicking a token selects it, clicking its own cell cancels, clicking a destination commits through onTokenMove', async () => {
        const onTokenMove = vi.fn();
        renderMap3D({ onTokenMove });
        await act(async () => {});

        // No token under the cell: nothing happens.
        act(() => pickLane.handlers.onPick({ gridX: 9, gridY: 9 }));
        expect(selectTokenMock).not.toHaveBeenCalled();

        // Click Aria's cell: the selection pins the walkable region.
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        expect(selectTokenMock).toHaveBeenCalledTimes(1);
        const sel = selectTokenMock.mock.calls[0][0];
        expect(sel.playerId).toBe('p1');
        expect(sel.cell).toEqual({ gridX: 1, gridY: 1 });
        expect(sel.reachable).toBeInstanceOf(Set);

        // A second click on another cell commits the move and clears. (The
        // pick closure is RE-INSTALLED on selection change — always read the
        // live handler, never a destructured one.)
        act(() => pickLane.handlers.onPick({ gridX: 3, gridY: 2 }));
        expect(onTokenMove).toHaveBeenCalledTimes(1);
        const move = onTokenMove.mock.calls[0][0];
        expect(move.player.id).toBe('p1');
        expect(move.requestedX).toBe(3);
        expect(move.requestedY).toBe(2);
        expect(move.startX).toBe(1);
        expect(move.startY).toBe(1);
        expect(clearSelectionMock).toHaveBeenCalled();
        selectTokenMock.mockClear();

        // Clicking a token's own cell cancels without committing.
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        expect(selectTokenMock).toHaveBeenCalledTimes(1);
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        expect(clearSelectionMock).toHaveBeenCalledTimes(2);
        expect(onTokenMove).toHaveBeenCalledTimes(1);
    });

    it('a token move NEVER full-rebuilds the scene (the patch-lane law)', async () => {
        renderMap3D({ onTokenMove: vi.fn() });
        await act(async () => {});
        buildMapMock.mockClear();
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 2 }));
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(updateTokensMock).toHaveBeenCalled();
    });
});

describe('Map3D armed-ruler feedback chip (owner report 2026-12-31)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('shows while the measure lane is armed and clears on disarm', async () => {
        renderMap3D();
        await act(async () => {});
        expect(document.querySelector('.map3d-ruler-armed')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Ruler' }));
        expect(document.querySelector('.map3d-ruler-armed').textContent).toContain('click two cells');
        fireEvent.click(screen.getByRole('button', { name: 'Ruler' }));
        expect(document.querySelector('.map3d-ruler-armed')).toBeNull();
    });
});

describe('Map3D Phase-3 wand lane (plan 3d-gameplay.md)', () => {
    const SPHERE_PARAMS = { radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0, heightFt: 0, color: 'rgba(255,80,60,0.07)' };
    const CONE_PARAMS = { radiusFt: 0, coneAngle: 53, widthFt: 0, distanceFt: 60, sizeFt: 0, heightFt: 0, color: 'rgba(255,80,60,0.07)' };
    const wandProps = (overrides = {}) => ({
        spellMode: null,
        setSpellMode: vi.fn(),
        selectedShape: 'sphere',
        setSelectedShape: vi.fn(),
        shapeParams: SPHERE_PARAMS,
        setShapeParams: vi.fn(),
        onPlaceOverlay: vi.fn(),
        ...overrides,
    });

    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('the Spell toggle arms the wand with the selected shape', async () => {
        const props = wandProps();
        renderMap3D(props);
        await act(async () => {});
        const spellBtn = screen.getByRole('button', { name: 'Spell' });
        expect(spellBtn).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(spellBtn);
        expect(props.setSpellMode).toHaveBeenCalledWith('sphere');
    });

    it('arming the wand disarms the ruler (the 2D toolbar interlock)', async () => {
        const props = wandProps();
        renderMap3D(props);
        await act(async () => {});
        fireEvent.click(screen.getByRole('button', { name: 'Ruler' }));
        expect(document.querySelector('.map3d-ruler-armed')).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Spell' }));
        expect(props.setSpellMode).toHaveBeenCalledWith('sphere');
        expect(document.querySelector('.map3d-ruler-armed')).toBeNull();
    });

    it('sphere: one click commits a createOverlay row through onPlaceOverlay', async () => {
        const props = wandProps({ spellMode: 'sphere' });
        renderMap3D(props);
        await act(async () => {});
        act(() => pickLane.handlers.onPick({ gridX: 4, gridY: 5 }));
        expect(props.onPlaceOverlay).toHaveBeenCalledTimes(1);
        expect(props.onPlaceOverlay).toHaveBeenCalledWith(expect.objectContaining({
            shape: 'sphere', startGridX: 4, startGridY: 5, angle: 0, heightFt: 0, radiusFt: 20,
        }));
    });

    it('cone: the first click pins the origin, the second commits with the aim angle', async () => {
        const props = wandProps({ spellMode: 'cone', selectedShape: 'cone', shapeParams: CONE_PARAMS });
        renderMap3D(props);
        await act(async () => {});
        // First click: pin the origin — nothing commits yet.
        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 2 }));
        expect(props.onPlaceOverlay).not.toHaveBeenCalled();
        // Aim due south of the origin → angle 90 (the live handler is read
        // each time: the pick closure is re-installed when the draft lands).
        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 6 }));
        expect(props.onPlaceOverlay).toHaveBeenCalledTimes(1);
        expect(props.onPlaceOverlay).toHaveBeenCalledWith(expect.objectContaining({
            shape: 'cone', startGridX: 2, startGridY: 2, angle: 90,
        }));
    });

    it('changing the shape drops a live draft (the next click re-pins, not commits)', async () => {
        const props = wandProps({ spellMode: 'cone', selectedShape: 'cone', shapeParams: CONE_PARAMS });
        const { container } = renderMap3D(props);
        await act(async () => {});
        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 2 })); // pin origin
        expect(props.onPlaceOverlay).not.toHaveBeenCalled();
        fireEvent.change(container.querySelector('select'), { target: { value: 'sphere' } });
        expect(props.setSelectedShape).toHaveBeenCalledWith('sphere');
        expect(props.setSpellMode).toHaveBeenCalledWith('sphere');
        // The shape change cleared the draft → this click re-pins (no commit).
        act(() => pickLane.handlers.onPick({ gridX: 4, gridY: 5 }));
        expect(props.onPlaceOverlay).not.toHaveBeenCalled();
    });

    it('dispatches the ghost cursor as a scene patch lane (hover follows, never a rebuild)', async () => {
        const props = wandProps({ spellMode: 'sphere' });
        renderMap3D(props);
        await act(async () => {});
        buildMapMock.mockClear();
        act(() => pickLane.handlers.onHover({ gridX: 3, gridY: 4 }, 100, 60));
        expect(setOverlayPreviewMock).toHaveBeenCalled();
        expect(setOverlayPreviewMock.mock.calls.at(-1)[0]).toEqual(expect.objectContaining({
            shape: 'sphere', cell: { gridX: 3, gridY: 4 }, angle: 0,
        }));
        expect(buildMapMock).not.toHaveBeenCalled();
        // Hover off the board clears the cursor.
        act(() => pickLane.handlers.onHover(null));
        expect(setOverlayPreviewMock.mock.calls.at(-1)[0]).toBeNull();
    });

    it('an unarmed board dispatches no cursor', async () => {
        renderMap3D(wandProps()); // spellMode null
        await act(async () => {});
        act(() => pickLane.handlers.onHover({ gridX: 3, gridY: 4 }, 100, 60));
        expect(setOverlayPreviewMock.mock.calls.at(-1)[0]).toBeNull();
    });
});

describe('Map3D Phase-6 altitude stepper (plan phase6-flight-altitude.md)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('no selection → no chip; a selected token wears the ± stepper naming its altitude', async () => {
        const onAltitudeStep = vi.fn();
        renderMap3D({ onAltitudeStep });
        await act(async () => {});
        expect(document.querySelector('.map3d-altitude-chip')).toBeNull();

        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        const chip = document.querySelector('.map3d-altitude-chip');
        expect(chip).toBeTruthy();
        expect(chip.querySelector('.map3d-altitude-label').textContent).toContain('Aria: 0 ft');
        const [down, up] = chip.querySelectorAll('button');
        expect(down.getAttribute('aria-label')).toContain('Lower');
        expect(up.getAttribute('aria-label')).toContain('Raise');
        // The ground band refuses the dead press; the raise writes +5 through
        // the SAME Map.jsx seam the 2D menu rows ride (the row object, so the
        // decision reads the live altitude + fly speed off it).
        expect(down.disabled).toBe(true);
        expect(up.disabled).toBe(false);
        fireEvent.click(up);
        expect(onAltitudeStep).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), 1);
        fireEvent.click(down);
        expect(onAltitudeStep).toHaveBeenCalledTimes(1);
    });

    it('an airborne row lists its altitude and both doors write (−5 from 20 is a real step)', async () => {
        const onAltitudeStep = vi.fn();
        renderMap3D({
            onAltitudeStep,
            mapData: createMapData({ players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: 20 }] }),
        });
        await act(async () => {});
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        const chip = document.querySelector('.map3d-altitude-chip');
        expect(chip.querySelector('.map3d-altitude-label').textContent).toContain('Aria: 20 ft');
        const [down] = chip.querySelectorAll('button');
        expect(down.disabled).toBe(false);
        fireEvent.click(down);
        expect(onAltitudeStep).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), -1);
    });

    it('a junk altitudeFt reads as the ground band on the chip (getAltitudeFt is the one reader)', async () => {
        renderMap3D({ onAltitudeStep: vi.fn(), mapData: createMapData({ players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt: '20' }] }) });
        await act(async () => {});
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        const chip = document.querySelector('.map3d-altitude-chip');
        expect(chip.querySelector('.map3d-altitude-label').textContent).toContain('Aria: 0 ft');
    });
});

describe('Map3D build-generation re-seed (bug-map3d-player-tokens-vanish-after-move-race fix)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('a COMPLETED rebuild re-seeds the token patch lane — a build-only dep change never leaves the players bucket empty', async () => {
        const { props, rerender } = renderMap3D();
        await act(async () => {});
        // First build completed: the patch lane seeded the full roster exactly
        // once (built + buildGen flip in one batched render).
        expect(updateTokensMock).toHaveBeenCalledTimes(1);
        expect(updateTokensMock.mock.calls[0][0].players).toHaveLength(1);
        updateTokensMock.mockClear();
        buildMapMock.mockClear();

        // A commit that changes a BUILD-ONLY dep (placedItems): the build
        // effect re-fires and buildMap CLEARS the graph synchronously, while
        // mapData — the patch lane's other dep — never changes. Pre-fix, the
        // lane stayed silent across the clear (`built` stays true): the vanish
        // race. The build generation counter bumps when the rebuild completes,
        // so the lane MUST re-seed the full roster here.
        await act(async () => {
            rerender(<Map3D {...props} placedItems={[...defaultPlacedItems, { id: 'i3', type: 'table', name: 'Desk', gridX: 8, gridY: 8, visible: true }]} />);
        });
        expect(buildMapMock).toHaveBeenCalledTimes(1); // the rebuild fired
        expect(updateTokensMock).toHaveBeenCalledTimes(1); // …and the lane re-seeded
        const reseed = updateTokensMock.mock.calls[0][0];
        expect(reseed.players).toHaveLength(1); // roster intact — never empty
        expect(reseed.players[0]).toMatchObject({ id: 'p1', name: 'Aria' });
    });
});
