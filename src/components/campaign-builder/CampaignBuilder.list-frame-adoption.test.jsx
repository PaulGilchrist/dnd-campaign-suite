// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:14:58
// Payload-adoption lock (improve 2026-12-07 drafts-approve-payload-adoption,
// backlog run-BN bullet): the `<kind>-list` SSE frames carry the mutation
// itself (listFrameAdoption contract), so the mounted Drafts panel merges row
// arrivals/retirements straight into its groups — the frame-class-wide
// whole-list re-fetch that the fanout narrowing (985ea0730) left behind is
// GONE. Every case asserts the list loader (loadDrafts, the panel's ONLY
// route to a lane GET) stays at its single mount call.
//
// SCOPE (trimmed 2026-12-26 — do not re-add what siblings already pin):
// the created/updated/deleted frame wiring, per-lane isolation, busy-skip
// and failed-mount fallback live in CampaignBuilder.sse-sync.test.jsx and
// CampaignBuilder.sse-narrowed-refresh.test.jsx; the merge semantics
// (upsert/renamed/deleted/replaced/self-echo/draft-filter) are unit-pinned
// in src/services/ui/listFrameAdoption.test.js. What is UNIQUE here:
// (a) the whole-array `replaced` lane recompute end-to-end (the uuid-array
// kinds' POST lane), and (b) the producer-bug rejection — a row-mutating
// frame missing its payload logs and changes NOTHING, with NO refetch
// fallback (no-legacy law: the payload is always sufficient).
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let capturedHandler = null;
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (_campaignName, handler) => {
    capturedHandler = handler;
    return () => { capturedHandler = null; };
  },
}));

let loadCallCount = 0;
let groupsFixture = {};

vi.mock('../../services/campaign/draftActions.js', async () => {
  const actual = await vi.importActual('../../services/campaign/draftActions.js');
  return {
    ...actual,
    loadDrafts: vi.fn(async () => {
      loadCallCount += 1;
      return JSON.parse(JSON.stringify(groupsFixture));
    }),
    approveDraft: vi.fn(),
    rejectDraft: vi.fn(),
  };
});

// The embedded designer section probes AI status on mount — off here.
vi.mock('../../services/ai/aiClient.js', () => ({
  getAiStatus: vi.fn(async () => ({ configured: false })),
  loadDesignerConversation: vi.fn(async () => ({ messages: [] })),
  saveDesignerPendingPlan: vi.fn(async () => ({ ok: true })),
  designerChat: vi.fn(), designerPlan: vi.fn(), designerGenerate: vi.fn(),
}));

import { loadDrafts } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

describe('CampaignBuilder list-frame payload adoption', () => {
  let consoleError;
  beforeEach(() => {
    capturedHandler = null;
    loadCallCount = 0;
    // One draft quest doubles as the mount barrier for every case.
    groupsFixture = {
      ...emptyGroups(),
      quests: [{ id: 'q0', name: 'BN Stale Quest', draft: true }],
    };
    loadDrafts.mockClear();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('replaced frame recomputes the lane from its rows payload — prior rows discarded, draft filter applied, ZERO loader calls', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('BN Stale Quest');
    expect(loadCallCount).toBe(1);

    // The quests lane's whole-array POST lane broadcasts a replaced frame:
    // one live row and one freshly staged draft.
    capturedHandler({
      key: 'quests-list-test-campaign',
      data: {
        action: 'replaced',
        rows: [
          { id: 'q1', name: 'Live Quest', updatedAt: 1 },
          { id: 'q2', name: 'Fresh Draft', draft: true, updatedAt: 1 },
        ],
      },
    });

    // The payload REPLACES the lane: the draft lands, the live row is
    // filtered out of the drafts panel, and the lane's PRIOR row (the mount
    // barrier) is discarded — replaced recomputes, it never merges.
    await findByText('Fresh Draft');
    expect(queryByText('Live Quest')).toBeNull();
    expect(queryByText('BN Stale Quest')).toBeNull();
    expect(loadCallCount).toBe(1);

    // Approving the draft quest re-POSTs the whole array: every row is now
    // live → the quests lane empties itself.
    capturedHandler({
      key: 'quests-list-test-campaign',
      data: { action: 'replaced', rows: [{ id: 'q1', name: 'Live Quest' }, { id: 'q2', name: 'Fresh Draft', updatedAt: 3 }] },
    });
    await waitFor(() => expect(queryByText('Fresh Draft')).toBeNull());
    expect(loadCallCount).toBe(1);
  });

  it('a row-mutating frame WITHOUT its payload logs exactly once and leaves state untouched (no refetch fallback)', async () => {
    const { findByText } = renderBuilder();
    await findByText('BN Stale Quest');

    // Producer-bug frame: `created` with no row. No fetch fallback exists —
    // the merge surfaces the defect and changes nothing.
    act(() => {
      capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'created' } });
    });

    const defectLogs = consoleError.mock.calls
      .filter(([msg]) => String(msg).includes('without a row payload'));
    expect(defectLogs).toHaveLength(1);
    expect(loadCallCount).toBe(1);
    expect(screen.getByText('BN Stale Quest')).toBeInTheDocument();
  });
});