// @maintained-by-ai 2026-10-31: 2026-10-31
// Regression (bug-drafts-double-reject-ghost-row): when an approve/reject
// FAILS, runAction must still re-fetch the drafts before surfacing the error
// banner. The race: two GM tabs Reject one draft — the loser's DELETE 404s
// ("Faction not found") because the winner already removed the row
// server-side, and the winner's `<kind>-list` broadcast lands inside the
// loser's busy window so handleSSEEvent skips it. Without reload-on-error the
// deleted row lingered as a stale, fully-actionable ghost. Mirrors
// CampaignBuilder.sse-sync.test.jsx conventions.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

const factionRejectButton = () => {
  const name = screen.getByText('QA AS Draft One');
  return name.closest('.campaign-builder-row').querySelector('button.ct-btn-danger');
};

// Reject arms the shared DeleteConfirmModal gate first; the DELETE only fires
// when the modal's confirm button is clicked (backlog 2026-11-13 ZC).
// G12a flake fix (G5e sighting): AWAIT the modal mount before clicking the
// confirm — the old sync getByText raced the dialog's commit under full-suite
// load (the reject-confirm lane already rides this findBy idiom).
const clickReject = async (winnerDeletesFirst) => {
  fireEvent.click(factionRejectButton());
  const confirm = await screen.findByText('Yes, Delete Permanently');
  // The winner-tab delete lands AFTER the modal is mounted but BEFORE this
  // tab's confirm — G12a: this hook preserves the old same-tick ordering
  // where tests reassigned groupsFixture before the failed lane's error-path
  // re-fetch microtask ran (the bare await moved it one tick too late).
  if (winnerDeletesFirst) winnerDeletesFirst();
  fireEvent.click(confirm);
};

describe('CampaignBuilder failed-action list sync', () => {
  beforeEach(() => {
    capturedHandler = null;
    loadCallCount = 0;
    groupsFixture = withDraft();
    rejectDraft.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('failed reject re-fetches and drops the ghost row while still showing the banner', async () => {
    const { findByText, queryByText } = renderBuilder();
    await findByText('QA AS Draft One');
    expect(loadCallCount).toBe(1);

    // Winner tab deleted the row first: server truth no longer carries it,
    // and this tab's DELETE 404s.
    rejectDraft.mockRejectedValue(new Error('Faction not found'));
    await clickReject(() => { groupsFixture = { ...withDraft(), factions: [] }; });

    // Banner names the draft with the friendly race-loser copy (backlog
    // 2026-11-13 ZC: the raw server string must never render)…
    await waitFor(() => expect(screen.getByRole('alert').textContent)
      .toContain('QA AS Draft One'));
    expect(screen.getByRole('alert').textContent).toMatch(/list has already refreshed/);
    expect(screen.getByRole('alert').textContent).not.toContain('Faction not found');
    // …and the ghost row is gone via the error-path reload (mount + one
    // re-fetch — the busy-skip in handleSSEEvent means no other load fires).
    await waitFor(() => expect(queryByText('QA AS Draft One')).toBeNull());
    expect(loadCallCount).toBe(2);
    // Unaffected kind still renders, and its buttons are actionable again
    // (busy released after the failed action).
    expect(screen.getByText('Mudport')).toBeInTheDocument();
    const mudportRow = screen.getByText('Mudport').closest('.campaign-builder-row');
    expect(mudportRow.querySelector('button.ct-btn-danger').disabled).toBe(false);
  });

  it('error-path reload keeps a row that still exists server-side', async () => {
    const { findByText } = renderBuilder();
    await findByText('QA AS Draft One');

    rejectDraft.mockRejectedValue(new Error('Network hiccup'));
    await clickReject();

    // Fixture unchanged (row is NOT deleted server-side) — the re-fetch must
    // keep rendering it; only the banner reports the failure.
    await waitFor(() => expect(screen.getByRole('alert').textContent)
      .toContain('Network hiccup'));
    expect(screen.getByText('QA AS Draft One')).toBeInTheDocument();
    expect(loadCallCount).toBe(2);
  });

  it('failed reject still leaves SSE sync armed for later broadcasts', async () => {
    const { findByText } = renderBuilder();
    await findByText('QA AS Draft One');

    rejectDraft.mockRejectedValue(new Error('Faction not found'));
    await clickReject(() => { groupsFixture = { ...withDraft(), factions: [] }; });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());

    // Not busy anymore — the next broadcast must still live-sync: with payload
    // adoption it MERGES into the lane it names (the Mudport draft retires
    // from the frame alone, zero further loads).
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: { action: 'deleted', id: 'Mudport' },
    });
    await waitFor(() => expect(screen.queryByText('Mudport')).toBeNull());
    expect(loadCallCount).toBe(2);
  });
});
