// Settlement3D component lane — the twin of Map3D.test.jsx. This file owns
// what Settlement3D does ONCE MOUNTED: the Phase-1 readability chrome (grid
// intensity cycle dispatch, ruler arming + pick routing through useRuler,
// the hover coordinate chip), the buildMap payload's feetPerCell threading
// (the ruler's scale source), and the hint copy. Settlement3DScene is mocked
// with a full call-arg census surface; three.js is never loaded. The scene's
// own lanes are pinned by settlement3dScene.picking.test.js; the header
// census line by settlement3dCensus.test.js.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Settlement3D from './Settlement3D.jsx';

const buildMapMock = vi.fn();
const updateTokensMock = vi.fn();
const setTogglesMock = vi.fn();
const setGridIntensityMock = vi.fn();
const setRulerMock = vi.fn();
const topDownMock = vi.fn();
const stepCameraMock = vi.fn();
const disposeMock = vi.fn();
const initMock = vi.fn();
// Phase-1 pick lane capture (plan 3d-gameplay.md): the component installs
// {onHover, onPick}; tests drive them to prove the ruler/state routing.
const pickLane = vi.hoisted(() => ({ handlers: null }));
const constructedContainers = [];

// Keyboard lane harness: useHeldKeys is mocked to capture the live opts (the
// Map3D.test.jsx posture) — no real window listeners or rAF pumps.
const keyLane = vi.hoisted(() => ({ opts: null }));
vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: (opts) => { keyLane.opts = opts; },
}));

vi.mock('./settlement3dScene.js', async () => {
    // The real module's pure exports (nextGridIntensity and friends) stay
    // real; only the scene CLASS is mocked.
    const actual = await vi.importActual('./settlement3dScene.js');
    return {
        ...actual,
        Settlement3DScene: class {
            constructor(container) {
                constructedContainers.push(container);
            }
            init() {
                return initMock();
            }
            buildMap(data) {
                buildMapMock(data);
                // Mirror the real async buildMap contract: resolves `true`
                // when the scene is populated (the dev handle gates on it).
                return Promise.resolve(true);
            }
            updateTokens(data) {
                updateTokensMock(data);
            }
            setToggles(toggles) {
                setTogglesMock(toggles);
            }
            setGridIntensity(level) {
                setGridIntensityMock(level);
            }
            setRuler(state) {
                setRulerMock(state);
            }
            setPickHandlers(handlers) {
                pickLane.handlers = handlers;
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

const createMapData = (overrides = {}) => ({
    gridSize: 20,
    feetPerCell: 10,
    roads: [],
    buildings: [],
    players: [{ id: 'p1', name: 'AasimarTest', gridX: 3, gridY: 3 }],
    placedItems: [],
    ...overrides,
});

const settlement3dProps = (overrides = {}) => ({
    title: 'Audit Haven',
    campaignName: 'test-campaign',
    mapData: createMapData(),
    characters: [],
    npcImages: null,
    tokenOffsets: { players: new Map(), items: new Map() },
    isLocalhost: true,
    onExit: vi.fn(),
    ...overrides,
});

const renderSettlement3D = (overrides = {}) => {
    const props = settlement3dProps(overrides);
    return { ...render(<Settlement3D {...props} />), props };
};

describe('Settlement3D', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('renders the title, the viewport loading state, and fires onExit from the 2D button', async () => {
        const { props } = renderSettlement3D();
        expect(screen.getByText('Audit Haven')).toBeInTheDocument();
        expect(screen.getByText('Loading 3D settlement…')).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('Back to 2D map'));
        expect(props.onExit).toHaveBeenCalledTimes(1);
        await act(async () => {});
        expect(screen.getByText('Audit Haven')).toBeInTheDocument();
    });

    it('threads the doc feetPerCell into the buildMap payload (the ruler scale source)', async () => {
        renderSettlement3D();
        await act(async () => {});
        expect(buildMapMock).toHaveBeenCalledWith(expect.objectContaining({
            gridSize: 20,
            feetPerCell: 10,
        }));
    });

    it('the hint line carries the ruler affordance', () => {
        const { container } = renderSettlement3D();
        const hint = container.querySelector('.settlement3d-hint');
        expect(hint.textContent).toBe('Left-drag to pan · Right-drag to orbit · Scroll to zoom · WASD/arrows rotate · +/- zoom · Shift+WASD pan · R top-down · Ruler: click two cells');
        // Sibling of the viewport, never inside it — the hint must not sit
        // over the canvas where it could eat OrbitControls pointer events.
        expect(hint.closest('.settlement3d-viewport')).toBeNull();
    });
});

describe('Settlement3D Phase-1 readability lanes (plan 3d-gameplay.md)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('dispatches the resting grid whisper by default and the empty ruler state — cycling without a rebuild', async () => {
        renderSettlement3D();
        await act(async () => {});
        expect(setGridIntensityMock).toHaveBeenCalledWith('normal');
        expect(setRulerMock).toHaveBeenCalledWith({ start: null, end: null });

        setGridIntensityMock.mockClear();
        buildMapMock.mockClear();

        // The cycle law: off → normal → strong → off, title + aria-label
        // tracking the current face (the indoor chrome idiom).
        fireEvent.click(screen.getByRole('button', { name: 'Grid lines: normal' }));
        expect(setGridIntensityMock).toHaveBeenCalledWith('strong');
        fireEvent.click(screen.getByRole('button', { name: 'Grid lines: strong' }));
        expect(setGridIntensityMock).toHaveBeenCalledWith('off');
        fireEvent.click(screen.getByRole('button', { name: 'Grid lines: off' }));
        expect(setGridIntensityMock).toHaveBeenCalledWith('normal');

        // The readability lanes are PATCH lanes — never a full rebuild.
        expect(buildMapMock).not.toHaveBeenCalled();
    });

    it('installs the pick lane and routes raycast clicks through the 2D ruler state machine', async () => {
        renderSettlement3D();
        await act(async () => {});
        expect(pickLane.handlers).not.toBeNull();

        // Hover names the cell under the pointer in the viewport chip.
        act(() => pickLane.handlers.onHover({ gridX: 3, gridY: 4 }, 100, 60));
        expect(screen.getByText('(3,4)')).toBeInTheDocument();
        act(() => pickLane.handlers.onHover(null));
        expect(screen.queryByText('(3,4)')).not.toBeInTheDocument();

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

describe('Settlement3D armed-ruler feedback chip (owner report 2026-12-31)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
        constructedContainers.length = 0;
    });

    it('shows while the measure lane is armed and clears on disarm', async () => {
        renderSettlement3D();
        await act(async () => {});
        expect(document.querySelector('.settlement3d-ruler-armed')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Ruler' }));
        expect(document.querySelector('.settlement3d-ruler-armed').textContent).toContain('click two cells');
        fireEvent.click(screen.getByRole('button', { name: 'Ruler' }));
        expect(document.querySelector('.settlement3d-ruler-armed')).toBeNull();
    });
});
