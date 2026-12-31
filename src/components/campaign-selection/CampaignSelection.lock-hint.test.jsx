// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Quick-create lock disclosure + lock-aware prefill (backlog 2026-11-22 QQ,
// sharpened by the seed-prefill-lock-aware and RT affinity improves): when GET
// /api/server-config reports campaignLocked, every open quick-create modal
// surfaces an inline note (.admin-lock-note — the Admin rename/delete note's
// class) enumerating the allowed campaign names, and the seed modals PREFILL a
// free allowlisted name — preset affinity first (Arena→qa-arena,
// Starter→qa-starter), falling back to the first free member of the
// server-reported order — so a zero-edit Create commits the preset actually
// opened. The note may NEVER be false about the field's current value: the
// refusal clause appears only while that value is outside the allowlist.
// Owned here: the component wiring around the pure laws (config-string parse
// → lockNames, folder list → existingCampaigns — the seedPrefillName law
// itself lives in services/campaign/seededCampaign.seed-prefill.test.js),
// seedLockNoteText's exact copy per face, the zero-edit create commit, and
// the fail-open face. NOT re-pinned here: create routing with a typed name
// (CampaignSelection.seeded-campaign), inline lock denial on a refused create
// (CampaignSelection.lock-denial), the Cancel/Escape/backdrop zero-create-
// traffic law (CampaignSelection.create-modal-dismiss), dated-default copy
// (CampaignSelection.seeded-campaign).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import CampaignSelection from './CampaignSelection.jsx';
import { seededDefaultName } from '../../services/campaign/seededCampaign.js';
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
vi.mock('../../services/campaign/campaignMetaService.js', () => ({
  getCampaignTypes: vi.fn(async () => ({})),
  CAMPAIGN_TYPE_BADGES: {},
}));
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn(() => () => {}),
}));
// Keep the real date-stamp/prefill helpers (the modal prefill and the note
// share seededDefaultName); mock only the orchestrator that POSTs to the server.
vi.mock('../../services/campaign/seededCampaign.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createSeededCampaign: vi.fn(),
}));

import { createSeededCampaign } from '../../services/campaign/seededCampaign.js';

// Live harness shape: GET /api/server-config under
// CAMPAIGN_LOCK='test-campaign,qa-arena,qa-starter'.
const SET_LOCK = 'test-campaign,qa-arena,qa-starter';
const ALLOWLIST = 'test-campaign, qa-arena, qa-starter';
// Live public/campaigns/ baseline: test-campaign taken → qa-arena is free.
const BASELINE_FOLDERS = ['Frostfall', 'test-campaign', 'Testing G1', 'Testing G2', 'Testing G3'];
// Both qa-* members taken → no free allowlisted name exists.
const ALL_TAKEN_FOLDERS = [...BASELINE_FOLDERS, 'qa-arena', 'qa-starter'];

function mockServerConfig(config) {
  const fetchMock = vi.fn(async (url) => ({
    ok: true,
    status: 200,
    json: async () => {
      if (String(url).includes('/api/server-config')) return config;
      return {};
    },
  }));
  vi.stubGlobal('fetch', fetchMock);
}

const LOCKED = { campaignLocked: true, lockedCampaign: SET_LOCK };

