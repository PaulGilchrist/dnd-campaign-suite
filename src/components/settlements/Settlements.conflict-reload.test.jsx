// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression lock for bug-ct-sessions-settlements-409-recovery-loop-and-no-reload-button
// (settlements twin of Sessions.conflict-reload.test.jsx): the 9cee7bfa2
// close-consumes-stale machinery and the ee4f9f177 one-click "Reload list"
// banner button were never ported to the Settlements lane, so a 409 dead-ended
// — closing and reopening in-view re-seeded the STALE row (old updatedAt) and
// the re-applied edit repeated the SAME 409 forever. Now a rejected save marks
// the list stale, closing consumes the refresh, and the conflict banner offers
// the one-click recovery. NOTE: the settlements route DOES publish
// `settlements-list-*` SSE broadcasts (server/routes/settlements.js
// broadcastSettlementsList — the broadcast lane is owned by
// settlements-broadcast.test.js); this lane's staleness signal is the rejected
// save (409), so no skipped-while-editing leg is exercised here.
//
// Scope trim (2026-12-12): the "Reload list" button lane (dirty/clean drafts,
// the discard confirm, and the post-recovery re-apply ladder) is pinned in
// Settlements.reload-discard-confirm.test.jsx (same harness); the verbatim 409
// banner copy + the console census are pinned end-to-end (real service) in
// Settlements.save-error-single-log.test.jsx. This file keeps only the legs
// unique to it: close-after-409 refresh consumption, the copy-only banner gate
// for non-conflict errors, and the no-redundant-fetch gate.
// 2026-12-25 pass: re-verified all three legs against the sibling rigs (no
// sibling pins the Cancel-close consumption trigger, the Reload-button
// ABSENCE for non-conflict errors, or any load-count economy) — all three kept.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Settlements from './Settlements';

let loadCallCount = 0;
let saveCallCount = 0;
let saveSettlementImpl = async () => ({ success: true });
let settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];

const CONFLICT_MESSAGE =
  'Settlement "Ironhaven" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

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

// The list rows + modal markup all live inside Settlements.jsx, so the real
// component is rendered; freshness is judged by loadCallCount + the form's
// seeded notes value (the refetch itself proves the list refreshed).
const renderSettlements = () =>
  render(<Settlements campaignName="test-campaign" />);

const openEditor = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit settlement: Ironhaven' }));
};

describe('Settlements 409-recovery: a rejected save marks the list stale; close consumes the refresh', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveCallCount = 0;
    saveSettlementImpl = async () => ({ success: true });
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'old notes', updatedAt: 1 }];
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('re-fetches on close after a rejected (409) save, so a reopen re-seeds the FRESH row', async () => {
    saveSettlementImpl = async () => {
      throw Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });
    };
    const { findByText } = renderSettlements();
    await findByText('Ironhaven');
    expect(loadCallCount).toBe(1);

    await openEditor();
    expect(screen.getByTestId('preview-toggle-settlement-notes').value).toBe('old notes');
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    // The conflict copy passes through verbatim, the draft survives the
    // rejected save, and nothing re-fetched while the modal is open (the
    // rejection only MARKS the list stale — consumption is the close leg).
    const banner = await screen.findByText(/NOT saved/);
    expect(banner).toHaveTextContent(CONFLICT_MESSAGE);
    expect(screen.getByTestId('preview-toggle-settlement-notes').value).toBe('old notes');
    expect(loadCallCount).toBe(1);

    // What the other tab persisted — the close refresh will surface it.
    settlementsFixture = [{ name: 'Ironhaven', size: 'town', notes: 'other-tab notes', updatedAt: 2 }];

    // The prescribed recovery: CLOSE — this re-fetches the list…
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(loadCallCount).toBe(2));
    expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull();

    // …so the REOPEN seeds the fresh row (pre-fix it re-seeded 'old notes'
    // and the next save repeated the same 409 forever). No fetch on reopen.
    await openEditor();
    expect(screen.getByTestId('preview-toggle-settlement-notes').value).toBe('other-tab notes');
    expect(loadCallCount).toBe(2);
  });

  it('non-conflict save errors render the copy-only banner — no Reload list action', async () => {
    // A generic (non-transport, non-conflict) server error passes its own copy
    // through to the strip and must NOT offer the conflict-only recovery.
    saveSettlementImpl = async () => {
      throw new Error('An error saving settlement');
    };
    const { findByText } = renderSettlements();
    await findByText('Ironhaven');

    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));

    expect(await screen.findByText(/An error saving settlement/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
  });

  it('does NOT add redundant fetches on a clean close or after a successful save', async () => {
    const { findByText } = renderSettlements();
    await findByText('Ironhaven');
    expect(loadCallCount).toBe(1);

    // Clean close with nothing missed: still just the mount load.
    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull()
    );
    expect(loadCallCount).toBe(1);

    // Successful save reloads exactly once (save path) and close adds nothing.
    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }));
    await waitFor(() =>
      expect(screen.queryByTestId('preview-toggle-settlement-notes')).toBeNull()
    );
    expect(saveCallCount).toBe(1);
    expect(loadCallCount).toBe(2);
  });
});