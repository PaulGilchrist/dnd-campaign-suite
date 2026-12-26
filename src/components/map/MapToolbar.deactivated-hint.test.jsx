// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/**
 * Deactivated-map advisory chip in the map view header (backlog 2026-11-05 CW
 * + 2026-11-08 jump affordance): when the mounted map is NOT the campaign's
 * active map (GM deactivated it, or switched to another, while this view
 * stayed open), MapToolbar renders a subtle status hint — and NOTHING renders
 * while the map is table-active or the prop is omitted (default = active).
 *
 * The App-level derivation (mapIsActive from the '__map__' SSE seam) is pinned
 * in src/App.map-deactivated-advisory.test.jsx; this file pins only the
 * presentational contract: prop false → hint copy present (with the
 * "View the new map" button iff a handler is supplied, fired only on click);
 * true/omitted → chip, status and button all absent.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import MapToolbar from './MapToolbar.jsx';

const createMockSpellOverlayState = (overrides = {}) => ({
    spellMode: null,
    setSpellMode: vi.fn(),
    selectedShape: 'sphere',
    setSelectedShape: vi.fn(),
    shapeParams: {},
    setShapeParams: vi.fn(),
    overlays: [],
    removeOverlay: vi.fn(),
    clearOverlays: vi.fn(),
    ...overrides,
});

const renderMapToolbar = (props = {}) => {
    const defaultProps = {
        mapName: 'dungeon-map.json',
        isLocalhost: true,
        tool: 'none',
        setTool: vi.fn(),
        gridSize: 5,
        setGridSize: vi.fn(),
        setItemsPanelOpen: vi.fn(),
        zoomIn: vi.fn(),
        zoomOut: vi.fn(),
        resetView: vi.fn(),
        resetFog: vi.fn(),
        onBack: vi.fn(),
        rulerMode: false,
        setRulerMode: vi.fn(),
        spellOverlayState: createMockSpellOverlayState(),
        ...props,
    };
    return render(<MapToolbar {...defaultProps} />);
};

const HINT_COPY = 'GM deactivated this map — view continues read-only';

describe('MapToolbar deactivated-map advisory', () => {
    // Visitor face (the real orphan scenario): deactivated map + no other map
    // active → honest advisory chip, no jump button.
    it('mapIsActive false without a handler: status chip with honest copy, no jump button', () => {
        renderMapToolbar({ mapIsActive: false, isLocalhost: false });
        expect(screen.getByRole('status')).toHaveTextContent(HINT_COPY);
        expect(screen.queryByRole('button', { name: /View the new map/i })).not.toBeInTheDocument();
    });

    // Default = active: callers that pass no prop never show the hint (host
    // compat); a supplied handler is inert while the map is active — the chip
    // is the only door to the jump button.
    it.each([
        ['mapIsActive true', { mapIsActive: true }],
        ['mapIsActive omitted (default active)', {}],
    ])('%s: no chip, status or button even with a jump handler', (_label, extraProps) => {
        renderMapToolbar({ isLocalhost: false, onViewNewMap: vi.fn(), ...extraProps });
        expect(screen.queryByRole('status')).not.toBeInTheDocument();
        expect(screen.queryByText(HINT_COPY)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /View the new map/i })).not.toBeInTheDocument();
    });

    // "View the new map" affordance (backlog 2026-11-08): the jump button
    // lives INSIDE the advisory chip and only renders when the host supplies
    // a handler. Never-hijack: nothing changes until the explicit click.
    it('mapIsActive false with a handler: button inside the chip, fires exactly once on click', () => {
        const onViewNewMap = vi.fn();
        renderMapToolbar({ mapIsActive: false, isLocalhost: false, onViewNewMap });
        const hint = screen.getByRole('status');
        expect(hint).toHaveTextContent(HINT_COPY);
        const button = screen.getByRole('button', { name: /View the new map/i });
        expect(hint).toContainElement(button);
        expect(onViewNewMap).not.toHaveBeenCalled();
        fireEvent.click(button);
        expect(onViewNewMap).toHaveBeenCalledTimes(1);
    });
});