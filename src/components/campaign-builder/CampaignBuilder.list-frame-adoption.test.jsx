// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-07: 2026-12-07
// Payload-adoption lock (improve 2026-12-07 drafts-approve-payload-adoption,
// backlog run-BN bullet): the `<kind>-list` SSE frames carry the mutation
// itself (listFrameAdoption contract), so the mounted Drafts panel merges
// row arrivals/retirements straight into its groups — the frame-class-wide
// whole-list re-fetch that the fanout narrowing (985ea0730) left behind is
// GONE. Every case asserts the list loader (loadDrafts, the panel's ONLY
// route to a lane GET) stays at its single mount call.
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
    groupsFixture = {
      ...emptyGroups(),
      settlements: [{ name: 'BN Draft Haven', size: 'village', draft: true }],
    };
    loadDrafts.mockClear();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('created frame with a draft row lands it live with ZERO loader calls', async () => {
    const { findByText } = renderBuilder();
    await findByText('BN Draft Haven');
    expect(loadCallCount).toBe(1);

    capturedHandler({
      key: 'npcs-list-test-campaign',
      data: {
        action: 'created',
        id: 'BN Draft Guide',
        row: { name: 'BN Draft Guide', race: 'Human', draft: true, updatedAt: 1 },
      },
    });

    await findByText('BN Draft Guide');
    expect(loadCallCount).toBe(1);
  });

  it('updated frame for a promoted row retires the draft row live with ZERO loader calls', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('BN Draft Haven');

    // Approve in the other tab: the PUT-upsert lane broadcasts the promoted
    // row (draft flag stripped, like the BN witness
    // `BN Draft Haven…` → promoted village row).
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: {
        action: 'updated',
        id: 'BN Draft Haven',
        row: { name: 'BN Draft Haven', size: 'village', population: '120 souls', updatedAt: 2 },
      },
    });

    await waitFor(() => expect(queryByText('BN Draft Haven')).toBeNull());
    expect(loadCallCount).toBe(1);
  });

  it('replaced frame recomputes the lane from its rows payload (draft filter applied)', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('BN Draft Haven');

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

    await findByText('Fresh Draft');
    expect(queryByText('Live Quest')).toBeNull();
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

  it('renamed frame moves a draft row to its new identity with ZERO loader calls', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('BN Draft Haven');

    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: {
        action: 'renamed',
        id: 'BN Draft Haven',
        row: { name: 'BN Renamed Haven', size: 'village', draft: true, updatedAt: 2 },
      },
    });

    await findByText('BN Renamed Haven');
    expect(queryByText('BN Draft Haven')).toBeNull();
    expect(loadCallCount).toBe(1);
  });

  it('a row-mutating frame WITHOUT its payload logs once and leaves state untouched', async () => {
    const { findByText } = renderBuilder();
    await findByText('BN Draft Haven');

    // Producer-bug frame: `created` with no row. No fetch fallback exists —
    // the merge surfaces the defect and changes nothing.
    act(() => {
      capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'created' } });
    });

    expect(
      consoleError.mock.calls.some(([msg]) => String(msg).includes('without a row payload'))
    ).toBe(true);
    expect(loadCallCount).toBe(1);
    expect(screen.getByText('BN Draft Haven')).toBeInTheDocument();
  });
});
