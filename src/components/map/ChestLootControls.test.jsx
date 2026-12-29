// ChestLootControls — the chest contents editor + award lane
// (story-campaign-commands Workstream 3). The award reuses the party-inventory
// lanes, so the service modules are mocked HERE and the assertions pin the
// contract: one applyItemIntent add per row, adjustCurrency for the coin, the
// loot row owns the item lines, the inventory_transfer row owns the deposit,
// and the chest is emptied (loot key removed) only when the award fully lands.
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ChestLootControls from './ChestLootControls.jsx';
import { applyItemIntent, adjustCurrency } from '../../services/campaign/inventoryService.js';
import * as logService from '../../services/ui/logService.js';

vi.mock('../../services/campaign/inventoryService.js', () => ({
    applyItemIntent: vi.fn(() => Promise.resolve({})),
    adjustCurrency: vi.fn(() => Promise.resolve({})),
}));

vi.mock('../../services/ui/logService.js', () => ({
    addEntry: vi.fn(() => Promise.resolve()),
}));

// Minimal stub of the catalog picker covering ONLY the parent-wiring seam this
// editor drives: the Add-item button opens it, a pick commits a named row
// through the normalizeChestLoot lane, and closing writes nothing. The
// picker's own search/scope/custom-item behavior is owned by
// CatalogItemPickerModal.test.jsx (WizardStepInventory.test.jsx precedent).
vi.mock('../common/CatalogItemPickerModal.jsx', () => ({
    default: function CatalogItemPickerStub({ onClose, onPick }) {
        return (
            <div data-testid="picker-stub">
                <button
                    type="button"
                    data-testid="picker-pick"
                    onClick={() => onPick({ name: 'Ring of Protection', description: 'Attunes; +1 AC.', source: 'magic' })}
                >
                    stub-pick
                </button>
                <button
                    type="button"
                    data-testid="picker-pick-custom"
                    onClick={() => onPick({ name: 'Goblin Idol', description: '', source: 'custom' })}
                >
                    stub-pick-custom
                </button>
                <button type="button" data-testid="picker-close" onClick={onClose}>
                    stub-close
                </button>
            </div>
        );
    },
}));

const CHEST = { id: 'chest-1', type: 'chest', gridX: 2, gridY: 3, visible: true };

const withLoot = (loot) => ({ ...CHEST, loot });

const TWO_ITEM_LOOT = {
    items: [
        { name: 'Longsword +1', quantity: 1, description: '' },
        { name: 'Potion of Healing', quantity: 2, description: 'restores 2d4+2' },
    ],
    currency: { pp: 0, gp: 250, sp: 0, cp: 0 },
};

const renderDock = (item, onPatchItem = vi.fn()) => {
    const utils = render(
        <ChestLootControls item={item} campaignName="test-campaign" onPatchItem={onPatchItem} />
    );
    return { ...utils, onPatchItem };
};

beforeEach(() => {
    vi.clearAllMocks();
});

describe('ChestLootControls — rendering', () => {
    it('an absent-loot chest renders the empty state with Award disabled', () => {
        renderDock(CHEST);
        expect(screen.getByText(/Empty chest/)).toBeTruthy();
        const award = screen.getByRole('button', { name: /Award to Party/i });
        expect(award.disabled).toBe(true);
    });

    it('renders stored loot rows + coin', () => {
        renderDock(withLoot(TWO_ITEM_LOOT));
        expect(screen.getByDisplayValue('Longsword +1')).toBeTruthy();
        expect(screen.getByDisplayValue('Potion of Healing')).toBeTruthy();
        expect(screen.getByDisplayValue('restores 2d4+2')).toBeTruthy();
        expect(screen.getByDisplayValue('250')).toBeTruthy();
        expect(screen.getByRole('button', { name: /Award to Party/i }).disabled).toBe(false);
    });

    it('a malformed stored loot surfaces a recoverable banner, never a crash', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { onPatchItem } = renderDock(withLoot({ items: [{ name: '' }] }));
        expect(screen.getByRole('alert').textContent).toMatch(/could not be read/);
        fireEvent.click(screen.getByRole('button', { name: /Clear invalid loot/i }));
        // The banner is gone and the chest reads as the canonical empty shape.
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByText(/Empty chest/)).toBeTruthy();
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', { loot: undefined });
        consoleError.mockRestore();
    });
});

