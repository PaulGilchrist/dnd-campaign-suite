// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MapsManager.rename-confirm-cancel.test.jsx — backlog 2026-11-24 BA: the
// toolbar create field (`New map name...`, Enter CREATES) and the row's armed
// inline rename editor (Enter commits the rename) were two near-identical
// name-entry affordances — a live self-trap where a rename attempt typed into
// the toolbar silently created an extra map. This file pins the two legs the
// fix turned on: the armed editor's DISTINGUISHING affordances (its own
// `Rename to…` placeholder coexisting with the toolbar's create field, and
// the row's Rename button swapped for a Confirm/Cancel pair while armed) and
// the Cancel button's revert-lane contract (Cancel = exactly the Escape/blur
// lane: the live banner drops, the editor closes, the row's standard buttons
// return, and NOTHING is written — not even a valid pending value).
// Trimmed 2026-12-13 to the legs NO sibling pins: the toolbar create-Enter
// lane and its placeholder are pinned by MapsManager.test.jsx (Create Map
// Flow), the Enter/Confirm commit lanes by MapsManager.rename-blur-revert
// .test.jsx (it.each) + MapsManager.rename-aria-label.test.jsx, and the
// dup-refusal keep-open gate (which the Cancel test below only re-rides as
// SETUP) by MapsManager.rename-refusal-keeps-open.test.jsx.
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

// Byte-pinned dup copy (unified client+server in 8c9c8f6ca, playbook §46).
const DUP_COPY = 'A map with that name already exists';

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

describe('MapsManager — armed rename affordances and the Cancel revert lane', () => {
    let props;

    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: twoMaps() });
        mapsService.renameMap.mockResolvedValue({});
        mapsService.createMap.mockResolvedValue({});
        props = { campaignName: 'test-campaign', onOpenMap: vi.fn() };
    });

    const mount = async () => {
        render(<MapsManager {...props} />);
        await waitFor(() => expect(screen.getByText('Battle Arena')).toBeInTheDocument());
    };

    const openRename = async (name = 'Battle Arena') => {
        await mount();
        fireEvent.click(screen.getByRole('button', { name: `Rename "${name}"` }));
    };

    it('arming the rename editor gives it a distinct placeholder beside the toolbar create field and swaps the row Rename button for Confirm/Cancel', async () => {
        await openRename();

        // The armed input carries its OWN placeholder, coexisting with — and
        // clearly distinct from — the toolbar's create field (the self-trap).
        const input = screen.getByRole('textbox', { name: 'New name for "Battle Arena"' });
        expect(input).toHaveAttribute('placeholder', 'Rename to…');
        expect(screen.getByPlaceholderText('New map name...')).toBeInTheDocument();

        // The armed row swaps Rename → Confirm/Cancel.
        expect(screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel rename for "Battle Arena"' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Rename "Battle Arena"' })).not.toBeInTheDocument();

        // Sibling rows keep their plain Rename button (only the armed row swaps).
        expect(screen.getByRole('button', { name: 'Rename "Test Map"' })).toBeInTheDocument();
    });

    it('Cancel rides the revert lane: from a live dup refusal it drops the banner, closes the editor, restores the row buttons, and writes nothing', async () => {
        await openRename();
        const input = screen.getByRole('textbox', { name: 'New name for "Battle Arena"' });

        // SETUP (gate pinned by MapsManager.rename-refusal-keeps-open.test.jsx):
        // a dup commit refuses with the banner and KEEPS the editor armed with
        // the pending value.
        fireEvent.change(input, { target: { value: 'Test Map' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.getByText(DUP_COPY)).toBeInTheDocument());
        expect(input).toHaveValue('Test Map');

        // The pending value is replaced with a VALID one before Cancel: a
        // Cancel miswired to the commit lane would PUT it here.
        fireEvent.change(input, { target: { value: 'Renamed Arena' } });
        fireEvent.click(screen.getByRole('button', { name: 'Cancel rename for "Battle Arena"' }));

        // Banner gone, editor closed, the row's standard button set restored...
        expect(screen.queryByText(DUP_COPY)).not.toBeInTheDocument();
        expect(screen.queryByRole('textbox', { name: 'New name for "Battle Arena"' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Rename "Battle Arena"' })).toBeInTheDocument();
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        // ...and the valid pending value was dropped, not written: zero writes.
        expect(mapsService.renameMap).not.toHaveBeenCalled();
        expect(mapsService.createMap).not.toHaveBeenCalled();
    });
});