// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// Seeded quick-create lane on campaign selection (arena-starter §2.3/§3.4):
// the localhost-only create row (renamed standard create + Arena/Starter),
// each preset's Create routing through the shared orchestrator straight into
// the new campaign, and the LOCAL-date default name under a UTC-rolled-ahead
// clock. LAN clients get none of the create row. Owned by siblings, NOT
// re-pinned here: rejection display (CampaignSelection.lock-denial), lock
// disclosure/prefill and the dated-default face (CampaignSelection.lock-hint),
// the role=dialog tier (CampaignSelection.seed-modal-a11y), dismissal
// (CampaignSelection.create-modal-dismiss), singleton behavior
// (CampaignSelection.modal-singleton) and refocus (CampaignSelection.seeded-refocus).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';
import { createSeededCampaign } from '../../services/campaign/seededCampaign.js';
import {
  getCharacterFolders,
  getCharacterFiles,
  loadCharacters,
} from '../../services/campaign/campaignService.js';

vi.mock('../../services/campaign/campaignService.js', () => ({
  getCharacterFolders: vi.fn(),
  getCharacterFiles: vi.fn(),
  loadCharacters: vi.fn(),
  getCampaignSummaries: vi.fn(async () => ({})),
}));

// Keep the real localDateStamp (the modal default uses it); mock only the
// orchestrator that POSTs to the server.
vi.mock('../../services/campaign/seededCampaign.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createSeededCampaign: vi.fn(),
}));

async function renderSelection(props = {}) {
  getCharacterFolders.mockResolvedValue(['Campaign1']);
  getCharacterFiles.mockResolvedValue([]);
  loadCharacters.mockResolvedValue([]);
  render(<CampaignSelection {...props} />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('quick-create row visibility', () => {
  it('names the standard create alongside the quick-create entries on localhost', async () => {
    await renderSelection({ isLocalhost: true });
    expect(screen.getByRole('button', { name: 'New Campaign' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Arena Battle/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Starter Adventure/ })).toBeInTheDocument();
  });

  it('hides Arena/Starter from LAN clients', async () => {
    // The New Campaign face of the same law is pinned by
    // CampaignSelection.localhost-gating.test.jsx, which delegates this one here.
    await renderSelection({ isLocalhost: false });
    expect(screen.queryByRole('button', { name: /New Arena Battle/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /New Starter Adventure/ })).not.toBeInTheDocument();
  });
});

describe('seeded create routes through the orchestrator', () => {
  const SEED_BUTTONS = { arena: /New Arena Battle/, starter: /New Starter Adventure/ };

  // Happy-path routing law for BOTH preset keys — the 'starter' key is pinned
  // nowhere else. Rejection display and lock-aware prefill are sibling lanes
  // (see the file header), so this uses a typed name on the unlocked face.
  it.each([
    ['arena', 'Arena-Refuge'],
    ['starter', 'Starter-Refuge'],
  ])('the %s preset enters the campaign it creates', async (preset, createdName) => {
    const onCampaignSelect = vi.fn();
    createSeededCampaign.mockResolvedValue({ name: createdName, seed: 1, seeded: {} });
    await renderSelection({ isLocalhost: true, onCampaignSelect });

    fireEvent.click(screen.getByRole('button', { name: SEED_BUTTONS[preset] }));
    fireEvent.change(screen.getByPlaceholderText('Enter campaign name'), { target: { value: 'typed-name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createSeededCampaign).toHaveBeenCalledWith(preset, { name: 'typed-name' }));
    await waitFor(() => expect(onCampaignSelect).toHaveBeenCalledWith(createdName, []));
    // Straight into the new campaign: the seed modal is gone.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('dated default name', () => {
  it('defaults both modal flavors to the LOCAL date when UTC has rolled ahead', async () => {
    // 2026-11-05T00:30Z is 2026-11-04 19:30 in New York — the old UTC-ISO
    // recipe offered `Arena-20261105` ("tomorrow") at that moment. This is
    // the only pin of the component's date source under a local≠UTC split:
    // lock-hint compares against seededDefaultName (host-TZ-insensitive).
    const realTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    // Fake ONLY Date — full fake timers would freeze waitFor's polling.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-05T00:30:00Z'));
    try {
      await renderSelection({ isLocalhost: true });

      fireEvent.click(screen.getByRole('button', { name: /New Arena Battle/ }));
      expect(screen.getByPlaceholderText('Enter campaign name')).toHaveValue('Arena-20261104');
      fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));

      fireEvent.click(screen.getByRole('button', { name: /New Starter Adventure/ }));
      expect(screen.getByPlaceholderText('Enter campaign name')).toHaveValue('Starter-20261104');
    } finally {
      vi.useRealTimers();
      process.env.TZ = realTz;
    }
  });
});