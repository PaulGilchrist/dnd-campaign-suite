// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:22:35
// Lane: read-only description panel in the INDOOR map editor (Map.jsx).
// The panel component's own faces (null/empty/missing self-gating, sanitized
// markdown, script stripping) are pinned in ../common/MapDescriptionPanel.test.jsx;
// the outdoor root's wiring is pinned in ../hex-map/HexMap.test.jsx. This lane
// owns the indoor root: loader→panel wiring, docked-sidebar placement
// (map-controls-sidebar plan, owner 2026-12-26), the empty/missing negative
// at the root, and the rail-mode 📜 toggle overlay (MapDescRailZone — the
// description's sub-1024px face).
//
// Rig: the REAL indoor useMapLoader loads through the mocked mapsService
// (Map.outdoor-switch.test.jsx pattern) so the panel asserts against the
// exact document bytes GET /maps/:slug would deliver.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Map from './Map.jsx';
import { clearRuntimeState } from '../../hooks/runtime/useRuntimeState.js';

vi.mock('../../services/maps/mapsService.js', () => ({
    toKebabCase: (name) => name,
    loadMaps: vi.fn(() => Promise.resolve({ maps: [] })),
    createMap: vi.fn(() => Promise.resolve({ name: 'test', alreadyExists: false })),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    loadMapData: vi.fn(),
    saveMapData: vi.fn(() => Promise.resolve()),
    updateMapDescription: vi.fn(),
    formatMapName: vi.fn((name) => name),
}));

vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));
vi.mock('../hex-map/HexMap.jsx', () => ({ default: () => <div data-testid="hex-map" /> }));
vi.mock('./Map3D/Map3D.jsx', () => ({ default: () => <div data-testid="map3d" /> }));
vi.mock('../encounter/MonsterCardModal.jsx', () => ({ default: () => <div data-testid="monster-card-modal" /> }));

import * as mapsService from '../../services/maps/mapsService.js';

// Stored indoor document shape (walls array on disk; loader Set-ifies it).
function mockLoadedMap(overrides = {}) {
    mapsService.loadMapData.mockResolvedValue({
        type: 'indoor',
        displayName: 'Test Map',
        gridSize: 20,
        players: [],
        walls: [],
        placedItems: [],
        ...overrides,
    });
}

function renderEditor() {
    return render(
        <Map
            campaignName="test-campaign"
            characters={[]}
            isLocalhost
            mapName="test-map"
            onBack={vi.fn()}
            onEncounterCreated={vi.fn()}
            onPoiEntered={vi.fn()}
        />
    );
}

describe('indoor map editor description panel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearRuntimeState('test-campaign');
    });

    it('renders the loaded description as sanitized markdown inside the docked sidebar', async () => {
        mockLoadedMap({ description: '**misty** over the sea' });
        const { container } = renderEditor();
        await waitFor(() => expect(screen.getByTestId('map-description-panel')).toBeInTheDocument());

        const panel = screen.getByTestId('map-description-panel');
        // The document's bytes flow through the sanitized markdown path —
        // parsed markup, never literal ** (parser internals: MarkdownPreview).
        expect(panel.querySelector('.map-description-panel-body strong')?.textContent).toBe('misty');
        // map-controls-sidebar plan (owner 2026-12-26): the panel lives INSIDE
        // the docked sidebar, after the toolbar header — CSS order lifts it
        // visually to the top; DOM order is what this pins.
        const sidebar = container.querySelector('.map-sidebar');
        expect(sidebar).toBeTruthy();
        expect(sidebar.contains(panel)).toBe(true);
        const toolbarHeader = container.querySelector('.map-toolbar-header');
        expect(toolbarHeader).toBeTruthy();
        expect(toolbarHeader.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('omits the panel when the description is empty or missing', async () => {
        // Same falsy-description contract at the indoor root: the root never
        // fabricates a description, so no misleading shell ever appears.
        mockLoadedMap({ description: '' });
        const first = renderEditor();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());
        expect(screen.queryByTestId('map-description-panel')).toBeNull();
        first.unmount();

        clearRuntimeState('test-campaign');
        mockLoadedMap(); // no description key at all
        renderEditor();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());
        expect(screen.queryByTestId('map-description-panel')).toBeNull();
    });

    it('opens the rail-mode description overlay from the 📜 toggle and dismisses it on close', async () => {
        mockLoadedMap({ description: '**misty** over the sea' });
        const { container } = renderEditor();
        // Map renders null until the document loads; grid-svg proves the
        // editor (and its sidebar rail toggle) is fully mounted.
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());

        fireEvent.click(screen.getByRole('button', { name: 'Toggle map description' }));

        // The overlay card opens over the board carrying the same panel.
        const overlay = container.querySelector('.map-desc-overlay');
        expect(overlay).toBeTruthy();
        expect(overlay.querySelector('.map-description-panel-body strong')?.textContent).toBe('misty');

        fireEvent.click(screen.getByRole('button', { name: 'Close description' }));
        expect(container.querySelector('.map-desc-overlay')).toBeNull();
    });
});