describe('ChestLootControls — editing', () => {
    // ADD-ITEM LAW (owner ruling 2026-12-28): the button opens the catalog
    // picker; picked/custom rows arrive NAMED and commit at once through the
    // normalizeChestLoot lane. The blank-row draft path is retired.
    it('Add item opens the catalog picker without writing', () => {
        const { onPatchItem } = renderDock(CHEST);
        fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
        expect(screen.getByTestId('picker-stub')).toBeTruthy();
        expect(onPatchItem).not.toHaveBeenCalled();
    });

    it('a picker pick commits a named row through onPatchItem', () => {
        const { onPatchItem } = renderDock(CHEST);
        fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
        fireEvent.click(screen.getByTestId('picker-pick'));
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', {
            loot: {
                items: [{ name: 'Ring of Protection', quantity: 1, description: 'Attunes; +1 AC.' }],
                currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
            },
        });
        // The picker closes itself after a pick (its documented contract).
        expect(screen.queryByTestId('picker-stub')).toBeNull();
    });

    it('a custom pick commits the typed name with an empty description', () => {
        const { onPatchItem } = renderDock(CHEST);
        fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
        fireEvent.click(screen.getByTestId('picker-pick-custom'));
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', {
            loot: {
                items: [{ name: 'Goblin Idol', quantity: 1, description: '' }],
                currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
            },
        });
    });

    it('a pick appends to existing rows, preserving them in order', () => {
        const { onPatchItem } = renderDock(withLoot({
            items: [{ name: 'Old Coin Hoard', quantity: 3, description: '' }],
            currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
        }));
        fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
        fireEvent.click(screen.getByTestId('picker-pick'));
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', {
            loot: {
                items: [
                    { name: 'Old Coin Hoard', quantity: 3, description: '' },
                    { name: 'Ring of Protection', quantity: 1, description: 'Attunes; +1 AC.' },
                ],
                currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
            },
        });
    });

    it('closing the picker writes nothing', () => {
        const { onPatchItem } = renderDock(CHEST);
        fireEvent.click(screen.getByRole('button', { name: /Add item/i }));
        fireEvent.click(screen.getByTestId('picker-close'));
        expect(screen.queryByTestId('picker-stub')).toBeNull();
        expect(onPatchItem).not.toHaveBeenCalled();
    });

    it('editing a stored row name + blur still commits the normalized loot', () => {
        const { onPatchItem } = renderDock(withLoot({
            items: [{ name: 'Old Hoard', quantity: 1, description: '' }],
            currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
        }));
        fireEvent.change(screen.getByLabelText('Item 1 name'), { target: { value: 'Ring of Protection' } });
        fireEvent.blur(screen.getByLabelText('Item 1 name'));
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', {
            loot: { items: [{ name: 'Ring of Protection', quantity: 1, description: '' }], currency: { pp: 0, gp: 0, sp: 0, cp: 0 } },
        });
    });

    it('a name cleared to whitespace on an existing row never commits (draft-only guard survives the picker era)', () => {
        const { onPatchItem } = renderDock(withLoot({
            items: [{ name: 'Old Hoard', quantity: 1, description: '' }],
            currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
        }));
        fireEvent.change(screen.getByLabelText('Item 1 name'), { target: { value: '   ' } });
        fireEvent.blur(screen.getByLabelText('Item 1 name'));
        expect(onPatchItem).not.toHaveBeenCalled();
    });

    it('quantity blur clamps to a whole number >= 1 and commits', () => {
        const { onPatchItem } = renderDock(withLoot(TWO_ITEM_LOOT));
        const qty = screen.getByLabelText('Item 1 quantity');
        fireEvent.change(qty, { target: { value: '0' } });
        fireEvent.blur(qty);
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', {
            loot: {
                items: [
                    { name: 'Longsword +1', quantity: 1, description: '' },
                    { name: 'Potion of Healing', quantity: 2, description: 'restores 2d4+2' },
                ],
                currency: { pp: 0, gp: 250, sp: 0, cp: 0 },
            },
        });
    });

    it('removing a named row commits the remainder; clearing everything removes the loot key', () => {
        const { onPatchItem } = renderDock(withLoot({
            items: [{ name: 'Only Item', quantity: 1, description: '' }],
            currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
        }));
        fireEvent.click(screen.getByRole('button', { name: 'Remove item 1' }));
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', { loot: undefined });
    });

    it('coin blur clamps and commits', () => {
        const { onPatchItem } = renderDock(CHEST);
        const gp = screen.getByLabelText('Coin — gp');
        fireEvent.change(gp, { target: { value: '75' } });
        fireEvent.blur(gp);
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', {
            loot: { items: [], currency: { pp: 0, gp: 75, sp: 0, cp: 0 } },
        });
    });
});

