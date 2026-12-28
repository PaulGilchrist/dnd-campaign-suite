// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:04:06
// Regression pin for bug-travel-pace-odds-fields-inert: the Slow/Fast pace chip
// tooltips used to advertise stealth/perception mechanics the roll never applied
// (the backing fields had ZERO consumers), while the effective-chance row read
// terrain + weather + frequency only. The tooltips now describe what pace
// actually changes (per-hex time and daily hex budget).
//
// Coverage map — pins owned elsewhere, NOT restated here: the TRAVEL_PACES row
// census (exact keys/values; any re-added inert perception/stealthAdvantage/
// encounterMod field fails it) lives in travelService.test.js; the
// effective-chance formula and modifier attribution in
// TravelPanel.effective-event-chance.test.jsx. This file pins ONLY what those
// cannot: the RENDERED chip tooltips carry the honest copy (the
// title={pace.description} wiring), and the effective-chance readout is
// pace-INDEPENDENT — it can never silently drift back to agreeing with
// advertised-but-inert mechanics.
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  accruedCost: 1.5,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: null,
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '0,0': 'hills' },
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

const renderPanel = (overrides = {}) => {
  const props = makeProps(overrides);
  const utils = render(<TravelPanel {...props} />);
  return { props, ...utils };
};

const chipTitles = () =>
  [...document.querySelectorAll('.travel-pace-btn')].map((b) => b.getAttribute('title'));

const descText = () => document.querySelector('.travel-frequency-desc').textContent;

describe('TravelPanel pace tooltips are honest (no inert stealth/perception claims)', () => {
  it('pace chips carry the exact time/budget copy, byte-for-byte', () => {
    renderPanel();
    // Byte-exact array ALSO locks count + order, and subsumes any "no
    // stealth/perception/odds wording" negative check — a tooltip advertising
    // inert mechanics could never match these literals.
    expect(chipTitles()).toEqual([
      'Cautious movement — slowest travel, smallest daily hex budget',
      'Standard adventuring pace',
      'Rapid travel — fastest movement, largest daily hex budget',
    ]);
  });

  it('the effective-chance row is pace-independent (pace only moves time/budget)', () => {
    // hills + Normal frequency ⇒ the identical readout at every pace: the
    // row's immediate inputs never include pace (the counter's CLIMB rate does,
    // but the counter is shared state, not a pace prop), so the display must
    // never imply otherwise. The exact literal also anchors that a real
    // computed value rendered (undefined === undefined would pass an
    // equality-only check).
    for (const travelPace of ['slow', 'normal', 'fast']) {
      const { unmount } = renderPanel({ travelPace });
      expect(descText(), `pace=${travelPace}`).toBe('19% chance per hex (1-in-6 climbing, +2 hills)');
      unmount();
    }
  });
});
