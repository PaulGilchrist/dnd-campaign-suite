// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:14:40
// Core-view smoke tests for PartyInventory. This file owns: the item table's
// NAME-SORT law (the fixture arrives deliberately unsorted), the From Players
// backpack list + the ×1 DEFAULT move-amount arm (entry without itemMeta), the
// EQUIPMENT arm of the name typeahead (source tag + pick → name → autofill
// end-to-end), and item-table SSE repaints.
// Lane laws live in the sibling suites and are NOT duplicated here: currency
// totals/chips (currency-move-amount purseByLabel — all four chips by label),
// itemMeta→move-amount (row-labels, Move 2 ×), the present-count arm
// (move-confirmation), the magic typeahead arm (catalog-picker), description
// autofill (equipment-autofill), currency chips/debounce (chip-delta-lane,
// currency-debounce, rapid-currency), move/give confirms (move-confirmation,
// give-confirmation), add/edit/delete intents + reconcile (item-intent-lane,
// delete-item-log, failed-save-reconcile, stale-save-banner), read-only view
// (localhost-readonly), modal background (modal-background), player purse
// (player-currency).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();
const mockAdjustCurrency = vi.fn();
const mockTransferInventory = vi.fn();
let sseHandler = null;

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: (...args) => mockApplyItemIntent(...args),
  adjustCurrency: (...args) => mockAdjustCurrency(...args),
  transferInventory: (...args) => mockTransferInventory(...args),
}));

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (_campaign, handler) => {
    sseHandler = handler;
    return () => { sseHandler = null; };
  },
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn().mockResolvedValue([
    { index: 'rope-hempen', name: 'Rope, Hempen', equipment_category: 'Adventuring Gear', description: ['50 feet of hempen rope.'] },
    { index: 'torch', name: 'Torch', equipment_category: 'Adventuring Gear', description: ['Burns for 1 hour.'] },
  ]),
  loadMagicItems: vi.fn().mockResolvedValue([]),
}));

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [
    {
      name: 'War Cleric',
      inventory: {
        backpack: ["Thieves' Tools", 'Rope, Hempen'],
        equipped: ['Mace'],
        gold: 10,
        magicItems: [],
        itemMeta: { 'Rope, Hempen': { quantity: 3, description: '50 ft' } },
      },
    },
  ],
};

// Server shape: items arrive deliberately UNsorted (Torch before Antitoxin) so
// the view's name sort is observable.
const baseInventory = () => ({
  currency: { pp: 1, gp: 50, sp: 20, cp: 0 },
  items: [
    { id: 'i2', name: 'Torch', quantity: 5, description: '' },
    { id: 'i1', name: 'Antitoxin', quantity: 1, description: 'venom' },
  ],
});

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
  mockApplyItemIntent.mockReset().mockResolvedValue(baseInventory());
  mockAdjustCurrency.mockReset().mockResolvedValue(baseInventory());
  mockTransferInventory.mockReset().mockResolvedValue({ inventory: baseInventory() });
  sseHandler = null;
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

describe('PartyInventory', () => {
  it('renders the item table sorted by name regardless of the server order', async () => {
    await renderReady();
    const rows = screen.getAllByRole('row');
    const itemNames = rows.slice(1).map(r => r.cells[0].textContent.trim());
    // The fixture arrives deliberately unsorted (Torch before Antitoxin) — only
    // the view's name sort can produce this order.
    expect(itemNames).toEqual(['Antitoxin', 'Torch']);
  });

  it('lists the selected player backpack; an entry without itemMeta defaults to a ×1 move amount', async () => {
    await renderReady();
    fireEvent.change(screen.getByLabelText('Choose player'), { target: { value: 'War Cleric' } });
    await screen.findByText("Thieves' Tools");
    await screen.findByText('Rope, Hempen');
    // Quantity is PER ENTRY: the meta'd Rope keeps its itemMeta amount (that
    // law is pinned in row-labels — Move 2 ×), and the entry with NO itemMeta
    // defaults to 1 — the meta quantity never leaks across rows.
    expect(screen.getByRole('button', {
      name: "Move 1 × Thieves' Tools from War Cleric to party inventory", exact: true,
    })).toBeInTheDocument();
  });

  it('offers equipment suggestions while typing a new item name and fills its description', async () => {
    await renderReady();
    fireEvent.click(screen.getByRole('button', { name: /Add Item/ }));
    const nameInput = screen.getByLabelText(/Name/);
    fireEvent.focus(nameInput);
    fireEvent.change(nameInput, { target: { value: 'Rope' } });
    // The EQUIPMENT arm of the shared suggestion list (the magic arm and its
    // source tag are pinned in catalog-picker): the row carries its own tag…
    const suggestion = await screen.findByRole('button', { name: /Rope, Hempen/ });
    expect(suggestion.textContent).toContain('Equipment');
    // …picking it fills the name…
    fireEvent.mouseDown(suggestion);
    expect(nameInput.value).toBe('Rope, Hempen');
    // …and lands the one autofill lane end-to-end (the lane's own law, against
    // the real disk catalog, is owned by equipment-autofill).
    const desc = screen.getByLabelText('Description');
    await waitFor(() => expect(desc.value).toContain('hempen rope'));
  });

  it('live-updates the item table from SSE inventory events', async () => {
    await renderReady();
    const next = baseInventory();
    next.items = next.items.filter(i => i.name !== 'Antitoxin');
    next.items.push({ id: 'i3', name: 'Ziggurat Map', quantity: 1, description: '' });
    await act(async () => {
      sseHandler({ key: 'inventory-test-campaign', data: next });
    });
    // Additions and removals from another window's write both repaint here.
    await screen.findByText('Ziggurat Map');
    expect(screen.queryByText('Antitoxin')).not.toBeInTheDocument();
  });
});
