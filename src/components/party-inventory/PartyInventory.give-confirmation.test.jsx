// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Give-lane laws (party→player currency transfer):
//  • The modal opens with every amount input at 0 (never the party balance) and the
//    destination select on the `Choose a player…` placeholder (never a silent
//    top-of-roster default) — historic incident: one accidental Enter moved money.
//  • The submit CTA is an AND-gate: an explicit pick AND an amount > 0.
//  • Submit only ARMS the shared in-app confirm (a native window.confirm firing here
//    is a regression); the ask names the player + exact sums in CURRENCIES order
//    BEFORE the /inventory/transfer POST. Cancel = zero POST, draft intact;
//    Yes = the atomic transfer, both dialogs closed.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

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

// Input order follows CURRENCIES: [0]=pp [1]=gp [2]=sp [3]=cp.
function giveInputs(modal) {
  return [...modal.querySelectorAll('.pi-currency-give-row input')];
}

function submitButton(modal) {
  return within(modal).getByRole('button', { name: /Give/ });
}

// The select opens on the placeholder, so every flow that transfers must make an
// explicit pick first.
function pickPlayer(modal, name = 'War Cleric') {
  fireEvent.change(modal.querySelector('#pi-give-player'), { target: { value: name } });
}

// The shared in-app confirm the Give submit arms. Distinct accessible name from the
// Give modal itself ('Give Currency' vs 'Give Currency to Player') so the two dialogs
// never collide in queries.
function openGiveConfirm(copy) {
  const dialog = screen.getByRole('dialog', { name: 'Give Currency' });
  if (copy) expect(dialog).toHaveTextContent(copy);
  return dialog;
}
const confirmYes = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Give' }));
const confirmCancel = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

describe('PartyInventory Give modal', () => {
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

  it('submit gate: CTA requires an explicit pick AND an amount > 0 — Enter at all-zero is inert', async () => {
    await renderReady();
    const modal = openGiveModal();
    // Historic incident path: an accidental Enter at all-zero moved money.
    fireEvent.keyDown(giveInputs(modal)[1], { key: 'Enter' });
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
    // No pick, no amount.
    expect(submitButton(modal).disabled).toBe(true);
    // Amount without a pick is not enough.
    fireEvent.change(giveInputs(modal)[1], { target: { value: '50' } });
    expect(submitButton(modal).disabled).toBe(true);
    // Explicit pick + amount enables it.
    pickPlayer(modal);
    expect(submitButton(modal).disabled).toBe(false);
    // A pick without an amount is not enough either.
    fireEvent.change(giveInputs(modal)[1], { target: { value: '' } });
    expect(submitButton(modal).disabled).toBe(true);
  });

  it.each([
    { label: 'a single coin', amounts: [[1, '50']], copy: 'Give 50 gp to War Cleric?' },
    { label: 'multiple coins in CURRENCIES order', amounts: [[2, '20'], [1, '50']], copy: 'Give 50 gp, 20 sp to War Cleric?' },
  ])('submit confirms naming player + exact sum ($label) BEFORE the POST; Cancel means no POST', async ({ amounts, copy }) => {
    await renderReady();
    const modal = openGiveModal();
    pickPlayer(modal);
    for (const [index, value] of amounts) {
      fireEvent.change(giveInputs(modal)[index], { target: { value } });
    }
    fireEvent.click(submitButton(modal));
    const dialog = openGiveConfirm(copy);
    expect(confirmSpy).not.toHaveBeenCalled();
    // The POST waits for Yes — nothing transfers while the dialog is open.
    expect(mockTransferInventory).not.toHaveBeenCalled();
    confirmCancel(dialog);
    expect(mockTransferInventory).not.toHaveBeenCalled();
    // The confirm unmounts; the Give draft survives with every amount intact.
    expect(screen.queryByRole('dialog', { name: 'Give Currency' })).toBeNull();
    const draft = giveInputs(screen.getByText('Give Currency to Player').closest('.pi-modal'));
    for (const [index, value] of amounts) expect(draft[index].value).toBe(value);
  });

  it('Yes executes the atomic party-to-player transfer and closes both dialogs', async () => {
    await renderReady();
    const modal = openGiveModal();
    pickPlayer(modal);
    fireEvent.change(giveInputs(modal)[1], { target: { value: '50' } });
    fireEvent.click(submitButton(modal));
    const dialog = openGiveConfirm('Give 50 gp to War Cleric?');
    confirmYes(dialog);
    expect(confirmSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'party-to-player',
        playerName: 'War Cleric',
        currency: { gp: 50 },
      });
    });
    expect(screen.queryByText('Give Currency to Player')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Give Currency' })).toBeNull();
  });
});