async function renderSelection(folders = BASELINE_FOLDERS) {
  getCharacterFolders.mockResolvedValue(folders);
  getCharacterFiles.mockResolvedValue([]);
  loadCharacters.mockResolvedValue([]);
  render(<CampaignSelection isLocalhost />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
  // Wait for the mount-time config fetch to land before opening any modal.
  await waitFor(() => expect(fetch).toHaveBeenCalled());
}

const nameInput = () => screen.getByLabelText('New campaign name');

function openSeedModal(buttonName) {
  fireEvent.click(screen.getByRole('button', { name: buttonName }));
  return screen.getByRole('dialog');
}

function noteText(dialog) {
  const note = dialog.querySelector('.admin-lock-note');
  return note ? note.textContent.replace(/\s+/g, ' ') : null;
}

// Exact rendered copy for a modal whose current input COMMITS: honest
// allowlist disclosure with NO refusal claim.
const commitableNote = `Campaign is locked. Only these campaign names are allowed: ${ALLOWLIST}.`;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('locked: actionable prefill + honest allowlist note', () => {
  // One law per row, all through the component: openSeedModal parses the
  // config string, passes the folder list as existingCampaigns, and the
  // rendered note must disclose without claiming refusal about a commit-able
  // input. Row 3 pins the folders→existingCampaigns wiring (with qa-starter
  // existing, a component that ignored the folder list would prefill the
  // taken qa-starter, not the first free member).
  it.each([
    ['the Arena modal', /New Arena Battle/, 'qa-arena', BASELINE_FOLDERS],
    ['the Starter modal', /New Starter Adventure/, 'qa-starter', BASELINE_FOLDERS],
    ['the Starter modal with qa-starter taken', /New Starter Adventure/, 'qa-arena', [...BASELINE_FOLDERS, 'qa-starter']],
  ])('locked: %s prefills "%s" and discloses the allowlist without claiming refusal', async (_label, button, expected, folders) => {
    mockServerConfig(LOCKED);
    await renderSelection(folders);

    const dialog = openSeedModal(button);
    expect(nameInput()).toHaveValue(expected);
    expect(noteText(dialog)).toBe(commitableNote);
  });

  it('a zero-edit Create commits the prefilled free name through the orchestrator', async () => {
    mockServerConfig(LOCKED);
    createSeededCampaign.mockResolvedValue({ name: 'qa-arena', seed: 1, seeded: {} });
    await renderSelection();

    openSeedModal(/New Arena Battle/);
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createSeededCampaign).toHaveBeenCalledWith('arena', { name: 'qa-arena' }));
  });

  it('the note tracks the CURRENT input: a typed off-allowlist name is named as refused, reverting drops the claim', async () => {
    mockServerConfig(LOCKED);
    await renderSelection();

    const dialog = openSeedModal(/New Arena Battle/);
    fireEvent.change(nameInput(), { target: { value: 'Doom Launch Pad' } });
    expect(noteText(dialog)).toBe(
      'Campaign is locked — the name "Doom Launch Pad" will be refused. ' +
      `Only these campaign names are allowed: ${ALLOWLIST}.`
    );
    fireEvent.change(nameInput(), { target: { value: 'qa-starter' } });
    expect(noteText(dialog)).toBe(commitableNote);
  });
});

describe('locked with NO free allowlisted name', () => {
  it('the modal keeps the dated default and the note honestly names it as refused (no silent invalid state)', async () => {
    mockServerConfig(LOCKED);
    await renderSelection(ALL_TAKEN_FOLDERS);

    const dialog = openSeedModal(/New Arena Battle/);
    expect(nameInput()).toHaveValue(seededDefaultName('Arena'));
    expect(noteText(dialog)).toBe(
      `Campaign is locked — the prefilled default (${seededDefaultName('Arena')}) ` +
      `will be refused. Only these campaign names are allowed: ${ALLOWLIST}.`
    );
  });
});

describe('standard New Campaign modal under lock', () => {
  it('discloses the allowlist with the prefix-less conditional clause and an empty prefill', async () => {
    mockServerConfig(LOCKED);
    await renderSelection();

    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }));
    expect(noteText(screen.getByRole('dialog'))).toBe(
      'Campaign is locked — a name outside the allowlist will be refused. ' +
      `Only these campaign names are allowed: ${ALLOWLIST}.`
    );
    expect(nameInput()).toHaveValue('');
  });
});

describe('unlocked face: dated prefill unchanged, no lock note anywhere', () => {
  it('neither the seed modal nor the standard modal renders a lock note', async () => {
    mockServerConfig({ campaignLocked: false });
    await renderSelection();

    const seedDialog = openSeedModal(/New Arena Battle/);
    expect(noteText(seedDialog)).toBeNull();
    // Prefill unchanged on the unlocked face too.
    expect(nameInput()).toHaveValue(seededDefaultName('Arena'));
    // Cancel here is plumbing only (the singleton guard blocks a second
    // modal); the dismiss law itself is owned by create-modal-dismiss.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'New Campaign' }));
    expect(noteText(screen.getByRole('dialog'))).toBeNull();
  });
});

describe('fails open: a failed config fetch', () => {
  it('renders no lock note and keeps the dated prefill', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    await renderSelection();

    const dialog = openSeedModal(/New Arena Battle/);
    expect(noteText(dialog)).toBeNull();
    expect(nameInput()).toHaveValue(seededDefaultName('Arena'));
  });
});