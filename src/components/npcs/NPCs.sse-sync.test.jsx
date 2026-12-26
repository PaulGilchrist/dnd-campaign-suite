// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Live-sync contract for the NPCs manager: every npcs-list-<campaign> SSE
// frame (server/routes/npcs.js publishes created/updated/renamed/deleted/
// replaced carrying the row mutation — listFrameAdoption contract) MERGES into
// the mounted list with zero re-fetches, and frames from any other key or
// campaign are ignored outright. Events are skipped while the edit modal is
// open so a draft in progress is never disturbed — but the missed broadcast
// is applied on close (even through the dirty-draft discard toll) so a
// reopened editor never re-seeds a stale row. Connects through the ONE shared
// SSE client (subscribeToSSE), never a raw EventSource. Frame-merge semantics
// themselves are unit-pinned in services/ui/listFrameAdoption.test.js; the
// skip/close recovery against a REJECTED SAVE lives in
// NPCs.stale-list-recovery.test.jsx.
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import NPCs from './NPCs';

let capturedHandler = null;
let unsubscribeCalls = 0;
const mockSubscribe = vi.fn((_campaignName, handler) => {
  capturedHandler = handler;
  return () => {
    capturedHandler = null;
    unsubscribeCalls += 1;
  };
});

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (...args) => mockSubscribe(...args),
}));

let loadCallCount = 0;
let npcsFixture = [{ name: 'Bardima', race: 'Half-Elf' }];

// loadNPCs drives every list assertion here; the save/stub exports only need
// to exist so NPCs.jsx's imports resolve against this module mock.
vi.mock('../../services/npcs/npcsService.js', () => ({
  loadNPCs: vi.fn(async () => {
    loadCallCount += 1;
    return { npcs: npcsFixture };
  }),
  saveNPC: vi.fn(async () => ({ success: true })),
  saveNPCs: vi.fn(async () => ({ success: true })),
  deleteNPC: vi.fn(async () => ({ success: true })),
}));

vi.mock('./NPCListItem.jsx', () => ({
  default: ({ npc, onEdit }) => (
    <li aria-label={`Edit NPC: ${npc.name}`}>
      <span>{npc.name}</span>
      <button onClick={() => onEdit(npc)}>Edit</button>
    </li>
  ),
}));

vi.mock('./NPCFormModal.jsx', () => ({
  default: ({ formData, setFormData, onClose }) => (
    <div data-testid="npc-form-modal">
      <input
        data-testid="npc-name-input"
        value={formData?.name || ''}
        onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
      />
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

describe('NPCs live SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    npcsFixture = [{ name: 'Bardima', race: 'Half-Elf' }];
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', () => {
    const { unmount } = renderNPCs();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
    expect(capturedHandler).toBeNull();
  });

  it('merges only this campaign\'s npcs-list frames live — created/deleted apply with zero re-fetches, foreign keys and campaigns are ignored', async () => {
    const { findByText } = renderNPCs();
    await findByText('Bardima');
    expect(loadCallCount).toBe(1);

    // This campaign's created frame: the row merges into the mounted list.
    capturedHandler({
      key: 'npcs-list-test-campaign',
      data: { action: 'created', id: 'QA Sync NPC A', row: { name: 'QA Sync NPC A', race: 'Human' } },
    });
    await findByText('QA Sync NPC A');
    expect(loadCallCount).toBe(1);

    // Foreign frames — another campaign, another list kind, even carrying a
    // full row payload — never touch this list. (A payload-rich intruder row
    // is what makes the key guard observable: a rowless frame would be a
    // no-op merge even if the guard were removed.)
    capturedHandler({ key: 'npcs-list-other-campaign', data: { action: 'created', id: 'Intruder', row: { name: 'Intruder' } } });
    capturedHandler({ key: 'maps-list-test-campaign', data: { action: 'created', id: 'Intruder', row: { name: 'Intruder' } } });
    capturedHandler(null);
    await findByText('QA Sync NPC A'); // flush any stray update before the absence check
    expect(screen.queryByText('Intruder')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // The deleted frame retires exactly the addressed row.
    capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'deleted', id: 'Bardima' } });
    await waitFor(() =>
      expect(screen.queryByLabelText('Edit NPC: Bardima')).not.toBeInTheDocument()
    );
    // Bardima retired, the payload-created row still mounted.
    expect(screen.getByLabelText('Edit NPC: QA Sync NPC A')).toBeInTheDocument();
    expect(loadCallCount).toBe(1);
  });

  it('skips adoptions while the edit form is open, then applies the missed event on close', async () => {
    renderNPCs();
    await screen.findByText('Bardima');

    fireEvent.click(screen.getByText('Edit'));
    const nameInput = await screen.findByTestId('npc-name-input');
    fireEvent.change(nameInput, { target: { value: 'Draft Name Mid-Edit' } });

    // A broadcast arriving mid-edit is noted, not merged: the draft is
    // untouched and the row does NOT land in the list behind the editor.
    npcsFixture = [...npcsFixture, { name: 'QA Sync NPC A', race: 'Human' }];
    capturedHandler({
      key: 'npcs-list-test-campaign',
      data: { action: 'created', id: 'QA Sync NPC A', row: { name: 'QA Sync NPC A', race: 'Human' } },
    });
    await screen.findByText('Bardima'); // flush, then prove the skip is real
    expect(nameInput.value).toBe('Draft Name Mid-Edit');
    expect(screen.queryByLabelText('Edit NPC: QA Sync NPC A')).not.toBeInTheDocument();
    expect(loadCallCount).toBe(1);

    // Closing consumes the skipped broadcast immediately — the list must never
    // stay stale so a reopened editor re-seeds a fresh row (409 recovery).
    // The draft is dirty, so Cancel routes through the shared keep/discard
    // toll (copy covered in useReloadGuard tests); accepting it must still
    // apply the missed broadcast — the flag survives the async gate.
    fireEvent.click(screen.getByText('Cancel'));
    const toll = await screen.findByRole('dialog', { name: 'Discard Changes?' });
    fireEvent.click(within(toll).getByRole('button', { name: 'Yes, Discard' }));
    await screen.findByLabelText('Edit NPC: QA Sync NPC A');
    expect(loadCallCount).toBe(2);
    expect(screen.queryByTestId('npc-form-modal')).not.toBeInTheDocument();

    // Events arriving with the modal closed keep adopting live — zero loads.
    capturedHandler({
      key: 'npcs-list-test-campaign',
      data: { action: 'created', id: 'QA Sync NPC B', row: { name: 'QA Sync NPC B', race: 'Human' } },
    });
    await screen.findByLabelText('Edit NPC: QA Sync NPC B');
    expect(loadCallCount).toBe(2);
  });
});
