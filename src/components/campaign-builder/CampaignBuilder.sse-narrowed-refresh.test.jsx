// Narrowed broadcast refresh contract (backlog 2026-12-07 drafts-panel-fanout):
// mounting the Drafts panel still loads EVERY kind in one full loadDrafts, but
// a `<kind>-list-<campaign>` SSE frame re-fetches ONLY the lane its key names —
// staging/deleting one settlement draft must not fan a full multi-kind reload
// into every open Drafts tab. Pins: (a) initial-mount full load, (b) per-frame
// narrowed dispatch for every DRAFT_KINDS lane, (c) same-tick frames of two
// kinds compose (functional merge, neither lane clobbers the other), and
// (d) a frame landing while no groups are mounted (failed mount load) falls
// back to the full reload instead of merging into nothing.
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

// loadDrafts call log shaped like the real service contract: `null` = full
// load (no kinds argument), `['kind']` = narrowed refresh whose RESULT carries
// only the named key. `failNextFullLoad` arms the failed-mount-load scenario.
let loadCalls = [];
let groupsFixture = {};
let failNextFullLoad = false;

vi.mock('../../services/campaign/draftActions.js', async () => {
  const actual = await vi.importActual('../../services/campaign/draftActions.js');
  return {
    ...actual,
    loadDrafts: vi.fn(async (_c, kinds) => {
      loadCalls.push(kinds ? [...kinds] : null);
      if (!kinds && failNextFullLoad) throw new Error('campaign offline');
      const full = JSON.parse(JSON.stringify(groupsFixture));
      return kinds ? Object.fromEntries(kinds.map(k => [k, full[k] ?? []])) : full;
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
const oneDraftPerKind = () => Object.fromEntries(
  DRAFT_KINDS.map(({ kind }) => [kind, [{ name: `Draft ${kind}`, draft: true }]])
);

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

describe('CampaignBuilder narrowed SSE refresh', () => {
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

  it('initial mount loads every kind in ONE full load (no kinds argument)', async () => {
    const { findByText } = renderBuilder();
    await findByText('Draft settlements');
    expect(loadCalls).toEqual([null]);
    // Every lane rendered from that single full load.
    for (const { kind } of DRAFT_KINDS) {
      expect(screen.getByText(`Draft ${kind}`)).toBeInTheDocument();
    }
  });

  it.each(DRAFT_KINDS.map(({ kind }) => [kind]))(
    '%s-list frame re-fetches ONLY the %s lane',
    async (kind) => {
      const { findByText } = renderBuilder();
      await findByText('Draft settlements');
      expect(loadCalls).toEqual([null]);

      // Server truth changed for ONE lane (an external PUT/DELETE staged or
      // retired a draft row there).
      groupsFixture = { ...groupsFixture, [kind]: [] };
      capturedHandler({
        key: `${kind}-list-test-campaign`,
        data: { action: 'updated', name: `Draft ${kind}` },
      });

      await waitFor(() => expect(screen.queryByText(`Draft ${kind}`)).toBeNull());
      // Exactly ONE follow-up load, narrowed to the frame's kind.
      expect(loadCalls).toEqual([null, [kind]]);
      // No other lane goes stale: its draft row keeps rendering untouched.
      const other = DRAFT_KINDS.find(({ kind: k }) => k !== kind).kind;
      expect(screen.getByText(`Draft ${other}`)).toBeInTheDocument();
    }
  );

  it('same-tick frames of two kinds compose — neither merge clobbers the other', async () => {
    const { findByText } = renderBuilder();
    await findByText('Draft settlements');

    groupsFixture = { ...groupsFixture, settlements: [], npcs: [] };
    capturedHandler({ key: 'settlements-list-test-campaign', data: { action: 'deleted' } });
    capturedHandler({ key: 'npcs-list-test-campaign', data: { action: 'deleted' } });

    await waitFor(() => expect(screen.queryByText('Draft settlements')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Draft npcs')).toBeNull());
    // Two narrowed loads, no full reload, and both lanes dropped independently.
    expect(loadCalls).toEqual([null, ['settlements'], ['npcs']]);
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
    capturedHandler({ key: 'settlements-list-test-campaign', data: { action: 'created' } });
    await waitFor(() => expect(loadCalls).toEqual([null, null]));
    await findByText('Draft settlements');
  });
});
