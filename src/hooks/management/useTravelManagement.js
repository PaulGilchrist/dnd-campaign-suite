import { useCallback, useEffect, useRef, useState } from 'react';
import { isEqual } from 'lodash';
import { useSyncedState } from '../runtime/useSyncedState.js';
import { loadInventory, normalizeInventory } from '../../services/campaign/inventoryService.js';
import { subscribeToSSE } from '../../services/ui/sseClient.js';
import {
  getDailyHexBudget,
  getHexMoveCost,
  HORSEBACK_SPEED_MULTIPLIER,
  TRAVEL_PACES,
  EXHAUSTION_LEVELS,
  applyExhaustionSpeedPenaltyToBudget,
} from '../../services/campaign/travelService.js';
import { generateEncounterSuggestions } from '../../services/encounters/encounterGenerator.js';
import { buildCombatEventProse } from '../../services/campaign/travelEventProse.js';
import { tuneEncounterRoster } from '../../services/campaign/travelEventTuning.js';
import { getRuntimeValue, setRuntimeValue, hasRuntimeValue, setRuntimeObject, getStore } from '../runtime/useRuntimeState.js';
import { offsetNeighbors } from '../../services/maps/hexMapUtils.js';
import { hasSelfRestoration } from '../../services/combat/automation/automationService.js';
import { setSessionPhase, readSessionPhase } from '../../services/combat/sessionService.js';
import { rollD20 } from '../../services/dice/diceRoller.js';
import {
  lostDCForTerrain,
  partySurvivalRoller,
  lostCheckPasses,
  coinFlipDirection,
  lateralDriftHex,
} from '../../services/campaign/travelLostService.js';
import { mulberry32 } from '../../services/maps/rng.js';
import {
  advancePressureCounter,
  resetPressureCounter,
} from '../../services/campaign/travelPressureService.js';
import { placedEncounterGuardsHex, withConsumedMarks } from '../../services/maps/placedEncounters.js';
import { TRIP_OWNER_KEY, tripOwnerStamp, tripStampLabel, FM_ZERO_BUDGET_MESSAGE } from '../../services/maps/travelSession.js';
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

// The environment values are the bestiary's OWN vocabulary (monsters.json's
// `environments` tags) — 'hill' not 'hills': the old 'hills' value matched no
// monster at all, so hills encounters silently drew from grassland only and
// the 45 hill-tagged monsters (Bandit Captain, Gnoll, Green Hag, Ogrillon…)
// never surfaced. Owner ruling 2027-01-02: the environment tags are
// app-authored best guesses (the manual specifies none); under-populated
// environments get enriched in the DATA, never patched over in code.
const TERRAIN_TO_ENVIRONMENT = {
  plains: ['grassland', 'desert'],
  forest: ['forest'],
  hills: ['hill', 'grassland'],
  mountains: ['mountain'],
  desert: ['desert'],
  swamp: ['swamp'],
  tundra: ['arctic'],
  beach: ['coastal'],
  // Water hexes suggest aquatic foes (underwater-ecosystem monsters — giant
  // squid, sahuagin, dragon turtle — plus coastal raiders). Without this row
  // the lookup fell through to the ['grassland'] default and a squid fight
  // suggested wolves; monsters.json already carries the `underwater`
  // environment, so this is pure wiring (underwater-encounters plan Phase 0).
  water: ['underwater', 'coastal'],
};

const lazyDailyBudget = () => getDailyHexBudget('normal');

// Map-file write-back snapshot (improve 2026-10-26-D). null = "no trip" —
// the pristine/cancelled/idle shape, kept byte-identical to the null the
// loader lanes seed so a quiet open never dirties the document. Everything
// else (planning, traveling, paused) publishes in full so buildTravelInit
// can resume from the file exactly as from change-data. BOTH trip exits
// clear the completed-trip key (COMPLETED_TRIP_KEYS below — cancel since
// the run-AZ quiet-cancel exit; arrival is GONE in the manual-step model,
// owner ruling 2026-12-27: travel ends by closing the panel, never by
// reaching a destination), so the post-exit snapshot falls through to null
// and the map file sheds the finished trip too.
const COMPLETED_TRIP_KEYS = ['travel-destination', 'travel-believedPosition'];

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

// ── R5 ring/lost-lane pure helpers (hex-crawl-travel-rework Phase 2) ──
// Module scope on purpose: every one of them takes its whole world as
// arguments (the hook passes the live values), so none of them is a
// per-render closure — the hook body stays lean (the max-statements law)
// and no useCallback carries them as deps (the exhaustive-deps law).

// R5 ring law (owner ruling 2026-12-27): the step-adjacency ring, the
// cheapest-step floor, the cost badges and the hover preview ALL ring the
// BELIEVED position while a trip is live — idle (no believed face) the ring
// is the actual position. One formula, so every consumer reads the same ring.
function travelRing(believed, actual) {
  return believed || actual;
}

// The step result's lost bytes: `lost` rides ONLY when a roll happened (the
// no-roll face keeps the pinned step-result shape).
function lostBytesFor(lost) {
  return lost ? { lost } : {};
}

// The entered/landed hex's terrain id — the doc's own rendering default for
// genuinely unknown entries (the same `|| 'plains'` law every neighbour loop
// in this hook reads).
function terrainIdFor(terrain, hex) {
  return terrain[`${hex.col},${hex.row}`] || 'plains';
}

