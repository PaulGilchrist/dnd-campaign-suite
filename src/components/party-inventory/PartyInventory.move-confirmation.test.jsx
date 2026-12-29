// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:28:50
// Item-move confirmation legs. QA backlog 2026-11-24 (lane sweep) retired both native
// window.confirms on these lanes — confirmSpy throws if one fires here (regression).
// Covered laws:
//  • party→player Move modal: the destination select opens on the `Choose a player…`
//    placeholder (QA 2026-12-06 run BJ — never a silent top-of-roster default) and the
//    Move CTA stays disabled until an explicit pick; qty prefills the whole stack. The
//    ask fires ONLY on the final submit click — never on modal open or qty/player edits —
//    naming qty + item + destination player, and the copy tracks live modal qty state.
//    Yes = the atomic transfer with BOTH dialogs closed: the confirm clears synchronously
//    on the Yes click, the move modal closes in the transfer's finally.
//  • From-Players `To Party` item row: the ask names qty + item + source player + party
//    destination. Refusing = zero writes, modal intact; accepting executes the atomic
//    /transfer exactly as before (one POST, server-stamped audit row), and the confirm
//    dialog unmounts on Yes.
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

const defaultProps = {
  campaignName: 'test-campaign',
  isLocalhost: true,
  characters: [
    {
      name: 'War Cleric',
      inventory: {
        backpack: ['Hempen Rope', 'Hempen Rope'],
        equipped: [],
        gold: 10,
        magicItems: [],
      },
    },
  ],
};

const baseInventory = () => ({
  currency: { pp: 1, gp: 205, sp: 20, cp: 50 },
  items: [{ id: 'item-1', name: 'Hempen Rope', quantity: 2, description: 'Fibrous cord.' }],
});

const afterPartyToPlayer = () => ({
  currency: baseInventory().currency,
  items: [],
});

beforeEach(() => {
  mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
  mockApplyItemIntent.mockReset().mockResolvedValue(afterPartyToPlayer());
  mockTransferInventory.mockReset().mockResolvedValue({
    inventory: afterPartyToPlayer(),
    character: { name: 'War Cleric', inventory: {} },
  });
  // A native confirm that FIRES on these lanes is a regression — make it loud.
  confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
    throw new Error('native window.confirm fired on an item-move path');
  });
});

