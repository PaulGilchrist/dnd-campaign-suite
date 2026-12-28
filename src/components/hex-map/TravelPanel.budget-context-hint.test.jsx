// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 15:07:23
/*
 * TravelPanel — spent-day budget-context hint (backlog 2026-10-27-M).
 *
 * Live defect: accruedCost survives trip exits BY DESIGN (same-day trips
 * share the day's budget pool — owner ruling 2026-12-27: close/reopen shows
 * the spent budget), so a freshly armed trip on an already-spent day
 * reject-flags the exhausted banner ("Travel budget exhausted — camp or
 * forced march?") with no hint that the accrual belongs to an EARLIER trip —
 * the step loop looked dead until the change-data keys were read.
 *
 * Pinned contract:
 * - while the exhausted banner is up (dayExhausted), a `.travel-budget-hint`
 *   line names the day's actual numbers (`accrued / budget used today`);
 * - the "carried from earlier trips today" clause appears ONLY when the
 *   latch saw accrued > 0 when the CURRENT trip started (mount adopt while
 *   armed, or the inactive→active arming flip) and that carry is still
 *   inside today's accrual — a day ground down by the trip's OWN steps shows
 *   numbers without the carry claim, and a camp/regen reset drops a stale
 *   claim;
 * - the hint never renders while the day still travels, and it stacks with
 *   the sibling max-exhaustion hint lane without clobbering it.
 *
 * Lane map: the banner lane itself (copy, Camp/Forced-March buttons) is
 * byte-pinned by TravelPanel.test.jsx and not restated here; the mount-flag
 * producer by useTravelManagement.day-exhausted-init.test.js; the step
 * reject-and-flag lane by the HexMap travel tests. This file owns the
 * panel's hint render.
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const CARRY_SUFFIX = ' — carried from earlier trips today';

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  accruedCost: 0,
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
  onToggleHorseback: vi.fn(),
  boat: false,
  onToggleBoat: vi.fn(),
  forcedMarchHours: 0,
  partyHasMaxExhaustion: false,
  ...overrides,
});

const renderPanel = (overrides = {}) => {
  const props = makeProps(overrides);
  const utils = render(<TravelPanel {...props} />);
  return { props, ...utils };
};

// The hint line's text, or null while no exhausted-banner hint is up.
const hintText = () =>
  document.querySelector('.travel-panel-hint.travel-budget-hint span')?.textContent ?? null;

describe('TravelPanel — spent-day budget-context hint', () => {
  describe('carried-over context (accrued > 0 when the trip starts)', () => {
    it('mount-adopt of a freshly armed trip claims the carry, and it survives this trip stepping', () => {
      // Armed at mount: no step taken yet, so the whole 3.4 accrual belongs to
      // earlier trips today (this trip never stepped). The claim then stays up
      // as this trip's own hexes add on top of the carry.
      const { rerender } = renderPanel({ accruedCost: 3.4, dayExhausted: true });
      expect(hintText()).toBe(`3.4 / 4 used today${CARRY_SUFFIX}`);
      rerender(<TravelPanel {...makeProps({ accruedCost: 4.5, dayExhausted: true })} />);
      expect(hintText()).toBe(`4.5 / 4 used today${CARRY_SUFFIX}`);
    });

    it('arming flip (inactive → active) latches the carried accrual', () => {
      // Open panel on a spent-but-unarmed day, then arm travel: the moment
      // the trip goes ACTIVE, accrued 1.5 predates this trip.
      const { rerender } = renderPanel({ isTravelActive: false, accruedCost: 1.5, dayExhausted: true });
      // Panel unrendered while inactive — no hint, no claim.
      expect(hintText()).toBeNull();
      rerender(<TravelPanel {...makeProps({ accruedCost: 1.5, dayExhausted: true })} />);
      expect(hintText()).toBe(`1.5 / 4 used today${CARRY_SUFFIX}`);
    });
  });

  describe('fresh-day control (this trip spent the day itself)', () => {
    it('arming on an unspent day (accrued 0) latches nothing — banner shows numbers only', () => {
      const { rerender } = renderPanel({ accruedCost: 0 });
      // This trip's own steps then grind the day out (reject-and-flag) —
      // the latch stays 0, so the grown accrual never claims a carry.
      rerender(<TravelPanel {...makeProps({ accruedCost: 4.5, dayExhausted: true })} />);
      expect(hintText()).toBe('4.5 / 4 used today');
    });

    it('drops the carry claim after a camp/regen wipes the carried accrual', () => {
      const { rerender } = renderPanel({ accruedCost: 3.4, dayExhausted: true });
      expect(hintText()).toBe(`3.4 / 4 used today${CARRY_SUFFIX}`);
      // New day: accrued reset below the stale latch — claim must not survive.
      rerender(<TravelPanel {...makeProps({ accruedCost: 0.8, dayExhausted: true })} />);
      expect(hintText()).toBe('0.8 / 4 used today');
    });
  });

  describe('hint lane regression', () => {
    it('is absent while the day still travels (no banner, no hint)', () => {
      renderPanel({ accruedCost: 1.5 });
      expect(hintText()).toBeNull();
    });

    it('stacks with the sibling max-exhaustion hint lane without clobbering it', () => {
      renderPanel({ accruedCost: 3.4, dayExhausted: true, partyHasMaxExhaustion: true });
      // Both hint lanes render side by side — neither replaces the other
      // (presence/text assertions only; the total hint-row count is not this
      // lane's contract and would break on any unrelated hint addition).
      expect(screen.getByText('A party member is at maximum exhaustion — rest required')).toBeInTheDocument();
      expect(hintText()).toBe(`3.4 / 4 used today${CARRY_SUFFIX}`);
    });
  });
});