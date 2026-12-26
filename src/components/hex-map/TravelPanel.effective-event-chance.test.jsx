// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Display side of bug-event-chance-label-ignores-mods: the active Events row
// must render the SHARED effectiveEventChance total (roll reads the same
// formula) with every non-zero modifier attributed, the chip tooltips keep the
// per-frequency BASE, and the undetermined/no-mod/poisoned lanes fall back to
// the honest base label. The roll-vs-total contract itself lives in
// randomEventService.effective-event-chance.test.js; the base label + active
// value in TravelPanel.test.jsx ("active event-frequency readout"); the
// committed-route archetype attribution in TravelPanel.route-picker.test.jsx.
// Equality: the matrix test re-derives every displayed number from the REAL
// service — display and roll reading different math fails there.
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { effectiveEventChance } from '../../services/campaign/randomEventService.js';

const PATH = [
  { col: 0, row: 0 },
  { col: 1, row: 0 },
  { col: 2, row: 0 },
];

// Real rain/weatherService row shapes (encounterMod is the live roll input).
const RAIN = { condition: 'rain', label: 'Rain', icon: 'cloud-rain', moveCostMod: 1.25, budgetMod: 1, encounterMod: 10, description: 'Heavy rain — terrain costs +25%' };
const FOG = { condition: 'fog', label: 'Fog', icon: 'smog', moveCostMod: 1, budgetMod: 1, encounterMod: -10, description: 'Thick fog — encounter chance -10%' };

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  path: PATH,
  pathIndex: 0,
  accruedCost: 1.5,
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

const descText = () => document.querySelector('.travel-frequency-desc').textContent;

describe('TravelPanel effective event chance', () => {
  it.each([
    {
      name: 'plains + Rain + Normal reads the rolled 22%, not the raw table 12%',
      overrides: { weather: RAIN },
      expected: '22% chance per hex (base 12%, +10 rain)',
    },
    {
      name: 'attributes the terrain mod alongside weather (swamp + Rain → 30%)',
      overrides: { weather: RAIN, terrain: { '0,0': 'swamp' } },
      expected: '30% chance per hex (base 12%, +8 swamp, +10 rain)',
    },
    {
      name: 'renders negative weather mods (plains + Fog → 2%)',
      overrides: { weather: FOG },
      expected: '2% chance per hex (base 12%, -10 fog)',
    },
    {
      name: 'reads the CURRENT hex while travelling mid-route (pathIndex 1, forest)',
      overrides: { weather: RAIN, pathIndex: 1, terrain: { '0,0': 'plains', '1,0': 'forest' } },
      expected: '27% chance per hex (base 12%, +5 forest, +10 rain)',
    },
    {
      name: 'attributes a live journey-challenge shift like every other leg',
      overrides: { eventModShift: { shift: 0.05, hexes: 2 } },
      expected: '17% chance per hex (base 12%, +5 challenge)',
    },
  ])('$name', ({ overrides, expected }) => {
    render(<TravelPanel {...makeProps(overrides)} />);
    expect(descText()).toBe(expected);
  });

  it.each([
    { name: 'None frequency', frequency: 'none' },
    { name: 'unknown frequency key', frequency: 'bogus' },
  ])('$name is never resurrected by live mods', ({ frequency }) => {
    render(<TravelPanel {...makeProps({ weather: RAIN, terrain: { '0,0': 'swamp' }, eventFrequency: frequency })} />);
    expect(descText()).toBe('0% chance per hex');
  });

  it.each([
    {
      name: 'no route planned yet (the roll terrain is undetermined)',
      overrides: { weather: RAIN, path: [], pathIndex: 0, hexesRemaining: 0 },
    },
    {
      name: 'non-numeric encounterMod poisons the roll, so the panel declines to invent a number',
      overrides: { weather: { condition: 'rain', label: 'Rain', encounterMod: 'abc' } },
    },
  ])('$name falls back to the honest base label', ({ overrides }) => {
    render(<TravelPanel {...makeProps(overrides)} />);
    expect(descText()).toBe('12% chance per hex');
  });

  it('chip tooltips stay per-frequency BASE while the active row shows the effective total', () => {
    render(<TravelPanel {...makeProps({ weather: RAIN })} />);
    const chips = [...document.querySelectorAll('.travel-frequency-btn')];
    expect(chips.map((b) => b.getAttribute('title'))).toEqual([
      'None: 0% chance per hex',
      'Sparse: 5% chance per hex',
      'Normal: 12% chance per hex',
      'Frequent: 25% chance per hex',
    ]);
  });

  it('displayed percent equals the roll threshold for every surface combination', () => {
    const terrains = ['plains', 'forest', 'swamp'];
    const weathers = [null, RAIN, FOG];
    const keys = ['sparse', 'normal', 'frequent'];
    for (const terrainType of terrains) {
      for (const weather of weathers) {
        for (const eventFrequency of keys) {
          const { unmount } = render(<TravelPanel {...makeProps({
            terrain: { '0,0': terrainType },
            weather,
            eventFrequency,
          })} />);
          const shown = Number(descText().match(/^(-?\d+)%/)[1]);
          const rolled = Math.max(0, Math.round(effectiveEventChance(terrainType, weather, eventFrequency) * 100));
          expect(shown, `${terrainType}/${weather?.label}/${eventFrequency}`).toBe(rolled);
          unmount();
        }
      }
    }
  });

  it('keeps the active frequency label span intact', () => {
    render(<TravelPanel {...makeProps({ weather: RAIN, eventFrequency: 'frequent' })} />);
    expect(document.querySelector('.travel-frequency-active')).toHaveTextContent('Frequent');
    expect(screen.getByRole('button', { name: 'Frequent' })).toHaveClass('active');
  });
});