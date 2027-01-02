// Regression pin for bug-travel-events-row-pressure-leg-never-rises: the
// Events row's base leg is the pressure die, and the quiet-hex counter climbs
// it one face at a time — the row's base label must RISE with the counter
// ((quiet+1)-in-die, the integer twin of pressureBaseChance's rolled leg)
// instead of hardcoding "1-in-N" while the shown total already included the
// climbed pressure leg (the shown legs summed to less than the shown total and
// the climb — the feature's whole point — had no visible display face).
// The chip tooltips deliberately keep the OPENING-face copy (the counter
// belongs to the ACTIVE frequency's die — a tooltip for any die names only
// that die's first face), pinned here so the split is law. The roll-side
// contract lives in randomEventService.effective-event-chance.test.js; the
// pure face math in travelPressureService.test.js; the no-counter byte matrix
// in TravelPanel.effective-event-chance.test.jsx.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { effectiveEventChance } from '../../services/campaign/randomEventService.js';

// Real rain/weatherService row shape (encounterMod is the live roll input).
const RAIN = { condition: 'rain', label: 'Rain', icon: 'cloud-rain', moveCostMod: 1.25, budgetMod: 1, encounterMod: 10, description: 'Heavy rain — terrain costs +25%' };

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

describe('TravelPanel pressure climb display', () => {
  it('the base face climbs with the counter: one quiet hex reads 2-in-6 and the legs sum to the total', () => {
    // The exact session that reproduced the bug: hills + Rain at counter 1 —
    // total 2/6 + 2 + 10 = 45.3% shown 45% under a hardcoded "1-in-6" whose
    // legs summed to ~29%. The climbed face makes the legs sum to the total
    // (33.3 + 2 + 10 = 45.3 ≈ 45) — the pressure leg attributes itself.
    render(<TravelPanel {...makeProps({ weather: RAIN, terrain: { '0,0': 'hills' }, pressureCounter: 1 })} />);
    expect(descText()).toBe('45% chance per hex (2-in-6 climbing, +2 hills, +10 rain)');
  });

  it('the no-mod fallback face climbs too — counter 0 keeps the opening face byte-for-byte', () => {
    const { unmount } = render(<TravelPanel {...makeProps({ pressureCounter: 0 })} />);
    expect(descText()).toBe('1-in-6 climbing (d6)');
    unmount();
    render(<TravelPanel {...makeProps({ pressureCounter: 1 })} />);
    expect(descText()).toBe('2-in-6 climbing (d6)');
  });

  it('the undetermined-terrain fallback face climbs with the counter as well', () => {
    render(<TravelPanel {...makeProps({ weather: RAIN, currentPosition: null, pressureCounter: 2 })} />);
    expect(descText()).toBe('3-in-6 climbing (d6)');
  });

  it('ceilings at the die\'s last face and floors junk counters to the opening face', () => {
    // d6 ceiling: counter 5 (die-1) = 6-in-6 certain; past the ceiling the
    // chance HOLDS at certainty (pressureBaseChance caps at 1) so the face
    // holds at 6 — never a fabricated 10-in-6. Junk mirrors pressureBaseChance.
    const { rerender, unmount } = render(<TravelPanel {...makeProps({ pressureCounter: 5 })} />);
    expect(descText()).toBe('6-in-6 climbing (d6)');
    rerender(<TravelPanel {...makeProps({ pressureCounter: 9 })} />);
    expect(descText()).toBe('6-in-6 climbing (d6)');
    rerender(<TravelPanel {...makeProps({ pressureCounter: -4 })} />);
    expect(descText()).toBe('1-in-6 climbing (d6)');
    rerender(<TravelPanel {...makeProps({ pressureCounter: NaN })} />);
    expect(descText()).toBe('1-in-6 climbing (d6)');
    rerender(<TravelPanel {...makeProps({ pressureCounter: undefined })} />);
    expect(descText()).toBe('1-in-6 climbing (d6)');
    unmount();
  });

  it('every frequency climbs on its OWN die', () => {
    const cases = [
      { frequency: 'sparse', counter: 2, expected: '3-in-8 climbing (d8)' },
      { frequency: 'frequent', counter: 3, expected: '4-in-4 climbing (d4)' },
      { frequency: 'frequent', counter: 1, expected: '2-in-4 climbing (d4)' },
    ];
    for (const c of cases) {
      const { unmount } = render(<TravelPanel {...makeProps({ eventFrequency: c.frequency, pressureCounter: c.counter })} />);
      expect(descText(), `${c.frequency}/${c.counter}`).toBe(c.expected);
      unmount();
    }
  });

  it('the shown percent equals the roll threshold WITH the climbed pressure leg', () => {
    // display-and-roll-never-diverge: the row's percent is the same
    // effectiveEventChance the roll reads, pressureQuietHexes included —
    // re-derived from the REAL service (equality, not a literal).
    const { unmount } = render(<TravelPanel {...makeProps({ weather: RAIN, terrain: { '0,0': 'hills' }, pressureCounter: 1 })} />);
    const shown = Number(descText().match(/^(\d+)%/)[1]);
    const rolled = Math.max(0, Math.round(effectiveEventChance('hills', RAIN, 'normal', { pressureQuietHexes: 1 }) * 100));
    expect(shown).toBe(rolled);
    unmount();
  });

  it('the chip tooltips deliberately keep the OPENING-face copy at any counter', () => {
    // The counter belongs to the ACTIVE frequency's die — a tooltip for any
    // die names only that die's opening face (the live row's risen face is
    // the owner's real-dice form; the tooltip is the stable die description).
    // This split is deliberate: pinning it keeps a future "consistency" pass
    // from inventing a face the roll never uses for that die.
    render(<TravelPanel {...makeProps({ weather: RAIN, eventFrequency: 'frequent', pressureCounter: 2, isLocalhost: true })} />);
    const chips = [...document.querySelectorAll('.travel-frequency-btn')];
    expect(chips.map((b) => b.getAttribute('title'))).toEqual([
      'None: no rolls',
      'Sparse: 1-in-8 climbing (d8)',
      'Normal: 1-in-6 climbing (d6)',
      'Frequent: 1-in-4 climbing (d4)',
    ]);
  });
});