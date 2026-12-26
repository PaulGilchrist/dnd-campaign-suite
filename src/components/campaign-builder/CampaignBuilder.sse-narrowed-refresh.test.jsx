// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-07: 2026-12-07
// Lane-isolation contract for the Drafts panel SSE merge (backlog 2026-12-07
// drafts-panel-fanout, payload adoption 2026-12-07): mounting the panel loads
// EVERY kind in one full loadDrafts, but a `<kind>-list-<campaign>` SSE frame
// now ADOPTS its payload into ONLY the lane its key names — staging/deleting
// one settlement draft fans neither a multi-kind reload NOR a merge into any
// other lane. Pins: (a) initial-mount full load, (b) per-frame lane-isolated
// adoption for every DRAFT_KINDS lane with ZERO follow-up loads, (c) same-tick
// frames of two kinds compose (functional merge, neither lane clobbers the
// other), and (d) a frame landing while no groups are mounted (failed mount
// load) falls back to the full reload instead of merging into nothing.
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

let capturedHandler = null;
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (_campaignName, handler) => {
    capturedHandler = handler;
    return () => { capturedHandler = null; };
  },
}));

// loadDrafts call log — the panel calls it ONLY for a mount/failed-mount
// full load (frames never fetch). `failNextFullLoad` arms (d).
let loadCalls = [];
let groupsFixture = {};
let failNextFullLoad = false;

vi.mock('../../services/campaign/draftActions.js', async () => {
  const actual = await vi.importActual('../../services/campaign/draftActions.js');
  return {
    ...actual,
    loadDrafts: vi.fn(async () => {
      loadCalls.push(null);
      if (failNextFullLoad) throw new Error('campaign offline');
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

import { DRAFT_KINDS, loadDrafts } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

// One draft row per kind — enough for DraftRow to render its name chip.
// uuid-array kinds (factions/quests) carry the id their lane frames use.
const oneDraftPerKind = () => Object.fromEntries(
  DRAFT_KINDS.map(({ kind }) => [
    kind,
    [{ ...(kind === 'factions' || kind === 'quests' ? { id: `d-${kind}` } : {}), name: `Draft ${kind}`, draft: true }],
  ])
);

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

// The promoted (draft flag stripped) row the kind's lane broadcasts when
// another tab approves the draft row oneDraftPerKind() mounts.
const promoteFrame = (kind) => ({
  action: 'updated',
  id: kind === 'factions' || kind === 'quests' ? `d-${kind}` : `Draft ${kind}`,
  row: {
    ...(kind === 'factions' || kind === 'quests' ? { id: `d-${kind}` } : {}),
    name: `Draft ${kind}`,
    updatedAt: 2,
  },
});

describe('CampaignBuilder lane-isolated SSE adoption', () => {
  beforeEach(() => {
    capturedHandler = null;
    loadCalls = [];
    groupsFixture = oneDraftPerKind();
    failNextFullLoad = false;
    loadDrafts.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('initial mount loads every kind in ONE full load', async () => {
    const { findByText } = renderBuilder();
    await findByText('Draft settlements');
    expect(loadCalls).toEqual([null]);
    // Every lane rendered from that single full load.
    for (const { kind } of DRAFT_KINDS) {
      expect(screen.getByText(`Draft ${kind}`)).toBeInTheDocument();
    }
  });

  it.each(DRAFT_KINDS.map(({ kind }) => [kind]))(
    '%s-list frame adopts into ONLY the %s lane — zero re-fetch',
    async (kind) => {
      const { findByText } = renderBuilder();
      await findByText('Draft settlements');
      expect(loadCalls).toEqual([null]);

      // Another tab approves this kind's draft: the save lane broadcasts the
      // promoted row; the panel retires the draft row from the payload alone.
      capturedHandler({ key: `${kind}-list-test-campaign`, data: promoteFrame(kind) });

      await waitFor(() => expect(screen.queryByText(`Draft ${kind}`)).toBeNull());
      // ZERO follow-up loads — the mutation rode the frame.
      expect(loadCalls).toEqual([null]);
      // No other lane is touched: its draft row keeps rendering untouched.
      const other = DRAFT_KINDS.find(({ kind: k }) => k !== kind).kind;
      expect(screen.getByText(`Draft ${other}`)).toBeInTheDocument();
    }
  );

  it('same-tick frames of two kinds compose — neither merge clobbers the other', async () => {
    const { findByText } = renderBuilder();
    await findByText('Draft settlements');

    capturedHandler({ key: 'settlements-list-test-campaign', data: { action: 'deleted', id: 'Draft settlements' } });
    capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'deleted', id: 'Draft npcs' } });

    await waitFor(() => expect(screen.queryByText('Draft settlements')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Draft npcs')).toBeNull());
    // Zero loads at all, and both lanes dropped independently.
    expect(loadCalls).toEqual([null]);
    // Third lane untouched.
    expect(screen.getByText('Draft quests')).toBeInTheDocument();
  });

  it('a frame after a failed mount load falls back to the full reload', async () => {
    failNextFullLoad = true;
    const { findByRole, findByText } = renderBuilder();
    await findByRole('alert');
    expect(loadCalls).toEqual([null]);
    failNextFullLoad = false;

    // Groups never mounted (the full load rejected) — there is nothing to
    // merge a single lane into, so the frame must trigger a FULL re-load.
    capturedHandler({ key: 'settlements-list-test-campaign', data: { action: 'created', id: 'X', row: { name: 'X', draft: true } } });
    await waitFor(() => expect(loadCalls).toEqual([null, null]));
    await findByText('Draft settlements');
  });
});
