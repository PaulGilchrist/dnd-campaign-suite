// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// MapsManager.empty-kebab-gate.test.jsx — regression for
// bug-map-name-empty-kebab-undeletable-dotfile (client half): a name whose
// kebab file handle is empty must inline-reject BEFORE hitting the server,
// and a kebab-collision duplicate (server 400 resolved as {alreadyExists:
// true, error}) must surface the server message instead of silently
// vanishing. Scope notes: the RENAME-side gate lives in
// MapsManager.rename-refusal-keeps-open / .rename-cancel-error (stronger:
// Enter+Confirm lanes, editor stays armed with the pending text); the
// create happy path (createMap args, input cleared) lives in
// MapsManager.test.jsx — which mocks toKebabCase as identity, so the gate
// itself is only reachable HERE, with toKebabCase REAL (spread of
// importActual): the gate predicate is exactly what shipped for storage
// keys. Harness mirrors MapsManager.rename-refusal-keeps-open.test.jsx.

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

describe('MapsManager — empty-kebab create gate', () => {
    let props;

    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: [] });
        mapsService.createMap.mockResolvedValue({});
        props = { campaignName: 'test-campaign', onOpenMap: vi.fn() };
    });

    const createInput = () => screen.getByPlaceholderText('New map name...');

    it('inline-rejects an empty-kebab name with the gate copy and never calls createMap', async () => {
        render(<MapsManager {...props} />);
        fireEvent.change(createInput(), { target: { value: '!!!' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Map' }));

        await waitFor(() => {
            expect(screen.getByText('Map name must contain letters or numbers')).toBeInTheDocument();
        });
        expect(mapsService.createMap).not.toHaveBeenCalled();
        // The refused name is NOT swallowed — it stays in the input for an
        // in-place fix (mirrors the rename refused-edit idiom).
        expect(createInput()).toHaveValue('!!!');
    });

    it('surfaces the server duplicate message when a kebab-collision create resolves alreadyExists', async () => {
        // 'Café' already lives at caf.json; creating 'Caf' passes the
        // display-name dup-check and the empty-kebab gate but collides on the
        // server — the swallowed 400 must surface, not evaporate. This leg
        // also proves the REAL gate lets a valid name through to createMap.
        mapsService.loadMaps.mockResolvedValue({ maps: [makeMap({ name: 'Café', fileName: 'caf.json' })] });
        mapsService.createMap.mockResolvedValue({
            name: 'Caf',
            fileName: 'caf.json',
            alreadyExists: true,
            error: 'A map with that name already exists',
        });
        render(<MapsManager {...props} />);
        await waitFor(() => expect(screen.getByText('Café')).toBeInTheDocument());

        fireEvent.change(createInput(), { target: { value: 'Caf' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Map' }));

        await waitFor(() => {
            expect(screen.getByText('A map with that name already exists')).toBeInTheDocument();
        });
        // The typed name is NOT silently evaporated — input keeps it for editing.
        expect(createInput()).toHaveValue('Caf');
    });
});