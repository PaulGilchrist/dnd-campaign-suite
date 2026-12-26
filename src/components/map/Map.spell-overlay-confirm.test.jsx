// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// ─── Lane: Map.jsx wiring of the spell-overlay destructive dialog + manage panel ───
// Backlog 2026-11-01 BA: the overlay Remove / Clear All lanes no longer pay a
// native confirm — useSpellOverlay stages a pendingOverlayAction descriptor and
// Map.jsx mounts it through SpellOverlayConfirmModal over the shared
// DeleteConfirmModal role=dialog tier. OWNED here (Map-level wiring only):
// the hook's pendingOverlayAction mounts the named dialog, its buttons route
// back to the hook's cancel/confirm staging, hook overlays surface the
// management panel while disarmed, and NO lane ever pays a native confirm.
// Copy bytes + descriptor→button derivation: SpellOverlayConfirmModal.test.jsx.
// Panel mount-condition depth: MapToolbar.test.jsx. Descriptor semantics:
// hooks/useSpellOverlay.test.js.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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

// Controllable hook double: Map.jsx consumes the staging trio verbatim, so
// mutating `overlayState` + rerendering exercises the real mount wiring.
let overlayState;
vi.mock('./hooks/useSpellOverlay.js', () => ({
    default: () => overlayState,
}));

import * as mapsService from '../../services/maps/mapsService.js';
import { createOverlay } from '../../models/SpellOverlay.js';
import Map from './Map.jsx';

function defaultOverlayState(overrides = {}) {
    return {
        overlays: [],
        addOverlay: vi.fn(),
        updateOverlay: vi.fn(),
        updateOverlayImmediate: vi.fn(),
        removeOverlay: vi.fn(),
        clearOverlays: vi.fn(),
        pendingOverlayAction: null,
        cancelOverlayAction: vi.fn(),
        confirmOverlayAction: vi.fn(),
        handleSSEEvent: vi.fn(),
        ...overrides,
    };
}

const mapProps = {
    campaignName: 'test-campaign',
    characters: [],
    isLocalhost: true,
    mapName: 'test-map',
    onBack: vi.fn(),
    onEncounterCreated: vi.fn(),
    onPoiEntered: vi.fn(),
};
const renderMap = () => render(<Map {...mapProps} />);

describe('spell-overlay confirm dialog + manage panel wiring (Map.jsx)', () => {
    let confirmSpy;

    beforeEach(async () => {
        vi.clearAllMocks();
        confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
        mapsService.loadMapData.mockResolvedValue({
            type: 'indoor',
            displayName: 'Test Map',
            gridSize: 20,
            players: [],
            walls: [],
            placedItems: [],
            pois: [],
        });
        overlayState = defaultOverlayState();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('mounts no dialog and pays no native confirm while idle', async () => {
        renderMap();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(confirmSpy).not.toHaveBeenCalled();
    });

    // The management panel surfaces from the HOOK's overlays (Map passes them
    // to the toolbar) WITHOUT the Spell toggle being armed, and hides at zero.
    // Gate depth is owned by MapToolbar.test.jsx — pinned here only the Map→
    // hook→toolbar wiring.
    it('surfaces the management panel from hook overlays while disarmed, and hides it at zero overlays', async () => {
        overlayState = defaultOverlayState({
            overlays: [createOverlay('sphere', 2, 2, 0, { mapName: 'test-map' })],
        });
        const { container, rerender } = renderMap();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());
        expect(container.querySelector('.spell-overlay-controls')).toBeInTheDocument();
        expect(container.querySelectorAll('.spell-overlay-item')).toHaveLength(1);
        // Placement stays disarmed the whole time.
        expect(screen.getByRole('button', { name: 'Spell' })).toHaveAttribute('aria-pressed', 'false');

        overlayState = { ...overlayState, overlays: [] };
        rerender(<Map {...mapProps} />);
        expect(container.querySelector('.spell-overlay-controls')).not.toBeInTheDocument();
    });

    it('arms the Remove dialog from the hook descriptor and routes "Yes, Remove" to confirmOverlayAction', async () => {
        overlayState = defaultOverlayState({
            pendingOverlayAction: { kind: 'remove', label: 'Sphere', confirm: vi.fn() },
        });
        renderMap();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());

        const dialog = screen.getByRole('dialog', { name: 'Remove Overlay' });
        expect(dialog).toBeInTheDocument();
        expect(confirmSpy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Yes, Remove' }));
        expect(overlayState.confirmOverlayAction).toHaveBeenCalledTimes(1);
        expect(overlayState.cancelOverlayAction).not.toHaveBeenCalled();
    });

    it('arms the Clear All dialog from the hook descriptor and routes "Cancel" to cancelOverlayAction', async () => {
        overlayState = defaultOverlayState({
            pendingOverlayAction: { kind: 'clear', count: 2, confirm: vi.fn() },
        });
        renderMap();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());

        expect(screen.getByRole('dialog', { name: 'Clear All Overlays' })).toBeInTheDocument();
        expect(confirmSpy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(overlayState.cancelOverlayAction).toHaveBeenCalledTimes(1);
        expect(overlayState.confirmOverlayAction).not.toHaveBeenCalled();
    });
});