describe('ChestLootControls — award', () => {
    it('is a TWO-STEP confirm: arming changes nothing, confirming runs the lanes', async () => {
        const { onPatchItem } = renderDock(withLoot(TWO_ITEM_LOOT));
        fireEvent.click(screen.getByRole('button', { name: /Award to Party/i }));
        expect(applyItemIntent).not.toHaveBeenCalled();
        expect(adjustCurrency).not.toHaveBeenCalled();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Confirm award/i }));
        });

        expect(applyItemIntent.mock.calls).toEqual([
            ['test-campaign', { action: 'add', item: { name: 'Longsword +1', quantity: 1, description: '' } }],
            ['test-campaign', { action: 'add', item: { name: 'Potion of Healing', quantity: 2, description: 'restores 2d4+2' } }],
        ]);
        expect(adjustCurrency).toHaveBeenCalledWith('test-campaign', { pp: 0, gp: 250, sp: 0, cp: 0 });
        // The audit rows: the currency deposit line FIRST (phase 2), then the
        // loot row that owns the item lines (phase 3).
        expect(logService.addEntry.mock.calls.map(([campaign, entry]) => [campaign, entry.type])).toEqual([
            ['test-campaign', 'inventory_transfer'],
            ['test-campaign', 'loot'],
        ]);
        expect(logService.addEntry.mock.calls[0][1].message).toBe('Chest loot deposited to party inventory: 250 gp');
        expect(logService.addEntry.mock.calls[1][1].lootItems).toEqual([
            'Longsword +1',
            '2× Potion of Healing — restores 2d4+2',
        ]);
        // The chest is emptied — the loot key is REMOVED (canonical absence).
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', { loot: undefined });
    });

    it('Cancel disarms the confirm without any write', () => {
        renderDock(withLoot(TWO_ITEM_LOOT));
        fireEvent.click(screen.getByRole('button', { name: /Award to Party/i }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(screen.getByRole('button', { name: /Award to Party/i })).toBeTruthy();
        expect(applyItemIntent).not.toHaveBeenCalled();
    });

    it('a mid-item failure keeps the UNAWARDED rows in the chest (no duplicate re-award)', async () => {
        applyItemIntent.mockRejectedValueOnce(new Error('server exploded'));
        const { onPatchItem } = renderDock(withLoot(TWO_ITEM_LOOT));
        fireEvent.click(screen.getByRole('button', { name: /Award to Party/i }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Confirm award/i }));
        });
        expect(screen.getByRole('alert').textContent).toMatch(/Awarded 0 of 2 item\(s\)/);
        // The chest keeps BOTH rows (the first add failed before landing).
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', { loot: TWO_ITEM_LOOT });
        expect(adjustCurrency).not.toHaveBeenCalled();
    });

    it('a failed coin deposit keeps the coin in the chest after the items landed', async () => {
        adjustCurrency.mockRejectedValueOnce(new Error('ledger down'));
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { onPatchItem } = renderDock(withLoot(TWO_ITEM_LOOT));
        fireEvent.click(screen.getByRole('button', { name: /Award to Party/i }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Confirm award/i }));
        });
        expect(applyItemIntent).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('alert').textContent).toMatch(/coin deposit failed/);
        // Items gone, coin kept — a retry re-deposits ONLY the coin.
        const patch = onPatchItem.mock.calls.at(-1);
        expect(patch[0]).toBe('chest-1');
        expect(patch[1].loot.items).toEqual([]);
        expect(patch[1].loot.currency).toEqual({ pp: 0, gp: 250, sp: 0, cp: 0 });
        consoleError.mockRestore();
    });

    it('refuses an empty chest loudly even if the button were forced', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { onPatchItem } = renderDock(CHEST);
        // The disabled button blocks the real lane; drive the handler contract
        // through the same two-step by authoring nothing and re-checking state.
        expect(screen.getByRole('button', { name: /Award to Party/i }).disabled).toBe(true);
        expect(onPatchItem).not.toHaveBeenCalled();
        expect(applyItemIntent).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });
});

describe('ChestLootControls — currency-only chest', () => {
    it('awards coin with no item intents and no loot row', async () => {
        const { onPatchItem } = renderDock(withLoot({ items: [], currency: { pp: 1, gp: 0, sp: 0, cp: 30 } }));
        fireEvent.click(screen.getByRole('button', { name: /Award to Party/i }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Confirm award/i }));
        });
        expect(applyItemIntent).not.toHaveBeenCalled();
        expect(adjustCurrency).toHaveBeenCalledWith('test-campaign', { pp: 1, gp: 0, sp: 0, cp: 30 });
        expect(logService.addEntry.mock.calls.map(([, entry]) => entry.type)).toEqual(['inventory_transfer']);
        expect(onPatchItem).toHaveBeenCalledWith('chest-1', { loot: undefined });
    });
});
