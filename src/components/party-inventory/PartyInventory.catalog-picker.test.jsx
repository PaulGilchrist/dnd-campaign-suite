// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:02:46
// PartyInventory.catalog-picker.test.jsx — the catalog-picker lane (owner
// ask 2026-12-28): the item editor's "Browse catalog…" door opens the shared
// CatalogItemPickerModal over BOTH catalogs, and a pick lands through the
// ONE existing autofill lane (handleNameChange — extended with the magic
// fallback). Pinned here — the HOST WIRING; the picker's own internals are
// owned by CatalogItemPickerModal.test.jsx, which delegates these faces back
// to this file:
//   • the wiring seam: Browse → picker over both catalogs → pick → form
//     filled → Save posts the add intent (the magic pick end-to-end),
//   • the equipment joined-description AND the magic HTML-flattening idioms
//     landing through the one autofill lane,
//   • the custom/homebrew path (typed name, empty description),
//   • the existing-item rule: a pick NEVER clobbers an authored description,
//   • the stacking contract at the integration level: the picker's
//     stop-propagation keeps the host overlay's backdrop lane from eating a
//     result click, and Escape inside the picker closes ONLY the picker,
//   • the typeahead: magic-item suggestions carry their source tag, an exact
//     magic name (any case) autofills the flattened description, and a
//     no-match name — a magic-item SUBSTRING included — autofills nothing.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: (...args) => mockApplyItemIntent(...args),
  adjustCurrency: vi.fn(),
  transferInventory: vi.fn(),
}));

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

vi.mock('../../services/ui/logService.js', () => ({
  addEntry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/ui/dataLoader.js', () => ({
  loadEquipment: vi.fn(),
  loadMagicItems: vi.fn(),
}));

import * as dataLoader from '../../services/ui/dataLoader.js';

// On-disk shapes: equipment descriptions as string arrays (or absent),
// magic-item descriptions as HTML paragraphs.
const EQUIPMENT = [
  {
    index: 'hempen-rope',
    name: 'Hempen Rope',
    equipment_category: 'Adventuring Gear',
    cost: { quantity: 1, unit: 'gp' },
    weight: 0.5,
    description: ['Made of hempen or silk.', 'Holds up to 20 lb.'],
  },
  {
    index: 'longsword',
    name: 'Longsword',
    equipment_category: 'Weapons',
    cost: { quantity: 15, unit: 'gp' },
    weight: 2,
  },
];

const MAGIC = [
  {
    index: 'bag_of_holding',
    name: 'Bag of Holding',
    description: '<p>Contents never spill out.</p><p>Weighs 15 lb. when loaded.</p>',
    rarity: 'uncommon',
    price: 500,
    requiresAttunement: false,
    type: 'Wondrous Item',
  },
  {
    index: 'ring_of_protection',
    name: 'Ring of Protection',
    description: '<p>You gain a +1 bonus to AC and saving throws.</p>',
    rarity: 'rare',
    price: 4000,
    requiresAttunement: true,
    type: 'Ring',
  },
];

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [],
};

const emptyInventory = () => ({
  currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
  items: [],
});

