// PartyInventory.custom-add-description.test.jsx — the stale-autofill trap on
// the picker's CUSTOM-add path (QA backlog 2026-12-30): pick a catalog item
// (description autofills), then custom-add a NON-matching name — the item used
// to save under the custom name WITH the other item's autofilled description
// attached (a mislabeled-content trap if later awarded). The new-draft custom-
// add now CLEARS the description (the new-draft lane is catalog-driven by
// design — autofill REPLACES there); the EDIT lane is UNCHANGED: a custom-add
// there is a rename and the documented no-clobber law keeps the authored
// description. The fresh-exact-pick autofill and the picker's own internals are
// owned by PartyInventory.catalog-picker.test.jsx — not duplicated here.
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

// On-disk shapes: equipment descriptions as string arrays, magic-item
// descriptions as HTML paragraphs. 'Flame' is a PARTIAL match for 'Flame
// Tongue' only — the exact repro name from the backlog bullet.
const EQUIPMENT = [
  {
    index: 'hempen-rope',
    name: 'Hempen Rope',
    equipment_category: 'Adventuring Gear',
    cost: { quantity: 1, unit: 'gp' },
    weight: 0.5,
    description: ['Made of hempen or silk.', 'Holds up to 20 lb.'],
  },
];

const MAGIC = [
  {
    index: 'flame_tongue',
    name: 'Flame Tongue',
    description: '<p>Weapon (any melee weapon), rare (requires attunement).</p><p>While holding this magic weapon, you can take a Bonus Action and use a command word to cause flames to flicker.</p>',
    rarity: 'rare',
    price: 0,
    requiresAttunement: true,
    type: 'Weapon (any melee weapon)',
  },
];

const FLAME_TONGUE_DESC = 'Weapon (any melee weapon), rare (requires attunement).\n\nWhile holding this magic weapon, you can take a Bonus Action and use a command word to cause flames to flicker.';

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

// The picker row whose name cell reads EXACTLY `name` (rows share one testid).
function pickerRowNamed(name) {
  return screen.getAllByTestId('catalog-picker-result')
    .find(row => row.querySelector('.catalog-picker-result-name').textContent === name);
}

// Repro legs 1+2 of the backlog scenario: autofill via a catalog pick, then
// reopen the picker and type the partial (non-matching) custom name.
async function autofillThenCustomQuery(query) {
  fireEvent.click(screen.getByRole('button', { name: /Add Item/ }));
  await screen.findByText('Add Item', { selector: '.ct-modal-header h3' });
  fireEvent.click(screen.getByTestId('pi-browse-catalog'));
  await screen.findAllByTestId('catalog-picker-result');
  fireEvent.click(pickerRowNamed('Flame Tongue'));
  await waitFor(() => expect(screen.getByLabelText('Description').value).toBe(FLAME_TONGUE_DESC));
  fireEvent.click(screen.getByTestId('pi-browse-catalog'));
  await screen.findAllByTestId('catalog-picker-result');
  fireEvent.change(screen.getByTestId('catalog-picker-search'), { target: { value: query } });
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

describe('PartyInventory custom-add — stale autofill description (new draft)', () => {
  it('a catalog autofill followed by a custom-add Enter CLEARS the stale description, and Save posts the cleared description', async () => {
    await renderReady();
    await autofillThenCustomQuery('Flame');
    // The partial match keeps the custom row open with the exact repro copy.
    const customRow = screen.getByTestId('catalog-picker-custom');
    expect(customRow.textContent).toContain('Add “Flame” as custom item');
    // Repro leg 2: Enter on the search box accepts the custom-add.
    fireEvent.keyDown(screen.getByTestId('catalog-picker-search'), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByTestId('catalog-picker-modal')).toBeNull());
    // Trap closed: the form shows the custom name with an EMPTY description —
    // Flame Tongue's autofill did not ride along under the custom name.
    expect(screen.getByLabelText(/Name/).value).toBe('Flame');
    expect(screen.getByLabelText('Description').value).toBe('');
    // Persisted honesty at the intent lane: Save posts exactly what the form showed.
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        action: 'add',
        item: expect.objectContaining({ name: 'Flame', description: '' }),
      }));
    });
  });

  it('the custom row BUTTON lane clears the stale description the same way', async () => {
    await renderReady();
    await autofillThenCustomQuery('Flame');
    fireEvent.click(screen.getByTestId('catalog-picker-custom'));
    await waitFor(() => expect(screen.queryByTestId('catalog-picker-modal')).toBeNull());
    expect(screen.getByLabelText(/Name/).value).toBe('Flame');
    expect(screen.getByLabelText('Description').value).toBe('');
  });

  it('the EDIT lane is UNCHANGED: a custom-add there is a rename and preserves the authored description', async () => {
    await renderReady({
      ...emptyInventory(),
      items: [{ id: 'i1', name: 'Flame Tongue', quantity: 1, description: 'authored note' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit "Flame Tongue"' }));
    await screen.findByText('Edit Flame Tongue', { selector: '.ct-modal-header h3' });
    fireEvent.click(screen.getByTestId('pi-browse-catalog'));
    await screen.findAllByTestId('catalog-picker-result');
    fireEvent.change(screen.getByTestId('catalog-picker-search'), { target: { value: 'Flame' } });
    fireEvent.keyDown(screen.getByTestId('catalog-picker-search'), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByTestId('catalog-picker-modal')).toBeNull());
    // No-clobber rename law: the name swaps, the authored description stays.
    expect(screen.getByLabelText(/Name/).value).toBe('Flame');
    expect(screen.getByLabelText('Description').value).toBe('authored note');
  });
});