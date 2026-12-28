// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 13:16:47
// Backlog 2026-11-16 WK: Activate/Deactivate was feedback-silent — the only
// confirmation was the row button flipping label. The toggle now rides the
// shared ephemeral-toast lane (useEphemeralToast + a null-when-idle
// role="status" sink): the notice names the map and fires ONLY after the
// awaited PUT (never optimistic), a failure keeps the honest
// .maps-manager-error banner with the server's verbatim copy, and the notice
// auto-hides via the benign display-only timer. Division of labor: the
// hook's own timer contract (exact-duration boundary, sticky, reset) is
// pinned in useEphemeralToast.test.js; the service-call/reload and
// label-flip lanes live in MapsManager.test.jsx — this file owns the
// NOTICE semantics (content, non-optimism, failure-vs-success routing).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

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

vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));
vi.mock('./GenerateDungeonModal.jsx', () => ({ default: () => null }));
vi.mock('./GenerateTerrainModal.jsx', () => ({ default: () => null }));

import * as mapsService from '../../services/maps/mapsService.js';

const forest = { fileName: 'forest.json', name: 'Forest', type: 'indoor', isActive: false };
const cave = { fileName: 'cave.json', name: 'Cave', type: 'indoor', isActive: true };

async function renderWithMaps(...maps) {
    mapsService.loadMaps.mockResolvedValue({ maps });
    const result = render(
        <MapsManager campaignName="test-campaign" onOpenMap={vi.fn()} onMapDeleted={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText(maps[0].name)).toBeInTheDocument());
    return result;
}

describe('MapsManager activate/deactivate notice', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: [] });
        mapsService.activateMap.mockResolvedValue({ message: 'Map activated successfully' });
        mapsService.deactivateMap.mockResolvedValue({ message: 'Map deactivated successfully', activeMap: null });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        { map: forest, button: 'Activate "Forest"', notice: 'Map "Forest" activated' },
        { map: cave, button: 'Deactivate "Cave"', notice: 'Map "Cave" deactivated' },
    ])('names the map in a role="status" notice after a successful toggle — $notice', async ({ map, button, notice }) => {
        await renderWithMaps(map);
        fireEvent.click(screen.getByRole('button', { name: button }));

        await waitFor(() => {
            expect(screen.getByRole('status')).toHaveTextContent(notice);
        });
    });

    it('is not optimistic: no success notice while the PUT is pending, and none on failure — the error banner shows the server copy instead', async () => {
        let rejectActivate;
        mapsService.activateMap.mockImplementation(
            () => new Promise((_resolve, reject) => { rejectActivate = reject; })
        );
        await renderWithMaps(forest);
        fireEvent.click(screen.getByRole('button', { name: 'Activate "Forest"' }));

        // Server has not answered yet: silence would be a lie, so nothing shows.
        expect(document.querySelector('.maps-manager-notice')).not.toBeInTheDocument();

        await act(async () => { rejectActivate(new Error('Map "forest" not found')); });

        // Honest refusal, and NEVER the success notice family.
        await waitFor(() => {
            expect(screen.getByText('Map "forest" not found')).toBeInTheDocument();
        });
        expect(document.querySelector('.maps-manager-notice')).not.toBeInTheDocument();
        expect(document.querySelector('.maps-manager-error')).toHaveAttribute('role', 'status');
    });

    it('the notice rides the non-sticky ephemeral lane and auto-hides (benign display-only timer)', async () => {
        vi.useFakeTimers();
        mapsService.loadMaps.mockResolvedValue({ maps: [forest] });
        render(<MapsManager campaignName="test-campaign" onOpenMap={vi.fn()} onMapDeleted={vi.fn()} />);
        await act(async () => { await Promise.resolve(); }); // flush the mount fetch

        fireEvent.click(screen.getByRole('button', { name: 'Activate "Forest"' }));
        await act(async () => { await vi.advanceTimersByTimeAsync(0); }); // settle the PUT chain

        expect(document.querySelector('.maps-manager-notice')).toHaveTextContent('Map "Forest" activated');

        // The exact-duration boundary itself is pinned by useEphemeralToast.test.js;
        // here the component-level contract is simply that the notice is NOT
        // sticky — the configured 4000ms window clears it.
        await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
        expect(document.querySelector('.maps-manager-notice')).not.toBeInTheDocument();
    });
});