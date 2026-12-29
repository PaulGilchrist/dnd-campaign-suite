// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression (bug-party-inventory-desc-autofill-wrong-key): handleNameChange and showItemPopup
// read `match.desc`, but every equipment.json entry stores authored text under `description` —
// the advertised "picked from equipment.json when the name matches" autofill was inert for all
// 289 entries. Disk honesty: the REAL public/data/equipment.json is fed through the mocked
// dataLoader (toolValidation.services.test.js precedent), so a wrong-key regression against
// fabricated `desc` fixtures cannot make these pins pass.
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

const diskEquipment = JSON.parse(readFileSync('public/data/equipment.json', 'utf8'));
const acidRow = diskEquipment.find(eq => eq.name === 'Acid (vial)');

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
  const result = render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
  return result;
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

describe('PartyInventory equipment description autofill', () => {
  it('fills the description with the equipment.json text when the exact name matches', async () => {
    // Disk anchor: fixture is real authored data, and the bug's zero-text extraction is impossible here.
    expect(Array.isArray(acidRow.description)).toBe(true);
    expect(acidRow.desc).toBeUndefined();

    await renderReady();
    await openAddModalAndType('Acid (vial)');

    const desc = screen.getByLabelText('Description');
    await waitFor(() => expect(desc.value).toContain('splash the contents of this vial'));
    // Paragraphs join with blank lines in the textarea (exact-text pin, both paragraphs).
    expect(desc.value).toBe(acidRow.description.join('\n\n'));
  });
});

// Backlog 2026-11-16 YG: a catalog match with NO authored text (Longsword's disk row
// carries no `description` key at all — 144 such rows) rendered a near-blank
// "<b>name</b><br/>" panel because the found-branch trusted mere presence of `eq`.
// The faces below pin the popup's output contract: an item's OWN description wins over
// the catalog, found-with-text renders verbatim, found-textless and not-found share ONE
// fallback copy (missing key AND empty/whitespace arms), and a plural ledger name still
// resolves through the singular arm.
describe('PartyInventory item-details popup — catalog faces', () => {
  const longswordRow = diskEquipment.find(eq => eq.name === 'Longsword');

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

  it('found-with-text: bold canonical name + the description rendered verbatim', async () => {
    await renderReady({
      ...emptyInventory(),
      items: [{ id: 'i1', name: 'Acid (vial)', quantity: 1, description: '' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Acid (vial)' }));
    const overlay = await screen.findByTestId('popup-overlay');
    await waitFor(() => expect(overlay.querySelector('b').textContent).toBe('Acid (vial)'));
    // Array paragraphs join with <br/><br/>; textContent sees them concatenated.
    expect(overlay.textContent).toContain(acidRow.description.join(''));
    expect(overlay.textContent).not.toContain('No description recorded.');
  });

  it('found-textless and not-found share ONE fallback face — bold item name + fallback copy', async () => {
    // Disk anchor for the found-textless arm: the Longsword row carries no description key.
    expect(longswordRow.description).toBeUndefined();
    await renderReady({
      ...emptyInventory(),
      items: [
        { id: 'i1', name: 'Longsword', quantity: 1, description: '' },
        { id: 'i2', name: 'QATextlessProbe', quantity: 1, description: '' },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Longsword' }));
    const overlay = await screen.findByTestId('popup-overlay');
    expect(await screen.findByText('No description recorded.')).toBeTruthy();
    // Bold name row survives; nothing else in the panel.
    expect(overlay.querySelector('b').textContent).toBe('Longsword');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(screen.getByRole('button', { name: 'QATextlessProbe' }));
    const probeOverlay = await screen.findByTestId('popup-overlay');
    expect(await screen.findByText('No description recorded.')).toBeTruthy();
    expect(probeOverlay.querySelector('b').textContent).toBe('QATextlessProbe');
  });

  it('found-textless: an empty or whitespace-only description takes the same fallback face', async () => {
    // Fabricated fixture on purpose: real disk has no empty-string descriptions
    // (python sweep), so only a synthesis can exercise this arm.
    dataLoader.loadEquipment.mockResolvedValue([
      { index: 'empty-blade', name: 'Empty Blade', description: '' },
      { index: 'blank-blade', name: 'Blank Blade', description: '   \n  ' },
    ]);
    await renderReady({
      ...emptyInventory(),
      items: [
        { id: 'i1', name: 'Empty Blade', quantity: 1, description: '' },
        { id: 'i2', name: 'Blank Blade', quantity: 1, description: '' },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Empty Blade' }));
    expect(await screen.findByText('No description recorded.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(screen.getByRole('button', { name: 'Blank Blade' }));
    expect(await screen.findByText('No description recorded.')).toBeTruthy();
  });

  it('a plural ledger name resolves through the singular arm to the catalog row', async () => {
    // "Hempen Ropes" is not a catalog name; the endsWith('s') fallback must find
    // "Hempen Rope" — and the found face bolds the CANONICAL name, not the stored plural.
    await renderReady({
      ...emptyInventory(),
      items: [{ id: 'i1', name: 'Hempen Ropes', quantity: 1, description: '' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Hempen Ropes' }));
    const overlay = await screen.findByTestId('popup-overlay');
    await waitFor(() => expect(overlay.textContent).toContain('hemp or silk'));
    expect(overlay.querySelector('b').textContent).toBe('Hempen Rope');
  });
});

// Backlog 2026-10-24: autofill was exact-name only, so PHB sort-order input
// ("Rope, Hempen") kept an empty description while disk carries "Hempen Rope".
// Matching is now case-insensitive + comma-inversion tolerant (single split outside
// parens); the item name the user typed is still stored verbatim on create.
describe('PartyInventory equipment autofill — inversion & case tolerance', () => {
  const ropeRow = diskEquipment.find(eq => eq.name === 'Hempen Rope');
  const ropeText = ropeRow.description.join('\n\n');

  it('comma-inverted "Rope, Hempen" autofills the same description as exact "Hempen Rope"', async () => {
    await renderReady();
    const nameInput = await openAddModalAndType('Rope, Hempen');

    const desc = screen.getByLabelText('Description');
    await waitFor(() => expect(desc.value).toBe(ropeText));
    expect(desc.value).toContain('hemp or silk');

    // Case variants re-typed on the same form stay byte-identical.
    fireEvent.change(nameInput, { target: { value: 'hempen rope' } });
    expect(screen.getByLabelText('Description').value).toBe(ropeText);
    fireEvent.change(nameInput, { target: { value: 'HEMPEN ROPE' } });
    expect(screen.getByLabelText('Description').value).toBe(ropeText);

    // Exact disk name still autofills byte-identically (no f23ce822e regression).
    fireEvent.change(nameInput, { target: { value: 'Hempen Rope' } });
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
