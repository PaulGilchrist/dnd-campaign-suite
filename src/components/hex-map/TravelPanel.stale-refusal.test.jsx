// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-09
/*
 * TravelPanel — stale zero-budget FM refusal gate (improve 2026-12-09 run CI).
 * The forced-march refusal sentence ("Cannot forced march — the day's travel
 * budget is already spent to zero.") rides travel-lastMessage, but the
 * condition that produced it is the travel-dailyBudget BYTE. Under the
 * 7ae51b5bb pace-change re-bake law a chip press re-bakes the budget off the
 * stored stacks WITHOUT touching lastMessage — so the refusal row could linger
 * beside an ENABLED, now-affordable Forced March button. The panel gates it
 * render-side, exactly like the stale-arrival prose gate: suppress the ROW,
 * never rewrite the stored byte. A LIVE refusal (budget still 0) renders
 * verbatim; a re-bake that legitimately lands at 0 keeps the honest sentence.
 *
 * Leaf-lane rig: real child render, vi.fn callbacks, zero module mocks
 * (TravelPanel.proposed-by.test.jsx precedent).
 */
import { render } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';
import { FM_ZERO_BUDGET_MESSAGE } from '../../services/maps/travelSession.js';

const PATH = [
  { col: 0, row: 0 },
  { col: 1, row: 0 },
];

const FM_MAX_REFUSAL = 'Cannot forced march — a party member has reached maximum exhaustion.';

const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  path: PATH,
  pathIndex: 1,
  accruedCost: 2,
  dailyBudget: 0,
  dayExhausted: true,
  lastMessage: null,
  proposedBy: '',
  hexesRemaining: 0,
  isTravelActive: true,
  pendingEvent: null,
  terrain: { '0,0': 'plains', '1,0': 'plains' },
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
  forcedMarchHours: 2,
  partyHasMaxExhaustion: false,
  ...overrides,
});

const messageRow = () => document.querySelector('.travel-panel-message');

describe('TravelPanel — stale zero-budget FM refusal gate', () => {
  it('renders a LIVE refusal verbatim while the budget is still 0', () => {
    render(<TravelPanel {...makeProps({ lastMessage: FM_ZERO_BUDGET_MESSAGE })} />);
    expect(messageRow()).toHaveTextContent(
      'Cannot forced march — the day\'s travel budget is already spent to zero.'
    );
  });

  it('suppresses the stored refusal once a pace re-bake lifts the budget above 0', () => {
    // The run-CI face: refusal bytes survive in travel-lastMessage while a
    // chip press re-bakes travel-dailyBudget to 2 — stale prose must not ride
    // the message row next to an affordable Forced March button.
    render(<TravelPanel {...makeProps({ lastMessage: FM_ZERO_BUDGET_MESSAGE, dailyBudget: 2 })} />);
    expect(messageRow()).toBeNull();
  });

  it('keeps the refusal when a re-bake legitimately lands back at 0 (extreme weather)', () => {
    // Honest posture: the causing condition still holds — do not force-clear.
    render(<TravelPanel {...makeProps({ lastMessage: FM_ZERO_BUDGET_MESSAGE, dailyBudget: 0 })} />);
    expect(messageRow()).toHaveTextContent(FM_ZERO_BUDGET_MESSAGE);
  });

  it('resolves the parked lazy-getter budget byte before gating', () => {
    // resolveInitialTravelState can park the lazy getter in the synced value.
    render(<TravelPanel {...makeProps({
      lastMessage: FM_ZERO_BUDGET_MESSAGE,
      dailyBudget: () => 3,
    })} />);
    expect(messageRow()).toBeNull();
  });

  it('gates ONLY the zero-budget refusal byte — sibling message lanes unaffected', () => {
    // The max-exhaustion refusal keys off the party, not the budget, so a
    // positive budget must never suppress it; success/event prose likewise.
    const lanes = [
      FM_MAX_REFUSAL,
      'Forced march — 1 exhaustion added to all party members. Daily budget reduced from 3 to 2 hexes.',
      'A new day dawns. Travel budget refreshed.',
      '⚡ Ambush on the road',
      'The party has exhausted their travel budget for the day. Camp for the night or push into forced march?',
    ];
    lanes.forEach((text) => {
      const { unmount } = render(<TravelPanel {...makeProps({ lastMessage: text, dailyBudget: 2 })} />);
      expect(messageRow()).toHaveTextContent(text);
      unmount();
    });
  });

  it('the shared refusal byte agrees with the hook producer constant', () => {
    // Producer (useTravelManagement forcedMarch) and consumer (this gate)
    // read the SAME travelSession.js byte — pin the exact shape once.
    expect(FM_ZERO_BUDGET_MESSAGE).toBe(
      'Cannot forced march — the day\'s travel budget is already spent to zero.'
    );
  });
});
