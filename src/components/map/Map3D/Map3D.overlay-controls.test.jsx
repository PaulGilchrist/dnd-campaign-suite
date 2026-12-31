// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:02:57
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map3D from './Map3D.jsx';

// 3D-tier spell-overlay WAND lane (plan 3d-gameplay.md Phase 3): while the
// canvas dwells, the SAME SpellOverlayControls card the 2D sidebar mounts
// floats over the viewport — shape picker + params (incl. Elevation) + Cancel
// + Active list — riding the hook handlers Map hands down (the handoff itself
// is pinned by Map.test.jsx; the scene patch lane is pinned by Map3D.test.jsx).
// This file owns the CARD FACE: presence/scope (chips incl. the airborne "@ N'"
// suffix, count, Clear All, per-chip Remove by accessible name), malformed-row
// screening parity with the 2D panel (no phantom vote, zero-face = card absent
// while unarmed, never `Active (0)`), the armed placement face (enabled shape
// select + param inputs + Cancel + hint), the interlocked shape picker, and
// Cancel-disarms. The click-to-PLACE flow (raycast commit, two-click cone aim)
// is pinned by Map3D.test.jsx. Map3DScene is mocked; three.js is never loaded.

const updateOverlaysMock = vi.fn();
const buildMapMock = vi.fn();

vi.mock('../../../hooks/ui/useHeldKeys.js', () => ({
    default: () => {},
}));

vi.mock('./map3dScene.js', () => ({
    Map3DScene: class {
        constructor() {}
        init() {
            return Promise.resolve();
        }
        buildMap(data) {
            buildMapMock(data);
            return Promise.resolve(true);
        }
        setToggles() {}
        updateSpellOverlays(overlays) {
            updateOverlaysMock(overlays);
        }
        setGridIntensity() {}
        setCoordsMode() {}
        setRuler() {}
        updateTokens() {}
        selectToken() {}
        clearSelection() {}
        setPickHandlers() {}
        setOverlayPreview() {}
        stepCamera() {}
        topDown() {}
        dispose() {}
    },
}));

// Canonical committed rows (per-map scope law: mapName = active board slug).
// heightFt is REQUIRED-valid (elevation ruling 2026-12-31) — a row without it
// is malformed and screened off the display lanes.
const sphereRow = (id = 'o1', x = 3, y = 4) => ({
    id, shape: 'sphere', mapName: 'sbx-board', startGridX: x, startGridY: y,
    angle: 0, radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0,
    heightFt: 0, color: 'rgba(255,80,60,0.07)',
});
const coneRow = (id = 'o2', x = 5, y = 6) => ({
    id, shape: 'cone', mapName: 'sbx-board', startGridX: x, startGridY: y,
    angle: 0, radiusFt: 0, coneAngle: 53, widthFt: 0, distanceFt: 60, sizeFt: 0,
    heightFt: 0, color: 'rgba(255,80,60,0.07)',
});

const mapData = {
    displayName: 'Sbx Board',
    gridSize: 10,
    walls: new Set(),
    players: [],
};

const SPHERE_PARAMS = { radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0, heightFt: 0, color: 'rgba(255,80,60,0.07)' };

const renderMap3D = (overrides = {}) => {
    const props = {
        campaignName: 'test-campaign',
        mapData,
        placedItems: [],
        characters: [],
        isLocalhost: true,
        fog: new Set(),
        npcImages: {},
        overlays: [],
        onRemoveOverlay: vi.fn(),
        onClearOverlays: vi.fn(),
        // Phase-3 wand lane props (Map.jsx shares the 2D spell state).
        spellMode: null,
        setSpellMode: vi.fn(),
        selectedShape: 'sphere',
        setSelectedShape: vi.fn(),
        shapeParams: SPHERE_PARAMS,
        setShapeParams: vi.fn(),
        onPlaceOverlay: vi.fn(),
        onExit: vi.fn(),
        ...overrides,
    };
    return { ...render(<Map3D {...props} />), props };
};

const card = (container) => container.querySelector('.map3d-viewport .spell-overlay-controls');

