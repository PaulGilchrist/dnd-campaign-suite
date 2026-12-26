// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Player quest board contract: reads ONLY the two whitelisted board lanes via
// plain GETs (zero writes on mount — the board is presentation, not new
// access), groups Active → Completed → Failed (the pure derivation is pinned
// by questBoardData.test.js; here only the rendered wiring), never renders GM
// `notes` even if a row carried them (defense-in-depth behind the server
// whitelist), and re-groups / repaints LIVE on the shared-SSE
// quests-list-* / factions-list-* broadcasts — ONE subscription through
// subscribeToSSE, never a raw EventSource. The influence tier-class canon
// lives in InfluenceBadge.test.jsx; the Print verb lives in
// QuestBoard.print.test.jsx. Real campaign services over a fetch spy for the
// write census.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import QuestBoard from './QuestBoard';

let capturedHandler = null;
let subscribeCount = 0;
vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: (campaignName, handler) => {
    subscribeCount += 1;
    capturedHandler = handler;
    return () => { capturedHandler = null; };
  },
}));

const jsonResponse = (body) => ({ ok: true, json: async () => body });

let questsFixture;
let standingsFixture;
let boardFailure; // { error } payload — when set, the board lane answers !ok with it
let fetchCalls;

function installFetchSpy() {
  fetchCalls = [];
  global.fetch = vi.fn(async (url, options) => {
    fetchCalls.push({ url: String(url), options });
    if (String(url).includes('/api/campaigns/test-campaign/quests/board')) {
      if (boardFailure) {
        return { ok: false, json: async () => boardFailure };
      }
      return jsonResponse({ quests: questsFixture });
    }
    if (String(url).includes('/api/campaigns/test-campaign/factions/standings')) {
      return jsonResponse({ factions: standingsFixture });
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

const renderBoard = () => render(<QuestBoard campaignName="test-campaign" />);

describe('QuestBoard', () => {
  beforeEach(() => {
    capturedHandler = null;
    subscribeCount = 0;
    boardFailure = null;
    questsFixture = [
      { id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'Find it.', rewards: '500 gp' },
      { id: 'q2', name: 'The Sunken Shrine', status: 'completed', description: 'Done.', rewards: '' },
    ];
    standingsFixture = [
      { id: 'f1', name: 'Iron Consortium', influence: 2 },
      { id: 'f2', name: 'Cult of the Deep', influence: 9 },
    ];
    installFetchSpy();
  });

  it('mount reads ONLY the two whitelisted board lanes by GET — zero writes — and rides ONE shared SSE subscription, cleaning up on unmount', async () => {
    const { findByText, unmount } = renderBoard();
    await findByText('The Lost Artifact');

    expect(fetchCalls).toHaveLength(2);
    const urls = fetchCalls.map(c => c.url);
    expect(urls).toContain('/api/campaigns/test-campaign/quests/board');
    expect(urls).toContain('/api/campaigns/test-campaign/factions/standings');
    fetchCalls.forEach(({ url, options }) => {
      const method = options?.method || 'GET';
      expect(method, `write method ${method} against ${url}`).toBe('GET');
    });

    expect(subscribeCount).toBe(1);
    expect(capturedHandler).toBeTypeOf('function');
    unmount();
    expect(capturedHandler).toBeNull();
  });

  it('groups cards Active → Completed → Failed, each section labeled, rewards rendered', async () => {
    questsFixture = [
      ...questsFixture,
      { id: 'q3', name: 'The Hollow Crown', status: 'failed', description: 'Lost it.', rewards: '' },
    ];
    const { findByText, container } = renderBoard();
    await findByText('The Lost Artifact');

    const active = container.querySelector('.quest-board-group--active');
    const completed = container.querySelector('.quest-board-group--completed');
    const failed = container.querySelector('.quest-board-group--failed');
    expect(active).toHaveTextContent('The Lost Artifact');
    expect(active).toHaveTextContent('500 gp');
    expect(completed).toHaveTextContent('The Sunken Shrine');
    expect(failed).toHaveTextContent('The Hollow Crown');
    expect(screen.getByRole('heading', { name: /Active/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Completed/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Failed/ })).toBeInTheDocument();
  });

  it('renders NO GM notes even when a row carries them (server whitelist, honored client-side too)', async () => {
    questsFixture = [{
      id: 'q1',
      name: 'The Lost Artifact',
      status: 'active',
      description: 'A public lead.',
      rewards: 'Gold',
      notes: 'GM SECRET: the artifact is a fake planted by the cult',
    }];
    const { container, findByText } = renderBoard();
    await findByText('The Lost Artifact');
    expect(container.textContent).not.toContain('GM SECRET');
    expect(container.textContent).not.toContain('fake planted by the cult');
  });

  it('live re-groups when a GM flips a quest to Completed (quests-list SSE, no reload)', async () => {
    const { findByText, container } = renderBoard();
    await findByText('The Lost Artifact');
    // Empty groups are hidden, not rendered as theatre: the default fixture
    // (active + completed, no failed) paints exactly two sections.
    expect(container.querySelectorAll('.quest-board-group')).toHaveLength(2);

    questsFixture = questsFixture.map(q =>
      q.id === 'q1' ? { ...q, status: 'completed' } : q
    );
    capturedHandler({ key: 'quests-list-test-campaign', data: { action: 'replaced' } });

    await waitFor(() => {
      expect(container.querySelector('.quest-board-group--active')).toBeNull();
      expect(container.querySelector('.quest-board-group--completed')).toHaveTextContent('The Lost Artifact');
    });
  });

  it('live-repaints the standing strip on factions-list SSE and ignores other keys/campaigns', async () => {
    const { findByText, container } = renderBoard();
    await findByText('Iron Consortium');
    // 10-segment meter per faction row, filled per influence point:
    // 2 (Consortium) + 9 (Cult) = 11 filled segments.
    expect(container.querySelectorAll('.quest-board-influence-seg--filled')).toHaveLength(11);

    const callsBefore = fetchCalls.length;
    capturedHandler({ key: 'quests-list-other-campaign', data: { action: 'replaced' } });
    capturedHandler({ key: 'change-test-campaign-someKey', data: {} });
    capturedHandler(null);
    expect(fetchCalls.length).toBe(callsBefore);

    standingsFixture = [{ id: 'f2', name: 'Cult of the Deep', influence: 4 }];
    capturedHandler({ key: 'factions-list-test-campaign', data: { action: 'replaced' } });
    await waitFor(() => {
      expect(screen.queryByTitle('Influence: 9')).not.toBeInTheDocument();
      expect(screen.getByTitle('Influence: 4')).toBeInTheDocument();
      expect(screen.queryByText('Iron Consortium')).not.toBeInTheDocument();
    });
  });

  it('long descriptions earn a Show more / Show less toggle; short ones earn none', async () => {
    const long = 'Stanza. '.repeat(40);
    questsFixture = [
      { id: 'q1', name: 'Epic Lead', status: 'active', description: long, rewards: '' },
      { id: 'q2', name: 'Quick Favor', status: 'completed', description: 'Brief.', rewards: '' },
    ];
    const { findByText, container } = renderBoard();
    await findByText('Epic Lead');

    // The clamp class marks the collapsed long preview; the short card earns
    // no toggle at all — exactly one toggle exists on the board.
    expect(container.querySelector('.quest-board-description--clamped')).toHaveTextContent('Stanza.');
    expect(screen.getAllByRole('button', { name: /Show (more|less)/ })).toHaveLength(1);
    const toggle = screen.getByRole('button', { name: 'Show more' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('an empty board says so — no group theatre, no standings strip', async () => {
    questsFixture = [];
    standingsFixture = [];
    const { findByText, container } = renderBoard();
    await findByText(/No quests on the board yet/);
    expect(container.querySelectorAll('.quest-board-group')).toHaveLength(0);
    expect(container.querySelector('.quest-board-standings')).toBeNull();
  });

  it('a failed board load SAYS SO: .quest-board-error strip carries the server message, then clears on the next good reload', async () => {
    // questsService.loadQuestBoard THROWS the server {error} on !ok (throw
    // contract, live-verified 2026-12-02) — the board must surface it, never
    // render an honestly-empty platitude over a swallowed failure.
    boardFailure = { error: 'boom' };
    const { findByRole, container } = renderBoard();
    const strip = await findByRole('alert');
    expect(strip).toHaveClass('quest-board-error');
    expect(strip).toHaveTextContent('boom');
    expect(container.querySelectorAll('.quest-board-card-name')).toHaveLength(0);
    expect(screen.queryByText(/No quests on the board yet/)).not.toBeInTheDocument();

    // recovery: the SSE-triggered reload succeeds, the strip disappears, rows return.
    boardFailure = null;
    capturedHandler({ key: 'quests-list-test-campaign', data: { action: 'replaced' } });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(container.querySelector('.quest-board-card-name')).toHaveTextContent('The Lost Artifact');
    });
  });
});