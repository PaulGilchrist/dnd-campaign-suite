// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 15:30:55
/*
 * TravelPanel — stale zero-budget FM refusal gate (improve 2026-12-09 run CI;
 * trimmed 2026-12-27: 6 tests → 3, same behavioral coverage;
 * 2026-12-29: fixture transport props modernized to the R10 set names the
 * component actually destructures (onSetHorseback/onSetBoat — the old toggle
 * names were dead noise), stale-suppression now also asserts whole-document
 * absence, and the sibling-lane loop narrowed 5 → 3 distinct near-miss
 * producer bytes — one per over-broad-gate theory, generic strings dropped).
 *
 * The forced-march refusal sentence rides travel-lastMessage, but the
 * condition that produced it is the travel-dailyBudget BYTE. Under the
 * 7ae51b5bb pace-change re-bake law a chip press re-bakes the budget off the
 * stored stacks WITHOUT touching lastMessage — so the refusal row could linger
 * beside an ENABLED, now-affordable Forced March button. The panel gates it
 * render-side: suppress the ROW, never rewrite the stored byte. Keying is
 * "budget no longer zero": a re-bake that legitimately lands back at 0
 * (extreme weather) keeps the honest sentence; a LIVE refusal (press FM at
 * budget 0) renders verbatim. (The sibling stale-arrival gate this lane was
 * once patterned on died with the arrival seam — owner ruling 2026-12-27.)
 *
 * Leaf-lane rig: real child render, vi.fn callbacks, zero module mocks
 * (TravelPanel.proposed-by.test.jsx precedent).
 */
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { FM_ZERO_BUDGET_MESSAGE } from '../../services/maps/travelSession.js';

const FM_ZERO_BUDGET_REFUSAL = 'Cannot forced march — the day\'s travel budget is already spent to zero.';
const FM_MAX_REFUSAL = 'Cannot forced march — a party member has reached maximum exhaustion.';

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  currentPosition: { col: 0, row: 0 },
  accruedCost: 2,
  dailyBudget: 0,
  dayExhausted: true,
  lastMessage: null,
  proposedBy: '',
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '0,0': 'plains', '1,0': 'plains' },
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
  forcedMarchHours: 2,
  partyHasMaxExhaustion: false,
  ...overrides,
});

const messageRow = () => document.querySelector('.travel-panel-message');

describe('TravelPanel — stale zero-budget FM refusal gate', () => {
  it('renders the refusal verbatim while the budget is still zero — live press or a re-bake that legitimately lands back at 0', () => {
    // The causing condition still holds, so the honest sentence stays.
    // Also pins the shared producer/consumer byte (travelSession.js
    // FM_ZERO_BUDGET_MESSAGE) to its exact literal.
    render(<TravelPanel {...makeProps({ lastMessage: FM_ZERO_BUDGET_MESSAGE })} />);
    expect(messageRow()).toHaveTextContent(FM_ZERO_BUDGET_REFUSAL);
  });

  it.each([
    ['literal budget', 2],
    ['parked lazy-getter budget', () => 3],
  ])('suppresses the stale refusal once a re-bake lifts the budget above 0 (%s)', (_label, dailyBudget) => {
    // The run-CI face: refusal bytes survive in travel-lastMessage while a
    // chip press re-bakes travel-dailyBudget above 0 — stale prose must not
    // ride the message row next to an affordable Forced March button. The
    // lazy-getter case covers resolveInitialTravelState parking a getter in
    // the synced value; the gate must resolve it before comparing.
    render(<TravelPanel {...makeProps({ lastMessage: FM_ZERO_BUDGET_MESSAGE, dailyBudget })} />);
    // The gate suppresses the ROW — and the stale sentence must not resurface
    // anywhere else in the panel either.
    expect(messageRow()).toBeNull();
    expect(screen.queryByText(FM_ZERO_BUDGET_REFUSAL)).not.toBeInTheDocument();
  });

  it('gates ONLY the zero-budget refusal byte — sibling message lanes unaffected', () => {
    // One lane per over-broad-gate theory, each a REAL producer byte
    // (useTravelManagement): the gate's byte-mismatch early-return is shared
    // by every non-refusal string, so generic success/event prose added no
    // distinct path and was dropped (2026-12-29 trim).
    const lanes = [
      // "suppress ALL refusals at budget > 0" — the max-exhaustion refusal
      // keys off the party, never the budget.
      FM_MAX_REFUSAL,
      // "suppress FM-related prose at budget > 0" — the success face.
      'Forced march — 1 exhaustion added to all party members. Daily budget reduced from 3 to 2 hexes.',
      // "suppress budget-adjacent prose at budget > 0" — this prompt is NOT
      // the zero-budget refusal byte.
      'The party has exhausted their travel budget for the day. Camp for the night or push into forced march?',
    ];
    lanes.forEach((text) => {
      const { unmount } = render(<TravelPanel {...makeProps({ lastMessage: text, dailyBudget: 2 })} />);
      expect(messageRow()).toHaveTextContent(text);
      unmount();
    });
  });
});