import { useCallback, useEffect, useRef } from 'react';
import { isEqual } from 'lodash';
import { useSyncedState } from '../runtime/useSyncedState.js';
import {
  calculatePath,
  getDailyHexBudget,
  getHexMoveCostWithRoad,
  HORSEBACK_SPEED_MULTIPLIER,
  TRAVEL_PACES,
  EXHAUSTION_LEVELS,
  applyExhaustionSpeedPenaltyToBudget,
} from '../../services/campaign/travelService.js';
import { generateEncounterSuggestions } from '../../services/encounters/encounterGenerator.js';
import { buildCombatEventProse } from '../../services/campaign/travelEventProse.js';
import { getRuntimeValue, setRuntimeValue, hasRuntimeValue, setRuntimeObject, getStore } from '../runtime/useRuntimeState.js';
import { offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { hasSelfRestoration } from '../../services/combat/automation/automationService.js';
import { setSessionPhase, readSessionPhase } from '../../services/combat/sessionService.js';
import { rollD20 } from '../../services/dice/diceRoller.js';
import { TRIP_OWNER_KEY, tripOwnerStamp, tripStampLabel, releaseTripOwner, TRIP_ARRIVAL_MESSAGE, FM_ZERO_BUDGET_MESSAGE } from '../../services/maps/travelSession.js';
import useTravelChallengeLanes, {
  TRAVEL_ACTIVE_CHALLENGE_KEY,
  TRAVEL_EVENT_MOD_SHIFT_KEY,
} from './useTravelChallengeLanes.js';

const MODES = {
  INACTIVE: 'inactive',
  PLANNING: 'planning',
  TRAVELING: 'traveling',
  PAUSED: 'paused',
};

const TERRAIN_TO_ENVIRONMENT = {
  plains: ['grassland', 'desert'],
  forest: ['forest'],
  hills: ['hills', 'grassland'],
  mountains: ['mountain'],
  desert: ['desert'],
  swamp: ['swamp'],
  tundra: ['arctic'],
  beach: ['coastal'],
};

const lazyDailyBudget = () => getDailyHexBudget('normal');

// Map-file write-back snapshot (improve 2026-10-26-D). null = "no trip" —
// the pristine/cancelled/idle shape, kept byte-identical to the null the
// loader lanes seed so a quiet open never dirties the document. Everything
// else (planning, traveling, paused) publishes in full so buildTravelInit
// can resume from the file exactly as from change-data. BOTH trip exits
// clear the completed-trip keys (COMPLETED_TRIP_KEYS below — arrival since
// improve 2026-10-26-D, cancel since the run-AZ quiet-cancel exit), so the
// post-exit snapshot falls through to null and the map file sheds the
// finished trip too (improve 2026-10-26-D arrival-stale-destination).
const COMPLETED_TRIP_KEYS = ['travel-destination', 'travel-path', 'travel-pathIndex'];

// Route-identity key (travel-route-choices plan): the committed route rides
// the trip's lifetime in change-data and clears with the trip on BOTH exits.
// It is retired PROBE-FIRST on both exits (not in the unconditional trio):
// a journeyChoices-off trip never wrote it, and an unconditional DELETE would
// honestly 404 on every arrival (changedata honesty law 2026-10-30-AO) — the
// probe keeps the arrival census byte-identical for trips without a route.
const TRIP_ROUTE_KEY = 'travel-route';

// Keys retired PROBE-FIRST on both trip exits (value-aware, the route key's
// law): DELETE only when the store carries a LIVE (non-null) value — a parked
// null (a resolved challenge, a consumed shift, a plain commit's route retire)
// never re-mints a DELETE (changedata honesty law 2026-10-30-AO). The challenge
// keys live in useTravelChallengeLanes (its subsystem's keys); the dedupe
// ledger (travel-eventsUsed) is EXCLUDED — it is the per-campaign record and
// survives trips (see the lanes hook's declaration).
const PROBE_FIRST_KEYS = [
  TRIP_ROUTE_KEY, TRAVEL_ACTIVE_CHALLENGE_KEY, TRAVEL_EVENT_MOD_SHIFT_KEY,
];

// Max-exhaustion message lane (backlog 2026-10-26-C / 2026-10-30-AN). The
// forcedMarch() refusal wording agrees with the panel's FM_MAX_EXHAUSTION_TITLE
// tooltip and hint lane. While any PC sits at exhaustion 6 the FM button is
// natively disabled, so the last successful march's header copy ("Forced
// march — 1 exhaustion added…") invites an impossible verb and overstates
// (no further march can add what it advertises) — the display gate below
// swaps it for this honest refusal wording until the party rests below max.
const FM_MAX_EXHAUSTION_MESSAGE = 'Cannot forced march — a party member has reached maximum exhaustion.';
// Zero-budget refusal (bug-forced-march-budget-dedupe-zero-penalty): the 5/6
// penalty can only shrink a POSITIVE budget — at 0 the write would collide
// with the stored byte, dedupe, and the press would tax the whole party for
// zero extra walking behind a lying "reduced to N%" panel. Refuse instead
// (same refusal shape as the max-exhaustion gate above). The copy lives in
// travelSession.js — the panel's stale-refusal row gate reads the SAME byte
// (FM_ZERO_BUDGET_MESSAGE imported above; arrival-copy precedent).
const FM_SUCCESS_COPY_PREFIX = 'Forced march — 1 exhaustion added';

const buildPublishSnapshot = (s) => {
  if (s.travelMode === MODES.INACTIVE && !s.destination && (!s.path || s.path.length === 0)) {
    return null;
  }
  // dailyBudget is the hook's SYNCED value — resolveInitialTravelState parks
  // the lazy getter there while no value exists, so resolve it before the
  // snapshot reaches JSON (a function byte would break the round-trip).
  const budget = typeof s.dailyBudget === 'function' ? s.dailyBudget() : s.dailyBudget;
  return {
    travelMode: s.travelMode,
    travelPace: s.travelPace,
    destination: s.destination,
    path: s.path,
    pathIndex: s.pathIndex,
    accruedCost: s.accruedCost,
    dailyBudget: budget,
    dayExhausted: s.dayExhausted,
    forcedMarchHours: s.forcedMarchHours,
  };
};

const resolveInitialTravelState = (initialTravelState) => {
  const init = initialTravelState || {};
  return {
    travelMode: init.travelMode || MODES.INACTIVE,
    travelPace: init.travelPace || 'normal',
    destination: init.destination || null,
    path: init.path || [],
    pathIndex: init.pathIndex || 0,
    accruedCost: typeof init.accruedCost === 'number' ? init.accruedCost : 0,
    dailyBudget: typeof init.dailyBudget === 'number' ? init.dailyBudget : lazyDailyBudget,
    dayExhausted: !!init.dayExhausted,
    forcedMarchHours: typeof init.forcedMarchHours === 'number' ? init.forcedMarchHours : 0,
  };
};

// L5 §10.1 session orchestration: the single phase seam every travel-mode
// transition flows through. TRAVELING engages the travel phase, INACTIVE
// returns to exploration (planning/paused keep the current phase — nothing
// moves yet). Action-driven, never wall-clock (AGENTS.md No Game Timers).
// Extracted from the setter wrapper (improve 2026-12-05 run-AZ backlog) and
// hoisted to module scope because BOTH mode exits must pay the same law:
// the per-key setter lane AND the quiet Cancel exit that writes travel-mode
// through the batch bucket lane, never the per-key setter.
function syncSessionPhaseForMode(campaignName, mode) {
  if (mode === MODES.TRAVELING) {
    setSessionPhase({ campaignName, phase: 'travel', changedBy: 'travel management', reason: 'travel started' }).catch((e) => { console.error('[useTravelManagement] session phase travel failed:', e); });
  } else if (mode === MODES.INACTIVE) {
    // L5 §10.1 phase ownership: travel returns the table to exploration ONLY
    // while it owns the phase. An `encounter` phase armed by another engine
    // action must survive — accepting a travel combat event with
    // enforcement.autoEncounters on spawns its battle map, and opening that
    // map transiently remounts HexMap, whose tool-sync cancelTravel lands
    // here AFTER the auto-encounter wrote `encounter` (a blind write here
    // clobbered it while monsters sat on the tracker). Initiative's Clear
    // (createCreatureHandlers.handleClear) is the owner of
    // encounter → exploration.
    if (readSessionPhase(campaignName) === 'travel') {
      setSessionPhase({ campaignName, phase: 'exploration', changedBy: 'travel management', reason: 'travel ended' }).catch((e) => { console.error('[useTravelManagement] session phase exploration failed:', e); });
    }
  }
}

// Trip-route key retirement (arrival's proven lane since improve
// 2026-10-26-D, shared by BOTH trip exits since the run-AZ quiet-cancel
// backlog): destination/path/pathIndex describe a trip that is over —
// retaining them left the post-exit bucket self-contradictory
// (travel-mode:inactive next to a live destination, backlog 2026-10-26-D),
// and null-POSTing them only leaves `key: null` ghosts (that was the old
// Cancel face). They are REMOVED from change-data via the per-key DELETE
// lane (same as savePromptService). The local store parks on idle bytes
// with skipSync=true: the DELETEs are the only server writes for these
// keys, so there is no same-tick POST→DELETE ordering hazard, and null/[]
// (vs the mount-time defaults a bare store.delete would expose) keeps the
// publisher's snapshot null even after a reload-resumed trip arrives.
// `presentOnly` is Cancel's arm-only exit: a trip that never committed a
// plan holds no route keys, and the server honestly 404s DELETEs for absent
// keys (changedata honesty fix 2026-10-30-AO) — loud but correct noise for
// an exit with nothing to remove, so Cancel probes the mirrored store and
// deletes only keys it actually carries. Arrival always follows a committed
// route, so it keeps the original unconditional trio. The PROBE-FIRST keys
// (route identity, the open challenge, the event-mod shift) retire VALUE-aware
// on BOTH exits: a trip that never wrote them (or parked a null) would honestly
// 404 an unconditional DELETE. The refs arrive as parameters (the hook's own
// pathRef/pathIndexRef) so this lane stays a module function, not a hook-body
// statement.
function removeCompletedTripKeys(campaignName, pathRef, pathIndexRef, presentOnly) {
  // NEVER mutate COMPLETED_TRIP_KEYS: the non-presentOnly arm used to take the
  // constant BY REFERENCE and `.push(TRIP_ROUTE_KEY)` permanently appended the
  // route key to the module constant — the NEXT exit's filter then carried it
  // too and the probe pushed it a second time (double DELETE). Both arms now
  // build a fresh array.
  const carried = presentOnly
    ? COMPLETED_TRIP_KEYS.filter((key) => hasRuntimeValue('campaign', key))
    : [...COMPLETED_TRIP_KEYS];
  // VALUE-aware probe-first set (PROBE_FIRST_KEYS — route identity, the open
  // challenge, the event-mod shift): a parked null is not a live value — only
  // keys the store carries non-null leave via DELETE (changedata honesty law
  // 2026-10-30-AO). A trip that never wrote them keeps the census honest.
  const probeRetirable = PROBE_FIRST_KEYS.filter(
    (key) => hasRuntimeValue('campaign', key) && getStore('campaign').get(key) != null,
  );
  const deletable = [...carried, ...probeRetirable];
  setRuntimeObject('campaign', {
    'travel-destination': null,
    'travel-path': [],
    'travel-pathIndex': 0,
    [TRIP_ROUTE_KEY]: null,
    [TRAVEL_ACTIVE_CHALLENGE_KEY]: null,
    [TRAVEL_EVENT_MOD_SHIFT_KEY]: null,
  }, campaignName, true);
  pathRef.current = [];
  pathIndexRef.current = 0;
  if (!campaignName) return;
  deletable.forEach((key) => {
    fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(key)}`, { method: 'DELETE' })
      .catch((e) => console.error('[useTravelManagement] Failed to clear completed-trip key:', key, e));
  });
}

export default function useTravelManagement({
  hexCols, hexRows, terrain, partyPosition, onPartyMove, weather,
  monsters, playerLevels, roads = [], characters = [], campaignName = '',
  initialTravelState,
  onTravelStateChange,
}) {
  const init = resolveInitialTravelState(initialTravelState);

  const [travelMode, _setTravelModeRaw] = useSyncedState('campaign', 'travel-mode', init.travelMode, campaignName);
  // The per-key setter lane (mid-trip advances, event pause/resume, camp):
  // park the mode byte through useSyncedState and pay the §10.1 phase law.
  // The quiet exits (startPlanning, cancelTravel) write the mode via the
  // batch bucket lane and call syncSessionPhaseForMode directly instead.
  const setTravelMode = useCallback((mode) => {
    _setTravelModeRaw(mode);
    syncSessionPhaseForMode(campaignName, mode);
  }, [campaignName, _setTravelModeRaw]);
  const [travelPace, setTravelPace] = useSyncedState('campaign', 'travel-pace', init.travelPace, campaignName);
  const [destination, setDestination] = useSyncedState('campaign', 'travel-destination', init.destination, campaignName);
  const [path, setPath] = useSyncedState('campaign', 'travel-path', init.path, campaignName);
  const [pathIndex, setPathIndex] = useSyncedState('campaign', 'travel-pathIndex', init.pathIndex, campaignName);
  const [accruedCost, setAccruedCost] = useSyncedState('campaign', 'travel-accruedCost', init.accruedCost, campaignName);
  const [dailyBudget, setDailyBudget] = useSyncedState('campaign', 'travel-dailyBudget', init.dailyBudget, campaignName);
  const [dayExhausted, setDayExhausted] = useSyncedState('campaign', 'travel-dayExhausted', init.dayExhausted, campaignName);
  const [forcedMarchHours, setForcedMarchHours] = useSyncedState('campaign', 'travel-forcedMarchHours', init.forcedMarchHours, campaignName);
  const [lastMessage, setLastMessage] = useSyncedState('campaign', 'travel-lastMessage', null, campaignName);
  const [pendingEvent, setPendingEvent] = useSyncedState('campaign', 'travel-pendingEvent', null, campaignName);
  const [eventFrequency, setEventFrequency] = useSyncedState('campaign', 'travel-eventFrequency', 'normal', campaignName);
  const [rerollsRemaining, setRerollsRemaining] = useSyncedState('campaign', 'travel-rerollsRemaining', 3, campaignName);
  const [horseback, setHorseback] = useSyncedState('campaign', 'travel-horseback', false, campaignName);
  // Committed route identity (travel-route-choices plan): { id, name,
  // archetype, danger, knowledge, journeyChallenge } — written by commitRoute
  // at the picker commit, read by the panel's route card + the event-bias
  // lanes below. change-data ONLY (the map-file travelState shape is
  // untouched — the plan's no-migration law): the store is the resume
  // authority, and a file-resumed trip without the key simply carries no
  // route identity (no card, no bias — the same honest shape a
  // journeyChoices-off trip has). Cleared with the trip by
  // removeCompletedTripKeys (probe-first, both exits).
  const [travelRoute, setTravelRoute] = useSyncedState('campaign', TRIP_ROUTE_KEY, null, campaignName);

  // Proposer attribution (improve 2026-12-05 run-AY): the shared trip-owner
  // stamp { token, label } written at arming. Read-only here — startPlanning
  // is the only claim writer (via the batched bucket write below); cancel
  // releases the null byte inside its batched exit write, arrival through
  // the shared releaseTripOwner lane (the same null, one key at a time).
  // The label is surfaced as `proposedBy` so every auto-opened panel can
  // attribute the press (see TravelPanel).
  const [tripOwnerStampValue] = useSyncedState('campaign', TRIP_OWNER_KEY, null, campaignName);

  // Seeded from the mount-time SYNCED path (change-data resume): advanceOneHex
  // drives off these refs, so a trip restored into the store (reload resume)
  // must repopulate them or every advance silently no-ops. The file-adoption
  // lane repopulates them again when travelInit arrives post-mount.
  const pathRef = useRef(path);
  const pathIndexRef = useRef(pathIndex);

  // Null-proof render paths (bug-hex-arrival-null-echo-blank-screen): a
  // cleared-key SSE echo (arrival's per-key DELETEs, Admin clear-change-data)
  // mirrors into the campaign store, and a stored null is NOT replaced by
  // useSyncedState's default. App.jsx now removes cleared keys (declared
  // defaults win), but a typed consumer must never blank the SPA even if a
  // raw null slips through another lane — every render path below reads the
  // guarded copies. Same idiom as useMapLoader.js buildTravelInit
  // (Array.isArray / typeof number coercions).
  const safePath = Array.isArray(path) ? path : [];
  const safePathIndex = typeof pathIndex === 'number' ? pathIndex : 0;

  // Cross-client adoption backfill (bug-travel-cross-client-advance-replays-hex):
  // advanceOneHex drives off the REFS, but an external SSE echo (the other tab
  // advancing/cancelling the shared trip) only moves the SYNCED values above —
  // without this mirror the adopting tab's next press re-walks the already-
  // traversed hex: phantom daily-budget charge + duplicate `travel advance`
  // log row + pathIndex stuck (the display reads the synced STATE while the
  // press math runs a step behind). The mount/resume/arrival/new-destination/
  // local-advance writes stay; this effect makes them redundant on the echo
  // lane and is idempotent there (a local advance sets the ref first, the
  // echo then writes the same bytes back through the store). Coercions mirror
  // the null-proof render guards so a cleared-key null echo can never feed
  // stale bytes into the refs either. Event-driven (synced-value deps), no
  // game timers.
  useEffect(() => {
    pathRef.current = safePath;
    pathIndexRef.current = safePathIndex;
  }, [path, pathIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Improve 2026-10-26 (run-E backlog): the mode an event interrupted. Events
  // only fire on advance, so mid-route the party was MODES.TRAVELING (set by
  // prior advances); an event on the FIRST advance interrupts MODES.PLANNING.
  // skipEvent restores THIS mode so a mid-trip skip stays 'traveling' instead
  // of mislabelling the party as 'planning'. Ephemeral UI-flow state — same
  // lifecycle as pendingEvent — so a ref, never a persisted key.
  const modeBeforePauseRef = useRef(MODES.PLANNING);

  // ── Map-file write-back (improve 2026-10-26-D) ──
  // The file lane is the reload-resume source: useMapLoader reads the saved
  // document's travelState through buildTravelInit at open. The server-first
  // refactor (4497e99ad) moved live state to the change-data keys above but
  // dropped the old onTravelStateChange publisher with it, leaving the file's
  // travelState stuck at null all trip (only arrival-side bytes rode along
  // via partyPosition edits). Restore the publisher: every committed travel
  // mutation publishes one snapshot; setTravelStateRef (HexMap) bumps
  // travelSaveVersion and the loader's deep dirty-gate writes at most one PUT.
  // The isEqual guard against the last-published snapshot keeps SSE echo
  // re-renders (new array identities, same bytes) from bumping, and seeding
  // from the mount snapshot keeps a quiet open — resume included — silent.
  const publishedTravelRef = useRef(buildPublishSnapshot(init));
  // Quiet-adopt reconciliation (bug-hex-quiet-adopt-stale-file-travelstate):
  // the async document load lands AFTER this hook mounts, and
  // useMapLoader.applyExistingMap re-adopts the FILE's travelState into the
  // save ref + dirty-gate baseline when it lands, silently dropping any
  // publish that fired earlier in the load window. So a resume mount (store
  // carries a live trip) holds its premature publish until the file bytes
  // arrive, then seeds publishedTravelRef from the FILE snapshot — exactly
  // what the loader wrote into its baseline. A file that DIVERGED from the
  // adopted store trip (write-back lost to a mid-plan reload) therefore
  // publishes exactly one reconciliation PUT; a quiet resume (file bytes ==
  // store bytes) compares equal and stays silent, preserving the a2da687d7
  // zero-PUT contract. Adoption mounts (store silent at mount) are untouched
  // — their publish rides the materialized store values and re-confirms the
  // file bytes the loader already holds.
  const mountStoreSnapshotRef = useRef(buildPublishSnapshot({
    travelMode, travelPace, destination, path, pathIndex,
    accruedCost, dailyBudget, dayExhausted, forcedMarchHours,
  }));
  const fileSettledRef = useRef(false);
  useEffect(() => {
    if (!onTravelStateChange) return;
    const snapshot = buildPublishSnapshot({
      travelMode, travelPace, destination, path, pathIndex,
      accruedCost, dailyBudget, dayExhausted, forcedMarchHours,
    });
    if (!fileSettledRef.current) {
      if (initialTravelState) {
        fileSettledRef.current = true;
        if (mountStoreSnapshotRef.current) {
          publishedTravelRef.current = buildPublishSnapshot(init);
        }
      } else if (snapshot && isEqual(snapshot, mountStoreSnapshotRef.current)) {
        // The premature resume publish — clobbered by the loader anyway.
        // Bytes that already moved off the mount snapshot (a real mutation
        // inside the load window) publish normally and re-reconcile below.
        return;
      }
    }
    if (isEqual(snapshot, publishedTravelRef.current)) return;
    publishedTravelRef.current = snapshot;
    onTravelStateChange(snapshot);
    // init is deliberately NOT a dep: it re-derives from initialTravelState
    // (below) on every render; the effect must only react to the SETTLE pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [travelMode, travelPace, destination, path, pathIndex, accruedCost,
      dailyBudget, dayExhausted, forcedMarchHours, initialTravelState,
      onTravelStateChange]);

  // File→store adoption (improve 2026-10-26-D, second half of the lane).
  // The loader resolves the map document ASYNC, so on a cold mount the
  // useSyncedState hooks above bake their idle defaults long before
  // initialTravelState (buildTravelInit of the file's travelState) arrives —
  // a trip persisted in the map file could therefore never resume. When the
  // file carries an active trip AND change-data holds no live travel-mode
  // (change-data is the authority whenever it speaks), materialize the file
  // bytes into the campaign bucket with ONE merged setRuntimeObject (#18
  // multi-POST race avoided). The useSyncedState listeners pick the values
  // up via the store notify; the publisher above then re-confirms them
  // byte-identical against the loader's dirty gate (zero extra PUTs).
  const fileResumeAppliedRef = useRef(false);
  useEffect(() => {
    if (fileResumeAppliedRef.current || !initialTravelState) return;
    fileResumeAppliedRef.current = true;
    if (hasRuntimeValue('campaign', 'travel-mode')) return;
    // init = resolveInitialTravelState(initialTravelState): every field is
    // concrete, so a file whose travelState omits keys (the publisher persists
    // per-lane subsets) still materializes complete live state. The mode goes
    // through the RAW setter: this is materializing
    // an existing trip, not travel starting — the §10.1 phase arm (wrapper)
    // must stay reserved for user-initiated transitions
    // (bug-autoencounter-travel-phase-clobber contract).
    _setTravelModeRaw(init.travelMode);
    setTravelPace(init.travelPace);
    setDestination(init.destination);
    setPath(init.path);
    setPathIndex(init.pathIndex);
    setAccruedCost(init.accruedCost);
    setDailyBudget(typeof init.dailyBudget === 'function' ? init.dailyBudget() : init.dailyBudget);
    setDayExhausted(init.dayExhausted);
    setForcedMarchHours(init.forcedMarchHours);
    // advanceOneHex reads the REFS, not the synced state — a resumed trip
    // must repopulate them too, or every advance silently no-ops on the
    // empty mount-time ref.
    pathRef.current = init.path;
    pathIndexRef.current = init.pathIndex;
  }, [initialTravelState, campaignName, init]); // eslint-disable-line react-hooks/exhaustive-deps

  const isTravelActive = travelMode !== MODES.INACTIVE;

  const toggleHorseback = useCallback(() => {
    setHorseback(prev => !prev);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Day-bake helper: one day's budget at a pace under a weather —
  // floor(daily hexes × budgetMod). ONLY the bake seams call it (arm /
  // forceCamp / changePace): the day's budget is baked at those seams and
  // NEVER re-derived mid-day (same-day trips share the pool; the forced
  // march penalizes the STORED bake — see forcedMarch). Takes the post-regen
  // weather EXPLICITLY (same idiom as the FM-hours param was): the
  // weather-regen seams (camp / manual re-roll / weatherChange event) roll a
  // new weather and re-derive economics in the SAME tick, and the closure
  // `weather` is always the pre-roll one — the budget landed one weather
  // generation out of date. Callers pass the fresh roll; pace-chip toggles
  // pass nothing and legitimately ride the current closure weather.
  const effectiveBudgetForPace = useCallback((paceId, w) => {
    const base = getDailyHexBudget(paceId);
    const mod = w?.budgetMod ?? 1;
    return Math.floor(base * mod);
  }, []);

  // Move-COST domain (budget units), NOT hours: accruedCost pairs with
  // getDailyHexBudget (floor(hexesPerHour × 8h)), so 1 unit = one cost-1 hex
  // = the pace's hoursPerHex hours — same pace-table law getHexTravelTime
  // displays (ledger #2007 rate-contradiction: resolved by deleting the dead
  // getTotalTravelTime/getHexMoveCost carriers; this lane never re-derived a
  // rate, it consumes the canonical exports).
  const effectiveHexCost = useCallback((terrainType, col, row, w, hb) => {
    const base = getHexMoveCostWithRoad(terrainType, col, row, roads);
    if (base === null) return null;
    const mod = w?.moveCostMod;
    if (mod === null) return null;
    const cost = base * (mod ?? 1);
    return hb ? cost / HORSEBACK_SPEED_MULTIPLIER : cost;
  }, [roads]);

  // Over-budget mount flag (improve 2026-10-26-E backlog): a stale accruedCost
  // survives arrival BY DESIGN (same-day trips share the day's budget pool),
  // so the panel could mount (map open, or re-press after an arrival that
  // landed on an exhausted day) into a state where EVERY advance would
  // reject — disabled Advance with no exhausted banner, Camp/Forced-March
  // unreachable, until a cancel/re-press or a wasted reject-click flagged
  // dayExhausted. Mirror the advance reject-and-flag producer at the mount
  // seam: accrued + the cheapest affordable adjacent-hex entry cost > budget
  // means no legal move remains today, so flag dayExhausted through the SAME
  // synced lane (server-first — change-data + SSE + the publisher's null
  // snapshot gate keep the store and the render byte-consistent). Then the
  // existing TravelPanel gates (banner :exhausted, advanceDisabled) light up
  // together with no panel change. Neighbor economics mirror the engine
  // exactly — advanceOneHex/calculatePath read `terrain[key] || 'plains'`
  // for in-bounds hexes (API-created maps ship an EMPTY terrain dict; the
  // whole grid plays as plains), and out-of-bounds hexes are not legal
  // steps. Conservative by construction:
  // - some adjacent hex still affordable (accrued + minCost <= budget) →
  //   NEVER flags (a fresh day at accrued 0 cannot trip it either);
  // - extreme weather (effectiveHexCost null everywhere) leaves no affordable
  //   cost to compare — the travel-impossible message lane keeps its lane;
  // - never CLEARS the flag — camp / forced march / pace change own that.
  // Event-driven (deps churn), no game timers.
  useEffect(() => {
    if (dayExhausted || !partyPosition || typeof dailyBudget !== 'number') return;
    const neighborCosts = [];
    for (const nb of offsetNeighbors(partyPosition.col, partyPosition.row)) {
      if (nb.col < 0 || nb.col >= hexCols || nb.row < 0 || nb.row >= hexRows) continue;
      const cost = effectiveHexCost(terrain[`${nb.col},${nb.row}`] || 'plains', nb.col, nb.row, weather, horseback);
      if (cost !== null) neighborCosts.push(cost);
    }
    if (neighborCosts.length === 0) return;
    if (accruedCost + Math.min(...neighborCosts) > dailyBudget) {
      setDayExhausted(true);
    }
  }, [dayExhausted, partyPosition, terrain, weather, horseback,
      hexCols, hexRows, accruedCost, dailyBudget, effectiveHexCost, setDayExhausted]);

  const enhanceCombatEvent = useCallback((event, terrainType) => {
    if (event.type !== 'combat' || !monsters || monsters.length === 0 || !playerLevels || playerLevels.length === 0) {
      return event;
    }
    const environments = TERRAIN_TO_ENVIRONMENT[terrainType] || ['grassland'];
    const suggestions = generateEncounterSuggestions({
      monsters,
      playerLevels,
      difficulty: 1,
      environments,
      count: 1,
    });
    if (suggestions.length === 0) return event;

    const enc = suggestions[0];
    const roster = enc.monsters.map(m => ({ index: m.index, name: m.name, qty: m.qty }));
    // Prose follows the roster (owner ruling 2026-12-06): the static table
    // title/description named flavor species that the party-matched
    // substitution routinely contradicted ("a lone hill giant" over 4×
    // cockatrice). Regenerate title+description from the ACTUAL chosen
    // monsters at this one seam so every downstream consumer — the event
    // dialog, travel-lastMessage, the stored travel-pendingEvent bytes, the
    // advance_with_event / event_reroll / event_accept rows' eventTitle, the
    // session-phase reason, and the auto-encounter audit — tells the same
    // true story. When the suggestion carries no countable roster the
    // seeded prose stays (the dialog then shows no roster rows either).
    const prose = buildCombatEventProse(terrainType, enc.monsters);
    return {
      ...event,
      ...(prose ? { title: prose.title, description: prose.description } : {}),
      encounter: {
        monsters: roster,
        difficultyLabel: enc.difficultyLabel,
        totalXP: enc.totalXP,
      },
    };
  }, [monsters, playerLevels]);

  // Travel challenge lanes (travel-events-expansion plan): the subsystem's own
  // hook — the three challenge keys (activeChallenge / eventsUsed /
  // eventModShift), the fire lane shared by advance / re-roll / provoke, and
  // the roll/resolve lanes the challenge modal drives. Called HERE — after
  // enhanceCombatEvent + modeBeforePauseRef, its latest dependencies — so the
  // advance / reroll / camp lanes below can consume the fire lane, and the
  // hook body stays inside its statement ceiling.
  const challengeLanes = useTravelChallengeLanes({
    campaignName, characters, weather, eventFrequency, travelRoute,
    travelMode, MODES, modeBeforePauseRef,
    setTravelMode, setPendingEvent, setTravelRoute, setLastMessage,
    setAccruedCost, setRerollsRemaining,
    enhanceCombatEvent,
  });

  // Quiet arming (improve 2026-12-05 run-AY backlog; day-pool fold improve
  // 2026-12-05 run-BA backlog): the press writes ONE batched campaign-bucket
  // record carrying only REAL state — the planning mode, this tab's proposer
  // stamp { token, label }, and the fresh day-pool budget WHEN NO
  // travel-dailyBudget KEY PRE-EXISTS in change-data. The budget byte used to
  // leave through the per-key weather-seed effect (improve 2026-10-26-E,
  // bug-hex-first-roll-unseeded-budget) one render behind the batch — half the
  // press still a solo POST; folding it in makes arm/plan/cancel uniformly
  // one-batch and the arm census quiet end to end. Value law UNCHANGED: the
  // SAME effectiveBudgetForPace helper the pace/camp bake seams use
  // (weather-modded base). It takes the FIRST-TRAVEL
  // auto-roll EXPLICITLY (same idiom as forceCamp's weatherOverride): the
  // press rolls weather through HexMap's setWeather, which is invisible to
  // this tick's weather closure — passing the roll keeps the stamp on the
  // weather the panel will show (roll-before-arm in useTravelToolSync). The
  // budget-key probe is store-first authority: a carried budget (spent day,
  // resume, navigation-restore) rides NO arm byte at all — the pre-fold seed
  // guard's law, unchanged. Clear weather (budgetMod 1) stamps the same base
  // the lazy default displayed, so the batch is byte-identical to what the
  // seed lane committed before the fold. The null/[] resets of
  // destination/path/pathIndex/lastMessage stay DEFERRED to the plan commit
  // (setDestinationAndPath), where real route bytes replace them anyway; every
  // trip exit (cancelTravel and arrival both ride the shared key-removal
  // trio below) already retires those keys, so a fresh arm never inherits a
  // previous session's route (and the panel suppresses a surviving arrival
  // sentence). The bytes land via the batch lane's per-key SSE frames,
  // byte-identical to the old per-key POST storm; the §10.1 seam stays
  // untouched because PLANNING never moves the session phase (only
  // TRAVELING/INACTIVE do).
  const startPlanning = useCallback((rolledWeather) => {
    const arm = {
      'travel-mode': MODES.PLANNING,
      // Provenance claim (bug-hex-trip-clobbered-by-second-client): the tab
      // that STARTS a trip stamps itself as owner in the shared store, so a
      // second client's toggle interactions can adopt-but-never-destroy it —
      // and every other client's auto-opened panel can name the proposer.
      [TRIP_OWNER_KEY]: tripOwnerStamp(),
    };
    if (!hasRuntimeValue('campaign', 'travel-dailyBudget')) {
      arm['travel-dailyBudget'] = effectiveBudgetForPace(
        travelPace, rolledWeather ?? weather);
    }
    setRuntimeObject('campaign', arm, campaignName);
  }, [campaignName, travelPace, weather, effectiveBudgetForPace]);

  // Quiet exit (improve 2026-12-05 run-AZ backlog): Cancel used to fire the
  // six-POST storm the arming press had just retired — one wildcard POST
  // per travel byte, six SSE frames, and `key: null` ghosts where the route
  // had lived, asymmetric with arrival's removal trio. The exit now rides
  // its two sibling lanes: ONE batched campaign-bucket record retires the
  // mode, the prose, and the ownership stamp (the batch lane's per-key
  // change-<campaign>-<key> frames are byte-identical to the old POST
  // sequence's, so every other tab still retires its panel and un-arms the
  // toolbar live; the travel-started-by null byte is exactly the
  // releaseTripOwner payload arrival keeps — the same shared face, just
  // batched), and the route trio leaves through the shared proven DELETE
  // lane (removeCompletedTripKeys above the hook). Post-exit the travel-*
  // key set on disk matches arrival's: present — travel-mode 'inactive',
  // travel-lastMessage (null vs the arrival sentence), travel-started-by
  // null; absent — destination/path/pathIndex. Day-state keys (pace,
  // accruedCost, dailyBudget, dayExhausted, forcedMarchHours) survive the
  // exit exactly as they survive arrival. The trip is gone, so ownership
  // releases with it (backlog 2026-10-27: both exits must release the stamp
  // — arrival from clearCompletedTripKeys). The §10.1 phase law is paid
  // separately: this exit never touches the per-key mode setter, so
  // syncSessionPhaseForMode is the seam that hands a travel-owned table
  // back to exploration.
  const cancelTravel = useCallback(() => {
    setRuntimeObject('campaign', {
      'travel-mode': MODES.INACTIVE,
      'travel-lastMessage': null,
      [TRIP_OWNER_KEY]: null,
    }, campaignName);
    removeCompletedTripKeys(campaignName, pathRef, pathIndexRef, true);
    syncSessionPhaseForMode(campaignName, MODES.INACTIVE);
  }, [campaignName]);

  // Arrival clears the finished trip through the SAME shared lanes as cancel
  // (route-trio removal + the trip-owner release below), keeping the two
  // trip exits converging on one disk face. The ownership stamp releases
  // via the shared releaseTripOwner null-write (POST {value:null}), never a
  // per-key DELETE, keeping it clear of the hex-editor null-echo crash lane
  // the trip-key removals ride; the store parks on null and a fresh trip's
  // startPlanning re-stamps a live owner.
  const clearCompletedTripKeys = useCallback(() => {
    removeCompletedTripKeys(campaignName, pathRef, pathIndexRef, false);
    releaseTripOwner(campaignName);
  }, [campaignName]);

  // Plan commit (improve 2026-12-05 run-AY backlog): the full route lands in
  // ONE batched campaign-bucket write with real values — this is where the
  // null resets quiet-arming deferred finally ride, retired by the route
  // bytes they precede (lastMessage nulls the previous session's prose before
  // a fresh route; destination/path/pathIndex carry the real plan). Mode is
  // included even when the tool already armed PLANNING: a mid-trip re-plan
  // flips a paused/traveling mode back to planning through the SAME single
  // write (the §10.1 wrapper has no PLANNING side-effect to lose).
  const setDestinationAndPath = useCallback((to) => {
    if (!partyPosition) return;
    const newPath = calculatePath(partyPosition, to, { hexCols, hexRows, terrain, roads });
    if (newPath.length === 0) return;
    // A plain (feature-off) commit carries NO route identity: a previous
    // trip's travel-route retires HERE — the proven DELETE lane for the
    // server (null-POST ghosts are the retired idiom, run-AZ) + a skipSync
    // null park so the card/bias vanish in this commit instead of flickering
    // on the echo. The exits' route probe is VALUE-aware, so a parked null
    // never re-mints a DELETE.
    const carriedRoute = hasRuntimeValue('campaign', TRIP_ROUTE_KEY)
      && getStore('campaign').get(TRIP_ROUTE_KEY) != null;
    setRuntimeObject('campaign', {
      'travel-destination': to,
      'travel-path': newPath,
      'travel-pathIndex': 0,
      'travel-lastMessage': null,
      'travel-mode': MODES.PLANNING,
    }, campaignName);
    if (carriedRoute) {
      setRuntimeObject('campaign', { [TRIP_ROUTE_KEY]: null }, campaignName, true);
      fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(TRIP_ROUTE_KEY)}`, { method: 'DELETE' })
        .catch((e) => console.error('[useTravelManagement] Failed to retire the route identity:', e));
    }
    // advanceOneHex drives off the REFS — update them with the same bytes the
    // batch write just parked in the store (a local press must not wait on
    // its own echo).
    pathRef.current = newPath;
    pathIndexRef.current = 0;
  }, [partyPosition, hexCols, hexRows, terrain, roads, campaignName]);

  // Route-commit (travel-route-choices plan): the picker's commit leg — the
  // chosen corridor's hexes ride the EXISTING travel-path lane unchanged
  // (advance/budget/events all keep working on them byte-for-byte), and the
  // route IDENTITY lands in the same ONE batched campaign-bucket write as
  // setDestinationAndPath's (the quiet-arming deferred resets ride here too —
  // a mid-trip re-plan replaces the previous route identity in the same
  // single write). The persisted identity is exactly the plan's shape —
  // { id, name, archetype, danger, knowledge, journeyChallenge } — the
  // generator's ephemeral fields (hexes/kind/estHours) stay out: the hexes
  // ARE travel-path, and the card reads live trip rows for hexes/hours.
  const commitRoute = useCallback((route) => {
    if (!partyPosition) return false;
    if (!route || typeof route !== 'object' || !Array.isArray(route.hexes) || route.hexes.length < 2) return false;
    const destination = route.hexes[route.hexes.length - 1];
    setRuntimeObject('campaign', {
      'travel-destination': { col: destination.col, row: destination.row },
      'travel-path': route.hexes,
      'travel-pathIndex': 0,
      'travel-lastMessage': null,
      'travel-mode': MODES.PLANNING,
      [TRIP_ROUTE_KEY]: {
        id: route.id,
        name: route.name,
        archetype: route.archetype,
        danger: route.danger,
        knowledge: Array.isArray(route.knowledge) ? route.knowledge : [],
        journeyChallenge: route.journeyChallenge ?? null,
      },
    }, campaignName);
    pathRef.current = route.hexes;
    pathIndexRef.current = 0;
    return true;
  }, [partyPosition, campaignName]);

  // Knowledge-hook roll (plan §2, Phase 1: the GM rolls on behalf of the
  // party — a logged group check through the canonical dice lane, one roll
  // per hook). Returns the stamped { hook, roll, success } for the caller's
  // audit row, or null when there is nothing to roll (no committed route,
  // unknown index, or the hook already carries a roll — a failed check stays
  // failed; re-rolling a revealed hook would let the table farm revelations).
  const rollRouteKnowledge = useCallback((hookIndex) => {
    const route = travelRoute;
    if (!route || typeof route !== 'object' || !Array.isArray(route.knowledge)) return null;
    const hook = route.knowledge[hookIndex];
    if (!hook || typeof hook.roll === 'number') return null;
    const roll = rollD20();
    const success = roll >= hook.dc;
    const knowledge = route.knowledge.map((h, i) => (
      i === hookIndex ? { ...h, roll, success } : h
    ));
    setTravelRoute({ ...route, knowledge });
    return { hook, roll, success };
  }, [travelRoute, setTravelRoute]);

  // Takes the post-regen weather EXPLICITLY (same idiom as the hours param
  // above): the weather-regen seams (camp / manual re-roll / weatherChange
  // event) roll a new weather and re-derive economics in the SAME tick, and
  // the closure `weather` is always the pre-roll one — the budget landed one
  // weather generation out of date. Callers pass the fresh roll; pace-chip
  // toggles pass nothing and legitimately ride the current closure weather.
  // EXHAUSTED-BANNER LAW (owner ruling 2026-12-09): a pace change neither adds
  // nor clears the forced-march stacks — only Camp clears them and only FM
  // presses add them. The old lane zeroed travel-forcedMarchHours here, an
  // escape hatch: one chip press mid-exhaustion wiped the day's ×(5/6)^stacks
  // budget penalty (per-char exhaustion persisted, the day-debt did not). The
  // re-bake therefore penalizes the NEW pace×weather base by the STORED stacks
  // through the SAME primitive forcedMarch() steps one press at a time —
  // applyExhaustionSpeedPenaltyToBudget(base, hours) — so changing pace can
  // dodge nothing. If the leaner budget cannot afford the next hex, the
  // mount-derivation effect above re-arms dayExhausted and the exhausted
  // banner renders exactly as before.
  const changePace = useCallback((paceId, weatherOverride) => {
    setTravelPace(paceId);
    setDailyBudget(applyExhaustionSpeedPenaltyToBudget(
      effectiveBudgetForPace(paceId, weatherOverride ?? weather),
      forcedMarchHours,
    ));
    setDayExhausted(false);
  }, [effectiveBudgetForPace, weather, forcedMarchHours]); // eslint-disable-line react-hooks/exhaustive-deps

  // The advance seam's fired-interrupt result (module function — keeps
