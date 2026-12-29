// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:23:21
// ─── Lane: ghost rows on the mounted board — load-to-board-to-delete journey ──
// bug-unregistered-placeditem-type-invisible-ghost: the map POST/PUT and the
// AI-Dress `add item` lane persist ANY non-empty item.type, but the PlacedItems
// dispatcher was once a fixed whitelist — an unknown row (e.g. a cauldron
// invented by AI Dress) got ZERO DOM and was UI-undeletable.
//
// This file owns the ONE integration claim the component lanes cannot pin:
// through the REAL useMapLoader, a loaded document carrying an invented-type
// row (a) reaches the mounted board via the #generic-prop placeholder whose
// def resolves on the same svg, and (b) is deletable end-to-end — GM
// right-click → Delete → confirm removes the row from the board AND the
// debounced autosave PUT persists the filtered placedItems.
//
// Cited to owner lanes (NOT re-pinned here):
//   ghost render internals, hit areas, hidden/fog visibility →
//       PlacedItems.unknown-type.test.jsx
//   #generic-prop def mounted in Map <defs>               → Map.test.jsx (T3 census)
//   ghost menu offers no Rotate (label census)            → ItemContextMenu.test.jsx
//   delete-dialog descriptor→copy mapping                 → DeleteFromMapModal.test.jsx
//   delete-journey mechanics on registered tokens (inert
//   staging, cancel-inert, flat PUT document)             → PlacedItems.delete.test.jsx

import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

// Live-shape ghost row exactly as POST /maps (and dressMap addPlacedItem)
// persists an invented type: non-empty string, no name, no rotation.
const GHOST = { id: 'cv-legacy', type: 'cauldron', gridX: 3, gridY: 3, visible: true };
// Registered control row: must survive the ghost's removal untouched.
const TABLE = { id: 'cv-table', type: 'table', gridX: 9, gridY: 3, visible: true };

function mockLoadedMap(overrides = {}) {
    mapsService.loadMapData.mockResolvedValue({
        type: 'indoor',
        displayName: 'Test Map',
        gridSize: 20,
        players: [],
        walls: [],
        placedItems: [GHOST, TABLE],
        ...overrides,
    });
}

async function renderGmWithItems(placedItems) {
    mockLoadedMap({ placedItems });
    const view = render(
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
    await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());
    return view;
}

describe('indoor map ghost-item lane (unregistered type)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearRuntimeState('test-campaign');
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a loaded document\'s invented-type row renders on the mounted board and is deletable end-to-end', async () => {
        const { container } = await renderGmWithItems([GHOST, TABLE]);

        // (a) The ghost reaches the board through the real loader as the
        // shared placeholder, and the def it references resolves on this same
        // svg (a dangling href would re-create the invisible-ghost defect).
        // The registered table keeps its sprite lane.
        const ghostUse = container.querySelector('g.placed-item[title="cauldron (3,3)"] use');
        expect(ghostUse).toBeTruthy();
        expect(ghostUse.getAttribute('href')).toBe('#generic-prop');
        expect(container.querySelector('defs g#generic-prop')).toBeTruthy();
        expect(container.querySelector('image[href="/images/items/table.png"]')).toBeTruthy();

        // (b) GM right-click → Delete → confirm: the row leaves the board and
        // the debounced autosave PUT persists the filtered placedItems — an
        // AI-invented ghost is finally deletable from the UI.
        const ghostHit = [...container.querySelectorAll('g.placed-item')]
            .find(g => g.getAttribute('title') === 'cauldron (3,3)')
            .querySelector('.item-hit-area');
        fireEvent.contextMenu(ghostHit);
        const menu = container.querySelector('.item-context-menu');
        expect(menu).toBeTruthy();

        fireEvent.click([...menu.querySelectorAll('text')].find(t => t.textContent === 'Delete'));
        // The named-dialog query IS the "Delete armed the modal" assertion.
        screen.getByRole('dialog', { name: 'Delete from Map' });

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Delete' }));
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(container.querySelector('g.placed-item[title="cauldron (3,3)"]')).toBeNull();
        expect(container.querySelector('image[href="/images/items/table.png"]')).toBeTruthy();
        await waitFor(() => expect(mapsService.saveMapData).toHaveBeenCalled(), { timeout: 3000 });
        const saved = mapsService.saveMapData.mock.calls.at(-1)[2];
        expect(saved.placedItems.map(i => i.id)).toEqual(['cv-table']);
    });
});
