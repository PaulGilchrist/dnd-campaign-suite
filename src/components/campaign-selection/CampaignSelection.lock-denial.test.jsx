// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Backlog 2026-11-11 LZ — quick-create lock denial is INLINE, not a full-page
// dead end. A refused CREATE (the CAMPAIGN_LOCK 403 for an off-allowlist name)
// must keep the modal open, PRESERVE the typed name, and render the server's
// plain-English refusal inside the dialog — the full-page "Campaign locked to
// … / Reload Page" screen stays reserved for genuine load/select failures.
// Pinned here: the standard New Campaign modal (direct fetch 403) and the
// seeded lane (createSeededCampaign surfaces the server error verbatim),
// including the retry-after-refusal success that closes the dialog with no
// error residue. Owned by siblings, NOT re-pinned here: empty/whitespace name
// validation and the success+reload path (CampaignSelection.test.jsx), preset
// routing and default names (CampaignSelection.seeded-campaign.test.jsx),
// focus restoration after a refusal (CampaignSelection.seeded-refocus.test.
// jsx), lock disclosure/prefill (CampaignSelection.lock-hint.test.jsx), the
// dialog a11y tiers (standard-modal-a11y / seed-modal-a11y), dismissal
// (CampaignSelection.create-modal-dismiss.test.jsx) and the modal singleton
// (CampaignSelection.modal-singleton.test.jsx).
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';
import { createSeededCampaign } from '../../services/campaign/seededCampaign.js';
import { getCharacterFolders } from '../../services/campaign/campaignService.js';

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
// Keep the real localDateStamp (seed modal default name uses it); mock only
// the orchestrator that POSTs to the server.
vi.mock('../../services/campaign/seededCampaign.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createSeededCampaign: vi.fn(),
}));

// The verbatim shape server/utils/campaignLock.js createCampaignCreateGuard
// returns for an off-allowlist quick-create name under CAMPAIGN_LOCK.
const LOCK_DENIED =
  'Campaign locked to "test-campaign" — a new campaign named "Frostfall II" '
  + 'cannot be created while locked. Only these campaign names are allowed: test-campaign.';

const httpResponse = ({ ok = true, body = {} } = {}) => ({
  ok,
  status: ok ? 200 : 403,
  json: () => Promise.resolve(body),
});

// The picker mirrors CampaignAdmin's mount-time GET /api/server-config
// (pre-commit lock disclosure, backlog 2026-11-22 QQ); the stub answers that
// lane inertly-unlocked so the create-POST spy sees only the lane under test.
function stubFetch(...responses) {
  const fetchMock = vi.fn();
  responses.forEach((response) => fetchMock.mockResolvedValue(response));
  vi.stubGlobal('fetch', (url, ...rest) =>
    (String(url).includes('/api/server-config')
      ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ campaignLocked: false }) })
      : fetchMock(url, ...rest)));
  return fetchMock;
}

function stubReload() {
  const reloadSpy = vi.fn();
  vi.stubGlobal('location', { reload: reloadSpy });
  return reloadSpy;
}

async function renderCampaigns({ folders = ['test-campaign'], ...props } = {}) {
  getCharacterFolders.mockResolvedValue(folders);
  render(<CampaignSelection {...props} />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
}

const nameInput = () => screen.getByPlaceholderText('Enter campaign name');

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('standard New Campaign modal — lock denial stays inline', () => {
  it('403 from POST /api/campaigns: modal stays open, name preserved, denial renders inside the dialog', async () => {
    const reloadSpy = stubReload();
    stubFetch(httpResponse({ ok: false, body: { error: LOCK_DENIED } }));
    await renderCampaigns();

    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }));
    fireEvent.change(nameInput(), { target: { value: 'Frostfall II' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    });

    // The denial renders as an inline alert INSIDE the still-open dialog…
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(LOCK_DENIED);
    });
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'));
    // …the typed name is preserved and the app never dropped to the full-page
    // lock/Reload screen.
    expect(nameInput()).toHaveValue('Frostfall II');
    expect(screen.queryByRole('button', { name: 'Reload Page' })).not.toBeInTheDocument();
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Campaign created successfully/)).not.toBeInTheDocument();
  });
});

describe('seeded quick-create modal — denial stays inline, retry clears it', () => {
  it('a createSeededCampaign refusal renders inside the dialog with the typed name preserved; a later success closes it with no error residue', async () => {
    const reloadSpy = stubReload();
    createSeededCampaign.mockRejectedValue(new Error(LOCK_DENIED));
    await renderCampaigns();

    fireEvent.click(screen.getByRole('button', { name: /New Starter Adventure/ }));
    fireEvent.change(nameInput(), { target: { value: 'My Starter' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    });

    // Refusal face: inline alert inside the still-open dialog, typed name
    // preserved, no full-page swap.
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(LOCK_DENIED);
    });
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'));
    expect(nameInput()).toHaveValue('My Starter');
    expect(screen.queryByRole('button', { name: 'Reload Page' })).not.toBeInTheDocument();
    expect(reloadSpy).not.toHaveBeenCalled();

    // Retry lane after clearing the refusal (createSeededCampaign now
    // succeeds): modal closes, no alert residue, never a reload screen.
    createSeededCampaign.mockResolvedValue({ name: 'My Starter', seed: 1, seeded: {} });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload Page' })).not.toBeInTheDocument();
    expect(reloadSpy).not.toHaveBeenCalled();
  });
});