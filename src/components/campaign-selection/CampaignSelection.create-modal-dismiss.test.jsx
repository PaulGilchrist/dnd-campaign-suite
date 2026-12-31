// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Lane: quick-create modal dismiss (backlog 2026-11-13 DG). The three
// Create-family modals (New Campaign / New Arena Battle / New Starter
// Adventure) used to answer ONLY their Cancel/Create buttons — Escape and a
// pure backdrop click left them mounted with the quick-create buttons stuck
// disabled. OWNED here: the WAI-ARIA parity wired through
// hooks/ui/useModalDismiss.js — per modal, EVERY inert face (Escape, a
// mousedown+click fully on the .modal-overlay, Cancel) closes with ZERO
// create traffic (neither createSeededCampaign nor a POST /api/campaigns) and
// no native confirm, and every quick-create button re-enables; the
// panel→backdrop drag guard holds; mid-seeding dismiss stays inert on ALL
// faces with the typed name preserved (backlog SS 2026-11-22); and a
// dismissed modal still Creates end-to-end on re-open. Not re-pinned here:
// the singleton disable law (CampaignSelection.modal-singleton.test.jsx), the
// role=dialog tier (CampaignSelection.seed-modal-a11y.test.jsx), and the
// standard Create happy path — POST body, success states, reload timing
// (CampaignSelection.test.jsx 'campaign creation').
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
import { createSeededCampaign } from '../../services/campaign/seededCampaign.js';

const arenaBtn = () => screen.getByRole('button', { name: /New Arena Battle/ });
const starterBtn = () => screen.getByRole('button', { name: /New Starter Adventure/ });
const newCampaignBtn = () => screen.getByRole('button', { name: /New Campaign/ });
const overlays = () => document.querySelectorAll('.modal-overlay');
const overlay = () => document.querySelector('.modal-overlay');
const nameInput = () => screen.getByPlaceholderText('Enter campaign name');

// Every inert dismiss face must be fully inert server-side: no seeded
// orchestrator, no raw POST /api/campaigns, and no native confirm prompt.
// The fetch spy records only non-config fetches (see stubConfigAwareFetch).
function expectZeroCreateTraffic() {
  expect(createSeededCampaign).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(confirmSpy).not.toHaveBeenCalled();
}

// The original DG symptom in one assertion block: after a dismiss the whole
// quick-create row is clickable again.
function expectQuickCreateRowEnabled() {
  expect(newCampaignBtn()).toBeEnabled();
  expect(arenaBtn()).toBeEnabled();
  expect(starterBtn()).toBeEnabled();
}

async function renderSelection() {
  getCharacterFolders.mockResolvedValue(['Campaign1']);
  render(<CampaignSelection isLocalhost />);
  await waitFor(() => {
    expect(screen.queryByText('Loading campaigns...')).not.toBeInTheDocument();
  });
}

// Backlog 2026-11-22 QQ: the picker mirrors CampaignAdmin's mount-time
// GET /api/server-config (pre-commit lock disclosure). The zero-create-traffic
// law is about the CONFIGURED (unlocked) config lane plus POST /api/campaigns,
// so the stub answers /api/server-config inline-unlocked — the spy below then
// honestly records only create traffic.
function stubConfigAwareFetch() {
  const spy = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ campaignLocked: false }) });
  vi.stubGlobal('fetch', (url, ...rest) =>
    (String(url).includes('/api/server-config')
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ campaignLocked: false }) })
      : spy(url, ...rest)));
  return spy;
}

let fetchSpy;
let confirmSpy;

