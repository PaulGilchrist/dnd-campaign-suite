// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Banner-STATE contract for the Factions manager (trimmed 2026-12-25 to the
// two faces the siblings delegate here):
//  1. a NON-conflict server error rides the REAL useEntityManagement funnel
//     untouched — the raw bytes render verbatim and the conflict-only
//     "Reload list" action never appears (delegated here by
//     Factions.save-transport-error.test.jsx and Factions.test.jsx);
//  2. a live duplicate-name error TAKES OVER a standing 409 banner — the
//     conflict copy is REPLACED and the stale conflict's Reload action is
//     removed (getDuplicateState's visibleError/showErrorReload gating).
// Removed as redundant: the 409 banner face itself (verbatim conflict copy +
// Reload-list presence + the exactly-one-warn console census) is owned
// end-to-end over the REAL service by Factions.save-error-single-log.test.jsx;
// the verbatim copy + "no premature refetch at refusal" pins are owned by
// Factions.reload-discard-confirm.test.jsx (its loadCallCount assertions fail
// on any refetch the refusal must not trigger); the one-click recovery ladder
// (discard confirm, editor close, sanctioned refetch) stays there too — do not
// duplicate any of it here. Mirrors the mocked service/SSE rig of
// Factions.reload-discard-confirm.test.jsx.
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Factions from './Factions';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let saveError = null;
let factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];

vi.mock('../../services/campaign/factionsService.js', () => ({
  loadFactions: vi.fn(async () => ({ factions: factionsFixture })),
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
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

describe('Factions banner state — non-conflict passthrough, duplicate takeover', () => {
  beforeEach(() => {
    saveError = null;
    factionsFixture = [{ id: 'f1', name: 'The Iron Consortium', influence: 3 }];
  });

  const openEditorAndSave = async () => {
    await screen.findByText('The Iron Consortium');
    fireEvent.click(screen.getByRole('button', { name: 'Edit faction: The Iron Consortium' }));
    fireEvent.click(screen.getByRole('button', { name: /^save/i }));
  };

  it('a non-conflict server error renders verbatim through the funnel and never earns the Reload-list action', async () => {
    // Distinct from the component's message-less fallback copy on purpose —
    // the raw bytes must reach the banner untouched.
    saveError = new Error('Server refused the save');
    render(<Factions campaignName="test-campaign" />);
    await openEditorAndSave();

    // A non-transport message rides the plainSaveError funnel untouched —
    // the raw copy is what the user sees (the transport swap itself is pinned
    // in services/ui/saveErrorCopy.test.js; the plain-English transport face
    // in Factions.save-transport-error.test.jsx). The Reload-list action is
    // reserved for genuine conflicts (err.conflict), so it stays absent.
    await screen.findByText('Server refused the save');
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
  });

  it('a live duplicate-name error takes over the 409 banner — copy replaced, stale Reload action removed', async () => {
    // A rival row exists in the loaded list so the live dup guard can fire.
    factionsFixture = [
      { id: 'f1', name: 'The Iron Consortium', influence: 3 },
      { id: 'f2', name: 'Cult of the Deep', influence: 7 },
    ];
    saveError = Object.assign(
      new Error(
        'Faction "The Iron Consortium" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.'
      ),
      { conflict: true }
    );
    render(<Factions campaignName="test-campaign" />);
    await openEditorAndSave();
    await screen.findByRole('button', { name: 'Reload list' });

    fireEvent.change(screen.getByRole('textbox', { name: 'Faction Name *' }), {
      target: { value: 'Cult of the Deep' },
    });

    // The dup copy wins the banner — REPLACING, not stacking, the conflict
    // copy — and the stale conflict's action is gone.
    expect(await screen.findByText('A faction with that name already exists')).toBeInTheDocument();
    expect(screen.queryByText(/NOT saved/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
  });
});