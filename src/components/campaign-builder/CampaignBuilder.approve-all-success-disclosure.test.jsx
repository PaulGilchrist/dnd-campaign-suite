// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Improvement pin (2026-12-02 run V: mixed Approve-all batch has no success
// disclosure): after "Approve all (2)" where one kind approves live and the
// other fails, ONLY the failure sentence showed — nothing told the GM the
// healthy row WAS approved. An Approve-all now lands a companion
// `N drafts approved.` line in its OWN `.campaign-builder-success`
// role="status" element (distinct from the role="alert" error banner — the
// two coexist), tallied across the header's CONCURRENT per-kind invocations.
// Faces pinned: MIXED (both lines), MIXED parked sibling (a deferred
// keepError reload never erases the success line), PURE SUCCESS (line only,
// plural), TOTAL FAILURE (no 0-count line), GESTURE BOUNDARY (Refresh and a
// single-row approve each clear BOTH lines), SSE adoption (a processed
// row-sync frame preserves both). Mirrors
// CampaignBuilder.approve-all-cross-kind-batch.test.jsx render/mock setup.
//
// Trimmed 2026-12-13 (test audit): the two CLEARING gesture-boundary tests
// (Refresh / single-row approve — identical mixed-batch setup, same "clears
// both lines" contract) consolidated into one parameterized test; the SSE
// adoption test strengthened with an OBSERVABLE merge (the lingering row
// retires, proving the handler processed the frame instead of early-
// returning — the old unrelated-row frame + instant zero-load check passed
// even if the handler never ran). Banner preservation across SSE adoption
// is pinned in error-persistence; zero-reload adoption mechanics in
// list-frame-adoption — what stays here is the SUCCESS line's share of each
// contract.
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// SSE handler captured for the row-sync preservation pin.
let capturedHandler = null;
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (_campaignName, handler) => {
    capturedHandler = handler;
    return () => { capturedHandler = null; };
  },
}));

let groupsFixture = {};
const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});
// One healthy npc + one malformed settlement — the exact run-V mixed face.
const withMixedBatch = () => ({
  ...emptyGroups(),
  settlements: [{ name: 'QAV Hollow', draft: true }],
  npcs: [{ id: 'n1', name: 'QAV Healthy Guard', draft: true }],
});
const SETTLEMENT_ERR = 'Not approved — rumors entry 1 of settlement draft ' +
  '“QAV Hollow” is not plain text — rumor entries must be plain strings.';
const NPC_ERR = 'Not approved — actions entry 1 of npc draft ' +
  '“QAV Broken Drummer” is missing "description".';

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

import { approveDraft, loadDrafts } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

/** Server truth: a successful approve promotes the row out of the fixture. */
const removeRow = (kind, id) => {
  groupsFixture = {
    ...groupsFixture,
    [kind]: groupsFixture[kind].filter(r => (r.id ?? r.name) !== id),
  };
};

/** Mixed batch: settlements fail, npcs approve — lands one alert + one status. */
const mixedApproveMock = () => {
  approveDraft.mockImplementation(async (_c, kind, row) => {
    if (kind === 'settlements') throw new Error(SETTLEMENT_ERR);
    removeRow('npcs', row.id);
  });
};

/** Render the mixed batch, run Approve all (2), wait for BOTH disclosure lines. */
const renderMixedWithBothLines = async () => {
  groupsFixture = withMixedBatch();
  const { findByText } = renderBuilder();
  await findByText('QAV Hollow');

  mixedApproveMock();
  fireEvent.click(screen.getByRole('button', { name: /Approve all \(2\)/ }));
  await screen.findByRole('alert');
  await screen.findByRole('status');
};

