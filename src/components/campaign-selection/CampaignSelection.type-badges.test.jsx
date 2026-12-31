// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:41:30
// Type badges on the campaign list (campaign-meta lane): Arena/Starter rows
// carry their registry badge BEFORE opening; untyped rows stay bare. The real
// CAMPAIGN_TYPE_BADGES registry is used (no duplicated mock) — same pattern as
// sse-sync.test.jsx. The service-level defensive {} default lives in
// campaignMetaService.test.js; SSE badge refresh lives in sse-sync.test.jsx.
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';
import { getCharacterFolders } from '../../services/campaign/campaignService.js';
import { getCampaignTypes } from '../../services/campaign/campaignMetaService.js';

vi.mock('../../services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(),
  getCharacterFiles: vi.fn(async () => []),
  loadCharacters: vi.fn(async () => []),
  getCampaignSummaries: vi.fn(async () => ({})),
}));

// Keep the real CAMPAIGN_TYPE_BADGES (rendered by the rows), mock only the fetch.
vi.mock('../../services/campaign/campaignMetaService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getCampaignTypes: vi.fn(async () => ({})),
}));

async function renderSelection(types) {
  getCharacterFolders.mockResolvedValue(['qa-arena', 'qa-starter', 'Frostfall']);
  getCampaignTypes.mockResolvedValue(types);
  const result = render(<CampaignSelection isLocalhost={false} />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('campaign list type badges', () => {
  it('badges arena and starter rows and leaves untyped rows bare', async () => {
    const { container } = await renderSelection({ 'qa-arena': 'arena', 'qa-starter': 'starter' });

    // Badged rows: the accessible name carries the label + badge text, and the
    // row + chip classes come from the real registry — the styling contract
    // CampaignSelection.css keys off (deferred here by sse-sync.test.jsx).
    expect(screen.getByRole('button', { name: /qa-arena\s*Arena Battle/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /qa-starter\s*Starter Adventure/ })).toBeInTheDocument();
    expect(container.querySelector('.campaign-button--arena .campaign-type-badge--arena')).toHaveTextContent('Arena Battle');
    expect(container.querySelector('.campaign-button--starter .campaign-type-badge--starter')).toHaveTextContent('Starter Adventure');

    // Untyped row (Frostfall — absent from the type map): the bare branch of
    // the badge wiring — base class only, no badge class, no badge chip.
    const frostfall = screen.getByRole('button', { name: 'Frostfall' });
    expect(frostfall).toHaveClass('campaign-button');
    expect(frostfall.className).not.toContain('campaign-button--');
    expect(frostfall.querySelector('.campaign-type-badge')).toBeNull();
  });
});
