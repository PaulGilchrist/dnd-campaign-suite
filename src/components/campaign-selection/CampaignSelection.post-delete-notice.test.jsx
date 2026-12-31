// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 21:31:47
/**
 * Post-delete success notice on the campaign-selection page (backlog
 * CP 2026-11-04): CampaignAdmin's typed-name delete stores a one-shot
 * sessionStorage 'postDeleteNotice' before its full page reload (the old
 * native success alert was retired by bfdd2e7ef, leaving the vanished row as
 * the only signal). OWNED here: the CONSUMER seam — the notice renders naming
 * the deleted campaign exactly once (the transport is consumed on render, so
 * a later visit shows nothing), a corrupt payload is swept with a loud error
 * and no render, and the notice rides the NON-STICKY ephemeral-toast lane.
 * Division of labor: the hook's timer contract (exact-duration boundary,
 * sticky, reset) is pinned in map/hooks/useEphemeralToast.test.js; the
 * producer side (typed-name validation, modal chrome, store-then-reload) is
 * pinned in campaign-admin/CampaignAdmin.delete.test.jsx.
 */
import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';

// Harness mirrors CampaignSelection.test.jsx — the component loads folders/
// types through these services and lives-refreshes via the shared SSE client.
vi.mock('../../services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(),
  getCharacterFiles: vi.fn(async () => []),
  loadCharacters: vi.fn(async () => []),
  getCampaignSummaries: vi.fn(async () => ({})),
}));
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
  getCampaignTypes: vi.fn(async () => ({})),
  CAMPAIGN_TYPE_BADGES: {},
}));
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn(() => () => {}),
}));

import { getCharacterFolders } from '../../services/campaign/campaignService.js';

const NOTICE_COPY = 'qa-arena deleted successfully.';

async function renderSelection() {
  getCharacterFolders.mockResolvedValue(['test-campaign', 'Frostfall']);
  const result = render(<CampaignSelection isLocalhost={false} />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  // The picker GETs /api/server-config on mount (pre-commit lock disclosure,
  // backlog 2026-11-22 QQ); answer that lane inertly-unlocked (sibling
  // CampaignSelection stub pattern) so no real/undici promise outlives a test.
  vi.stubGlobal('fetch', (url) =>
    Promise.resolve(
      String(url).includes('/api/server-config')
        ? { ok: true, status: 200, json: () => Promise.resolve({ campaignLocked: false }) }
        : { ok: true, status: 200, json: () => Promise.resolve({}) }
    ));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('post-delete success notice (sessionStorage postDeleteNotice)', () => {
  it('names the deleted campaign, consumes the transport, and never re-appears on a later visit', async () => {
    sessionStorage.setItem('postDeleteNotice', JSON.stringify({ campaign: 'qa-arena' }));

    const first = await renderSelection();
    expect(first.container.querySelector('.success-message[role="status"]')).toHaveTextContent(NOTICE_COPY);
    // Transport is consumed: the key never outlives the render it fed.
    expect(sessionStorage.getItem('postDeleteNotice')).toBeNull();
    first.unmount();

    // A later visit walks the no-transport branch and shows nothing — the
    // same branch a plain normal visit (no key ever armed) takes.
    const second = await renderSelection();
    expect(second.container.querySelector('[role="status"]')).not.toBeInTheDocument();
  });

  it('a corrupt notice is swept without rendering or crashing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    sessionStorage.setItem('postDeleteNotice', '{not json');
    const { container } = await renderSelection();

    expect(container.querySelector('[role="status"]')).not.toBeInTheDocument();
    expect(sessionStorage.getItem('postDeleteNotice')).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      'Failed to consume post-delete notice:',
      expect.any(Error)
    );
    errorSpy.mockRestore();
  });

  it('the notice rides the non-sticky toast lane: gone after the 4 s display window', async () => {
    vi.useFakeTimers();
    sessionStorage.setItem('postDeleteNotice', JSON.stringify({ campaign: 'qa-arena' }));
    getCharacterFolders.mockResolvedValue(['test-campaign', 'Frostfall']);
    render(<CampaignSelection isLocalhost={false} />);
    // Flush the mount effects + mocked service promises (no waitFor under fake timers).
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });

    expect(screen.getByRole('status')).toHaveTextContent(NOTICE_COPY);

    // The exact-duration boundary itself is pinned by useEphemeralToast.test.js;
    // the component contract here is simply NON-STICKY — the configured window
    // clears it (a {sticky:true} regression would leave it past 4000 ms).
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
