// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:34:00
// Modal-open background treatment (improve 2026-11-16; trimmed 2026-12-28):
// an unnoticed-open .pi-modal-overlay used to silently swallow every background
// click while the currency steppers next to it wrote the party pool on their
// own (debounced). Laws pinned here: (a) the currency card states the two lanes
// in a hint line, (b) while ANY pi modal is open the background sections carry
// `inert`, the currency chips take a real `disabled` — so a stepper click during
// the dwell writes nothing and leaves the balance — while the open modal itself
// stays out of every inert subtree, and (c) the Give modal's Escape / Cancel /
// pure-backdrop lanes all close through the shared useModalDismiss handler with
// zero writes — a drag started on the panel never dismisses, and closing wakes
// the background (the steppers write again). (The sibling move-currency modal's
// leg of the same flag lives in PartyInventory.currency-move-amount.test.jsx;
// the Give modal's submit-gate/confirm laws in .give-confirmation.test.jsx; the
// shared dismiss hook's own laws in ../common/popup.test.jsx.)
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();
const mockAdjustCurrency = vi.fn();
const mockTransferInventory = vi.fn();
let confirmSpy = null;

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: (...args) => mockApplyItemIntent(...args),
  adjustCurrency: (...args) => mockAdjustCurrency(...args),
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

const baseInventory = () => ({
  currency: { pp: 1, gp: 205, sp: 20, cp: 50 },
  items: [{ id: 'i1', name: 'Antitoxin', quantity: 2, description: 'Neutralises poison.' }],
});

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
  mockApplyItemIntent.mockReset().mockResolvedValue(baseInventory());
  mockAdjustCurrency.mockReset().mockImplementation(async (_c, amount) => ({
    currency: { pp: 1, gp: 205, sp: 20, cp: 50 + (amount.cp || 0) },
    items: baseInventory().items,
  }));
  mockTransferInventory.mockReset().mockResolvedValue({
    inventory: baseInventory(),
    character: { name: 'War Cleric', inventory: {} },
  });
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  confirmSpy.mockRestore();
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

function currencyCard() {
  return screen.getByText('Party Currency').closest('.pi-currency-card');
}

// One currency row's displayed amount, resolved by its LABEL (never row order).
function amountFor(label) {
  const row = [...currencyCard().querySelectorAll('.pi-currency-row')]
    .find(r => r.querySelector('.pi-currency-label').textContent.includes(label));
  return row.querySelector('.pi-currency-amount').textContent;
}

function openGiveModal(currency = 'Gold') {
  fireEvent.click(screen.getByTitle(`Give ${currency} to a player`));
  return screen.getByText('Give Currency to Player').closest('.pi-modal-overlay');
}

async function openAddItemModal() {
  fireEvent.click(screen.getByRole('button', { name: /Add Item/ }));
  const title = await screen.findByText('Add Item', { selector: '.ct-modal-header h3' });
  return title.closest('.pi-modal-overlay');
}

describe('PartyInventory modal-open background treatment', () => {
  it('the currency card states both lanes: steppers save automatically, Give opens a transfer', async () => {
    await renderReady();
    const hint = screen.getByText(/save to the party pool automatically/i);
    expect(hint.closest('.pi-currency-card')).toBe(currencyCard());
    expect(hint).toHaveTextContent(/Give opens a transfer/i);
  });

  it.each([
    { label: 'Give', open: () => openGiveModal() },
    { label: 'Add Item', open: () => openAddItemModal() },
  ])('while the $label modal is open: the background goes inert, the chips disable, and the modal stays out of every inert subtree', async ({ open }) => {
    await renderReady();
    const overlay = await open();
    expect(currencyCard()).toHaveAttribute('inert');
    expect(document.querySelector('.pi-main')).toHaveAttribute('inert');
    expect(document.querySelector('.ct-header')).toHaveAttribute('inert');
    // Steppers, amount chips AND the Give CTA take a real disabled attribute
    // (visible ct-btn styling, functionally dead), not just an overlay sitting
    // over live-looking controls — the Give CTA leg also blocks re-entry.
    expect(screen.getByTitle('Add 1 cp').disabled).toBe(true);
    expect(screen.getByTitle('Remove 10 gp').disabled).toBe(true);
    expect(screen.getByTitle('Give Gold to a player').disabled).toBe(true);
    // The functional payoff of the dead chip: a stepper click during the dwell
    // writes nothing and leaves the balance (the optimistic balance is the
    // catch — a queued delta would only flush ~400 ms later).
    fireEvent.click(screen.getByTitle('Add 1 cp'));
    expect(mockAdjustCurrency).not.toHaveBeenCalled();
    expect(amountFor('Copper')).toBe('50');
    // An inert ancestor would make the open modal itself dead.
    expect(overlay.closest('[inert]')).toBeNull();
  });

  it('Escape and Cancel close the Give modal with zero writes; the background wakes up and the steppers write again', async () => {
    await renderReady();
    // Escape lane.
    const overlay = openGiveModal();
    fireEvent.keyDown(overlay.querySelector('.pi-modal'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Give Currency to Player')).toBeNull());
    // Cancel lane — the very same onClose handler the Escape answered.
    const reopened = openGiveModal();
    fireEvent.click(within(reopened).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Give Currency to Player')).toBeNull());
    // Zero writes on both lanes (the retired native confirm must not fire).
    expect(mockApplyItemIntent).not.toHaveBeenCalled();
    expect(mockAdjustCurrency).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
    // Background restored.
    expect(currencyCard()).not.toHaveAttribute('inert');
    expect(document.querySelector('.pi-main')).not.toHaveAttribute('inert');
    expect(screen.getByTitle('Add 1 cp').disabled).toBe(false);
    // Steppers live again: the click schedules the debounced party-pool delta
    // flush (atomic /adjust lane — never a full-document snapshot).
    fireEvent.click(screen.getByTitle('Add 1 cp'));
    await waitFor(() => expect(mockAdjustCurrency).toHaveBeenCalledTimes(1));
  });

  it('a pure backdrop mousedown+click dismisses; a drag started on the panel does not', async () => {
    await renderReady();
    const overlay = openGiveModal();
    // Drag: the mousedown starts inside the panel and the click lands on the
    // backdrop (a text-selection drag released outside) — stays open.
    fireEvent.mouseDown(overlay.querySelector('.pi-modal'));
    fireEvent.click(overlay);
    expect(screen.getByText('Give Currency to Player')).toBeTruthy();
    expect(mockTransferInventory).not.toHaveBeenCalled();
    // Pure backdrop click closes, with zero writes.
    fireEvent.mouseDown(overlay);
    fireEvent.click(overlay);
    await waitFor(() => expect(screen.queryByText('Give Currency to Player')).toBeNull());
    expect(mockTransferInventory).not.toHaveBeenCalled();
  });
});