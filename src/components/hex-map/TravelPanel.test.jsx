// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 16:12:18
// TravelPanel leaf lane — owns the panel's own DOM: exact button labels + dispatch payloads,
// disabled states (FM-at-max, Provoke-while-open), and prop-rendered display bytes (budget bar,
// 'Here' terrain stat, hover step hint, weather, forced-march chip incl. the stored-budget face,
// journey-ledger row, Provoke Event GM gate, narration-control placement). Owned elsewhere, not
// re-tested here: step-hex routing (HexMap.travel.test.jsx), container forwarding
// (HexMap.additional.test.jsx), travelInit derivation and pace budgets slow=2/normal=4/
// fast=5 (#803, useTravelManagement), tool activation (#806), getHexTravelTime/
// formatTravelTime math (travelService.test.js), terrain-key lookup + plains fallback +
// horseback ETA + the prop-less hover face (TravelPanel.next-hex-terrain.test.jsx — this file
// pins only the pace leg and the stepPreview seam), frequency chip tooltips + active-chip class + bogus-key fallback +
// effective-chance readout (TravelPanel.effective-event-chance.test.jsx), exhausted-banner
// budget-context hint (TravelPanel.budget-context-hint.test.jsx), hook-side provoke lane
// (HexMap.travel-challenge.test.jsx — mocked panel). Zero module mocks — real child render,
// vi.fn callbacks only. Display bytes are literals (not recomputed via the service) so a
// mis-wired prop cannot silently agree with itself.
//
// HEX-CRAWL REWORK (owner ruling 2026-12-27): the manual-step model replaced the
// destination→Advance flow — the Advance/Remaining/Next-hex/Cancel/Arrived faces are GONE
// (steps are map clicks, never panel buttons); the bottom button is now End Travel, the
// step-hint row + 'Here' stat replaced the next-hex ETA stat, and the transport row is the
// R10 terrain-contextual pair (land [Walking|Horseback] / water [Swimming|Boat] — the
// invalid-context option is never rendered; set semantics, not flips).
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import TravelPanel from './TravelPanel.jsx';

const WEATHER = { icon: 'cloud-rain', label: 'Light Rain', description: 'Visibility reduced' };

// Fresh props (and fresh vi.fn spies) per test (#771). dailyBudget 4 is the real
// normal-pace budget (#803); plains at the party's hex gives the 'Here' stat.
const makeProps = (overrides = {}) => ({
  travelPace: 'normal',
  accruedCost: 1.5,
  dailyBudget: 4,
  dayExhausted: false,
  lastMessage: 'The road ahead is long.',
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
  // R8 (Phase 4): the rations row's faces (undefined-safe without them — the
  // pre-feature faces render the pool as 0 with the days faces absent).
  // READ-ONLY: the GM never sets the pool (owner ruling, revised 2026-12-27).
  partyRations: 0,
  partySize: 0,
  forcedMarchHours: 0,
  partyHasMaxExhaustion: false,
  ...overrides,
});

const renderPanel = (overrides = {}) => {
  const props = makeProps(overrides);
  const utils = render(<TravelPanel {...props} />);
  return { props, ...utils };
};

