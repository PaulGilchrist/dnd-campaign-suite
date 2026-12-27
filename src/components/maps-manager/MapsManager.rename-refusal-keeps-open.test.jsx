// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 19:51:20
// MapsManager.rename-refusal-keeps-open.test.jsx — backlog 2026-11-26: a
// duplicate-name or non-kebab rename commit used to CLOSE the inline editor,
// so the banner ("A map with that name already exists" /
// "Map name must contain letters or numbers") only appeared AFTER the row had
// reverted and the typed value was gone. The app's own refused-edit idiom is
// the hex POI rename lane (handleRenamePoi returns false, editor stays open
// with the pending text) — the maps-manager gate branches now mirror it:
// refused commits keep the editor armed, preserve value + focus, show the
// inline banner, and write nothing. Blank/same-name commits stay silent
// closes. Scope: the Cancel/Escape/blur revert lanes are pinned by
// MapsManager.rename-cancel-error / .rename-confirm-cancel / .rename-blur-revert,
// and the sibling-row lock census by MapsManager.rename-sibling-lock — this
// file only proves a refusal keeps the editor ARMED, from which the
// render-time lock derivation follows.
// Trimmed 2026-12-26: the Enter/Confirm dup refusals consolidated into one
// it.each; the "sibling lock census holds while a refusal stays armed" test
// removed as redundant (armed ⇒ locked is rename-sibling-lock's census,
// refusal ⇒ armed is pinned here).
// Harness mirrors MapsManager.rename-sibling-lock.test.jsx.

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

const DUP_COPY = 'A map with that name already exists';
const KEBAB_COPY = 'Map name must contain letters or numbers';

vi.mock('../../services/maps/mapsService.js', async (importActual) => ({
    ...await importActual(),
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

const armedInput = () => screen.getByPlaceholderText('Rename to…');

describe('MapsManager — refused rename commits keep the editor open with the pending value', () => {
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

    const armRename = async (name = 'Battle Arena') => {
        await mount();
        fireEvent.click(screen.getByRole('button', { name: `Rename "${name}"` }));
        const input = armedInput();
        input.focus(); // jsdom does not honor autoFocus; pin focus explicitly
        return input;
    };

    it.each([
        ['Enter', (input) => fireEvent.keyDown(input, { key: 'Enter' })],
        ['Confirm', () => {
            // onMouseDown preventDefault is what keeps the blur-revert from
            // tearing the editor down under the click; fireEvent.mouseDown
            // returns false only when the handler cancelled the event.
            const confirm = screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' });
            expect(fireEvent.mouseDown(confirm)).toBe(false);
            fireEvent.click(confirm);
        }],
    ])('duplicate commit via %s is REFUSED: editor open, value and focus intact, banner shown, zero writes', async (_lane, commit) => {
        const input = await armRename();
        fireEvent.change(input, { target: { value: 'Test Map' } });
        commit(input);

        await waitFor(() => expect(screen.getByText(DUP_COPY)).toBeInTheDocument());
        // The SAME input node is still mounted, holding the rejected text,
        // focused — a keep-open, not a close-and-revert.
        expect(armedInput()).toBe(input);
        expect(input).toHaveValue('Test Map');
        expect(document.activeElement).toBe(input);
        // Refused, not committed: the editor still names its ORIGINAL row and
        // the sibling row still displays its own name — nothing was renamed.
        expect(input).toHaveAccessibleName('New name for "Battle Arena"');
        expect(screen.getByText('Test Map')).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });

    it('non-kebab commit is REFUSED the same way through Enter and Confirm', async () => {
        const input = await armRename();

        // Enter lane.
        fireEvent.change(input, { target: { value: '!!!' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.getByText(KEBAB_COPY)).toBeInTheDocument());
        expect(armedInput()).toHaveValue('!!!');
        expect(mapsService.renameMap).not.toHaveBeenCalled();

        // Confirm lane, from a FRESH arm: Cancel drops the live banner first
        // so the second refusal is observable in its own right (with the Enter
        // leg's banner still up, the check would pass even if Confirm refused
        // nothing).
        fireEvent.click(screen.getByRole('button', { name: 'Cancel rename for "Battle Arena"' }));
        expect(screen.queryByText(KEBAB_COPY)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));
        const fresh = armedInput();
        fireEvent.change(fresh, { target: { value: '???' } });
        fireEvent.click(screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' }));
        await waitFor(() => expect(screen.getByText(KEBAB_COPY)).toBeInTheDocument());
        expect(armedInput()).toHaveValue('???');
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });

    it('fix-in-place: after a refusal, a valid unique name commits with exactly one write and a closed editor', async () => {
        const input = await armRename();
        fireEvent.change(input, { target: { value: 'Test Map' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.getByText(DUP_COPY)).toBeInTheDocument());

        fireEvent.change(input, { target: { value: 'Renamed Arena' } });
        fireEvent.click(screen.getByRole('button', { name: 'Confirm rename for "Battle Arena"' }));

        await waitFor(() =>
            expect(mapsService.renameMap).toHaveBeenCalledWith('test-campaign', 'battle-arena.json', 'Renamed Arena'));
        expect(mapsService.renameMap).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument());
        expect(screen.queryByText(DUP_COPY)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Rename "Battle Arena"' })).toBeInTheDocument();
    });

    it('close lanes unchanged from a refusal: blank and same-name commits still silently close, zero writes', async () => {
        const input = await armRename();

        // Dup refusal arms the banner...
        fireEvent.change(input, { target: { value: 'Test Map' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.getByText(DUP_COPY)).toBeInTheDocument());

        // ...a blank commit is still the silent cancel: closes, drops the
        // banner, writes nothing, and the row's own name stands.
        fireEvent.change(input, { target: { value: '   ' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument());
        expect(screen.queryByText(DUP_COPY)).not.toBeInTheDocument();
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();

        // Same-name commit: silent close again, zero writes.
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));
        const fresh = armedInput();
        fireEvent.keyDown(fresh, { key: 'Enter' });
        await waitFor(() => expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument());
        expect(mapsService.renameMap).not.toHaveBeenCalled();
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
    });
});