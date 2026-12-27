// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:06:25
// ─── Lane: spell-overlay drag-hint render draft × per-active-map scope law ──
// bug-overlay-pending-draft-missing-mapname: the cone/line/cube confirm draft
// built by Map.jsx's buildPendingOverlay never carried the active map's slug,
// so the shared SpellOverlayRenderer guard (isValidOverlay, owner ruling
// 2026-12-06) rejected it — every drag-hint placement logged
// `SpellOverlayRenderer: skipping malformed overlay "pending"` and the live
// angle preview never drew. The fix stamps mapName in buildPendingOverlay;
// the committed row is untouched (useSpellOverlay.addOverlay owns the wire
// stamp). OWNED here: the Map.jsx draft-render wiring — a disarmed board
// draws no pending row, and an armed draft reaches the REAL renderer with the
// active map's slug (draws, zero guard errors, zero wire writes). Draft
// *creation* semantics live in useSpellHandlers.test.js; the scope law itself
// in hooks/useSpellOverlay.map-scope.test.js; dialog tier in
// Map.spell-overlay-confirm.test.jsx; renderer guard/geometry in
// SpellOverlayRenderer.test.jsx.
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

// Controllable hook doubles: the draft lane is fed through the handlers mock
// (pointer-event rigging the real hook would need is owned by
// useSpellHandlers.test.js), and the wire lane is mocked at its owner seam.
let overlayState;
const draftState = { spellDraft: null };

vi.mock('./hooks/useSpellOverlay.js', () => ({
    default: () => overlayState,
}));
vi.mock('./hooks/useSpellHandlers.js', () => ({
    default: () => ({
        spellDraft: draftState.spellDraft,
        dragOverlay: null,
        rotateOverlay: null,
        spellDragActiveRef: { current: false },
        handleSpellPointerDown: vi.fn(),
        handleSpellPointerMove: vi.fn(),
        handleSpellPointerUp: vi.fn(),
        handleSpellRotateStart: vi.fn(),
        handleSpellDragMove: vi.fn(),
        handleSpellDragEnd: vi.fn(),
    }),
}));

import * as mapsService from '../../services/maps/mapsService.js';
import Map from './Map.jsx';

const renderMap = () => render(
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

const rerenderMap = (rerender) => rerender(
    <Map campaignName="test-campaign" characters={[]} isLocalhost mapName="test-map"
        onBack={vi.fn()} onEncounterCreated={vi.fn()} onPoiEntered={vi.fn()} />
);

describe('spell-overlay drag-hint draft render lane (Map.jsx)', () => {
    let errSpy;

    beforeEach(async () => {
        vi.clearAllMocks();
        errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        mapsService.loadMapData.mockResolvedValue({
            type: 'indoor',
            displayName: 'Test Map',
            gridSize: 20,
            players: [],
            walls: [],
            placedItems: [],
            pois: [],
        });
        overlayState = {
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
        };
        draftState.spellDraft = null;
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('a disarmed board draws nothing; once armed, the cone draft renders past the slug guard and never touches the wire', async () => {
        const { container, rerender } = renderMap();
        await waitFor(() => expect(document.querySelector('svg.grid-svg')).toBeTruthy());

        // Phase 1 — disarmed baseline: no draft exists, so buildPendingOverlay's
        // null guard must yield no pending row: zero groups, zero guard spam.
        expect(container.querySelectorAll('.spell-overlay-layer g.spell-overlay-group')).toHaveLength(0);
        expect(errSpy).not.toHaveBeenCalledWith(expect.stringContaining('skipping malformed overlay'));

        // Phase 2 — arm the wand on a DRAG-HINT shape (cone), the family whose
        // placement rides the spellDraft confirm-draft lane.
        fireEvent.click(screen.getByRole('button', { name: 'Spell' }));
        fireEvent.change(container.querySelector('.spell-overlay-controls select'), { target: { value: 'cone' } });

        // Draft appears mid-drag (the handlers mock owns its bytes upstream —
        // the render input must be the draft PLUS the active map's slug).
        draftState.spellDraft = { startGridX: 6, startGridY: 4, startScreenX: 300, startScreenY: 200, angle: 45 };
        rerenderMap(rerender);

        // The draft drew (overlays are empty, so the single group IS the
        // pending preview). Its very acceptance proves the row cleared
        // isValidOverlay — which demands a non-empty mapName — and
        // transitively pins the draft's shape/coord bytes passing through
        // buildPendingOverlay; the guard never logged.
        expect(container.querySelectorAll('.spell-overlay-layer g.spell-overlay-group')).toHaveLength(1);
        expect(errSpy).not.toHaveBeenCalledWith(expect.stringContaining('skipping malformed overlay'));
        // Render input only — the draft never reaches the wire lane.
        expect(overlayState.addOverlay).not.toHaveBeenCalled();
    });
});