describe('CampaignBuilder approve-all success disclosure', () => {
  beforeEach(() => {
    capturedHandler = null;
    groupsFixture = emptyGroups();
    approveDraft.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('MIXED: failure banner and companion “1 draft approved.” line coexist in separate elements', async () => {
    groupsFixture = withMixedBatch();
    const { findByText } = renderBuilder();
    await findByText('QAV Hollow');

    mixedApproveMock();
    fireEvent.click(screen.getByRole('button', { name: /Approve all \(2\)/ }));

    // The existing failure banner is unchanged…
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('1 of 1 settlements rows failed — they were NOT saved');
    expect(alert.textContent).toContain(SETTLEMENT_ERR);
    // …and the healthy kind gets its OWN success element.
    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('1 draft approved.');
    expect(status).not.toBe(alert);
    expect(status.className).toContain('campaign-builder-success');
    // The success sentence never rides inside the alert banner.
    expect(alert.textContent).not.toContain('draft approved');
    // The approved row really left the list; the failed one lingers as draft.
    await waitFor(() => expect(screen.queryByText('QAV Healthy Guard')).toBeNull());
    expect(screen.getByText('QAV Hollow')).toBeInTheDocument();
  });

  it('MIXED parked sibling: a later kind’s deferred keepError reloads never erase the landed success line', async () => {
    // Park-the-second-kind gate (playbook §15 recipe): the settlements kind
    // must deposit its success WHILE the npc kind is still mid-loop, so the
    // npc deferred reloads are the erasers under test.
    groupsFixture = withMixedBatch();
    const { findByText } = renderBuilder();
    await findByText('QAV Hollow');

    let releaseNpc;
    approveDraft.mockImplementation(async (_c, kind, row) => {
      if (kind === 'settlements') {
        removeRow('settlements', row.name);
        return;
      }
      await new Promise((_res, rej) => {
        // Park until released — the step only ever settles as a failure.
        releaseNpc = () => rej(new Error(NPC_ERR));
      });
    });
    fireEvent.click(screen.getByRole('button', { name: /Approve all \(2\)/ }));

    // Success lands while the npc step is parked…
    await screen.findByRole('status');
    expect(screen.queryByRole('alert')).toBeNull();
    // …then the npc step fails: its keepError failure-path reload must keep
    // the success line, and the batch sentence lands beside it.
    releaseNpc();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('1 of 1 npcs rows failed — they were NOT saved');
    expect(screen.getByRole('status').textContent).toBe('1 draft approved.');
  });

  it('PURE SUCCESS: a clean 2-row batch shows “2 drafts approved.” and no error banner', async () => {
    groupsFixture = {
      ...emptyGroups(),
      npcs: [
        { id: 'n1', name: 'QAV Guard One', draft: true },
        { id: 'n2', name: 'QAV Guard Two', draft: true },
      ],
    };
    const { findByText } = renderBuilder();
    await findByText('QAV Guard One');

    approveDraft.mockImplementation(async (_c, kind, row) => removeRow(kind, row.id));
    fireEvent.click(screen.getByRole('button', { name: /Approve all \(2\)/ }));

    const status = await screen.findByRole('status');
    expect(status.textContent).toBe('2 drafts approved.');
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(screen.queryByText('QAV Guard One')).toBeNull());
  });

  it('TOTAL FAILURE: only the error banner — no “0 drafts approved.” line', async () => {
    groupsFixture = {
      ...emptyGroups(),
      npcs: [{ id: 'n1', name: 'QAV Broken Drummer', draft: true }],
    };
    const { findByText } = renderBuilder();
    await findByText('QAV Broken Drummer');

    approveDraft.mockRejectedValue(new Error(NPC_ERR));
    fireEvent.click(screen.getByRole('button', { name: /Approve all \(1\)/ }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('1 of 1 npcs rows failed — they were NOT saved');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText(/drafts? approved/)).toBeNull();
  });

  it.each([
    ['Refresh', async () => {
      fireEvent.click(screen.getByRole('button', { name: /Refresh/ }));
    }],
    ['a single-row Approve', async () => {
      // The settlement draft still lingers; approving it single-row opens the
      // gesture with a clean slate (runAction non-deferred clears both lines).
      approveDraft.mockImplementation(async (_c, kind, row) => removeRow(kind, row.name ?? row.id));
      fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    }],
  ])('GESTURE BOUNDARY: %s clears BOTH the success line and the error banner', async (label, gesture) => {
    await renderMixedWithBothLines();

    await gesture();
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    if (label === 'a single-row Approve') {
      await waitFor(() => expect(screen.queryByText('QAV Hollow')).toBeNull());
    }
  });

  it('SSE adoption: a processed row-sync frame preserves the success line AND the error banner', async () => {
    await renderMixedWithBothLines();

    // Another tab approves the lingering settlement draft behind this panel:
    // the promoted-row frame MERGES into that lane — the row visibly retires
    // (proof the handler processed the frame, not early-returned) with zero
    // further loads — and both disclosure lines hold.
    const loadsBefore = loadDrafts.mock.calls.length;
    capturedHandler({
      key: 'settlements-list-test-campaign',
      data: { action: 'updated', id: 'QAV Hollow', row: { name: 'QAV Hollow', updatedAt: 2 } },
    });
    await waitFor(() => expect(screen.queryByText('QAV Hollow')).toBeNull());
    expect(loadDrafts.mock.calls.length).toBe(loadsBefore);
    expect(screen.getByRole('status').textContent).toBe('1 draft approved.');
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});