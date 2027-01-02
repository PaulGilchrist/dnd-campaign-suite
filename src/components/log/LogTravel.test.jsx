// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-27 14:38:12
// TRAVEL ENTRY content lane — owns the rendered bytes of TravelEntry (LogTravelEntry.jsx).
// Render-vs-service split (cite-owner convention):
//   routing travel→TravelEntry .log-travel .... owned by #879 container dispatch (LogEntryRendering.test.jsx) — cut here
//   travel math getHexTravelTime/formatTravelTime  owned by travelService lanes (cited #816/#818 hex-map) — TravelEntry
//                                                    renders NO distance/time bytes, so none are pinned here
//   weather generation / enum roll-up .............. owned by weatherService.test.js — we pin weather text/icon AS AUTHORED
//                                                    on the fixture only (#761/#818 cite pattern)
//   encounter entries ................................ owned by #878 (LogEncounter.test.jsx)
//
// Owned here: action→label+icon config matrix incl. unknown-action fallback to advance;
// exact hex coord bytes (col, row) with 0-coord short-circuit watch (#882); terrain/weather/
// event optional-section presence + omission; weatherIcon default-sun vs custom legs;
// eventType gates on eventTitle only; authored message line verbatim; timestamp bytes by
// family /\d{2}:\d{2}:\d{2}/ convention (#876 fixed-ts fixture). Exact bytes over regex
// (#829); falsy survivors exact (#842).
// old->new map (2026-12-27 pass): matrix gains the R7 placed_fired row (the
// only config action left uncovered — HexMap mints it, nothing rendered it in
// any test); lost-detail gains the RIGHT-drift row (completes the direction
// ternary in lostLineCopy); the message test's duplicate action-label assert
// trimmed (the matrix already pins route_committed's label — that test owns
// the message leg only).
// old->new map (2026-12-11 pass): matrix extended with the travel-events-expansion rows
// (challenge_opened/roll/resolved + event_provoke — their rendering was covered nowhere;
// siblings cover only row minting/narration); knowledge-row message test folded into the
// verbatim message pin (same `entry.message` render leg — its extra ability/dc/roll/
// success fields are inert, TravelEntry reads only `message`).

import { beforeEach } from 'vitest';
import { travel, q, setup, beforeEachSetup } from './log-test-utils.jsx';

import Log from './Log.jsx';

