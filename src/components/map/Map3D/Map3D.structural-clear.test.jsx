// Regression pin: bug-map3d-altitude-stepper-self-clears-on-echo.
// The structural-clear effect must be CONTENT-driven, not identity-driven:
// a map-doc save echo (a players-only altitude step) arrives as a wholesale
// mapData replacement whose walls/placedItems are FRESH instances around
// UNCHANGED content — that must NOT drop the pinned selection (the altitude
// stepper self-destructed ~1.5 s after every successful press), the wand's
// draft origin, or the reachable preview. Only a REAL structural change
// (gridSize resize / wall edit / placedItems content change) clears.
// The move-selection retire-on-commit lane is the explicit clearSelectionNow
// path (pinned in Map3D.test.jsx) — untouched by this effect's comparison.
// Mock surface mirrors Map3D.test.jsx (scene class mocked, three.js never
// loaded, pick handlers captured through the hoisted pickLane).
import { render, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map3D from './Map3D.jsx';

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
const pickLane = vi.hoisted(() => ({ handlers: null }));

vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: (opts) => { pickLane.keyOpts = opts; },
}));

vi.mock('./map3dScene.js', async () => {
    const actual = await vi.importActual('./map3dScene.js');
    return {
        ...actual,
        Map3DScene: class {
            init() { return initMock(); }
            buildMap(data) { buildMapMock(data); return Promise.resolve(true); }
            setToggles(toggles) { setTogglesMock(toggles); }
            setGridIntensity(level) { setGridIntensityMock(level); }
            setCoordsMode(on) { setCoordsModeMock(on); }
            setRuler(state) { setRulerMock(state); }
            updateTokens(data) { updateTokensMock(data); }
            selectToken(sel) { selectTokenMock(sel); }
            clearSelection() { clearSelectionMock(); }
            setPickHandlers(handlers) { pickLane.handlers = handlers; }
            updateSpellOverlays(overlays) { updateOverlaysMock(overlays); }
            setOverlayPreview(preview) { setOverlayPreviewMock(preview); }
            stepCamera(input) { stepCameraMock(input); }
            topDown() { topDownMock(); }
            dispose() { disposeMock(); }
        },
    };
});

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
    fog: new Set(),
    npcImages: { Orc: 'https://example.com/orc.jpg' },
    onExit: vi.fn(),
    ...overrides,
});

const renderMap3D = (overrides = {}) => {
    const props = map3dProps(overrides);
    return { ...render(<Map3D {...props} />), props };
};

// The echo shape the live lane produces: a wholesale mapData replacement with
// FRESH walls/placedItems instances around UNCHANGED structural content — the
// players row carries the step's new altitude (the only field that moved).
const echoProps = (baseProps, altitudeFt) => ({
    ...baseProps,
    mapData: createMapData({
        players: [{ id: 'p1', name: 'Aria', gridX: 1, gridY: 1, altitudeFt }],
        walls: new Set(['0,0', '1,1']),
    }),
    placedItems: [...defaultPlacedItems],
});

const CONE_PARAMS = { radiusFt: 0, coneAngle: 53, widthFt: 0, distanceFt: 60, sizeFt: 0, heightFt: 0, color: 'rgba(255,80,60,0.07)' };

