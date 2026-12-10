import { useEffect, useRef, useState } from 'react';
import { TRAVEL_PACES, formatTravelTime, getHexTravelTime } from '../../services/campaign/travelService.js';
import { EVENT_FREQUENCIES, eventChanceBreakdown } from '../../services/campaign/randomEventService.js';
import { eventModShiftValue } from '../../services/campaign/travelEventPool.js';
import { TRIP_ARRIVAL_MESSAGE, FM_ZERO_BUDGET_MESSAGE } from '../../services/maps/travelSession.js';
import { hexKey } from '../../services/maps/hexMapUtils.js';
import NarrationControl from '../initiative/NarrationControl.jsx';
import TravelRouteCard from './TravelRouteCard.jsx';

// Stale-arrival prose gate (improve 2026-12-05 run-AY quiet arming):
// travel-lastMessage survives arrival BY DESIGN (the arrival toast + the
// observer echo notice read it after the panel unmounts), and the deferred
// resets no longer null it at arming. So a freshly armed planning panel with
// NO route yet would otherwise open on the PREVIOUS session's arrival
// sentence. A route always exists while the arrival prose is honest (arrival
// is an advance seam), so route-less + arrival text = stale — suppress the
// line, never the stored byte. Hoisted to keep TravelPanel under the
// complexity cap.
const staleArrivalEcho = (path, lastMessage) =>
  (path?.length ?? 0) === 0 && lastMessage === TRIP_ARRIVAL_MESSAGE;

// Stale zero-budget FM refusal gate (improve 2026-12-09 run CI): the FM
// refusal sentence rides travel-lastMessage, but the condition that produced
// it (budget spent to zero) is a BUDGET byte the panel already renders — so
// when a re-bake producer lifts travel-dailyBudget above 0 (a pace-chip
// press per the 7ae51b5bb re-bake law, or Camp, which writes its own fresh
// sentence anyway), the refusal sentence is stale prose beside an ENABLED,
// now-affordable Forced March button. Gate it render-side exactly like the
// stale-arrival line above: suppress the ROW, never rewrite the stored byte.
// The keying is "budget no longer zero", not "budget changed" — a re-bake
// that legitimately lands at 0 (extreme weather) keeps the honest sentence
// (criterion: the causing condition still holds). A LIVE refusal (press FM
// at budget 0) still renders verbatim: the press never raises the budget.
// resolve the possibly-parked lazy getter like TravelForcedMarchStatus does.
const staleZeroBudgetRefusal = (dailyBudget, lastMessage) => {
  if (lastMessage !== FM_ZERO_BUDGET_MESSAGE) return false;
  const budget = typeof dailyBudget === 'function' ? dailyBudget() : dailyBudget;
  return typeof budget === 'number' && budget > 0;
};

// Exhausted-banner question gate (backlog 2026-10-30-AN): at party-max
// exhaustion the Forced March button is natively disabled, so the two-choice
// invite names an impossible verb — gate the copy on the SAME predicate the
// button uses and point at the only legal exit. Below max the invite stays
// byte-identical (marching genuinely possible). Hoisted to keep the banner
// under the complexity cap.
const exhaustedBannerCopy = (partyHasMaxExhaustion) =>
  partyHasMaxExhaustion
    ? 'Travel budget exhausted — camp to rest.'
    : 'Travel budget exhausted — camp or forced march?';

function TravelExhaustedBanner({ exhausted, partyHasMaxExhaustion, onForceCamp, onForcedMarch }) {
  if (!exhausted) return null;
  return (
    <div className="travel-panel-exhausted">
      <i className="fa-solid fa-tent"></i>
      <span>{exhaustedBannerCopy(partyHasMaxExhaustion)}</span>
      <button onClick={onForceCamp} className="travel-btn-camp">
        <i className="fa-solid fa-campground"></i> Camp
      </button>
      <button
        onClick={onForcedMarch}
        className="travel-btn-march"
        disabled={partyHasMaxExhaustion}
        title={forcedMarchTitle(partyHasMaxExhaustion)}
      >
        <i className="fa-solid fa-person-running"></i> Forced March
      </button>
    </div>
  );
}

