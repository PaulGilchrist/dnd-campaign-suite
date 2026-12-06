// @maintained-by-ai 2026-12-05
/*
 * TravelPanel — proposer attribution + stale-arrival prose gate
 * (improve 2026-12-05 run-AY). Travel mode is CAMPAIGN-SHARED: any client
 * arming it auto-opens the panel on EVERY mounted board. The panel now
 * attributes the press — "Travel proposed by <client>" from the label half
 * of the stored travel-started-by stamp — so a shared opening reads as a
 * proposal, not a hijack. The same change defers the arming null-resets to
 * the plan commit, so a freshly armed panel with NO route must not surface
 * the PREVIOUS session's surviving arrival sentence (the travel-lastMessage
 * byte outlives arrival on purpose for the toast/echo lanes — the gate is
 * render-side, the stored byte is never rewritten here).
 *
 * Leaf-lane rig: real child render, vi.fn callbacks, zero module mocks.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { TRIP_ARRIVAL_MESSAGE } from '../../services/maps/travelSession.js';

const PATH = [
  { q: 0, r: 0 },
  { q: 1, r: 0 },
];

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  path: PATH,
  pathIndex: 1,
  accruedCost: 1,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: null,
  proposedBy: '',
  hexesRemaining: 0,
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '0,0': 'plains', '1,0': 'plains' },
  eventFrequency: 'normal',
  showOwnHexHint: false,
  onChangePace: vi.fn(),
  onAdvance: vi.fn(),
  onCancel: vi.fn(),
  onForceCamp: vi.fn(),
  onForcedMarch: vi.fn(),
  weather: null,
  onReRollWeather: vi.fn(),
  onSetEventFrequency: vi.fn(),
  horseback: false,
  onToggleHorseback: vi.fn(),
  forcedMarchHours: 0,
  exhaustionMultiplier: 100,
  partyHasMaxExhaustion: false,
  ...overrides,
});

describe('TravelPanel — proposer attribution', () => {
  it('shows the attribution line from the stored stamp label', () => {
    render(<TravelPanel {...makeProps({ proposedBy: 'GM' })} />);
    const line = document.querySelector('.travel-panel-proposed');
    expect(line).not.toBeNull();
    expect(line).toHaveTextContent('Travel proposed by GM');
  });

  it('names a network client verbatim (visitor-armed trip on the GM board)', () => {
    render(<TravelPanel {...makeProps({ proposedBy: 'Client a3f2' })} />);
    expect(screen.getByText('Travel proposed by Client a3f2')).toBeInTheDocument();
  });

  it('renders no attribution line while no proposer stamp exists', () => {
    render(<TravelPanel {...makeProps()} />);
    expect(document.querySelector('.travel-panel-proposed')).toBeNull();
  });
});

describe('TravelPanel — stale-arrival prose gate', () => {
  it('suppresses a surviving arrival sentence on a route-less freshly armed panel', () => {
    render(<TravelPanel {...makeProps({ path: [], pathIndex: 0, lastMessage: TRIP_ARRIVAL_MESSAGE })} />);
    expect(document.querySelector('.travel-panel-message')).toBeNull();
  });

  it('still shows any other planning message on a route-less panel (max-exhaust FM refusal lane)', () => {
    const refusal = 'Cannot forced march — a party member has reached maximum exhaustion.';
    render(<TravelPanel {...makeProps({ path: [], pathIndex: 0, lastMessage: refusal })} />);
    expect(document.querySelector('.travel-panel-message')).toHaveTextContent(refusal);
  });

  it('shows the arrival sentence while a route exists (arrival press leg, pre-clear commit)', () => {
    render(<TravelPanel {...makeProps({ lastMessage: TRIP_ARRIVAL_MESSAGE })} />);
    expect(document.querySelector('.travel-panel-message')).toHaveTextContent(TRIP_ARRIVAL_MESSAGE);
  });
});
