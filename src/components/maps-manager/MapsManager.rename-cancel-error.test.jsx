// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// MapsManager.rename-cancel-error.test.jsx — regression for backlog
// 2026-11-12 RS: the error banner survived a rename CANCEL and only cleared
// on the next successful action — after a dup-rename error, pressing Escape
// left the stale "A map with that name already exists" hovering over an
// untouched row. The cancel branches (Escape, empty/whitespace blur) and a
// fresh handleStartRename now mirror the setError(null)-on-action pattern of
// the success lanes. Backlog 2026-11-26 armed the dup refusal (the banner is
// live behind the still-open input), so every close lane here starts from
// that armed-refusal state.
// Trimmed 2026-12-13 to the legs NO sibling pins: the async-banner cancel
// pins (same handleCancelRename mechanism as the dup-banner legs, with
// deferred/activate scaffolding) and the gate-regression legs (kebab refusal,
// same-name silent close) are covered by MapsManager.rename-refusal-keeps-open
// .test.jsx (:119-135, :176-199); the fix-in-place leg by its :159 sibling.
// Harness mirrors MapsManager.empty-kebab-gate.test.jsx.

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

describe('MapsManager — rename cancel clears the error banner', () => {
    let props;

    beforeEach(() => {
        vi.resetAllMocks();
        mapsService.loadMaps.mockResolvedValue({ maps: twoMaps() });
        mapsService.renameMap.mockResolvedValue({});
        mapsService.activateMap.mockResolvedValue({});
        props = { campaignName: 'test-campaign', onOpenMap: vi.fn() };
    });

    // Trigger the dup-rename refusal: rename Battle Arena to an existing
    // display name and commit with Enter. The gate branch sets the banner and
    // LEAVES the editor armed with the pending value (backlog 2026-11-26);
    // renameMap must never fire.
    const triggerDupError = async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));
        const input = screen.getByDisplayValue('Battle Arena');
        fireEvent.change(input, { target: { value: 'Test Map' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.getByText(DUP_COPY)).toBeInTheDocument());
        expect(mapsService.renameMap).not.toHaveBeenCalled();
        // The refusal is a KEEP-OPEN: the same input is still mounted, still
        // holding the rejected text.
        expect(screen.getByDisplayValue('Test Map')).toBeInTheDocument();
    };

    const mount = async () => {
        render(<MapsManager {...props} />);
        await waitFor(() => expect(screen.getByText('Battle Arena')).toBeInTheDocument());
    };

    it('dup refusal → Escape clears the live banner, closes the editor, zero writes', async () => {
        await mount();
        await triggerDupError();

        fireEvent.keyDown(screen.getByDisplayValue('Test Map'), { key: 'Escape' });
        expect(screen.queryByText(DUP_COPY)).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument();
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });

    it('dup refusal → whitespace blur clears the live banner, closes the editor, zero writes', async () => {
        await mount();
        await triggerDupError();

        const input = screen.getByDisplayValue('Test Map');
        fireEvent.change(input, { target: { value: '   ' } });
        fireEvent.blur(input);

        expect(screen.queryByText(DUP_COPY)).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument();
        expect(screen.getByText('Battle Arena')).toBeInTheDocument();
        expect(mapsService.renameMap).not.toHaveBeenCalled();
    });

    it('a banner left live by a CLOSED rejected commit does not bleed into a fresh arm', async () => {
        // The rejected-server commit is the one lane that still closes with the
        // banner set — handleStartRename's setError(null) must clear it the
        // moment the next rename opens (backlog 2026-11-12 RS). The banner +
        // editor-close half is pinned by MapsManager.test.jsx's Rename Flow.
        mapsService.renameMap.mockRejectedValue(new Error('rename failed'));
        await mount();
        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));
        const first = screen.getByDisplayValue('Battle Arena');
        fireEvent.change(first, { target: { value: 'Renamed Arena' } });
        fireEvent.keyDown(first, { key: 'Enter' });
        await waitFor(() => expect(screen.getByText('rename failed')).toBeInTheDocument());
        expect(screen.queryByPlaceholderText('Rename to…')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Rename "Battle Arena"' }));
        expect(screen.queryByText('rename failed')).not.toBeInTheDocument();
        expect(screen.getByPlaceholderText('Rename to…')).toHaveValue('Battle Arena');
    });
});
