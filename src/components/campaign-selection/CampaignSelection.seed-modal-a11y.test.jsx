// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Lane: seed-modal a11y tier (backlog 2026-11-04 CP). The Arena/Starter
// quick-create modals ride the shared .modal-* chrome but used to lack the
// role="dialog" tier the newer common/DeleteConfirmModal.jsx exposes, so a
// [role=dialog] locator timed out on the selection page. OWNED here: BOTH
// seed presets render a labelled dialog — role=dialog + aria-modal +
// aria-labelledby→its own visible <h2> wiring, and the [role=dialog] input
// carries an explicit accessible name and accepts typing. Owned by siblings,
// NOT re-pinned here: Cancel teardown and overlay counts
// (CampaignSelection.modal-singleton), dismiss lanes
// (CampaignSelection.create-modal-dismiss), the default dated name
// (CampaignSelection.seeded-campaign), and the standard modal's parity tier
// (CampaignSelection.standard-modal-a11y).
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

async function renderSelection() {
  getCharacterFolders.mockResolvedValue(['Campaign1']);
  render(<CampaignSelection isLocalhost />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('seed modals ride the role=dialog tier', () => {
  // Both presets in one parameterized law: the dialog is reachable by its
  // VISIBLE heading text (getByRole('dialog', { name }) resolves exactly one
  // match via the aria-labelledby→<h2> wiring), carries aria-modal, and the
  // [role=dialog] input — the selector the CP backlog could not reach — has
  // an explicit accessible name (backlog 2026-11-18 LA: the placeholder alone
  // was only a fallback) and accepts typing.
  it.each([
    ['New Arena Battle', /New Arena Battle/],
    ['New Starter Adventure', /New Starter Adventure/],
  ])('%s renders a labelled dialog whose input is reachable via [role=dialog] input', async (heading, openBtn) => {
    await renderSelection();
    fireEvent.click(screen.getByRole('button', { name: openBtn }));

    const dialog = screen.getByRole('dialog', { name: heading });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const labelId = dialog.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    const labelTarget = document.getElementById(labelId);
    expect(labelTarget).toBe(dialog.querySelector('h2'));
    expect(labelTarget).toHaveTextContent(heading);

    const input = dialog.querySelector('input');
    expect(input).toHaveAttribute('aria-label', 'New campaign name');
    fireEvent.change(input, { target: { value: 'typed-name' } });
    expect(input).toHaveValue('typed-name');
  });
});