async function renderReady(inventory = emptyInventory()) {
  mockLoadInventory.mockResolvedValue(inventory);
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

async function openAddItemModal() {
  fireEvent.click(screen.getByRole('button', { name: /Add Item/ }));
  await screen.findByText('Add Item', { selector: '.ct-modal-header h3' });
}

async function openPickerFromAddModal() {
  await openAddItemModal();
  fireEvent.click(screen.getByTestId('pi-browse-catalog'));
  await screen.findByTestId('catalog-picker-modal');
  await screen.findAllByTestId('catalog-picker-result');
}

// The picker row whose name cell reads EXACTLY `name` (rows share one testid).
function pickerRowNamed(name) {
  return screen.getAllByTestId('catalog-picker-result')
    .find(row => row.querySelector('.catalog-picker-result-name').textContent === name);
}

beforeEach(() => {
  vi.clearAllMocks();
  dataLoader.loadEquipment.mockResolvedValue(EQUIPMENT);
  dataLoader.loadMagicItems.mockResolvedValue(MAGIC);
  mockApplyItemIntent.mockImplementation(async (_c, intent) => ({
    currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
    items: intent.item ? [intent.item] : [],
  }));
});

describe('PartyInventory catalog picker — wiring', () => {
  it('the Browse catalog door opens the picker over BOTH catalogs and an equipment pick fills the form — the item modal SURVIVES the click', async () => {
    await renderReady();
    await openPickerFromAddModal();
    // 2 equipment + 2 magic fixture rows — both catalogs wired through.
    expect(screen.getAllByTestId('catalog-picker-result')).toHaveLength(4);
    fireEvent.click(pickerRowNamed('Hempen Rope'));
    // The stop-propagation law: the host overlay's backdrop lane must NOT eat
    // a result click — the item modal stays open with the pick applied.
    expect(screen.getByText('Add Item', { selector: '.ct-modal-header h3' })).toBeTruthy();
    expect(screen.getByLabelText(/Name/).value).toBe('Hempen Rope');
    await waitFor(() => expect(screen.getByLabelText('Description').value)
      .toBe('Made of hempen or silk.\n\nHolds up to 20 lb.'));
  });

  it('the custom path fills the typed name and leaves the description empty (homebrew)', async () => {
    await renderReady();
    await openPickerFromAddModal();
    fireEvent.change(screen.getByTestId('catalog-picker-search'), { target: { value: 'Goblin Idol' } });
    fireEvent.click(screen.getByTestId('catalog-picker-custom'));
    expect(screen.getByLabelText(/Name/).value).toBe('Goblin Idol');
    expect(screen.getByLabelText('Description').value).toBe('');
  });

  it('a pick never clobbers an existing item authored description', async () => {
    await renderReady({
      ...emptyInventory(),
      items: [{ id: 'i1', name: 'QA Widget', quantity: 1, description: 'authored note' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit "QA Widget"' }));
    await screen.findByText('Edit QA Widget', { selector: '.ct-modal-header h3' });
    fireEvent.click(screen.getByTestId('pi-browse-catalog'));
    await screen.findAllByTestId('catalog-picker-result');
    fireEvent.click(pickerRowNamed('Hempen Rope'));
    expect(screen.getByLabelText(/Name/).value).toBe('Hempen Rope');
    expect(screen.getByLabelText('Description').value).toBe('authored note');
  });

  it('a magic pick lands the FLATTENED description and Save posts it through the add intent', async () => {
    await renderReady();
    await openPickerFromAddModal();
    fireEvent.click(pickerRowNamed('Bag of Holding'));
    await waitFor(() => expect(screen.getByLabelText('Description').value)
      .toBe('Contents never spill out.\n\nWeighs 15 lb. when loaded.'));
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        action: 'add',
        item: expect.objectContaining({
          name: 'Bag of Holding',
          description: 'Contents never spill out.\n\nWeighs 15 lb. when loaded.',
        }),
      }));
    });
  });

  it('Escape inside the picker closes ONLY the picker — the item modal underneath survives', async () => {
    await renderReady();
    await openPickerFromAddModal();
    fireEvent.keyDown(screen.getByTestId('catalog-picker-search'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('catalog-picker-modal')).toBeNull());
    // The host modal (and its useModalDismiss window rescue lane) untouched.
    expect(screen.getByText('Add Item', { selector: '.ct-modal-header h3' })).toBeTruthy();
    expect(screen.getByLabelText(/Name/)).toBeTruthy();
  });
});

describe('PartyInventory typeahead — magic-item suggestions', () => {
  it('typing a partial name suggests magic items tagged with their source, and a suggestion autofills', async () => {
    await renderReady();
    await openAddItemModal();
    const nameInput = screen.getByLabelText(/Name/);
    fireEvent.focus(nameInput);
    fireEvent.change(nameInput, { target: { value: 'bag' } });
    // The suggestion is a button whose accessible name carries the item name;
    // the source tag is user-visible text inside the same button.
    const suggestion = await screen.findByRole('button', { name: /Bag of Holding/ });
    expect(suggestion.textContent).toContain('Magic item');
    fireEvent.mouseDown(suggestion);
    expect(nameInput.value).toBe('Bag of Holding');
    await waitFor(() => expect(screen.getByLabelText('Description').value)
      .toBe('Contents never spill out.\n\nWeighs 15 lb. when loaded.'));
  });

  it('typing an exact magic name (any case) autofills the flattened description — the handleNameChange magic fallback', async () => {
    await renderReady();
    await openAddItemModal();
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'ring of protection' } });
    await waitFor(() => expect(screen.getByLabelText('Description').value)
      .toBe('You gain a +1 bonus to AC and saving throws.'));
  });

  it('a name matching NEITHER catalog autofills nothing — a magic-item substring included (the no-fallback law, magic lane loaded)', async () => {
    await renderReady();
    await openAddItemModal();
    const nameInput = screen.getByLabelText(/Name/);
    fireEvent.focus(nameInput);
    // 'Bag' is a SUBSTRING of the loaded magic item 'Bag of Holding' — the
    // suggestion proves the magic catalog IS loaded and the name IS live, so
    // the empty description below is an honest no-match, not stale data.
    fireEvent.change(nameInput, { target: { value: 'Bag' } });
    await screen.findByRole('button', { name: /Bag of Holding/ });
    expect(screen.getByLabelText('Description').value).toBe('');
  });
});