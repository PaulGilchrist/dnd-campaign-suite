// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-07: 2026-12-07
// Live-sync contract for the Campaign Builder drafts panel (improve
// drafts-panel-no-live-sync; payload adoption 2026-12-07): approve/reject
// travel through each kind's normal save/delete lane, which already
// broadcasts `<kind>-list-<campaign>` (server/routes/{factions,settlements,
// npcs,quests,encounters,sessions,maps}.js). Every such frame now carries the
// row MUTATION (listFrameAdoption contract), so the mounted panel MERGES it
// into the named lane — no whole-list re-fetch (see
// CampaignBuilder.list-frame-adoption.test.jsx for the zero-load lock).
// Events on other keys/campaigns are ignored, and merges are skipped while
// this tab has an action in flight (runAction reloads when it completes).
// Mirrors Settlements.sse-sync.test.jsx. Connects through the ONE shared SSE
// client (subscribeToSSE via <Subscriber>), never a raw EventSource.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
let groupsFixture = {};
const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});

let resolveApprove = null;

vi.mock('../../services/campaign/draftActions.js', async () => {
  const actual = await vi.importActual('../../services/campaign/draftActions.js');
  return {
    ...actual,
    loadDrafts: vi.fn(async () => {
      loadCallCount += 1;
      return JSON.parse(JSON.stringify(groupsFixture));
    }),
    approveDraft: vi.fn(),
    rejectDraft: vi.fn(async () => {}),
  };
});

// The embedded designer section probes AI status on mount — off here.
vi.mock('../../services/ai/aiClient.js', () => ({
  getAiStatus: vi.fn(async () => ({ configured: false })),
  loadDesignerConversation: vi.fn(async () => ({ messages: [] })),
  saveDesignerPendingPlan: vi.fn(async () => ({ ok: true })),
  designerChat: vi.fn(), designerPlan: vi.fn(), designerGenerate: vi.fn(),
}));

import { loadDrafts, approveDraft } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const withDraft = () => ({
  ...emptyGroups(),
  settlements: [{ name: 'Mudport', size: 'village', draft: true }],
  factions: [{ id: 'f1', name: 'Cult of the Frostmaw', draft: true }],
});

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

describe('CampaignBuilder drafts SSE sync', () => {
  beforeEach(() => {
    mockSubscribe.mockClear();
    capturedHandler = null;
    unsubscribeCalls = 0;
    loadCallCount = 0;
    groupsFixture = withDraft();
    resolveApprove = null;
    approveDraft.mockReset().mockImplementation(
      () => new Promise(resolve => { resolveApprove = resolve; })
    );
    loadDrafts.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('subscribes through the shared SSE client on mount and unsubscribes on unmount', async () => {
    const { findByText, unmount } = renderBuilder();
    await findByText('Mudport');
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockSubscribe).toHaveBeenCalledWith('test-campaign', expect.any(Function));

    unmount();
    expect(unsubscribeCalls).toBe(1);
    expect(capturedHandler).toBeNull();
  });

  it('drops a row live when another tab approves it (settlements-list updated frame, zero re-fetch)', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('Mudport');
    expect(loadCallCount).toBe(1);

    // Tab B approves Mudport: the save lane broadcasts the PROMOTED row
    // (draft flag gone) — the panel retires its draft row by adopting the
    // payload, no loadDrafts.
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: { action: 'updated', id: 'Mudport', row: { name: 'Mudport', size: 'village', updatedAt: 2 } },
    });

    await waitFor(() => expect(queryByText('Mudport')).toBeNull());
    expect(loadCallCount).toBe(1);
    // Unaffected kind still renders.
    expect(screen.getByText('Cult of the Frostmaw')).toBeInTheDocument();
  });

  it('drops a row live when another tab rejects it (factions-list deleted frame) and lands new drafts (encounters-list created frame)', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('Cult of the Frostmaw');

    capturedHandler({
      key: 'factions-list-test-campaign',
      data: { action: 'deleted', id: 'f1' },
    });

    await waitFor(() => expect(queryByText('Cult of the Frostmaw')).toBeNull());
    expect(loadCallCount).toBe(1);

    // And a NEW draft appearing elsewhere shows up too (created frame
    // carrying the drafted row).
    capturedHandler({
      key: 'encounters-list-test-campaign',
      data: {
        action: 'created',
        id: 'Ferry Ambush',
        row: { name: 'Ferry Ambush', savedAt: 'now', draft: true },
      },
    });
    await findByText('Ferry Ambush');
    expect(loadCallCount).toBe(1);
  });

  it('ignores SSE events from other keys/campaigns', async () => {
    const { findByText } = renderBuilder();
    await findByText('Mudport');

    capturedHandler({ key: 'settlements-list-other-campaign', data: { action: 'updated' } });
    capturedHandler({ key: 'notes-list-test-campaign', data: { action: 'created' } });
    capturedHandler({ key: 'campaigns-changedata', data: {} });
    capturedHandler(null);

    expect(loadCallCount).toBe(1);
  });

  it('skips merges while this tab has an approve in flight, and the action reload covers the miss', async () => {
    const { findByText } = renderBuilder();
    await findByText('Mudport');
    const factionName = screen.getByText('Cult of the Frostmaw');
    const row = factionName.closest('.campaign-builder-row');

    fireEvent.click(row.querySelector('button.ct-btn-primary'));
    await waitFor(() => expect(approveDraft).toHaveBeenCalled());

    // Approve still pending (busy) — a remote broadcast must NOT merge
    // concurrently (the action's own reload lands the final state anyway).
    groupsFixture = { ...withDraft(), settlements: [] };
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: { action: 'updated', id: 'Mudport', row: { name: 'Mudport', size: 'village', updatedAt: 2 } },
    });
    expect(loadCallCount).toBe(1);

    // Completing the approve reloads — which also picks up the missed event.
    resolveApprove();
    await waitFor(() => expect(loadCallCount).toBe(2));
    await waitFor(() => expect(screen.queryByText('Mudport')).toBeNull());
  });
});