// Extreme-weather camp affordance (bug 2026-10-27-G): the impossible-travel
// prompt says "Camp and wait it out", but the exhausted banner gates on
// dayExhausted which is structurally UNREACHABLE under extreme weather (every
// advance rejects in the cost-null branch BEFORE the budget check, and the
// mount flag finds no affordable neighbor to compare). Render the camp row
// directly from the blocking condition; it wires to the same forceCamp seam
// (rolls the new day's weather, refreshes the budget from the NEW roll).
// Hidden while the exhausted banner is up — it already carries Camp.
// Banner noun derived from weather.label — the same field the runtime
// travel-lastMessage uses in useTravelManagement (advanceOneHex cost-null
// branch) — so the two surfaces cannot drift if a future non-"Extreme"
// weather gains moveCostMod:null (backlog 2026-10-27-H). Missing/blank label
// degrades to the capitalized condition, else the neutral "Extreme" — never
// a leading gap or empty word in the copy.
const weatherBlockNoun = (weather) => {
  const label = (weather?.label || '').trim();
  if (label) return label;
  const condition = (weather?.condition || '').trim();
  if (condition) return condition[0].toUpperCase() + condition.slice(1);
  return 'Extreme';
};

function TravelExtremeWeatherBanner({ weather, travelBlocked, onForceCamp }) {
  if (!travelBlocked) return null;
  return (
    <div className="travel-panel-exhausted">
      <i className="fa-solid fa-tent"></i>
      <span>{weatherBlockNoun(weather)} weather makes travel impossible — camp and wait it out</span>
      <button onClick={onForceCamp} className="travel-btn-camp">
        <i className="fa-solid fa-campground"></i> Camp
      </button>
    </div>
  );
}

// Forced-march penalty lands on the DAILY BUDGET only (JU-ratified: per-hex
// cost and "Next hex" time stay base). Each press shrinks the DAY's stored
// `travel-dailyBudget` one ×5/6 floor step off the value the arm/camp/pace
// seam baked (floor(dayBudget × 5/6) per stack) — it never re-bakes the day's
// budget from the current weather (same-day trips share the pool;
// bug-forced-march-budget-dedupe-zero-penalty). Backlog 2026-12-08 BW: the
// chip reads the STORED `dailyBudget` — the SAME prop the Budget rows render —
// so the two surfaces are the same byte and can never tell different stories
// (the old percent chip walked the (5/6)^hours law independently and showed
// "83%" beside a stored "0.0 / 3"). Never phrase it as a speed cut (retired
// per-hex helper backlog 2026-11-11 JU).
function TravelForcedMarchStatus({ forcedMarchHours, dailyBudget }) {
  if (!(forcedMarchHours > 0)) return null;
  // resolveInitialTravelState can park the lazy getter in the synced value
  // until a bake lands — resolve it like buildPublishSnapshot does.
  const budget = typeof dailyBudget === 'function' ? dailyBudget() : dailyBudget;
  return (
    <div className="travel-panel-exhaustion">
      <span className="travel-exhaustion-label">
        <i className="fa-solid fa-heart-pulse"></i> Forced March
      </span>
      <span className="travel-exhaustion-value">{forcedMarchHours} / 6 stacks</span>
      <span className="travel-exhaustion-budget">
        <i className="fa-solid fa-hourglass-half"></i> Daily budget: {budget} hex{budget === 1 ? '' : 'es'}
      </span>
    </div>
  );
}

function TravelWeatherSection({ weather, onReRollWeather }) {
  if (!weather) return null;
  return (
    <div className="travel-panel-weather">
      <span className="travel-panel-label">Weather:</span>
      <span className="travel-weather-icon">
        <i className={`fa-solid fa-${weather.icon}`}></i>
      </span>
      <span className="travel-weather-label">{weather.label}</span>
      <span className="travel-weather-desc">{weather.description}</span>
      <button className="travel-weather-reroll" onClick={onReRollWeather} title="Re-roll weather">
        <i className="fa-solid fa-dice"></i>
      </button>
    </div>
  );
}

