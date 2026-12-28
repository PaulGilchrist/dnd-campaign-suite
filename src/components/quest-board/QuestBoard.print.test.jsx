// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:41:32
// Item 4: the PLAYER quest board earns the same labeled Print verb — the
// visitor-reachable half of the handout family. HOST LANE ONLY: the button's
// honest disabled faces (loading window, then the empty board) and the
// open→close lifecycle (portal fed from live board rows; the board survives
// dismissal). Shell mechanics (portal, Close/Escape/backdrop, window.print)
// live in HandoutPreview.test.jsx; sheet content (notes whitelist, markdown,
// drafts, empty face) in QuestBoardHandout.test.jsx — do not duplicate them.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import QuestBoard from './QuestBoard';

vi.mock('../../services/ui/sseClient.js', () => ({
  subscribeToSSE: () => () => {},
}));

const jsonResponse = (body) => ({ ok: true, json: async () => body });

// The board lane's answer is injectable so a test can hold the loading window
// open with a deferred promise; the standings lane always answers empty here.
function installFetchSpy(boardResponse) {
  global.fetch = vi.fn(async (url) => {
    if (String(url).includes('/quests/board')) return boardResponse;
    if (String(url).includes('/factions/standings')) return jsonResponse({ factions: [] });
    throw new Error(`unexpected fetch: ${url}`);
  });
}

const renderBoard = () => render(<QuestBoard campaignName="test-campaign" />);
const printButton = () => screen.getByRole('button', { name: /Print Quest Board/ });

describe('QuestBoard — Print verb (host lane)', () => {
  it('honest disabled faces: the loading window, then the empty board', async () => {
    let releaseBoard;
    installFetchSpy(new Promise((resolve) => { releaseBoard = resolve; }));
    renderBoard();

    const btn = printButton();
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', 'Loading the quest board…');

    releaseBoard(jsonResponse({ quests: [] }));
    await waitFor(() => expect(btn).toHaveAttribute('title', 'No quests on the board to print yet'));
    expect(btn).toBeDisabled();
  });

  it('with rows: the click opens the sheet fed by live board state; closing leaves the board on screen', async () => {
    installFetchSpy(jsonResponse({
      quests: [
        { id: 'q1', name: 'The Lost Artifact', status: 'active', description: 'Find it.', rewards: '*500 gp*' },
        { id: 'q2', name: 'The Sunken Shrine', status: 'completed', description: 'Done.', rewards: '' },
      ],
    }));
    renderBoard();
    const btn = await screen.findByRole('button', { name: /Print Quest Board/ });
    await waitFor(() => expect(btn).toBeEnabled());
    fireEvent.click(btn);

    const portal = document.body.querySelector('.handout-preview-portal');
    expect(portal).not.toBeNull();
    expect(portal.textContent).toContain('The Lost Artifact');
    expect(portal.textContent).toContain('The Sunken Shrine');

    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(document.body.querySelector('.handout-preview-portal')).toBeNull();
    expect(screen.getByRole('button', { name: /Print Quest Board/ })).toBeInTheDocument();
  });
});