// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// One-modal-at-a-time invariant on the campaign-selection screen (2026-11-03
// QA backlog): the New Campaign + Arena/Starter seed modals each own a
// full-viewport .modal-overlay, and a stacked pair silently intercepts every
// click on the buried one. OWNED here: the singleton disable law (whichever
// create modal is open, the sibling quick-create buttons render disabled and
// clicking them stacks no second overlay) and its Cancel teardown (every
// button restored, zero lingering overlays). Close/reopen lanes — Escape,
// backdrop, re-open-after-dismiss — are owned by
// CampaignSelection.create-modal-dismiss.test.jsx.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';

vi.mock('../../services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(),
  getCharacterFiles: vi.fn(),
  loadCharacters: vi.fn(),
  getCampaignSummaries: vi.fn(async () => ({})),
}));
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
  getCampaignTypes: vi.fn(async () => ({})),
  CAMPAIGN_TYPE_BADGES: {},
}));
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn(() => () => {}),
}));
// Keep the real localDateStamp (the modal default uses it); mock only the
// orchestrator that POSTs to the server.
vi.mock('../../services/campaign/seededCampaign.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createSeededCampaign: vi.fn(),
}));

import { getCharacterFolders } from '../../services/campaign/campaignService.js';

const newCampaignBtn = () => screen.getByRole('button', { name: /New Campaign/ });
const arenaBtn = () => screen.getByRole('button', { name: /New Arena Battle/ });
const starterBtn = () => screen.getByRole('button', { name: /New Starter Adventure/ });
const overlays = () => document.querySelectorAll('.modal-overlay');

async function renderSelection() {
  getCharacterFolders.mockResolvedValue(['Campaign1']);
  const view = render(<CampaignSelection isLocalhost />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('quick-create buttons yield to an open modal', () => {
  // Both open directions of the singleton law in one parameterized test:
  // whichever create modal owns the screen, the OTHER quick-create buttons
  // are disabled, clicking them cannot stack a second .modal-overlay (the
  // original QA bug: a buried overlay silently intercepted every click),
  // and the open modal's own controls stay reachable.
  it.each([
    ['New Arena Battle', arenaBtn, [newCampaignBtn, starterBtn]],
    ['New Campaign', newCampaignBtn, [arenaBtn, starterBtn]],
  ])('opening %s disables the sibling buttons and cannot be stacked', async (heading, open, siblings) => {
    await renderSelection();

    fireEvent.click(open());
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    siblings.forEach((btn) => expect(btn()).toBeDisabled());
    expect(overlays()).toHaveLength(1);
    // The modal's own controls stay reachable.
    expect(screen.getByPlaceholderText('Enter campaign name')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();

    // Disabled siblings cannot stack a second overlay.
    siblings.forEach((btn) => fireEvent.click(btn()));
    expect(overlays()).toHaveLength(1);
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
  });

  it('Cancel re-enables every quick-create button and leaves zero overlays', async () => {
    await renderSelection();

    fireEvent.click(starterBtn());
    expect(overlays()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(overlays()).toHaveLength(0);
    expect(newCampaignBtn()).toBeEnabled();
    expect(arenaBtn()).toBeEnabled();
    expect(starterBtn()).toBeEnabled();
  });
});