// Max-exhaustion travel gate copy (backlog 2026-10-26-C). The hook's
// forcedMarch() refusal uses the same wording (FM_MAX_EXHAUSTION_TITLE) so the
// tooltip, hint lane, and any programmatic refusal agree.
const MAX_EXHAUSTION_HINT = 'A party member is at maximum exhaustion — rest required';
const FM_MAX_EXHAUSTION_TITLE = 'Cannot forced march — a party member has reached maximum exhaustion';

// Active-frequency readout (backlog 2026-10-26-D): the chip row's `.active`
// styling is too subtle to predict interruption rate, so the Events row mirrors
// the Weather row — label + bold active value + chance description.
// Effective-chance law (bug-event-chance-label-ignores-mods): shouldTriggerEvent
// rolls freq + terrain + weather mods, so the active row reads the SAME
// breakdown (shared eventChanceBreakdown — display and roll can never diverge)
// and attributes every non-zero modifier. With no route planned yet the roll's
// terrain is undetermined, and a non-numeric encounterMod poisons the total
// (the roll fail-closes), so both cases fall back to the honest base label.
// Chip tooltips keep the per-frequency BASE — terrain changes per hex, so the
// stable per-frequency number belongs there.
const frequencyChance = (f) => `${Math.round((f ? f.chance : 0) * 100)}% chance per hex`;
const lookupFrequency = (key) => EVENT_FREQUENCIES[key] || EVENT_FREQUENCIES.none;
const modPart = (value, label) =>
  `${value > 0 ? '+' : '-'}${Math.abs(Math.round(value * 100))} ${label}`;
// The committed route's archetype attributes its chance bias exactly like the
// terrain/weather mods (travel-route-choices plan §4 honest-attribution law —
// the roll and this readout share eventChanceBreakdown, so they cannot drift).
// The journey challenge's encounter-mod shift (travel-events-expansion plan
// §1) attributes its leg the same way — `modShift`, the validated numeric read
// of the travel-eventModShift key (0 when no live shift). The modifier list is
// built here (hoisted — keeps activeFrequencyChance under the complexity
// ceiling); each non-zero leg attributes itself exactly once.
const frequencyMods = (breakdown, terrainType, weather, routeArchetype) => {
  const { terrainMod, weatherMod, routeMod, modShift } = breakdown;
  const mods = [];
  if (terrainMod !== 0) mods.push(modPart(terrainMod, terrainType));
  if (weatherMod !== 0) mods.push(modPart(weatherMod, (weather?.label || 'weather').toLowerCase()));
  if (routeMod !== 0) mods.push(modPart(routeMod, (routeArchetype?.label || 'route').toLowerCase()));
  if (modShift !== 0) mods.push(modPart(modShift, 'challenge'));
  return mods;
};
const activeFrequencyChance = (frequencyKey, terrainType, weather, routeArchetype = null, eventModShift = 0) => {
  const baseLabel = frequencyChance(lookupFrequency(frequencyKey));
  if (!terrainType) return baseLabel;
  const breakdown = eventChanceBreakdown(terrainType, weather, frequencyKey, routeArchetype, eventModShift);
  const { base, total } = breakdown;
  if (!Number.isFinite(total)) return baseLabel;
  const mods = frequencyMods(breakdown, terrainType, weather, routeArchetype);
  if (mods.length === 0) return baseLabel;
  // Negative totals (fog on Sparse) never fire the roll — read them honestly as 0%.
  const shown = Math.max(0, Math.round(total * 100));
  return `${shown}% chance per hex (base ${Math.round(base * 100)}%${mods.length ? ', ' + mods.join(', ') : ''})`;
};

