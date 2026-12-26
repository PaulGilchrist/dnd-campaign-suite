// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression (backlog 2026-11-01 AU: approve-all mid-loop failures go
// invisible): a batch "Approve all" that 409s on row k used to have its
// honest banner erased by row k+1's runAction opening with setError(null) —
// one GM gesture, then zero DOM trace of "was modified… NOT saved". The batch
// is ONE gesture, so approveAll now defers per-row errors (runAction
// { deferError: true }), keeps attempting every row, and surfaces ALL
// failures as one accumulated banner after the loop. Single-row lanes are
// untouched (see CampaignBuilder.error-persistence.test.jsx).
//
// Trimmed 2026-12-12 (test audit — faces move, coverage does not): the rest
// of the batch family is pinned STRONGER in siblings — multi-failure
// accumulation ("2 of 2 npcs" + both errors): approve-all-cross-kind-batch;
// clean batch shows no banner + Refresh clears an accumulated one:
// approve-all-success-disclosure (PURE SUCCESS / CLEARING); SSE-adoption
// banner preservation: approve-all-success-disclosure (CLEARING SSE) +
// error-persistence (single-row lane). What stays is what ONLY this file
// pins: the sequential fail→success erasure regression inside ONE kind's
// loop, and the verbatim wrapper+belt quote-convention composition over the
// REAL belt. Mirrors the sibling files' render/mock setup.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let groupsFixture = {};
const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});
// Failing row FIRST: under the old code the later success's runAction
// setError(null) erased the mid-loop banner — this ordering is the regression.
const withBatch = () => ({
  ...emptyGroups(),
  factions: [
    { id: 'bad', name: 'QA AU Batch Bad', draft: true },
    { id: 'good', name: 'QA AU Batch Good', draft: true },
  ],
});
const CONFLICT = 'Faction "QA AU Batch Bad" was modified in another tab ' +
  'or session since you loaded it — reload the list and re-apply your edit — it was NOT saved.';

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

const approveAllButton = () =>
  screen.getByRole('button', { name: /Approve all factions/ });

/** Successful approves drop the row from the fixture (server truth). */
const approveRemovesRow = (row) => {
  groupsFixture = {
    ...groupsFixture,
    factions: groupsFixture.factions.filter(f => f.id !== row.id),
  };
};

describe('CampaignBuilder approve-all batch error accumulation', () => {
  beforeEach(() => {
    groupsFixture = withBatch();
    approveDraft.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('one failing row in a 2-row batch leaves the banner visible after the loop', async () => {
    const { findByText } = renderBuilder();
    await findByText('QA AU Batch Bad');

    approveDraft.mockImplementation(async (_c, _kind, row) => {
      if (row.id === 'bad') throw new Error(CONFLICT);
      approveRemovesRow(row);
    });
    fireEvent.click(approveAllButton());

    // No further user action: the batch itself must render the failure even
    // though the good row's action ran AFTER the 409 (old bug: erased).
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('1 of 2');
    expect(alert.textContent).toContain('was modified in another tab');
    expect(alert.textContent).toContain('QA AU Batch Bad');
    // The batch kept attempting rows and the success still landed.
    expect(approveDraft).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByText('QA AU Batch Good')).toBeNull());
    // The failed row lingers (it really is still a draft server-side).
    expect(screen.getByText('QA AU Batch Bad')).toBeInTheDocument();
  });

  // Backlog 2026-12-02 run T (quote-convention law): the wrapper’s “name” and
  // the belt's `npc draft “name”` root must land in the banner line with ONE
  // quote convention — curly around ENTITY NAMES; field keys stay straight
  // (machine-facing). Verbatim pin over the REAL belt: if either producer
  // drifts back to straight quotes, this equality fails.
  it('banner composes wrapper + real belt refusal in one curly-quote convention', async () => {
    const actual = await vi.importActual('../../services/campaign/draftActions.js');
    groupsFixture = {
      ...emptyGroups(),
      npcs: [{ name: 'QAT Broken Drummer', draft: true, actions: [{ name: 'Slam' }] }],
    };
    const { findByText } = renderBuilder();
    await findByText('QAT Broken Drummer');

    // The REAL approveDraft belt refuses the description-less action BEFORE
    // any save/audit lane runs — mocked service modules keep it zero-write.
    approveDraft.mockImplementation((c, kind, row) => actual.approveDraft(c, kind, row));
    fireEvent.click(screen.getByRole('button', { name: /Approve all npcs/ }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      '1 of 1 npcs rows failed — they were NOT saved: “QAT Broken Drummer”: Not approved — ' +
      'actions entry 1 of npc draft “QAT Broken Drummer” is missing "description" — ' +
      'NPC action rows must carry "name" and "description". Reject this draft and ' +
      'regenerate it with the AI designer instead.'
    );
    expect(alert.textContent).not.toMatch(/"QAT Broken Drummer"/);
  });
});