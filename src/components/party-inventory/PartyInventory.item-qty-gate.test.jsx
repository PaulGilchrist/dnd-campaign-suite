// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:28:30
// QA backlog 2026-11-24 (improve party-inventory-qty-silent-normalize): #pi-item-qty
// silently rewrote invalid input — 0/−3/1.5/blank became 1 at the keystroke AND again
// before the POST, so the user typed a number and stored a different one with zero
// feedback. The chosen face mirrors the blank-name gate: the field keeps whatever was
// typed and Save stays DISABLED until Quantity is a whole number ≥ 1. A non-positive-
// integer can therefore never reach the intent lane — nothing to silently normalize.
// Class C family extension (owner ruling B4-1): the MOVE modal's QuantityStepper carried
// the same silent `parseInt || 1` rewrite (clamped to [1, stack], no user feedback). The
// landed gate shape now covers this leg too: the draft keeps the typed value verbatim and
// the Move CTA stays disabled until the quantity is a whole number within [1, party stack].
// Owner ruling 2026-12-29 (RUN8 triage A1): the ROW stepper's auto-save lane is the third
// leg of this family — the typed quantity stays a VERBATIM draft and a per-row confirm
// button gated on the same whole-number ≥ 1 check commits it. The `parseInt(v, 10) || 1`
// fabrication (blank/0/1.5 → a manufactured 1) is retired; invalid input never commits.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';
import { addEntry } from '../../services/ui/logService.js';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();
const mockTransferInventory = vi.fn();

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

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [],
};

const lantern = { id: 'a1', name: 'QA Lantern', quantity: 1, description: 'steady flame' };
const CURRENCY = { pp: 0, gp: 11, sp: 0, cp: 1 };

let serverItems;

function applyIntent(intent) {
  if (intent.action === 'add' || intent.action === 'update') {
    const row = { name: intent.item.name, quantity: intent.item.quantity, description: intent.item.description };
    const index = serverItems.findIndex(i => i.id === intent.item.id);
    if (index >= 0) serverItems[index] = { ...serverItems[index], ...row };
    else serverItems.push({ id: intent.item.id, ...row });
  } else if (intent.action === 'setQty') {
    serverItems.find(i => i.id === intent.id).quantity = intent.quantity;
  }
  return { currency: { ...CURRENCY }, items: serverItems.map(i => ({ ...i })) };
}

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

// Row steppers share the 'Quantity' accessible name — reach the editor through its
// role=dialog (aria-labelledby = pi-item-title) and scope every field query to it.
async function openEditor(title) {
  const modal = await screen.findByRole('dialog', { name: title });
  return {
    modal,
    qty: within(modal).getByLabelText('Quantity'),
    name: within(modal).getByLabelText(/Name/),
    save: within(modal).getByRole('button', { name: /Save/ }),
  };
}

async function openAddEditor() {
  fireEvent.click(screen.getByRole('button', { name: /Add Item/ }));
  return openEditor('Add Item');
}

async function openEditEditor() {
  fireEvent.click(within(screen.getByText('QA Lantern').closest('tr')).getByRole('button', { name: 'Edit "QA Lantern"', exact: true }));
  return openEditor('Edit QA Lantern');
}

beforeEach(() => {
  serverItems = [{ ...lantern }];
  mockLoadInventory.mockReset().mockResolvedValue({ currency: { ...CURRENCY }, items: [{ ...lantern }] });
  mockApplyItemIntent.mockReset().mockImplementation(async (_c, intent) => applyIntent(intent));
  addEntry.mockReset().mockResolvedValue(undefined);
});