describe('TravelEntry (Log)', () => {
  beforeEach(() => {
    beforeEachSetup();
  });

  // Authored matrix: TRAVEL_ACTION_CONFIG action → exact label byte + icon class.
  // Last row is the fallback leg: unknown action renders advance config.
  it.each([
    ['advance', 'Advanced to', 'fa-person-walking'],
    ['advance_with_event', 'Event triggered at', 'fa-bolt'],
    ['arrived', 'Arrived at', 'fa-flag-checkered'],
    ['camp', 'Camped at', 'fa-campground'],
    ['forced_march', 'Forced march at', 'fa-person-running'],
    ['event_accept', 'Accepted event at', 'fa-check'],
    ['event_skip', 'Skipped event at', 'fa-xmark'],
    ['event_reroll', 'Re-rolled event at', 'fa-dice'],
    // Visitor-origin combat-accept refusal: refusal-family face (fa-ban/grey);
    // the row's authored `message` speaks the gm-only reason (pinned below).
    ['event_accept_refused', 'Event accept refused at', 'fa-ban'],
    ['extreme_weather', 'Weather halted travel at', 'fa-triangle-exclamation'],
    ['day_exhausted', 'Budget exhausted at', 'fa-tent'],
    ['cancel', 'Travel cancelled at', 'fa-ban'],
    // Journey route choices (travel-route-choices plan): the commit row, the
    // GM's rolled group check, and the visitor-origin named refusal.
    ['route_committed', 'Route committed', 'fa-route'],
    ['knowledge_check', 'Route knowledge', 'fa-book-open'],
    ['route_refused', 'Route choice refused', 'fa-ban'],
    // POI Enter refusal (stale POI-link gate): refusal-family face (fa-ban/grey);
    // the row's authored `message` names the reason + the linked map (pinned below).
    ['enter_refused', 'POI enter refused at', 'fa-ban'],
    // Travel-events-expansion plan: challenge lifecycle + GM Provoke rows.
    ['challenge_opened', 'Challenge opened at', 'fa-dungeon'],
    ['challenge_roll', 'Challenge roll', 'fa-dice-d20'],
    ['challenge_resolved', 'Challenge resolved at', 'fa-flag-checkered'],
    ['event_provoke', 'Event provoked at', 'fa-bullhorn'],
    // R7 (hex-crawl-travel-rework Phase 3): the placed-encounter fire row
    // (HexMap mints `placed_fired` at the traveled hex).
    ['placed_fired', 'Placed encounter fired at', 'fa-crosshairs'],
    // The camp night watch (owner ask 2027-01-02): the combat encounter the
    // camp seam's roll fired (HexMap mints `camp_encounter` from forceCamp's
    // return — the camp row is the day refresh, this row is the night's arrival).
    ['camp_encounter', 'Night encounter at', 'fa-moon'],
    ['not_a_real_action', 'Advanced to', 'fa-person-walking'],
  ])('action %s renders exact label "%s" with icon .%s', (action, label, icon) => {
    setup(Log, [travel({ action })]);
    expect(q('.log-travel-action').textContent).toBe(label);
    expect(q(`.log-travel i.${icon}`)).toBeInTheDocument();
  });

  it('renders every optional section with exact bytes when all authored', () => {
    setup(Log, [travel({
      timestamp: 1700000000000,
      hex: { col: 5, row: -3 },
      terrain: 'Mountain',
      weather: 'Sunny',
      eventTitle: 'Ambush!',
      eventType: 'Enemy',
    })]);
    expect(q('.log-travel-coords').textContent).toBe('(5, -3)');
    expect(q('.log-travel-terrain')).toBeInTheDocument();
    expect(q('.log-travel-terrain')).toHaveTextContent('Mountain');
    expect(q('.log-travel-terrain i.fa-mountain')).toBeInTheDocument();
    expect(q('.log-travel-weather')).toHaveTextContent('Sunny');
    expect(q('.log-travel-weather i.fa-sun')).toBeInTheDocument(); // default icon, no weatherIcon authored
    expect(q('.log-travel-event-type').textContent).toBe('Enemy');
    expect(q('.log-travel-event-title').textContent).toBe('Ambush!');
    expect(q('.log-time').textContent).toMatch(/\d{2}:\d{2}:\d{2}/); // format owned by log-utils
  });

  it('renders as-authored variants: 0-coords, custom weather icon, title-only event, omitted falsy terrain', () => {
    setup(Log, [travel({
      hex: { col: 0, row: -1 }, // 0 col is truthy inside hex object — must render "(0, -1)" (#882 short-circuit watch)
      terrain: '',
      weather: 'Storms',
      weatherIcon: 'cloud-showers-heavy',
      eventTitle: 'Discovery', // eventType omitted → gate is on title only
    })]);
    expect(q('.log-travel-coords').textContent).toBe('(0, -1)');
    expect(q('.log-travel-terrain')).not.toBeInTheDocument();
    expect(q('.log-travel-weather')).toHaveTextContent('Storms');
    expect(q('.log-travel-weather i.fa-cloud-showers-heavy')).toBeInTheDocument();
    expect(q('.log-travel-event-title').textContent).toBe('Discovery');
    expect(q('.log-travel-event-type').textContent).toBe('');
  });

  it('omits every optional section on a minimal entry (null hex, falsy strings)', () => {
    setup(Log, [travel({ hex: null, terrain: '', weather: '', eventTitle: '' })]);
    expect(q('.log-travel')).toBeInTheDocument();
    expect(q('.log-travel-action').textContent).toBe('Advanced to');
    expect(q('.log-travel-coords')).not.toBeInTheDocument();
    expect(q('.log-travel-terrain')).not.toBeInTheDocument();
    expect(q('.log-travel-weather')).not.toBeInTheDocument();
    expect(q('.log-travel-event')).not.toBeInTheDocument();
    // The generic travel rows carry no authored message — the prose lane
    // stays absent for them (byte-identical pre-feature face).
    expect(q('.log-travel-message')).not.toBeInTheDocument();
  });

  // Journey route choices (travel-route-choices plan): the route/knowledge/
  // refusal rows author their own canonical `message` (route name, rolled
  // check, refusal reason) — TravelEntry renders it verbatim and reads
  // NOTHING else off those rows (routeName/ability/dc/roll/success are inert
  // here), so one verbatim byte pin covers the whole message leg.
  it('renders the authored message line verbatim when the row carries one', () => {
    setup(Log, [travel({
      action: 'route_committed',
      routeName: 'Bleak Expanse',
      message: 'Route committed — "Bleak Expanse" (Environmental Hazard, danger 4/5).',
    })]);
    expect(q('.log-travel-message')).toBeInTheDocument();
    expect(q('.log-travel-message').textContent)
      .toBe('Route committed — "Bleak Expanse" (Environmental Hazard, danger 4/5).');
  });

  // Visitor-origin combat-accept refusal (event_accept_refused): the refusal
  // row's authored `message` speaks the gm-only reason on the same prose face
  // — the row must never render under the advance fallback.
  it('renders the event_accept_refused refusal row with its authored message', () => {
    setup(Log, [travel({
      action: 'event_accept_refused',
      eventType: 'combat',
      eventTitle: 'Pack of Gnolls',
      refusal: 'gm-only',
      message: 'Combat accept refused — visitor origin (combat accept is a GM-only feature). Nothing was changed.',
    })]);
    expect(q('.log-travel-action').textContent).toBe('Event accept refused at');
    expect(q('.log-travel-message')).toBeInTheDocument();
    expect(q('.log-travel-message').textContent)
      .toBe('Combat accept refused — visitor origin (combat accept is a GM-only feature). Nothing was changed.');
  });

  // POI Enter refusal (enter_refused, stale POI-link gate): BOTH refusal
  // variants' authored `message` bytes name the reason + the linked map on
  // the same prose face — the row must never render under the advance fallback.
  it('renders both enter_refused refusal variants with their authored messages', () => {
    setup(Log, [
      travel({
        action: 'enter_refused',
        linkedMap: 'QA Room', refusal: 'missing',
        message: 'POI enter refused — the linked map "QA Room" no longer exists; the Enter link was cleared.',
      }),
      travel({
        action: 'enter_refused',
        linkedMap: 'QA Room', refusal: 'unreachable',
        message: 'POI enter refused — the linked map "QA Room" could not be verified; nothing was changed.',
      }),
    ]);
    const actions = [...document.querySelectorAll('.log-travel-action')];
    expect(actions.map((n) => n.textContent)).toEqual(['POI enter refused at', 'POI enter refused at']);
    // Log renders newest-first (reverse of insertion order) — the unreachable
    // fixture (authored second) lands on top.
    const messages = [...document.querySelectorAll('.log-travel-message')];
    expect(messages.map((n) => n.textContent)).toEqual([
      'POI enter refused — the linked map "QA Room" could not be verified; nothing was changed.',
      'POI enter refused — the linked map "QA Room" no longer exists; the Enter link was cleared.',
    ]);
  });

  // Owner 2026-12-27 (Chronicle-as-story): the fired event's description
  // prose rides the row in the authored-prose face — the Chronicle reads as
  // the STORY in the event's own words. Rows without a described event keep
  // the byte-identical shape (no prose face at all).
  it('renders the event description prose on described rows and stays absent without one', () => {
    setup(Log, [
      travel({
        action: 'advance_with_event',
        eventType: 'discovery',
        eventTitle: 'Fresh Campsite',
        eventDescription: 'A ring of blackened stones, a stake for a kettle still warm to the touch.',
      }),
      travel({ action: 'advance_with_event', eventType: 'npc', eventTitle: 'Roadwarden' }),
    ]);
    const titles = [...document.querySelectorAll('.log-travel-event-title')].map((n) => n.textContent);
    expect(titles).toContain('Fresh Campsite');
    expect(titles).toContain('Roadwarden');
    const prose = [...document.querySelectorAll('.log-travel-message')].map((n) => n.textContent);
    expect(prose).toEqual(['A ring of blackened stones, a stake for a kettle still warm to the touch.']);
  });

  // R5 (Phase 2): the step row's structured lost detail rides the same prose
  // line face — the renderer composes ONE honest sentence per outcome (the
  // seam's `lost` bytes are inert everywhere else; HexMap's travelRowExtras
  // is the only producer).
  it.each([
    [
      'a passing check re-orients',
      { who: 'Tracker', roll: 14, dc: 5, pass: true },
      'Survival check (Tracker rolled 14 vs DC 5) — re-oriented.',
    ],
    [
      'a failing check names the coin side and the landed hex',
      { who: 'Tracker', roll: 2, dc: 8, pass: false, direction: 'left', driftedTo: { col: 3, row: 5 } },
      'Survival check (Tracker rolled 2 vs DC 8) — LOST: drifted LEFT to (3, 5).',
    ],
    [
      'the right-side coin face is named too',
      { who: 'Tracker', roll: 2, dc: 8, pass: false, direction: 'right', driftedTo: { col: 4, row: 5 } },
      'Survival check (Tracker rolled 2 vs DC 8) — LOST: drifted RIGHT to (4, 5).',
    ],
    [
      'a refused drift says so loudly instead of inventing a position',
      { who: 'Tracker', roll: 2, dc: 8, pass: false },
      'Survival check (Tracker rolled 2 vs DC 8) — LOST: drift refused (both lateral sides off-board).',
    ],
  ])('lost detail: %s', (_label, lost, copy) => {
    setup(Log, [travel({ action: 'advance', lost })]);
    expect(q('.log-travel-message')).toBeInTheDocument();
    expect(q('.log-travel-message').textContent).toBe(copy);
  });
});
