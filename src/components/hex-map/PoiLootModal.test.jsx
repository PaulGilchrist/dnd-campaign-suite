// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 19:56:50
// PoiLootModal — the outdoor loot editor door (story-campaign-commands WS3).
// Owned here: the dialog chrome (role=dialog, testid, label-or-id accessible
// name, close/Escape = plain close with zero writes) and the hand-off
// contract — the editor's commits ride onPatchItem(id, {loot}) through
// onApplyLoot(poiId, loot), including the post-award EMPTYING commit
// (loot: undefined). The editor's own editing /
// award-lane behavior is owned by ChestLootControls.test.jsx; this lane pins
// only that the modal drives it against a POI row and forwards every commit.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PoiLootModal from './PoiLootModal.jsx';
import { applyItemIntent } from '../../services/campaign/inventoryService.js';

vi.mock('../../services/campaign/inventoryService.js', () => ({
    applyItemIntent: vi.fn(() => Promise.resolve({})),
    adjustCurrency: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// Minimal picker stub — this lane owns ONLY the modal chrome + the commit
// hand-off contract; the picker's behavior is owned by its own test file
// (WizardStepInventory.test.jsx stub precedent).
vi.mock('../common/CatalogItemPickerModal.jsx', () => ({
    default: function CatalogItemPickerStub({ onClose, onPick }) {
        return (
            <div data-testid="picker-stub">
                <button
                    type="button"
                    data-testid="picker-pick"
                    onClick={() => onPick({ name: 'Cloak of the Brave', description: '', source: 'custom' })}
                >
                    stub-pick
                </button>
                <button type="button" data-testid="picker-close" onClick={onClose}>
                    stub-close
                </button>
            </div>
        );
    },
}));

const POI = {
    id: 'poi-ruins',
    type: 'ruins',
    col: 4,
    row: 6,
    label: 'Sunken Ruins',
    visible: true,
    loot: {
        items: [{ name: 'Ring of Protection', quantity: 1, description: '' }],
        currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
    },
};

const renderModal = (props = {}) => {
    const onClose = props.onClose || vi.fn();
    const onApplyLoot = props.onApplyLoot || vi.fn();
    const utils = render(
        <PoiLootModal
            campaignName="test-campaign"
            poi={POI}
            onClose={onClose}
            onApplyLoot={onApplyLoot}
            {...props}
        />
    );
    return { ...utils, onClose, onApplyLoot };
};

beforeEach(() => {
    vi.clearAllMocks();
});

describe('PoiLootModal — chrome', () => {
    it('renders the dialog with the POI label and the editor seeded from the stored loot', () => {
        renderModal();
        const dialog = screen.getByTestId('poi-loot-modal');
        expect(dialog).toBeInTheDocument();
        expect(dialog.getAttribute('aria-label')).toBe('Chest contents for Sunken Ruins');
        expect(screen.getByDisplayValue('Ring of Protection')).toBeInTheDocument();
    });

    it('a POI row without a label falls back to its id in the accessible name', () => {
        renderModal({ poi: { id: 'poi-17', type: 'ruins', col: 1, row: 2, visible: true } });
        expect(screen.getByTestId('poi-loot-modal').getAttribute('aria-label')).toBe('Chest contents for poi-17');
    });

    it('renders nothing when the POI row is gone (the door closes on a deleted POI)', () => {
        const { container } = render(<PoiLootModal campaignName="test-campaign" poi={null} onClose={vi.fn()} onApplyLoot={vi.fn()} />);
        expect(container.innerHTML).toBe('');
    });

    it('the close button and Escape are plain closes — no loot write fires', () => {
        const { onClose, onApplyLoot, unmount } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onApplyLoot).not.toHaveBeenCalled();
        unmount();

        const second = renderModal();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(second.onClose).toHaveBeenCalledTimes(1);
        expect(second.onApplyLoot).not.toHaveBeenCalled();
    });
});

describe('PoiLootModal — commit hand-off', () => {
    it('an editor commit forwards (poiId, loot) to onApplyLoot', () => {
        const { onApplyLoot } = renderModal();
        // The POI ships with one stored row; the picker adds the second.
        fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
        fireEvent.click(screen.getByTestId('picker-pick'));
        expect(onApplyLoot).toHaveBeenCalledTimes(1);
        const [poiId, loot] = onApplyLoot.mock.calls[0];
        expect(poiId).toBe('poi-ruins');
        expect(loot.items.map((row) => row.name)).toEqual(['Ring of Protection', 'Cloak of the Brave']);
    });

    it('a full award empties the POI row: the last commit carries loot: undefined', async () => {
        const { onApplyLoot } = renderModal();
        fireEvent.click(screen.getByRole('button', { name: /Award to Party/i }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Confirm award/i }));
        });
        expect(applyItemIntent).toHaveBeenCalledWith('test-campaign', {
            action: 'add',
            item: { name: 'Ring of Protection', quantity: 1, description: '' },
        });
        const last = onApplyLoot.mock.calls.at(-1);
        expect(last[0]).toBe('poi-ruins');
        expect(last[1]).toBeUndefined();
    });
});
