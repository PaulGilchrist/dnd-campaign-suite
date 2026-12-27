// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:17:55
// Live-sync guardrails for the Campaign Builder drafts panel (trimmed
// 2026-12-26 — test-maintain audit). Per-kind frame ADOPTION mechanics live
// in siblings: the updated/deleted/created frames merge into their lane with
// zero re-fetch in CampaignBuilder.sse-narrowed-refresh.test.jsx (it.each
// over every kind), .error-persistence.test.jsx (created frame lands a new
// draft) and .list-frame-adoption.test.jsx (replaced + missing-payload
// defect). What is UNIQUE here: (a) the panel connects through the ONE
// shared SSE client (subscribeToSSE via <Subscriber>, never a raw
// EventSource) and unsubscribes on unmount, (b) frames naming other
// keys/campaigns are ignored WITHOUT touching rows or the loader, and
// (c) merges are skipped while this tab has an action in flight — the
// action's own completing reload covers the missed frame (runAction).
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

  it('ignores SSE events from other keys/campaigns — rows and loader untouched', async () => {
    const { findByText } = renderBuilder();
    await findByText('Mudport');

    // Fully-formed frames that WOULD mutate state if the key/campaign guard
    // were broken: a retirement of Mudport under another campaign's key, and
    // a new draft under a non-list key of this campaign.
    capturedHandler({
      key: 'settlements-list-other-campaign',
      data: { action: 'updated', id: 'Mudport', row: { name: 'Mudport', updatedAt: 2 } },
    });
    capturedHandler({
      key: 'notes-list-test-campaign',
      data: { action: 'created', id: 'Probe', row: { name: 'Probe', draft: true } },
    });
    capturedHandler({ key: 'campaigns-changedata', data: {} });
    capturedHandler(null);

    // Nothing merged: the draft still renders, no phantom row appeared, and
    // the loader was never called (merges never fetch — a broken guard would
    // drop the row silently, so the render check is the discriminator).
    expect(screen.getByText('Mudport')).toBeInTheDocument();
    expect(screen.queryByText('Probe')).toBeNull();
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