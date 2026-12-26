// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Regression (bug-drafts-double-reject-ghost-row): when an action FAILS,
// runAction must still re-fetch the drafts before surfacing the error banner.
// The race: two GM tabs Reject one draft — the loser's DELETE 404s
// ("Faction not found") because the winner already removed the row
// server-side, and the winner's `<kind>-list` broadcast lands inside the
// loser's busy window so handleSSEEvent skips it. Without reload-on-error the
// deleted row lingered as a stale, fully-actionable ghost.
// Scope note: banner copy is owned by CampaignBuilder.race-loser-copy
// .test.jsx, post-error SSE arming by CampaignBuilder.error-persistence
// .test.jsx — this file keeps only the two paths unique to it: the error-path
// reload drops the ghost row AND releases busy, and the reload must NOT
// over-drop a row that still exists server-side. Mirrors those files'
// conventions.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let groupsFixture = {};
const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});
const withDraft = () => ({
  ...emptyGroups(),
  factions: [{ id: 'f1', name: 'QA AS Draft One', draft: true }],
  settlements: [{ name: 'Mudport', size: 'village', draft: true }],
});

vi.mock('../../services/campaign/draftActions.js', async () => {
  const actual = await vi.importActual('../../services/campaign/draftActions.js');
  return {
    ...actual,
    loadDrafts: vi.fn(async () => {
      loadCallCount += 1;
      return JSON.parse(JSON.stringify(groupsFixture));
    }),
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

import { rejectDraft } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

const rowButton = (name, selector) =>
  screen.getByText(name).closest('.campaign-builder-row').querySelector(selector);

// Reject arms the shared DeleteConfirmModal gate first; the DELETE only fires
// when the modal's confirm button is clicked (backlog 2026-11-13 ZC). G12a
// flake fix (G5e sighting): AWAIT the modal mount before clicking the confirm —
// the old sync getByText raced the dialog's commit under full-suite load.
// `winnerDeletesFirst` runs after the modal is mounted but before this tab's
// confirm, preserving the two-tab race ordering.
const clickReject = async (winnerDeletesFirst) => {
  fireEvent.click(rowButton('QA AS Draft One', 'button.ct-btn-danger'));
  const confirm = await screen.findByText('Yes, Delete Permanently');
  if (winnerDeletesFirst) winnerDeletesFirst();
  fireEvent.click(confirm);
};

describe('CampaignBuilder failed-action list sync', () => {
  beforeEach(() => {
    loadCallCount = 0;
    groupsFixture = withDraft();
    rejectDraft.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('failed reject re-fetches, drops the ghost row and releases busy for the rest of the list', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('QA AS Draft One');
    expect(loadCallCount).toBe(1);

    // Winner tab deleted the row first: server truth no longer carries it,
    // and this tab's DELETE 404s. Its broadcast was skipped inside the busy
    // window, so only the error-path reload can drop the row.
    rejectDraft.mockRejectedValue(new Error('Faction not found'));
    await clickReject(() => { groupsFixture = { ...withDraft(), factions: [] }; });

    // Ghost row gone via the error-path reload — mount load + exactly one
    // re-fetch (the busy-skip in handleSSEEvent means no other load fires).
    await waitFor(() => expect(queryByText('QA AS Draft One')).toBeNull());
    expect(loadCallCount).toBe(2);
    // Busy released: the unaffected kind still renders and its buttons are
    // actionable again.
    expect(rowButton('Mudport', 'button.ct-btn-danger').disabled).toBe(false);
  });

  it('error-path reload keeps a row that still exists server-side', async () => {
    const { findByText } = renderBuilder();
    await findByText('QA AS Draft One');

    // Non-404 failure with the fixture UNCHANGED (the row is NOT deleted
    // server-side) — the re-fetch must not over-drop: only the banner reports
    // the failure, the row keeps rendering.
    rejectDraft.mockRejectedValue(new Error('Network hiccup'));
    await clickReject();

    // The banner is the sync point that the error path fully settled
    // (reload landed, then the message was set — copy itself is owned by
    // CampaignBuilder.race-loser-copy.test.jsx).
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(loadCallCount).toBe(2);
    expect(screen.getByText('QA AS Draft One')).toBeInTheDocument();
  });
});