// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:18:59
// Lane-isolation contract for the Drafts panel SSE merge (backlog 2026-12-07
// drafts-panel-fanout, payload adoption 2026-12-07): mounting the panel loads
// EVERY kind in one full loadDrafts, but a `<kind>-list-<campaign>` SSE frame
// ADOPTS its payload into ONLY the lane its key names — staging/deleting one
// settlement draft fans neither a multi-kind reload NOR a merge into any other
// lane.
//
// SCOPE (trimmed 2026-12-26 — do not re-add what siblings already pin): the
// frame-action wiring (created/updated/deleted), other-key/campaign ignores,
// the busy-skip and subscribe/unmount live in CampaignBuilder.sse-sync.test.jsx;
// the `replaced` recompute and the payload-missing producer-bug rejection live
// in CampaignBuilder.list-frame-adoption.test.jsx; the merge semantics
// (upsert/renamed/self-echo/draft-filter) are unit-pinned in
// src/services/ui/listFrameAdoption.test.js. What is UNIQUE here: (a) the
// per-kind sweep — every DRAFT_KINDS lane routes its frame and its
// DRAFT_ID_OF identity (uuid / name / maps slug-fallback) into its own lane
// with same-tick functional composition (no clobber, one lane provably
// untouched until its own frame lands) and ZERO follow-up loads, and (b) a
// frame landing while no groups are mounted (failed mount load) falls back to
// the full reload instead of merging into nothing.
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
// full load (frames never fetch). `failNextFullLoad` arms (b).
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

  it('every kind\'s promote frame adopts into ONLY its own lane — same-tick frames compose, zero re-fetch', async () => {
    const { findByText } = renderBuilder();
    await findByText('Draft settlements');
    // Mount contract: ONE full load, every lane rendered from it.
    expect(loadCalls).toEqual([null]);
    for (const { kind } of DRAFT_KINDS) {
      expect(screen.getByText(`Draft ${kind}`)).toBeInTheDocument();
    }

    // Another tab approves one draft in every kind but the last, all in the
    // same tick: the save lanes broadcast the promoted rows and each frame
    // retires its OWN lane's draft row from the payload alone — the lanes
    // compose functionally, none clobbers another, and the still-untouched
    // last lane keeps rendering until its own frame lands.
    const kinds = DRAFT_KINDS.map(({ kind }) => kind);
    const firstWave = kinds.slice(0, -1);
    const lastKind = kinds[kinds.length - 1];
    for (const kind of firstWave) {
      capturedHandler({ key: `${kind}-list-test-campaign`, data: promoteFrame(kind) });
    }

    await waitFor(() => {
      for (const kind of firstWave) {
        expect(screen.queryByText(`Draft ${kind}`)).toBeNull();
      }
    });
    expect(screen.getByText(`Draft ${lastKind}`)).toBeInTheDocument();

    // The last lane's own frame retires it too — and NOTHING re-fetched:
    // every mutation rode its frame (one mount load for the whole run).
    capturedHandler({ key: `${lastKind}-list-test-campaign`, data: promoteFrame(lastKind) });
    await waitFor(() => expect(screen.queryByText(`Draft ${lastKind}`)).toBeNull());
    expect(loadCalls).toEqual([null]);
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