// Shared in-app confirm helpers (the dialog's accessible name differs from the
// editor modal behind it so queries never collide).
function openConfirm(title, copy) {
  const dialog = screen.getByRole('dialog', { name: title });
  if (copy) expect(dialog).toHaveTextContent(copy);
  return dialog;
}
const yes = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: /Yes, / }));
const no = (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

afterEach(() => {
  confirmSpy.mockRestore();
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

function openMoveModal(itemName = 'Hempen Rope') {
  fireEvent.click(screen.getByTitle(`Move "${itemName}" to player`));
  return screen.getByText(`Move “${itemName}” to Player`).closest('.pi-modal');
}

function modalQtyInput(modal) {
  return within(modal).getByLabelText('Quantity');
}

function modalSubmit(modal) {
  return within(modal).getByRole('button', { name: /Move to Player/ });
}

function modalPlayerSelect(modal) {
  return within(modal).getByLabelText('Player');
}

// QA backlog 2026-12-06 run BJ: the select opens on the placeholder, so every flow
// that transfers must make an explicit pick first (the harness self-catch law).
function pickPlayer(modal, name = 'War Cleric') {
  fireEvent.change(modalPlayerSelect(modal), { target: { value: name } });
}

describe('PartyInventory party→player Move confirm', () => {
  it('opens with NO destination pre-selected — the placeholder option is the default', async () => {
    await renderReady();
    const modal = openMoveModal();
    const select = modalPlayerSelect(modal);
    expect(select.value).toBe('');
    expect(select.selectedOptions[0].textContent).toBe('Choose a player…');
    // The first roster character (the historic silent default) is an option, not the value.
    expect([...select.options].map(o => o.value)).toContain('War Cleric');
  });

  it('arms the ask ONLY on the final submit — the CTA gates on an explicit pick; open and qty/player edits write nothing', async () => {
    await renderReady();
    const modal = openMoveModal();
    expect(confirmSpy).not.toHaveBeenCalled();
    // The whole-stack qty prefill is unchanged — the gate is the pick, not the qty.
    expect(modalQtyInput(modal).value).toBe('2');
    expect(modalSubmit(modal).disabled).toBe(true);
    fireEvent.click(modalSubmit(modal)); // silent no-op on a disabled button
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
    // Stepper and qty edits arm nothing either.
    fireEvent.click(within(modal).getByLabelText('Increase quantity of Hempen Rope'));
    fireEvent.change(modalQtyInput(modal), { target: { value: '1' } });
    expect(confirmSpy).not.toHaveBeenCalled();
    // An explicit pick enables the CTA — but the ask still waits for the submit click.
    pickPlayer(modal);
    expect(modalSubmit(modal).disabled).toBe(false);
    expect(confirmSpy).not.toHaveBeenCalled();
    // The live note names the picked destination.
    expect(modal.querySelector('.pi-move-note').textContent).toContain('War Cleric');
  });

  it.each([
    { label: 'the whole-stack prefill', editQty: null, qty: 2 },
    { label: 'a changed qty', editQty: '1', qty: 1 },
  ])('submit confirms naming $label and Yes executes the atomic transfer, closing the modal', async ({ editQty, qty }) => {
    await renderReady();
    const modal = openMoveModal();
    if (editQty !== null) fireEvent.change(modalQtyInput(modal), { target: { value: editQty } });
    pickPlayer(modal);
    fireEvent.click(modalSubmit(modal));
    const dialog = openConfirm('Move to Player', `Move ${qty} × Hempen Rope to War Cleric?`);
    // The POST waits for the Yes click — nothing transfers while the dialog is open.
    expect(mockTransferInventory).not.toHaveBeenCalled();
    yes(dialog);
    expect(confirmSpy).not.toHaveBeenCalled();
    // The confirm clears SYNCHRONOUSLY on Yes — the dialog unmounts immediately; only
    // the POST leg below is async (a lingering confirm over a closed modal is a bug).
    expect(screen.queryByRole('dialog', { name: 'Move to Player' })).toBeNull();
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'party-to-player',
        playerName: 'War Cleric',
        itemName: 'Hempen Rope',
        quantity: qty,
      });
    });
    expect(screen.queryByText('Move “Hempen Rope” to Player')).toBeNull();
  });

  it('refusing performs zero writes and keeps the move modal open behind the dismissed dialog', async () => {
    await renderReady();
    const modal = openMoveModal();
    pickPlayer(modal);
    fireEvent.click(modalSubmit(modal));
    no(openConfirm('Move to Player'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
    expect(mockApplyItemIntent).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Move to Player' })).toBeNull();
    expect(screen.getByText('Move “Hempen Rope” to Player')).toBeTruthy();
  });
});

describe('PartyInventory player→party `To Party` confirm', () => {
  async function openPlayerBackpack() {
    await renderReady();
    fireEvent.change(screen.getByLabelText('Choose player'), { target: { value: 'War Cleric' } });
    // The purse lane (currency rows) now also renders a `To Party` button for this
    // gold-carrying fixture; item rows label themselves with their own confirm copy.
    return screen.getByRole('button', {
      name: 'Move 2 × Hempen Rope from War Cleric to party inventory', exact: true,
    });
  }

  it('refusing `To Party` confirms naming qty, item, source player and party destination — zero writes', async () => {
    const toParty = await openPlayerBackpack();
    fireEvent.click(toParty);
    no(openConfirm('Move to Party', 'Move 2 × Hempen Rope from War Cleric to party inventory?'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(mockTransferInventory).not.toHaveBeenCalled();
    expect(mockApplyItemIntent).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Move to Party' })).toBeNull();
  });

  it('accepting `To Party` executes the player-to-party transfer exactly as before', async () => {
    const toParty = await openPlayerBackpack();
    fireEvent.click(toParty);
    yes(openConfirm('Move to Party', 'Move 2 × Hempen Rope from War Cleric to party inventory?'));
    expect(confirmSpy).not.toHaveBeenCalled();
    // The confirm clears SYNCHRONOUSLY on Yes — the dialog unmounts immediately
    // (give-lane parity: the ask never lingers over the completed move).
    expect(screen.queryByRole('dialog', { name: 'Move to Party' })).toBeNull();
    await waitFor(() => {
      expect(mockTransferInventory).toHaveBeenCalledWith('test-campaign', {
        direction: 'player-to-party',
        playerName: 'War Cleric',
        itemName: 'Hempen Rope',
        quantity: 2,
      });
    });
  });
});