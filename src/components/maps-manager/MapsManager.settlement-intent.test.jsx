// @maintained-by-ai 2026-12-16
// Lane: the Settlements "no map yet" deep link (settlement-maps plan §4 item
// 5.3) — a create intent arms the settlement type + the 1:1 link dropdown
// ONCE on mount, then the consumer retires it (a later manual flip is the
// GM's own). No intent (or a non-settlement intent) leaves the default
// indoor face untouched.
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
    it('arms the settlement type + the pre-stamped link once, then consumes the intent', async () => {
        const onCreateIntentConsumed = vi.fn();
        renderManager({
            createIntent: { type: 'settlement', settlementId: 'Ironhaven' },
            onCreateIntentConsumed,
        });

        // The settlement choices are live without any radio click…
        expect(await screen.findByLabelText('Settlement board scale — feet per cell')).toBeTruthy();
        // …and the 1:1 dropdown carries the intent's settlement pre-stamped.
        const linkSelect = await screen.findByLabelText('Link this map to a settlement');
        await waitFor(() => expect(linkSelect.value).toBe('Ironhaven'));
        expect(onCreateIntentConsumed).toHaveBeenCalledTimes(1);
    });

    it('an intent without a settlementId arms the type but leaves the link unbound', async () => {
        renderManager({ createIntent: { type: 'settlement' } });

        expect(await screen.findByLabelText('Settlement board scale — feet per cell')).toBeTruthy();
        const linkSelect = await screen.findByLabelText('Link this map to a settlement');
        expect(linkSelect.value).toBe('');
    });

    it('no intent keeps the default indoor face and fires no consumption', async () => {
        const onCreateIntentConsumed = vi.fn();
        renderManager({ onCreateIntentConsumed });

        expect(await screen.findByRole('radio', { name: /indoor/i })).toBeTruthy();
        expect(screen.queryByLabelText('Settlement board scale — feet per cell')).toBeNull();
        expect(onCreateIntentConsumed).not.toHaveBeenCalled();
    });
});