beforeEach(() => {
  vi.clearAllMocks();
  fetchSpy = stubConfigAwareFetch();
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('every Create-family modal answers every inert dismiss face', () => {
  // One parameterized law per modal: Escape, a pure backdrop click, and the
  // Cancel button each (a) close the overlay, (b) generate ZERO create
  // traffic, and (c) re-enable the quick-create row — the original DG family
  // (buttons stuck disabled behind a live overlay) plus the no-confirm law,
  // now proven on all three modals across all three faces.
  it.each([
    ['New Arena Battle', arenaBtn],
    ['New Starter Adventure', starterBtn],
    ['New Campaign', newCampaignBtn],
  ])('%s: Escape, backdrop click, and Cancel each close with zero create traffic', async (heading, open) => {
    await renderSelection();
    fireEvent.click(open());
    expect(screen.getByRole('heading', { level: 2, name: heading })).toBeInTheDocument();

    // Face 1: Escape from the (autofocused) name input — the WAI-ARIA law.
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    expect(overlays()).toHaveLength(0);
    expectZeroCreateTraffic();
    expectQuickCreateRowEnabled();

    // Face 2: mousedown + click fully on the backdrop (a true click-outside).
    fireEvent.click(open());
    fireEvent.mouseDown(overlay());
    fireEvent.click(overlay());
    expect(overlays()).toHaveLength(0);
    expectZeroCreateTraffic();
    expectQuickCreateRowEnabled();

    // Face 3: the Cancel button — the lane that always worked, now proven
    // traffic-free on all three modals.
    fireEvent.click(open());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(overlays()).toHaveLength(0);
    expectZeroCreateTraffic();
    expectQuickCreateRowEnabled();
  });
});

describe('dismiss never corrupts the create lane', () => {
  it('a re-opened seed modal still Creates end-to-end after an Escape dismiss', async () => {
    createSeededCampaign.mockResolvedValue({ name: 'Arena-reopen' });
    await renderSelection();
    fireEvent.click(arenaBtn());
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    expect(overlays()).toHaveLength(0);

    fireEvent.click(arenaBtn());
    fireEvent.change(nameInput(), { target: { value: 'qa-arena' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(createSeededCampaign).toHaveBeenCalledTimes(1);
    });
    expect(createSeededCampaign).toHaveBeenCalledWith('arena', { name: 'qa-arena' });
    expect(overlays()).toHaveLength(0);
  });

  // Backlog SS 2026-11-22 (live-refocus improve): mid-create the browser face
  // is focus stranded at BODY, so an Escape that must stay inert arrives
  // TARGETED AT BODY — the hook's window rescue lane, not the subtree lane.
  // The seed lane's disabledRef gate held, but the standard modal's
  // PERSISTENT rescue lane answered ANY mounted .modal-content and ran its
  // closeModal, silently wiping the shared typed name while the seed modal
  // stayed open. All three inert faces are tried in ONE stalled-create flow:
  // none may fire, the typed name survives, and the create still completes.
  it('every dismiss face stays fully inert mid-create (typed name preserved) and the create still completes', async () => {
    let settleSeed;
    createSeededCampaign.mockReturnValue(new Promise((resolve) => { settleSeed = resolve; }));
    await renderSelection();
    fireEvent.click(arenaBtn());
    fireEvent.change(nameInput(), { target: { value: 'Typed Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    // seeding:true rendered: the action row is disabled.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    });

    // Face 1: subtree Escape (focus inside the panel).
    fireEvent.keyDown(nameInput(), { key: 'Escape' });
    // Face 2: body-targeted Escape — jsdom keeps no focus after click, so
    // place it where the browser strands it.
    nameInput().blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // Face 3: pure backdrop mousedown + click.
    fireEvent.mouseDown(overlay());
    fireEvent.click(overlay());

    expect(overlays()).toHaveLength(1);
    expect(nameInput().value).toBe('Typed Name');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    settleSeed({ name: 'Arena-flight' });
    await waitFor(() => {
      expect(overlays()).toHaveLength(0);
    });
  });
});

describe('the drag guard and panel clicks never dismiss', () => {
  it('panel-originated clicks and a panel-started drag released on the backdrop never dismiss; the next pure backdrop click does', async () => {
    await renderSelection();
    fireEvent.click(arenaBtn());
    const panel = document.querySelector('.modal-content');

    // Clicks bubbling from inside the panel (heading, then the panel itself).
    fireEvent.click(panel.querySelector('h2'));
    fireEvent.click(panel);
    expect(overlays()).toHaveLength(1);

    // A drag started inside the panel and released on the backdrop: the
    // panelMouseDown guard holds (a text selection dragged off the panel is
    // not a dismiss intent).
    fireEvent.mouseDown(panel.querySelector('h2'));
    fireEvent.click(overlay());
    expect(overlays()).toHaveLength(1);
    expectZeroCreateTraffic();

    // The guard resets: the next pure backdrop click still dismisses.
    fireEvent.mouseDown(overlay());
    fireEvent.click(overlay());
    expect(overlays()).toHaveLength(0);
    expectZeroCreateTraffic();
  });
});