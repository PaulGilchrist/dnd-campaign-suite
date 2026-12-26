// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/*
 * TravelPanel — extreme-weather camp affordance (bug 2026-10-27-G).
 *
 * Live defect: with a blocking-weather map (moveCostMod null) the impossible-
 * travel prompt says "Camp and wait it out", but the ONLY Camp button lived
 * inside the exhausted banner, and dayExhausted is structurally unreachable
 * under extreme weather (every advance rejects in the cost-null branch BEFORE
 * the budget check; the mount flag finds no affordable neighbor to compare) —
 * a full live panel-button enumeration confirmed no Camp affordance existed.
 *
 * Pinned contract:
 * - weather.moveCostMod === null (and not dayExhausted) renders the extreme-
 *   weather camp row with byte-exact copy, wiring to the SAME forceCamp seam
 *   the exhausted banner uses (onForceCamp);
 * - when dayExhausted is ALSO true the exhausted banner owns Camp — exactly
 *   one Camp button, no duplicated row;
 * - the row's noun derives from weather.label (backlog 2026-10-27-H), so a
 *   future non-"Extreme" moveCostMod:null weather cannot make the panel and
 *   the runtime prompt drift; missing/blank label degrades to the capitalized
 *   condition, then the neutral "Extreme" — never a leading gap or empty word;
 * - travel-able weather (block re-rolled away) renders no camp row.
 *
 * Lane map: the prompt copy (period variant) is pinned by
 * useTravelManagement.extreme-weather-copy.test.js; the log-row/lastMessage-
 * clear lane by HexMap.extreme-weather.test.jsx; the exhausted banner's own
 * dispatch AND the no-weather no-Camp face by TravelPanel.test.jsx (state
 * variants absentButtons) — not restated here.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const PATH = [
  { col: 0, row: 0 },
  { col: 1, row: 0 },
  { col: 2, row: 0 },
];

// weatherService.js production "extreme" row (label/icon/mods verbatim).
const EXTREME = {
  condition: 'extreme',
  label: 'Extreme',
  icon: 'triangle-exclamation',
  moveCostMod: null,
  budgetMod: 0,
  encounterMod: 30,
  description: 'Blizzard or sandstorm — travel impossible, forced camp',
};
const RAIN = { label: 'Rain', icon: 'cloud-rain', moveCostMod: 1.25, budgetMod: 1 };

// The banner copy shape, parameterized by noun (the standard "Extreme" face
// is the production-label row; the derivation table below swaps the noun).
const campCopy = (noun) => `${noun} weather makes travel impossible — camp and wait it out`;
const EXTREME_COPY = campCopy('Extreme');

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
  terrain: { '0,0': 'plains' },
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

const renderPanel = (overrides = {}) => {
  const props = makeProps(overrides);
  const utils = render(<TravelPanel {...props} />);
  return { props, ...utils };
};

describe('TravelPanel — extreme-weather camp affordance', () => {
  it('renders the camp row with byte-exact copy and a live Camp button while weather blocks travel', () => {
    renderPanel({
      weather: EXTREME,
      lastMessage: 'Extreme weather makes travel impossible. Camp and wait it out.',
    });
    const row = document.querySelector('.travel-panel-exhausted');
    expect(row).not.toBeNull();
    // Byte-exact on purpose: a leading gap or empty word would slip past a
    // substring matcher (the derivation table below pins the fallbacks that
    // would produce them).
    expect(row.querySelector('span').textContent).toBe(EXTREME_COPY);
    const camp = screen.getByRole('button', { name: 'Camp' });
    expect(camp).toBeEnabled();
    // Forced March makes no sense against an impossible day — not offered.
    expect(screen.queryByRole('button', { name: 'Forced March' })).not.toBeInTheDocument();
  });

  it('dispatches the camp row button to the same forceCamp seam as the exhausted banner', () => {
    const { props } = renderPanel({ weather: EXTREME });
    fireEvent.click(screen.getByRole('button', { name: 'Camp' }));
    expect(props.onForceCamp).toHaveBeenCalledTimes(1);
  });

  it('yields to the exhausted banner when both conditions hold (exactly one Camp)', () => {
    renderPanel({ weather: EXTREME, dayExhausted: true });
    expect(screen.getAllByRole('button', { name: 'Camp' })).toHaveLength(1);
    expect(screen.queryByText(EXTREME_COPY)).not.toBeInTheDocument();
    expect(screen.getByText('Travel budget exhausted — camp or forced march?')).toBeInTheDocument();
  });

  it('disappears when the block lifts (re-rolled weather travels again)', () => {
    const { rerender } = renderPanel({ weather: EXTREME });
    expect(screen.getByText(EXTREME_COPY)).toBeInTheDocument();
    rerender(<TravelPanel {...makeProps({ weather: RAIN })} />);
    expect(screen.queryByText(EXTREME_COPY)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Camp' })).not.toBeInTheDocument();
  });
});

/* Backlog 2026-10-27-H: the banner noun derives from weather.label — the same
 * field useTravelManagement's travel-lastMessage reads — so a future non-
 * "Extreme" moveCostMod:null weather cannot make the two surfaces drift. The
 * standard "Extreme" label face is the byte-exact copy pinned above. */
describe('TravelPanel — extreme-weather banner label derivation', () => {
  it.each([
    { case: 'custom label surfaces verbatim (drift-proofing)', noun: 'Blizzard',
      weather: { ...EXTREME, condition: 'blizzard', label: 'Blizzard' } },
    { case: 'blank label degrades to the capitalized condition (no leading gap)', noun: 'Extreme',
      weather: { ...EXTREME, condition: 'extreme', label: '   ' } },
    { case: 'missing label and condition fall back to the neutral word', noun: 'Extreme',
      weather: { icon: 'triangle-exclamation', moveCostMod: null } },
  ])('$case', ({ weather, noun }) => {
    renderPanel({ weather });
    const span = document.querySelector('.travel-panel-exhausted span');
    expect(span.textContent).toBe(campCopy(noun));
  });
});