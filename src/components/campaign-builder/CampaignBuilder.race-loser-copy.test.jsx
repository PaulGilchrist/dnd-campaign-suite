// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// Regression (backlog 2026-11-13 ZC: double-reject race-loser raw copy): two
// GM tabs reject/approve one draft simultaneously — the loser's DELETE 404s
// with the server's verbatim `NPC not found` and the banner resurfaced that
// raw string. runAction's catch must map the drafts-lane not-found 404 family
// (`<Noun> not found` from server/utils/jsonEntityCrud.js and the
// encounters/sessions/maps routes) onto planner-conflict-shaped copy that
// NAMES the draft and STATES the list already refreshed (runAction re-fetches
// before surfacing), while the raw error still reaches console.error for the
// audit trail. Every other failure (500s, validation, name-law refusals)
// passes its real server copy through verbatim — pinned with the name-law
// refusal, the realistic non-404 copy this lane produces. Sibling scope:
// error-path reload mechanics in
// CampaignBuilder.action-error-reload.test.jsx, banner persistence in
// CampaignBuilder.error-persistence.test.jsx, success-path silence in
// CampaignBuilder.reject-confirm.test.jsx.
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

let loadCallCount = 0;
let groupsFixture = {};
const emptyGroups = () => ({
  factions: [], settlements: [], npcs: [], quests: [], encounters: [], sessions: [], maps: [],
});
const withDrafts = () => ({
  ...emptyGroups(),
  npcs: [{ name: 'QA Race NPC', draft: true }],
  factions: [{ id: 'f1', name: 'QA Race Faction', draft: true }],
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

import { approveDraft, rejectDraft } from '../../services/campaign/draftActions.js';
import CampaignBuilder from './CampaignBuilder.jsx';

const renderBuilder = () => render(<CampaignBuilder campaignName="test-campaign" />);

const rowButton = (name, selector) =>
  screen.getByText(name).closest('.campaign-builder-row').querySelector(selector);

/** Click `action` on `name` after failing it with `serverCopy`, and return
 * the rendered banner. The winner's delete promotes the re-fetched (empty)
 * list, exactly like the live two-tab rig. */
const raceLoserBanner = async ({ findByText, findByRole }, { name, action, serverCopy }) => {
  await findByText(name);
  const loser = action === 'reject' ? rejectDraft : approveDraft;
  loser.mockRejectedValue(new Error(serverCopy));
  groupsFixture = { ...groupsFixture, npcs: [], factions: [] };
  fireEvent.click(rowButton(name, action === 'reject' ? 'button.ct-btn-danger' : 'button.ct-btn-primary'));
  // Reject arms the shared DeleteConfirmModal gate first — the DELETE only
  // fires from the modal's confirm (backlog 2026-11-13 ZC). G12a flake fix
  // (G5e): await the modal mount — the sync getByText raced the dialog's
  // commit under full-suite load.
  if (action === 'reject') {
    fireEvent.click(await screen.findByText('Yes, Delete Permanently'));
  }
  const alert = await findByRole('alert');
  // Resync contract holds: the list re-fetched after the failure (mount +
  // error-path reload) and the gone row no longer renders.
  expect(loadCallCount).toBe(2);
  expect(screen.queryByText(name)).toBeNull();
  return alert;
};

// Real client-side refusal copy thrown by draftActions.js name-law validation
// (see services/campaign/draftActions.name-law.test.js) — it must NOT be
// remapped as a race loser.
const NAME_LAW_COPY = 'Not approved — name “npc” is a kind word — give the npc a proper, ' +
  'unique in-world name, never its kind word or a placeholder. Reject this draft ' +
  'and regenerate it with the AI designer instead.';

describe('CampaignBuilder drafts-lane action-failure copy', () => {
  beforeEach(() => {
    loadCallCount = 0;
    groupsFixture = withDrafts();
    approveDraft.mockReset().mockResolvedValue(undefined);
    rejectDraft.mockReset().mockResolvedValue(undefined);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Verbatim pin (2026-12-02 quote-convention law, commit 2b555efc4 idiom):
  // the remap wraps ENTITY NAMES in curly quotes — the loose toContain(name)
  // assertions here are why a straight-quote drift went uncaught until the
  // wave-4 triage; full equality over the rendered sentence fails on ANY
  // quote or wording drift.
  it.each([
    {
      label: 'reject lane, NPC noun', name: 'QA Race NPC', action: 'reject', serverCopy: 'NPC not found',
      expected: 'Draft “QA Race NPC” was approved or removed in another tab ' +
        'or session since you loaded it — the drafts list has already refreshed — ' +
        'nothing to do here.',
    },
    {
      label: 'approve lane, Faction noun', name: 'QA Race Faction', action: 'approve', serverCopy: 'Faction not found',
      expected: 'Draft “QA Race Faction” was approved or removed in another tab ' +
        'or session since you loaded it — the drafts list has already refreshed — ' +
        'nothing to do here.',
    },
  ])('race-loser 404 remap ($label): names the draft, states the list refreshed, raw copy never surfaces', async ({ name, action, serverCopy, expected }) => {
    const alert = await raceLoserBanner(await renderBuilder(), { name, action, serverCopy });
    expect(alert.textContent).toBe(expected);
    expect(alert.textContent).not.toContain(serverCopy);
    // The remap must not swallow the raw server error — it still reaches
    // console.error for the audit trail (label string not pinned).
    expect(console.error).toHaveBeenCalledWith(
      expect.any(String), expect.objectContaining({ message: serverCopy })
    );
  });

  // One case suffices: the 500 and the name-law refusal exercise the SAME
  // passthrough branch (no `<Noun> not found` match → verbatim), and the
  // name-law copy is the realistic regression it must not swallow.
  it('non-not-found failure (name-law refusal) surfaces its real server copy verbatim', async () => {
    const alert = await raceLoserBanner(await renderBuilder(), {
      name: 'QA Race NPC', action: 'reject', serverCopy: NAME_LAW_COPY,
    });
    expect(alert.textContent).toBe(NAME_LAW_COPY);
  });
});