describe('Map3D spell-overlay wand card (the 2D SpellOverlayControls face in the 3D tier)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('mounts the manage face over the viewport for board rows while unarmed', async () => {
        const { container } = renderMap3D({ overlays: [sphereRow(), coneRow()] });
        await act(async () => {});

        const panel = card(container);
        expect(panel).not.toBeNull();
        // Same count header + chip labels ("Name (x,y)") as the 2D panel.
        expect(panel).toHaveTextContent('Active (2)');
        expect(panel.querySelector('.spell-overlay-item[title="Sphere (3,4)"]')).not.toBeNull();
        expect(panel.querySelector('.spell-overlay-item[title="Cone (5,6)"]')).not.toBeNull();
        expect(screen.getByRole('button', { name: 'Clear All' })).toBeInTheDocument();
        // Unarmed = manage-only face: the shape picker renders but is disabled.
        expect(panel.querySelector('select')).toBeDisabled();
    });

    it('airborne zones carry the "@ N\'" chip suffix; floor zones stay byte-identical', async () => {
        const { container } = renderMap3D({ overlays: [{ ...sphereRow('o1'), heightFt: 20 }, sphereRow('o2', 8, 9)] });
        await act(async () => {});
        const panel = card(container);
        expect(panel.querySelector('.spell-overlay-item[title="Sphere (3,4) @ 20\'"]')).not.toBeNull();
        expect(panel.querySelector('.spell-overlay-item[title="Sphere (8,9)"]')).not.toBeNull();
    });

    it('routes Clear All and per-chip Remove to the hook handlers Map provides', async () => {
        const { props } = renderMap3D({ overlays: [sphereRow('o1'), coneRow('o2')] });
        await act(async () => {});

        fireEvent.click(screen.getByRole('button', { name: 'Clear All' }));
        expect(props.onClearOverlays).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Remove overlay at (5,6)' }));
        expect(props.onRemoveOverlay).toHaveBeenCalledWith('o2');
        expect(props.onRemoveOverlay).not.toHaveBeenCalledWith('o1');
    });

    it('screens malformed rows like the 2D panel: mapless, junk shape, and missing elevation never vote', async () => {
        const mapless = { ...sphereRow('bad1'), mapName: undefined };
        const junkShape = { ...sphereRow('bad2'), shape: 'dodecahedron' };
        const noElevation = { ...sphereRow('bad3') };
        delete noElevation.heightFt; // the elevation law makes a heightFt-less row malformed
        const { container } = renderMap3D({ overlays: [mapless, junkShape, noElevation, coneRow('o2')] });
        await act(async () => {});

        const panel = card(container);
        expect(panel).not.toBeNull();
        expect(panel).toHaveTextContent('Active (1)');
        expect(panel.querySelector('.spell-overlay-item[title="Cone (5,6)"]')).not.toBeNull();
        expect(panel.querySelectorAll('.spell-overlay-item')).toHaveLength(1);
    });

    it('hides the card at zero valid rows while unarmed — never an Active (0) ghost', async () => {
        const { container } = renderMap3D({ overlays: [{ ...coneRow(), mapName: '' }] });
        await act(async () => {});
        expect(card(container)).toBeNull();
    });

    it('armed card grows the placement face: enabled shape select, param inputs (incl. Elevation), Cancel, hint', async () => {
        const { container } = renderMap3D({ spellMode: 'sphere', overlays: [] });
        await act(async () => {});
        const panel = card(container);
        expect(panel).not.toBeNull();
        expect(panel.querySelector('select')).toBeEnabled();
        // sphere → radiusFt + heightFt numeric inputs, both enabled.
        const inputs = panel.querySelectorAll('input[type="number"]');
        expect(inputs).toHaveLength(2);
        inputs.forEach((input) => expect(input).toBeEnabled());
        expect(screen.getByLabelText('Elevation (ft)')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
        expect(screen.getByText('Click the board to place')).toBeInTheDocument();
    });

    it('shape picker is interlocked: selecting a shape re-arms the wand with it', async () => {
        const { container, props } = renderMap3D({ spellMode: 'sphere' });
        await act(async () => {});
        fireEvent.change(card(container).querySelector('select'), { target: { value: 'cone' } });
        expect(props.setSelectedShape).toHaveBeenCalledWith('cone');
        expect(props.setSpellMode).toHaveBeenCalledWith('cone');
    });

    it('Cancel disarms the wand', async () => {
        const { props } = renderMap3D({ spellMode: 'sphere' });
        await act(async () => {});
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(props.setSpellMode).toHaveBeenCalledWith(null);
    });

    it('adopts board rows live: an overlays prop change re-renders the card chips', async () => {
        const { container, props, rerender } = renderMap3D({ overlays: [sphereRow('o1')] });
        await act(async () => {});
        expect(card(container)).toHaveTextContent('Active (1)');

        // Card-side liveness only; the scene patch lane (overlays →
        // updateSpellOverlays, never a buildMap rebuild) is pinned by
        // Map3D.test.jsx "patches overlays via updateSpellOverlays WITHOUT a
        // scene rebuild".
        const next = [sphereRow('o1'), coneRow('o2')];
        await act(async () => {
            rerender(<Map3D {...props} overlays={next} />);
        });
        expect(screen.getByText('Active (2)')).toBeInTheDocument();
    });
});
