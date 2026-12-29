// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:18:28
// Delete-item lane laws (pre-await audit, backlog 2026-10-29-AB): the
// `Removed "X" from party inventory` row lands ONLY after the server acks the
// row-delete intent — proven deterministically here with a held ack. A non-409
// rejection writes ZERO rows, shows the root strip verbatim + exactly ONE
// console canon line, and rolls the optimistic delete back in the open view;
// a 409 adopts the server's merged doc instead of resurrecting a ghost; a newer
// local edit in flight skips the rollback and the queued intent's ack converges
// the row to server truth. Owned HERE: delete-409 + non-409 root-strip faces
// (stale-save-banner delegates them). Intent wire shape + FIFO serialization are
// pinned in PartyInventory.item-intent-lane.test.jsx; the failed-save reconcile
// family in PartyInventory.failed-save-reconcile.test.jsx.
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

const baseInventory = () => ({
  currency: { pp: 0, gp: 10, sp: 0, cp: 0 },
  items: [
    { id: 'i1', name: 'Antitoxin', quantity: 1, description: 'venom' },
    { id: 'i2', name: 'Torch', quantity: 5, description: '' },
  ],
});

// Fake per-row ledger mirroring POST /inventory/item: setQty rewrites just its row —
// an intent can NEVER delete rows it never mentioned.
let serverItems;

function ackFromLedger() {
  return { currency: baseInventory().currency, items: serverItems.map(i => ({ ...i })) };
}

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

