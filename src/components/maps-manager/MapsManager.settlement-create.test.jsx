// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// Lane: MapsManager settlement create face (settlement-maps plan §3.4 seam 8/10)
// — the THIRD type radio, the per-doc board scale + board size + the OPTIONAL
// settlement dropdown (GM lane only), the createMap payload law, the generator
// button + modal door (Phase 6 — the settlement type carries its generator)
// and the list-row Settlement badge.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import MapsManager from './MapsManager.jsx';
import * as mapsService from '../../services/maps/mapsService.js';
import { loadSettlements } from '../../services/campaign/settlementsService.js';

vi.mock('../../services/maps/mapsService.js', () => ({
    toKebabCase: (name) => name.toLowerCase().replace(/\s+/g, '-'),
    loadMaps: vi.fn(),
    createMap: vi.fn(),
    deleteMap: vi.fn(),
    renameMap: vi.fn(),
    activateMap: vi.fn(),
    deactivateMap: vi.fn(),
    loadMapData: vi.fn(),
    updateMapDescription: vi.fn(),
}));

vi.mock('../../services/campaign/settlementsService.js', () => ({
    loadSettlements: vi.fn(),
}));

vi.mock('../common/Subscriber.jsx', () => ({ default: () => null }));

const CAMPAIGN = 'test-campaign';

const renderManager = (props = {}) =>
    render(
        <MapsManager
            campaignName={CAMPAIGN}
            onOpenMap={vi.fn()}
            onMapDeleted={vi.fn()}
            isLocalhost
            {...props}
        />
    );

beforeEach(() => {
    vi.clearAllMocks();
    mapsService.loadMaps.mockResolvedValue({ maps: [] });
    mapsService.createMap.mockResolvedValue({ name: 'Phandalin', alreadyExists: false });
    loadSettlements.mockResolvedValue({ settlements: [{ name: 'Ironhaven' }, { name: 'Neverwinter' }] });
});

describe('MapsManager — settlement type selection', () => {
    it('offers the third type radio and reveals the settlement create choices', async () => {
        renderManager();

        const settlementRadio = screen.getByRole('radio', { name: /settlement/i });
        fireEvent.click(settlementRadio);

        expect(await screen.findByLabelText('Settlement board scale — feet per cell')).toBeTruthy();
        expect(screen.getByLabelText('Settlement board size — cells per side')).toBeTruthy();
        // The settlement dropdown rides the GM-only lane and lists the
        // campaign's settlements behind the "None" (unbound) option.
        const linkSelect = await screen.findByLabelText('Link this map to a settlement');
        expect(within(linkSelect).getByRole('option', { name: 'None' })).toBeTruthy();
        expect(within(linkSelect).getByRole('option', { name: 'Ironhaven' })).toBeTruthy();
        expect(within(linkSelect).getByRole('option', { name: 'Neverwinter' })).toBeTruthy();
    });

    it('defaults the scale to 10 ft/cell and the board to 60 cells (owner rulings)', async () => {
        renderManager();
        fireEvent.click(screen.getByRole('radio', { name: /settlement/i }));

        const scale = await screen.findByLabelText('Settlement board scale — feet per cell');
        expect(scale.value).toBe('10');
        expect(screen.getByLabelText('Settlement board size — cells per side').value).toBe('60');
    });

    it('never fetches the settlements lane on a visitor tab (the dropdown is GM-only)', async () => {
        renderManager({ isLocalhost: false });
        fireEvent.click(screen.getByRole('radio', { name: /settlement/i }));

        // The scale/board choices still render…
        expect(await screen.findByLabelText('Settlement board scale — feet per cell')).toBeTruthy();
        // …but the settlements lane is never consulted and the dropdown absent.
        expect(screen.queryByLabelText('Link this map to a settlement')).toBeNull();
        expect(loadSettlements).not.toHaveBeenCalled();
    });

    it('the settlement type carries its generator button and opens the generator modal (Phase 6)', async () => {
        renderManager();

        expect(screen.getByRole('button', { name: 'Generate Dungeon' })).toBeTruthy();
        fireEvent.click(screen.getByRole('radio', { name: /settlement/i }));
        const generatorButton = screen.getByRole('button', { name: 'Generate Settlement' });
        fireEvent.click(generatorButton);
        expect(await screen.findByRole('heading', { name: 'Generate Settlement Map' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.queryByRole('heading', { name: 'Generate Settlement Map' })).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: /indoor/i }));
        expect(screen.getByRole('button', { name: 'Generate Dungeon' })).toBeTruthy();
    });
});

describe('MapsManager — settlement create payload', () => {
    it('posts type settlement with the chosen scale, board and settlement link', async () => {
        renderManager();
        fireEvent.click(screen.getByRole('radio', { name: /settlement/i }));

        const scale = await screen.findByLabelText('Settlement board scale — feet per cell');
        fireEvent.change(scale, { target: { value: '15' } });
        fireEvent.change(screen.getByLabelText('Settlement board size — cells per side'), { target: { value: '40' } });
        fireEvent.change(screen.getByLabelText('Link this map to a settlement'), { target: { value: 'Ironhaven' } });
        fireEvent.change(screen.getByPlaceholderText('New map name...'), { target: { value: 'Phandalin' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Map' }));

        await waitFor(() => expect(mapsService.createMap).toHaveBeenCalled());
        expect(mapsService.createMap).toHaveBeenCalledWith(CAMPAIGN, 'Phandalin', {
            type: 'settlement',
            feetPerCell: 15,
            gridSize: 40,
            settlementId: 'Ironhaven',
        });
    });

    it('omits settlementId entirely when the dropdown stays on "None" (the unbound shape is ABSENCE)', async () => {
        renderManager();
        fireEvent.click(screen.getByRole('radio', { name: /settlement/i }));
        await screen.findByLabelText('Link this map to a settlement');
        fireEvent.change(screen.getByPlaceholderText('New map name...'), { target: { value: 'Unbound Town' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create Map' }));

        await waitFor(() => expect(mapsService.createMap).toHaveBeenCalled());
        const options = mapsService.createMap.mock.calls[0][2];
        expect(options).toMatchObject({ type: 'settlement', feetPerCell: 10, gridSize: 60 });
        expect('settlementId' in options).toBe(false);
    });
});

describe('MapsManager — settlement list badge', () => {
    it('badges a settlement row "Settlement" with the type class', async () => {
        mapsService.loadMaps.mockResolvedValue({
            maps: [{
                fileName: 'phandalin.json', name: 'Phandalin', type: 'settlement',
                settlementId: 'Ironhaven', isActive: false,
            }],
        });
        renderManager();

        // The radio label also reads "Settlement", so the badge is keyed by
        // its aria-label (unique to the row badge).
        const badge = await screen.findByLabelText('Map type: Settlement');
        expect(badge.textContent).toBe('Settlement');
        expect(badge.className).toContain('map-type-badge');
        expect(badge.className).toContain('settlement');
    });
});
