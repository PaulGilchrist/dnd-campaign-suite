// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-06
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map3D from './Map3D.jsx';

// 3D-tier overlay MANAGE lane (backlog 2026-12-06 BI): while the canvas
// dwells, the Active list + Clear All mount over the viewport via the SAME
// exported ActiveOverlays component the 2D panel renders, riding the hook
// handlers Map hands down (the handoff itself is pinned by Map.test.jsx T5;
// the scene patch lane is pinned by Map3D.test.jsx). This file owns: card
// presence/scope (chips, count, Clear All, per-chip Remove by accessible
// name), malformed-row screening parity with the 2D panel (no phantom vote,
// zero-face = card absent, never `Active (0)`), click→handler routing, and
// the OUT-OF-SCOPE gate: the card never grows a placement affordance (no
// Shape select / param inputs / wand-arm UI). Map3DScene is mocked; three.js
// is never loaded here.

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
        stepCamera() {}
        topDown() {}
        dispose() {}
    },
}));

// Canonical committed rows (per-map scope law: mapName = active board slug).
const sphereRow = (id = 'o1', x = 3, y = 4) => ({
    id, shape: 'sphere', mapName: 'sbx-board', startGridX: x, startGridY: y,
    angle: 0, radiusFt: 20, coneAngle: 0, widthFt: 0, distanceFt: 0, sizeFt: 0,
    color: 'rgba(255,80,60,0.07)',
});
const coneRow = (id = 'o2', x = 5, y = 6) => ({
    id, shape: 'cone', mapName: 'sbx-board', startGridX: x, startGridY: y,
    angle: 0, radiusFt: 0, coneAngle: 53, widthFt: 0, distanceFt: 60, sizeFt: 0,
    color: 'rgba(255,80,60,0.07)',
});

const mapData = {
    displayName: 'Sbx Board',
    gridSize: 10,
    walls: new Set(),
    players: [],
};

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
        onExit: vi.fn(),
        ...overrides,
    };
    return { ...render(<Map3D {...props} />), props };
};

const card = (container) => container.querySelector('.map3d-viewport .spell-overlay-controls');

describe('Map3D overlay manage card (Active list + Clear All in the 3D tier)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('mounts the 2D ActiveOverlays face over the viewport for the board rows', async () => {
        const { container } = renderMap3D({ overlays: [sphereRow(), coneRow()] });
        await act(async () => {});

        const panel = card(container);
        expect(panel).not.toBeNull();
        // Same count header + chip labels ("Name (x,y)") as the 2D panel.
        expect(panel).toHaveTextContent('Active (2)');
        expect(panel.querySelector('.spell-overlay-item[title="Sphere (3,4)"]')).not.toBeNull();
        expect(panel.querySelector('.spell-overlay-item[title="Cone (5,6)"]')).not.toBeNull();
        expect(screen.getByRole('button', { name: 'Clear All' })).toBeInTheDocument();
        // The card is an absolute-docked panel inside the relative viewport —
        // it never eats OrbitControls gestures outside its own box.
        expect(panel.closest('.map3d-viewport')).not.toBeNull();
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

    it('screens malformed rows like the 2D panel: no phantom chip, no vote', async () => {
        const mapless = { ...sphereRow('bad1'), mapName: undefined };
        const junkShape = { ...sphereRow('bad2'), shape: 'dodecahedron' };
        const { container } = renderMap3D({ overlays: [mapless, junkShape, coneRow('o2')] });
        await act(async () => {});

        const panel = card(container);
        expect(panel).not.toBeNull();
        expect(panel).toHaveTextContent('Active (1)');
        expect(panel.querySelector('.spell-overlay-item[title="Cone (5,6)"]')).not.toBeNull();
        expect(panel.querySelectorAll('.spell-overlay-item')).toHaveLength(1);
    });

    it('hides the card entirely at zero valid rows — never an Active (0) ghost', async () => {
        const { container } = renderMap3D({ overlays: [{ ...coneRow(), mapName: '' }] });
        await act(async () => {});
        expect(card(container)).toBeNull();
    });

    it('stays manage-only: no shape select, no param inputs, no placement hint', async () => {
        const { container } = renderMap3D({ overlays: [sphereRow()] });
        await act(async () => {});
        const panel = card(container);
        expect(panel).not.toBeNull();
        // The 2D controls card owns these placement affordances; the 3D card
        // must NOT grow them (criterion 4: 2D remains the placement lane).
        expect(panel.querySelector('select')).toBeNull();
        expect(panel.querySelector('input[type="number"]')).toBeNull();
        expect(panel.querySelector('.spell-overlay-hint')).toBeNull();
        expect(panel.querySelector('.spell-overlay-cancel-btn')).toBeNull();
    });

    it('adopts board rows live: an overlays prop change re-renders chips with no scene rebuild', async () => {
        const { props, rerender } = renderMap3D({ overlays: [sphereRow('o1')] });
        await act(async () => {});
        buildMapMock.mockClear();
        updateOverlaysMock.mockClear();

        const next = [sphereRow('o1'), coneRow('o2')];
        await act(async () => {
            rerender(<Map3D {...props} overlays={next} />);
        });
        expect(screen.getByText('Active (2)')).toBeInTheDocument();
        // The patch-lane law is unchanged by the card: overlays never rebuild.
        expect(buildMapMock).not.toHaveBeenCalled();
        expect(updateOverlaysMock).toHaveBeenCalledWith(next);
    });
});
