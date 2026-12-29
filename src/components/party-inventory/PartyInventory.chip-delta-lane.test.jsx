// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:31:12
// Regression (bug-inventory-chip-cross-tab-full-doc-clobber): currency-chip writes used
// to POST the tab's WHOLE inventory snapshot through the 400ms trailing debounce, so two
// GM windows pressing within the debounce window each carried only their own view and
// the later full-doc POST silently erased the earlier press (2×+1 cp → 1; +100 gp ∥
// +10 cp → one face evaporated, zero feedback, zero audit). The chip lane is now an
// additive signed-delta flush on the atomic server /adjust route: every press lands on
// the SERVER's current ledger, and every accepted batch writes an audit row.
// The server-side additive/clamp law is pinned in server/routes/inventory.test.js.
// Owns the paths NO sibling pins (re-audited 2026-12-28 against all 17 sibling suites):
//  • delta-not-snapshot after a REMOTE echo — the cross-tab clobber repro itself;
//  • the per-batch audit row, including its signed per-coin NAMING (+ and − legs in
//    CURRENCIES order) — no sibling asserts the currency-row message text;
//  • the Give CTA's per-coin zero-balance gate (dead face opens no modal, the funded
//    face stays armed — a blanket disable would fail the Gold leg);
//  • the currency-flush FAILURE face (one console.error + role="alert" strip with the
//    verbatim server sentence, zero audit rows, no native alert — the item-lane failure
//    faces live in failed-save-reconcile / delete-item-log).
// Trimmed 2026-12-28: the removal-chip gate test (−10 cp disabled at 5 cp, click a
// no-op) was a strict subset — the DOM gate is pinned by currency-debounce's
// projected-balance test and rapid-currency's zero-floor test, and a disabled button
// cannot POST. Trimmed 2026-12-13: the gp-only mixed-sign burst-coalescing leg is a
// strict subset of currency-debounce's multi-coin burst test.
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';
import { addEntry } from '../../services/ui/logService.js';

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
  characters: [],
};

// Fake server ledger mirroring the real /adjust route: clamped-and-added onto the
// CURRENT server currency, items never touched, merged doc echoed back.
let serverCurrency;

beforeEach(() => {
  serverCurrency = { pp: 0, gp: 50, sp: 0, cp: 0 };
  mockLoadInventory.mockReset().mockImplementation(async () => ({
    currency: { ...serverCurrency },
    items: [],
  }));
  mockApplyItemIntent.mockReset().mockImplementation(async (_c, intent) => ({ currency: { ...serverCurrency }, items: intent.item ? [intent.item] : [] }));
  mockAdjustCurrency.mockReset().mockImplementation(async (_c, amount) => {
    for (const key of ['pp', 'gp', 'sp', 'cp']) {
      serverCurrency[key] = Math.max(0, serverCurrency[key] + (amount[key] || 0));
    }
    return { currency: { ...serverCurrency }, items: [] };
  });
  addEntry.mockReset().mockResolvedValue(undefined);
  sseHandler = null;
});

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Currency');
}

function coinRow(label) {
  return screen.getByText(label).closest('.pi-currency-row');
}

function coinAmount(label) {
  return coinRow(label).querySelector('.pi-currency-amount').textContent;
}

describe('PartyInventory chip delta lane (cross-tab clobber regression)', () => {
  it('a burst after a remote echo posts the +1 DELTA again — never a whole-document snapshot', async () => {
    await renderReady();
    // Window-A first press: +1 cp flushed as a delta.
    fireEvent.click(screen.getByTitle('Add 1 cp'));
    await waitFor(() => expect(mockAdjustCurrency).toHaveBeenCalledTimes(1));
    expect(mockAdjustCurrency.mock.calls[0][1]).toEqual({ pp: 0, gp: 0, sp: 0, cp: 1 });
    // The merged server doc echoes back (cp 1) — exactly what the OTHER window's
    // SSE-adopted view now shows.
    await act(async () => {
      sseHandler({ key: 'inventory-test-campaign', data: { currency: { ...serverCurrency }, items: [] } });
    });
    expect(coinAmount('Copper')).toBe('1');
    // Window-A second press: must POST { cp: 1 } AGAIN (additive), not the cp:2
    // snapshot — a snapshot would clobber window B's concurrent press.
    fireEvent.click(screen.getByTitle('Add 1 cp'));
    await waitFor(() => expect(mockAdjustCurrency).toHaveBeenCalledTimes(2));
    expect(mockAdjustCurrency.mock.calls[1][1]).toEqual({ pp: 0, gp: 0, sp: 0, cp: 1 });
    // Both ledger writes landed additively on the fake server: 2×+1 cp → 2.
    expect(serverCurrency.cp).toBe(2);
    // Chips NEVER touch the item-intent lane.
    expect(mockApplyItemIntent).not.toHaveBeenCalled();
  });

  it('the Give CTA gates per-coin at the zero balance — the dead face opens no transfer modal', async () => {
    await renderReady(); // ledger: gp 50, every other coin 0
    // Zero-balance coins are dead faces; the funded coin stays armed — a blanket
    // disable would fail the Gold leg.
    expect(screen.getByTitle('Give Copper to a player').disabled).toBe(true);
    expect(screen.getByTitle('Give Gold to a player').disabled).toBe(false);
    // The dead face is functionally dead: no modal, no transfer lane entered.
    fireEvent.click(screen.getByTitle('Give Copper to a player'));
    expect(screen.queryByText('Give Currency to Player')).toBeNull();
  });

  it('every accepted batch writes exactly one audit row naming the signed per-coin deltas', async () => {
    // Fund copper so the batch carries a NEGATIVE coin too — the row must name both
    // signs verbatim in CURRENCIES order ('+100 gp, -1 cp'), not just the positive leg.
    serverCurrency.cp = 5;
    await renderReady();
    act(() => {
      screen.getByTitle('Add 100 gp').click();
      screen.getByTitle('Remove 1 cp').click();
    });
    // ONE merged batch (both presses inside the same debounce window) = ONE row.
    await waitFor(() => {
      expect(addEntry).toHaveBeenCalledTimes(1);
    });
    expect(addEntry).toHaveBeenCalledWith('test-campaign', expect.objectContaining({
      type: 'inventory_transfer',
      message: 'Party currency adjusted: +100 gp, -1 cp',
    }));
    // ONE POST carrying both signed deltas; the fake server converged additively
    // (gp 50+100 = 150, cp 5−1 = 4).
    expect(mockAdjustCurrency).toHaveBeenCalledTimes(1);
    expect(mockAdjustCurrency.mock.calls[0][1]).toEqual({ pp: 0, gp: 100, sp: 0, cp: -1 });
    expect(serverCurrency.gp).toBe(150);
    expect(serverCurrency.cp).toBe(4);
  });

  it('a rejected flush fails loudly (console.error + in-app strip) and writes no audit row', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // QA backlog 2026-11-24: the native alert is retired — the honest sentence
    // rides the root role="alert" strip byte-identical. A native alert firing
    // here is a regression.
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {
      throw new Error('native window.alert fired on the currency-flush path');
    });
    mockAdjustCurrency.mockRejectedValueOnce(new Error('adjust down'));
    await renderReady();
    fireEvent.click(screen.getByTitle('Add 1 gp'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Currency save failed: adjust down'));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
    const appLines = consoleSpy.mock.calls.filter(args => String(args[0]).startsWith('[PartyInventory]'));
    expect(appLines).toHaveLength(1);
    consoleSpy.mockRestore();
    alertSpy.mockRestore();
  });
});