// R5 drift-coin seed (the repo RNG law — the routeSeed idiom): FNV-1a over
// the step's shared pre-state string (the ring hex the march planned from,
// the intended hex, the day's pre-step accrual). Same logical step ⇒ same
// uint32 ⇒ the SAME drift on every device; the coin is never Math.random.
function stepDriftSeed(ring, intended, accrued) {
  const text = `${ring.col},${ring.row}>${intended.col},${intended.row}>${accrued}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// R5 lost leg (owner ruling 2026-12-27): every step into a roll terrain rolls
// the party's HIGHEST Survival modifier against the intended hex's terrain DC;
// a road or river on EITHER hex (the one left or the one entered) exempts the
// roll; a failure drifts the party's ACTUAL position one hex lateral to the
// intended (seeded coin), while the BELIEVED position stays on the intended
// hex until a passing roll re-orients. Returns { actual, lost }: `actual` is
// where the party LANDED (always rides the step result — one shape, no null
// branch), `lost` rides ONLY when a roll happened. Every refusal is LOUD
// (no-fallback law): a party without a Survival holder skips the roll rather
// than fabricating a +0, and a drift whose both lateral sides fall off-board
// is refused rather than inventing a position.
function resolveLostLeg({ ring, intended, intendedTerrain, roads, rivers, characters, hexCols, hexRows, accrued }) {
  const noRoll = { actual: intended, lost: null };
  // Water (and any unknown terrain) rolls no check — on a known
  // watercourse/coast there is nothing to get lost FROM.
  const dc = lostDCForTerrain(intendedTerrain);
  if (dc === null) return noRoll;
  // Road/river exemption (rivers are hex-key strings; roads carry hex lists).
  const hexKeyValue = (hex) => `${hex.col},${hex.row}`;
  const carriesRoadOrRiver = (hex) => (rivers || []).includes(hexKeyValue(hex))
    || (roads || []).some((road) => road.hexes && road.hexes.includes(hexKeyValue(hex)));
  if (carriesRoadOrRiver(ring) || carriesRoadOrRiver(intended)) return noRoll;
  const roller = partySurvivalRoller(characters);
  if (!roller) {
    console.error('[useTravelManagement] stepToHex lost check skipped — no character carries a finite Survival modifier (the seam never fabricates a +0).');
    return noRoll;
  }
  const roll = rollD20();
  if (lostCheckPasses(roll, roller.modifier, dc)) {
    return { actual: intended, lost: { who: roller.name, roll, dc, pass: true } };
  }
  // Fail: the seeded lateral coin. The coin side that falls off-board nudges
  // to the other side; both invalid ⇒ refused loudly, no drift.
  const rng = mulberry32(stepDriftSeed(ring, intended, accrued));
  let direction = coinFlipDirection(rng);
  let drift = lateralDriftHex(ring, intended, direction, hexCols, hexRows);
  if (drift === null) {
    direction = direction === 'left' ? 'right' : 'left';
    drift = lateralDriftHex(ring, intended, direction, hexCols, hexRows);
  }
  if (drift === null) {
    console.error('[useTravelManagement] stepToHex drift refused — both lateral sides of the intended hex fall off-board; the party does not drift (the seam never fabricates a position).');
    return { actual: intended, lost: { who: roller.name, roll, dc, pass: false } };
  }
  return { actual: drift, lost: { who: roller.name, roll, dc, pass: false, direction, driftedTo: drift } };
}

// R6 quiet-hex pressure seam (owner ruling 2026-12-27): a step that fired
// NOTHING climbs the pressure counter one face per the pace rate — UNLESS a
// placed encounter guards the entered hex (R7: its proximity roll REPLACES
// this one and the counter freezes that hex). The reset on fire rides the
// lanes hook's single fire lane; the camp reset rides forceCamp. Module helper
// (the complexity-ceiling law — the branch lives out here, not in stepToHex).
function advancePressureSeam({ placedEncounters, consumedPlacements, targetHex, counter, travelPace, eventFrequency, setPressureCounter }) {
  if (placedEncounterGuardsHex(withConsumedMarks(placedEncounters, consumedPlacements), targetHex)) return;
  setPressureCounter(advancePressureCounter(counter, travelPace, eventFrequency));
}

// R10 mutual exclusion (owner ruling 2026-12-27): "you cannot be on land and
// on water at the same time" — the step seam clears the out-of-context
// transport boolean: stepping INTO water dismounts (the horses refuse the
// water), stepping ONTO land leaves the boat beached. The panel never offers
// the invalid option (the terrain-contextual transport row); this seam keeps
// the STORED booleans consistent for the drift paths (the lost deviation lands
// here too — the ACTUAL hex decides). Returns the result flags ONLY when set —
// a plain step's flag-free shape stays byte-for-byte — and HexMap's log lane
// turns them into the step row's authored note.
function clearOutOfContextTransport(tileTerrain, horseback, boat, setHorseback, setBoat) {
  const flags = {};
  if (tileTerrain === 'water') {
    if (horseback) { setHorseback(false); flags.dismounted = true; }
  } else if (boat) {
    setBoat(false); flags.beached = true;
  }
  return flags;
}

// R5/R10 step commit (module helper — the statement-ceiling law): the lost leg
// resolves, the party LANDS on leg.actual, the believed position moves to the
// INTENDED hex either way (a passing roll re-orients, a failing one is exactly
// what the party does NOT know), the day's accrual charges the intended hex
// (the march planned — the deviation is positional only), and the
// out-of-context transport boolean clears at the ACTUAL hex's terrain (a drift
// can land the party in or out of water regardless of the hex it meant). The
// flags ride the step result ONLY when set — HexMap's log lane turns them into
// the step row's authored note.
function commitStepMovement({
  ring, targetHex, tileTerrain, newAccrued, accrued, roads, rivers, characters, hexCols, hexRows,
  terrain, horseback, boat, setHorseback, setBoat,
  onPartyMove, setBelievedPosition, setAccruedCost, setLastMessage,
}) {
  const leg = resolveLostLeg({
    ring, intended: targetHex, intendedTerrain: tileTerrain,
    roads, rivers, characters, hexCols, hexRows, accrued,
  });
  const lostBytes = lostBytesFor(leg.lost);
  onPartyMove(leg.actual);
  setBelievedPosition(targetHex);
  setAccruedCost(newAccrued);
  setLastMessage(null);
  const stepFlags = clearOutOfContextTransport(
    terrainIdFor(terrain, leg.actual), horseback, boat, setHorseback, setBoat);
  return { leg, lostBytes, stepFlags };
}

// R8 camp rations (module helper — the statement-ceiling law): camp consumes
// 1 ration per PC (party size = marching-order count), floored at 0 — the
// pool never goes negative. Returns the post-camp pool so the seam can decide
// the forage enforcement (an empty pool enforces the challenge at camp).
function applyCampRations(partyRations, partySize, setPartyRations) {
  const after = Math.max(0, partyRations - partySize);
  setPartyRations(after);
  return after;
}

// The arm's believed-position byte (R5, Phase 2): a new march starts oriented
// (believed = actual). VALUE-aware probe (the PROBE_FIRST idiom): a trip exit
// parks the key on null (the COMPLETED_TRIP_KEYS retirement), and a present-
// but-null key is not a live face — only a concrete {col,row} survives the arm
// untouched (a mid-trip re-plan never re-orients a lost party; startPlanning
// runs from idle only). Null when there is nothing to stamp.
function believedArmByte(partyPosition) {
  if (!partyPosition) return {};
  if (getStore('campaign').get('travel-believedPosition') != null) return {};
  return { 'travel-believedPosition': partyPosition };
}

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
  if (s.travelMode === MODES.INACTIVE && !s.destination) {
    return null;
  }
  // dailyBudget is NUMERIC at every call site (owner ruling 2026-12-29
  // consolidation): the two raw-init sites carry resolveInitialTravelState's
  // output — its dailyBudget face resolves once at the resolve point — and
  // the two synced-state sites carry useSyncedState's value, which resolves
  // any function default on both miss-legs (useSyncedState.js:34-44). The
  // former typeof-function resolve is retired as provably dead (Class E).
  return {
    travelMode: s.travelMode,
    travelPace: s.travelPace,
    destination: s.destination,
    accruedCost: s.accruedCost,
    dailyBudget: s.dailyBudget,
    dayExhausted: s.dayExhausted,
    forcedMarchHours: s.forcedMarchHours,
    believedPosition: s.believedPosition,
  };
};

const resolveInitialTravelState = (initialTravelState) => {
  const init = initialTravelState || {};
  return {
    travelMode: init.travelMode || MODES.INACTIVE,
    travelPace: init.travelPace || 'normal',
    destination: init.destination || null,
    accruedCost: typeof init.accruedCost === 'number' ? init.accruedCost : 0,
    // The lazy face resolves HERE, once (owner ruling 2026-12-29, "Fix #1"):
    // init is fully NUMERIC for every consumer — the synced-state default,
    // both raw-init publish snapshots, the adoption effect — which retires
    // the typeof-function guards at those seams as provably dead (Class E).
    // lazyDailyBudget is pure (static TRAVEL_PACES table — travelService.js),
    // so eager resolution is byte-identical to the parked getter each
    // consumer used to resolve for itself; a non-numeric face (the unvalidated
    // SSE travelState lane can carry any JSON face) still normalizes to the
    // base exactly as the typeof check always did — never a fabricated default.
    dailyBudget: typeof init.dailyBudget === 'number' ? init.dailyBudget : lazyDailyBudget(),
    dayExhausted: !!init.dayExhausted,
    forcedMarchHours: typeof init.forcedMarchHours === 'number' ? init.forcedMarchHours : 0,
    // R5 (Phase 2): the believed position rides the trip's lifetime — the file
    // carries it once the publisher has stamped a live trip (shape coercion
    // like destination: absent/null reads as no believed face, and the step
    // seam's ring falls back to the actual position until the arm stamps one).
    believedPosition: init.believedPosition || null,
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
// 2026-10-26-D, shared by the quiet-cancel exit): destination describes a
// trip that is over — retaining it left the post-exit bucket self-
// contradictory (travel-mode:inactive next to a live destination, backlog
// 2026-10-26-D), and null-POSTing it only leaves `key: null` ghosts (that
// was the old Cancel face). It is REMOVED from change-data via the per-key
// DELETE lane (same as savePromptService). The local store parks on idle
// bytes with skipSync=true: the DELETE is the only server write for this
// key, so there is no same-tick POST→DELETE ordering hazard, and null (vs
// the mount-time default a bare store.delete would expose) keeps the
// publisher's snapshot null even after a reload-resumed trip arrives.
// `presentOnly` is Cancel's arm-only exit: a trip that never committed a
// plan holds no destination key, and the server honestly 404s DELETEs for
// absent keys (changedata honesty fix 2026-10-30-AO) — loud but correct
// noise for an exit with nothing to remove, so Cancel probes the mirrored
// store and deletes only keys it actually carries. The PROBE-FIRST keys
// (route identity, the open challenge, the event-mod shift) retire VALUE-
// aware on BOTH exits: a trip that never wrote them (or parked a null)
// would honestly 404 an unconditional DELETE.
function removeCompletedTripKeys(campaignName, presentOnly) {
  // NEVER mutate COMPLETED_TRIP_KEYS: build a fresh array every call.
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
    // R5 (Phase 2): the believed position retires with the trip EXACTLY like
    // the destination (COMPLETED_TRIP_KEYS above) — and the null park is what
    // keeps the NEXT arm's value-aware stamp honest: a stale {col,row} left in
    // the store would survive the exit and the new trip would inherit the old
    // march's believed face instead of re-orienting at the party position.
    'travel-believedPosition': null,
    [TRIP_ROUTE_KEY]: null,
    [TRAVEL_ACTIVE_CHALLENGE_KEY]: null,
    [TRAVEL_EVENT_MOD_SHIFT_KEY]: null,
  }, campaignName, true);
  if (!campaignName) return;
  deletable.forEach((key) => {
    fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(key)}`, { method: 'DELETE' })
      .catch((e) => console.error('[useTravelManagement] Failed to clear completed-trip key:', key, e));
  });
}

