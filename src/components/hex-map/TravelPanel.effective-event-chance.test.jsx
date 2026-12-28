// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:00:40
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
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { effectiveEventChance } from '../../services/campaign/randomEventService.js';

// Real rain/weatherService row shapes (encounterMod is the live roll input).
const RAIN = { condition: 'rain', label: 'Rain', icon: 'cloud-rain', moveCostMod: 1.25, budgetMod: 1, encounterMod: 10, description: 'Heavy rain — terrain costs +25%' };
const FOG = { condition: 'fog', label: 'Fog', icon: 'smog', moveCostMod: 1, budgetMod: 1, encounterMod: -10, description: 'Thick fog — encounter chance -10%' };

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  accruedCost: 1.5,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: null,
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
  onSetHorseback: vi.fn(),
  boat: false,
  onSetBoat: vi.fn(),
  forcedMarchHours: 0,
  partyHasMaxExhaustion: false,
  ...overrides,
});

const descText = () => document.querySelector('.travel-frequency-desc').textContent;

describe('TravelPanel effective event chance', () => {
  // R6 (hex-crawl-travel-rework): the base leg is the pressure die — quiet 0
  // at normal = 1-in-6 climbing. The row shows the effective total whenever any
  // modifier attributes, with the pressure leg named in real-dice form; the
  // no-mod and undetermined lanes fall back to the die copy alone.
  it.each([
    {
      name: 'plains + Rain + Normal reads the rolled 27% (1-in-6 + 10), not a raw table',
      overrides: { weather: RAIN },
      expected: '27% chance per hex (1-in-6 climbing, +10 rain)',
    },
    {
      name: 'attributes the terrain mod alongside weather (swamp + Rain → 35%)',
      overrides: { weather: RAIN, terrain: { '0,0': 'swamp' } },
      expected: '35% chance per hex (1-in-6 climbing, +8 swamp, +10 rain)',
    },
    {
      name: 'renders negative weather mods (plains + Fog → 7%)',
      overrides: { weather: FOG },
      expected: '7% chance per hex (1-in-6 climbing, -10 fog)',
    },
    {
      name: 'reads the party CURRENT hex while stepping (forest at {1,0})',
      overrides: { weather: RAIN, currentPosition: { col: 1, row: 0 }, terrain: { '0,0': 'plains', '1,0': 'forest' } },
      expected: '32% chance per hex (1-in-6 climbing, +5 forest, +10 rain)',
    },
    {
      name: 'attributes a live journey-challenge shift like every other leg',
      overrides: { eventModShift: { shift: 0.05, hexes: 2 } },
      expected: '22% chance per hex (1-in-6 climbing, +5 challenge)',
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
    expect(descText()).toBe('no rolls');
  });

  it.each([
    {
      name: 'no party position (the roll terrain is undetermined)',
      overrides: { weather: RAIN, currentPosition: null },
    },
    {
      name: 'non-numeric encounterMod poisons the roll, so the panel declines to invent a number',
      overrides: { weather: { condition: 'rain', label: 'Rain', encounterMod: 'abc' } },
    },
  ])('$name falls back to the honest die copy', ({ overrides }) => {
    render(<TravelPanel {...makeProps(overrides)} />);
    expect(descText()).toBe('1-in-6 climbing (d6)');
  });

  it('GM chip face: every chip tooltip carries the per-frequency DIE copy and only the active frequency is marked', () => {
    // R13 (owner 2026-12-27): the chips are GM-only — the tooltip lane AND the
    // active-chip class ride the GM face. TravelPanel.test.jsx delegates the
    // tooltip bytes here (it pins only the dispatch payload) and the active
    // LABEL span there (its READOUT matrix covers all four frequencies);
    // what stays here is the chip face itself. The tooltip die copy is stable
    // per frequency (the terrain leg is not), so weather does not touch it.
    render(<TravelPanel {...makeProps({ weather: RAIN, eventFrequency: 'frequent', isLocalhost: true })} />);
    const chips = [...document.querySelectorAll('.travel-frequency-btn')];
    expect(chips.map((b) => b.getAttribute('title'))).toEqual([
      'None: no rolls',
      'Sparse: 1-in-8 climbing (d8)',
      'Normal: 1-in-6 climbing (d6)',
      'Frequent: 1-in-4 climbing (d4)',
    ]);
    // ONLY the active frequency's chip carries the class — a blanket-active
    // chip row would still show the right label but lie about the setting.
    expect(chips.find((b) => b.textContent === 'Frequent')).toHaveClass('active');
    expect(chips.find((b) => b.textContent === 'Normal')).not.toHaveClass('active');
  });

  it('displayed percent equals the roll threshold for every modded surface combination', () => {
    const terrains = ['plains', 'forest', 'swamp'];
    // Every weather here attributes a mod, so the row always carries the
    // percent form (the no-mod lane's die copy is pinned by the readout
    // matrix in TravelPanel.test.jsx).
    const weathers = [RAIN, FOG, { encounterMod: 30 }];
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
});