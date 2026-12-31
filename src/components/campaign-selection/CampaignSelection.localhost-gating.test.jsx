// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: LAN (non-localhost) gating of the GM create affordances — the half
// of the isLocalhost law no sibling file pins. The localhost face lives
// elsewhere: CampaignSelection.test.jsx renders with the prop omitted and
// asserts New Campaign appears (default-visible), and
// CampaignSelection.seeded-campaign.test.jsx pins the explicit-isLocalhost
// face plus Arena/Starter LAN absence; the modal open/Cancel lanes are owned
// by CampaignSelection.create-modal-dismiss.test.jsx and
// CampaignSelection.standard-modal-a11y.test.jsx.
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
// The component lives-refreshes via the ONE shared SSE client (app-level
// channel); stub it so this test never touches EventSource — afterEach's
// unstubAllGlobals removes the inert one setup.js installs.
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn(() => () => {}),
}));

import { getCharacterFolders } from '../../services/campaign/campaignService.js';

async function renderCampaigns(props = {}) {
  getCharacterFolders.mockResolvedValue(['Campaign1']);
  render(<CampaignSelection {...props} />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CampaignSelection localhost gating', () => {
  it('hides the New Campaign button from non-localhost (LAN) clients while the campaign list stays usable', async () => {
    await renderCampaigns({ isLocalhost: false });

    // The campaign list still renders for players — the gate must not
    // swallow the list region along with the create row.
    expect(screen.getByRole('button', { name: 'Campaign1' })).toBeInTheDocument();

    // The GM-only standard create affordance is absent from the DOM. The
    // create modal needs no separate pin: its only opener is this hidden
    // button, so it is unreachable for LAN clients. (Arena/Starter LAN
    // absence is pinned by CampaignSelection.seeded-campaign.test.jsx.)
    expect(screen.queryByRole('button', { name: 'New Campaign' })).not.toBeInTheDocument();
  });
});