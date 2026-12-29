// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-28 20:50:23
// Regression pin for bug-travel-panel-next-hex-time-always-plains: hex points
// are {col,row} OFFSET bytes, so every terrain lookup must key
// `${hex.col},${hex.row}` — the old axial `${hex.q},${hex.r}` read was an
// all-undefined key that silently fell through to 'plains', so "Next hex"
// ALWAYS showed the plains time no matter what terrain the route crossed. The
// path-based stat is GONE with the manual-step model (owner ruling
// 2026-12-27); its successors are the hover step preview (the GM eyes an
// ADJACENT hex: `Step to <Terrain> — <time>`) plus the 'Here' stat (the
// party's own hex terrain). This file owns the panel-side LOOKUP CONTRACT:
// the offset-key hit tracking the hovered hex, the key-miss plains fallback,
// the unknown-id honest refusal, and the horseback/boat riding legs. The
// per-terrain time MATH is travelService.test.js's; the pace leg and the
// stepPreview cost seam are TravelPanel.test.jsx's. Zero module mocks — real
// child render, matching TravelPanel.test.jsx.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

// The party's own hex (offset bytes exactly as the runtime position stores them).
const PARTY = { col: 4, row: 4 };

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  accruedCost: 0,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: null,
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '4,4': 'desert' },
  currentPosition: PARTY,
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
  onSetHorseback: vi.fn(),
  boat: false,
  onSetBoat: vi.fn(),
  forcedMarchHours: 0,
  partyHasMaxExhaustion: false,
  ...overrides,
});

const renderPanel = (overrides = {}) =>
  render(<TravelPanel {...makeProps(overrides)} />);

describe('TravelPanel terrain reads offset {col,row} keys (hover preview + Here stat)', () => {
  // The preview rows eye DIFFERENT adjacent hexes of {4,4} — an east same-row
  // hex and the row-parity-crossing north hex — so the lookup is pinned to
  // TRACK the hovered hex (not a fixed position), over a non-plains terrain
  // doc. The preview time is the eyed hex's OWN terrain time (normal
  // hoursPerHex 2 × TERRAIN_MOVE_COST), never the plains 2h the old axial-key
  // bug showed on every hex.
  it.each([
    { label: 'mountains at {5,4}', hoveredHex: { col: 5, row: 4 }, terrain: 'mountains', time: '6h' },
    { label: 'forest at {4,3}', hoveredHex: { col: 4, row: 3 }, terrain: 'forest', time: '2h 30m' },
  ])('$label shows $time, never the plains time', ({ hoveredHex, terrain, time }) => {
    const capitalized = terrain[0].toUpperCase() + terrain.slice(1);
    renderPanel({
      terrain: { '4,4': 'desert', [`${hoveredHex.col},${hoveredHex.row}`]: terrain },
      hoveredHex,
    });
    expect(screen.getByText(`Step to ${capitalized} — ${time}`)).toBeInTheDocument();
    // The old always-plains bug's face: the eyed hex's OWN preview reading the
    // plains time (plains 1.0 × 2h at normal pace).
    expect(screen.queryByText(`Step to ${capitalized} — 2h`)).not.toBeInTheDocument();
  });

  it('the Here stat names the party own hex terrain, capitalized', () => {
    renderPanel();
    expect(screen.getByText('Here')).toBeInTheDocument();
    expect(screen.getByText('Desert')).toBeInTheDocument();
  });

  it('halves the terrain time on horseback (desert 2h 30m → 1h 15m)', () => {
    renderPanel({
      terrain: { '4,4': 'plains', '5,4': 'desert' },
      hoveredHex: { col: 5, row: 4 },
      horseback: true,
    });
    expect(screen.getByText('Step to Desert — 1h 15m')).toBeInTheDocument();
    // Both ends of the named transition: the un-halved walking time and the
    // plains fallback must never appear beside the halved desert time.
    expect(screen.queryByText('Step to Desert — 2h 30m')).not.toBeInTheDocument();
    expect(screen.queryByText('Step to Plains — 1h')).not.toBeInTheDocument();
  });

  // R4 (hex-crawl-travel-rework): aboard a vessel, water rides the flat road
  // rate. The boat prop must reach the panel's ONE getHexTravelTime call — the
  // same water hover reads 8h wading on foot, 2h aboard.
  it('boat drops the water step to the flat rate (8h wading → 2h aboard)', () => {
    const terrain = { '4,4': 'plains', '5,4': 'water' };
    const hoveredHex = { col: 5, row: 4 };
    const { rerender } = renderPanel({ terrain, hoveredHex });
    expect(screen.getByText('Step to Water — 8h')).toBeInTheDocument();

    rerender(<TravelPanel {...makeProps({ terrain, hoveredHex, boat: true })} />);
    expect(screen.getByText('Step to Water — 2h')).toBeInTheDocument();
    expect(screen.queryByText('Step to Water — 8h')).not.toBeInTheDocument();
  });

  it('falls back to the plains time only when the offset hex has no terrain entry', () => {
    renderPanel({ terrain: { '9,9': 'desert' }, hoveredHex: { col: 5, row: 4 } });
    // The eyed hex {5,4} has no terrain entry → the plains fallback: '2h' at
    // normal pace. The 'Here' stat falls back the same way (party hex {4,4}
    // is unkeyed in this doc).
    expect(screen.getByText('Step to Plains — 2h')).toBeInTheDocument();
    expect(screen.getByText('Plains')).toBeInTheDocument();
  });

  // The lookup's refusal arm (fixpass#444 family): a KEYED but UNKNOWN terrain
  // id is NOT a plains fallback — getHexTravelTime refuses (null), so the row
  // returns to the gesture hint and no fabricated time (NaN) may surface.
  it('refuses to preview a keyed-but-unknown terrain id — never a fabricated time', () => {
    renderPanel({
      terrain: { '4,4': 'plains', '5,4': 'mystery' },
      hoveredHex: { col: 5, row: 4 },
    });
    expect(screen.queryByText(/Step to/)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.getByText('Click a hex adjacent to the party to step')).toBeInTheDocument();
  });
});