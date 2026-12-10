// PreviouslyCard (player-experience-polish Phase 3) — the "Last time: …"
// session-ritual hook on campaign enter. Reads the ORIGIN-OPEN log lane
// through chronicleService's own beat builder; shows only when a session_recap
// exists; dismisses PER-RECAP client-side (localStorage UI pref — never game
// state); a NEWER recap re-arms the card; never blocks (the pointer-events
// law lives in PreviouslyCard.css — the class contract is asserted here).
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
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => entries })));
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
    expect(card).toHaveTextContent('Previously…');
    expect(document.querySelector('.previously-session')).toHaveTextContent('Session 3');
  });

  it('is absent when the log holds no recap', async () => {
    stubLog([{ id: 'x', type: 'narrative', timestamp: 1, message: 'hello' }]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    await tick();
    expect(document.querySelector('.previously-banner')).not.toBeInTheDocument();
  });

  it('dismiss persists per recap and a NEWER recap re-arms', async () => {
    stubLog([RECAP]);
    const { unmount } = render(<PreviouslyCard campaignName={CAMPAIGN} />);
    const card = await screen.findByTestId('previously-card');
    expect(card).toHaveTextContent('The party fled the underdark');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => {
      expect(document.querySelector('.previously-banner')).not.toBeInTheDocument();
    });
    expect(localStorage.getItem(`previously-dismissed-${CAMPAIGN}`)).toBe('recap-1');

    // same recap again → still dismissed
    unmount();
    stubLog([RECAP]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    await tick();
    expect(document.querySelector('.previously-banner')).not.toBeInTheDocument();

    // a NEWER recap re-arms the ritual
    unmount();
    stubLog([RECAP, NEWER_RECAP]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    await screen.findByTestId('previously-card');
    expect(document.querySelector('.previously-line')).toHaveTextContent('The contact turned out to be a cultist.');
  });

  it('carries the never-blocks class contract (CSS owns pointer-events)', async () => {
    stubLog([RECAP]);
    render(<PreviouslyCard campaignName={CAMPAIGN} />);
    const card = await screen.findByTestId('previously-card');
    expect(card.closest('.previously-banner')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
  });
});