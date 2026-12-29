// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 22:40:57
// Improve (From-Players currency `To Party` amount entry, QA backlog 2026-12-05 run BD):
// the currency button used to be FIXED-amount — it force-moved the character's ENTIRE
// purse (`Move 60 gp from <char> to party inventory`), so contributing a partial sum was
// impossible. It now opens a MoveCurrencyToPartyModal mirroring the sibling Give modal:
// per-currency inputs default to 0 (never the purse), clamped by max + Math.min to the
// CHARACTER's balance (the Give modal's over-give face applied to the party balance), the
// CTA disabled until any amount > 0, and the shared `Move to Party` / `Yes, Move` confirm
// names the ENTERED sum verbatim BEFORE the same atomic player-to-party /transfer POST.
// Blank/zero drafts can never move the purse; cancel = zero writes.
// Trim 2026-12-26: the confirm-copy / Cancel / Yes legs consolidated into ONE
// CURRENCIES-order execution path; the two clamp legs into one; party amounts now
// resolve by row LABEL (the modal-background sibling's "never row order" law) instead
// of DOM position. Sibling coverage map: read-back rows + audit dedup live in
// .player-currency.test.jsx, Give-modal background/dismiss laws in
// .modal-background.test.jsx — this file owns the amount-modal lane only.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockTransferInventory = vi.fn();
const mockApplyItemIntent = vi.fn();
let confirmSpy = null;

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: (...args) => mockApplyItemIntent(...args),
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

// Rich purse (60 gp) — historic whole-purse victims sized to the backlog report.
const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [
    {
      name: 'FixtureFighter5e',
      inventory: {
        backpack: [],
        equipped: [],
        gold: 60,
        magicItems: [],
        currency: { pp: 0, gp: 60, sp: 5, cp: 0 },
      },
    },
  ],
};

const baseInventory = () => ({
  currency: { pp: 1, gp: 205, sp: 20, cp: 50 },
  items: [],
});

// Server-mirror ack: the transfer credits exactly the POSTed sum onto the pool.
const ackTransfer = (_campaign, body) => {
  const currency = { ...baseInventory().currency };
  for (const [key, n] of Object.entries(body.currency || {})) currency[key] += n;
  return { inventory: { currency, items: [] }, character: defaultProps.characters[0] };
};

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
  mockApplyItemIntent.mockReset().mockResolvedValue(baseInventory());
  mockTransferInventory.mockReset().mockImplementation(async (_c, body) => ackTransfer(_c, body));
  // A native confirm that FIRES on this lane is a regression — make it loud.
  confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
    throw new Error('native window.confirm fired on the currency To Party path');
  });
});

