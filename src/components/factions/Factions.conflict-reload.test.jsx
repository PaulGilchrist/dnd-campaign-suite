// @maintained-by-ai 2026-12-12
// Conflict-banner contract for the Factions manager: when the server refuses a
// save with a 409 concurrent-edit conflict (body { conflict: true } — the
// service copies it onto the thrown error), the banner keeps its verbatim
// conflict copy and offers the one-click "Reload list" recovery action —
// silently (the service layer owns the single warn) and with no premature
// refetch. Non-conflict failures keep the old copy-only banner. This file
// owns the banner STATE (copy + action gating + console silence); the
// one-click recovery ladder itself (editor closes, list refetches through the
// sanctioned stale-close path) is owned by
// Factions.reload-discard-confirm.test.jsx — do not duplicate it here.
// Mirrors the mocked service/SSE rig of Factions.sse-sync.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Factions from './Factions';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let saveError = null;
let factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];

vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => {
    loadCallCount += 1;
    return { factions: factionsFixture };
  }),
  saveFactions: vi.fn(async () => {
    if (saveError) throw saveError;
    return { success: true };
  }),
  deleteFaction: vi.fn(async () => ({ success: true })),
}));

vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange }) => (
    <textarea
      data-testid={`faction-field-${id}`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

const CONFLICT_MESSAGE =
  'Faction "The Iron Consortium" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

const conflictError = () => Object.assign(new Error(CONFLICT_MESSAGE), { conflict: true });

const renderFactions = () =>
  render(<Factions campaignName="test-campaign" />);

const openEditorAndSave = async (findByText) => {
  await findByText('The Iron Consortium');
  fireEvent.click(screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' }));
  expect(loadCallCount).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
};

describe('Factions 409 banner — conflict copy, action gating, silence', () => {
  beforeEach(() => {
    loadCallCount = 0;
    saveError = null;
    factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];
  });
  afterEach(() => {
    // Console warn/error spies are per-test: restore so the flagged-409
    // (silent) and non-conflict (error) lanes never bleed across boundaries.
    vi.restoreAllMocks();
  });

  it('a flagged 409 keeps the verbatim conflict copy and offers Reload list — no refetch, no console noise while the banner stands', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    saveError = conflictError();
    const { findByText } = renderFactions();
    await openEditorAndSave(findByText);

    const banner = await screen.findByText(/NOT saved/);
    expect(banner).toHaveTextContent(CONFLICT_MESSAGE);
    expect(screen.getByRole('button', { name: 'Reload list' })).toBeInTheDocument();
    // The refusal does NOT silently refetch: recovery stays user-initiated.
    expect(loadCallCount).toBe(1);
    // improve 2026-10-27-J: rejected edit stays amber AND silent here — the
    // service layer owns the single "Concurrent-edit conflict saving …" warn
    // (asserted in FactionsService.test.js); hook/component layers no longer
    // duplicate it.
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('non-conflict save failures keep the old copy-only banner (no Reload list)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    saveError = new Error('Failed to save Factions');
    const { findByText } = renderFactions();
    await openEditorAndSave(findByText);

    // A non-transport server message rides the plainSaveError funnel
    // untouched — the raw copy is what the user sees (transport failures
    // swap for the plain strip; pinned in Factions.save-transport-error).
    await screen.findByText('Failed to save Factions');
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
    // The component's save catch is console-silent (one-line-per-failure
    // canon, improve 2026-12-05 — save leg converged 2026-12-14, fixpass#95
    // follow-on): its former "Failed to save faction:" line duplicated the
    // service's "Error saving Factions:"; with the service mocked here and
    // the funnel silenced via logError:false, the chain is silent
    // end-to-end. The exactly-one-service-line census lives in
    // Factions.save-error-single-log.test.jsx.
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('the button vanishes once a live duplicate-name banner takes over the copy', async () => {
    // A rival row exists in the loaded list so the live dup guard can fire.
    factionsFixture = [
      { id: 'f1', name: 'The Iron Consortium', influence: 3 },
      { id: 'f2', name: 'Cult of the Deep', influence: 7 },
    ];
    saveError = conflictError();
    const { findByText } = renderFactions();
    await openEditorAndSave(findByText);
    await screen.findByRole('button', { name: 'Reload list' });

    fireEvent.change(screen.getByPlaceholderText('Faction name'), {
      target: { value: 'Cult of the Deep' },
    });

    // The dup copy wins the banner — REPLACING, not stacking, the conflict
    // copy — and the stale conflict's action is gone.
    expect(await screen.findByText('A faction with that name already exists')).toBeInTheDocument();
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
  });
});