// Advance-button label + disabled tooltip (backlog 2026-10-26-E): a fresh tool
// mount has an EMPTY path, and `pathIndex >= path.length` is vacuously true —
// so without the empty-path branch the button falsely read "Arrived" before a
// destination was ever chosen. Hoisted to keep TravelPanel under the
// complexity cap.
const NO_DESTINATION_TITLE = 'Select a destination hex on the map to plan a route';
const advanceLabel = (path, pathIndex) => {
  if (path.length === 0) return 'Select a destination';
  return pathIndex >= path.length ? 'Arrived' : 'Advance One Hex';
};
// Disabled-button explanations (hover tooltips); undefined leaves the button
// bare when the gate is not what blocks it.
const advanceTitle = (maxed, noDestination) =>
  (maxed ? MAX_EXHAUSTION_HINT : (noDestination ? NO_DESTINATION_TITLE : undefined));
const forcedMarchTitle = (maxed) => (maxed ? FM_MAX_EXHAUSTION_TITLE : undefined);
// Camp row visibility (bug 2026-10-27-G): a null moveCostMod is the blocking
// condition itself (weatherService "extreme"). Hoisted to keep TravelPanel
// under the complexity cap; hidden while the exhausted banner is up, which
// already carries its own Camp button.
const extremeWeatherBlocked = (weather, dayExhausted) =>
  !dayExhausted && weather?.moveCostMod === null;

function TravelMaxExhaustionHint({ visible }) {
  if (!visible) return null;
  // Advance is hard-blocked while any PC sits at exhaustion 6 (useTravelManagement
  // partyHasMaxExhaustion) — without this line the button just greys out with no
  // explanation, and the exhausted banner (which needs an advance to fire) never
  // appears mid-day. Pure derived render state — no new flags, no timers.
  return (
    <div className="travel-panel-hint">
      <i className="fa-solid fa-circle-info"></i>
      <span>{MAX_EXHAUSTION_HINT}</span>
    </div>
  );
}

function TravelOwnHexHint({ visible }) {
  if (!visible) return null;
  // Own-hex dead-click hint (backlog 2026-10-26): the destination click on
  // the party's current hex is a silent no-op — guide the GM to a valid hex.
  // Pure display flag owned by HexMap (never game state).
  return (
    <div className="travel-panel-hint">
      <i className="fa-solid fa-circle-info"></i>
      <span>Select a hex away from the party to set your destination</span>
    </div>
  );
}

// Header message lane (stale-arrival gate + stale zero-budget refusal gate +
// attribution row hoisted out of TravelPanel to keep the main render under
// the complexity cap — sibling pattern to TravelOwnHexHint above).
function TravelHeaderMessage({ path, lastMessage, dailyBudget }) {
  if (!lastMessage
    || staleArrivalEcho(path, lastMessage)
    || staleZeroBudgetRefusal(dailyBudget, lastMessage)) return null;
  return <span className="travel-panel-message">{lastMessage}</span>;
}

// Proposer attribution (improve 2026-12-05 run-AY): the panel auto-opens on
// EVERY mounted board when any client arms travel mode — this line names WHO
// proposed the trip (the label half of the shared travel-started-by stamp),
// so a shared opening reads as a proposal, not a hijack.
function TravelProposedByLine({ proposedBy }) {
  if (!proposedBy) return null;
  return (
    <div className="travel-panel-hint travel-panel-proposed" role="note">
      <i className="fa-solid fa-user-pen"></i>
      <span>Travel proposed by {proposedBy}</span>
    </div>
  );
}

// Spent-day budget context (backlog 2026-10-27-M): accruedCost deliberately
// survives arrival/cancel (same-day trips share the day's pool), so a freshly
// planned trip on an already-spent day reject-flags the exhausted banner with
// no hint that the accrual belongs to an EARLIER trip. Latch the day's accrued
// cost at the moment the CURRENT trip starts — path empty→non-empty (plan
// click) or a mount that adopts a just-planned trip (pathIndex 0: no advance
// has been taken yet, so any accrued cost predates this trip) — and keep it
// for the trip's lifetime. A trip that spends the day itself latches 0 and
// the copy never claims a carry; the render-side `carriedCost <= accruedCost`
// guard below drops the claim once a camp/regen resets the day's accrual.
// Pure display state — never written to the runtime store, no timers.
const useCarriedTripCost = (path, pathIndex, accruedCost) => {
  const tripActive = (path?.length ?? 0) > 0;
  const [carriedCost, setCarriedCost] = useState(
    () => (tripActive && pathIndex === 0 ? accruedCost : 0)
  );
  const wasActiveRef = useRef(tripActive);
  useEffect(() => {
    if (tripActive === wasActiveRef.current) return;
    wasActiveRef.current = tripActive;
    setCarriedCost(tripActive ? accruedCost : 0);
  }, [tripActive, accruedCost]);
  return carriedCost;
};

