// @maintained-by-ai 2026-12-16
// SettlementMap Phase-0 render laws (settlement-maps plan §3.1): the board
// renders straight off the document — grid, smoothed road ribbons, rotated
// building footprints with counter-rotated name labels — behind the shared
// map-editor testid, the back-button chrome and the scale readout. The hidden-
// building law is the shared HIDDEN_MARKER one: players never see the row,
// the GM sees it dimmed. Unknown types ride the generic shell, never a crash.
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as mapsService from '../../services/maps/mapsService.js';
import SettlementMap from './SettlementMap.jsx';

const mocks = vi.hoisted(() => ({ handleEvent: null }));

vi.mock('../../services/maps/mapsService.js', () => ({
    loadMapData: vi.fn(),
    saveMapData: vi.fn(),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: ({ handleEvent }) => { mocks.handleEvent = handleEvent; return null; },
}));

const TOWN = {
    type: 'settlement',
    displayName: 'Phandalin',
    name: 'phandalin',
    gridSize: 60,
    feetPerCell: 10,
    settlementId: 'Ironhaven',
    roads: [
        { id: 'r1', cells: ['10,30', '11,30', '12,31', '13,31', '14,32'], width: 2, surface: 'cobble' },
        { id: 'r2-stub', cells: ['40,40'], width: 1, surface: 'dirt' },
    ],
    buildings: [
        { id: 'b1', type: 'inn', name: 'The Prancing Pony', x: 10, y: 26, w: 4, h: 3, rotation: 32, autoFacing: true, visible: true, linkedMap: null },
        { id: 'b2', type: 'market_square', name: 'Market Square', x: 20, y: 20, w: 6, h: 6, rotation: 0, autoFacing: false, visible: true, linkedMap: null },
        { id: 'b3', type: 'dragon', name: 'Unknown Shell', x: 30, y: 30, w: 3, h: 3, rotation: 0, autoFacing: false, visible: true, linkedMap: null },
    ],
    players: [],
    placedItems: [],
    zoom: 1, panX: 0, panY: 0,
};

const HIDDEN_TOWN = {
    ...TOWN,
    buildings: [
        ...TOWN.buildings,
        { id: 'b4', type: 'thieves_hideout', name: 'Hidden Cellar', x: 5, y: 5, w: 2, h: 2, rotation: 0, autoFacing: false, visible: false, linkedMap: null },
    ],
};

const renderMap = async (props = {}) => {
    mapsService.loadMapData.mockResolvedValue(TOWN);
    const onBack = vi.fn();
    const utils = render(
        <SettlementMap
            campaignName="test-campaign"
            mapName="phandalin"
            parentDisplayName="Phandalin"
            onBack={onBack}
            backMapTarget={{ mapName: 'wilds', mapDisplayName: 'The Wilds' }}
            isLocalhost
            {...props}
        />
    );
    await waitFor(() => expect(screen.getByTestId('map-editor')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());
    return { ...utils, onBack };
};

beforeEach(() => {
    vi.clearAllMocks();
    mocks.handleEvent = null;
});

describe('SettlementMap — board render', () => {
    it('mounts the shared map-editor testid, the title and the scale readout', async () => {
        await renderMap();

        expect(screen.getByTestId('map-editor')).toBeTruthy();
        expect(screen.getByTestId('settlement-map-title').textContent).toBe('Phandalin');
        expect(screen.getByTestId('settlement-map-scale').textContent).toContain('60×60');
        expect(screen.getByTestId('settlement-map-scale').textContent).toContain('10 ft/cell');
    });

    it('renders the grid, the smoothed road ribbon and the building names', async () => {
        await renderMap();

        expect(screen.getByTestId('settlement-grid')).toBeTruthy();
        // r1 has five cells → one smoothed ribbon; the ONE-CELL stub r2 renders
        // no ribbon at all (the geometry law: a stub has no segment).
        const roads = screen.getByTestId('settlement-road-layer').querySelectorAll('g.settlement-road');
        expect(roads).toHaveLength(1);
        expect(screen.getByText('The Prancing Pony')).toBeTruthy();
        expect(screen.getByText('Market Square')).toBeTruthy();
    });

    it('draws each building at its FREE-ANGLE rotation about its footprint center', async () => {
        await renderMap();

        const inn = screen.getByText('The Prancing Pony').closest('g.settlement-building');
        // Center of a 4×3 footprint anchored (10,26) = (12,27.5) cells × 40px.
        expect(inn.getAttribute('transform')).toContain('translate(480.00, 1100.00)');
        expect(inn.getAttribute('transform')).toContain('rotate(32)');
    });

    it('rides the generic shell for an unknown building type (never a crash)', async () => {
        await renderMap();

        const unknown = screen.getByText('Unknown Shell').closest('g.settlement-building');
        expect(unknown).toBeTruthy();
        expect(unknown.getAttribute('data-building-type')).toBe('dragon');
    });

    it('keeps the back button honest about its destination (the history label law)', async () => {
        const { onBack } = await renderMap();

        const back = screen.getByLabelText('Back to The Wilds');
        fireEvent.click(back);
        expect(onBack).toHaveBeenCalledTimes(1);
    });
});

describe('SettlementMap — the hidden-building law', () => {
    it('the GM sees hidden buildings DIMMED', async () => {
        mapsService.loadMapData.mockResolvedValue(HIDDEN_TOWN);
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost />
        );
        await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());

        const hidden = screen.getByText('Hidden Cellar').closest('g.settlement-building');
        expect(hidden.getAttribute('opacity')).toBe('0.4');
    });

    it('players never see hidden buildings at all', async () => {
        mapsService.loadMapData.mockResolvedValue(HIDDEN_TOWN);
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost={false} />
        );
        await waitFor(() => expect(screen.getByTestId('settlement-map-board')).toBeTruthy());

        expect(screen.queryByText('Hidden Cellar')).toBeNull();
        // The visible rows still render for players.
        expect(screen.getByText('The Prancing Pony')).toBeTruthy();
    });
});

