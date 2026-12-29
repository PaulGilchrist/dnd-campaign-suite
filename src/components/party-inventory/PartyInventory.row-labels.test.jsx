// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:36:58
// Row-scoped accessible-name laws (backlog 2026-11-17 CD/CE + 2026-11-24 QF): every
// currency-card chip and every row action button (Edit / Move-to-player / Delete /
// Increase / Decrease) carries title + mirrored aria-label naming its own row, so an
// exact-name query resolves ONE row's control screen-wide — never a shared `.pi-step-btn`
// class, a bare "+/−" glyph, or the historic "Give" ×4 fallback. Delete's label IS its
// confirm sentence minus "?" (delete-item-log.test.jsx explicitly defers that copy pin
// here), and a rename re-derives every label from the row's live name.
// Trim 2026-12-13: the currency `To Party` amount/confirm legs are pinned (strictly stronger)
// in currency-move-amount.test.jsx; the row-stepper click → setQty leg in item-intent-lane.
// test.jsx; the Move-to-Player modal stepper leg in move-confirmation.test.jsx (all three
// render the shared, item-named QuantityStepper).
// Trim 2026-12-28: the From Players `To Party` label leg is pinned (strictly stronger —
// clicked, not merely labelled) in player-currency.test.jsx ('Move Copper from …'),
// localhost-readonly.test.jsx ('Move Gold from …') and move-confirmation.test.jsx
// ('Move 2 × Hempen Rope from …'); removed here to keep one law per test.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();
let confirmSpy = null;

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
  loadEquipment: vi.fn().mockResolvedValue([]),
  loadMagicItems: vi.fn().mockResolvedValue([]),
}));

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [
    {
      name: 'War Cleric',
      inventory: {
        backpack: ['Hempen Rope'],
        equipped: [],
        gold: 10,
        magicItems: [],
        currency: { pp: 0, gp: 10, sp: 0, cp: 1 },
        itemMeta: { 'Hempen Rope': { quantity: 2 } },
      },
    },
  ],
};

const baseInventory = () => ({
  currency: { pp: 0, gp: 5, sp: 0, cp: 0 },
  items: [
    { id: 'a1', name: 'QA Lantern', quantity: 1, description: '' },
    { id: 'a2', name: 'Goblin Idol', quantity: 3, description: '' },
  ],
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
  mockApplyItemIntent.mockReset().mockImplementation(async () => baseInventory());
  // A native confirm that FIRES on these lanes is a regression (every row action
  // confirms through the shared in-app dialog) — make it loud, sibling idiom.
  confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
    throw new Error('native window.confirm fired on a row-label lane');
  });
});

afterEach(() => {
  confirmSpy.mockRestore();
});

describe('PartyInventory row-scoped accessible names', () => {
  it('currency chips and Give buttons mirror their titles as accessible names — intent phrases, never bare glyphs or "Give" ×4', async () => {
    // Backlog 2026-11-17 CD/CE: the amount chips' accessible names were the bare "+/−"
    // glyphs and the four Give chips were a bare "Give" ×4 — name queries had to guess.
    // Every chip now mirrors its title as an intent-phrase accessible name (dc1bf7b29 idiom).
    await renderReady();
    for (const copy of [
      'Add 1 cp', 'Remove 10 gp', 'Add 100 sp', 'Remove 1 pp',
      'Give Platinum to a player', 'Give Gold to a player',
      'Give Silver to a player', 'Give Copper to a player',
    ]) {
      const chip = screen.getByRole('button', { name: copy, exact: true });
      expect(chip).toHaveAttribute('aria-label', copy);
      expect(chip).toHaveAttribute('title', copy);
    }
    // The ambiguous bare names resolve nowhere.
    expect(screen.queryAllByRole('button', { name: 'Give', exact: true })).toHaveLength(0);
  });

  // QA backlog 2026-11-24 (QF): the row Edit/Move/Delete buttons used the generic
  // "Edit item"/"Move to player"/"Delete item" names on EVERY row, so an aria-keyed
  // locator could not address one row's control. Every row action button (Edit,
  // Move-to-player, Delete, Increase/Decrease steppers) now mirrors its title as an
  // item-named aria-label, delete's copy IS the confirm sentence minus "?" — and a
  // rename re-derives every label from the row's current name.
  it('every row action button resolves screen-wide by intent + item name (mirroring title), and delete confirm = label + "?"', async () => {
    await renderReady();
    for (const name of ['QA Lantern', 'Goblin Idol']) {
      const row = screen.getByText(name).closest('tr');
      for (const copy of [
        `Edit "${name}"`,
        `Move "${name}" to player`,
        `Delete "${name}" from party inventory`,
        `Increase quantity of ${name}`,
        `Decrease quantity of ${name}`,
      ]) {
        // The file's core law: an exact-name query resolves ONE control screen-wide
        // (never a same-named button in another row or the chips) — and it lands in
        // this row.
        const button = screen.getByRole('button', { name: copy, exact: true });
        expect(row).toContainElement(button);
        expect(button).toHaveAttribute('aria-label', copy);
        expect(button).toHaveAttribute('title', copy);
      }
    }
    // Distinct per row: the generic page-wide names no longer resolve anywhere.
    for (const generic of ['Edit item', 'Move to player', 'Delete item']) {
      expect(screen.queryAllByRole('button', { name: generic, exact: true })).toHaveLength(0);
    }
    // The Delete label never drifts from its dialog: confirm copy = label + "?".
    fireEvent.click(screen.getByRole('button', {
      name: 'Delete "QA Lantern" from party inventory', exact: true,
    }));
    const dialog = screen.getByRole('dialog', { name: 'Delete Party Item' });
    expect(dialog).toHaveTextContent('Delete "QA Lantern" from party inventory?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  });

  it('labels follow the row’s current name after a rename', async () => {
    // Update intents ack the renamed doc so the row's live name drives the labels.
    mockApplyItemIntent.mockImplementation(async (_c, intent) => {
      const doc = baseInventory();
      if (intent.action === 'update') {
        doc.items = doc.items.map(i => (i.id === intent.item.id ? { ...i, ...intent.item } : i));
      }
      return doc;
    });
    await renderReady();
    fireEvent.click(within(screen.getByText('Goblin Idol').closest('tr'))
      .getByRole('button', { name: 'Edit "Goblin Idol"', exact: true }));
    const modal = (await screen.findByText('Edit Goblin Idol')).closest('.pi-modal');
    fireEvent.change(within(modal).getByLabelText(/Name/), { target: { value: 'Idol of Zar' } });
    fireEvent.click(within(modal).getByRole('button', { name: /Save/ }));

    // The renamed row's actions re-derive from the new name; the old names are gone.
    const renamed = await screen.findByRole('button', { name: 'Delete "Idol of Zar" from party inventory', exact: true });
    const row = renamed.closest('tr');
    for (const copy of ['Edit "Idol of Zar"', 'Move "Idol of Zar" to player', 'Increase quantity of Idol of Zar']) {
      expect(within(row).getByRole('button', { name: copy, exact: true })).toHaveAttribute('aria-label', copy);
    }
    expect(screen.queryAllByRole('button', { name: 'Delete "Goblin Idol" from party inventory', exact: true })).toHaveLength(0);
  });
});
