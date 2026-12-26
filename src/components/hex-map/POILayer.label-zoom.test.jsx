// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// ─── Lane: zoom-gated POI labels (plan .opencode/plans/faerun-world-map.md) ──
// World-scale boards carry hundreds of POIs; at fit-zoom their labels would
// pile into illegible mush. City labels render at any zoom; every other type
// waits for POI_MINOR_LABEL_ZOOM — these cases pin both sides of that gate
// (including the >= boundary), plus the hidden-POI origin gate that shadows
// it (a visible:false POI renders nothing at all for non-GM origins).
// Sibling suites own the sprite/tier faces (POILayer.test.jsx), the
// screen-aware font-size floor (POILayer.label-screen-floor.test.jsx), and
// the big-picture bound-POI label lift (POILayer.story.test.jsx).
import { render, screen } from '@testing-library/react';
import POILayer from './POILayer.jsx';
import { POI_MINOR_LABEL_ZOOM } from '../../config/outdoorConfig.js';

const POIS = [
    { id: 'waterdeep', type: 'city', label: 'Waterdeep', col: 0, row: 0, visible: true },
    { id: 'daggerford', type: 'settlement', label: 'Daggerford', col: 1, row: 0, visible: true },
    { id: 'karse', type: 'dungeon', label: 'Karse', col: 2, row: 0, visible: true },
];

function renderLayer(pois, zoom, props = {}) {
    return render(
        <svg>
            <POILayer
                pois={pois}
                zoom={zoom}
                isLocalhost
                onPoiPointerDown={() => {}}
                onPoiContextMenu={() => {}}
                {...props}
            />
        </svg>,
    );
}

describe('POILayer zoom-gated labels', () => {
    it('at fit-zoom the city label renders while minor-type labels stay gated', () => {
        renderLayer(POIS, 0.5);
        expect(screen.getByText('Waterdeep')).toBeTruthy();
        expect(screen.queryByText('Daggerford')).toBeNull();
        expect(screen.queryByText('Karse')).toBeNull();
    });

    it('at POI_MINOR_LABEL_ZOOM (the >= boundary) every label renders', () => {
        renderLayer(POIS, POI_MINOR_LABEL_ZOOM);
        expect(screen.getByText('Waterdeep')).toBeTruthy();
        expect(screen.getByText('Daggerford')).toBeTruthy();
        expect(screen.getByText('Karse')).toBeTruthy();
    });

    it('a hidden POI renders nothing for non-GM origins at any zoom; the GM still sees it', () => {
        // zoom 4 is past the label gate, so a leaked hidden POI would carry
        // its label — the group-level query catches any leak, label included.
        const hidden = [{ id: 'maelstrom', type: 'fort', label: 'Maelstrom', col: 0, row: 0, visible: false }];
        const visitor = renderLayer(hidden, 4, { isLocalhost: false });
        expect(visitor.container.querySelector('g.poi-item')).toBeNull();
        expect(visitor.container.querySelector('text.poi-label')).toBeNull();
        // Contrast: the origin gate is one-sided — the GM still renders the
        // marker (and its label, zoom 4 being past the gate).
        const gm = renderLayer(hidden, 4);
        expect(gm.container.querySelector('g.poi-item')).not.toBeNull();
        expect(gm.container.querySelector('text.poi-label')?.textContent).toBe('Maelstrom');
    });
});