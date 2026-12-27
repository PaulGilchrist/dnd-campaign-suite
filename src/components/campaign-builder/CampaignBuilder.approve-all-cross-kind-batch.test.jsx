// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 21:17:20
// Regression (bug-campaignbuilder-approve-all-cross-kind-batch-erased-by-
// sibling-reload): the header "Approve all (n)" fires one approveAll per kind
// CONCURRENTLY. When two kinds both fail, the first-completing kind's batch
// sentence used to be wiped mid-gesture by the sibling kind's still-in-flight
// runAction step — its plain reload() opened with setError(null), erasing the
// banner the accumulate branch had just landed (live: only the npcs sentence
// survived; the settlements refusal went invisible and the banner implied the
// settlement row WAS saved). Deferred batch steps now reload with keepError,
// so the gesture-boundary setError(null) at the top of approveAll is the only
// clear and the multi-kind CONCAT branch survives. Mirrors
// CampaignBuilder.approve-all-batch-errors.test.jsx render/mock setup.
//
// Strengthened 2026-12-26 (test audit): the SUCCESS-path face was ungated —
// microtask order let the npc success reload's clear land on a still-null
// banner, so it passed even if the success-path reload dropped keepError. It
// now parks the npc success until the settlements banner is LIVE on screen,
// making an erasing success reload fail deterministically. Cross-file map
// (verified 2026-12-26, nothing here duplicated elsewhere): single-kind
// mid-loop erasure → approve-all-batch-errors (which delegates multi-failure
// accumulation HERE); success-line lifecycle → approve-all-success-disclosure
// (parks the FAILING kind to protect the success line — the mirror image of
// the parked SUCCESS here); single-row SSE persistence → error-persistence.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// No SSE events are fired in this file — the batch reload lanes (the bug's
// eraser) are what's under test, so the subscriber is a plain no-op.
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let groupsFixture = {};
const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});
// Two failing kinds: settlements (1 row, fails FIRST) and npcs (2 rows).
// The npc gate below parks the npc loop mid-flight so the settlements batch
// lands WHILE the npc kind is still looping — the exact interleaving the live
// bug hinged on.
const withCrossKindBatch = () => ({
  ...emptyGroups(),
  settlements: [{ name: 'QAC Hollow', draft: true }],
  npcs: [
    { id: 'n1', name: 'QAC Broken Drummer', draft: true },
    { id: 'n2', name: 'QAC Kind Word', draft: true },
  ],
});
const SETTLEMENT_ERR = 'Not approved — rumors entry 1 of settlement draft ' +
  '“QAC Hollow” is not plain text — rumor entries must be plain strings.';
const NPC1_ERR = 'Not approved — actions entry 1 of npc draft ' +
  '“QAC Broken Drummer” is missing "description".';
const NPC2_ERR = 'Not approved — name “QAC Kind Word” is a kind word.';

vi.mock('../../services/campaign/draftActions.js', async () => {
  const actual = await vi.importActual('../../services/campaign/draftActions.js');
  return {
    ...actual,
    loadDrafts: vi.fn(async () => JSON.parse(JSON.stringify(groupsFixture))),
    approveDraft: vi.fn(async () => {}),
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

import { approveDraft } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

const approveAllHeaderButton = () =>
  screen.getByRole('button', { name: /Approve all \(3\)/ });

describe('CampaignBuilder approve-all cross-kind batch accumulation', () => {
  let rejectNpc1;

  beforeEach(() => {
    groupsFixture = withCrossKindBatch();
    rejectNpc1 = null;
    approveDraft.mockReset().mockImplementation(async (_c, kind, row) => {
      if (kind === 'settlements') throw new Error(SETTLEMENT_ERR);
      if (row.id === 'n1') {
        // Park the npc loop until the test releases it — the settlements
        // kind must finish (and set its batch) while this step is in flight.
        return new Promise((_res, rej) => { rejectNpc1 = rej; });
      }
      throw new Error(NPC2_ERR);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('both kinds’ failure sentences survive the sibling’s in-flight reload', async () => {
    const { findByText } = renderBuilder();
    await findByText('QAC Hollow');

    fireEvent.click(approveAllHeaderButton());

    // Settlements kind completes first: its batch sentence lands while the
    // npc kind is parked mid-loop.
    await screen.findByText(/1 of 1 settlements rows failed/);
    expect(screen.getByRole('alert').textContent).toContain(SETTLEMENT_ERR);

    // Release the parked npc row — its failure-path reload (the eraser in
    // the live bug) and the second npc failure now run.
    rejectNpc1(new Error(NPC1_ERR));
    await screen.findByText(/2 of 2 npcs rows failed/);

    // The final banner is BOTH sentences concatenated — the sibling's
    // reload must not erase the earlier kind's accumulated batch.
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('1 of 1 settlements rows failed — they were NOT saved');
    expect(alert.textContent).toContain('2 of 2 npcs rows failed — they were NOT saved');
    expect(alert.textContent).toContain(SETTLEMENT_ERR);
    expect(alert.textContent).toContain(NPC1_ERR);
    expect(alert.textContent).toContain(NPC2_ERR);
    // The CONCAT is one gesture’s single banner: settlements first (it
    // finished first), npc batch appended, no duplicated halves.
    expect(alert.textContent.indexOf('1 of 1 settlements')).toBeLessThan(
      alert.textContent.indexOf('2 of 2 npcs'));
    expect(approveDraft).toHaveBeenCalledTimes(3);
  });

  it('a sibling kind’s SUCCESS-path reload keeps the already-landed failure batch', async () => {
    // The residual face named in the bug file: a healthy row promoted by one
    // kind must not erase the other kind's already-set failure batch. The
    // park gate makes the interleaving deterministic — the npc success only
    // lands AFTER the settlements banner is live on screen, so a success-path
    // reload that ever dropped keepError would erase a LIVE banner (not a
    // still-null one) and fail here.
    groupsFixture = {
      ...emptyGroups(),
      settlements: [{ name: 'QAC Hollow', draft: true }],
      npcs: [{ id: 'n1', name: 'QAC Healthy Guard', draft: true }],
    };
    const { findByText } = renderBuilder();
    await findByText('QAC Hollow');

    let releaseNpc;
    approveDraft.mockImplementation(async (_c, kind, _row) => {
      if (kind === 'settlements') throw new Error(SETTLEMENT_ERR);
      // Park the success until the test releases it — the banner must already
      // be live when the success-path reload runs.
      await new Promise(res => { releaseNpc = res; });
      groupsFixture = { ...groupsFixture, npcs: [] };
    });
    fireEvent.click(screen.getByRole('button', { name: /Approve all \(2\)/ }));

    // The settlements batch lands while the npc success step is still parked.
    await screen.findByText(/1 of 1 settlements rows failed/);
    expect(screen.getByRole('alert').textContent).toContain(SETTLEMENT_ERR);

    // Release the parked success: its success-path reload (the keepError site
    // shared with the failure path) must not touch the live banner.
    releaseNpc();
    await waitFor(() => expect(screen.queryByText('QAC Healthy Guard')).toBeNull());

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('1 of 1 settlements rows failed — they were NOT saved');
    expect(alert.textContent).toContain(SETTLEMENT_ERR);
  });
});
