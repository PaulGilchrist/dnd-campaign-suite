// PartyInventory.typeahead-exact-match.test.jsx — the exact-match affordance
// on the item editor's name typeahead (QA backlog 2026-12-30): the Browse
// picker keeps its exact-match result row visible, but the typeahead EXCLUDED
// exact matches from its suggestion list — typing an exact catalog name
// ("Flame Tongue") rendered ZERO rows, hiding that the typed name IS a
// catalog row. The exact match is now pinned as the FIRST tagged suggestion
// row (equipment before magic, mirroring handleNameChange's autofill
// priority); the partial pass keeps its `!== query` exclusion, so the row
// renders exactly once and partial typing is unchanged. Pinned here:
//   • exact query (any case, both catalogs) → one visible tagged row, never
//     zero rows and never a duplicate/partial+exact double row,
//   • the row's pick is byte-identical to the Browse picker path (the ONE
//     handleNameChange autofill lane fills the flattened description),
//   • partial suggestions still source-tagged and capped at 8 (exact pinned
//     first even when partials overflow the cap),
//   • the picker lane is unaffected (exact result row visible, custom row
//     hidden at an exact query).
// The picker's own internals and the custom-add description laws are owned by
// CatalogItemPickerModal.test.jsx / PartyInventory.custom-add-description.test.jsx.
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
    index: 'flame_tongue',
    name: 'Flame Tongue',
    description: '<p>Weapon (any melee weapon), rare (requires attunement).</p><p>While holding this magic weapon, you can take a Bonus Action and use a command word to cause flames to flicker.</p>',
    rarity: 'rare',
    price: 0,
    requiresAttunement: true,
    type: 'Weapon (any melee weapon)',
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

const FLAME_TONGUE_DESC = 'Weapon (any melee weapon), rare (requires attunement).\n\nWhile holding this magic weapon, you can take a Bonus Action and use a command word to cause flames to flicker.';
const HEMPEN_ROPE_DESC = 'Made of hempen or silk.\n\nHolds up to 20 lb.';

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

// The picker row whose name cell reads EXACTLY `name` (rows share one testid).
function pickerRowNamed(name) {
  return screen.getAllByTestId('catalog-picker-result')
    .find(row => row.querySelector('.catalog-picker-result-name').textContent === name);
}

// Rows of the typeahead list, scoped to .pi-suggestions (the page carries
// other lists — .pi-player-items when characters are present).
function suggestionRows() {
  const list = document.querySelector('.pi-suggestions');
  return list ? [...list.querySelectorAll('li button')] : [];
}

