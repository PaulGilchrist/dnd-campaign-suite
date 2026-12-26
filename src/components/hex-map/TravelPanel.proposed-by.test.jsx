// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/*
 * TravelPanel — proposer attribution + stale-arrival prose gate.
 * Travel mode is CAMPAIGN-SHARED: any client arming it auto-opens the panel
 * on EVERY mounted board, so the panel attributes the press — "Travel proposed
 * by <client>" from the label half of the stored travel-started-by stamp —
 * and a shared opening reads as a proposal, not a hijack. The same change
 * deferred the arming null-resets to the plan commit, so a freshly armed
 * panel with NO route must not surface the PREVIOUS session's surviving
 * arrival sentence (the travel-lastMessage byte outlives arrival on purpose
 * for the toast/echo lanes — the gate is render-side, the stored byte is
 * never rewritten here). The sibling zero-budget FM refusal gate (a different
 * predicate, route-present faces) is pinned by TravelPanel.stale-refusal.
 * test.jsx — not restated here.
 *
 * Leaf-lane rig: real child render, vi.fn callbacks, zero module mocks.
 * Assertions are text-based (observable copy), never class-selector-coupled.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { TRIP_ARRIVAL_MESSAGE } from '../../services/maps/travelSession.js';

const PATH = [
  { col: 0, row: 0 },
  { col: 1, row: 0 },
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
  partyHasMaxExhaustion: false,
  ...overrides,
});

describe('TravelPanel — proposer attribution', () => {
  it('names the proposer verbatim from the stored stamp label (shared auto-open reads as a proposal, not a hijack)', () => {
    // The network-client label face is the strong case: a multi-word
    // alphanumeric stamp proves the line renders the label half VERBATIM
    // (a 'GM' stamp cannot distinguish pass-through from re-phrasing).
    render(<TravelPanel {...makeProps({ proposedBy: 'Client a3f2' })} />);
    expect(screen.getByText('Travel proposed by Client a3f2')).toBeInTheDocument();
  });

  it('renders no attribution line while no proposer stamp exists', () => {
    render(<TravelPanel {...makeProps()} />);
    expect(screen.queryByText(/Travel proposed by/)).not.toBeInTheDocument();
  });
});

describe('TravelPanel — stale-arrival prose gate', () => {
  // Three corners of the route-less-AND-arrival-byte conjunction — each
  // removal would let a blanket-suppression or blanket-show regression slip.
  it('suppresses a surviving arrival sentence on a route-less freshly armed panel', () => {
    render(<TravelPanel {...makeProps({ path: [], pathIndex: 0, lastMessage: TRIP_ARRIVAL_MESSAGE })} />);
    expect(screen.queryByText(TRIP_ARRIVAL_MESSAGE)).not.toBeInTheDocument();
  });

  it('still shows any other planning message on a route-less panel (max-exhaust FM refusal lane)', () => {
    // Route-less alone must NOT blank the message row — the gate keys on the
    // arrival byte specifically, so live planning prose still renders.
    const refusal = 'Cannot forced march — a party member has reached maximum exhaustion.';
    render(<TravelPanel {...makeProps({ path: [], pathIndex: 0, lastMessage: refusal })} />);
    expect(screen.getByText(refusal)).toBeInTheDocument();
  });

  it('shows the arrival sentence while a route exists (arrival press leg, pre-clear commit)', () => {
    // The arrival byte alone must NOT be suppressed — a route is present
    // whenever the arrival prose is honest (arrival is an advance seam).
    render(<TravelPanel {...makeProps({ lastMessage: TRIP_ARRIVAL_MESSAGE })} />);
    expect(screen.getByText(TRIP_ARRIVAL_MESSAGE)).toBeInTheDocument();
  });
});