// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-26 23:25:24
// Regression pin for bug-travel-panel-next-hex-time-always-plains: travel path
// points are {col,row} OFFSET bytes (since the hex-offset conversion), but the
// panel's terrain lookup read `${hex.q},${hex.r}` — an all-undefined key that
// silently fell through to 'plains', so "Next hex" ALWAYS showed the plains
// time no matter what terrain the route crossed. These rows drive the panel
// with the REAL path shape over a non-plains terrain doc and pin the terrain's
// own time. Zero module mocks — real child render, matching TravelPanel.test.jsx.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

// Offset path points exactly as the campaign `travel-path` key stores them.
const PATH = [
  { col: 4, row: 4 },
  { col: 5, row: 4 },
  { col: 6, row: 4 },
];

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  path: PATH,
  pathIndex: 0,
  accruedCost: 0,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: null,
  hexesRemaining: 3,
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '4,4': 'desert', '5,4': 'mountains', '6,4': 'water' },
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

const renderPanel = (overrides = {}) =>
  render(<TravelPanel {...makeProps(overrides)} />);

describe('TravelPanel next-hex ETA reads offset {col,row} terrain keys', () => {
  // Each row parks pathIndex on a different point of the offset path, so the
  // lookup is pinned to TRACK pathIndex (not just path[0]); the ETA is the
  // hex's OWN terrain time (normal hoursPerHex 2 × TERRAIN_MOVE_COST), never
  // the plains 1h 30m the old axial-key bug showed on every hex.
  it.each([
    { label: 'desert at path[0]', pathIndex: 0, time: '2h' },
    { label: 'mountains at path[1]', pathIndex: 1, time: '4h' },
    { label: 'water at path[2]', pathIndex: 2, time: '8h' },
  ])('$label shows $time, never the plains time', ({ pathIndex, time }) => {
    renderPanel({ pathIndex });
    expect(screen.getByText('Next hex')).toBeInTheDocument();
    expect(screen.getByText(time)).toBeInTheDocument();
    expect(screen.queryByText('1h 30m')).not.toBeInTheDocument();
  });

  it('halves the terrain time on horseback (desert 2h → 1h)', () => {
    renderPanel({ horseback: true });
    expect(screen.getByText('1h')).toBeInTheDocument();
    // Both ends of the named transition: the un-halved walking time and the
    // plains fallback must never appear beside the halved desert time.
    expect(screen.queryByText('2h')).not.toBeInTheDocument();
    expect(screen.queryByText('1h 30m')).not.toBeInTheDocument();
  });

  it('falls back to the plains time only when the offset hex has no terrain entry', () => {
    renderPanel({ terrain: { '9,9': 'desert' } });
    expect(screen.getByText('1h 30m')).toBeInTheDocument();
  });
});
