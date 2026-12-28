// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:18:49
// MapsManager.rename-aria-label.test.jsx — a11y/automation pin (backlog
// GK 2026-11-17): while a row's inline rename is open, the rename <input>
// carries a stable, map-name-specific accessible name (`New name for
// "<map>"`) mirroring the row-control idiom (`Rename "<map>"`, `Open
// "<map>"`). Previously the input was only reachable via the `value`
// PROPERTY, so `input[value="<name>"]` attribute locators raced on `.press()`.
// Trimmed 2026-12-28 to the legs NO sibling pins: the raw-attribute pin and
// the Enter-commit re-ride consolidated into the per-row accessible-name
// test (the commit lane is pinned STRONGER by MapsManager.rename-blur-revert
// .test.jsx's Enter/Confirm it.each, and MapsManager.rename-confirm-cancel
// .test.jsx :83 proves the accessible-name element IS the placeholder
// input). The Escape re-ride stays: it is the ONLY test that cancels a VALID
// pending value — MapsManager.rename-cancel-error.test.jsx's Escape leg
// starts from a dup refusal, where the client-side dup gate would block a
// miswired Escape-commit anyway.
// Harness mirrors MapsManager.rename-cancel-error.test.jsx.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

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

vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));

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

describe('MapsManager — rename input accessible name', () => {
    let props;

    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: twoMaps() });
        mapsService.renameMap.mockResolvedValue({});
        props = { campaignName: 'test-campaign', onOpenMap: vi.fn() };
    });

    const mount = async () => {
        render(<MapsManager {...props} />);
        await waitFor(() => expect(screen.getByText('Battle Arena')).toBeInTheDocument());
    };

    const openRename = async (name) => {
        await mount();
        fireEvent.click(screen.getByRole('button', { name: `Rename "${name}"` }));
    };

    it('names the open rename input after the row being renamed — per-row, not a shared constant', async () => {
        await mount();

        // Arm Battle Arena: the locator keyed by its OWN name resolves, and
        // the other row's name variant does not.
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));
        expect(screen.getByRole('textbox', { name: 'New name for "Battle Arena"' })).toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: 'New name for "Test Map"' })).not.toBeInTheDocument();

        // Escape closes (the lane pinned by the test below), then arm the
        // sibling row: the same check flips — proving the label tracks each
        // row's own map name and is not a constant baked from either row.
        fireEvent.keyDown(screen.getByRole('textbox', { name: 'New name for "Battle Arena"' }), { key: 'Escape' });
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Test Map"' }));
        expect(screen.getByRole('textbox', { name: 'New name for "Test Map"' })).toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: 'New name for "Battle Arena"' })).not.toBeInTheDocument();
    });

    it('Escape through the named locator cancels a VALID pending rename with zero writes', async () => {
        await openRename('Battle Arena');
        const input = screen.getByRole('textbox', { name: 'New name for "Battle Arena"' });
        fireEvent.change(input, { target: { value: 'Renamed Arena' } });
        fireEvent.keyDown(input, { key: 'Escape' });

        // handleCancelRename is fully synchronous: the editor closes (the
        // row's name span returns — it is REPLACED by the input while armed)
        // and no lane touches the service. A miswired Escape-commit would PUT
        // the valid pending value here; this is the only test that cancels a
        // valid value (the sibling Escape legs ride a dup-refused state where
        // the client-side dup gate blocks that write regardless).
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });
});