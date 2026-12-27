// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
/*
 * TravelPanel — proposer attribution.
 * Travel mode is CAMPAIGN-SHARED: any client arming it auto-opens the panel
 * on EVERY mounted board, so the panel attributes the press — "Travel proposed
 * by <client>" from the label half of the stored travel-started-by stamp —
 * and a shared opening reads as a proposal, not a hijack.
 *
 * The stale-arrival prose gate that used to share this file is GONE with the
 * arrival seam (owner ruling 2026-12-27: travel ends by closing the panel;
 * TRIP_ARRIVAL_MESSAGE was deleted) — no arrival prose is ever produced, so
 * there is nothing to gate. The header message lane itself (live messages pass
 * through; the stale zero-budget FM refusal gate, a different predicate) is
 * pinned by TravelPanel.stale-refusal.test.jsx — not restated here.
 *
 * Leaf-lane rig: real child render, vi.fn callbacks, zero module mocks.
 * Assertions are text-based (observable copy), never class-selector-coupled.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  accruedCost: 1,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: null,
  proposedBy: '',
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '0,0': 'plains' },
  currentPosition: { col: 0, row: 0 },
  eventFrequency: 'normal',
  showOwnHexHint: false,
  onChangePace: vi.fn(),
  onCancel: vi.fn(),
  onForceCamp: vi.fn(),
  onForcedMarch: vi.fn(),
  weather: null,
  onReRollWeather: vi.fn(),
  onSetEventFrequency: vi.fn(),
  horseback: false,
  onToggleHorseback: vi.fn(),
  boat: false,
  onToggleBoat: vi.fn(),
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