describe('TravelPanel', () => {
  it('renders nothing until travel is active (header chrome and narration control included)', () => {
    renderPanel({ isTravelActive: false });
    expect(screen.queryByText('Travel Mode')).not.toBeInTheDocument();
    expect(screen.queryByTestId('travel-narration-control')).not.toBeInTheDocument();
  });

  describe('own-hex dead-click hint', () => {
    // Render condition for the manual-step own-hex hint: HexMap flips the
    // showOwnHexHint flag on an own-hex click (wired in HexMap.travel.test.jsx);
    // the panel shows the inline line ONLY while that prop is true — armed,
    // cleared, and every default planning/travelling render in one rerender seam.
    const HINT = 'The party is already on this hex — click an adjacent hex to step';

    it('renders the muted inline line only while the flag is armed', () => {
      const { rerender } = renderPanel();
      expect(screen.queryByText(HINT)).not.toBeInTheDocument();

      rerender(<TravelPanel {...makeProps({ showOwnHexHint: true })} />);
      // The line rides a `.travel-panel-hint` row (the same lane as the
      // always-on step hint — scoped by the copy, not the position).
      expect(screen.getByText(HINT).closest('.travel-panel-hint')).not.toBeNull();

      rerender(<TravelPanel {...makeProps({ showOwnHexHint: false })} />);
      expect(screen.queryByText(HINT)).not.toBeInTheDocument();
    });
  });

  describe('max-exhaustion travel gate', () => {
    // Backlog 2026-10-26-C: when any PC's exhaustionLevel >= 6 the hook sets
    // partyHasMaxExhaustion and the panel must explain WHY progression is
    // blocked (the exhausted banner needs a rejected step to fire, which never
    // happens mid-day). Both gate arms pinned in one test; the chip-tooltip and
    // banner-hint collateral are pinned by TravelPanel.budget-context-hint.
    // test.jsx, not restated here.
    const MAX_HINT = 'A party member is at maximum exhaustion — rest required';
    const FM_TITLE = 'Cannot forced march — a party member has reached maximum exhaustion';
    const OWN_HEX_HINT = 'The party is already on this hex — click an adjacent hex to step';

    it('shows the max-exhaustion hint at max and clears fully when un-seeded', () => {
      const { rerender } = renderPanel({ partyHasMaxExhaustion: true });
      // The max-exhaustion hint + the always-on step-hint row.
      const hints = [...document.querySelectorAll('.travel-panel-hint')];
      expect(hints).toHaveLength(2);
      expect(hints[0]).toHaveTextContent(MAX_HINT);
      // Max-exhaustion alone must not fake the own-hex line (separate prop lane).
      expect(screen.queryByText(OWN_HEX_HINT)).not.toBeInTheDocument();

      rerender(<TravelPanel {...makeProps({ partyHasMaxExhaustion: false })} />);
      expect(screen.queryByText(MAX_HINT)).not.toBeInTheDocument();
      // Only the always-on step-hint row remains.
      expect([...document.querySelectorAll('.travel-panel-hint')]).toHaveLength(1);
    });

    it('blocks forced march with the refusal tooltip while camp stays available', () => {
      renderPanel({ dayExhausted: true, partyHasMaxExhaustion: true });
      const march = screen.getByRole('button', { name: 'Forced March' });
      expect(march).toBeDisabled();
      expect(march).toHaveAttribute('title', FM_TITLE);
      // Camp stays available (rest is the way out).
      expect(screen.getByRole('button', { name: 'Camp' })).toBeEnabled();
    });

    it('swaps the banner question for the camp-only face at max exhaustion', () => {
      // Backlog 2026-10-30-AN: the FM button is natively disabled at max EX,
      // so the "camp or forced march?" invite names an impossible verb — the
      // question gates on the same predicate and the old copy must NEVER
      // render at max.
      const { rerender } = renderPanel({ dayExhausted: true, partyHasMaxExhaustion: true });
      expect(screen.getByText('Travel budget exhausted — camp to rest.')).toBeInTheDocument();
      expect(screen.queryByText('Travel budget exhausted — camp or forced march?')).not.toBeInTheDocument();
      // Below max the honest invite returns byte-identical (no regression) —
      // and an unexhausted day shows no banner face at all.
      rerender(<TravelPanel {...makeProps({ dayExhausted: true, partyHasMaxExhaustion: false })} />);
      expect(screen.getByText('Travel budget exhausted — camp or forced march?')).toBeInTheDocument();
      expect(screen.queryByText('Travel budget exhausted — camp to rest.')).not.toBeInTheDocument();
      rerender(<TravelPanel {...makeProps({ dayExhausted: false, partyHasMaxExhaustion: true })} />);
      expect(screen.queryByText('Travel budget exhausted — camp to rest.')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Camp' })).not.toBeInTheDocument();
    });
  });

  describe('state variants', () => {
    // One row per visible panel state. The old advanceDisabled byte-guard
    // matrix (dayExhausted | path end | pendingEvent | max-exhaustion) died
    // with the Advance button — steps are map clicks, never panel buttons —
    // and the pendingEvent/max-exhaustion arms are owned by the event-tools
    // and gate describes above, so no row restates them.
    it.each([
      {
        label: 'travelling shows the Here stat, step hint and an enabled End Travel, no banners',
        props: {},
        visible: ['Travel Mode', 'The road ahead is long.', 'Events:', 'Pace:', 'Transport:', 'Walking', 'Horseback',
          'Here', 'Plains', 'Budget', '1.5 / 4', '2.5 left', 'Click a hex adjacent to the party to step'],
        enabled: ['End Travel'],
        absentText: ['Weather:', '3 / 6 stacks', 'Travel budget exhausted — camp or forced march?'],
        absentButtons: ['Camp', 'Forced March', 'Boat', 'Swimming'],
      },
      {
        label: 'exhausted day shows the banner and clamps the budget readout',
        props: { accruedCost: 4.5, dayExhausted: true },
        visible: ['Travel budget exhausted — camp or forced march?', '4.5 / 4', '0.0 left'],
        enabled: ['Camp', 'Forced March'],
      },
    ])('$label', ({ props, visible = [], enabled = [], disabled = [], absentText = [], absentButtons = [] }) => {
      renderPanel(props);
      visible.forEach((text) => expect(screen.getByText(text)).toBeInTheDocument());
      enabled.forEach((name) => expect(screen.getByRole('button', { name })).toBeEnabled());
      disabled.forEach((name) => expect(screen.getByRole('button', { name })).toBeDisabled());
      absentText.forEach((text) => expect(screen.queryByText(text)).not.toBeInTheDocument());
      absentButtons.forEach((name) => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument());
    });
  });

  describe('control dispatch', () => {
    // Frequency-chip TOOLTIPS are the effective-event-chance lane's bytes;
    // only the write payload is pinned here.
    it.each([
      { label: 'pace → onChangePace', target: 'Fast', handler: 'onChangePace', arg: 'fast' },
      // R13 (owner 2026-12-27): the frequency die is a GM pacing CONTROL —
      // the chips are GM-only, so this dispatch pin rides the GM face.
      { label: 'frequency → onSetEventFrequency', target: 'Frequent', handler: 'onSetEventFrequency', arg: 'frequent', render: { isLocalhost: true } },
    ])('$label', ({ target, handler, arg, render = {} }) => {
      const { props } = renderPanel(render);
      fireEvent.click(screen.getByRole('button', { name: target }));
      expect(props[handler]).toHaveBeenCalledTimes(1);
      expect(props[handler]).toHaveBeenCalledWith(arg);
    });

    it('dispatches onCancel from both the header × and the End Travel button', () => {
      const { props } = renderPanel();
      fireEvent.click(screen.getByTitle('End travel'));
      fireEvent.click(screen.getByRole('button', { name: 'End Travel' }));
      expect(props.onCancel).toHaveBeenCalledTimes(2);
    });

    it('dispatches the exhausted-banner choices to onForceCamp and onForcedMarch', () => {
      const { props } = renderPanel({ dayExhausted: true });
      fireEvent.click(screen.getByRole('button', { name: 'Camp' }));
      expect(props.onForceCamp).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', { name: 'Forced March' }));
      expect(props.onForcedMarch).toHaveBeenCalledTimes(1);
    });

    // R10 (owner ruling 2026-12-27): the transport row is terrain-contextual —
    // "you cannot be on land and on water at the same time". Land renders
    // [Walking | Horseback], water renders [Swimming | Boat]; the
    // invalid-context option is NEVER rendered and the buttons SET the mode
    // (the mutual-exclusion invariant lives at the step seam, not here).
    it('land context renders Walking|Horseback and dispatches set-semantic modes', () => {
      const { props } = renderPanel();
      expect(screen.queryByRole('button', { name: 'Boat' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Swimming' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Horseback' }));
      expect(props.onSetHorseback).toHaveBeenCalledWith(true);
      fireEvent.click(screen.getByRole('button', { name: 'Walking' }));
      expect(props.onSetHorseback).toHaveBeenCalledWith(false);
      // The lit face follows the stored boolean: unmounted → Walking lit.
      expect(screen.getByRole('button', { name: 'Walking' })).toHaveClass('active');
      expect(screen.getByRole('button', { name: 'Horseback' })).not.toHaveClass('active');
    });

    it('water context renders Swimming|Boat and dispatches set-semantic modes', () => {
      const { props } = renderPanel({ terrain: { '0,0': 'water' } });
      expect(screen.queryByRole('button', { name: 'Walking' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Horseback' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Boat' }));
      expect(props.onSetBoat).toHaveBeenCalledWith(true);
      fireEvent.click(screen.getByRole('button', { name: 'Swimming' }));
      expect(props.onSetBoat).toHaveBeenCalledWith(false);
      // Unboarded → Swimming lit.
      expect(screen.getByRole('button', { name: 'Swimming' })).toHaveClass('active');
      expect(screen.getByRole('button', { name: 'Boat' })).not.toHaveClass('active');
    });

    it('the lit button and titles follow the stored booleans in each context', () => {
      const { rerender } = renderPanel({ horseback: true });
      expect(screen.getByRole('button', { name: 'Horseback' })).toHaveClass('active');
      expect(screen.getByRole('button', { name: 'Horseback' })).toHaveAttribute('title', 'Riding horses — double travel speed');
      expect(screen.getByRole('button', { name: 'Walking' })).not.toHaveClass('active');

      rerender(<TravelPanel {...makeProps({ terrain: { '0,0': 'water' }, boat: true })} />);
      expect(screen.getByRole('button', { name: 'Boat' })).toHaveClass('active');
      expect(screen.getByRole('button', { name: 'Boat' })).toHaveAttribute('title', 'Aboard a vessel — water travel at road cost');
      expect(screen.getByRole('button', { name: 'Swimming' })).not.toHaveClass('active');
    });

    it('shows weather bytes and dispatches onReRollWeather only when weather exists', () => {
      // R13: the manual re-roll is a GM narration control — the pin rides the GM face.
      const { props, rerender } = renderPanel({ isLocalhost: true, weather: WEATHER });
      expect(screen.getByText('Weather:')).toBeInTheDocument();
      expect(screen.getByText('Light Rain')).toBeInTheDocument();
      expect(screen.getByText('Visibility reduced')).toBeInTheDocument();
      fireEvent.click(screen.getByTitle('Re-roll weather'));
      expect(props.onReRollWeather).toHaveBeenCalledTimes(1);

      rerender(<TravelPanel {...makeProps({ isLocalhost: true, weather: null })} />);
      expect(screen.queryByText('Weather:')).not.toBeInTheDocument();
      expect(screen.queryByTitle('Re-roll weather')).not.toBeInTheDocument();
    });
  });

  // R8 (owner ruling 2026-12-27, REVISED): the rations row is READ-ONLY — the
  // pool consolidates the players' bags on the first arm and drains at camp;
  // nobody sets it. The row shows pool + days-remaining + the two warning
  // faces (plural- AND singular-correct); an unknown party size keeps the
  // days faces honest-absent.
  describe('R8 rations row', () => {
    it('renders the pool, days-remaining and the two warning faces — read-only', () => {
      const { rerender } = renderPanel({ partyRations: 6, partySize: 2 });
      expect(document.querySelector('.travel-ration-value')).toHaveTextContent('6');
      expect(document.querySelector('.travel-ration-days')).toHaveTextContent('3 days left');
      expect(document.querySelector('.travel-ration-low')).toHaveTextContent('Very low rations — 3 days left.');
      // The GM never sets the pool: no input on any face.
      expect(document.querySelector('.travel-ration-input')).toBeNull();

      // The singular days face (the 1-day branch of both ternaries).
      rerender(<TravelPanel {...makeProps({ partyRations: 2, partySize: 2 })} />);
      expect(document.querySelector('.travel-ration-days')).toHaveTextContent('1 day left');
      expect(document.querySelector('.travel-ration-low')).toHaveTextContent('Very low rations — 1 day left.');

      rerender(<TravelPanel {...makeProps({ partyRations: 0, partySize: 2 })} />);
      // The zero face: exact out-of-rations copy, never the low face.
      expect(screen.getByText('Out of rations — the next camp enforces a forage challenge.')).toBeInTheDocument();
      expect(document.querySelector('.travel-ration-low')).toBeNull();
      expect(document.querySelector('.travel-ration-input')).toBeNull();

      // Unknown party size (empty marching order): the days faces stay absent.
      rerender(<TravelPanel {...makeProps({ partyRations: 10, partySize: 0 })} />);
      expect(document.querySelector('.travel-ration-days')).toBeNull();
      expect(document.querySelector('.travel-ration-banner')).toBeNull();
    });
  });

  // R11 (owner ruling 2026-12-27): the hover step preview's cost leg rides the
  // hook's stepPreview read seam — the panel never re-derives economics. The
  // seam's null answer keeps the shipped terrain+time row (the prop-less face
  // is owned by TravelPanel.next-hex-terrain.test.jsx, which renders the hover
  // rows with no stepPreview at all); an exceeds answer raises the loud
  // warning (R12: it matters most to the players who declare the step — camp
  // vs push is their conscious call).
  describe('R11 hover step preview', () => {
    const previewFace = (overrides = {}) => vi.fn(() => ({
      cost: 1.25, effectiveBudget: 4, remaining: 2.5, exceeds: false, ...overrides,
    }));

    it('adds the cost leg to the hover row when the seam answers', () => {
      renderPanel({ hoveredHex: { col: 1, row: 0 }, stepPreview: previewFace() });
      expect(screen.getByText('Step to Plains — cost 1.25 · 2h')).toBeInTheDocument();
      expect(document.querySelector('.travel-step-hint-exceeds')).toBeNull();
    });

    it('keeps the terrain+time face when the seam answers null', () => {
      renderPanel({ hoveredHex: { col: 1, row: 0 }, stepPreview: vi.fn(() => null) });
      expect(screen.getByText('Step to Plains — 2h')).toBeInTheDocument();
    });

    it('raises the loud warning when the hovered step exceeds the remaining budget', () => {
      renderPanel({
        hoveredHex: { col: 1, row: 0 },
        stepPreview: previewFace({ cost: 3, exceeds: true }),
      });
      const warning = document.querySelector('.travel-step-hint-exceeds');
      expect(warning).not.toBeNull();
      expect(warning).toHaveTextContent("Exceeds the day's remaining budget — camp or forced march instead?");
    });

    it('never previews a non-adjacent hover — the seam is not even asked', () => {
      const spy = previewFace();
      renderPanel({ hoveredHex: { col: 5, row: 5 }, stepPreview: spy });
      expect(spy).not.toHaveBeenCalled();
      expect(screen.getByText('Click a hex adjacent to the party to step')).toBeInTheDocument();
    });
  });

  // R13 (owner 2026-12-27): the travel panel is a SHARED face — players see
  // it too. Narration controls (the frequency die chips, the manual weather
  // re-roll) are GM-only; the CONSEQUENCE row (effective chance + attribution)
  // and the journey ledger stay every-origin: the odds are derivable from
  // shared environmental facts, and display-and-roll-never-diverge is this
  // codebase's law. The GM arm's control PRESENCE is proven by the dispatch
  // pins above (the chip click + the re-roll click can only succeed on the
  // GM face), so only the visitor-side negative is restated here.
  describe('R13 narration-control gate', () => {
    it('a visitor sees the odds row and the ledger but NOT the frequency chips or the weather re-roll', () => {
      renderPanel({ weather: WEATHER });
      expect(document.querySelector('.travel-frequency-buttons')).toBeNull();
      expect(document.querySelector('.travel-weather-reroll')).toBeNull();
      expect(document.querySelector('.travel-frequency-desc')).not.toBeNull();
      // The CONSEQUENCE face stays whole for players: active label + odds.
      expect(document.querySelector('.travel-frequency-active')).not.toBeNull();
      expect(document.querySelector('.travel-events-ledger')).not.toBeNull();
    });
  });

  describe('active event-frequency readout', () => {
    // Backlog 2026-10-26-D: the default is 'normal' (useTravelManagement), not
    // 'None', and the chip row's styling was too subtle to predict interruption
    // rate. The Events row renders label + active value + chance description
    // (Weather-row pattern). This lane pins only the active value adjacent to
    // the label and its base desc byte (weather null → effective == base);
    // active-chip class, bogus-key fallback, and modifier-attributed totals
    // are pinned by TravelPanel.effective-event-chance.test.jsx.
    const READOUT = [
      { frequency: 'none', label: 'None', desc: 'no rolls' },
      { frequency: 'sparse', label: 'Sparse', desc: '1-in-8 climbing (d8)' },
      { frequency: 'normal', label: 'Normal', desc: '1-in-6 climbing (d6)' },
      { frequency: 'frequent', label: 'Frequent', desc: '1-in-4 climbing (d4)' },
    ];

    it.each(READOUT)('renders "$label" active beside the Events label', ({ frequency, label, desc }) => {
      renderPanel({ eventFrequency: frequency });
      const row = document.querySelector('.travel-panel-frequency');
      expect(row).not.toBeNull();
      // Active word is adjacent to the "Events:" label (label span → active span).
      expect(row.textContent).toMatch(new RegExp(`Events:\\s*${label}`));
      expect(row.querySelector('.travel-frequency-desc')).toHaveTextContent(desc);
    });
  });

  describe('event tools (travel-events-expansion plan §4)', () => {
    // The Provoke affordance + dedupe ledger ride the Events row. The hook-side
    // provoke lane (event_provoke rows, challenge minting) is owned by
    // HexMap.travel-challenge.test.jsx with a MOCKED panel — the panel's own
    // faces (GM gate, dead-while-open, dispatch, ledger counts) are pinned here.
    it('Provoke Event dispatches for the GM and is never rendered for a visitor', () => {
      const { props, unmount } = renderPanel({ isLocalhost: true, onProvokeEvent: vi.fn() });
      const provoke = screen.getByTestId('travel-provoke-event');
      expect(provoke).toBeEnabled();
      expect(provoke).toHaveAttribute('title', 'Force one event now — bypasses the frequency roll, respects the journey ledger');
      fireEvent.click(provoke);
      expect(props.onProvokeEvent).toHaveBeenCalledTimes(1);

      unmount();
      renderPanel({ onProvokeEvent: vi.fn() }); // isLocalhost unset — visitor face
      expect(screen.queryByTestId('travel-provoke-event')).not.toBeInTheDocument();
    });

    it('Provoke Event is dead while an event or challenge is open', () => {
      const { rerender } = renderPanel({
        isLocalhost: true, onProvokeEvent: vi.fn(), pendingEvent: { title: 'Ambush' },
      });
      const provoke = screen.getByTestId('travel-provoke-event');
      expect(provoke).toBeDisabled();
      expect(provoke).toHaveAttribute('title', 'Resolve the current event or challenge first');

      rerender(<TravelPanel {...makeProps({ isLocalhost: true, onProvokeEvent: vi.fn(), challengeOpen: true })} />);
      expect(screen.getByTestId('travel-provoke-event')).toBeDisabled();
    });

    it('the journey ledger counts recorded events, plural-correct', () => {
      const { rerender } = renderPanel({ eventsUsed: ['plains-storm'] });
      expect(screen.getByText('Journey ledger: 1 event recorded')).toBeInTheDocument();
      rerender(<TravelPanel {...makeProps({ eventsUsed: ['plains-storm', 'plains-wagon'] })} />);
      expect(screen.getByText('Journey ledger: 2 events recorded')).toBeInTheDocument();
      rerender(<TravelPanel {...makeProps()} />); // undefined guard — no ledger yet
      expect(screen.getByText('Journey ledger: 0 events recorded')).toBeInTheDocument();
    });
  });

  describe('hover step-preview ETA honors the pace prop', () => {
    // Terrain-key lookup, the plains fallback, and the horseback leg are owned
    // by TravelPanel.next-hex-terrain.test.jsx; the hover rows there cover the
    // per-terrain times. This is the ONLY panel-level pin that the travelPace
    // prop reaches getHexTravelTime: mountains (cost 3) at slow (3h/hex) must
    // read 9h — never the normal-pace 6h, never the plains default (the old
    // always-plains bug's faces).
    it('mountains at slow pace reads 9h, never a normal-pace or plains time', () => {
      renderPanel({
        terrain: { '0,0': 'plains', '1,0': 'mountains' },
        currentPosition: { col: 0, row: 0 },
        hoveredHex: { col: 1, row: 0 },
        travelPace: 'slow',
      });
      expect(screen.getByText('Step to Mountains — 9h')).toBeInTheDocument();
      expect(screen.queryByText('Step to Mountains — 6h')).not.toBeInTheDocument();
      expect(screen.queryByText('Step to Plains — 3h')).not.toBeInTheDocument();
    });
  });

  describe('FM chip is the stored budget byte (backlog 2026-12-08 BW)', () => {
    // The chip used to render getExhaustionMultiplierPercent(hours) — a
    // (5/6)^hours law INDEPENDENT of the stored travel-dailyBudget the
    // Budget rows read, so the panel could show "0.0 / 3" beside "83%".
    // Now the chip IS the dailyBudget prop, so agreement is by construction.
    // Each row pins the stored face EXACTLY (plural- and singular-correct),
    // the stack count, the same-byte budget bar, and the retired law-percent /
    // speed faces (backlog 2026-11-11 JU) never appearing. The hours value
    // never reaches the chip TEXT — one row per stored-budget face suffices.
    const CHIP = /Daily budget: \d+ hex(es)?/;

    it.each([
      // 3 presses off base 4 store 2 — the old law said 58%, and the penalty
      // must never be phrased as a speed cut ('Speed:' pinned absent).
      { hours: 3, dailyBudget: 2, accrued: 2, lawPct: 'Daily budget: 58%' },
      // base 4 → 1 press stores floor(4×5/6)=3 (law said 83%)
      { hours: 1, dailyBudget: 3, accrued: 0, lawPct: 'Daily budget: 83%' },
      // base 4 → 2 presses store 1 — the singular face (NOT "1 hexes")
      { hours: 2, dailyBudget: 1, accrued: 0, lawPct: 'Daily budget: 69%' },
    ])('hours=$hours budget=$dailyBudget chip shows the stored hexes, never $lawPct',
      ({ hours, dailyBudget, accrued, lawPct }) => {
        renderPanel({ forcedMarchHours: hours, dailyBudget, accruedCost: accrued });
        const chip = screen.getByText(CHIP);
        expect(chip.textContent.trim())
          .toBe(`Daily budget: ${dailyBudget} hex${dailyBudget === 1 ? '' : 'es'}`);
        expect(screen.getByText(`${hours} / 6 stacks`)).toBeInTheDocument();
        expect(screen.queryByText(lawPct)).not.toBeInTheDocument();
        expect(screen.queryByText('Speed:')).not.toBeInTheDocument();
        // The budget-bar denominator is the SAME byte (one story per press).
        expect(screen.getByText(`${accrued.toFixed(1)} / ${dailyBudget}`)).toBeInTheDocument();
      });

    it('hours 0 shows no chip at all (baseline planning face stays bare)', () => {
      renderPanel({ forcedMarchHours: 0 });
      expect(screen.queryByText(CHIP)).not.toBeInTheDocument();
      expect(document.querySelector('.travel-panel-exhaustion')).toBeNull();
    });
  });
});

describe('TravelPanel — travel narration control (travel-narration plan §4)', () => {
  // The SAME shared NarrationControl the initiative tracker renders — one
  // global mode. Zero module mocks (the file's law): outside a provider the
  // control is the inert OFF face — the testid + header placement are owned
  // here (its disappearance with an inactive panel is pinned by the file's
  // first test); the mode behavior lives in NarrationControl.test.jsx /
  // useNarration.
  it('renders the travel-scope narration control in the panel header', () => {
    renderPanel();
    const control = screen.getByTestId('travel-narration-control');
    expect(control.closest('.travel-panel-header')).not.toBeNull();
    // Inert default face (no provider mounted in this leaf lane).
    expect(screen.getByTestId('travel-narration-mode-off')).toHaveAttribute('aria-pressed', 'false');
  });
});