// Open the Add modal and type `name` into the focused name field.
async function typeInName(name) {
  await openAddItemModal();
  const nameInput = screen.getByLabelText(/Name/);
  fireEvent.focus(nameInput);
  fireEvent.change(nameInput, { target: { value: name } });
  return nameInput;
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

describe('PartyInventory typeahead — exact-match affordance', () => {
  it('an exact magic name (any case) shows ONE tagged row — never zero rows, never a duplicate', async () => {
    await renderReady();
    await typeInName('Flame Tongue');
    // The suggestion area is NON-EMPTY at the exact query, with the source tag.
    const rows = suggestionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Flame Tongue');
    expect(rows[0].querySelector('.pi-suggestion-source').textContent).toBe('Magic item');
    // Exactly-once law: no partial+exact double row for the same name.
    expect(suggestionRows().filter(row => row.textContent.startsWith('Flame Tongue'))).toHaveLength(1);

    // The case variant renders the same single row (query is lowercased).
    fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'flame tongue' } });
    const variantRows = suggestionRows();
    expect(variantRows).toHaveLength(1);
    expect(variantRows[0].textContent).toContain('Flame Tongue');
  });

  it('an exact equipment name shows its Equipment-tagged row (equipment before magic on a shared name)', async () => {
    await renderReady();
    const nameInput = await typeInName('Hempen Rope');
    const rows = suggestionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Hempen Rope');
    expect(rows[0].querySelector('.pi-suggestion-source').textContent).toBe('Equipment');
    // The equipment branch of the pick contract: the row fills the name and
    // the ONE autofill lane joins the description array.
    fireEvent.mouseDown(rows[0]);
    expect(nameInput.value).toBe('Hempen Rope');
    await waitFor(() => expect(screen.getByLabelText('Description').value).toBe(HEMPEN_ROPE_DESC));
  });

  it('the exact-match row pick is byte-identical to the Browse picker path', async () => {
    await renderReady();
    // Path A — Browse picker pick (the parity reference).
    await openAddItemModal();
    fireEvent.click(screen.getByTestId('pi-browse-catalog'));
    await screen.findAllByTestId('catalog-picker-result');
    fireEvent.click(pickerRowNamed('Flame Tongue'));
    await waitFor(() => expect(screen.getByLabelText('Description').value).toBe(FLAME_TONGUE_DESC));
    const pickerDesc = screen.getByLabelText('Description').value;
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    // Path B — type the exact name, click the pinned typeahead row.
    const nameInput = await typeInName('Flame Tongue');
    const row = await screen.findByRole('button', { name: /Flame Tongue/ });
    fireEvent.mouseDown(row);
    expect(nameInput.value).toBe('Flame Tongue');
    await waitFor(() => expect(screen.getByLabelText('Description').value).toBe(FLAME_TONGUE_DESC));
    // Byte-identity at the ONE autofill lane both paths ride.
    expect(screen.getByLabelText('Description').value).toBe(pickerDesc);
  });

  it('partial typing is unchanged: the suggestion stays source-tagged', async () => {
    await renderReady();
    await typeInName('Flame');
    const rows = suggestionRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Flame Tongue');
    expect(rows[0].querySelector('.pi-suggestion-source').textContent).toBe('Magic item');
  });

  it('the cap holds at 8 with the exact row pinned first when partials overflow', async () => {
    // 10 equipment + 10 magic partials of "rope" PLUS an exact "Rope" magic
    // row: the exact row pins FIRST and the merged list still slices to 8.
    dataLoader.loadEquipment.mockResolvedValue(
      Array.from({ length: 10 }, (_, i) => ({ index: `rope-eq-${i}`, name: `Hempen Rope ${i + 1}` })),
    );
    dataLoader.loadMagicItems.mockResolvedValue([
      { index: 'rope', name: 'Rope' },
      ...Array.from({ length: 10 }, (_, i) => ({ index: `rope-magic-${i}`, name: `Rope of ${i + 1}` })),
    ]);
    await renderReady();
    await typeInName('rope');
    const rows = suggestionRows();
    expect(rows).toHaveLength(8);
    expect(rows[0].textContent).toContain('Rope');
    expect(rows[0].querySelector('.pi-suggestion-source').textContent).toBe('Magic item');
    // Exactly-once law under the cap: the exact name appears in one row only.
    expect(rows.filter(row => row.querySelector('.pi-suggestion-source') && row.textContent.startsWith('RopeMagic item'))).toHaveLength(1);
  });

  it('the picker lane is unaffected: exact query keeps the result row visible and hides the custom row', async () => {
    await renderReady();
    await openAddItemModal();
    fireEvent.click(screen.getByTestId('pi-browse-catalog'));
    await screen.findAllByTestId('catalog-picker-result');
    fireEvent.change(screen.getByTestId('catalog-picker-search'), { target: { value: 'Flame Tongue' } });
    expect(pickerRowNamed('Flame Tongue')).toBeTruthy();
    expect(screen.queryByTestId('catalog-picker-custom')).toBeNull();
    // The partial face keeps the custom-add row open (unchanged lane).
    fireEvent.change(screen.getByTestId('catalog-picker-search'), { target: { value: 'Flame' } });
    expect(screen.getByTestId('catalog-picker-custom').textContent).toContain('Add “Flame” as custom item');
  });
});