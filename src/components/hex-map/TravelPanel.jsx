import { useEffect, useRef, useState } from 'react';
import { TRAVEL_PACES, formatTravelTime, formatMoveCost, getHexTravelTime } from '../../services/campaign/travelService.js';
import { EVENT_FREQUENCIES, eventChanceBreakdown } from '../../services/campaign/randomEventService.js';
import { pressureDieSize, pressureFaceCount } from '../../services/campaign/travelPressureService.js';
import { eventModShiftValue } from '../../services/campaign/travelEventPool.js';
import { FM_ZERO_BUDGET_MESSAGE } from '../../services/maps/travelSession.js';
import { hexKey, offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import NarrationControl from '../initiative/NarrationControl.jsx';
import TravelRouteCard from './TravelRouteCard.jsx';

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
const staleZeroBudgetRefusal = (dailyBudget, lastMessage) => {
  if (lastMessage !== FM_ZERO_BUDGET_MESSAGE) return false;
  return typeof dailyBudget === 'number' && dailyBudget > 0;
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
// travel-lastMessage uses in useTravelManagement (stepToHex cost-null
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
  return (
    <div className="travel-panel-exhaustion">
      <span className="travel-exhaustion-label">
        <i className="fa-solid fa-heart-pulse"></i> Forced March
      </span>
      <span className="travel-exhaustion-value">{forcedMarchHours} / 6 stacks</span>
      <span className="travel-exhaustion-budget">
        <i className="fa-solid fa-hourglass-half"></i> Daily budget: {dailyBudget} hex{dailyBudget === 1 ? '' : 'es'}
      </span>
    </div>
  );
}

function TravelWeatherSection({ weather, isLocalhost, onReRollWeather }) {
  if (!weather) return null;
  return (
    <div className="travel-panel-weather">
      <span className="travel-panel-label">Weather:</span>
      <span className="travel-weather-icon">
        <i className={`fa-solid fa-${weather.icon}`}></i>
      </span>
      <span className="travel-weather-label">{weather.label}</span>
      <span className="travel-weather-desc">{weather.description}</span>
      {/* R13 (owner 2026-12-27): a MANUAL weather re-roll is a GM narration
          adjustment (camp already re-rolls the weather openly at the shared
          seam) — a player clicking it would change the shared environment on
          a whim. The weather READOUT itself stays every-origin. */}
      {isLocalhost && (
        <button className="travel-weather-reroll" onClick={onReRollWeather} title="Re-roll weather">
          <i className="fa-solid fa-dice"></i>
        </button>
      )}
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
// R6 (hex-crawl-travel-rework): the BASE leg is now the pressure die — the
// frequency picks the die, the quiet-hex counter climbs it one face at a time
// ((quiet+1)/dieSize). The row shows every leg including the pressure leg in
// real-dice form (owner: real dice only) — the base face RISES with the
// counter (bug-travel-events-row-pressure-leg-never-rises: a hardcoded
// "1-in-N" left the climbed leg unattributed under a total that already
// included it). The chip tooltips deliberately name each die's OPENING face
// (the frequency is stable; the counter belongs to the ACTIVE frequency's die,
// so a tooltip for any die speaks only that die's first face).
const pressureDieCopy = (key, pressureCounter) => {
  const die = pressureDieSize(key);
  if (!die) return 'no rolls';
  const face = pressureFaceCount(pressureCounter, key);
  return `${face}-in-${die} climbing (d${die})`;
};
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
const activeFrequencyChance = (opts) => {
  // Options object (the max-params law): the roll-side breakdown's display
  // twin. No parameter defaults (TravelPanel sits at its complexity ceiling) —
  // every face below is undefined-safe: eventChanceBreakdown coerces a missing
  // routeArchetype/modShift/counter to its own zeros, and the guards short-
  // circuit the undetermined/poisoned lanes.
  const { frequencyKey, terrainType, weather, routeArchetype, eventModShift, pressureCounter } = opts;
  // The fallback face is the LIVE Events row's base leg — it climbs with the
  // counter exactly like the attributed form below (pressureDieCopy's
  // counter-less call sites — the chip tooltips — keep the opening face).
  const dieCopy = pressureDieCopy(frequencyKey, pressureCounter);
  if (!terrainType) return dieCopy;
  const breakdown = eventChanceBreakdown(terrainType, weather, frequencyKey, {
    routeArchetype,
    eventModShift,
    pressureQuietHexes: pressureCounter,
  });
  const { total } = breakdown;
  if (!Number.isFinite(total)) return dieCopy;
  const mods = frequencyMods(breakdown, terrainType, weather, routeArchetype);
  if (mods.length === 0) return dieCopy;
  // Negative totals (fog on Sparse) never fire the roll — read them honestly as 0%.
  const shown = Math.max(0, Math.round(total * 100));
  const die = pressureDieSize(frequencyKey);
  // The base face climbs with the counter — the SAME integer the rolled
  // pressure leg rides (pressureFaceCount is pressureBaseChance's numerator),
  // so the shown legs sum to the shown total (bug-travel-events-row-pressure-
  // leg-never-rises: the attributed form must rise or the pressure leg is
  // attributed to NOTHING under a total that already includes it).
  const face = pressureFaceCount(pressureCounter, frequencyKey);
  return `${shown}% chance per hex (${face}-in-${die} climbing, ${mods.join(', ')})`;
};

// Step-hint copy (owner ruling R1, hex-crawl-travel-rework): the manual-travel
// lane replaced the destination+Advance flow — the GM clicks a hex ADJACENT to
// the party to step. The hint names the gesture; when the GM hovers an adjacent
// hex the row previews that step's terrain + pace time (the old "Next hex"
// stat's information, now pointing at the hex the GM is actually eyeing).
const STEP_HINT = 'Click a hex adjacent to the party to step';
const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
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
  // Own-hex dead-click hint (backlog 2026-10-26): clicking the party's CURRENT
  // hex (e.g. stale coords after the party moved) is a deliberate no-op —
  // guide the GM to the step gesture. Pure display flag owned by HexMap
  // (never game state).
  return (
    <div className="travel-panel-hint">
      <i className="fa-solid fa-circle-info"></i>
      <span>The party is already on this hex — click an adjacent hex to step</span>
    </div>
  );
}

// Header message lane (stale zero-budget refusal gate + attribution row
// hoisted out of TravelPanel to keep the main render under the complexity cap
// — sibling pattern to TravelOwnHexHint above). The stale-arrival gate is GONE
// with the arrival seam (owner ruling 2026-12-27: travel ends by closing the
// panel; no arrival prose is ever produced).
function TravelHeaderMessage({ lastMessage, dailyBudget }) {
  if (!lastMessage || staleZeroBudgetRefusal(dailyBudget, lastMessage)) return null;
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
// survives trip exits (owner ruling 2026-12-27: same-day trips share the day's
// pool — close/reopen shows the spent budget), so a freshly armed trip on an
// already-spent day reject-flags the exhausted banner with no hint that the
// accrual belongs to an EARLIER trip. Latch the day's accrued cost at the
// moment travel goes ACTIVE (the arm press) and keep it for the trip's
// lifetime; a re-arm the same day re-latches (the carry claim is exactly the
// reopen scenario). A trip that spends the day itself latches 0 and the copy
// never claims a carry; the render-side `carriedCost <= accruedCost` guard
// below drops the claim once a camp/regen resets the day's accrual. Pure
// display state — never written to the runtime store, no timers.
const useCarriedTripCost = (isTravelActive, accruedCost) => {
  const [carriedCost, setCarriedCost] = useState(
    () => (isTravelActive ? accruedCost : 0)
  );
  const wasActiveRef = useRef(isTravelActive);
  useEffect(() => {
    if (isTravelActive === wasActiveRef.current) return;
    wasActiveRef.current = isTravelActive;
    setCarriedCost(isTravelActive ? accruedCost : 0);
  }, [isTravelActive, accruedCost]);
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

// Terrain lookup + adjacency helpers (the ceiling law — every branch these own
// lives OUTSIDE TravelPanel's render). The 'plains' fallback matches the doc's
// own DEFAULT_TERRAIN rendering default for genuinely unknown entries
// (bug-travel-panel-next-hex-time-always-plains).
const terrainIdAt = (terrain, hex) => (hex ? terrain[hexKey(hex.col, hex.row)] || 'plains' : null);
const isAdjacentTo = (pos, hex) => Boolean(pos && hex)
  && offsetNeighbors(pos.col, pos.row).some(nb => nb.col === hex.col && nb.row === hex.row);

// Transport row (owner rulings R1/R4/R10): a TERRAIN-CONTEXTUAL segmented
// pair — "you cannot be on land and on water at the same time", so the row
// reads the party's CURRENT hex terrain and swaps its two buttons'
// labels/meanings by context: land [Walking | Horseback], water [Swimming |
// Boat]. The invalid-context option is NEVER rendered (no boat button on
// land, no horse button in water). Exactly one button is lit — the active
// mode. The booleans are SET (not flipped) by the lit-target semantics; the
// mutual-exclusion invariant lives at the step seam (useTravelManagement),
// not here. Hoisted out of TravelPanel's render (the complexity ceiling).
function TravelTransportRow({ currentTerrain, horseback, onSetHorseback, boat, onSetBoat }) {
  const onWater = currentTerrain === 'water';
  return (
    <div className="travel-panel-horseback">
      <span className="travel-panel-label">Transport:</span>
      {onWater ? (
        <>
          <button
            className={`travel-horseback-btn ${boat ? '' : 'active'}`}
            onClick={() => onSetBoat(false)}
            title="In the water on foot — water hexes cost 4× (wading/swimming)"
          >
            <i className="fa-solid fa-person-swimming"></i>
            Swimming
          </button>
          {/* Boat toggle (owner ruling R4, hex-crawl-travel-rework): aboard a
              vessel, water hexes cost the flat road/bridge rate. */}
          <button
            className={`travel-horseback-btn travel-boat-btn ${boat ? 'active' : ''}`}
            onClick={() => onSetBoat(true)}
            title="Aboard a vessel — water travel at road cost"
          >
            <i className="fa-solid fa-ship"></i>
            Boat
          </button>
        </>
      ) : (
        <>
          <button
            className={`travel-horseback-btn ${horseback ? '' : 'active'}`}
            onClick={() => onSetHorseback(false)}
            title="Not riding — normal travel speed"
          >
            <i className="fa-solid fa-horse"></i>
            Walking
          </button>
          <button
            className={`travel-horseback-btn ${horseback ? 'active' : ''}`}
            onClick={() => onSetHorseback(true)}
            title="Riding horses — double travel speed"
          >
            <i className="fa-solid fa-horse"></i>
            Horseback
          </button>
        </>
      )}
    </div>
  );
}

// Rations row (owner ruling R8, hex-crawl-travel-rework Phase 4 — REVISED
// same day: the GM never sets the pool; it CONSOLIDATES the players' bags on
// the first arm and drains at camp). Read-only for every origin: the pool +
// the days-remaining readout + the two warning faces (≤3 days "very low", 0
// "out of rations" — the camp seam enforces the forage challenge at zero).
// Hoisted out of TravelPanel's render (the complexity ceiling).
function TravelRationsRow({ partyRations, partySize }) {
  // Undefined-safe face (the ceiling law's pattern): the pre-feature panel
  // faces render without the rations props — the pool reads as 0 then, and the
  // days faces stay honest-absent (partySize unknown).
  const rations = Number.isFinite(partyRations) ? partyRations : 0;
  const daysLeft = partySize > 0 ? Math.floor(rations / partySize) : null;
  return (
    <div className="travel-panel-rations">
      <span className="travel-panel-label">Rations:</span>
      <span className="travel-ration-value">{rations}</span>
      {daysLeft !== null && (
        <span className="travel-ration-days">
          {daysLeft} day{daysLeft === 1 ? '' : 's'} left
        </span>
      )}
      {daysLeft !== null && daysLeft === 0 && (
        <span className="travel-ration-banner">Out of rations — the next camp enforces a forage challenge.</span>
      )}
      {daysLeft !== null && daysLeft > 0 && daysLeft <= 3 && (
        <span className="travel-ration-banner travel-ration-low">Very low rations — {daysLeft} day{daysLeft === 1 ? '' : 's'} left.</span>
      )}
    </div>
  );
}

// The step-hint row (owner ruling R1): names the manual-step gesture; when the
// GM hovers an ADJACENT hex it previews that step's terrain + cost + pace time
// — the old "Next hex" stat's information, re-pointed at the hex being eyed.
// The COST leg rides the hook's stepPreview read seam (owner ruling R11 — the
// panel never re-derives economics; null = the seam refused, and the row shows
// only what is known). An over-budget hover raises the loud warning: the
// preview INFORMS, the click still refuses honestly (R11) — and the warning
// matters most to the players who declare the step (R12): camp vs push is
// their conscious call.
function TravelStepHint({ hoveredAdjacent, hoveredTerrain, hoveredTravelTime, stepPreview, hoveredHex }) {
  const hoveredStep = stepPreview && hoveredAdjacent ? stepPreview(hoveredHex) : null;
  const costLeg = hoveredStep ? `cost ${formatMoveCost(hoveredStep.cost)} · ` : '';
  const preview = hoveredAdjacent && hoveredTravelTime !== null
    ? `Step to ${capitalize(hoveredTerrain)} — ${costLeg}${formatTravelTime(hoveredTravelTime)}`
    : STEP_HINT;
  return (
    <>
      <div className="travel-panel-hint">
        <i className="fa-solid fa-shoe-prints"></i>
        <span>{preview}</span>
      </div>
      {hoveredStep?.exceeds && (
        <div className="travel-step-hint-exceeds">
          <i className="fa-solid fa-triangle-exclamation"></i>
          <span>Exceeds the day's remaining budget — camp or forced march instead?</span>
        </div>
      )}
    </>
  );
}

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
                        Pick a road — each is a different journey. Commit one to guide the march; the party still steps hex by hex.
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
  currentPosition,
  accruedCost,
  dailyBudget,
  dayExhausted,
  lastMessage,
  proposedBy = '',
  isTravelActive,
  pendingEvent,
  terrain,
  eventFrequency,
  showOwnHexHint,
  hoveredHex,
  onChangePace,
  onCancel,
  onForceCamp,
  onForcedMarch,
  weather,
  onReRollWeather,
  onSetEventFrequency,
  horseback,
  onSetHorseback,
  boat,
  onSetBoat,
  // R11 pre-commit read seam (owner 2026-12-27): the hook's stepPreview —
  // the hover row's cost leg + exceeds warning. No default (the ceiling law):
  // undefined-safe — TravelStepHint short-circuits to the terrain+time face.
  stepPreview,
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
  // R6 (hex-crawl-travel-rework): the quiet-hex pressure counter — the Events
  // row's base leg climbs (quiet+1)/dieSize from it (the roll reads the SAME
  // breakdown, so display and roll cannot diverge).
  pressureCounter,
  // R8 (hex-crawl-travel-rework Phase 4): the rations pool + the party size
  // its days-remaining readout divides by (0 = unknown — the faces stay
  // honest-absent). READ-ONLY for every origin (owner: the GM never sets the
  // pool — it consolidates the players' bags on the first arm).
  partyRations,
  partySize,
}) {
  const panelRef = useRef(null);
  // eslint-disable-next-line server-first/no-local-game-state
  const dragState = useRef(null);
  const carriedCost = useCarriedTripCost(isTravelActive, accruedCost);

  const handleHeaderPointerDown = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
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
      panel.style.left = `${dragState.current.origLeft + dx}px`;
      panel.style.top = `${dragState.current.origTop + dy}px`;
      panel.style.bottom = 'auto';
      panel.style.transform = 'none';
    };

    const handleUp = () => {
      dragState.current = null;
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

  const travelBlocked = extremeWeatherBlocked(weather, dayExhausted);

  // The party's hex IS the position (owner ruling R1: no path). The Events
  // row's terrain attribution + the "Here" stat read the SAME lookup helper as
  // the hover preview (terrainIdAt — one formula, no drift).
  const currentHex = currentPosition;
  const currentTerrain = terrainIdAt(terrain, currentHex);
  const activeFrequency = lookupFrequency(eventFrequency);

  // Hover step preview (the old "Next hex" stat's information, re-pointed):
  // hovering an ADJACENT hex previews that step's terrain + pace time — the
  // GM reads the cost of the step they are about to click.
  const hoveredAdjacent = isAdjacentTo(currentHex, hoveredHex);
  const hoveredTerrain = hoveredAdjacent ? terrainIdAt(terrain, hoveredHex) : null;
  const hoveredTravelTime = hoveredTerrain ? getHexTravelTime(hoveredTerrain, travelPace, horseback, boat) : null;

  return (
    <div className="travel-panel" ref={panelRef}>
      <div className="travel-panel-header" onPointerDown={handleHeaderPointerDown}>
        <span className="travel-panel-title">
          <i className="fa-solid fa-route"></i> Travel Mode
        </span>
        <TravelHeaderMessage lastMessage={lastMessage} dailyBudget={dailyBudget} />
        {/* Travel narration control (travel-narration plan §4): the SAME shared
            component the initiative tracker renders — one global mode, one place
            to set it (the plan's recommended ruling), same Kokoro voice prefs,
            same per-client persistence. Travel speech survives view switches
            because the audio lane lives above the outlet (NarrationProvider). */}
        <NarrationControl scope='travel' />
        <button className="travel-panel-close" onClick={onCancel} title="End travel">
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
      <TravelWeatherSection weather={weather} isLocalhost={isLocalhost} onReRollWeather={onReRollWeather} />

      <div className="travel-panel-frequency">
        <span className="travel-panel-label">Events:</span>
        <span className="travel-frequency-active">{activeFrequency.label}</span>
        <span className="travel-frequency-desc">{activeFrequencyChance({
          frequencyKey: eventFrequency,
          terrainType: currentTerrain,
          weather,
          routeArchetype: committedArchetype(travelRoute),
          eventModShift: eventModShiftValue(eventModShift),
          pressureCounter,
        })}</span>
        {/* R13 (owner 2026-12-27): the frequency die is a GM pacing CONTROL —
            the chips are GM-only. The CONSEQUENCE row above (effective chance
            + attribution) and the journey ledger stay every-origin: the odds
            are derivable from shared environmental facts, and this codebase's
            law is that display and roll never diverge. */}
        {isLocalhost && (
          <div className="travel-frequency-buttons">
            {Object.entries(EVENT_FREQUENCIES).map(([key, f]) => (
              <button
                key={key}
                className={`travel-frequency-btn ${eventFrequency === key ? 'active' : ''}`}
                onClick={() => onSetEventFrequency(key)}
                title={`${f.label}: ${pressureDieCopy(key)}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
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

      <TravelTransportRow
        currentTerrain={currentTerrain}
        horseback={horseback}
        onSetHorseback={onSetHorseback}
        boat={boat}
        onSetBoat={onSetBoat}
      />

      <TravelRationsRow
        partyRations={partyRations}
        partySize={partySize}
      />

      <div className="travel-panel-stats">
        {currentTerrain && (
          <div className="travel-stat">
            <span className="travel-stat-label">Here</span>
            <span className="travel-stat-value">{capitalize(currentTerrain)}</span>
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

      <TravelStepHint
        hoveredAdjacent={hoveredAdjacent}
        hoveredTerrain={hoveredTerrain}
        hoveredTravelTime={hoveredTravelTime}
        stepPreview={stepPreview}
        hoveredHex={hoveredHex}
      />

      <div className="travel-panel-controls">
        <button className="travel-btn-cancel" onClick={onCancel}>
          <i className="fa-solid fa-flag"></i>
          End Travel
        </button>
      </div>
    </div>
  );
}

export default TravelPanel;
