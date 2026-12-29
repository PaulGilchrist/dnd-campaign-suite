// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:25:20
// Regression lock for bug-player-clients-can-write-party-inventory — the Party
// Inventory view must be READ-ONLY on non-localhost (network) clients: no +/-
// currency chips, no Give, no Add Item, no item-row qty stepper/Edit/Move/Delete
// affordances (the server additionally 403s every write lane, see
// server/routes/inventory-localhost-guard.test.js). The treasury balances and the
// player→party contribution panel (PlayersPanel "To Party") stay visible — that
// lane debits the player's OWN resources and can never mint party wealth.
// The GM-side write affordances themselves are pinned by the sibling files
// (row-labels, chip-delta-lane, item-qty-gate …) under isLocalhost: true, so this
// file only proves the gating, not the controls.
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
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

const baseProps = {
  campaignName: 'test-campaign',
  characters: [
    {
      name: 'War Cleric',
      inventory: {
        backpack: ['Rope, Hempen'],
        equipped: ['Mace'],
        gold: 10,
        magicItems: [],
        itemMeta: { 'Rope, Hempen': { quantity: 3, description: '50 ft' } },
      },
    },
  ],
};

const baseInventory = () => ({
  currency: { pp: 0, gp: 50, sp: 20, cp: 5 },
  items: [
    { id: 'i1', name: 'Antitoxin', quantity: 1, description: 'venom' },
    { id: 'i2', name: 'Torch', quantity: 5, description: '' },
  ],
});

async function renderReady(props) {
  render(<PartyInventory {...baseProps} {...props} />);
  await screen.findByText('Party Inventory');
}

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
});

describe('PartyInventory — party-write affordances are GM-gated (player views are read-only)', () => {
  it('hides every currency adjust chip and Give but keeps the treasury balances readable', async () => {
    await renderReady({ isLocalhost: false });

    // One anchored sweep over EVERY chip title the GM view would render (all four
    // coins × 1/10/100) — the gate is a single per-row isLocalhost branch, so any
    // regression re-shows chips and this regex catches every add/remove pair.
    expect(screen.queryAllByTitle(/^(Add|Remove) \d+ (pp|gp|sp|cp)$/)).toHaveLength(0);
    // Give buttons carry accessible names like "Give Gold to a player" — query by
    // role/name, never by bare glyph text.
    expect(screen.queryAllByRole('button', { name: /^Give / })).toHaveLength(0);

    // The read face stays: players can still consult the treasury.
    const card = screen.getByText('Party Currency').closest('.pi-currency-card');
    expect(within(card).getByText('50')).toBeInTheDocument();
    expect(within(card).getByText('20')).toBeInTheDocument();
  });

  it('hides Add Item, the Actions column and the row steppers but keeps item rows readable', async () => {
    await renderReady({ isLocalhost: false });

    expect(screen.queryByText('Add Item')).not.toBeInTheDocument();
    expect(screen.queryByText('Actions')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Increase quantity of/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Decrease quantity of/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit "Antitoxin"' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move "Antitoxin" to player' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete "Torch" from party inventory' })).not.toBeInTheDocument();
    // (No "Quantity" text probe: the Qty column header is always rendered and the
    // stepper's label lives in an aria-label — the Increase/Decrease label queries
    // above are the real pin that no stepper exists on the player view.)

    // The items themselves stay visible for the players to read.
    expect(screen.getByText('Antitoxin')).toBeInTheDocument();
    expect(screen.getByText('Torch')).toBeInTheDocument();
  });

  it('keeps the player→party contribution lane functional (From Players / To Party)', async () => {
    await renderReady({ isLocalhost: false });

    expect(screen.getByText('From Players')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Choose player'), { target: { value: 'War Cleric' } });

    // The lane debits the player's OWN purse/backpack, so it stays open on player
    // views: picking a character reveals the To Party transfers for item AND gold.
    expect(screen.getByRole('button', { name: 'Move 3 × Rope, Hempen from War Cleric to party inventory' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move Gold from War Cleric to party inventory' })).toBeInTheDocument();
  });

  it('omits the Add Item hint from the empty-state copy on the player view', async () => {
    mockLoadInventory.mockResolvedValue({ currency: { pp: 0, gp: 0, sp: 0, cp: 0 }, items: [] });
    await renderReady({ isLocalhost: false });

    // Exact-copy pin: getByText's default matcher is full-string, so this only
    // resolves when the player variant renders ALONE — the GM variant appends
    // `Click "Add Item" to record loot.` and would fail the match.
    expect(screen.getByText('No shared items yet.')).toBeInTheDocument();
  });

  it('fails closed: a missing isLocalhost prop never renders write affordances', async () => {
    await renderReady({});

    expect(screen.queryByText('Add Item')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Add 100 gp')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete "Torch" from party inventory' })).not.toBeInTheDocument();
  });
});