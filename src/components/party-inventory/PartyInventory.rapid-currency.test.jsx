// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:28:18
// Regression (bug-party-inventory-currency-rapid-click-collapse): rapid chip clicks in a
// single synchronous task each read the SAME stale closure snapshot of `inventory`, so
// +1×3 collapsed to +1 and +100×2 collapsed to +100 — every click POSTed the same
// collapsed snapshot, silently dropping GM intent. The burst now sits behind the 400ms
// trailing debounce and flushes as ONE signed per-coin DELTA on the atomic /adjust lane
// (bug-inventory-chip-cross-tab-full-doc-clobber: the whole-document snapshot POST is
// gone — two GM windows pressing in the same window land additively server-side).
// Owns the paths NO sibling pins (re-audited 2026-12-28 against all 17 sibling suites):
//  • same-frame RAW-DOM-click bursts — the original collapse repro, dispatched inside
//    ONE synchronous act block with no intervening React flush (siblings click via
//    fireEvent, which flushes between presses so the closure never goes stale) — both
//    chip faces of the repro (+1×3 and +100×2), one parameterized test;
//  • cross-lane independence, currency-lane direction: an in-flight flush can neither
//    block nor clobber a concurrent item edit, and the out-of-order stale adjust ack
//    converges to the merged truth (currency-debounce pins the items-lane mirror);
//  • a subtract burst from a FUNDED balance flushes ONE negative delta with the client
//    zero floor holding (siblings pin mid-burst gating/net-zero and the zero-balance
//    gate — neither a subtract burst).
// Delta-not-snapshot after a remote echo, mixed-sign bursts, the audit row, the failure
// face and the items-lane FIFO/409 guards live in chip-delta-lane / currency-debounce /
// item-intent-lane.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();
const mockAdjustCurrency = vi.fn();
let sseHandler = null;

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: (...args) => mockApplyItemIntent(...args),
  adjustCurrency: (...args) => mockAdjustCurrency(...args),
  transferInventory: vi.fn(),
}));

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (_campaign, handler) => {
    sseHandler = handler;
    return () => { sseHandler = null; };
  },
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
  currency: { pp: 0, gp: 50, sp: 0, cp: 0 },
  items: [],
});

// Fake server ledger: adjust behaves like the real route — clamped-and-added onto
// the CURRENT server currency, the same merged document then SSE-echoes back.
let serverCurrency;
let serverItems;

