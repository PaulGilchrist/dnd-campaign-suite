// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
// First-session checklist: visibility keyed on the starter seed document,
// steps name the GENERATED entities and deep-link real views, origin gating
// hides the GM rows, and dismiss writes NOTHING (pure onboarding).
// Quest-count live-sync (SSE lanes) is pinned in
// FirstSessionChecklist.sse-sync.test.jsx; the Admin regenerate step's
// accessible-name disambiguation lives in
// campaign-admin/CampaignAdmin.regenerate.test.jsx (stronger: it renders the
// real two-element context the disambiguation exists for).
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import FirstSessionChecklist from './FirstSessionChecklist.jsx';
import { loadStarterSeed } from '../../services/campaign/starterSeedService.js';
import { loadQuestBoard } from '../../services/campaign/questsService.js';

vi.mock('../../services/campaign/starterSeedService.js', () => ({
  loadStarterSeed: vi.fn(),
}));

// Quest step counts the LIVE board rows (backlog 2026-11-20 VN) — mocked at
// the service boundary so no fetch reaches a server; the SSE re-fetch leg is
// pinned in FirstSessionChecklist.sse-sync.test.jsx.
vi.mock('../../services/campaign/questsService.js', () => ({
  loadQuestBoard: vi.fn(),
}));

// Shared SSE client is exercised in FirstSessionChecklist.sse-sync.test.jsx;
// here it just needs to be inert (no EventSource in jsdom).
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: vi.fn(() => () => {}),
}));

const SEED = {
  version: 1,
  seed: 42,
  entities: {
    settlement: 'Thornhollow',
    hexMap: { name: 'Thornhollow Countryside', slug: 'thornhollow-countryside' },
    dungeonMap: { name: 'Crypt of X', slug: 'crypt-of-x' },
    dungeonTitle: 'Crypt of X',
    quests: ['Starter — Into the Ruins', 'Starter — Trouble in Town', 'Starter — The Spoils'],
    encounters: ['Dungeon Wave 1', 'Dungeon Wave 2', 'Dungeon Wave 3'],
  },
};

// Three whitelisted board rows — the honest live face on a fresh seed.
const BOARD_ROWS = [
  { id: 'q1', name: 'Starter — Into the Ruins', status: 'active' },
  { id: 'q2', name: 'Starter — Trouble in Town', status: 'active' },
  { id: 'q3', name: 'Starter — The Spoils', status: 'active' },
];

beforeEach(() => {
  vi.clearAllMocks();
  loadQuestBoard.mockResolvedValue(BOARD_ROWS);
});

