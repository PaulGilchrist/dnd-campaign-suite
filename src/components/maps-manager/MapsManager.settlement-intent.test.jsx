// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 02:26:14
// Lane: the Settlements "no map yet" deep link (settlement-maps plan §4 item
// 5.3, Phase-6 landing) — a create intent opens the GENERATOR modal pre-filled
// (settlementId + the record's size class) ONCE on mount, then the consumer
// retires it (a later manual flip is the GM's own). The size class is a
// generator knob, so the generator is the landing — the empty-map create form
// stays one radio click away behind the modal. No intent (or a non-settlement
// intent) opens nothing.
// Consolidated 2026-12-27: the pre-filled and unbound-intent tests shared one
// render+find path and merged into a single parameterized pair — the unbound
// row PINS the dock's `|| ''` / `|| 'village'` defaults (a pinned intentional
// contract, NOT a Class A fallback).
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
    it.each([
        // [label, createIntent, expected settlement link, expected size class]
        ['a stamped intent (Ironhaven / city)',
            { type: 'settlement', settlementId: 'Ironhaven', sizeClass: 'city' }, 'Ironhaven', 'city'],
        // PINNED INTENTIONAL CONTRACT — NOT a silent fallback: the dock's
        // `intent?.settlementId || ''` / `intent?.sizeClass || 'village'`
        // defaults (SettlementGenModalDock, MapsManager.jsx). An unbound intent
        // must land unbound at the default class. Do not delete this row.
        ['an unbound intent (pinned defaults: unbound / village)',
            { type: 'settlement' }, '', 'village'],
    ])('opens the generator modal pre-filled once and consumes the intent: %s',
        async (_label, createIntent, expectedSettlement, expectedClass) => {
            const onCreateIntentConsumed = vi.fn();
            renderManager({ createIntent, onCreateIntentConsumed });

            // The generator modal is the landing…
            expect(await screen.findByRole('heading', { name: 'Generate Settlement Map' })).toBeTruthy();
            // …with the intent's settlement + size class stamped (or the
            // pinned defaults for an unbound intent).
            const linkSelect = await screen.findByLabelText('Link this map to a settlement');
            await waitFor(() => expect(linkSelect.value).toBe(expectedSettlement));
            expect(screen.getByLabelText('Settlement size class').value).toBe(expectedClass);
            // The intent is retired ONCE — a later manual flip is the GM's own.
            expect(onCreateIntentConsumed).toHaveBeenCalledTimes(1);
        });

    it('no intent opens no modal and fires no consumption', async () => {
        const onCreateIntentConsumed = vi.fn();
        renderManager({ onCreateIntentConsumed });

        expect(await screen.findByRole('radio', { name: /indoor/i })).toBeTruthy();
        expect(screen.queryByRole('heading', { name: 'Generate Settlement Map' })).toBeNull();
        expect(onCreateIntentConsumed).not.toHaveBeenCalled();
    });
});