afterEach(() => {
  confirmSpy.mockRestore();
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
  fireEvent.change(screen.getByLabelText('Choose player'), { target: { value: 'FixtureFighter5e' } });
}

function openMoveModal() {
  fireEvent.click(screen.getByRole('button', {
    name: 'Move Gold from FixtureFighter5e to party inventory', exact: true,
  }));
  return screen.getByText('Move Currency to Party').closest('.pi-modal');
}

// CURRENCIES order: [pp, gp, sp, cp].
function moveInputs(modal) {
  return [...modal.querySelectorAll('.pi-currency-give-row input')];
}

function submitButton(modal) {
  return within(modal).getByRole('button', { name: /Move to Party/ });
}

// Party chip amounts resolved by row LABEL (never row order — the
// modal-background sibling's law), so the assertion cannot ride a reorder.
function purseByLabel() {
  const card = document.querySelector('.pi-currency-card');
  return Object.fromEntries([...card.querySelectorAll('.pi-currency-row')].map(row => [
    row.querySelector('.pi-currency-label').textContent.trim(),
    row.querySelector('.pi-currency-amount').textContent,
  ]));
}

// The shared in-app confirm tier (title differs from the modal's own dialog name
// so role queries never match two dialogs at once).
function openMoveConfirm(copy) {
  const dialog = screen.getByRole('dialog', { name: 'Move to Party' });
  if (copy) expect(dialog).toHaveTextContent(copy);
  return dialog;
}
const confirmYes = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Move' }));
const confirmCancel = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

describe('From-Players currency To Party amount modal', () => {
  it('opens with every currency input at 0 — never the purse balance', async () => {
    await renderReady();
    const modal = openMoveModal();
    expect(moveInputs(modal).map(i => i.value)).toEqual(['0', '0', '0', '0']);
    // The purse context is LABELLED, not prefilled (Give's default-0 law).
    expect(modal.textContent).toContain('FixtureFighter5e has 60');
  });

  it('keeps the CTA disabled while every amount is 0/blank — a click moves nothing', async () => {
    await renderReady();
    const modal = openMoveModal();
    expect(submitButton(modal).disabled).toBe(true);
    // A blank draft parses to 0, never the purse.
    fireEvent.change(moveInputs(modal)[1], { target: { value: '' } });
    expect(submitButton(modal).disabled).toBe(true);
    fireEvent.click(submitButton(modal));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Move to Party' })).toBeNull();
    expect(mockTransferInventory).not.toHaveBeenCalled();
  });

  it('a partial amount enables the CTA and moves ONLY that sum, never the whole purse', async () => {
    await renderReady();
    const modal = openMoveModal();
    const gp = moveInputs(modal)[1];
    fireEvent.change(gp, { target: { value: '20' } });
    expect(submitButton(modal).disabled).toBe(false);
    fireEvent.click(submitButton(modal));
    openMoveConfirm('Move 20 gp from FixtureFighter5e to party inventory?');
    confirmYes(screen.getByRole('dialog', { name: 'Move to Party' }));
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'player-to-party',
        playerName: 'FixtureFighter5e',
        currency: { gp: 20 },
      });
    });
    // Party chip rose 205 → 225; no other coin moved; exactly one transfer POST.
    await waitFor(() => expect(purseByLabel()).toEqual({ Platinum: '1', Gold: '225', Silver: '20', Copper: '50' }));
    expect(mockTransferInventory).toHaveBeenCalledTimes(1);
  });

  it('the confirm names every non-zero coin verbatim in CURRENCIES order; Cancel keeps the draft, Yes POSTs exactly the sum', async () => {
    await renderReady();
    const modal = openMoveModal();
    const inputs = moveInputs(modal);
    // sp is entered FIRST, gp second — the confirm must still name gp before
    // sp (CURRENCIES order, never input order).
    fireEvent.change(inputs[2], { target: { value: '5' } });
    fireEvent.change(inputs[1], { target: { value: '30' } });
    fireEvent.click(submitButton(modal));
    const dialog = openMoveConfirm('Move 30 gp, 5 sp from FixtureFighter5e to party inventory?');
    confirmCancel(dialog);
    expect(mockTransferInventory).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Move to Party' })).toBeNull();
    // Cancel returns to the amount modal with the draft intact (Give-cancel idiom).
    const reopened = screen.getByText('Move Currency to Party').closest('.pi-modal');
    expect(moveInputs(reopened).map(i => i.value)).toEqual(['0', '30', '5', '0']);
    fireEvent.click(submitButton(reopened));
    confirmYes(openMoveConfirm('Move 30 gp, 5 sp from FixtureFighter5e to party inventory?'));
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'player-to-party',
        playerName: 'FixtureFighter5e',
        currency: { gp: 30, sp: 5 },
      });
    });
  });

  it('amounts clamp to the purse at the input: over-balance and zero-max coins are un-enterable, and the confirm tells the truth', async () => {
    await renderReady();
    const modal = openMoveModal();
    const inputs = moveInputs(modal);
    // Zero-max coin (fixture holds 0 cp): max=0, 5 and -3 clamp to 0, CTA stays disabled.
    const cp = inputs[3];
    expect(cp).toHaveAttribute('max', '0');
    fireEvent.change(cp, { target: { value: '5' } });
    expect(cp.value).toBe('0');
    fireEvent.change(cp, { target: { value: '-3' } });
    expect(cp.value).toBe('0');
    expect(submitButton(modal).disabled).toBe(true);
    // Over-balance: 999 into a 60 gp purse becomes 60.
    const gp = inputs[1];
    expect(gp).toHaveAttribute('max', '60');
    fireEvent.change(gp, { target: { value: '999' } });
    expect(gp.value).toBe('60');
    fireEvent.click(submitButton(modal));
    // The confirm names the CLAMPED sum — not 999.
    openMoveConfirm('Move 60 gp from FixtureFighter5e to party inventory?');
    confirmYes(screen.getByRole('dialog', { name: 'Move to Party' }));
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'player-to-party',
        playerName: 'FixtureFighter5e',
        currency: { gp: 60 },
      });
    });
  });

  it('Cancel and Escape close the amount modal with zero writes', async () => {
    await renderReady();
    const modal = openMoveModal();
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Move Currency to Party')).toBeNull();
    expect(mockTransferInventory).not.toHaveBeenCalled();

    const second = openMoveModal(); // already the .pi-modal panel itself
    fireEvent.keyDown(second, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('Move Currency to Party')).toBeNull());
    expect(mockTransferInventory).not.toHaveBeenCalled();
  });

  it('while open, the background is inert and the party currency chips are disabled', async () => {
    await renderReady();
    openMoveModal();
    expect(document.querySelector('.pi-main')).toHaveAttribute('inert');
    expect(document.querySelector('.pi-currency-card')).toHaveAttribute('inert');
    expect(screen.getByTitle('Add 1 cp').disabled).toBe(true);
  });
});