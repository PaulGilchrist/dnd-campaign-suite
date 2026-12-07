// @maintained-by-ai
// ─── Lane: zoom-gated POI labels (plan .opencode/plans/faerun-world-map.md) ──
// World-scale boards carry hundreds of POIs; at fit-zoom their labels would
// pile into illegible mush. City labels render at any zoom; every other type
// waits for POI_MINOR_LABEL_ZOOM. These cases pin both sides of the gate.
import { render, screen } from '@testing-library/react';
import POILayer from './POILayer.jsx';
import { POI_MINOR_LABEL_ZOOM } from '../../config/outdoorConfig.js';

const POIS = [
    { id: 'waterdeep', type: 'city', label: 'Waterdeep', q: 0, r: 0, visible: true },
    { id: 'daggerford', type: 'settlement', label: 'Daggerford', q: 1, r: 0, visible: true },
    { id: 'karse', type: 'dungeon', label: 'Karse', q: 2, r: 0, visible: true },
];

function renderLayer(zoom) {
    return render(
        <svg>
            <POILayer pois={POIS} zoom={zoom} isLocalhost onPoiPointerDown={() => {}} onPoiContextMenu={() => {}} />
        </svg>,
    );
}

describe('POILayer zoom-gated labels', () => {
    it('shows city labels at fit-zoom but hides town/ruin labels', () => {
        renderLayer(0.5);
        expect(screen.getByText('Waterdeep')).toBeTruthy();
        expect(screen.queryByText('Daggerford')).toBeNull();
        expect(screen.queryByText('Karse')).toBeNull();
    });

    it('shows every label past the zoom threshold', () => {
        renderLayer(POI_MINOR_LABEL_ZOOM);
        expect(screen.getByText('Waterdeep')).toBeTruthy();
        expect(screen.getByText('Daggerford')).toBeTruthy();
        expect(screen.getByText('Karse')).toBeTruthy();
    });

    it('hides a hidden POI entirely from non-GM origins regardless of zoom', () => {
        render(
            <svg>
                <POILayer
                    pois={[{ id: 'maelstrom', type: 'fort', label: 'Maelstrom', q: 0, r: 0, visible: false }]}
                    zoom={4}
                    isLocalhost={false}
                    onPoiPointerDown={() => {}}
                    onPoiContextMenu={() => {}}
                />
            </svg>,
        );
        expect(screen.queryByText('Maelstrom')).toBeNull();
    });
});