describe('FirstSessionChecklist', () => {
  it('renders nothing when the campaign has no starter seed', async () => {
    loadStarterSeed.mockResolvedValue(null);
    render(<FirstSessionChecklist campaignName="test-campaign" />);
    await waitFor(() => expect(loadStarterSeed).toHaveBeenCalled());
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('names the generated entities and deep-links each step into a real view', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    const onNavigate = vi.fn();
    const onBuildHeroes = vi.fn();
    render(<FirstSessionChecklist campaignName="qa-starter" onNavigate={onNavigate} onBuildHeroes={onBuildHeroes} isLocalhost />);

    await waitFor(() => expect(screen.getByText(/See who lives in Thornhollow/)).toBeInTheDocument());
    expect(screen.getByText(/the portal of Crypt of X through the fog/)).toBeInTheDocument();
    expect(screen.getByText(/Join Dungeon Wave 1/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Build your heroes (+ Character)'));
    expect(onBuildHeroes).toHaveBeenCalled();
    fireEvent.click(screen.getByText(/See who lives in Thornhollow/));
    expect(onNavigate).toHaveBeenCalledWith('settlements');
    fireEvent.click(screen.getByText(/the portal of Crypt of X through the fog/));
    expect(onNavigate).toHaveBeenCalledWith('mapsManager');
    // backlog 2026-11-11 KW: the wave step carries the 'load' intent so App
    // auto-opens the builder's Load modal; backlog 2026-12-05 (run AT) it also
    // forwards the EXACT seeded wave name so the modal pre-highlights that
    // row. Sibling steps stay single-arg (the exact-argument assertions above
    // would fail on a (view, undefined) call, pinning their byte-unchanged
    // behavior).
    fireEvent.click(screen.getByText(/Join Dungeon Wave 1/));
    expect(onNavigate).toHaveBeenCalledWith('encounter', 'load', 'Dungeon Wave 1');
    fireEvent.click(screen.getByText(/campaign log/));
    expect(onNavigate).toHaveBeenCalledWith('campaignLog');
  });

  // The Build-heroes row is a GM-runbook row, kept on the localhost screen by
  // owner choice 2026-12-07. It is NOT a creation gate: a player creates their
  // own character through the sidebar `+ Add Character` door or the
  // zero-character card (both origin-open, and the POST/PUT lanes answer every
  // client). App always passes onBuildHeroes, so this row must still self-gate
  // or it would show players a runbook step they don't run from here. The
  // Allies and Regenerate rows are GM-only on the same gate.
  it('hides the GM-only rows (Build-heroes, Allies, Regenerate) from a visitor origin even when onBuildHeroes is provided', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    const visitorProps = { campaignName: 'qa-starter', onNavigate: vi.fn(), onBuildHeroes: vi.fn() };
    render(<FirstSessionChecklist {...visitorProps} isLocalhost={false} />);
    await waitFor(() => expect(screen.getByText(/See who lives in Thornhollow/)).toBeInTheDocument());
    expect(screen.queryByText('Build your heroes (+ Character)')).not.toBeInTheDocument();
    expect(screen.queryByText(/🤝 Allies/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Regenerate/)).not.toBeInTheDocument();
    // Shared steps still render for the visitor (only the dead-end doors are gone).
    expect(screen.getByText(/Review the starter quests/)).toBeInTheDocument();

    render(<FirstSessionChecklist {...visitorProps} isLocalhost />);
    await waitFor(() => expect(screen.getAllByText('Build your heroes (+ Character)').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/Admin → Regenerate/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/🤝 Allies/).length).toBeGreaterThan(0);
  });

  // Backlog 2026-11-20 VN: the quest step must count the LIVE board, never
  // seed.entities.quests.length — the seed doc is immutable, so a deleted or
  // drafted-away quest must not keep the panel advertising a stale number.
  it('counts the quest step from the live board GET, not the seed document', async () => {
    loadStarterSeed.mockResolvedValue(SEED); // 3 quests named in the seed…
    loadQuestBoard.mockResolvedValue(BOARD_ROWS.slice(0, 2)); // …but only 2 live on the board
    const onNavigate = vi.fn();
    render(<FirstSessionChecklist campaignName="qa-starter" onNavigate={onNavigate} />);

    await waitFor(() => expect(screen.getByText('Review the starter quests (2 on the board)')).toBeInTheDocument());
    expect(screen.queryByText(/seeded/)).not.toBeInTheDocument();
    expect(loadQuestBoard).toHaveBeenCalledWith('qa-starter');
    // The deep link into the quests view is unchanged.
    fireEvent.click(screen.getByText('Review the starter quests (2 on the board)'));
    expect(onNavigate).toHaveBeenCalledWith('quests');
  });

  it('shows no number while the board GET is pending, then the honest live count', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    let resolveBoard;
    loadQuestBoard.mockReturnValue(new Promise(resolve => { resolveBoard = resolve; }));
    render(<FirstSessionChecklist campaignName="qa-starter" />);

    await waitFor(() => expect(screen.getByText(/See who lives in Thornhollow/)).toBeInTheDocument());
    // Pending face: the step renders but fabricates no seed-time number.
    expect(screen.getByText('Review the starter quests')).toBeInTheDocument();
    expect(screen.queryByText(/\(\d/)).not.toBeInTheDocument();

    resolveBoard(BOARD_ROWS);
    await waitFor(() => expect(screen.getByText('Review the starter quests (3 on the board)')).toBeInTheDocument());
  });

  it('keeps the no-number face when the board GET fails, with nothing uncaught', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    loadQuestBoard.mockRejectedValue(new Error('board down'));
    render(<FirstSessionChecklist campaignName="qa-starter" />);

    await waitFor(() => expect(screen.getByText('Review the starter quests')).toBeInTheDocument());
    await new Promise(r => setTimeout(r, 20));
    // No fabricated count ever appears; the rejection is handled (logged once,
    // never left as an uncaught rejection) and siblings keep their copy.
    expect(screen.queryByText(/\(\d/)).not.toBeInTheDocument();
    expect(screen.getByText(/See who lives in Thornhollow/)).toBeInTheDocument();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });

  it('dismiss hides the panel and writes nothing', async () => {
    loadStarterSeed.mockResolvedValue(SEED);
    render(<FirstSessionChecklist campaignName="qa-starter" />);
    await waitFor(() => expect(screen.getByText(/See who lives in Thornhollow/)).toBeInTheDocument());

    fireEvent.click(screen.getByTitle('Dismiss checklist'));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    // Pure onboarding: the ONLY server traffic is the seed GET itself.
    expect(loadStarterSeed).toHaveBeenCalledTimes(1);
    expect(loadStarterSeed).toHaveBeenCalledWith('qa-starter');
  });
});