// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-10
// PreviouslyCard (player-experience-polish Phase 3) — the "Last time: …"
// session-ritual hook on campaign enter. Reads the ORIGIN-OPEN log lane
// through chronicleService's own beat builder; shows only when a session_recap
// exists; dismisses PER-RECAP client-side (localStorage UI pref — never game
// state); a NEWER recap re-arms the card; never blocks (the pointer-events
// law lives in PreviouslyCard.css — the banner class contract is asserted
// here).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PreviouslyCard from './PreviouslyCard.jsx';

const CAMPAIGN = 'test-campaign';

const RECAP = {
  id: 'recap-1',
  type: 'session_recap',
  timestamp: 100,
  recapSession: 'Session 3',
  message: 'The party fled the underdark with the signing order. A contact in Beregost asked questions nobody answered.',
};

const NEWER_RECAP = { ...RECAP, id: 'recap-2', timestamp: 200, message: 'The contact turned out to be a cultist.' };

function stubLog(entries) {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => entries }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PreviouslyCard', () => {
  it('shows the hook from the newest recap when one exists', async () => {
    stubLog([RECAP, NEWER_RECAP]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    const card = await screen.findByTestId('previously-card');
    expect(card).toHaveTextContent('The contact turned out to be a cultist.');
    expect(card).not.toHaveTextContent('The party fled the underdark');
    expect(card).toHaveTextContent('Previously…');
    expect(document.querySelector('.previously-session')).toHaveTextContent('Session 3');
    // never-blocks class contract: the CSS pointer-events law hangs off the
    // banner wrapper, so the wrapper must exist around the card.
    expect(card.closest('.previously-banner')).toBeInTheDocument();
  });

  it('reads the log lane but renders nothing when no recap exists', async () => {
    const fetchMock = stubLog([{ id: 'x', type: 'narrative', timestamp: 1, message: 'hello' }]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    await tick();
    // the absence must come from the log CONTENT, not from never reading it
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/log'));
    expect(screen.queryByTestId('previously-card')).not.toBeInTheDocument();
  });

  it('dismiss persists per recap and a NEWER recap re-arms', async () => {
    stubLog([RECAP]);
    const { unmount } = render(<PreviouslyCard campaignName={CAMPAIGN} />);
    const card = await screen.findByTestId('previously-card');
    expect(card).toHaveTextContent('The party fled the underdark');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(screen.queryByTestId('previously-card')).not.toBeInTheDocument();
    });

    // same recap again → still dismissed (the remount proves the stamp
    // survived outside component state)
    unmount();
    stubLog([RECAP]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    await tick();
    expect(screen.queryByTestId('previously-card')).not.toBeInTheDocument();

    // a NEWER recap re-arms the ritual
    unmount();
    stubLog([RECAP, NEWER_RECAP]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    const rearmed = await screen.findByTestId('previously-card');
    expect(rearmed).toHaveTextContent('The contact turned out to be a cultist.');
  });

  it('clamps the hook to two sentences and strips markdown chrome', async () => {
    stubLog([{
      ...RECAP,
      message: 'The **gates** slammed shut. Torches guttered in the wind. Nobody slept. A fourth sentence that must never render.',
    }]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    const card = await screen.findByTestId('previously-card');
    expect(card).toHaveTextContent('The gates slammed shut. Torches guttered in the wind.');
    expect(card).not.toHaveTextContent('Nobody slept');
    expect(card).not.toHaveTextContent(/\*/);
  });
});