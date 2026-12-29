// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 16:32:00
// Stale-save (409) face for the item EDIT lane (QA backlog 2026-11-24: the
// native alert "…was deleted elsewhere — this window now shows the current
// list; your edit was NOT saved." is retired onto an IN-MODAL error banner
// riding the Quests-planner idiom .quests-form-error → .pi-form-error).
// OWNED HERE: an update intent that 409s REOPENS the editor seeded with the
// submitted draft, the honest sentence renders inside the modal
// (role="alert", .pi-form-error — not the root strip, never a native alert),
// the merged server doc converges underneath (the vanished row is gone),
// Cancel closes cleanly with the converged list — the re-seed path — and
// re-saving pays the 409 again without stacking banners. The root-strip legs
// (setQty 409, delete races, non-409s) are pinned by PartyInventory.item-intent-lane
// / delete-item-log / failed-save-reconcile.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PartyInventory from './PartyInventory.jsx';

const mockLoadInventory = vi.fn();
const mockApplyItemIntent = vi.fn();

vi.mock('../../services/campaign/inventoryService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadInventory: (...args) => mockLoadInventory(...args),
  applyItemIntent: (...args) => mockApplyItemIntent(...args),
  adjustCurrency: vi.fn(),
  transferInventory: vi.fn(),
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

const HONEST_COPY =
  'Party item "QA Ghost Lantern" was deleted elsewhere — this window now shows the current list; your edit was NOT saved.';

async function renderReady() {
  render(<PartyInventory {...defaultProps} />);
  await screen.findByText('Party Inventory');
}

describe('PartyInventory stale-save 409 → in-modal banner (Quests-planner idiom)', () => {
  let alertSpy = null;
  let consoleSpy = null;

  beforeEach(() => {
    mockLoadInventory.mockReset().mockResolvedValue({ currency: { ...CURRENCY }, items: [{ ...lantern }] });
    mockApplyItemIntent.mockReset().mockImplementation(async () => {
      // Tab B already deleted the row: the server refuses the update with a
      // 409 carrying its CURRENT merged doc (the lantern is gone). The message
      // is the server's verbatim copy (inventory.js itemConflict) — keep it in
      // sync so the simulation matches what production throws.
      const error = new Error(
        'Party item "QA Ghost Lantern" was deleted in another tab or session since you loaded it — this response body carries the current merged document — it was NOT saved.'
      );
      error.status = 409;
      error.inventory = { currency: { ...CURRENCY }, items: [] };
      throw error;
    });
    // Native alert/confirm on this path are regressions — make them loud.
    alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {
      throw new Error('native window.alert fired on the stale-save path');
    });
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    alertSpy.mockRestore();
    consoleSpy.mockRestore();
  });

  const openEditorAndSave = async () => {
    fireEvent.click(screen.getByLabelText('Edit "QA Lantern"'));
    const modal = (await screen.findByText('Edit QA Lantern')).closest('.pi-modal');
    fireEvent.change(within(modal).getByLabelText(/Name/), { target: { value: 'QA Ghost Lantern' } });
    fireEvent.click(within(modal).getByRole('button', { name: /Save/ }));
  };

  it('the 409 reopens the editor seeded with the submitted draft — honest sentence in-modal, never a native alert or the root strip — while the merged truth converges underneath: ghost row gone, Cancel closes on the converged list with zero phantom writes', async () => {
    await renderReady();
    await openEditorAndSave();

    // Editor reopened seeded with the submitted draft (the title carries the
    // SUBMITTED name, not the stale server row); the banner rides inside it.
    const modal = (await screen.findByText('Edit QA Ghost Lantern')).closest('.pi-modal');
    const banner = modal.querySelector('.pi-form-error');
    expect(banner).not.toBeNull();
    expect(banner.getAttribute('role')).toBe('alert');
    // Exact honest sentence: names the loss AND the live convergence. The
    // exact match subsumes the copy law — no dead "reload the list" advice
    // (merged-doc adoption is already rendered) and no generic "Save failed:"
    // prefix burying the conflict-specific sentence.
    expect(banner.textContent).toBe(HONEST_COPY);
    // Never a native alert, and never the generic root strip for this face.
    expect(alertSpy).not.toHaveBeenCalled();
    expect(document.querySelector('.pi-action-error')).toBeNull();

    // ONE update intent on the wire, carrying the draft row. The POST is
    // dispatched synchronously by the Save click and the banner only renders
    // from the 409's catch — so by the time the reopen is on screen the single
    // call is settled, and the adopted merged doc (lantern gone) already
    // converged underneath with nothing re-POSTed.
    expect(mockApplyItemIntent).toHaveBeenCalledTimes(1);
    expect(mockApplyItemIntent).toHaveBeenCalledWith('test-campaign', {
      action: 'update',
      item: { id: 'a1', name: 'QA Ghost Lantern', quantity: 1, description: 'steady flame' },
    });

    // Cancel out: editor closes, converged (empty) list stands — no ghost of
    // the vanished row under either name — and still no second write.
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Edit QA Ghost Lantern')).toBeNull());
    expect(screen.queryByText('QA Lantern')).toBeNull();
    expect(screen.queryByText('QA Ghost Lantern')).toBeNull();
    expect(mockApplyItemIntent).toHaveBeenCalledTimes(1);
  });

  it('re-saving the reopened draft pays the 409 again — the banner stays singular (no stacking)', async () => {
    await renderReady();
    await openEditorAndSave();
    await screen.findByText('Edit QA Ghost Lantern');

    const modal = screen.getByText('Edit QA Ghost Lantern').closest('.pi-modal');
    fireEvent.click(within(modal).getByRole('button', { name: /Save/ }));
    // One waitFor, both conditions: retries until the SECOND 409's catch has
    // re-rendered (call count alone can settle before the re-open lands).
    await waitFor(() => {
      expect(mockApplyItemIntent).toHaveBeenCalledTimes(2);
      expect(document.querySelectorAll('.pi-form-error')).toHaveLength(1);
    });
  });
});