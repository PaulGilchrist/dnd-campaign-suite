// @maintained-by-ai 2026-10-24: 2026-12-05
// Improve (Give destination placeholder + pick gate, QA backlog 2026-12-05 run BD): the
// destination select no longer pre-selects the first roster character — it opens on the
// same `Choose a player…` placeholder as the sibling From-Players picker, and the Give
// CTA stays disabled until an explicit pick (the amount gate still applies too). Below,
// the original default-0 + confirm coverage: the Give modal prefilled the focused
// currency from the party balance (1 in source, full balance observed live) and submitted
// with no confirmation — one accidental Enter moved money. Now every amount input defaults
// to 0, the submit control is disabled until any amount > 0, and the shared in-app
// DeleteConfirmModal tier names the player + exact sums BEFORE the /inventory/transfer
// POST (QA backlog 2026-11-24: the native window.confirm retired with the lane sweep;
// a native confirm firing here is a regression). Cancel = no POST.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockTransferInventory = vi.fn();
let confirmSpy = null;

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: vi.fn().mockImplementation(async (_c, intent) => ({ currency: { pp: 1, gp: 205, sp: 20, cp: 50 }, items: intent.item ? [intent.item] : [] })),
  adjustCurrency: vi.fn().mockImplementation(async (_c, amount) => ({
    currency: { pp: 1, gp: 205 + (amount.gp || 0), sp: 20, cp: 50 + (amount.cp || 0) },
    items: [],
  })),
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
}));

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [
    { name: 'War Cleric', inventory: { backpack: [], equipped: [], gold: 10, magicItems: [] } },
  ],
};

// gp mirrors the incident balance (205) that used to ride into the focused input.
const baseInventory = () => ({
  currency: { pp: 1, gp: 205, sp: 20, cp: 50 },
  items: [],
});

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
  mockTransferInventory.mockReset().mockResolvedValue({
    inventory: baseInventory(),
    character: { name: 'War Cleric', inventory: {} },
  });
  // A native confirm that FIRES on this lane is a regression — make it loud.
  confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
    throw new Error('native window.confirm fired on the give path');
  });
});

afterEach(() => {
  confirmSpy.mockRestore();
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

function openGiveModal(currency = 'Gold') {
  fireEvent.click(screen.getByTitle(`Give ${currency} to a player`));
  return screen.getByText('Give Currency to Player').closest('.pi-modal');
}

function giveInputs(modal) {
  return [...modal.querySelectorAll('.pi-currency-give-row input')];
}

function submitButton(modal) {
  return within(modal).getByRole('button', { name: /Give/ });
}

// QA backlog 2026-12-05 run BD: the select opens on the placeholder, so every flow
// that transfers must make an explicit pick first (the harness self-catch law).
function pickPlayer(modal, name = 'War Cleric') {
  fireEvent.change(modal.querySelector('#pi-give-player'), { target: { value: name } });
}

// The shared in-app confirm the Give submit now arms (QA backlog 2026-11-24).
// Distinct accessible name from the Give modal itself ('Give Currency' vs
// 'Give Currency to Player') so the two dialogs never collide in queries.
function openGiveConfirm(copy) {
  const dialog = screen.getByRole('dialog', { name: 'Give Currency' });
  if (copy) expect(dialog).toHaveTextContent(copy);
  return dialog;
}
const confirmYes = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Give' }));
const confirmCancel = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

describe('PartyInventory Give modal default-0 + confirm', () => {
  it('opens with every currency input at 0 — never the party balance', async () => {
    await renderReady();
    const modal = openGiveModal('Gold');
    expect(giveInputs(modal).map(i => i.value)).toEqual(['0', '0', '0', '0']);
  });

  it('opens with NO destination pre-selected — the placeholder option is the default', async () => {
    await renderReady();
    const modal = openGiveModal();
    const select = modal.querySelector('#pi-give-player');
    expect(select.value).toBe('');
    expect(select.selectedOptions[0].textContent).toBe('Choose a player…');
    // The first roster character (the historic silent default) is an option, not the value.
    expect([...select.options].map(o => o.value)).toContain('War Cleric');
  });

  it('keeps the CTA disabled with a valid amount until an explicit pick is made', async () => {
    await renderReady();
    const modal = openGiveModal();
    fireEvent.change(giveInputs(modal)[1], { target: { value: '50' } });
    expect(submitButton(modal).disabled).toBe(true);
    pickPlayer(modal);
    expect(submitButton(modal).disabled).toBe(false);
  });

  it('disables submit while all amounts are 0/empty, enables once any amount > 0', async () => {
    await renderReady();
    const modal = openGiveModal();
    pickPlayer(modal);
    expect(submitButton(modal).disabled).toBe(true);
    fireEvent.change(giveInputs(modal)[1], { target: { value: '' } });
    expect(submitButton(modal).disabled).toBe(true);
    fireEvent.change(giveInputs(modal)[1], { target: { value: '50' } });
    expect(submitButton(modal).disabled).toBe(false);
  });

  it('Enter or click at all-zero fires neither confirm nor transfer', async () => {
    await renderReady();
    const modal = openGiveModal();
    fireEvent.keyDown(giveInputs(modal)[1], { key: 'Enter' });
    fireEvent.click(submitButton(modal));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
  });

  it('confirms naming player and exact sum BEFORE the POST; cancel means no POST', async () => {
    await renderReady();
    const modal = openGiveModal();
    pickPlayer(modal);
    fireEvent.change(giveInputs(modal)[1], { target: { value: '50' } });
    fireEvent.click(submitButton(modal));
    const dialog = openGiveConfirm('Give 50 gp to War Cleric?');
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmCancel(dialog);
    expect(mockTransferInventory).not.toHaveBeenCalled();
    // Keep returns to the Give modal with the amount intact — the GM can fix
    // or Cancel explicitly; the confirm unmounts.
    expect(screen.queryByRole('dialog', { name: 'Give Currency' })).toBeNull();
    expect(giveInputs(screen.getByText('Give Currency to Player').closest('.pi-modal'))[1].value).toBe('50');
  });

  it('accept executes the atomic party-to-player transfer and closes the modal', async () => {
    await renderReady();
    const modal = openGiveModal();
    pickPlayer(modal);
    fireEvent.change(giveInputs(modal)[1], { target: { value: '50' } });
    fireEvent.click(submitButton(modal));
    const dialog = openGiveConfirm('Give 50 gp to War Cleric?');
    confirmYes(dialog);
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'party-to-player',
        playerName: 'War Cleric',
        currency: { gp: 50 },
      });
    });
    expect(screen.queryByText('Give Currency to Player')).toBeNull();
  });

  it('names every non-zero currency in CURRENCIES order in the confirm message', async () => {
    await renderReady();
    const modal = openGiveModal();
    pickPlayer(modal);
    const inputs = giveInputs(modal);
    fireEvent.change(inputs[2], { target: { value: '20' } });
    fireEvent.change(inputs[1], { target: { value: '50' } });
    fireEvent.click(submitButton(modal));
    openGiveConfirm('Give 50 gp, 20 sp to War Cleric?');
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
  });
});
