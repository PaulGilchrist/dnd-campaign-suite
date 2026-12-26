// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression lock for improve 2026-10-28-T: the Settlements lane must share
// the NPC reload-discard guard (ba51c25ee → shared useReloadGuard) — with
// the editor open and DIRTY under a 409 banner, "Reload list" NAMES the
// discard; Keep (Cancel) is fully inert (banner, editor, draft survive —
// zero network) and Discard completes the existing one-GET recovery ladder
// (close → refetch → reopen seeds fresh → re-apply saves clean). A clean
// draft — untouched or reverted to the seed — keeps the old one-click
// behavior: no toll dialog ever mounts. NOT re-pinned here: the toll
// mechanics and the deep-equal verdict (useReloadGuard.test.jsx), the
// stale-list consumption on close + the copy-only banner gate
// (Settlements.conflict-reload.test.jsx), the verbatim 409 copy + console
// census (Settlements.save-error-single-log.test.jsx). Legs mirror
// NPCs/Sessions.reload-discard-confirm.test.jsx; harness mirrors
// Settlements.conflict-reload.test.jsx. 2026-12-25 pass: re-verified against
// siblings — no other rig exercises the Reload-button forced stale-close
// (handleReloadList's missedListBroadcast arm) or the lane's clean-draft
// silent fast path; both kept, the Keep leg now also pins WRITE silence.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Settlements from './Settlements';

let loadCallCount = 0;
let saveCallCount = 0;
let saveSettlementImpl = async () => ({ success: true });
let settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];

const CONFLICT_MESSAGE =
  'Settlement "Ironhaven" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';
const DISCARD_CONFIRM = 'Reload the settlement list and discard your unsaved edits?';

vi.mock('../../services/campaign/settlementsService.js', () => ({
  loadSettlements: vi.fn(async () => {
    loadCallCount += 1;
    return { settlements: settlementsFixture };
  }),
  saveSettlement: vi.fn(async (...args) => {
    saveCallCount += 1;
    return saveSettlementImpl(...args);
  }),
  deleteSettlement: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`preview-toggle-${id}`}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

// Import-satisfying mock — this lane never triggers generation here.
vi.mock('../../services/campaign/settlementGenerator.js', () => ({
  generateSettlement: vi.fn(),
}));

const renderSettlements = () =>
  render(<Settlements campaignName="test-campaign" />);

const openEditor = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: Ironhaven' }));
};

// Open the editor, dirty the notes draft, attempt a save → banner up.
const openConflictWithDraft = async (draftNotes) => {
  await openEditor();
  fireEvent.change(screen.getByTestId('preview-toggle-settlement-notes'), {
    target: { value: draftNotes },
  });
  fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
  await screen.findByText(/NOT saved/);
};

describe('Settlements 409 recovery: Reload list names the discard', () => {
  let confirmSpy;
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveSettlementImpl = async () => {
      throw Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });
    };
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];
    // A native confirm that FIRES on this path is a regression — make it loud.
    confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => {
      throw new Error('native window.confirm fired on the reload-discard path');
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The shared in-app keep/discard toll (useReloadGuard → DiscardDraftDialog).
  const openToll = async () => {
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    expect(toll).toHaveTextContent(DISCARD_CONFIRM);
    expect(confirmSpy).not.toHaveBeenCalled();
    return toll;
  };
  const keepToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Cancel' }));
  const discardToll = (toll) => fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));

  it('dirty editor: the toll names the discard — Keep is fully inert, Discard completes the recovery ladder', async () => {
    renderSettlements();
    await screen.findByText('Ironhaven');
    expect(loadCallCount).toBe(1);

    await openConflictWithDraft('my unsaved draft');

    // Phase 1 — Keep: the ask is NAMED, and Cancel leaves EVERYTHING inert:
    // banner verbatim, editor open, draft intact, zero network — no read AND
    // no write (saveCallCount stays at the one rejected save).
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    const toll = await openToll();
    keepToll(toll);
    expect(screen.getByText(/NOT saved/)).toHaveTextContent(CONFLICT_MESSAGE);
    expect(screen.getByTestId('preview-toggle-settlement-notes')).toBeInTheDocument();
    expect(screen.getByTestId('preview-toggle-settlement-notes').value).toBe('my unsaved draft');
    expect(loadCallCount).toBe(1);
    expect(saveCallCount).toBe(1);

    // Phase 2 — Discard: what the other tab persisted surfaces on the refetch.
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'other-tab notes', updatedAt: 2 }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));
    discardToll(await openToll());

    // The sanctioned stale close ran: editor closed AND the stale list
    // refresh consumed (the row itself renders no notes, so loadCallCount +
    // the reopen seed below are the observables).
    await waitFor(() =>
      expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull()
    );
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
    expect(loadCallCount).toBe(2);

    // Reopen re-seeds the fresh row/stamp and re-applying the edit saves
    // clean — no 409 loop.
    saveSettlementImpl = async () => ({ success: true });
    await openEditor();
    expect(screen.getByTestId('preview-toggle-settlement-notes').value).toBe('other-tab notes');
    expect(loadCallCount).toBe(2);
    fireEvent.change(screen.getByTestId('preview-toggle-settlement-notes'), {
      target: { value: 're-applied' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() =>
      expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull()
    );
    expect(saveCallCount).toBe(2);
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
  });

  it.each([
    { label: 'untouched draft', edits: [] },
    { label: 'draft reverted to the seed', edits: ['wip', 'old notes'] },
  ])('clean editor ($label): Reload list stays one click — no toll, closes + refetches', async ({ edits }) => {
    renderSettlements();
    await screen.findByText('Ironhaven');

    // Conflict with a draft that is deep-equal to the seed: either never
    // touched, or typed and undone before the save.
    await openEditor();
    for (const value of edits) {
      fireEvent.change(screen.getByTestId('preview-toggle-settlement-notes'), {
        target: { value },
      });
    }
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await screen.findByText(/NOT saved/);

    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'other-tab notes', updatedAt: 2 }];
    fireEvent.click(screen.getByRole('button', { name: 'Reload list' }));

    expect(confirmSpy).not.toHaveBeenCalled();
    // No toll dialog ever mounts for a seed-equal draft — the silent fast
    // path, not a resolved-then-mounted toll.
    expect(screen.queryByRole('dialog', { name: 'Discard Changes?' })).toBeNull();
    await waitFor(() =>
      expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull()
    );
    expect(loadCallCount).toBe(2);
  });
});
