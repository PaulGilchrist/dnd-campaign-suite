// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MapsManager.rename-blur-revert.test.jsx — the 2026-11-25 BC regression
// family (git 636aeb222): the armed inline rename editor used to COMMIT on
// blur, so clicking another row's Rename silently PUT the pending value
// (live-proved: 'SILENT CROSS-ROW' landed on disk), and the commit's async
// loadMapsList tail could swallow an editor the same click had just armed.
// Blur is now a REVERT, the commit lanes are Enter and Confirm ONLY, the
// editor closes through a fileName-guarded lane, and the keyed input survives
// list reloads. Trimmed 2026-12-13 to the legs NO sibling pins: the standalone
// blur-revert leg is pinned by MapsManager.rename-sibling-lock.test.jsx (:163)
// and the gate sweep (Escape/empty/same-name/dup) by
// MapsManager.rename-refusal-keeps-open.test.jsx (:85-198) +
// MapsManager.rename-cancel-error.test.jsx (:85). The Subscriber mock
// additionally captures handleEvent so a maps-list SSE echo can fire a real
// loadMapsList while an editor is armed.

import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

const sse = vi.hoisted(() => ({ handler: null }));

vi.mock('../../services/maps/mapsService.js', async (importActual) => ({
    ...await importActual(),
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    loadMapData: vi.fn(),
    updateMapDescription: vi.fn(),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: ({ handleEvent }) => {
        sse.handler = handleEvent;
        return null;
    },
}));

import * as mapsService from '../../services/maps/mapsService.js';

const makeMap = (overrides) => ({
    fileName: 'map1.json',
    name: 'Test Map',
    type: 'indoor',
    isActive: false,
    ...overrides,
});

const twoMaps = () => [
    makeMap({ fileName: 'battle-arena.json', name: 'Battle Arena' }),
    makeMap({ fileName: 'test-map.json', name: 'Test Map' }),
];

const deferred = () => {
    let resolve;
    const promise = new Promise((res) => { resolve = res; });
    return { promise, resolve };
};

describe('MapsManager — blur reverts; Enter/Confirm are the only commit lanes', () => {
    let props;

    beforeEach(() => {
        vi.resetAllMocks();
        sse.handler = null;
        mapsService.loadMaps.mockResolvedValue({ maps: twoMaps() });
        mapsService.renameMap.mockResolvedValue({});
        props = { campaignName: 'test-campaign', onOpenMap: vi.fn() };
    });

    const mount = async () => {
        render(<MapsManager {...props} />);
        await waitFor(() => expect(screen.getByText('Battle Arena')).toBeInTheDocument());
    };

    const armRename = async (name = 'Battle Arena') => {
        await mount();
        fireEvent.click(screen.getByRole('button', { name: `Rename "${name}"` }));
        return screen.getByPlaceholderText('Rename to…');
    };

    it('a cross-row departure reverts the pending value (zero writes) and the clicked row arms cleanly', async () => {
        const input = await armRename('Battle Arena');
        fireEvent.change(input, { target: { value: 'SILENT CROSS-ROW' } });

        // Browser order for a cross-row click: the focus change blurs the
        // input first (the REVERT), then the clicked button arms its editor.
        fireEvent.blur(input);

        // Blur is a REVERT, never a commit: the editor closes and the
        // abandoned value is dropped, not PUT — the old row name stands.
        expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument();
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Rename "Test Map"' }));

        // The clicked row's editor armed cleanly with its own name and
        // controls, and the abandoned editor still never committed.
        const secondInput = screen.getByPlaceholderText('Rename to…');
        expect(secondInput).toHaveValue('Test Map');
        expect(screen.getByRole('button', { name: 'Confirm rename for "Test Map"' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel rename for "Test Map"' })).toBeInTheDocument();
        await waitFor(() => expect(mapsService.renameMap).not.toHaveBeenCalled());
    });

    it.each([
        ['Enter', (input) => fireEvent.keyDown(input, { key: 'Enter' })],
        ['Confirm', () => fireEvent.click(screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' }))],
    ])('%s is a commit lane: exactly one write with the edited value, the editor closes and the list reloads', async (_lane, commit) => {
        const input = await armRename();
        fireEvent.change(input, { target: { value: 'Renamed Arena' } });
        const loadsBefore = mapsService.loadMaps.mock.calls.length;

        commit(input);

        await waitFor(() =>
            expect(mapsService.renameMap).toHaveBeenCalledWith('test-campaign', 'battle-arena.json', 'Renamed Arena'));
        expect(mapsService.renameMap).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument());
        await waitFor(() => expect(mapsService.loadMaps.mock.calls.length).toBeGreaterThan(loadsBefore));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Rename "Battle Arena"' })).toBeInTheDocument());
    });

    it('an armed editor survives a SSE-triggered list reload with its pending value and controls', async () => {
        const input = await armRename();
        fireEvent.change(input, { target: { value: 'Pending Edit' } });

        await act(async () => {
            sse.handler({ key: 'maps-list-test-campaign', data: {} });
        });
        await waitFor(() => expect(mapsService.loadMaps.mock.calls.length).toBeGreaterThan(1));

        const stillThere = screen.getByPlaceholderText('Rename to…');
        expect(stillThere).toHaveValue('Pending Edit');
        expect(screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel rename for "Battle Arena"' })).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });

    it('a late-resolving commit does not swallow an editor armed while it was in flight', async () => {
        const gate = deferred();
        mapsService.renameMap.mockReturnValueOnce(gate.promise);
        const input = await armRename('Battle Arena');
        fireEvent.change(input, { target: { value: 'Renamed Arena' } });

        // Enter starts the commit; while it is in flight the user blurs and
        // arms row B.
        fireEvent.keyDown(input, { key: 'Enter' });
        fireEvent.blur(input);
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Test Map"' }));

        // The commit resolves and its list-reload tail lands on top of B's arm.
        await act(async () => { gate.resolve({}); });
        await waitFor(() =>
            expect(mapsService.renameMap).toHaveBeenCalledWith('test-campaign', 'battle-arena.json', 'Renamed Arena'));

        // B's editor survived: value prefilled, Confirm/Cancel present.
        const secondInput = screen.getByPlaceholderText('Rename to…');
        expect(secondInput).toHaveValue('Test Map');
        expect(screen.getByRole('button', { name: 'Confirm rename for "Test Map"' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel rename for "Test Map"' })).toBeInTheDocument();
        expect(mapsService.renameMap).toHaveBeenCalledTimes(1);
    });
});