describe('Map3D structural-clear content law (bug-map3d-altitude-stepper-self-clears-on-echo)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        initMock.mockResolvedValue(undefined);
        pickLane.handlers = null;
    });

    it('a players-only map-doc echo keeps the selection and the altitude chip — the second quantum press needs no re-select', async () => {
        const onAltitudeStep = vi.fn();
        const { props, rerender } = renderMap3D({ onAltitudeStep });
        await act(async () => {});

        // Select Aria: the stepper chip mounts on the selection.
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        expect(selectTokenMock).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.map3d-altitude-chip .map3d-altitude-label').textContent).toContain('Aria: 0 ft');
        clearSelectionMock.mockClear();

        // The press's own autosave echo lands: fresh walls/placedItems
        // identities, unchanged structural content, players carries the step.
        await act(async () => {
            rerender(<Map3D {...echoProps(props, 5)} />);
        });

        // Selection survives: no clear, chip still mounted, relabeled with
        // the echoed altitude (the echo WAS adopted — content moved).
        expect(clearSelectionMock).not.toHaveBeenCalled();
        expect(document.querySelector('.map3d-altitude-chip .map3d-altitude-label').textContent).toContain('Aria: 5 ft');

        // The second quantum press works WITHOUT re-selecting.
        const [, up] = document.querySelectorAll('.map3d-altitude-chip button');
        fireEvent.click(up);
        expect(onAltitudeStep).toHaveBeenCalledTimes(1);
        expect(onAltitudeStep).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', altitudeFt: 5 }), 1);
    });

    it('a players-only echo keeps the wand draft origin pinned (twin face)', async () => {
        const onPlaceOverlay = vi.fn();
        const wand = {
            spellMode: 'cone', setSpellMode: vi.fn(),
            selectedShape: 'cone', setSelectedShape: vi.fn(),
            shapeParams: CONE_PARAMS, setShapeParams: vi.fn(),
            onPlaceOverlay,
        };
        const { props, rerender } = renderMap3D(wand);
        await act(async () => {});
        // First click pins the draft origin — nothing commits yet.
        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 2 }));
        expect(onPlaceOverlay).not.toHaveBeenCalled();

        // The unrelated save's echo lands (fresh identities, same content).
        await act(async () => {
            rerender(<Map3D {...echoProps(props, 0)} />);
        });

        // The draft survived: the aim click COMMITS (pre-fix the echo dropped
        // the draft and this click would re-pin instead of committing).
        act(() => pickLane.handlers.onPick({ gridX: 2, gridY: 6 }));
        expect(onPlaceOverlay).toHaveBeenCalledTimes(1);
        expect(onPlaceOverlay).toHaveBeenCalledWith(expect.objectContaining({ shape: 'cone', startGridX: 2, startGridY: 2, angle: 90 }));
    });

    it('a REAL structural change still clears: wall edit, gridSize resize, placedItems content', async () => {
        const { props, rerender } = renderMap3D();
        await act(async () => {});
        const select = () => act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));

        // Wall edit (content change — the identity alone would not prove it).
        select();
        expect(document.querySelector('.map3d-altitude-chip')).not.toBeNull();
        clearSelectionMock.mockClear();
        await act(async () => {
            rerender(<Map3D {...props} mapData={createMapData({ walls: new Set(['0,0', '1,1', '5,5']) })} />);
        });
        expect(clearSelectionMock).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.map3d-altitude-chip')).toBeNull();

        // gridSize resize.
        select();
        clearSelectionMock.mockClear();
        await act(async () => {
            rerender(<Map3D {...props} mapData={createMapData({ gridSize: 20 })} />);
        });
        expect(clearSelectionMock).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.map3d-altitude-chip')).toBeNull();

        // placedItems content change (same identities for the untouched rows).
        select();
        clearSelectionMock.mockClear();
        await act(async () => {
            rerender(<Map3D {...props} placedItems={[...defaultPlacedItems, { id: 'i3', type: 'table', name: 'Desk', gridX: 8, gridY: 8, visible: true }]} />);
        });
        expect(clearSelectionMock).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.map3d-altitude-chip')).toBeNull();
    });

    it('a walls-only reorder echo (same content, different Set order) does NOT clear', async () => {
        const { props, rerender } = renderMap3D();
        await act(async () => {});
        act(() => pickLane.handlers.onPick({ gridX: 1, gridY: 1 }));
        clearSelectionMock.mockClear();
        await act(async () => {
            rerender(<Map3D {...props} mapData={createMapData({ walls: new Set(['1,1', '0,0']) })} />);
        });
        expect(clearSelectionMock).not.toHaveBeenCalled();
        expect(document.querySelector('.map3d-altitude-chip')).not.toBeNull();
    });
});