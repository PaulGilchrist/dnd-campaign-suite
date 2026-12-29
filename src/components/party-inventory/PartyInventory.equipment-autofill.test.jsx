// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:30:04
// PartyInventory — equipment autofill matching + item-details popup faces.
// Disk honesty (origin: bug-party-inventory-desc-autofill-wrong-key — the autofill
// once read a nonexistent `desc` key and stayed inert for all 289 catalog rows):
// the REAL public/data/equipment.json is fed through the mocked dataLoader
// (toolValidation.services.test.js precedent), so a wrong-key regression cannot
// pass these pins on fabricated data. The magic-item autofill fallback, the
// never-clobber-an-authored-description rule and the picker/typeahead wiring are
// owned by PartyInventory.catalog-picker.test.jsx — not duplicated here.
import { readFileSync } from 'fs';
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
  loadEquipment: vi.fn(async () => []),
  loadMagicItems: vi.fn(async () => []),
}));

import * as dataLoader from '../../services/ui/dataLoader.js';

// Module-scope disk anchors: a missing/renamed key on these rows fails the file
// LOUDLY at load — the disk-honesty canary the autofill regression demanded.
const diskEquipment = JSON.parse(readFileSync('public/data/equipment.json', 'utf8'));
const acidRow = diskEquipment.find(eq => eq.name === 'Acid (vial)');
const ropeRow = diskEquipment.find(eq => eq.name === 'Hempen Rope');
const longswordRow = diskEquipment.find(eq => eq.name === 'Longsword');
const ropeText = ropeRow.description.join('\n\n');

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

async function openAddModalAndType(name) {
  fireEvent.click(screen.getByRole('button', { name: /Add Item/ }));
  const nameInput = await screen.findByLabelText(/Name/);
  fireEvent.change(nameInput, { target: { value: name } });
  return nameInput;
}

beforeEach(() => {
  vi.resetAllMocks();
  dataLoader.loadEquipment.mockResolvedValue(diskEquipment);
  mockApplyItemIntent.mockImplementation(async (_c, intent) => ({ currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: intent.item ? [intent.item] : [] }));
});