describe('PartyInventory item-quantity Save gate (no silent normalization)', () => {
  it('Add Item: invalid qty keeps the field VERBATIM with Save disabled and posts nothing; a whole number ≥ 1 re-enables Save and posts the EXACT typed integer as a number', async () => {
    await renderReady();
    const { qty, name, save } = await openAddEditor();
    fireEvent.change(name, { target: { value: 'QA Gate Probe' } });

    for (const bad of ['0', '-3', '1.5', '']) {
      fireEvent.change(qty, { target: { value: bad } });
      // No silent rewrite: the field still shows exactly what was typed.
      expect(qty.value).toBe(bad);
      expect(save.disabled).toBe(true);
      // Disabled form controls swallow the click: the POST lane never arms.
      fireEvent.click(save);
      expect(mockApplyItemIntent).not.toHaveBeenCalled();
    }

    fireEvent.change(qty, { target: { value: '3' } });
    expect(qty.value).toBe('3');
    expect(save.disabled).toBe(false);
    fireEvent.click(save);

    await waitFor(() => expect(mockApplyItemIntent).toHaveBeenCalledTimes(1));
    expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', {
      action: 'add',
      item: { id: expect.any(String), name: 'QA Gate Probe', quantity: 3, description: '' },
    });
  });

  it('Add Item: the blank-name half of the gate holds — Save stays disabled until the name is non-blank', async () => {
    await renderReady();
    const { qty, name, save } = await openAddEditor();
    // qty valid, name blank/whitespace-only → Save stays disabled (same idiom).
    fireEvent.change(qty, { target: { value: '2' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(name, { target: { value: '   ' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(name, { target: { value: 'QA Gate Probe' } });
    expect(save.disabled).toBe(false);
  });

  it('Edit item: the gate is wired on the edit instance — the seeded valid row opens Save ENABLED; an invalid change disables it, a valid one posts the update keyed by row id', async () => {
    await renderReady();
    const { qty, save } = await openEditEditor();
    // Seeded from the row as the NUMBER 1 (not a typed string): the field reads back
    // intact and the >= 1 floor means the untouched valid row opens with Save ENABLED.
    expect(qty.value).toBe('1');
    expect(save.disabled).toBe(false);

    // Add and Edit share ONE ItemEditModal/canSave gate, so the full invalid matrix is
    // pinned by the Add test above — one representative invalid value proves the gate
    // is wired on this instance (no silent rewrite, no POST).
    fireEvent.change(qty, { target: { value: '0' } });
    expect(qty.value).toBe('0');
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(mockApplyItemIntent).not.toHaveBeenCalled();

    fireEvent.change(qty, { target: { value: '4' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);

    await waitFor(() => expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', {
      action: 'update',
      item: { id: 'a1', name: 'QA Lantern', quantity: 4, description: 'steady flame' },
    }));
  });
});

// Class C family extension (owner ruling B4-1): the move-modal leg. Stack 3 gives the
// range both halves of room — below 1 (blank/0/negative/fractional) AND above the stack
// stay gated — and the wire payload is the NUMBER the gate validated, never the raw string.
describe('PartyInventory move-modal quantity gate (family extension of the item-qty-gate)', () => {
  const torches = { id: 'm1', name: 'Torch Bundle', quantity: 3, description: 'bundle of three' };
  const warCleric = {
    name: 'War Cleric',
    inventory: { backpack: [], equipped: [], gold: 0, magicItems: [] },
  };

  beforeEach(() => {
    mockLoadInventory.mockResolvedValue({ currency: { ...CURRENCY }, items: [{ ...torches }] });
    mockTransferInventory.mockReset().mockResolvedValue({
      inventory: { currency: { ...CURRENCY }, items: [] },
      character: { name: 'War Cleric', inventory: {} },
    });
  });

  async function renderWithPlayer() {
    render(<PartyInventory {...defaultProps} characters={[warCleric]} />);
    await screen.findByText('Party Inventory');
  }

  function openMoveModal() {
    fireEvent.click(screen.getByTitle('Move "Torch Bundle" to player'));
    const modal = screen.getByText('Move “Torch Bundle” to Player').closest('.pi-modal');
    return {
      modal,
      qty: within(modal).getByLabelText('Quantity'),
      move: within(modal).getByRole('button', { name: /Move to Player/ }),
      increase: within(modal).getByLabelText('Increase quantity of Torch Bundle'),
    };
  }

  function pickPlayer(modal) {
    fireEvent.change(within(modal).getByLabelText('Player'), { target: { value: 'War Cleric' } });
  }

  it('every invalid qty keeps the field VERBATIM and the Move CTA stays disabled — nothing silently becomes 1', async () => {
    await renderWithPlayer();
    const { modal, qty, move } = openMoveModal();
    // Whole-stack prefill (3) + an explicit pick arm the CTA — the gate is the qty, not the prefill.
    pickPlayer(modal);
    expect(move.disabled).toBe(false);

    // '4' is the over-stack half of the range; the rest are the not-a-whole-number half.
    for (const bad of ['0', '-3', '1.5', '', '4']) {
      fireEvent.change(qty, { target: { value: bad } });
      // No silent rewrite: the field still shows exactly what was typed (never 1, never clamped to 3).
      expect(qty.value).toBe(bad);
      expect(move.disabled).toBe(true);
      // Disabled form controls swallow the click: the transfer lane never arms.
      fireEvent.click(move);
      expect(mockTransferInventory).not.toHaveBeenCalled();
    }
  });

  it('a whole number within the stack re-enables the Move CTA and the wire payload is the coerced NUMBER', async () => {
    await renderWithPlayer();
    const { modal, qty, move } = openMoveModal();
    pickPlayer(modal);
    fireEvent.change(qty, { target: { value: '0' } });
    expect(move.disabled).toBe(true);

    fireEvent.change(qty, { target: { value: '2' } });
    expect(qty.value).toBe('2');
    expect(move.disabled).toBe(false);
    fireEvent.click(move);

    // The staged confirm arms the transfer; Yes POSTs the NUMBER the gate validated,
    // never the raw string. (Confirm copy tracking + POST-waits-for-Yes are pinned by
    // PartyInventory.move-confirmation.test.jsx — this test owns the gate + coercion.)
    const dialog = await screen.findByRole('dialog', { name: 'Move to Player' });
    fireEvent.click(within(dialog).getByRole('button', { name: /Yes, / }));
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'party-to-player',
        playerName: 'War Cleric',
        itemName: 'Torch Bundle',
        quantity: 2,
      });
    });
  });

  it('the ± steppers still move a raw draft: Increase from a blank draft yields a valid 1 and re-enables the CTA', async () => {
    await renderWithPlayer();
    const { modal, qty, move, increase } = openMoveModal();
    pickPlayer(modal);
    fireEvent.change(qty, { target: { value: '' } });
    expect(move.disabled).toBe(true);
    // A stepper click is an explicit numeric command — it re-parses the draft honestly.
    fireEvent.click(increase);
    expect(qty.value).toBe('1');
    expect(move.disabled).toBe(false);
  });
});

