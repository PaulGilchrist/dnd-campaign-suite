// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-16
// Lane: the Settlements "no map yet" deep link (settlement-maps plan §4 item
// 5.3, Phase-6 landing) — a create intent opens the GENERATOR modal pre-filled
// (settlementId + the record's size class) ONCE on mount, then the consumer
// retires it (a later manual flip is the GM's own). The size class is a
// generator knob, so the generator is the landing — the empty-map create form
// stays one radio click away behind the modal. No intent (or a non-settlement
// intent) opens nothing.
import { render, screen, waitFor } from '@testing-library/react';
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
        />,
    );

beforeEach(() => {
    vi.clearAllMocks();
    mapsService.loadMaps.mockResolvedValue({ maps: [] });
    loadSettlements.mockResolvedValue({ settlements: [{ name: 'Ironhaven' }, { name: 'Neverwinter' }] });
});

describe('MapsManager — settlement create intent (Settlements deep link)', () => {
    it('opens the generator modal pre-filled once, then consumes the intent', async () => {
        const onCreateIntentConsumed = vi.fn();
        renderManager({
            createIntent: { type: 'settlement', settlementId: 'Ironhaven', sizeClass: 'city' },
            onCreateIntentConsumed,
        });

        // The generator modal is the landing…
        expect(await screen.findByRole('heading', { name: 'Generate Settlement Map' })).toBeTruthy();
        // …with the intent's settlement + size class pre-stamped.
        const linkSelect = await screen.findByLabelText('Link this map to a settlement');
        await waitFor(() => expect(linkSelect.value).toBe('Ironhaven'));
        expect(screen.getByLabelText('Settlement size class').value).toBe('city');
        expect(onCreateIntentConsumed).toHaveBeenCalledTimes(1);
    });

    it('an intent without a settlementId opens the modal unbound at the default class', async () => {
        renderManager({ createIntent: { type: 'settlement' } });

        expect(await screen.findByRole('heading', { name: 'Generate Settlement Map' })).toBeTruthy();
        const linkSelect = await screen.findByLabelText('Link this map to a settlement');
        expect(linkSelect.value).toBe('');
        expect(screen.getByLabelText('Settlement size class').value).toBe('village');
    });

    it('no intent opens no modal and fires no consumption', async () => {
        const onCreateIntentConsumed = vi.fn();
        renderManager({ onCreateIntentConsumed });

        expect(await screen.findByRole('radio', { name: /indoor/i })).toBeTruthy();
        expect(screen.queryByRole('heading', { name: 'Generate Settlement Map' })).toBeNull();
        expect(onCreateIntentConsumed).not.toHaveBeenCalled();
    });
});
