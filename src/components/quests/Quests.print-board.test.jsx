// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 09:45:45
// Item 4: the GM Quests planner header earns a labeled Print Quest Board
// verb with the honest disabled face (no player-facing quests — or only
// drafts — names the cause). HOST LANE ONLY: the gate filter (draft rows
// are the GM's unpublished work — the host's own printableQuests filter
// backs the CTA) and the open→close lifecycle (the sheet opens fed by the
// raw planner rows; the planner survives dismissal). Shell mechanics
// (portal, Close/Escape/backdrop, window.print) live in
// handouts/HandoutPreview.test.jsx; sheet content (GM-notes whitelist,
// markdown, drafts, empty face) in handouts/QuestBoardHandout.test.jsx —
// do not duplicate them.
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Quests from './Quests.jsx';

vi.mock('../../hooks/useEntityManagement.js', () => ({
  useEntityManagement: () => ({
    items: questsFixture,
    loading: false,
    loadItems: vi.fn(),
    saveItems: vi.fn().mockResolvedValue(undefined),
    deleteItem: vi.fn().mockResolvedValue(undefined),
  }),
}));

// The editor's markdown fields ride PreviewToggle (same seam Quests.test.jsx
// stubs); the sheet uses the REAL MarkdownPreview sink.
vi.mock('../common/PreviewToggle.jsx', () => ({
  default: ({ id, value, onChange, placeholder, label }) => (
    <div data-testid={`preview-toggle-${id}`}>
      <label>{label}</label>
      <textarea data-testid={`field-${id}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  ),
}));

let questsFixture = [];

const renderQuests = () => render(<Quests campaignName="test-campaign" isLocalhost />);
const printButton = () => screen.getByRole('button', { name: /Print Quest Board/ });

describe('Quests — Print Quest Board handout (host lane)', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.reject(new Error('no fetch from the sheet lane')));
  });
  afterEach(cleanup);

  it('disabled honest face when there is nothing player-facing — an empty list, or drafts only', () => {
    questsFixture = [];
    renderQuests();
    expect(printButton()).toBeDisabled();
    expect(printButton()).toHaveAttribute('title', 'No player-facing quests to print yet');

    // Drafts are the GM's unpublished work: the host's own gate filter
    // (mirroring the /quests/board lane) counts them as nothing printable.
    cleanup();
    questsFixture = [{ id: 'd', name: 'Draft quest', draft: true, status: 'active', notes: 'draft marker' }];
    renderQuests();
    expect(printButton()).toBeDisabled();
    expect(printButton()).toHaveAttribute('title', 'No player-facing quests to print yet');
  });

  it('enabled with a live quest: the click opens the sheet fed by the planner rows, and closing leaves the planner intact', () => {
    questsFixture = [{
      id: 'q1',
      name: 'The Lost Artifact',
      status: 'active',
      description: 'Find the ancient artifact in the ruins',
      rewards: '1000 gold pieces',
      notes: 'Located in the old temple — GM EYES ONLY',
    }];
    renderQuests();
    expect(printButton()).toBeEnabled();
    fireEvent.click(printButton());

    const portal = document.body.querySelector('.handout-preview-portal');
    expect(portal).not.toBeNull();
    expect(portal.textContent).toContain('The Lost Artifact');
    expect(portal.textContent).toContain('1000 gold pieces');
    // The sheet lane is display-only: opening it never hits the network.
    expect(global.fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(document.body.querySelector('.handout-preview-portal')).toBeNull();
    expect(printButton()).toBeInTheDocument();
  });
});
