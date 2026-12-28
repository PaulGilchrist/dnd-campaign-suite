// Lane: EncounterPanel — the hex map's drag-source rail for saved encounters
// (encounter-map-bindings Phase 1). The panel is presentational chrome over
// the encounters list lane: the four faces (loading / failed / empty / rows),
// the drag payload contract (`encounter:<name>` — HexMap.handleDrop's
// encounter branch is the consumer), and the close door.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ loadEncounters: vi.fn() }));

vi.mock('../../services/encounters/encountersService.js', async () => {
    const actual = await vi.importActual('../../services/encounters/encountersService.js');
    return { ...actual, loadEncounters: (...args) => h.loadEncounters(...args) };
});

import EncounterPanel from './EncounterPanel.jsx';

function makeDataTransfer() {
    return { setData: vi.fn(), setDragImage: vi.fn() };
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('EncounterPanel — the four faces', () => {
    it('shows the loading face while the list is in flight', () => {
        h.loadEncounters.mockReturnValue(new Promise(() => {}));
        render(<EncounterPanel campaignName="test-campaign" open onClose={() => {}} />);
        expect(screen.getByTestId('encounter-panel-loading')).toBeTruthy();
        expect(h.loadEncounters).toHaveBeenCalledWith('test-campaign');
    });

    it('shows the honest empty state when no encounters are saved', async () => {
        h.loadEncounters.mockResolvedValue({ encounters: [] });
        render(<EncounterPanel campaignName="test-campaign" open onClose={() => {}} />);
        expect(await screen.findByTestId('encounter-panel-empty')).toBeTruthy();
        expect(screen.queryByTestId('encounter-panel-row')).toBeNull();
    });

    it('shows the failed face with the service copy (role=alert, never a silent blank)', async () => {
        h.loadEncounters.mockRejectedValue(new Error('Campaign not found'));
        render(<EncounterPanel campaignName="test-campaign" open onClose={() => {}} />);
        const error = await screen.findByTestId('encounter-panel-error');
        expect(error.textContent).toContain('Campaign not found');
        expect(error.getAttribute('role')).toBe('alert');
    });

    it('renders one row per saved encounter with the display-formatted name', async () => {
        h.loadEncounters.mockResolvedValue({
            encounters: [
                { name: 'goblin-ambush', savedAt: 'x' },
                { name: 'BeaconTest', savedAt: 'y' },
            ],
        });
        render(<EncounterPanel campaignName="test-campaign" open onClose={() => {}} />);
        const rows = await screen.findAllByTestId('encounter-panel-row');
        expect(rows).toHaveLength(2);
        expect(rows[0].textContent).toContain('Goblin Ambush');
        // formatEncounterName splits on '-' only — a camelCase name rides as-is.
        expect(rows[1].textContent).toContain('BeaconTest');
    });
});

describe('EncounterPanel — the drag contract', () => {
    it('a dragged row carries encounter:<name> in text/plain (the drop branch consumer)', async () => {
        h.loadEncounters.mockResolvedValue({ encounters: [{ name: 'goblin-ambush', savedAt: 'x' }] });
        render(<EncounterPanel campaignName="test-campaign" open onClose={() => {}} />);
        const row = await screen.findByTestId('encounter-panel-row');
        const dt = makeDataTransfer();
        fireEvent.dragStart(row, { dataTransfer: dt });
        expect(dt.setData).toHaveBeenCalledWith('text/plain', 'encounter:goblin-ambush');
        // The drag-ghost cleanup timer (allowlisted category) runs on REAL
        // timers — fake timers here would leak into every later test in the
        // file when a timeout suspends the awaiting finally block.
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
        expect(document.querySelector('.encounter-drag-ghost')).toBeNull();
    });
});

describe('EncounterPanel — the close door', () => {
    it('the close button routes to onClose', async () => {
        h.loadEncounters.mockResolvedValue({ encounters: [] });
        const onClose = vi.fn();
        render(<EncounterPanel campaignName="test-campaign" open onClose={onClose} />);
        await screen.findByTestId('encounter-panel-empty');
        fireEvent.click(screen.getByLabelText('Close encounters panel'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});

describe('EncounterPanel — the open gate (DeleteFromMapModal precedent)', () => {
    it('a closed panel mounts nothing and fetches nothing', () => {
        h.loadEncounters.mockResolvedValue({ encounters: [] });
        render(<EncounterPanel campaignName="test-campaign" open={false} onClose={() => {}} />);
        expect(screen.queryByTestId('encounter-panel')).toBeNull();
        expect(h.loadEncounters).not.toHaveBeenCalled();
    });
});
