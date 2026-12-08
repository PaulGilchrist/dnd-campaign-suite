// @maintained-by-ai 2026-11-28
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import POILayer from './POILayer.jsx';
import { hexToPixel, offsetDistance } from '../../services/maps/hexMapUtils.js';
import { HEX_SIZE } from '../../config/outdoorConfig';
import { HIDDEN_MARKER_OPACITY } from '../../config/mapConfig';

// Oracle: the real hexToPixel/hexDistance run un-mocked (precedent:
// PartyMarkerLayer.test.jsx). Scope split: POI toggle STATE is owned by
// usePoiManagement.test.js; prop forwarding and pointer fan-out by
// HexMap*.test.jsx; context-menu CONTENT by POIContextMenu*.test.jsx; the
// enter-chip pointer-capture contract (real gesture never reaches the svg
// root, click-to-enter dispatch, suppression of pointer-down, badge-height
// hit rect) by POILayer.enter-click.test.jsx. This file owns the rendered
// layer surface: node shape/icon/label placement per POI data, visibility
// filters, enter-affordance gating, selection/drag/drop overlays, and the
// id-dispatch of the non-enterable branch.

function makePoi(overrides = {}) {
    return { id: 'poi-1', type: 'city', col: 0, row: 0, label: 'City A', visible: true, linkedMap: null, ...overrides };
}

function makeProps(overrides = {}) {
    return {
        pois: [
            makePoi(),
            makePoi({ id: 'poi-2', type: 'camp', col: 1, row: 0, label: 'Camp B' }),
            makePoi({ id: 'poi-3', type: 'dungeon', col: 0, row: 1, label: 'Dungeon C', linkedMap: 'dungeon-map.json' }),
        ],
        onPoiPointerDown: vi.fn(),
        onPoiContextMenu: vi.fn(),
        poiDragging: null,
        poiHover: null,
        isLocalhost: true,
        partyPosition: null,
        onPoiEnter: vi.fn(),
        validLinkedMaps: new Set(),
        roadStartPoiId: null,
        // Above POI_MINOR_LABEL_ZOOM so every label renders — the zoom gate
        // itself is pinned by POILayer.label-zoom.test.jsx.
        zoom: 2,
        ...overrides,
    };
}

function renderLayer(overrides = {}) {
    const props = makeProps(overrides);
    const result = render(<POILayer {...props} />);
    return { props, ...result };
}

// poi-3 at (0,1) is adjacent to party at (0,0) per the real offsetDistance.
function renderEnterable(overrides = {}) {
    return renderLayer({
        partyPosition: { col: 0, row: 0 },
        validLinkedMaps: new Set(['dungeon-map.json']),
        pois: [makePoi({ id: 'enterable-poi', type: 'dungeon', col: 0, row: 1, linkedMap: 'dungeon-map.json', label: null })],
        ...overrides,
    });
}

function renderedPoiIds(container) {
    return [...container.querySelectorAll('g.poi-item')].map((g) => {
        const label = g.querySelector('text');
        if (label) return label.textContent;
        const art = g.querySelector('image') || g.querySelector('use');
        return art.getAttribute('href');
    });
}

