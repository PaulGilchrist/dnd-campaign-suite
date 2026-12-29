// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:35:55
// Regression (bug-player-currency-give-is-one-way-invisible): Give wrote currency into
// the character file (inventory.currency) and audited the move, but the From Players
// pane listed backpack items only — coins were write-only with zero read/return UI.
// This file pins the READ-BACK laws: one row per non-zero coin (purse resolution via
// the shared characterCurrency rule: {pp,gp,sp,cp} block, else positive gold as gp),
// coins above items, the empty-state message, and the transfer lane's audit dedup law
// (an accepted /transfer writes NO client-side row — the server stamps the single one).
// The amount-modal lane laws (default-0 inputs, purse clamping, verbatim-sum confirm,
// Cancel = zero writes) live in PartyInventory.currency-move-amount.test.jsx — do not
// duplicate them here (trim 2026-12-13).
// Re-audited 2026-12-28 against all 18 sibling suites: all four laws below remain unique.
// Sibling ownership map — row-labels pins the To Party buttons' accessible NAMES (never
// row content/order/zero-coin exclusion); currency-move-amount owns the amount modal;
// move-confirmation owns the ITEM-lane confirm legs; characterCurrency.test.js pins the
// pure resolution rule and delegates the component read face (gold-only row, empty state)
// to this file; give-confirmation owns the party→player Give modal.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';
import { addEntry } from '../../services/ui/logService.js';

const mockLoadInventory = vi.fn();
const mockTransferInventory = vi.fn();
let confirmSpy = null;

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: vi.fn(),
  adjustCurrency: vi.fn(),
  transferInventory: (...args) => mockTransferInventory(...args),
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
    {
      name: 'Fey Ranger',
      inventory: {
        backpack: [],
        equipped: [],
        gold: 25,
        magicItems: [],
      },
    },
  ],
};

const poolWithoutCopper = () => ({
  currency: { pp: 0, gp: 0, sp: 0, cp: 0 },
  items: [{ id: 'item-1', name: 'Hempen Rope', quantity: 2, description: '' }],
});

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(poolWithoutCopper());
  mockTransferInventory.mockReset().mockResolvedValue({
    inventory: poolWithoutCopper(),
    character: { name: 'War Cleric', inventory: {} },
  });
  addEntry.mockClear();
  // QA backlog 2026-11-24: the `To Party` native confirm is retired onto the
  // shared role="dialog" tier; a native confirm firing here is a regression.
  confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
    throw new Error('native window.confirm fired on the To Party path');
  });
});

afterEach(() => {
  confirmSpy.mockRestore();
});

// The in-app confirm the `To Party` button arms.
function openPartyConfirm() {
  return screen.getByRole('dialog', { name: 'Move to Party' });
}
const yes = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Move' }));

function panel() {
  return document.querySelector('.pi-players-panel');
}

async function selectPlayer(name) {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
  fireEvent.change(screen.getByLabelText('Choose player'), { target: { value: name } });
}

describe('PartyInventory From Players currency rows (read-back)', () => {
  it('renders one row per non-zero coin with a To Party control, above the items', async () => {
    await selectPlayer('War Cleric');
    const rows = Array.from(panel().querySelectorAll('.pi-player-items li')).map(li => ({
      name: li.querySelector('.pi-player-item-name').textContent.trim(),
      qty: li.querySelector('.pi-player-item-qty').textContent.trim(),
      button: li.querySelector('button').textContent.trim(),
    }));
    expect(rows).toEqual([
      { name: 'Gold', qty: '10 gp', button: 'To Party' },
      { name: 'Copper', qty: '1 cp', button: 'To Party' },
      { name: 'Hempen Rope', qty: '×2', button: 'To Party' },
    ]);
  });

  it('resolves a gold-only character (no currency block) as a Gold gp row, mirroring the server debit rule', async () => {
    await selectPlayer('Fey Ranger');
    expect(within(panel()).getByText('Gold')).toBeTruthy();
    expect(within(panel()).getByText('25 gp')).toBeTruthy();
    expect(within(panel()).queryByText('Nothing in Fey Ranger’s backpack.')).toBeNull();
    // Strengthen 2026-12-28: the resolved row is wired to the transfer lane — the
    // shared read-face law (characterCurrency.test.js): a display never shows coin
    // a transfer could not move.
    const goldRow = within(panel()).getByText('Gold').closest('li');
    expect(within(goldRow).getByRole('button', {
      name: 'Move Gold from Fey Ranger to party inventory', exact: true,
    })).toBeTruthy();
  });

  it('keeps the empty-backpack message for a player with neither items nor coins', async () => {
    render(<PartyInventory {...defaultProps} characters={[{ name: 'Pauper', inventory: { backpack: [], gold: 0 } }]} />);
    await screen.findByText('Party Inventory');
    fireEvent.change(screen.getByLabelText('Choose player'), { target: { value: 'Pauper' } });
    expect(within(panel()).getByText('Nothing in Pauper’s backpack.')).toBeTruthy();
    expect(within(panel()).queryAllByRole('button', { name: /party inventory/ })).toHaveLength(0);
  });
});

describe('PartyInventory currency `To Party` audit dedup', () => {
  // The amount modal opens default-0 and clamps to the purse (currency-move-amount
  // file); the one law unique to this lane: the accepted /transfer response is
  // applied as the new pool doc and the client writes NO audit row — the server
  // appends the single `inventory_transfer` line on every accepted POST.
  function draftCopperOne() {
    fireEvent.click(screen.getByRole('button', {
      name: 'Move Copper from War Cleric to party inventory', exact: true,
    }));
    const modal = screen.getByText('Move Currency to Party').closest('.pi-modal');
    // CURRENCIES order: [pp, gp, sp, cp].
    fireEvent.change([...modal.querySelectorAll('.pi-currency-give-row input')][3], { target: { value: '1' } });
    fireEvent.click(within(modal).getByRole('button', { name: /Move to Party/ }));
  }

  it('an accepted transfer rides the atomic lane and writes no client-side audit row', async () => {
    await selectPlayer('War Cleric');
    draftCopperOne();
    yes(openPartyConfirm());
    expect(confirmSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'player-to-party',
        playerName: 'War Cleric',
        currency: { cp: 1 },
      });
    });
    // Backlog 2026-11-17 AB: the /transfer route appends the audit row
    // server-side; the client lane must stay silent so a UI transfer lands
    // exactly one row.
    expect(addEntry).not.toHaveBeenCalled();
  });
});