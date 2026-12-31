// P2-02 lane: the thumbnail invalidation wiring — the editor's
// map-data-<campaign>-<slug> SSE broadcast bumps that slug's epoch and the
// row's MapThumbnail refetches (no server-side cache, no extra SSE
// connection: the row's existing Subscriber fans every event through
// MapsManager.handleSSEEvent).
//
// The IntersectionObserver stub makes rows "visible" so the lazy fetch lane
// runs here; jsdom's absent canvas context only flips the face to the honest
// icon — the fetch COUNTS are the pin. The zero-probe-on-mount law lives in
// MapsManager.regenerate.test.jsx (jsdom has no observer: no fetch at all).
import { render, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

const mocks = vi.hoisted(() => ({
    handleEvent: null,
    modalStub: (testId) => ({
        default: () => <div data-testid={testId} />,
    }),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: ({ handleEvent }) => {
        mocks.handleEvent = handleEvent;
        return null;
    },
}));

vi.mock('../../services/maps/mapsService.js', () => ({
    toKebabCase: (name) => name,
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    deactivateMap: vi.fn(),
    loadMapData: vi.fn(),
    updateMapDescription: vi.fn(),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
    default: () => <div data-testid="preview-toggle" />,
}));

vi.mock('./GenerateDungeonModal.jsx', () => mocks.modalStub('generate-dungeon-modal'));
vi.mock('./GenerateTerrainModal.jsx', () => mocks.modalStub('generate-terrain-modal'));
vi.mock('./GenerateSettlementMapModal.jsx', () => mocks.modalStub('generate-settlement-modal'));

import * as mapsService from '../../services/maps/mapsService.js';

const ROW = { fileName: 'map1.json', name: 'Map One', type: 'indoor', slug: 'map1', isActive: false };

class VisibleIntersectionObserver {
    constructor(cb) { this.cb = cb; }
    observe(el) { this.cb([{ isIntersecting: true, target: el }]); }
    disconnect() {}
}

describe('MapsManager thumbnail epoch lane', () => {
    beforeEach(() => {
        globalThis.IntersectionObserver = VisibleIntersectionObserver;
        mapsService.loadMaps.mockResolvedValue({ maps: [ROW] });
        mapsService.loadMapData.mockResolvedValue({ type: 'indoor', gridSize: 10, walls: [] });
        mocks.handleEvent = null;
    });

    it('a visible row fetches its doc once on mount, and a map-data SSE echo refetches it', async () => {
        render(<MapsManager campaignName="campaign" />);
        await waitFor(() => expect(mapsService.loadMapData).toHaveBeenCalledTimes(1));
        expect(mapsService.loadMapData).toHaveBeenCalledWith('campaign', 'map1.json');

        act(() => {
            mocks.handleEvent({ key: 'map-data-campaign-map1', data: {} });
        });
        await waitFor(() => expect(mapsService.loadMapData).toHaveBeenCalledTimes(2));
    });

    it('a map-data echo for ANOTHER slug never refetches this row', async () => {
        render(<MapsManager campaignName="campaign" />);
        await waitFor(() => expect(mapsService.loadMapData).toHaveBeenCalledTimes(1));

        act(() => {
            mocks.handleEvent({ key: 'map-data-campaign-some-other-map', data: {} });
        });
        // Let any stray effect flush, then hold the count.
        await act(async () => { await Promise.resolve(); });
        expect(mapsService.loadMapData).toHaveBeenCalledTimes(1);
    });
});