describe('POILayer', () => {
    describe('rendering', () => {
        it('renders every POI at its converted hex center with type icon and label, and an empty list renders nothing', () => {
            const { container } = renderLayer({
                pois: [
                    makePoi(),
                    makePoi({ id: 'poi-2', type: 'camp', col: 1, row: 0, label: 'Camp B' }),
                    makePoi({ id: 'poi-3', type: 'ruins', col: 2, row: 1, label: null }),
                ],
            });
            const items = container.querySelectorAll('g.poi-item');
            expect(items).toHaveLength(3);

            const first = items[0];
            const oracle = hexToPixel(0, 0, HEX_SIZE);
            // 'city' has Blender sprite art → rendered as an <image> sprite
            expect(first.querySelector('image').getAttribute('href')).toBe('/images/pois/city.png');
            expect(first.querySelector('image').getAttribute('x')).toBe(String(oracle.x - 23));
            expect(first.querySelector('image').getAttribute('y')).toBe(String(oracle.y - 27));
            expect(screen.getByText('City A')).toHaveAttribute('x', String(oracle.x));

            expect(items[1].querySelector('image').getAttribute('href')).toBe('/images/pois/camp.png');
            expect(screen.getByText('Camp B')).toBeInTheDocument();
            // Legacy/unknown type falls back to the inline SVG symbol
            expect(items[2].querySelector('use').getAttribute('href')).toBe('#poi-ruins');
            // POI without a label renders its icon but no text element
            expect(items[2].querySelectorAll('text')).toHaveLength(0);

            // Boundary: no POIs in, no nodes out (guards the map branch itself).
            expect(renderLayer({ pois: [] }).container.querySelectorAll('g.poi-item')).toHaveLength(0);
        });

        it.each([
            { isLocalhost: true, hiddenExpected: true },
            { isLocalhost: false, hiddenExpected: false },
        ])('GM view ($isLocalhost) renders the exact visible set, hidden POIs faded at the shared HIDDEN_MARKER_OPACITY', ({ isLocalhost, hiddenExpected }) => {
            const { container } = renderLayer({
                isLocalhost,
                pois: [
                    makePoi({ id: 'poi-1', label: 'Visible POI' }),
                    makePoi({ id: 'poi-2', col: 1, row: 0, label: 'Hidden POI', visible: false }),
                ],
            });
            expect(renderedPoiIds(container)).toEqual(hiddenExpected ? ['Visible POI', 'Hidden POI'] : ['Visible POI']);
            if (hiddenExpected) {
                const [visibleGroup, hiddenGroup] = container.querySelectorAll('g.poi-item');
                expect(hiddenGroup.getAttribute('opacity')).toBe(String(HIDDEN_MARKER_OPACITY));
                expect(visibleGroup.getAttribute('opacity')).toBe('1');
            }
        });
    });

    describe('hit dispatch (non-enterable)', () => {
        it('pointer-down and right-click on each POI dispatch its own id, once each', () => {
            const { props, container } = renderLayer();
            const hits = container.querySelectorAll('g.poi-item rect[fill="transparent"]');
            fireEvent.pointerDown(hits[0], { button: 0 });
            fireEvent.contextMenu(hits[0], { button: 2 });
            expect(props.onPoiPointerDown).toHaveBeenCalledTimes(1);
            expect(props.onPoiPointerDown).toHaveBeenCalledWith('poi-1', expect.any(Object));
            expect(props.onPoiContextMenu).toHaveBeenCalledTimes(1);
            expect(props.onPoiContextMenu).toHaveBeenCalledWith('poi-1', expect.any(Object));

            // Second POI proves the id is bound per-node, not hardcoded.
            fireEvent.pointerDown(hits[1], { button: 0 });
            expect(props.onPoiPointerDown).toHaveBeenCalledTimes(2);
            expect(props.onPoiPointerDown).toHaveBeenLastCalledWith('poi-2', expect.any(Object));
        });
    });

    describe('enterable POIs', () => {
        // Adjacency is computed by the REAL offsetDistance — no stubs.
        it('shows the Enter badge and gold glow ring on an adjacent POI with a valid linked map', () => {
            expect(offsetDistance({ col: 0, row: 0 }, { col: 0, row: 1 })).toBe(1); // fixture sanity
            const { container } = renderEnterable();
            expect(screen.getByText('Enter')).toBeInTheDocument();
            const oracle = hexToPixel(0, 1, HEX_SIZE);
            const glow = container.querySelector('circle[stroke="#FFD700"]');
            expect(glow).toHaveAttribute('cx', String(oracle.x));
            expect(glow).toHaveAttribute('cy', String(oracle.y));
        });

        it.each([
            ['not adjacent to the party', { pois: [makePoi({ id: 'far', type: 'dungeon', col: 5, row: 5, linkedMap: 'dungeon-map.json' })] }],
            ['missing a linked map', { pois: [makePoi({ id: 'nolink', col: 0, row: 1, linkedMap: null })] }],
            ['linked to a map not in validLinkedMaps', { validLinkedMaps: new Set(['other-map.json']) }],
            ['when validLinkedMaps is null', { validLinkedMaps: null }],
            ['marked invisible', { pois: [makePoi({ id: 'hidden', col: 0, row: 1, linkedMap: 'dungeon-map.json', visible: false })] }],
            ['when the party has no position', { partyPosition: null }],
        ])('does not offer entry when the POI is %s', (_desc, overrides) => {
            const { container } = renderEnterable(overrides);
            // Non-vacuity: the POI node itself is still on screen.
            expect(container.querySelector('g.poi-item')).toBeInTheDocument();
            expect(screen.queryByText('Enter')).not.toBeInTheDocument();
            expect(container.querySelector('circle[stroke="#FFD700"]')).not.toBeInTheDocument();
        });

        // Click-to-enter (and its suppression of the drag lane) is pinned by
        // POILayer.enter-click.test.jsx; the enterable branch has no
        // pointerdown handler of its own, so only the menu seam is unique here.
        it('right-click on an enterable POI still dispatches the context menu with its id', () => {
            const { props, container } = renderEnterable();
            const hit = container.querySelector('g.poi-item-enterable rect[fill="transparent"]');
            fireEvent.contextMenu(hit, { button: 2 });
            expect(props.onPoiContextMenu).toHaveBeenCalledTimes(1);
            expect(props.onPoiContextMenu).toHaveBeenCalledWith('enterable-poi', expect.any(Object));
        });
    });

    describe('road-start selection ring', () => {
        it('draws the dashed ring on the matching POI only', () => {
            const { container } = renderLayer({ roadStartPoiId: 'poi-2' });
            const ring = container.querySelector('circle[stroke="#A08060"]');
            const oracle = hexToPixel(1, 0, HEX_SIZE);
            expect(ring).toHaveAttribute('cx', String(oracle.x));
            expect(ring).toHaveAttribute('cy', String(oracle.y));
            expect(ring).toHaveAttribute('stroke-dasharray', '4 3');
            expect(container.querySelectorAll('circle[stroke="#A08060"]')).toHaveLength(1);

            const second = renderLayer({ roadStartPoiId: 'nonexistent-poi' });
            expect(second.container.querySelector('circle[stroke="#A08060"]')).not.toBeInTheDocument();
        });
    });

    describe('drag state', () => {
        it('highlights only the POI whose id matches poiDragging', () => {
            const { container } = renderLayer({ poiDragging: { poiId: 'poi-1' } });
            const highlight = container.querySelector('rect[stroke="#FFD700"]');
            const oracle = hexToPixel(0, 0, HEX_SIZE);
            expect(highlight).toHaveAttribute('x', String(oracle.x - 20));
            expect(highlight).toHaveAttribute('y', String(oracle.y - 20));
            expect(container.querySelectorAll('rect[stroke="#FFD700"]')).toHaveLength(1);
        });
    });

    describe('placement drop preview', () => {
        it('shows a drop-preview box at the hovered position, and none by default', () => {
            const { container } = renderLayer({ poiHover: { x: 45, y: 50 } });
            const box = container.querySelector('rect[fill="rgba(255,215,0,0.2)"]');
            expect(box).toHaveAttribute('x', '27');
            expect(box).toHaveAttribute('y', '32');
            expect(container.querySelectorAll('rect[fill="rgba(255,215,0,0.2)"]')).toHaveLength(1);

            const second = renderLayer();
            expect(second.container.querySelector('rect[fill="rgba(255,215,0,0.2)"]')).not.toBeInTheDocument();
        });
    });
});