function TravelBudgetContextHint({ dayExhausted, accruedCost, dailyBudget, carriedCost }) {
  if (!dayExhausted) return null;
  // Sibling of the max-exhaustion hint lane; rides the SAME banner condition
  // so the day's numbers are legible without devtools. Carried wording ONLY
  // while a non-zero carry from earlier trips is still inside today's accrual
  // (a fresh day ground down by this trip's own advances shows numbers only).
  const carried = carriedCost > 0 && carriedCost <= accruedCost;
  return (
    <div className="travel-panel-hint travel-budget-hint">
      <i className="fa-solid fa-circle-info"></i>
      <span>
        {accruedCost.toFixed(1)} / {dailyBudget} used today
        {carried ? ' — carried from earlier trips today' : ''}
      </span>
    </div>
  );
}

// The committed route's archetype for the Events-row attribution (hoisted —
// keeps the `?.` branch out of TravelPanel's render complexity; one formula,
// eventChanceBreakdown, owns the math).
const committedArchetype = (travelRoute) => (travelRoute && travelRoute.archetype) || null;

// Journey route-choice sections (travel-route-choices plan §3) — hoisted out
// of TravelPanel's render to keep it under the complexity ceiling (the
// TravelHeaderMessage/TravelProposedByLine pattern). The picker is GM-only and
// ephemeral (candidates live in HexMap's planning hook — never game state);
// the committed card reads the travel-route key and is the plan's read-only
// player view (its roll buttons stay GM-gated inside the card).
function TravelRouteSections({
    isLocalhost, routeCandidates, travelRoute,
    onCommitRoute, onRollCandidateKnowledge, onRollCommittedKnowledge,
}) {
    // The candidate list arrives from HexMap's planning hook (or not at all —
    // the pre-feature panel faces render TravelPanel without the prop); the
    // array guard lives HERE so TravelPanel's own prop face stays default-free
    // (ESLint 9 counts every defaulted parameter toward the function's
    // complexity, and TravelPanel sits at its ceiling).
    const candidates = Array.isArray(routeCandidates) ? routeCandidates : [];
    return (
        <>
            {isLocalhost && candidates.length > 0 && (
                <div className="travel-route-picker" data-testid="travel-route-picker">
                    <span className="travel-panel-label">Route choices:</span>
                    <span className="travel-route-picker-hint">
                        Pick a road — each is a different journey. Click a line or a card to commit.
                    </span>
                    {candidates.map((candidate, index) => (
                        <TravelRouteCard
                            key={candidate.id}
                            route={candidate}
                            colorIndex={index}
                            mode="picker"
                            isLocalhost={isLocalhost}
                            onCommit={onCommitRoute}
                            onRollKnowledge={(hookIndex) => {
                                if (onRollCandidateKnowledge) onRollCandidateKnowledge(candidate.id, hookIndex);
                            }}
                        />
                    ))}
                </div>
            )}
            {travelRoute && (
                <TravelRouteCard
                    route={travelRoute}
                    mode="committed"
                    isLocalhost={isLocalhost}
                    onRollKnowledge={onRollCommittedKnowledge}
                />
            )}
        </>
    );
}