// R8 (owner ruling 2026-12-27, revised same day) + owner report 2026-12-28:
// party rations are CONSOLIDATED, never GM-set. EVERY arm re-consolidates the
// pool from the party's CURRENT holdings — the players' carried bags (rows
// named "Ration", case-insensitive, counting the ×N itemMeta quantity where
// the sheet stacks it) PLUS the shared party-inventory stash
// (countRationsInPartyItems). The 2026-12-28 report killed the old seed-once
// probe: a pool that never re-counted read rations bought or given after the
// first arm as absent ("gave a player 10 rations → travel mode still said
// 4"), and the stash was never a source at all. The consolidation is a COUNT,
// never a transfer — player bags and the stash stay player/GM-owned, the app
// never mutates either (R8's lane-crossing law stands).
export function countRationsForCharacter(char) {
  const stats = char && (char.computedStats || char);
  const inventory = (stats && stats.inventory) || {};
  // The CARRIED lists are the sheet's own lanes (inventory.equipped +
  // inventory.backpack — CharInventory renders exactly these); stats.equipment
  // is the full equipment CATALOG reference and counts nothing.
  const carried = [].concat(inventory.equipped || [], inventory.backpack || []);
  return carried.reduce((total, raw) => {
    const name = typeof raw === 'string' ? raw : (raw && raw.name);
    if (typeof name !== 'string' || !/ration/i.test(name)) return total;
    return total + rationRowsFor(name, inventory);
  }, 0);
}

// One equipment row's ration count: the ×N quantity the sheet stacks in
// inventory.itemMeta — the app's ONE canonical quantity lane (CharInventory
// renders the ×N suffix from it; quick-build, the party-inventory transfer
// lane and materialComponents all write it). The pre-2026-12-28 read of
// inventory[name] never matched a real char file, so every stack counted as
// 1. Key lookup: exact → case-insensitive → paren-stripped (covers
// quantity-suffixed stored names like "Ration (5)").
function rationRowsFor(name, inventory) {
  const meta = (inventory && inventory.itemMeta) || {};
  const stripped = name.replace(/\s*\(\d+\)\s*$/, '');
  let entry;
  for (const candidate of [name, stripped]) {
    entry = meta[candidate]
      || Object.entries(meta).find(([k]) => k.toLowerCase() === candidate.toLowerCase())?.[1];
    if (entry) break;
  }
  const qty = entry && Number(entry.quantity);
  return Number.isFinite(qty) && qty > 1 ? Math.floor(qty) : 1;
}

// The party STASH's ration count (owner report 2026-12-28): the shared
// inventory ledger's rows named "Ration" (case-insensitive) contribute their
// row quantity alongside the carried bags. Rows arrive normalized (the server
// floors quantity at ≥1); a row without a usable quantity is skipped LOUDLY,
// never guessed.
export function countRationsInPartyItems(items) {
  if (!Array.isArray(items)) {
    console.error('[useTravelManagement] party inventory items missing — stash rations counted as zero:', items);
    return 0;
  }
  return items.reduce((total, item) => {
    const name = item && typeof item.name === 'string' ? item.name : '';
    if (!/ration/i.test(name)) return total;
    const qty = item ? Number(item.quantity) : NaN;
    if (!Number.isFinite(qty) || qty < 1) {
      console.error('[useTravelManagement] party inventory ration row without a usable quantity — skipped:', item);
      return total;
    }
    return total + Math.floor(qty);
  }, 0);
}

// The party pool's arm byte (module helper — owner report 2026-12-28): the
// consolidated holdings (bags + stash) on EVERY arm — the pool is re-counted
// at each travel entry, never seeded once. A null stash count means the party
// inventory never loaded: the seed then degrades to the bags with a LOUD
// error (the pool under-reports the stash, it never fabricates one) — the
// next arm after the inventory loads consolidates the full holdings.
function rationsSeedByte(characters, stashRationCount) {
  if (stashRationCount == null) {
    console.error('[useTravelManagement] party inventory not loaded — the rations pool is seeded from the carried bags ONLY (the stash is NOT counted). Re-arm once the party inventory loads to consolidate the full holdings.');
  }
  const bagCount = characters.reduce((sum, c) => sum + countRationsForCharacter(c), 0);
  return {
    'travel-partyRations': bagCount + (stashRationCount == null ? 0 : stashRationCount),
  };
}

// R6/R8 camp supplies reset (module helper — the statement-ceiling law): the
// pressure climb resets to the opening face, the rations pool consumes (1 per
// PC, floored at 0 — applyCampRations' law), and an EMPTIED pool ENFORCES the
// forage challenge at the camp seam (owner ruling R8: the GM adjudicates it
// through the existing modal lane). An unknown party size (empty marching
// order) consumes nothing and enforces nothing — honest absence. Returns
// whether the enforced forage challenge OPENED — the camp seam stands the
// immediate night watch down when it does (the owed beat rides the instance
// and fires when the foraging adjudication lands). The camp hex's terrain and
// the night watch's owed/force legs ride the enforced instance (owner
// clarification 2027-01-02: the encounter is a camp-night beat that takes
// place after the foraging, when the party is sleeping).
function resetCampSupplies({ partyRations, partySize, setPressureCounter, setPartyRations, challengeLanes, campTerrain, nightWatch }) {
  setPressureCounter(resetPressureCounter());
  const after = applyCampRations(partyRations, partySize, setPartyRations);
  if (after === 0 && partySize > 0) return challengeLanes.openForageChallenge(campTerrain, nightWatch);
  return false;
}

// The day-pool bake byte (module helper — the statement-ceiling law): the arm
// stamps a fresh budget ONLY when the store carries none (the day-pool fold,
// improve 2026-12-05 run-BA: a same-day re-press never re-derives a spent
// day). Empty when the budget is already baked.
function armBudgetByte(budgetBaked, travelPace, weather, rolledWeather, budgetForPace) {
  if (budgetBaked) return {};
  return { 'travel-dailyBudget': budgetForPace(travelPace, rolledWeather ?? weather) };
}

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
function effectiveBudgetForPace(paceId, w) {
  const base = getDailyHexBudget(paceId);
  const mod = w?.budgetMod ?? 1;
  return Math.floor(base * mod);
}

// The step seam's fired-interrupt result: a fired challenge returns the
// modal's instance for the challenge_opened row; a legacy event returns as
// advance_with_event always did.
function firedStepResult(fired) {
  return fired.challenge
    ? { moved: true, challenge: fired.challenge }
    : { moved: true, event: fired.event };
}

// Step-gate helpers: every branch here is a GATE the seam refuses on, never a
// fallback that fabricates a value.
function isHexInBoard(hex, hexCols, hexRows) {
  return hex.col >= 0 && hex.col < hexCols && hex.row >= 0 && hex.row < hexRows;
}

function isAdjacentHex(pos, target) {
  return offsetNeighbors(pos.col, pos.row)
    .some(nb => nb.col === target.col && nb.row === target.row);
}