describe('SettlementMap — load states + SSE', () => {
    it('shows the loading face before the document lands', () => {
        mapsService.loadMapData.mockReturnValue(new Promise(() => {})); // never resolves
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={vi.fn()} isLocalhost />
        );
        expect(screen.getByText('Loading settlement map…')).toBeTruthy();
    });

    it('shows an honest error face when the load is rejected, with a working back button', async () => {
        const onBack = vi.fn();
        mapsService.loadMapData.mockRejectedValue(new Error('Map not found'));
        render(
            <SettlementMap campaignName="test-campaign" mapName="phandalin" parentDisplayName="Phandalin" onBack={onBack} isLocalhost />
        );
        await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());

        expect(screen.getByRole('alert').textContent).toContain('Map not found');
        fireEvent.click(screen.getByLabelText('Back to maps'));
        expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('adopts an SSE map-data frame live (the one-connection Subscriber lane)', async () => {
        await renderMap();
        expect(mocks.handleEvent).toBeTypeOf('function');

        const updated = { ...TOWN, displayName: 'Phandalin Reforged', buildings: [...TOWN.buildings, { id: 'b9', type: 'mill', name: 'Old Mill', x: 50, y: 50, w: 3, h: 3, rotation: 90, autoFacing: false, visible: true, linkedMap: null }] };
        act(() => {
            mocks.handleEvent({ key: 'map-data-test-campaign-phandalin', data: updated });
        });

        await waitFor(() => expect(screen.getByText('Old Mill')).toBeTruthy());
        expect(screen.getByTestId('settlement-map-title').textContent).toBe('Phandalin Reforged');
    });
});

describe('SettlementMap — Phase-1 sprite faces', () => {
    it('renders the top-down ortho sprite for a registered type', async () => {
        await renderMap();

        const inn = screen.getByText('The Prancing Pony').closest('g.settlement-building');
        const img = inn.querySelector('image.settlement-building-sprite');
        expect(img).toBeTruthy();
        expect(img.getAttribute('href')).toBe('/images/settlements/inn.png');
        // the sprite is stretched across the footprint in the rotated group
        expect(img.getAttribute('width')).toBe('160'); // 4 cells * 40
        expect(img.getAttribute('height')).toBe('120'); // 3 cells * 40
        expect(img.getAttribute('preserveAspectRatio')).toBe('none');
    });

    it('falls back to the generic tinted rect for an unknown type (no sprite)', async () => {
        await renderMap();

        const unknown = screen.getByText('Unknown Shell').closest('g.settlement-building');
        expect(unknown.querySelector('image')).toBeNull();
        expect(unknown.querySelector('rect')).toBeTruthy();
    });
});