// Travel-events-expansion plan §4: the GM-only Provoke Event affordance + the
// per-campaign dedupe ledger row (every origin — the ledger is shared truth).
// Hoisted out of TravelPanel's render (the TravelHeaderMessage pattern — the
// panel sits at its complexity ceiling): the Provoke button forces one event
// roll NOW (bypassing frequency, respecting the ledger), serving both GM agency
// and QA testability; the ledger row makes the no-repeat mechanic visible.
function TravelEventTools({ isLocalhost, onProvokeEvent, pendingEvent, challengeOpen, eventsUsed }) {
    const ledger = Array.isArray(eventsUsed) ? eventsUsed.length : 0;
    // The Provoke affordance is dead while an interrupt is open (the modal /
    // event dialog owns the table) — computed HERE so TravelPanel's own render
    // stays free of the logical operators (its complexity ceiling).
    const provokeDisabled = !!pendingEvent || !!challengeOpen;
    return (
        <>
            {isLocalhost && typeof onProvokeEvent === 'function' && (
                <button
                    type="button"
                    className="travel-provoke-btn"
                    data-testid="travel-provoke-event"
                    onClick={onProvokeEvent}
                    disabled={provokeDisabled}
                    title={provokeDisabled
                        ? 'Resolve the current event or challenge first'
                        : 'Force one event now — bypasses the frequency roll, respects the journey ledger'}
                >
                    <i className="fa-solid fa-bullhorn"></i> Provoke Event
                </button>
            )}
            <div
                className="travel-events-ledger"
                data-testid="travel-events-ledger"
                title="Events already seen this campaign — the wander pool never repeats them"
            >
                <i className="fa-solid fa-book"></i>
                <span>Journey ledger: {ledger} event{ledger === 1 ? '' : 's'} recorded</span>
            </div>
        </>
    );
}