// Same-tick store read (see the step-seam comment): budget+accrual come
// from the STORE synchronously — a click can arm AND step in one tick and
// the synced React values lag that write. null budget = anomaly (the caller
// refuses loudly, zero writes); accrued absent = 0 is the documented idle
// shape (resolveInitialTravelState's own default).
function resolveStepDayBudget() {
  const bucket = getStore('campaign');
  const budget = bucket.get('travel-dailyBudget');
  if (typeof budget !== 'number') return null;
  const accrued = bucket.get('travel-accruedCost');
  return { budget, accrued: typeof accrued === 'number' ? accrued : 0 };
}

// ONE-HEX FLOOR (owner ruling R3): a positive baked budget smaller than the
// cheapest adjacent step's cost lifts to that cost — mountains/water at slow
// pace can never be a zero-progress day. A zero budget (FM spent to zero)
// keeps the camp law: no floor.
function applyOneHexFloor(budget, cheapest) {
  if (budget <= 0 || cheapest === null) return budget;
  return Math.max(budget, cheapest);
}

// Extreme-weather block copy (null = the cost-null branch was NOT weather):
// Label is "Extreme" (weatherService) — `${label} weather` reads
// "Extreme weather makes travel impossible…" without the old doubled
// word ("Extreme extreme", bug 2026-10-27-G). The panel's extreme-weather
// camp row is the affordance this prompt points at.
function extremeWeatherBlockMessage(weather) {
  if (weather?.moveCostMod !== null) return null;
  return `${weather.label || 'Extreme'} weather makes travel impossible. Camp and wait it out.`;
}

// Step-gate block (module helper — the statement-ceiling law): every refusal
// stepToHex pays, in the SAME order (position/adjacency/open-interrupt guards,
// extreme-weather cost null, the no-baked-budget anomaly, the day-exhausted
// gate). Returns { refusal } for every refusing face, or the resolved economics
// ({ ring, tileTerrain, cost, day, newAccrued }) for the commit block. The
// gates are unchanged bytes — only their home moved (stepToHex stays under its
// ceiling; the commit block below reads the resolved values).
function gateStepMove({
  partyPosition, believedPosition, targetHex, hexCols, hexRows,
  pendingEvent, activeChallenge, terrain, weather, horseback, boat,
  effectiveHexCost, setLastMessage, setDayExhausted, cheapestAdjacentCost,
}) {
  if (!partyPosition || !targetHex) return { refusal: { moved: false } };
  if (!isHexInBoard(targetHex, hexCols, hexRows)) return { refusal: { moved: false } };
  const ring = travelRing(believedPosition, partyPosition);
  if (!isAdjacentHex(ring, targetHex)) return { refusal: { moved: false } };
  // An open interrupt owns the table: resolve the event/challenge first
  // (defense-in-depth — the modal lanes already gate the panel; a direct
  // call must not slip a step past an unresolved adjudication).
  if (pendingEvent || activeChallenge) return { refusal: { moved: false } };
  const key = `${targetHex.col},${targetHex.row}`;
  const tileTerrain = terrain[key] || 'plains';
  const cost = effectiveHexCost(tileTerrain, targetHex.col, targetHex.row,
    { w: weather, hb: horseback, bt: boat });
  if (cost === null) {
    const blockMsg = extremeWeatherBlockMessage(weather);
    if (blockMsg) setLastMessage(blockMsg);
    return { refusal: { moved: false, reason: blockMsg ? 'extreme_weather' : 'blocked' } };
  }
  const day = resolveStepDayBudget();
  if (!day) {
    console.error('[useTravelManagement] stepToHex refused — no travel-dailyBudget in the store (the day was never armed or baked).');
    return { refusal: { moved: false, reason: 'blocked' } };
  }
  const effectiveBudget = applyOneHexFloor(day.budget, cheapestAdjacentCost(ring));
  const newAccrued = day.accrued + cost;
  if (newAccrued > effectiveBudget) {
    setDayExhausted(true);
    setLastMessage(`The party has exhausted their travel budget for the day. Camp for the night or push into forced march?`);
    return { refusal: { moved: false, reason: 'day_exhausted' } };
  }
  return { ring, tileTerrain, cost, day, newAccrued };
}

// Exhaustion-lane roster-name seam (module helper — validate-first, the
// no-fallback law, family #2's proven shape): BOTH exhaustion seams key every
// runtime read/write by char.name, so an entry without a usable non-empty
// string name is refused loudly and skipped — the old `char.name || char`
// fallback leaked the raw object as a store key. One corrupt entry never
// bricks the lane: the seam skips it and the named entries proceed.
function usableRosterName(char, lane) {
  if (!char || typeof char.name !== 'string' || char.name.trim() === '') {
    console.error(`[useTravelManagement] ${lane} skipping a roster entry without a usable name — the exhaustion lane keys every runtime read/write by a non-empty char.name:`, char);
    return null;
  }
  return char.name;
}

