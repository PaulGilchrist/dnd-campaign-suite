// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression lock for bug-ct-409-reopen-reseeds-stale-list-recovery-loop:
// after a concurrent-save 409 the guided recovery ("close, reopen, re-apply")
// used to dead-end — closing the editor never re-fetched the list (the SSE
// refresh was skipped while the modal was open), so the reopen re-seeded the
// stale row (old updatedAt) and saving again repeated the SAME 409 forever.
// Now the missed broadcast (and any rejected save) is consumed on close: the
// list re-fetches and the next reopen seeds a fresh row.
// Scope: this file pins ONLY the stale-list consumption on close plus the
// no-redundant-fetch control. The conflict one-click "Reload list" ladder
// (discard toll, reopen re-seed, re-apply saves 200) lives in
// NPCs.reload-discard-confirm.test.jsx; the end-to-end console census for
// failed saves (component silence + the service's one line per failure) lives
// in NPCs.save-error-single-log.test.jsx; the modal's banner/button contract
// lives in NPCFormModal.test.jsx. Mirrors the mocked service/SSE harness of
// NPCs.sse-sync.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import NPCs from './NPCs';

let capturedHandler = null;
const mockSubscribe = vi.fn((_campaignName, handler) => {
  capturedHandler = handler;
  return () => { capturedHandler = null; };
});

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (...args) => mockSubscribe(...args),
}));

let loadCallCount = 0;
let saveCallCount = 0;
let saveNPCImpl = async () => ({ success: true });
let npcsFixture = [{ name: 'Marta Copperkettle', notes: 'old notes', updatedAt: 1 }];

const CONFLICT_MESSAGE =
  'NPC "Marta Copperkettle" was modified in another tab or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

vi.mock('../../services/npcs/npcsService.js', () => ({
  loadNPCs: vi.fn(async () => {
    loadCallCount += 1;
    return { npcs: npcsFixture };
  }),
  saveNPC: vi.fn(async (...args) => {
    saveCallCount += 1;
    return saveNPCImpl(...args);
  }),
  saveNPCs: vi.fn(async () => ({ success: true })),
  deleteNPC: vi.fn(async () => ({ success: true })),
}));

// Row mock mirrors the list refresh (shows notes) so "stale list" is observable.
vi.mock('./NPCListItem.jsx', () => ({
  default: ({ npc, onEdit }) => (
    <li aria-label={`Edit NPC: ${npc.name}`}>
      <span>{npc.name} {npc.notes}</span>
      <button onClick={() => onEdit(npc)}>Edit</button>
    </li>
  ),
}));

// Modal mock exposes the seeded draft (notes), the inline error banner, the
// conflict "Reload list" action contract, and Save/Cancel wired to the real
// handlers. (The real modal's own rendering is pinned in NPCFormModal.test.jsx.)
vi.mock('./NPCFormModal.jsx', () => ({
  default: ({ formData, setFormData, error, errorConflict, onReloadList, onClose, onSave }) => (
    <div data-testid="npc-form-modal">
      {error ? (
        <div className="npcs-form-error">
          {error}
          {errorConflict && onReloadList ? (
            <button onClick={onReloadList}>Reload list</button>
          ) : null}
        </div>
      ) : null}
      <input
        data-testid="npc-notes-input"
        value={formData?.notes ?? ''}
        onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
      />
      <button onClick={onSave}>Save</button>
      <button onClick={onClose}>Cancel</button>
    </div>
  ),
}));

vi.mock('../../services/npcs/npcCombatService.js', () => ({
  addNPCToInitiative: vi.fn(),
}));

vi.mock('../../services/npcs/npcGenerator.js', () => ({
  generateNPC: vi.fn(async () => ({})),
}));

const renderNPCs = () =>
  render(<NPCs campaignName="test-campaign" onViewInitiative={vi.fn()} />);

describe('NPCs 409-recovery: close refreshes the stale list', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    loadCallCount = 0;
    saveCallCount = 0;
    saveNPCImpl = async () => ({ success: true });
    npcsFixture = [{ name: 'Marta Copperkettle', notes: 'old notes', updatedAt: 1 }];
  });

  it('re-fetches on close after a broadcast was skipped while editing, so a reopen re-seeds the FRESH row', async () => {
    const { findByText } = renderNPCs();
    await findByText(/old notes/);
    expect(loadCallCount).toBe(1);

    // Tab A opens the editor on the stale row.
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.getByTestId('npc-notes-input').value).toBe('old notes');

    // Tab B saves → server broadcasts; the refresh is skipped (draft protected)
    // but the miss is now recorded.
    npcsFixture = [{ name: 'Marta Copperkettle', notes: 'other-tab notes', updatedAt: 2 }];
    capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'updated', name: 'Marta Copperkettle' } });
    expect(screen.getByTestId('npc-notes-input').value).toBe('old notes');
    expect(loadCallCount).toBe(1);

    // The prescribed recovery: CLOSE — this re-fetches the list…
    fireEvent.click(screen.getByText('Cancel'));
    await findByText(/other-tab notes/);
    expect(loadCallCount).toBe(2);

    // …so the REOPEN seeds the fresh row (pre-fix it re-seeded 'old notes'
    // and the next save repeated the same 409 forever). No fetch on reopen.
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.getByTestId('npc-notes-input').value).toBe('other-tab notes');
    expect(loadCallCount).toBe(2);
  });

  it('a rejected save re-fetches on close, and the non-conflict banner omits Reload list', async () => {
    // A plain Error without { conflict: true } — the copy may read like the
    // 409 server copy, but the banner gate and the stale-list mark both key
    // off the rejection itself, not the text.
    saveNPCImpl = async () => { throw new Error(CONFLICT_MESSAGE); };
    renderNPCs();
    await screen.findByText(/old notes/);
    expect(loadCallCount).toBe(1);

    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Save'));

    // Banner preserved with the editor open, no recovery action offered for a
    // non-conflict rejection, and nothing re-fetched while the modal is open.
    await screen.findByText(/NOT saved/);
    expect(screen.getByTestId('npc-form-modal')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload list' })).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // A rejected save proves the server row moved on — closing refreshes.
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(loadCallCount).toBe(2));
  });

  it('does NOT add redundant fetches on a clean close or after a successful save', async () => {
    const { findByText } = renderNPCs();
    await findByText(/old notes/);
    expect(loadCallCount).toBe(1);

    // Clean close with nothing missed: still just the mount load.
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(screen.queryByTestId('npc-form-modal')).not.toBeInTheDocument());
    expect(loadCallCount).toBe(1);

    // Successful save reloads exactly once (save path) and close adds nothing.
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(screen.queryByTestId('npc-form-modal')).not.toBeInTheDocument());
    expect(saveCallCount).toBe(1);
    expect(loadCallCount).toBe(2);
  });
});