function TravelPanel({
  travelPace,
  path,
  pathIndex,
  accruedCost,
  dailyBudget,
  dayExhausted,
  lastMessage,
  proposedBy = '',
  hexesRemaining,
  isTravelActive,
  pendingEvent,
  terrain,
  eventFrequency,
  showOwnHexHint,
  awaitingDestination = false,
  onNoDestinationClick,
  onChangePace,
  onAdvance,
  onCancel,
  onForceCamp,
  onForcedMarch,
  weather,
  onReRollWeather,
  onSetEventFrequency,
  horseback,
  onToggleHorseback,
  forcedMarchHours,
  partyHasMaxExhaustion,
  // Journey route choices (travel-route-choices plan §3): the GM-only picker
  // (ephemeral candidates), the committed route readout (every origin), and
  // the knowledge-roll callbacks. No parameter defaults (ESLint 9 counts them
  // toward complexity and TravelPanel sits at its ceiling) — every face below
  // is undefined-safe: TravelRouteSections array-guards the candidates, the
  // falsy faces short-circuit, and the card guards its own callbacks.
  isLocalhost,
  routeCandidates,
  travelRoute,
  onCommitRoute,
  onRollCandidateKnowledge,
  onRollCommittedKnowledge,
  // Travel-events-expansion plan: the GM-only Provoke Event affordance + the
  // dedupe ledger row + the live encounter-mod shift (Events-row attribution).
  // No defaults (the ceiling law) — TravelEventTools guards its own faces and
  // the Events row reads the shift through eventModShiftValue (undefined-safe).
  onProvokeEvent,
  eventsUsed,
  eventModShift,
  challengeOpen,
}) {
  const panelRef = useRef(null);
  // eslint-disable-next-line server-first/no-local-game-state
  const dragState = useRef(null);
  // True between a real header DRAG (panel move) and the pointerup that ends
  // it — the panel follows the cursor under it, so a moved pointer must not
  // read as a dead destination click (see handlePanelPointerUp).
  const draggedRef = useRef(false);
  const carriedCost = useCarriedTripCost(path, pathIndex, accruedCost);

  // Planning-mode chrome-click feedback (backlog 2026-11-11 JU): the panel's
  // lower-left slot overlaps the grid and absorbs destination clicks — a dead
  // click on non-control chrome while awaiting a destination routes to the
  // HexMap .travel-toast lane instead of no-op'ing silently. Interactive
  // controls (every <button>: close/pace/camp/march/horseback/frequency/
  // advance/reroll) keep their own action and stay silent; a header drag is a
  // panel move, not a click; traveling/paused (awaitingDestination false)
  // stays silent. pointerup (not click) because the header's pointerdown
  // preventDefault governs the drag gesture. Pure display — no game state.
  const handlePanelPointerUp = (e) => {
    if (draggedRef.current) return;
    if (e.button !== 0) return;
    if (!awaitingDestination || e.target.closest('button')) return;
    if (onNoDestinationClick) onNoDestinationClick();
  };

  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    draggedRef.current = false;
    const panel = panelRef.current;
    if (!panel) return;
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft: panel.offsetLeft,
      origTop: panel.offsetTop,
    };
    panel.style.cursor = 'grabbing';

    const handleMove = (ev) => {
      if (!dragState.current) return;
      const dx = ev.clientX - dragState.current.startX;
      const dy = ev.clientY - dragState.current.startY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) draggedRef.current = true;
      panel.style.left = `${dragState.current.origLeft + dx}px`;
      panel.style.top = `${dragState.current.origTop + dy}px`;
      panel.style.bottom = 'auto';
      panel.style.transform = 'none';
    };

    const handleUp = () => {
      dragState.current = null;
      // Cleared only AFTER the panel's own pointerup handler has read it
      // (document listeners run after the React root's bubble phase).
      draggedRef.current = false;
      if (panel) panel.style.cursor = '';
      document.removeEventListener('pointermove', handleMove);
      document.removeEventListener('pointerup', handleUp);
    };

    document.addEventListener('pointermove', handleMove);
    document.addEventListener('pointerup', handleUp);
  };

  if (!isTravelActive) return null;

  const budgetPct = dailyBudget > 0 ? Math.min(100, (accruedCost / dailyBudget) * 100) : 0;
  const budgetRemaining = Math.max(0, dailyBudget - accruedCost);

  const advanceDisabled = dayExhausted || pathIndex >= path.length || !!pendingEvent || partyHasMaxExhaustion;
  const travelBlocked = extremeWeatherBlocked(weather, dayExhausted);

  // Path points are {col,row} OFFSET bytes (travel-path since d271f4cd3) — the
  // lookup must ride the same keys as every other travel-lane consumer
  // (budget accrual, A*, log stamping); the 'plains' fallback matches the doc's
  // own DEFAULT_TERRAIN rendering default for genuinely unknown entries
  // (bug-travel-panel-next-hex-time-always-plains: an axial .q/.r key here was
  // all-undefined and made this stat lie with the plains time on every terrain).
  const currentHex = path[pathIndex];
  const currentTerrain = currentHex ? terrain[hexKey(currentHex.col, currentHex.row)] || 'plains' : null;
  const currentTravelTime = currentTerrain ? getHexTravelTime(currentTerrain, travelPace, horseback) : null;
  const activeFrequency = lookupFrequency(eventFrequency);

  return (
    <div className="travel-panel" ref={panelRef} onPointerUp={handlePanelPointerUp}>
      <div className="travel-panel-header" onPointerDown={handleHeaderPointerDown}>
        <span className="travel-panel-title">
          <i className="fa-solid fa-route"></i> Travel Mode
        </span>
        <TravelHeaderMessage path={path} lastMessage={lastMessage} dailyBudget={dailyBudget} />
        {/* Travel narration control (travel-narration plan §4): the SAME shared
            component the initiative tracker renders — one global mode, one place
            to set it (the plan's recommended ruling), same Kokoro voice prefs,
            same per-client persistence. Travel speech survives view switches
            because the audio lane lives above the outlet (NarrationProvider). */}
        <NarrationControl scope='travel' />
        <button className="travel-panel-close" onClick={onCancel} title="Cancel travel">
          <i className="fa-solid fa-xmark"></i>
        </button>
      </div>

      <TravelProposedByLine proposedBy={proposedBy} />

      <TravelRouteSections
        isLocalhost={isLocalhost}
        routeCandidates={routeCandidates}
        travelRoute={travelRoute}
        onCommitRoute={onCommitRoute}
        onRollCandidateKnowledge={onRollCandidateKnowledge}
        onRollCommittedKnowledge={onRollCommittedKnowledge}
      />

      <TravelMaxExhaustionHint visible={partyHasMaxExhaustion} />
      <TravelOwnHexHint visible={showOwnHexHint} />

      <TravelExhaustedBanner
        exhausted={dayExhausted}
        partyHasMaxExhaustion={partyHasMaxExhaustion}
        onForceCamp={onForceCamp}
        onForcedMarch={onForcedMarch}
      />

      <TravelBudgetContextHint
        dayExhausted={dayExhausted}
        accruedCost={accruedCost}
        dailyBudget={dailyBudget}
        carriedCost={carriedCost}
      />

      <TravelExtremeWeatherBanner
        weather={weather}
        travelBlocked={travelBlocked}
        onForceCamp={onForceCamp}
      />

      <TravelForcedMarchStatus
        forcedMarchHours={forcedMarchHours}
        dailyBudget={dailyBudget}
      />

      {/* Weather section */}
      <TravelWeatherSection weather={weather} onReRollWeather={onReRollWeather} />

      <div className="travel-panel-frequency">
        <span className="travel-panel-label">Events:</span>
        <span className="travel-frequency-active">{activeFrequency.label}</span>
        <span className="travel-frequency-desc">{activeFrequencyChance(eventFrequency, currentTerrain, weather, committedArchetype(travelRoute), eventModShiftValue(eventModShift))}</span>
        <div className="travel-frequency-buttons">
          {Object.entries(EVENT_FREQUENCIES).map(([key, f]) => (
            <button
              key={key}
              className={`travel-frequency-btn ${eventFrequency === key ? 'active' : ''}`}
              onClick={() => onSetEventFrequency(key)}
              title={`${f.label}: ${frequencyChance(f)}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <TravelEventTools
          isLocalhost={isLocalhost}
          onProvokeEvent={onProvokeEvent}
          pendingEvent={pendingEvent}
          challengeOpen={challengeOpen}
          eventsUsed={eventsUsed}
        />
      </div>

      <div className="travel-panel-pace">
        <span className="travel-panel-label">Pace:</span>
        <div className="travel-pace-buttons">
          {TRAVEL_PACES.map(pace => (
            <button
              key={pace.id}
              className={`travel-pace-btn ${travelPace === pace.id ? 'active' : ''}`}
              onClick={() => onChangePace(pace.id)}
              title={pace.description}
            >
              {pace.name}
            </button>
          ))}
        </div>
      </div>

      <div className="travel-panel-horseback">
        <span className="travel-panel-label">Mount:</span>
        <button
          className={`travel-horseback-btn ${horseback ? 'active' : ''}`}
          onClick={onToggleHorseback}
          title={horseback ? 'Riding horses — double travel speed' : 'Not riding — normal travel speed'}
        >
          <i className="fa-solid fa-horse"></i>
          {horseback ? 'Horseback' : 'Walking'}
        </button>
      </div>

      <div className="travel-panel-stats">
        <div className="travel-stat">
          <span className="travel-stat-label">Remaining</span>
          <span className="travel-stat-value">{hexesRemaining} hexes</span>
        </div>
        {currentTravelTime !== null && (
          <div className="travel-stat">
            <span className="travel-stat-label">Next hex</span>
            <span className="travel-stat-value">{formatTravelTime(currentTravelTime)}</span>
          </div>
        )}
        <div className="travel-stat">
          <span className="travel-stat-label">Budget</span>
          <span className="travel-stat-value">{budgetRemaining.toFixed(1)} left</span>
        </div>
      </div>

      <div className="travel-panel-budget-bar">
        <div className="travel-budget-fill" style={{ width: `${budgetPct}%` }}></div>
        <span className="travel-budget-text">{accruedCost.toFixed(1)} / {dailyBudget}</span>
      </div>

      <div className="travel-panel-controls">
        <button
          className="travel-btn-advance"
          onClick={onAdvance}
          disabled={advanceDisabled}
          title={advanceTitle(partyHasMaxExhaustion, path.length === 0)}
        >
          <i className="fa-solid fa-person-walking"></i>
          {advanceLabel(path, pathIndex)}
        </button>
        <button className="travel-btn-cancel" onClick={onCancel}>
          <i className="fa-solid fa-ban"></i>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default TravelPanel;
