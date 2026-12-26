// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// MapsManager delete-map LANE wiring (improve 2026-12-12): the row's Delete
// button opens the shared DeleteConfirmModal as a labelled "Delete Map" dialog
// naming the map, and confirming deletes through mapsService and unmounts it.
// The inherited dialog a11y tier (role/aria-modal/labelledby, initial focus,
// two-way Tab trap, Escape/backdrop dismiss) is OWNED by
// src/components/common/DeleteConfirmModal.test.jsx — rendering the shared
// component directly is the stronger probe for it. The open/cancel/backdrop and
// failed-delete faces are pinned by MapsManager.test.jsx ("Delete Flow").
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';

vi.mock('../../services/maps/mapsService.js', () => ({
    toKebabCase: (name) => name,
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    loadMapData: vi.fn(),
    updateMapDescription: vi.fn(),
}));

vi.mock('../common/Subscriber.jsx', () => ({
    default: () => null,
}));

vi.mock('./GenerateDungeonModal.jsx', () => ({ default: () => null }));
vi.mock('./GenerateTerrainModal.jsx', () => ({ default: () => null }));

import * as mapsService from '../../services/maps/mapsService.js';

const MAP = {
    fileName: 'dungeon-level-1.json',
    name: 'Dungeon Level 1',
    type: 'indoor',
    isActive: false,
};

describe('MapsManager Delete-map modal lane', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: [MAP] });
    });

    async function openDeleteModal() {
        render(<MapsManager campaignName="test-campaign" onOpenMap={vi.fn()} />);
        await waitFor(() => expect(screen.getByText(MAP.name)).toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: `Delete "${MAP.name}"` }));
        // The role+accessible-name query only resolves when MapsManager wires
        // the shared dialog's aria-labelledby to its "Delete Map" heading.
        return screen.getByRole('dialog', { name: 'Delete Map' });
    }

    it('opens the row delete as a labelled modal dialog naming the map', async () => {
        const dialog = await openDeleteModal();
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog).toHaveTextContent(MAP.name);
    });

    it('confirming deletes through mapsService and unmounts the dialog', async () => {
        await openDeleteModal();
        fireEvent.click(screen.getByRole('button', { name: /Yes, Delete Permanently/i }));
        await waitFor(() => {
            expect(mapsService.deleteMap).toHaveBeenCalledWith('test-campaign', MAP.fileName);
        });
        expect(screen.queryByRole('dialog', { name: 'Delete Map' })).not.toBeInTheDocument();
    });
});