// Owner ruling 2026-12-29 (RUN8 triage A1): the ROW stepper's auto-save lane is now
// confirm-gated — the SAME shape as the Edit/Move modal legs above. The typed quantity
// stays a VERBATIM draft (no `parseInt || 1` coercion on the draft); a per-row confirm
// button (rendered only while a draft is pending) stays DISABLED until the draft is a
// whole number ≥ 1; only the confirm commits, through the existing setQty intent lane.
// The retired auto-save fabricated a committed 1 from blank/0/1.5 — invalid input must
// NEVER reach the ledger. The ± press lane is unchanged: an explicit numeric command
// commits from the committed stack immediately and discards a pending draft.
describe('PartyInventory row-stepper quantity gate (confirm-gated auto-save lane)', () => {
  const confirmName = 'Confirm quantity of QA Lantern';

  function rowOf() {
    return within(screen.getByText('QA Lantern').closest('tr'));
  }

  function rowQtyInput() {
    return rowOf().getByLabelText('Quantity');
  }

  it('a clean row shows no confirm button; every invalid typed qty keeps the input VERBATIM with the confirm gated — no setQty intent ever arms', async () => {
    await renderReady();
    const qty = rowQtyInput();
    // Seeded committed quantity, no draft yet → nothing to confirm, no button.
    expect(qty.value).toBe('1');
    expect(rowOf().queryByRole('button', { name: confirmName })).not.toBeInTheDocument();

    for (const bad of ['0', '-3', '1.5', '']) {
      fireEvent.change(qty, { target: { value: bad } });
      // No silent rewrite: the input still shows exactly what was typed (never 1, never clamped).
      expect(qty.value).toBe(bad);
      // A draft is pending → the confirm button exists but stays gated.
      const confirm = rowOf().getByRole('button', { name: confirmName });
      expect(confirm.disabled).toBe(true);
      // Disabled form controls swallow the click: the setQty lane never arms.
      fireEvent.click(confirm);
      expect(mockApplyItemIntent).not.toHaveBeenCalled();
    }
  });

  it('a whole number ≥ 1 re-enables confirm and the commit posts the VALIDATED number as a NUMBER; the draft clears and the input reads the committed value', async () => {
    await renderReady();
    const qty = rowQtyInput();
    fireEvent.change(qty, { target: { value: '0' } });
    expect(rowOf().getByRole('button', { name: confirmName }).disabled).toBe(true);

    fireEvent.change(qty, { target: { value: '3' } });
    expect(qty.value).toBe('3');
    const confirm = rowOf().getByRole('button', { name: confirmName });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);

    // The wire payload is the NUMBER the gate validated — never the raw string, never a
    // fabricated fallback (the retired lane committed `parseInt || 1` on every keystroke).
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', {
        action: 'setQty', id: 'a1', quantity: 3, name: 'QA Lantern',
      });
    });
    // Draft cleared: the input now reads the (optimistically applied) committed quantity
    // and the confirm affordance is gone until the next keystroke.
    await waitFor(() => expect(qty.value).toBe('3'));
    expect(rowOf().queryByRole('button', { name: confirmName })).not.toBeInTheDocument();
  });

  it('a ± press still commits immediately from the committed stack and discards a pending draft — the input snaps to the new committed value', async () => {
    await renderReady();
    const qty = rowQtyInput();
    // A VALID but unconfirmed draft: 9 is gated-open, yet nothing has committed.
    fireEvent.change(qty, { target: { value: '9' } });
    expect(rowOf().getByRole('button', { name: confirmName }).disabled).toBe(false);
    expect(mockApplyItemIntent).not.toHaveBeenCalled();

    fireEvent.click(rowOf().getByLabelText('Increase quantity of QA Lantern'));

    // The press commits from the COMMITTED stack (1 + 1 = 2) — not from the draft — and
    // clears it: the input snaps back to the new committed value, confirm gone.
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', {
        action: 'setQty', id: 'a1', quantity: 2, name: 'QA Lantern',
      });
    });
    await waitFor(() => expect(qty.value).toBe('2'));
    expect(rowOf().queryByRole('button', { name: confirmName })).not.toBeInTheDocument();
  });
});