// advanceOneHex inside its complexity ceiling): a fired challenge returns the
// modal's instance for the challenge_opened row; a legacy event returns as
// advance_with_event always did.
function firedAdvanceResult(fired) {
  return fired.challenge
    ? { moved: true, challenge: fired.challenge }
    : { moved: true, event: fired.event };
}

const advanceOneHex = useCallback(() => {
    // Refs mirror the synced path/index; coerce through the same null-proof as
    // the render paths so a null-echoed store can never feed arithmetic here.
    const currentPath = Array.isArray(pathRef.current) ? pathRef.current : [];
    const currentIdx = typeof pathIndexRef.current === 'number' ? pathIndexRef.current : 0;
    const nextIdx = currentIdx + 1;

    if (currentPath.length < 2 || nextIdx >= currentPath.length) {
      return { moved: false };
    }

    const nextHex = currentPath[nextIdx];
    const key = `${nextHex.col},${nextHex.row}`;
    const tileTerrain = terrain[key] || 'plains';
    const cost = effectiveHexCost(tileTerrain, nextHex.col, nextHex.row, weather, horseback);
    if (cost === null) {
      if (weather?.moveCostMod === null) {
        // Label is "Extreme" (weatherService) — `${label} weather` reads
        // "Extreme weather makes travel impossible…" without the old doubled
        // word ("Extreme extreme", bug 2026-10-27-G). The panel's extreme-
        // weather camp row is the affordance this prompt points at.
        setLastMessage(`${weather.label || 'Extreme'} weather makes travel impossible. Camp and wait it out.`);
      }
      return { moved: false };
    }

    const newAccrued = accruedCost + cost;
    if (newAccrued > dailyBudget) {
      setDayExhausted(true);
      setLastMessage(`The party has exhausted their travel budget for the day. Camp for the night or push into forced march?`);
      return { moved: false };
    }

    const arrived = nextIdx >= currentPath.length - 1;

    if (onPartyMove) onPartyMove(nextHex);
    setAccruedCost(newAccrued);

    if (arrived) {
      // Single lastMessage write (no prior null): two POSTs to the same
      // endpoint in one tick can reorder and strand the arrival prose.
      setTravelMode(MODES.INACTIVE);
      setLastMessage(TRIP_ARRIVAL_MESSAGE);
      clearCompletedTripKeys();
      return { moved: true, arrived: true };
    }

    setPathIndex(nextIdx);
    pathIndexRef.current = nextIdx;
    setLastMessage(null);

    // The ONE fire lane (travel-events-expansion plan §1/§4): the journey
    // slot has priority over the wander roll; the wander roll is the SAME
    // shared formula the TravelPanel Events row reads (frequency + terrain +
    // weather + route archetype + the live event-mod shift) with the dedupe /
    // re-skin pool pick. A fired challenge returns to HexMap for its
    // challenge_opened row; a legacy event returns as advance_with_event
    // always did.
    const fired = challengeLanes.fireTravelInterrupt({ terrain: tileTerrain, nextHex });
    // The hex just entered spent one step of the live encounter-mod shift (the
    // roll above read the PRE-decrement value — the entered hex WAS shifted).
    // Skipped on arrival: the trip exit retires the key probe-first.
    challengeLanes.consumeEventModShift();
    if (fired) return firedAdvanceResult(fired);

    // L5 §10.1: the party is now MOVING along a planned route (this advance
    // neither arrived nor stopped for an event) — the missing producer for
    // MODES.TRAVELING. The setter wrapper arms sessionState.phase='travel'
    // exactly once (sessionService dedupes same-phase writes) and arrival /
    // cancel below return it to exploration through the phase-ownership
    // guard. Placed AFTER both early returns so an advance never double-writes
    // travel-mode in one tick (same-endpoint POSTs can race); one mode write
    // per advance, and the guard skips same-value churn.
    if (travelMode !== MODES.TRAVELING) setTravelMode(MODES.TRAVELING);

    return { moved: true };
  }, [accruedCost, dailyBudget, terrain, onPartyMove, weather, effectiveHexCost, horseback, travelMode, clearCompletedTripKeys, challengeLanes]); // eslint-disable-line react-hooks/exhaustive-deps

  // weatherOverride: see changePace above — Camp regenerates weather in the
  // same tick, so the caller passes the NEW day's roll for the budget write.
  const forceCamp = useCallback((weatherOverride) => {
    setAccruedCost(0);
    setDayExhausted(false);
    setDailyBudget(effectiveBudgetForPace(travelPace, weatherOverride ?? weather));
    setRerollsRemaining(3);
    setPendingEvent(null);
    setForcedMarchHours(0);
    // An OPEN challenge holds the pause through the camp (travel-events-
    // expansion plan): the adjudication waits indefinitely — camping refreshes
    // the day, it does not resolve the challenge. The mode restore stays
    // reserved for the no-challenge PAUSED face (the legacy event lane).
    if (travelMode === MODES.PAUSED && !challengeLanes.activeChallenge) setTravelMode(MODES.PLANNING);
    setLastMessage('A new day dawns. Travel budget refreshed.');
  }, [travelPace, effectiveBudgetForPace, weather, travelMode, challengeLanes]); // eslint-disable-line react-hooks/exhaustive-deps

  const partyHasMaxExhaustion = useCallback(() => {
    return characters.some(char => {
      const name = char.name || char;
      const level = getRuntimeValue(name, 'exhaustionLevel');
      return (typeof level === 'number' ? level : 0) >= EXHAUSTION_LEVELS;
    });
  }, [characters]);

  const addExhaustionToAll = useCallback(() => {
    characters.forEach(char => {
      const name = char.name || char;
      const hasSR = hasSelfRestoration(char.computedStats || char);
      if (hasSR) return;
      const current = getRuntimeValue(name, 'exhaustionLevel');
      const level = typeof current === 'number' ? current : 0;
      if (level < EXHAUSTION_LEVELS) {
        setRuntimeValue(name, 'exhaustionLevel', level + 1, campaignName);
      }
    });
  }, [characters, campaignName]);

  // Penalizes THE DAY's stored budget one 5/6 step (bug-forced-march-budget-
  // dedupe-zero-penalty): the day's travel-dailyBudget is baked at the arm/
  // camp/pace seams and intentionally never re-baked mid-day (same-day trips
  // share the pool), while weather re-rolls per trip. Recomputing from the
  // CURRENT weather's base (floor(paceBase × budgetMod(now) × (5/6)^hours))
  // both silently cancelled the day's arm-weather bake and could COLLIDE
  // with the stored byte — the same-value write dedupes in useSyncedState,
  // so zero POST fired, the enforced budget stayed un-penalized, and the
  // whole party paid +1 exhaustion for a panel-advertised "83%" that never
  // bound. One 5/6 floor step off the day's current budget always strictly
  // shrinks a positive integer budget (no collision, no dedupe), stacks the
  // law against the day's own bake, and keeps the budget-row/panel story
  // truthful on every press. FM is the ONLY mid-day budget writer.
  const forcedMarch = useCallback(() => {
    if (partyHasMaxExhaustion()) {
      setLastMessage(FM_MAX_EXHAUSTION_MESSAGE);
      return false;
    }
    // resolveInitialTravelState parks the lazy getter in the synced value
    // until a bake lands — resolve it like buildPublishSnapshot does before
    // doing penalty arithmetic on the day's budget.
    const dayBudget = typeof dailyBudget === 'function' ? dailyBudget() : dailyBudget;
    const penalizedBudget = applyExhaustionSpeedPenaltyToBudget(dayBudget, 1);
    if (penalizedBudget === dayBudget) {
      setLastMessage(FM_ZERO_BUDGET_MESSAGE);
      return false;
    }
    addExhaustionToAll();
    setForcedMarchHours(forcedMarchHours + 1);
    setDayExhausted(false);
    setAccruedCost(0);
    setDailyBudget(penalizedBudget);
    // Budget-honesty (backlog 2026-12-08 BW): the message quotes the SAME
    // hex numbers the press writes — never a (5/6)^hours percent that could
    // disagree with the stored travel-dailyBudget the panel rows read.
    // Pluralization follows the app-wide inline `=== 1` ternary idiom.
    setLastMessage(`Forced march — 1 exhaustion added to all party members. Daily budget reduced from ${dayBudget} to ${penalizedBudget} hex${penalizedBudget === 1 ? '' : 'es'}.`);
    return true;
  }, [partyHasMaxExhaustion, addExhaustionToAll, dailyBudget, forcedMarchHours]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentPosition = safePath.length > 0 && safePathIndex < safePath.length
    ? safePath[safePathIndex]
    : null;

  const remainingSteps = safePath.length > 0 ? safePath.slice(safePathIndex + 1) : [];

  const paceInfo = TRAVEL_PACES.find(p => p.id === travelPace) || TRAVEL_PACES[1];

  const hexesRemaining = Math.max(0, safePath.length - 1 - safePathIndex);

  // Max-EX display gate (backlog 2026-10-30-AN): one render-time read feeds
  // both the panel flag and the stale-march-copy swap (the in-RETURN swap
  // below). The press that LANDS max is covered without write-time ordering:
  // addExhaustionToAll's setRuntimeValue updates the store synchronously, so
  // the re-render this press triggers already reads 6 and the panel shows
  // honest copy instead of "Forced march — 1 exhaustion added…". Other
  // messages (arrival, camp, events) are honest at max and pass through
  // untouched.
  const partyAtMax = partyHasMaxExhaustion();

  // resumePausedMode: the SKIP leg re-joins the in-progress route, so it
  // restores the mode the event interrupted (traveling mid-route, planning on
  // the first advance). The ACCEPT leg navigates away (encounter map / weather
  // regen ends the movement lane), so it keeps the legacy PLANNING restore —
  // do not fold the two together.
  const clearEvent = useCallback((resumePausedMode) => {
    setPendingEvent(null);
    if (travelMode === MODES.PAUSED) {
      setTravelMode(resumePausedMode
        ? (modeBeforePauseRef.current || MODES.PLANNING)
        : MODES.PLANNING);
    }
    setLastMessage(null);
  }, [travelMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const acceptEvent = useCallback(() => {
    const evt = pendingEvent;
    clearEvent(false);
    return evt;
  }, [pendingEvent, clearEvent]);

  const skipEvent = useCallback(() => {
    clearEvent(true);
  }, [clearEvent]);

  const rerollEvent = useCallback(() => {
    if (rerollsRemaining <= 0) return null;
    const pos = currentPosition || partyPosition;
    if (!pos) return null;
    const key = `${pos.col},${pos.row}`;
    const tileTerrain = terrain[key] || 'plains';
    // The SAME one-fire lane as advance/provoke (the re-roll IS the trigger —
    // no frequency roll involved). The re-roll charge is consumed ONLY when
    // something fired (an empty/declined pool keeps the charge honest).
    const fired = challengeLanes.fireTravelInterrupt({ terrain: tileTerrain });
    if (!fired) return null;
    setRerollsRemaining(prev => prev - 1);
    // A re-roll that lands on a CHALLENGE opens the modal: the legacy pending
    // event it replaces is consumed (the challenge is the interrupt now).
    if (fired.challenge) setPendingEvent(null);
    return fired;
  }, [rerollsRemaining, currentPosition, partyPosition, terrain, challengeLanes, setPendingEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    travelMode,
    travelPace,
    destination,
    path: safePath,
    pathIndex: safePathIndex,
    accruedCost,
    dailyBudget,
    dayExhausted,
    lastMessage: partyAtMax && typeof lastMessage === 'string' && lastMessage.startsWith(FM_SUCCESS_COPY_PREFIX)
      ? FM_MAX_EXHAUSTION_MESSAGE
      : lastMessage,
    pendingEvent,
    eventFrequency,
    rerollsRemaining,
    currentPosition,
    remainingSteps,
    paceInfo,
    hexesRemaining,
    horseback,
    forcedMarchHours,
    partyHasMaxExhaustion: partyAtMax,
    isTravelActive,
    travelRoute,
    // Travel-events-expansion plan (the lanes hook's subsystem): the open
    // challenge (every device's modal source), the per-campaign dedupe ledger,
    // the live encounter-mod shift + its three lanes (roll / resolve / provoke).
    activeChallenge: challengeLanes.activeChallenge,
    eventsUsed: challengeLanes.eventsUsed,
    eventModShift: challengeLanes.eventModShift,
    rollChallengeApproach: challengeLanes.rollChallengeApproach,
    resolveChallenge: challengeLanes.resolveChallenge,
    provokeEvent: challengeLanes.provokeEvent,
    proposedBy: tripStampLabel(tripOwnerStampValue),
    MODES,
    startPlanning,
    cancelTravel,
    setDestinationAndPath,
    commitRoute,
    rollRouteKnowledge,
    toggleHorseback,
    changePace,
    advanceOneHex,
    forceCamp,
    forcedMarch,
    acceptEvent,
    skipEvent,
    rerollEvent,
    setEventFrequency,
    setLastMessage,
  };
}