describe('PartyInventory item-details popup — catalog faces', () => {
  it('an item with its own description shows it, never the catalog text', async () => {
    await renderReady({
      ...emptyInventory(),
      items: [{ id: 'i1', name: 'Acid (vial)', quantity: 1, description: 'GM note: dissolved the lock' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Acid (vial)' }));
    const overlay = await screen.findByTestId('popup-overlay');
    await waitFor(() => expect(overlay.textContent).toContain('GM note: dissolved the lock'));
    expect(overlay.textContent).not.toContain('splash the contents');
  });

  it('found-with-text: bold canonical name + the catalog description, for a direct and a plural ledger name', async () => {
    await renderReady({
      ...emptyInventory(),
      items: [
        { id: 'i1', name: 'Acid (vial)', quantity: 1, description: '' },
        { id: 'i2', name: 'Hempen Ropes', quantity: 1, description: '' },
      ],
    });
    // Direct match: the face bolds the name and renders the catalog description
    // verbatim (paragraphs join with <br/><br/>; textContent sees them concatenated).
    fireEvent.click(screen.getByRole('button', { name: 'Acid (vial)' }));
    const overlay = await screen.findByTestId('popup-overlay');
    await waitFor(() => expect(overlay.textContent).toContain(acidRow.description.join('')));
    expect(overlay.querySelector('b').textContent).toBe('Acid (vial)');
    expect(overlay.textContent).not.toContain('No description recorded.');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    // "Hempen Ropes" is not a catalog name; the endsWith('s') arm must find
    // "Hempen Rope" — and the face bolds the CANONICAL name, not the stored plural.
    fireEvent.click(screen.getByRole('button', { name: 'Hempen Ropes' }));
    const pluralOverlay = await screen.findByTestId('popup-overlay');
    await waitFor(() => expect(pluralOverlay.textContent).toContain(ropeRow.description.join('')));
    expect(pluralOverlay.querySelector('b').textContent).toBe('Hempen Rope');
  });

  it('found-textless, whitespace-only and not-found share ONE fallback face — bold name + fallback copy', async () => {
    // Disk anchor for the found-textless arm: the Longsword row carries no description key.
    expect(longswordRow.description).toBeUndefined();
    // The whitespace-only arm needs a synthesis (real disk has no empty/blank
    // descriptions — python sweep), and it is the ONLY pin of the .trim() in the
    // fallback condition: drop the trim and this panel degrades to near-blank.
    dataLoader.loadEquipment.mockResolvedValue([
      ...diskEquipment,
      { index: 'blank-blade', name: 'Blank Blade', description: '   \n  ' },
    ]);
    await renderReady({
      ...emptyInventory(),
      items: [
        { id: 'i1', name: 'Longsword', quantity: 1, description: '' },
        { id: 'i2', name: 'Blank Blade', quantity: 1, description: '' },
        { id: 'i3', name: 'QATextlessProbe', quantity: 1, description: '' },
      ],
    });
    for (const name of ['Longsword', 'Blank Blade', 'QATextlessProbe']) {
      fireEvent.click(screen.getByRole('button', { name }));
      const overlay = await screen.findByTestId('popup-overlay');
      // Fallback copy present; bold name row survives; nothing else in the panel.
      await screen.findByText('No description recorded.');
      expect(overlay.querySelector('b').textContent).toBe(name);
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    }
  });
});

// Backlog 2026-10-24: autofill was exact-name only, so PHB sort-order input
// ("Rope, Hempen") kept an empty description while disk carries "Hempen Rope".
// Matching is case-insensitive + comma-inversion tolerant (single split outside
// parens), deliberately conservative (no substring matching), and the item name
// the user typed is still stored verbatim on create.
describe('PartyInventory equipment autofill — matching law', () => {
  it('comma-inverted and case-variant names autofill the byte-identical catalog description', async () => {
    await renderReady();
    const nameInput = await openAddModalAndType('Rope, Hempen');

    // The inversion resolves; case variants re-typed on the same form stay
    // byte-identical (the name is lowercased before the catalog compare).
    const desc = screen.getByLabelText('Description');
    await waitFor(() => expect(desc.value).toBe(ropeText));
    fireEvent.change(nameInput, { target: { value: 'hempen rope' } });
    expect(screen.getByLabelText('Description').value).toBe(ropeText);
    fireEvent.change(nameInput, { target: { value: 'HEMPEN ROPE' } });
    expect(screen.getByLabelText('Description').value).toBe(ropeText);
  });

  it('stores the typed name verbatim when a comma-inverted match autofills the description', async () => {
    await renderReady();
    await openAddModalAndType('Rope, Hempen');
    await waitFor(() => expect(screen.getByLabelText('Description').value).toBe(ropeText));

    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        action: 'add',
        // Name is NEVER rewritten to the canonical "Hempen Rope" — only the description autofills.
        item: expect.objectContaining({ name: 'Rope, Hempen', description: ropeText }),
      }));
    });
  });

  it('a non-matching name keeps the free text verbatim with an empty editable description', async () => {
    await renderReady();
    await openAddModalAndType('QA Nonsense Widget 9000');

    const desc = screen.getByLabelText('Description');
    expect(desc.value).toBe('');
    expect(desc.disabled).toBe(false);

    fireEvent.change(desc, { target: { value: 'nonsense made up whole' } });
    expect(desc.value).toBe('nonsense made up whole');

    const save = screen.getByRole('button', { name: /Save/ });
    expect(save.disabled).toBe(false); // miss never blocks the save
    fireEvent.click(save);
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
        action: 'add',
        item: expect.objectContaining({
          name: 'QA Nonsense Widget 9000',
          description: 'nonsense made up whole',
        }),
      }));
    });
  });

  it('does not substring-match: "Rope" alone autofills nothing (conservative normalization)', async () => {
    await renderReady();
    await openAddModalAndType('Rope');
    expect(screen.getByLabelText('Description').value).toBe('');
  });

  it('parenthesized thousands-separator names stay verbatim keys: exact "Agate (1,000 gp)" still autofills', async () => {
    const agateRow = diskEquipment.find(eq => eq.name === 'Agate (1,000 gp)');
    await renderReady();
    await openAddModalAndType('Agate (1,000 gp)');
    await waitFor(() => expect(screen.getByLabelText('Description').value).toBe(agateRow.description.join('\n\n')));
  });

  it('resolves multiple entries normalizing to the same key deterministically — first in data order wins', async () => {
    // Fabricated duplicate fixtures ON PURPOSE: real disk has zero normalization
    // collisions (verified by python sweep), so the ordering rule is only exercisable here.
    dataLoader.loadEquipment.mockResolvedValue([
      { index: 'hempen-rope', name: 'Hempen Rope', description: ['FIRST in data order'] },
      { index: 'rope-hempen-2', name: 'rope,  hempen', description: ['SECOND must lose'] },
    ]);
    await renderReady();
    await openAddModalAndType('Rope, Hempen');
    await waitFor(() => expect(screen.getByLabelText('Description').value).toBe('FIRST in data order'));
  });
});