beforeEach(() => {
  serverCurrency = { ...baseInventory().currency };
  serverItems = [];
  mockLoadInventory.mockReset().mockImplementation(async () => ({
    currency: { ...serverCurrency },
    items: serverItems,
  }));
  mockApplyItemIntent.mockReset().mockImplementation(async (_c, intent) => {
    if (intent.action === 'setQty') serverItems = serverItems.map(i => i.id === intent.id ? { ...i, quantity: intent.quantity } : i);
    else if (intent.action === 'delete') serverItems = serverItems.filter(i => i.id !== intent.id);
    else serverItems = [...serverItems, intent.item];
    return { currency: { ...serverCurrency }, items: serverItems };
  });
  mockAdjustCurrency.mockReset().mockImplementation(async (_c, amount) => {
    for (const key of ['pp', 'gp', 'sp', 'cp']) {
      serverCurrency[key] = Math.max(0, serverCurrency[key] + (amount[key] || 0));
    }
    return { currency: { ...serverCurrency }, items: serverItems };
  });
  sseHandler = null;
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Currency');
}

function goldAmount() {
  return screen.getByText('Gold').closest('.pi-currency-row').querySelector('.pi-currency-amount').textContent;
}

describe('PartyInventory rapid currency clicks', () => {
  // Both chip faces of the original collapse, dispatched inside ONE synchronous block:
  // React batches the updates, so the handler closure is identical across all clicks —
  // the exact live repro (page.evaluate b.click(); b.click(); b.click()) that collapsed
  // +1×3 → +1 and +100×2 → +100 on the stale-closure build.
  it.each([
    { title: 'Add 1 gp', clicks: 3, display: '53', delta: { pp: 0, gp: 3, sp: 0, cp: 0 } },
    { title: 'Add 100 gp', clicks: 2, display: '250', delta: { pp: 0, gp: 200, sp: 0, cp: 0 } },
  ])('accumulates $clicks same-frame "$title" clicks to $display and persists the sum as ONE delta', async ({ title, clicks, display, delta }) => {
    await renderReady();
    const button = screen.getByTitle(title);
    act(() => {
      for (let i = 0; i < clicks; i++) button.click();
    });

    // Every click lands immediately in the displayed balance.
    expect(goldAmount()).toBe(display);

    // The burst sits behind the 400ms trailing debounce, then flushes as ONE signed
    // delta POST — never a document snapshot, never N collapsed POSTs.
    await waitFor(() => {
      expect(mockAdjustCurrency).toHaveBeenCalledTimes(1);
      expect(mockAdjustCurrency.mock.calls[0][1]).toEqual(delta);
    });
    // The chip lane must never touch the item-intent lane.
    expect(mockApplyItemIntent).not.toHaveBeenCalled();
    // The flush's ack must not clobber the optimistic balance, and nothing re-flushes
    // behind it (the delta queue drains to zero).
    await waitFor(() => expect(goldAmount()).toBe(display));
    expect(mockAdjustCurrency).toHaveBeenCalledTimes(1);
  });

  it('merges a hanging currency flush with a concurrent item edit — both lanes land', async () => {
    mockLoadInventory.mockResolvedValueOnce({
      currency: { pp: 0, gp: 50, sp: 0, cp: 0 },
      items: [{ id: 'i1', name: 'Rope, Hempen', quantity: 1, description: '' }],
    });
    serverItems = [{ id: 'i1', name: 'Rope, Hempen', quantity: 1, description: '' }];
    await renderReady();
    // The debounced +1-burst flush hangs in flight carrying delta gp 1.
    let resolveAdjust;
    mockAdjustCurrency.mockImplementationOnce(() => new Promise(resolve => { resolveAdjust = resolve; }));
    fireEvent.click(screen.getByTitle('Add 1 gp'));
    await waitFor(() => expect(mockAdjustCurrency).toHaveBeenCalledTimes(1));

    // A newer ITEM edit rides its own queue independently — the currency delta lane
    // can never block or clobber it (the old shared full-doc queue made it wait).
    // It posts ONE setQty intent, not an item-list snapshot.
    fireEvent.click(screen.getByLabelText('Increase quantity of Rope, Hempen'));
    await waitFor(() => expect(mockApplyItemIntent).toHaveBeenCalledTimes(1));
    expect(mockApplyItemIntent.mock.calls[0][1]).toEqual({ action: 'setQty', id: 'i1', quantity: 2, name: 'Rope, Hempen' });

    // The hung adjust lands LAST: the server applied +1 onto ITS ledger and the SSE
    // echo carries the merged truth (gp 51, qty 2) — both lanes converge additively,
    // and the adjust's now-stale ack (the echo bumped the revision stamp) is dropped,
    // never resurrecting the pre-edit view (playbook §39 guard).
    await act(async () => {
      serverCurrency.gp = 51;
      const merged = { currency: { ...serverCurrency }, items: serverItems };
      resolveAdjust(merged);
      sseHandler({ key: 'inventory-test-campaign', data: merged });
    });
    expect(goldAmount()).toBe('51');
    expect(screen.getByLabelText('Quantity').value).toBe('2');
  });

  it('a subtract burst flushes ONE negative delta with the zero floor holding', async () => {
    await renderReady();
    // Five same-frame −10 presses from 50 merge into ONE burst flush of −50: the
    // client's zero floor contributes nothing below it (no phantom POST), so the
    // server receives exactly −50 and lands on 0.
    const button = screen.getByTitle('Remove 10 gp');
    act(() => {
      for (let i = 0; i < 5; i++) button.click();
    });
    expect(goldAmount()).toBe('0');
    await waitFor(() => {
      expect(mockAdjustCurrency).toHaveBeenCalledTimes(1);
      expect(mockAdjustCurrency.mock.calls[0][1]).toEqual({ pp: 0, gp: -50, sp: 0, cp: 0 });
    });
    // The floor chip stays honestly disabled at zero — a sixth press is impossible.
    expect(button.disabled).toBe(true);
  });
});