// The row button arms the shared in-app confirm (role="dialog"); this helper
// clicks Delete AND answers `Yes, Delete` — the staged confirm is the only
// writer. (The dialog copy itself is pinned by PartyInventory.row-labels.)
function clickDelete(name) {
  const row = screen.getByText(name).closest('tr');
  fireEvent.click(within(row).getByTitle(`Delete "${name}" from party inventory`));
  const dialog = screen.getByRole('dialog', { name: 'Delete Party Item' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, Delete' }));
}

function increaseQuantity(name) {
  fireEvent.click(within(screen.getByText(name).closest('tr')).getByLabelText(`Increase quantity of ${name}`));
}

describe('PartyInventory item-delete log ordering (pre-await audit)', () => {
  let confirmSpy = null;
  let alertSpy = null;
  let consoleSpy = null;

  beforeEach(() => {
    serverItems = baseInventory().items;
    mockLoadInventory.mockReset().mockResolvedValue(baseInventory());
    mockApplyItemIntent.mockReset().mockImplementation(async (_c, intent) => {
      if (intent.action === 'delete') serverItems = serverItems.filter(i => i.id !== intent.id);
      else if (intent.action === 'setQty') serverItems.find(i => i.id === intent.id).quantity = intent.quantity;
      return ackFromLedger();
    });
    mockTransferInventory.mockReset().mockResolvedValue({});
    addEntry.mockClear();
    // Native confirm/alert on this lane are regressions — make them loud.
    confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the delete path');
    });
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {
      throw new Error('native window.alert fired on the delete path');
    });
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    confirmSpy.mockRestore();
    alertSpy.mockRestore();
    consoleSpy.mockRestore();
  });

  it('success leg: the Removed row lands ONLY after the ack — held POST means zero rows in flight, exactly ONE row post-ack', async () => {
    let resolveAck = null;
    mockApplyItemIntent.mockImplementationOnce(async (_c, intent) => {
      // The server applies the write; only the ACK stays in flight.
      serverItems = serverItems.filter(i => i.id !== intent.id);
      return new Promise(resolve => { resolveAck = resolve; });
    });
    await renderReady();
    clickDelete('Antitoxin');
    // Optimistic: the row vanishes immediately and the delete intent is in flight…
    await waitFor(() => expect(mockApplyItemIntent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Antitoxin')).toBeNull());
    // …but the durable log row has NOT landed yet (a rejected save must show zero rows).
    expect(addEntry).not.toHaveBeenCalled();
    await act(async () => { resolveAck(ackFromLedger()); });
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1));
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'inventory_transfer',
      message: 'Removed "Antitoxin" from party inventory',
    }));
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('reject leg: zero rows, verbatim Delete failed strip + ONE console line, optimistic delete rolls back', async () => {
    mockApplyItemIntent.mockRejectedValue(new Error('disk on fire'));
    await renderReady();
    clickDelete('Antitoxin');
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Delete failed: disk on fire');
    });
    // The rejected save writes ZERO log rows…
    expect(addEntry).not.toHaveBeenCalled();
    // …exactly ONE app console line (single-layer canon)…
    const appLines = consoleSpy.mock.calls.filter(args =>
      String(args[0]).startsWith('[PartyInventory]'));
    expect(appLines).toHaveLength(1);
    expect(appLines[0]).toEqual([
      '[PartyInventory] delete failed:',
      expect.objectContaining({ message: 'disk on fire' }),
    ]);
    // …and the optimistic delete rolls back in the SAME mounted view — the
    // server ledger kept both rows (the rejection landed before any write).
    expect(screen.getByText('Antitoxin')).toBeTruthy();
    expect(screen.getByText('Torch')).toBeTruthy();
    expect(serverItems.map(i => i.id)).toEqual(['i1', 'i2']);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('409 conflict leg: row already deleted elsewhere — merged truth adopted, no row, no ghost', async () => {
    const conflict = new Error('Party item "Antitoxin" was deleted in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.');
    conflict.status = 409;
    conflict.inventory = { ...baseInventory(), items: [serverItems[1]] };
    mockApplyItemIntent.mockRejectedValue(conflict);
    await renderReady();
    clickDelete('Antitoxin');
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Party item "Antitoxin" was already deleted elsewhere — this window now shows the current list.'
      );
    });
    // Trimmed 409 copy: no dead "reload the list" advice, no misleading "Delete failed:"
    // prefix (the item IS gone — the row was never this window's to delete).
    const copy = screen.getByRole('alert').textContent;
    expect(copy).not.toMatch(/reload the list/i);
    expect(copy).not.toMatch(/^Delete failed:/);
    // The rollback must NOT resurrect the row the other window deleted.
    expect(screen.queryByText('Antitoxin')).toBeNull();
    expect(screen.getByText('Torch')).toBeTruthy();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('reject leg with newer local edit in flight: rollback skipped (stale guard), queued ack converges the row', async () => {
    let rejectDelete;
    mockApplyItemIntent.mockImplementationOnce(
      () => new Promise((_resolve, reject) => { rejectDelete = reject; })
    );
    await renderReady();
    clickDelete('Antitoxin');
    await waitFor(() => expect(screen.queryByText('Antitoxin')).toBeNull());
    // Newer local edit while the delete intent is in flight: +1 Torch qty. Under the
    // intent lane it rides the queue behind the delete as setQty {id:'i2', quantity:6}
    // — it never re-POSTs (and thereby server-side performs) the deletion.
    mockApplyItemIntent.mockImplementation(async (_c, intent) => {
      if (intent.action === 'setQty') serverItems.find(i => i.id === intent.id).quantity = intent.quantity;
      return ackFromLedger();
    });
    increaseQuantity('Torch');
    await waitFor(() => {
      expect(within(screen.getByText('Torch').closest('tr')).getByLabelText('Quantity').value).toBe('6');
    });
    rejectDelete(new Error('disk on fire'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Delete failed: disk on fire');
    });
    // Rollback skipped (the newer edit owns the display), and the queued setQty ack
    // carries the SERVER truth: the delete was refused, so Antitoxin converges back —
    // the qty edit alone never deletes a row (the clobber-class law).
    await waitFor(() => {
      expect(screen.getByText('Antitoxin')).toBeTruthy();
    });
    expect(within(screen.getByText('Torch').closest('tr')).getByLabelText('Quantity').value).toBe('6');
    expect(mockApplyItemIntent).toHaveBeenNthCalledWith(2, 'test-campaign', expect.objectContaining({
      action: 'setQty',
      id: 'i2',
      quantity: 6,
    }));
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('dialog Cancel: the staged confirm is the only writer — zero mutation, zero row', async () => {
    await renderReady();
    const row = screen.getByText('Antitoxin').closest('tr');
    fireEvent.click(within(row).getByTitle('Delete "Antitoxin" from party inventory'));
    const dialog = screen.getByRole('dialog', { name: 'Delete Party Item' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Antitoxin')).toBeTruthy();
    expect(mockApplyItemIntent).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