export default function useTravelManagement({
  hexCols, hexRows, terrain, partyPosition, onPartyMove, weather,
  monsters, playerLevels, roads = [], rivers = [], characters = [], campaignName = '',
  // R8 (Phase 4): the marching order — the party size camp consumes rations at.
  marchingOrder = [],
  // R7 (Phase 3): the map document's placed-encounter entries — the pressure
  // counter freezes on a hex any placed encounter guards (its roll replaces
  // the random one). Default [] = nothing placed (the random roll stands).
  placedEncounters = [],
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
  const [destination, _setDestinationRaw] = useSyncedState('campaign', 'travel-destination', init.destination, campaignName);
  const [accruedCost, setAccruedCost] = useSyncedState('campaign', 'travel-accruedCost', init.accruedCost, campaignName);
  const [dailyBudget, setDailyBudget] = useSyncedState('campaign', 'travel-dailyBudget', init.dailyBudget, campaignName);
  const [dayExhausted, setDayExhausted] = useSyncedState('campaign', 'travel-dayExhausted', init.dayExhausted, campaignName);
  const [forcedMarchHours, setForcedMarchHours] = useSyncedState('campaign', 'travel-forcedMarchHours', init.forcedMarchHours, campaignName);
  const [lastMessage, setLastMessage] = useSyncedState('campaign', 'travel-lastMessage', null, campaignName);
  const [pendingEvent, setPendingEvent] = useSyncedState('campaign', 'travel-pendingEvent', null, campaignName);
  const [eventFrequency, setEventFrequency] = useSyncedState('campaign', 'travel-eventFrequency', 'normal', campaignName);
  const [rerollsRemaining, setRerollsRemaining] = useSyncedState('campaign', 'travel-rerollsRemaining', 3, campaignName);
  const [horseback, setHorseback] = useSyncedState('campaign', 'travel-horseback', false, campaignName);
  // Boat toggle (owner ruling R4, hex-crawl-travel-rework): aboard a vessel,
  // water hexes cost the flat road/bridge rate. Same change-data-only shape as
  // horseback (never a map-file field) — the cost seam reads it, the panel
  // toggles it.
  const [boat, setBoat] = useSyncedState('campaign', 'travel-boat', false, campaignName);
  // R5 believed position (Phase 2): where the party THINKS it stands while
  // lost. The live lane is change-data (the established trip-key shape — every
  // device's ring/marker/ghost read it through the same SSE lane as the rest
  // of the trip); the map-doc travelState copy (publish snapshot) is the
  // reload-resume lane. Stamped at the arm (oriented), moved to the INTENDED
  // hex on every committed step, and cleared with the trip on both exits
  // (COMPLETED_TRIP_KEYS). The GM's step-adjacency ring rings THIS, never the
  // actual position, while a trip is live.
  const [believedPosition, setBelievedPosition] = useSyncedState('campaign', 'travel-believedPosition', init.believedPosition, campaignName);
  // R6 pressure counter (hex-crawl-travel-rework Phase 3): the quiet-hex climb
  // the frequency die rides — (quiet+1)/dieSize per quiet hex at the pace rate,
  // reset to the opening face on any encounter fire (the lanes hook's single
  // fire lane) or camp. The Events row's base leg and the roll read the SAME
  // breakdown, so display and roll never diverge.
  const [pressureCounter, setPressureCounter] = useSyncedState('campaign', 'travel-pressureCounter', 0, campaignName);
  // R8 party rations pool (hex-crawl-travel-rework Phase 4 + owner report
  // 2026-12-28): the campaign-level counter camp consumes (1 per PC) and the
  // forage challenge refills. The panel row is READ-ONLY for every origin —
  // the pool CONSOLIDATES the carried bags + the party-inventory stash on
  // every arm (rationsSeedByte's law block); the warning banners are
  // consequences, not controls (R13's law).
  const [partyRations, setPartyRations] = useSyncedState('campaign', 'travel-partyRations', 0, campaignName);
  // The stash side of the consolidation (owner report 2026-12-28): the party
  // inventory's ration count — READ-ONLY hook state (the hook never writes
  // the stash; R8's lane-crossing law). Loaded at mount and kept fresh off
  // the inventory-<campaign> SSE lane, read by the arm's seed byte. null =
  // never loaded (an honest unknown — the seed degrades to the bags with a
  // loud error rather than pretending the stash was counted).
  const [stashRationCount, setStashRationCount] = useState(null);
  useEffect(() => {
    if (!campaignName) return undefined;
    let cancelled = false;
    loadInventory(campaignName)
      .then((inv) => { if (!cancelled) setStashRationCount(countRationsInPartyItems(inv.items)); })
      .catch((e) => {
        if (!cancelled) {
          console.error('[useTravelManagement] party inventory load failed — the travel rations will not see the stash until it loads:', e);
          setStashRationCount(null);
        }
      });
    const unsubscribe = subscribeToSSE(campaignName, (event) => {
      if (event?.key !== `inventory-${campaignName}`) return;
      setStashRationCount(countRationsInPartyItems(normalizeInventory(event.data).items));
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [campaignName]);
  // R7 consumed one-shot placement ids (the change-data consume lane — see the
  // key registration note): the live marks over the map document's GM-authored
  // placements. A fired placement's id lands here; the guards/rolls read the
  // consumed marks applied (withConsumedMarks).
  const [consumedPlacements, setConsumedPlacements] = useSyncedState('campaign', 'travel-consumedPlacements', [], campaignName);
  // Party size = the marching-order count (owner ruling R8) — the consumption
  // and forage-refill quantum. An empty order is an unknown party size: the
  // banner/days faces stay honest-absent rather than dividing by zero.
  const partySize = Array.isArray(marchingOrder) ? marchingOrder.length : 0;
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
    travelMode, travelPace, destination,
    accruedCost, dailyBudget, dayExhausted, forcedMarchHours, believedPosition,
  }));
  const fileSettledRef = useRef(false);
  useEffect(() => {
    if (!onTravelStateChange) return;
    const snapshot = buildPublishSnapshot({
      travelMode, travelPace, destination,
      accruedCost, dailyBudget, dayExhausted, forcedMarchHours, believedPosition,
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
  }, [travelMode, travelPace, destination, accruedCost,
      dailyBudget, dayExhausted, forcedMarchHours, believedPosition,
      initialTravelState, onTravelStateChange]);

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
    _setDestinationRaw(init.destination);
    setAccruedCost(init.accruedCost);
    setDailyBudget(init.dailyBudget);
    setDayExhausted(init.dayExhausted);
    setForcedMarchHours(init.forcedMarchHours);
    // R5 (Phase 2): the believed position materializes with the rest of the
    // resumed trip (a file carrying no believed face parks the null — the
    // step seam's ring falls back to the actual position until the next arm).
    setBelievedPosition(init.believedPosition);
  }, [initialTravelState, campaignName, init]); // eslint-disable-line react-hooks/exhaustive-deps

  const isTravelActive = travelMode !== MODES.INACTIVE;


  // Move-COST domain (budget units), NOT hours: accruedCost pairs with
  // getDailyHexBudget (floor(hexesPerHour × 8h)), so 1 unit = one cost-1 hex
  // = the pace's hoursPerHex hours — same pace-table law getHexTravelTime
  // displays (ledger #2007 rate-contradiction: resolved by deleting the dead
  // getTotalTravelTime/getHexMoveCost carriers; this lane never re-derived a
  // rate, it consumes the canonical exports). Boat rides the cost seam (R4):
  // water under a vessel costs the flat road/bridge rate. The three travel
  // modifiers ride ONE mods object ({ w, hb, bt }) — the param ceiling and
  // the "these three always travel together" law in one shape.
  const effectiveHexCost = useCallback((terrainType, col, row, mods) => {
    const base = getHexMoveCost(terrainType, col, row, roads, mods.bt);
    if (base === null) return null;
    const mod = mods.w?.moveCostMod;
    if (mod === null) return null;
    const cost = base * (mod ?? 1);
    return mods.hb ? cost / HORSEBACK_SPEED_MULTIPLIER : cost;
  }, [roads]);

  // The cheapest legal adjacent step's cost (null = no legal step: extreme
  // weather nulls every cost, or the party sits on a board edge with no
  // in-bounds neighbor). Feeds TWO seams that must agree byte-for-byte: the
  // mount dayExhausted derivation and stepToHex's budget gate — both read
  // THIS, never a re-derived neighbor loop.
  const cheapestAdjacentCost = useCallback((pos) => {
    if (!pos) return null;
    const mods = { w: weather, hb: horseback, bt: boat };
    const costs = [];
    for (const nb of offsetNeighbors(pos.col, pos.row)) {
      if (nb.col < 0 || nb.col >= hexCols || nb.row < 0 || nb.row >= hexRows) continue;
      const cost = effectiveHexCost(terrain[`${nb.col},${nb.row}`] || 'plains', nb.col, nb.row, mods);
      if (cost !== null) costs.push(cost);
    }
    return costs.length === 0 ? null : Math.min(...costs);
  }, [hexCols, hexRows, terrain, weather, horseback, boat, effectiveHexCost]);

  // Over-budget mount flag (improve 2026-10-26-E backlog): a stale accruedCost
  // survives trip exits BY DESIGN (same-day trips share the day's budget pool),
  // so the panel could mount (map open, or re-press after a trip exit that
  // landed on an exhausted day) into a state where EVERY step would reject —
  // a dead grid with no exhausted banner, Camp/Forced-March unreachable, until
  // a cancel/re-press or a wasted reject-click flagged dayExhausted. Mirror the
  // step reject-and-flag producer at the mount seam: accrued + the cheapest
  // adjacent-hex entry cost > the EFFECTIVE budget means no legal move remains
  // today, so flag dayExhausted through the SAME synced lane (server-first —
  // change-data + SSE + the publisher's null snapshot gate keep the store and
  // the render byte-consistent). Then the existing TravelPanel gates (banner
  // :exhausted) light up together with no panel change.
  //
  // The budget carries the ONE-HEX FLOOR (owner ruling R3): a mountains/water
  // day at slow pace bakes a budget SMALLER than the cheapest legal step, so
  // the effective budget lifts to the cheapest adjacent step's cost — the
  // party can always make ONE hex of progress (the floor applies only to a
  // positive budget; a forced-march-spent-to-zero day still camps, the FM
  // zero-budget law unchanged). stepToHex's gate reads the SAME
  // cheapestAdjacentCost + floor, so the flag and the press can never
  // disagree. Neighbor economics mirror the engine exactly —
  // `terrain[key] || 'plains'` for in-bounds hexes (API-created maps ship an
  // EMPTY terrain dict; the whole grid plays as plains), and out-of-bounds
  // hexes are not legal steps. Conservative by construction:
  // - some adjacent hex still affordable (accrued + minCost <= effective) →
  //   NEVER flags (a fresh day at accrued 0 cannot trip it either);
  // - extreme weather (every cost null) leaves no affordable cost to compare —
  //   the travel-impossible message lane keeps its lane;
  // - never CLEARS the flag — camp / forced march / pace change own that.
  // Event-driven (deps churn), no game timers.
  useEffect(() => {
    if (dayExhausted || !partyPosition) return;
    // R5: the cheapest legal step rings the BELIEVED position (the same ring
    // the step gate, the preview and the badges read).
    const cheapest = cheapestAdjacentCost(travelRing(believedPosition, partyPosition));
    if (cheapest === null) return;
    const effectiveBudget = dailyBudget > 0 ? Math.max(dailyBudget, cheapest) : dailyBudget;
    if (accruedCost + cheapest > effectiveBudget) {
      setDayExhausted(true);
    }
  }, [dayExhausted, partyPosition, believedPosition, cheapestAdjacentCost, accruedCost,
      dailyBudget, setDayExhausted]);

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
  // R7 (Phase 3): a fired placement consumes its one-shot (the change-data
  // lane — see travel-consumedPlacements' registration note) and resets the
  // pressure climb (owner rulings R6/R7: firing resets the counter). Inlined
  // into the lanes props (the hook body stays under its statement ceiling).
  const challengeLanes = useTravelChallengeLanes({
    campaignName, characters, weather, eventFrequency, travelRoute,
    travelMode, MODES, modeBeforePauseRef,
    setTravelMode, setPendingEvent, setTravelRoute, setLastMessage,
    setAccruedCost, setRerollsRemaining,
    enhanceCombatEvent,
    // R6 (Phase 3): the pressure counter the wander roll climbs from + the
    // reset the owner hook pays on any fired encounter (the synced setter
    // stays with its owner hook; the inline arrow keeps the hook body lean).
    pressureCounter,
    onEncounterFired: () => setPressureCounter(resetPressureCounter()),
    // R8 (Phase 4): the forage refill's party size + the rations pool setter.
    partySize,
    setPartyRations,
    // R7 (Phase 3): the placements the fire lane's placed roll reads + the
    // consumed marks over them + the fired callback (consume the id and reset
    // the pressure climb — inline arrow, the hook body stays lean).
    placedEncounters,
    consumedPlacements,
    onPlacedFired: (entry) => {
      setConsumedPlacements((prev) => {
        const ids = Array.isArray(prev) ? prev : [];
        return ids.includes(entry.id) ? prev : [...ids, entry.id];
      });
      setPressureCounter(resetPressureCounter());
    },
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
  // seed lane committed before the fold. The lastMessage null stays DEFERRED
  // to the plan commit (setDestination/commitRoute), where fresh prose bytes
  // replace it anyway; the trip exit (cancelTravel rides the shared
  // key-removal lane below) already retires the destination key, so a fresh
  // arm never inherits a previous session's route. The bytes land via the
  // batch lane's per-key SSE frames,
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
      // R5 (Phase 2): the arm stamps the BELIEVED position — a new march starts
      // oriented (see believedArmByte's law block above).
      ...believedArmByte(partyPosition),
      // R8 (owner ruling, revised) + owner report 2026-12-28: the party
      // rations pool CONSOLIDATES the players' bags AND the party-inventory
      // stash on EVERY arm (rationsSeedByte's law block); the GM never sets
      // the pool.
      ...rationsSeedByte(characters, stashRationCount),
      // R6 day-pool fold: a fresh budget ONLY when the store carries none.
      ...armBudgetByte(
        hasRuntimeValue('campaign', 'travel-dailyBudget'),
        travelPace, weather, rolledWeather, effectiveBudgetForPace),
    };
    setRuntimeObject('campaign', arm, campaignName);
  }, [campaignName, travelPace, weather, partyPosition, characters, stashRationCount]);

  // Quiet exit (improve 2026-12-05 run-AZ backlog): Cancel used to fire the
  // six-POST storm the arming press had just retired — one wildcard POST
  // per travel byte, six SSE frames, and `key: null` ghosts where the route
  // had lived. The exit now rides
  // its two sibling lanes: ONE batched campaign-bucket record retires the
  // mode, the prose, and the ownership stamp (the batch lane's per-key
  // change-<campaign>-<key> frames are byte-identical to the old POST
  // sequence's, so every other tab still retires its panel and un-arms the
  // toolbar live), and the destination key leaves through the shared proven
  // DELETE lane (removeCompletedTripKeys above the hook). Post-exit the
  // travel-* key set on disk: present — travel-mode 'inactive',
  // travel-lastMessage null, travel-started-by null; absent — destination.
  // Day-state keys (pace, accruedCost, dailyBudget, dayExhausted,
  // forcedMarchHours) survive the exit BY DESIGN (owner ruling 2026-12-27):
  // reopening travel the same day shows the spent budget until Camp or a
  // re-bake seam resets the day. The trip is gone, so ownership releases
  // with it (the batched null byte above is the same payload the old
  // releaseTripOwner lane wrote). The §10.1 phase law is paid separately:
  // this exit never touches the per-key mode setter, so
  // syncSessionPhaseForMode is the seam that hands a travel-owned table
  // back to exploration.
  const cancelTravel = useCallback(() => {
    setRuntimeObject('campaign', {
      'travel-mode': MODES.INACTIVE,
      'travel-lastMessage': null,
      [TRIP_OWNER_KEY]: null,
    }, campaignName);
    removeCompletedTripKeys(campaignName, true);
    syncSessionPhaseForMode(campaignName, MODES.INACTIVE);
  }, [campaignName]);

  // Destination set (the route ADVISOR's target — owner ruling R1: the
  // destination no longer generates a path; the GM steps the party hex by
  // hex). The advisor lanes (useTravelRoutePlanning) call this for the
  // journeyChoices-off face and as the commit's target byte; the full plan
  // lands in ONE batched campaign-bucket write — the deferred null resets
  // ride here, retired by the destination bytes that precede them (lastMessage
  // nulls the previous session's prose before a fresh plan). Mode is included
  // even when the tool already armed PLANNING: a mid-trip re-plan flips a
  // paused/traveling mode back to planning through the SAME single write.
  const setDestination = useCallback((to) => {
    if (!partyPosition) return;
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
      'travel-lastMessage': null,
      'travel-mode': MODES.PLANNING,
    }, campaignName);
    if (carriedRoute) {
      setRuntimeObject('campaign', { [TRIP_ROUTE_KEY]: null }, campaignName, true);
      fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/${encodeURIComponent(TRIP_ROUTE_KEY)}`, { method: 'DELETE' })
        .catch((e) => console.error('[useTravelManagement] Failed to retire the route identity:', e));
    }
  }, [partyPosition, campaignName]);

  // Route-commit (travel-route-choices plan, R1 manual-step model): the
  // corridor's IDENTITY rides the trip's lifetime (the event-roll archetype
  // bias, the knowledge hooks, the journeyChallenge slot) and the destination
  // byte records WHERE the advisor aimed — but NO path: the party still steps
  // hex by hex under GM command (owner ruling 2026-12-27). The corridor hexes
  // stay ephemeral candidate content (the picker's lines/est-hours); the
  // committed face reads identity only. The quiet-arming deferred resets ride
  // this same single write (a mid-trip re-plan replaces the previous route
  // identity in the same batch). The persisted identity is exactly the plan's
  // shape — { id, name, archetype, danger, knowledge, journeyChallenge }.
  const commitRoute = useCallback((route) => {
    if (!partyPosition) return false;
    if (!route || typeof route !== 'object' || !Array.isArray(route.hexes) || route.hexes.length < 2) return false;
    const destination = route.hexes[route.hexes.length - 1];
    setRuntimeObject('campaign', {
      'travel-destination': { col: destination.col, row: destination.row },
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

  // ── Pre-commit READ seams (owner rulings R11+R12, hex-crawl-travel-rework
  // Phase 1.5) — the panel's hover row and the map's step-cost badges consume
  // THESE, so the economics live in ONE place (the panel never re-derives
  // cost). Both ride the SAME cost + one-hex-floor formula and the SAME
  // store-synchronous budget read as stepToHex (byte-agreement by
  // construction: a hover/press can land in the same tick as the arm). null
  // / [] is an honest absence — no position, no baked budget, extreme weather
  // (every cost null), or a non-adjacent target — never a fabricated number
  // (no-fallback law). Pure reads: zero writes.
  const stepPreview = useCallback((targetHex) => {
    if (!partyPosition || !targetHex) return null;
    if (!isHexInBoard(targetHex, hexCols, hexRows)) return null;
    const ring = travelRing(believedPosition, partyPosition);
    if (!isAdjacentHex(ring, targetHex)) return null;
    const key = `${targetHex.col},${targetHex.row}`;
    const cost = effectiveHexCost(terrain[key] || 'plains', targetHex.col, targetHex.row,
      { w: weather, hb: horseback, bt: boat });
    if (cost === null) return null;
    const day = resolveStepDayBudget();
    if (!day) return null;
    const effectiveBudget = applyOneHexFloor(day.budget, cheapestAdjacentCost(ring));
    const remaining = effectiveBudget - day.accrued;
    return { cost, effectiveBudget, remaining, exceeds: cost > remaining };
  }, [partyPosition, believedPosition, hexCols, hexRows, terrain, weather, horseback, boat,
      effectiveHexCost, cheapestAdjacentCost]);

  // The adjacent-hex cost entries for the map's step-cost badges (R12 — the
  // shared decision face: the players declare the next hex, so every option's
  // price is visible before anyone commits). One entry per in-bounds adjacent
  // hex with a legal cost, ringed around the party's position (Phase 2 swaps
  // the ring to the BELIEVED position). Neighbor economics mirror
  // cheapestAdjacentCost exactly — `terrain[key] || 'plains'` for in-bounds
  // hexes, out-of-bounds are not legal steps.
  const stepCostEntries = useCallback(() => {
    if (!partyPosition) return [];
    const day = resolveStepDayBudget();
    if (!day) return [];
    const ring = travelRing(believedPosition, partyPosition);
    const effectiveBudget = applyOneHexFloor(day.budget, cheapestAdjacentCost(ring));
    const remaining = effectiveBudget - day.accrued;
    const mods = { w: weather, hb: horseback, bt: boat };
    const entries = [];
    for (const nb of offsetNeighbors(ring.col, ring.row)) {
      if (nb.col < 0 || nb.col >= hexCols || nb.row < 0 || nb.row >= hexRows) continue;
      const cost = effectiveHexCost(terrain[`${nb.col},${nb.row}`] || 'plains', nb.col, nb.row, mods);
      if (cost === null) continue;
      entries.push({ hex: nb, cost, exceeds: cost > remaining });
    }
    return entries;
  }, [partyPosition, believedPosition, hexCols, hexRows, terrain, weather, horseback, boat,
      effectiveHexCost, cheapestAdjacentCost]);

  // THE step seam (owner ruling R1, hex-crawl-travel-rework): the GM clicks an
  // ADJACENT hex and the party steps there — no destination, no path, no
  // arrival. Travel ends only by closing the panel (cancelTravel); the day's
  // budget accrues here and survives panel close/reopen until Camp or a
  // re-bake seam resets it.
  //
  // Same-tick arm+step: the first step of a trip can land in the SAME tick as
  // startPlanning's batched arm (one click on an adjacent hex both arms and
  // steps), and the synced React values lag that store write — so the budget
  // and accrual read the STORE synchronously (the same authority the adoption
  // lane treats as the resume source). Accrued absent = 0 is the documented
  // idle shape (resolveInitialTravelState's own default); a budget key absent
  // at step time is a genuine anomaly (every arm/camp/pace/FM seam bakes one)
  // — refuse loudly, zero writes, never fabricate a budget (no-fallback law).
  const stepToHex = useCallback((targetHex) => {
    // The gate block (gateStepMove's law block above): every refusal face in
    // the same order, then the resolved economics for the commit block.
    const gate = gateStepMove({
      partyPosition, believedPosition, targetHex, hexCols, hexRows,
      pendingEvent, activeChallenge: challengeLanes.activeChallenge,
      terrain, weather, horseback, boat, effectiveHexCost,
      setLastMessage, setDayExhausted, cheapestAdjacentCost,
    });
    if (gate.refusal) return gate.refusal;
    const { ring, tileTerrain, day, newAccrued } = gate;

    // R5 lost leg + R10 mutual exclusion (commitStepMovement's law block
    // above): the roll reads the INTENDED hex's terrain; the party lands on
    // leg.actual and the believed position moves to the intended hex either way.
    const { leg, lostBytes, stepFlags } = commitStepMovement({
      ring, targetHex, tileTerrain, newAccrued, accrued: day.accrued,
      roads, rivers, characters, hexCols, hexRows, terrain,
      horseback, boat, setHorseback, setBoat,
      onPartyMove, setBelievedPosition, setAccruedCost, setLastMessage,
    });

    // The ONE fire lane (travel-events-expansion plan §1/§4): the journey
    // slot has priority over the wander roll; the wander roll is the SAME
    // shared formula the TravelPanel Events row reads (frequency + terrain +
    // weather + route archetype + the live event-mod shift) with the dedupe /
    // re-skin pool pick. A fired challenge returns to HexMap for its
    // challenge_opened row; a legacy event returns as advance_with_event
    // always did.
    const fired = challengeLanes.fireTravelInterrupt({ terrain: tileTerrain, nextHex: targetHex });
    // The hex just entered spent one step of the live encounter-mod shift (the
    // roll above read the PRE-decrement value — the entered hex WAS shifted).
    challengeLanes.consumeEventModShift();
    if (fired) {
      // R7 (Phase 3): a fired PLACEMENT rides the step result as its own face
      // (HexMap's encounter-start lane reads it); challenge/event fires keep
      // their long-standing shapes.
      if (fired.placed) {
        return { moved: true, actual: leg.actual, placed: fired.placed, ...lostBytes, ...stepFlags };
      }
      return { ...firedStepResult(fired), actual: leg.actual, ...lostBytes, ...stepFlags };
    }

    // R6 (owner ruling 2026-12-27): a QUIET hex climbs the pressure counter one
    // face per the pace rate — frozen on a hex any placed encounter guards (R7:
    // its proximity roll replaced this one). The reset on fire rides the lanes
    // hook's single fire lane; camp rides forceCamp.
    advancePressureSeam({
      placedEncounters, consumedPlacements, targetHex, counter: pressureCounter,
      travelPace, eventFrequency, setPressureCounter,
    });

    // L5 §10.1: the party is now MOVING (this step neither stopped for an
    // event nor ended a trip) — the missing producer for MODES.TRAVELING. The
    // setter wrapper arms sessionState.phase='travel' exactly once
    // (sessionService dedupes same-phase writes) and cancelTravel returns it
    // to exploration through the phase-ownership guard. Placed AFTER the fired
    // early return so a step never double-writes travel-mode in one tick
    // (same-endpoint POSTs can race); one mode write per step, and the guard
    // skips same-value churn.
    if (travelMode !== MODES.TRAVELING) setTravelMode(MODES.TRAVELING);

    return { moved: true, actual: leg.actual, ...lostBytes, ...stepFlags };
  }, [partyPosition, believedPosition, hexCols, hexRows, pendingEvent, challengeLanes, terrain,
      effectiveHexCost, weather, horseback, boat, cheapestAdjacentCost,
      onPartyMove, setAccruedCost, setDayExhausted, setLastMessage, travelMode,
      setTravelMode, setHorseback, setBoat, setBelievedPosition, roads, rivers, characters,
      placedEncounters, consumedPlacements, pressureCounter, travelPace, eventFrequency, setPressureCounter]);

  // weatherOverride: see changePace above — Camp regenerates weather in the
  // same tick, so the caller passes the NEW day's roll for the budget write.
  // Returns the FIRED night encounter (or null), so the caller's log lane can
  // mint the ambush row.
  //
  // The night watch's EXHAUSTION GATE (owner clarification 2027-01-02): the
  // roll fires ONLY when the party camps an EXHAUSTED day — "chose camp
  // instead of risking exhaustion" (the banner moment). A healthy-day camp
  // (or a weather-blocked camp) refreshes the day with no night beat. When the
  // watch is owed AND the enforced forage challenge opened, the beat rides the
  // instance and fires when the foraging adjudication lands (the encounter is
  // a camp-night beat that takes place after the foraging, while the party
  // sleeps) — the GM's force arm (forceCampNightWatch, on the camp modal)
  // marks that owed beat forced. Otherwise the watch rolls now at the camp hex
  // (the roll is the app's SUGGESTION — the fired encounter's dialog carries
  // the GM's Accept/Skip override).
  const forceCamp = useCallback((weatherOverride) => {
    // The pre-reset face — the camp press reads the day state it is resolving.
    const wasExhausted = dayExhausted;
    setAccruedCost(0);
    setDayExhausted(false);
    setDailyBudget(effectiveBudgetForPace(travelPace, weatherOverride ?? weather));
    setRerollsRemaining(3);
    // The camp hex's terrain (the night watch's roll target AND the enforced
    // forage instance's terrain face) — read ONCE at the camp seam.
    const campTerrain = partyPosition ? terrainIdFor(terrain, partyPosition) : null;
    // R6/R8 (resetCampSupplies' law block): the pressure climb resets, the
    // rations pool consumes, an emptied pool enforces the forage challenge —
    // the owed night beat rides the enforced instance when the watch is owed.
    const forageOpened = resetCampSupplies({
      partyRations, partySize, setPressureCounter, setPartyRations,
      challengeLanes, campTerrain, nightWatch: wasExhausted,
    });
    setPendingEvent(null);
    setForcedMarchHours(0);
    // The owed watch with no enforced forage between it and the night: roll
    // now. The enforced-forage face leaves the beat on the instance (the
    // resolve lane fires it). A non-exhausted camp rolls NOTHING.
    const night = (wasExhausted && !forageOpened)
      ? challengeLanes.rollCampEncounter({ terrain: campTerrain })
      : null;
    const nightEvent = night?.event ?? null;
    // An OPEN challenge holds the pause through the camp (travel-events-
    // expansion plan): the adjudication waits indefinitely — camping refreshes
    // the day, it does not resolve the challenge. The mode restore stays
    // reserved for the no-challenge PAUSED face (the legacy event lane) AND
    // stands down when the night watch fired (pauseForEvent already parked the
    // pause — one mode write per tick, the stepToHex law).
    if (travelMode === MODES.PAUSED && !challengeLanes.activeChallenge && !nightEvent) setTravelMode(MODES.PLANNING);
    // The watch's fire spoke the ambush line (the fire lane's idiom) — the
    // day-dawns line is the DECLINED face only.
    if (!nightEvent) setLastMessage('A new day dawns. Travel budget refreshed.');
    return nightEvent;
  }, [travelPace, effectiveBudgetForPace, weather, travelMode, challengeLanes, partyRations, partySize, setPressureCounter, setPartyRations, partyPosition, terrain, dayExhausted]); // eslint-disable-line react-hooks/exhaustive-deps

  const partyHasMaxExhaustion = useCallback(() => {
    return characters.some(char => {
      // Validate-first (no-fallback law): a nameless entry has no store key to
      // read — it is loudly skipped, never keyed by its raw object.
      const name = usableRosterName(char, 'partyHasMaxExhaustion');
      if (name === null) return false;
      const level = getRuntimeValue(name, 'exhaustionLevel');
      return (typeof level === 'number' ? level : 0) >= EXHAUSTION_LEVELS;
    });
  }, [characters]);

  const addExhaustionToAll = useCallback(() => {
    characters.forEach(char => {
      // Validate-first (no-fallback law): a nameless entry is loudly skipped
      // with ZERO writes — its raw object is never a store key.
      const name = usableRosterName(char, 'addExhaustionToAll');
      if (name === null) return;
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
    // B7-A #47 (2026-12-20): no lazy-getter defense here — the SYNCED dailyBudget is provably numeric at every press (since the 2026-12-29 consolidation resolveInitialTravelState resolves the lazy face once at the resolve point, so no function default is ever parked; useSyncedState.js:34-44 resolves any function default on both miss-legs regardless).
    const penalizedBudget = applyExhaustionSpeedPenaltyToBudget(dailyBudget, 1);
    if (penalizedBudget === dailyBudget) {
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
    setLastMessage(`Forced march — 1 exhaustion added to all party members. Daily budget reduced from ${dailyBudget} to ${penalizedBudget} hex${penalizedBudget === 1 ? '' : 'es'}.`);
    return true;
  }, [partyHasMaxExhaustion, addExhaustionToAll, dailyBudget, forcedMarchHours]); // eslint-disable-line react-hooks/exhaustive-deps

  // The party's hex IS the position now (owner ruling R1: no path — the step
  // seam moves partyPosition directly). Phase 2 splits this into believed vs
  // actual when the party is lost; until then the two are one byte.
  const currentPosition = partyPosition || null;

  const paceInfo = TRAVEL_PACES.find(p => p.id === travelPace) || TRAVEL_PACES[1];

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
    // no frequency roll involved, so it passes bypassFrequency like the
    // provoke lane does; a deliberate re-roll always fires when the pool is
    // non-empty). The re-roll charge is consumed ONLY when something fired
    // (an empty/declined pool keeps the charge honest).
    const fired = challengeLanes.fireTravelInterrupt({ terrain: tileTerrain, bypassFrequency: true });
    if (!fired) return null;
    setRerollsRemaining(prev => prev - 1);
    // A re-roll that lands on a CHALLENGE opens the modal: the legacy pending
    // event it replaces is consumed (the challenge is the interrupt now).
    if (fired.challenge) setPendingEvent(null);
    return fired;
  }, [rerollsRemaining, currentPosition, partyPosition, terrain, challengeLanes, setPendingEvent]); // eslint-disable-line react-hooks/exhaustive-deps

  // GM encounter tuning (owner request 2027-01-02): the dialog's roster
  // steppers nudge one species' count before Accepting. The recompute lives in
  // tuneEncounterRoster (the ONE canonical math — qty clamp, totalXP, the
  // Medium-band difficulty label, prose-follows-roster); this lane is the
  // store seam: a refused tune changes NOTHING (the hook returns false and the
  // pending event is untouched), an accepted tune rides the SAME synced key
  // every device reads — the shared travel-pendingEvent — so the adjusted
  // roster is what Accept spawns on every tab (and what visitor tabs SEE,
  // read-only: their combat Accept stays GM-gated).
  // Stale-base law (bug-travel-event-tune-multi-apply): the tune's base is
  // re-read from the LIVE store at press time — the render-time closure alone
  // is never trusted. A re-entry path that re-applies the tune against stale
  // closure bytes is refused inside the canonical recompute (loud, zero
  // writes) instead of re-incrementing whatever the closure happens to hold.
  const adjustPendingEventMonster = useCallback((rowIndex, delta) => {
    const stored = getRuntimeValue('campaign', 'travel-pendingEvent');
    const tuned = tuneEncounterRoster(pendingEvent, rowIndex, delta, playerLevels, stored);
    if (!tuned) return false;
    setPendingEvent(tuned);
    return true;
  }, [pendingEvent, playerLevels, setPendingEvent]);

  return {
    travelMode,
    travelPace,
    destination,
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
    paceInfo,
    horseback,
    boat,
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
    // The camp modal's GM force door (owner clarification 2027-01-02): arm the
    // owed night watch's forced encounter on the open camp instance.
    forceCampNightWatch: challengeLanes.forceCampNightWatch,
    provokeEvent: challengeLanes.provokeEvent,
    proposedBy: tripStampLabel(tripOwnerStampValue),
    MODES,
    startPlanning,
    cancelTravel,
    setDestination,
    commitRoute,
    rollRouteKnowledge,
    // R10 (owner 2026-12-27): the terrain-contextual transport row sets the
    // booleans directly (Walking|Horseback on land, Swimming|Boat on water —
    // the invalid-context option is never rendered). The mutual-exclusion
    // invariant is enforced at the step seam, not here.
    setHorseback,
    setBoat,
    // R11+R12 pre-commit read seams: the hover step preview + the adjacent-
    // hex cost badge entries (the SAME cost+floor formula as the step seam).
    stepPreview,
    stepCostEntries,
    // R6 (Phase 3): the pressure counter — the Events row's base leg and the
    // roll read the same breakdown (display-and-roll-never-diverge).
    pressureCounter,
    // R8 (Phase 4): the party rations pool — the panel row sets it, camp
    // consumes it, the forage challenge refills it (every origin reads it).
    partyRations,
    setPartyRations,
    partySize,
    // R5 (Phase 2): the believed position + its setter — the GM marker-drag
    // re-orients through it (a deliberate GM reposition is never lost).
    believedPosition,
    setBelievedPosition,
    changePace,
    stepToHex,
    forceCamp,
    forcedMarch,
    acceptEvent,
    skipEvent,
    rerollEvent,
    adjustPendingEventMonster,
    setEventFrequency,
    setLastMessage,
  };
}
