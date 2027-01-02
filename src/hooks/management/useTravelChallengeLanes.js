import { useCallback, useEffect, useState } from 'react';
import { useSyncedState } from '../runtime/useSyncedState.js';
import { getRuntimeValue, getStore, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { EXHAUSTION_LEVELS } from '../../services/campaign/travelService.js';
import { hasSelfRestoration } from '../../services/combat/automation/automationService.js';
import { shouldTriggerEvent } from '../../services/campaign/randomEventService.js';
import { placedEncountersInRadius, placedEncounterRollFires, withConsumedMarks } from '../../services/maps/placedEncounters.js';
import { rollDie } from '../../services/dice/diceRoller.js';
import {
  pickTravelEvent,
  pickJourneyChallenge,
  journeySlotHex,
  promiseHookGranted,
  buildChallengeInstance,
  determineChallengeOutcome,
  outcomeEffects,
  summarizeEffects,
  routeArchetypeOf,
  readEventModShift,
  eventModShiftValue,
  abilityModifierFor,
} from '../../services/campaign/travelEventPool.js';
import { loadTravelEvents, loadTravelChallenges } from '../../services/ui/dataLoader.js';

/**
 * Travel challenge lanes (travel-events-expansion plan, 2026-12-10 program) —
 * the shared-key state machine behind the wander-event expansion. Split out of
 * useTravelManagement (its statement ceiling) because the challenge subsystem
 * is one coherent concern: its three keys, the fire lane the advance/re-roll/
 * provoke seams share, and the roll/resolve lanes the modal drives.
 *
 * Keys (all campaign-scoped change-data, SSE-synced to every device):
 *  - `travel-activeChallenge` (object|null) — the TRIP-scoped interrupt: the
 *    same one-interrupt-at-a-time seam as travel-pendingEvent. A challenge
 *    open when the trip ends retires with it (the exits' probe-first lane).
 *  - `travel-eventsUsed` (array) — the PER-CAMPAIGN dedupe ledger (§3): every
 *    fired event/challenge id, appended at fire time. SURVIVES trips and camp
 *    ("nothing repeats within a campaign" — a per-trip ledger would gut it);
 *    only an Admin change-data wipe clears it.
 *  - `travel-eventModShift` ({ shift, hexes }|null) — the trip-scoped
 *    encounter-chance shift a challenge outcome grants "for the next N hexes"
 *    (decremented at every advance seam; the roll reads it through the SAME
 *    eventChanceBreakdown the TravelPanel Events row displays).
 *
 * The challenge WAITS INDEFINITELY (adjudication-prompt law): no timers, no
 * auto-resolve. Rolls are event-driven writes to the shared key; the outcome
 * is DETERMINED at a threshold but APPLIED only by the GM's adjudicate/confirm
 * press (Phase 1: GM-driven — owner ruling 2026-12-09).
 */
export const TRAVEL_ACTIVE_CHALLENGE_KEY = 'travel-activeChallenge';
export const TRAVEL_EVENTS_USED_KEY = 'travel-eventsUsed';
export const TRAVEL_EVENT_MOD_SHIFT_KEY = 'travel-eventModShift';

// R8 (Phase 4): the enforced forage challenge's row id (travel-challenges.json
// — owner ruling: a data row adjudicated through the existing lane, GM-driven).
const FORAGE_CHALLENGE_ID = 'wilderness-forage';

// The journey slot's challenge instance (pure reads — the writes stay in the
// fire lane): the slot hex match + the set-piece pick (set-piece first, then
// any unused challenge the terrain hosts; null declines) + the archetype-
// knowledge promise hook's granted success. Module function — keeps the fire
// lane inside its complexity ceiling.
function journeySlotInstance({ travelRoute, nextHex, fireTerrain, challengeRows, usedIds }) {
  const slot = nextHex ? journeySlotHex(travelRoute) : null;
  if (!slot || slot.col !== nextHex.col || slot.row !== nextHex.row) return null;
  const def = pickJourneyChallenge({ terrain: fireTerrain, challengeRows, usedIds });
  if (!def) return null;
  return buildChallengeInstance(def, {
    source: 'journey',
    terrain: fireTerrain,
    startSuccesses: promiseHookGranted(travelRoute) ? 1 : 0,
  });
}

// Challenge-lane roster-name seam (module helper — validate-first, the
// no-fallback law, family #2's proven shape): the attempt gate AND both
// outcome lanes key every identity/read/write by char.name, so an entry
// without a usable non-empty string name is refused loudly and skipped — the
// old `char.name || char` / `(c?.name || c)` fallbacks leaked the raw object
// as a store key or matched it BY REFERENCE. One corrupt entry never bricks
// the lane: the seam skips it and the named entries proceed.
function usableRosterName(char, lane) {
  if (!char || typeof char.name !== 'string' || char.name.trim() === '') {
    console.error(`[useTravelChallengeLanes] ${lane} skipping a roster entry without a usable name — the challenge lane keys every identity and runtime read/write by a non-empty char.name:`, char);
    return null;
  }
  return char.name;
}

// The attempt gate (module): the once-per-character-per-challenge law + the
// roster/stats/roll-shape checks — { refused: reason } on any violation (the
// refusal carries the VISIBLE reason the verification matrix demands), else
// the resolved { approach, modifier }. Module function — the roll lane stays
// inside its complexity ceiling.
function gateAttempt(instance, approachIndex, roll, roster, characterName) {
  if (!instance || typeof instance !== 'object') return { refused: 'No challenge is open.' };
  if (instance.outcome) return { refused: 'The outcome is already determined.' };
  const approach = Array.isArray(instance.approaches) ? instance.approaches[approachIndex] : null;
  if (!approach) return { refused: 'Unknown approach.' };
  if (!Number.isInteger(roll) || roll < 1 || roll > 20) return { refused: 'Malformed roll.' };
  // Validate-first (no-fallback law): the attempt identity lane matches by a
  // usable non-empty string name — a corrupt characterName is refused here,
  // and a roster entry without a usable name can never match (the old
  // `(c?.name || c)` fallback compared the raw object, which could match a
  // leaked object identity BY REFERENCE).
  if (typeof characterName !== 'string' || characterName.trim() === '') {
    return { refused: 'No usable character name for this attempt.' };
  }
  const character = roster.find((c) => usableRosterName(c, 'gateAttempt') === characterName);
  if (!character) return { refused: `${characterName} is not in the party.` };
  if ((instance.attempts || []).some((a) => a.character === characterName && a.approachIndex === approachIndex)) {
    return { refused: `${characterName} has already tried this approach.` };
  }
  const modifier = abilityModifierFor(character.computedStats, approach.ability);
  if (modifier === null) return { refused: `${characterName}'s stats are still loading.` };
  return { approach, modifier };
}

export default function useTravelChallengeLanes({
  campaignName, characters, weather, eventFrequency, travelRoute,
  travelMode, MODES, modeBeforePauseRef,
  setTravelMode, setPendingEvent, setTravelRoute, setLastMessage,
  setAccruedCost, setRerollsRemaining,
  enhanceCombatEvent,
  // R6 (hex-crawl-travel-rework Phase 3): the quiet-hex pressure counter the
  // wander roll climbs from, and the reset callback the owner hook pays on any
  // fired encounter (the counter's synced setter stays with its owner hook).
  pressureCounter, onEncounterFired,
  // R8 (Phase 4): the party size the forage refill pays at, and the rations
  // pool's synced setter (the owner hook owns the key; the forage success
  // effect writes through it).
  partySize, setPartyRations,
  // R7 (Phase 3): the map document's placed-encounter entries + the consumed
  // one-shot ids over them + the fired callback (the owner hook consumes the
  // id and resets the pressure climb).
  placedEncounters, consumedPlacements, onPlacedFired,
}) {
  const [activeChallenge, setActiveChallenge] = useSyncedState('campaign', TRAVEL_ACTIVE_CHALLENGE_KEY, null, campaignName);
  const [eventsUsed, setEventsUsed] = useSyncedState('campaign', TRAVEL_EVENTS_USED_KEY, [], campaignName);
  const [eventModShift, setEventModShift] = useSyncedState('campaign', TRAVEL_EVENT_MOD_SHIFT_KEY, null, campaignName);

  // The event content pools (plan §2): static /data/ content (not game state),
  // warmed at mount through the cached loaders — fail-loud [] declines the
  // feature honestly (no events fire on an unreadable pool; the console.error
  // is the signal). A first advance inside the fetch window simply finds none.
  const [eventPools, setEventPools] = useState({ events: [], challenges: [] });
  useEffect(() => {
    let cancelled = false;
    Promise.all([loadTravelEvents(), loadTravelChallenges()]).then(([events, challenges]) => {
      if (!cancelled) setEventPools({ events, challenges });
    });
    return () => { cancelled = true; };
  }, []);

  // Remember the mode an interrupt (event OR challenge) pauses — ONE law for
  // both park lanes (the first interrupt of a pause records; a second while
  // already PAUSED keeps the original memory, so the resume always returns to
  // the mode BEFORE the first interruption).
  const rememberInterruptedMode = useCallback(() => {
    if (travelMode !== MODES.PAUSED) modeBeforePauseRef.current = travelMode;
  }, [travelMode, MODES, modeBeforePauseRef]);

  // Park travel for a spawned legacy event (the pendingEvent lane's seam).
  const pauseForEvent = useCallback((event) => {
    rememberInterruptedMode();
    setPendingEvent(event);
    setTravelMode(MODES.PAUSED);
  }, [rememberInterruptedMode, setPendingEvent, setTravelMode, MODES]);

  // Open a journey CHALLENGE (plan §1): the same one-interrupt-at-a-time seam
  // — the mode is remembered and parked, but the interrupt rides
  // travel-activeChallenge (the shared modal's source), never pendingEvent.
  const openChallenge = useCallback((instance) => {
    rememberInterruptedMode();
    setActiveChallenge(instance);
    setTravelMode(MODES.PAUSED);
  }, [rememberInterruptedMode, setActiveChallenge, setTravelMode, MODES]);

  // The per-campaign dedupe ledger (§3): every fired event/challenge id is
  // recorded ONCE at fire time (the picker filters used ids, so a ledger id is
  // never picked twice; the guard keeps a double-fire honest rather than
  // duplicating the row).
  const recordEventUsed = useCallback((id) => {
    if (!id) return;
    setEventsUsed((prev) => {
      const used = Array.isArray(prev) ? prev : [];
      return used.includes(id) ? prev : [...used, id];
    });
  }, [setEventsUsed]);

  /**
   * The ONE fire lane (plan §1/§4): pick + open, shared by the advance seam
   * (journey-slot check + frequency-gated wander roll), the re-roll and the
   * GM's Provoke (both bypass the frequency roll). Returns `{ challenge }`
   * (the modal's instance — openChallenge parked the pause), `{ event }` (the
   * legacy pendingEvent lane — pauseForEvent parked it), or null when nothing
   * fired (pool declined / roll failed).
   *
   * The journeyChallenge slot (travel-route-choices plan §4 interlock) has
   * PRIORITY over the wander roll: landing on the route's set-piece hex fires
   * the slot's challenge, the promise hook grants its starting success, and
   * the slot is stamped spent on the committed route (one fire per commit —
   * the knowledge-stamp precedent). Logging belongs to the CALLER (HexMap owns
   * the log lane); this lane writes only store state.
   */
  const fireTravelInterrupt = useCallback(({ terrain: fireTerrain, nextHex = null, bypassFrequency = false }) => {
    // 1. Journey set-piece slot (advance only — nextHex is the hex just entered).
    const slotInstance = journeySlotInstance({
      travelRoute, nextHex, fireTerrain,
      challengeRows: eventPools.challenges, usedIds: eventsUsed,
    });
    if (slotInstance) {
      recordEventUsed(slotInstance.id);
      if (travelRoute) setTravelRoute({ ...travelRoute, journeyChallenge: null });
      openChallenge(slotInstance);
      // R6: any encounter firing resets the pressure climb to the opening face.
      onEncounterFired();
      return { challenge: slotInstance };
    }

    // 1.5 R7 placed encounters (owner ruling 2026-12-27): a placement guarding
    // the entered hex REPLACES the wander roll for it — never additive. The
    // proximity roll is a d4 against the falloff numerator (4/4 exact, 3/4
    // adjacent, 2/4 two out); a fired placement consumes its one-shot and
    // resets the pressure climb (the owner hook's callback) and returns to the
    // caller's encounter-start lane; a FAILED placed roll ends the hex with no
    // wander roll standing in (the placement owns the hex's roll).
    if (nextHex) {
      const guarded = placedEncountersInRadius(withConsumedMarks(placedEncounters, consumedPlacements), nextHex)[0];
      if (guarded) {
        if (!placedEncounterRollFires(guarded.chance, rollDie(4))) return null;
        onPlacedFired(guarded.entry);
        return { placed: guarded.entry };
      }
    }

    // 2. The wander roll — the SAME shared formula the TravelPanel Events row
    //    reads (frequency die + the quiet-hex pressure climb + terrain +
    //    weather + route archetype + the live event-mod shift), then the
    //    dedupe/re-skin pool pick.
    const routeArchetype = routeArchetypeOf(travelRoute);
    const fires = bypassFrequency
      || shouldTriggerEvent(fireTerrain, weather, eventFrequency, {
        routeArchetype,
        eventModShift: eventModShiftValue(eventModShift),
        pressureQuietHexes: pressureCounter,
      });
    if (!fires) return null;
    const picked = pickTravelEvent({
      terrain: fireTerrain,
      routeArchetype,
      eventRows: eventPools.events,
      challengeRows: eventPools.challenges,
      usedIds: eventsUsed,
    });
    if (!picked) return null;
    const { instance } = picked;

    if (instance.type === 'challenge') {
      recordEventUsed(instance.id);
      openChallenge(instance);
      // R6: any encounter firing resets the pressure climb to the opening face.
      onEncounterFired();
      return { challenge: instance };
    }
    const event = enhanceCombatEvent(instance, fireTerrain);
    recordEventUsed(instance.id);
    pauseForEvent(event);
    setLastMessage(`⚡ ${event.title}`);
    // R6: any encounter firing resets the pressure climb to the opening face.
    onEncounterFired();
    return { event };
  }, [
    weather, eventFrequency, travelRoute, eventPools, eventsUsed, eventModShift,
    enhanceCombatEvent, pauseForEvent, openChallenge, recordEventUsed,
    setTravelRoute, setLastMessage, pressureCounter, onEncounterFired,
    placedEncounters, consumedPlacements, onPlacedFired,
  ]);

  // The eventModShift decrement (advance seam): one hex of the shift spent per
  // successful move; the last hex consumed parks the key null (the exit probe
  // is value-aware, so the parked null never re-mints a DELETE).
  const consumeEventModShift = useCallback(() => {
    const shift = readEventModShift(eventModShift);
    if (!shift) return;
    setEventModShift(shift.hexes > 1 ? { shift: shift.shift, hexes: shift.hexes - 1 } : null);
  }, [eventModShift, setEventModShift]);

  // Exhaustion ± lane (challenge outcome): mirrors useTravelManagement's
  // addExhaustionToAll law — self-restoration characters manage their own
  // exhaustion (skipped on BOTH signs, one law), the cap is EXHAUSTION_LEVELS,
  // the floor is 0. Writes only on a real change.
  const applyExhaustionDelta = useCallback((delta) => {
    characters.forEach((char) => {
      // Validate-first (no-fallback law): a nameless entry has no store key to
      // read — it is loudly skipped, never keyed by its raw object.
      const name = usableRosterName(char, 'applyExhaustionDelta');
      if (name === null) return;
      const hasSR = hasSelfRestoration(char.computedStats || char);
      if (hasSR) return;
      const current = getRuntimeValue(name, 'exhaustionLevel');
      const level = typeof current === 'number' ? current : 0;
      const next = delta > 0
        ? Math.min(level + delta, EXHAUSTION_LEVELS)
        : Math.max(level + delta, 0);
      if (next !== level) {
        setRuntimeValue(name, 'exhaustionLevel', next, campaignName);
      }
    });
  }, [characters, campaignName]);

  // HP lane (challenge outcome): the existing currentHitPoints lane every
  // out-of-combat heal/damage surface writes (MassHealModal/HealingIllusion
  // precedent) — clamped to the stored max ('hitPoints' row) for heals, to 0
  // for damage. A character whose rows are absent is refused loudly (the
  // universal seed guarantees both rows; a missing row is a store fault, never
  // a silent +0).
  const applyChallengeHp = useCallback((effect) => {
    if (effect.amount <= 0) return;
    characters.forEach((char) => {
      // Validate-first (no-fallback law): a nameless entry has no store key to
      // read — it is loudly skipped, never keyed by its raw object.
      const name = usableRosterName(char, 'applyChallengeHp');
      if (name === null) return;
      const currentRaw = getRuntimeValue(name, 'currentHitPoints');
      const maxRaw = getRuntimeValue(name, 'hitPoints');
      const current = Number(currentRaw);
      const max = Number(maxRaw);
      if (currentRaw == null || maxRaw == null || !Number.isFinite(current) || !Number.isFinite(max)) {
        console.error('[useTravelChallengeLanes] challenge HP effect refused — HP rows absent for', name);
        return;
      }
      const next = effect.mode === 'heal'
        ? Math.min(current + effect.amount, max)
        : Math.max(current - effect.amount, 0);
      if (next !== current) {
        setRuntimeValue(name, 'currentHitPoints', next, campaignName);
      }
    });
  }, [characters, campaignName]);

  // Applies a resolved challenge's outcome effects — EXPRESSIBLE effects only
  // (plan §1: no new subsystems): time loss rides the day's accrued cost (the
  // over-budget flag re-arms itself through useTravelManagement's mount
  // effect), exhaustion ± and HP ride the lanes above, the encounter-mod shift
  // writes the trip-scoped shift key, and a re-roll grant tops up today's
  // rerolls. The shape-read boundary guarantees every field finite; an unknown
  // kind is refused loudly, never silently skipped.
  const applyChallengeEffects = useCallback((effects) => {
    if (!Array.isArray(effects)) return;
    for (const effect of effects) {
      switch (effect?.kind) {
        case 'timeLoss':
          if (effect.cost !== 0) setAccruedCost((prev) => prev + effect.cost);
          break;
        case 'exhaustion':
          if (effect.delta !== 0) applyExhaustionDelta(effect.delta);
          break;
        case 'hp':
          applyChallengeHp(effect);
          break;
        case 'eventMod':
          if (effect.shift !== 0) setEventModShift({ shift: effect.shift, hexes: effect.hexes });
          break;
        case 'reroll':
          if (effect.count !== 0) setRerollsRemaining((prev) => prev + effect.count);
          break;
        // R8 (Phase 4): the forage success refills a day's food for the party
        // (perMember = one ration per PC — the effect data can't know the party
        // size, the lane reads it from the owner hook).
        case 'rations':
          if (effect.perMember) {
            setPartyRations((prev) => (typeof prev === 'number' ? prev : 0) + partySize);
          }
          break;
        default:
          console.error('[useTravelChallengeLanes] unknown challenge effect kind — refused:', effect);
      }
    }
  }, [setAccruedCost, applyExhaustionDelta, applyChallengeHp, setEventModShift, setRerollsRemaining,
      partySize, setPartyRations]);

  /**
   * One approach attempt from a party member's device (plan §1): the caller
   * supplies this device's canonical d20 (rollD20 — the logged-roll lane's
   * primitive, one roll per attempt); the lane owns the roll MATH (the
   * character's computed PlayerStats modifier, the DC comparison, the tally)
   * so every device writes the same bytes into the shared key. Reaching a
   * threshold (or exhausting every approach × character pair) DETERMINES the
   * outcome; applying it is the GM's adjudicate/confirm press (Phase 1).
   * Returns { refused } or { attempt, instance, outcome } for the caller's
   * audit row.
   */
  const rollChallengeApproach = useCallback((approachIndex, characterName, roll) => {
    const instance = activeChallenge;
    const roster = Array.isArray(characters) ? characters : [];
    const gated = gateAttempt(instance, approachIndex, roll, roster, characterName);
    if (gated.refused) return { refused: gated.refused };
    const { approach, modifier } = gated;
    const total = roll + modifier;
    const success = total >= approach.dc;
    const attempt = {
      character: characterName, approachIndex, roll, modifier, total, success,
      ability: approach.ability, dc: approach.dc,
    };
    const attempts = [...(instance.attempts || []), attempt];
    const successes = (instance.successes || 0) + (success ? 1 : 0);
    const failures = (instance.failures || 0) + (success ? 0 : 1);
    const outcome = determineChallengeOutcome({ ...instance, successes, failures }, attempts.length, roster.length);
    const updated = { ...instance, attempts, successes, failures, outcome };
    setActiveChallenge(updated);
    return { attempt, instance: updated, outcome };
  }, [activeChallenge, characters, setActiveChallenge]);

  /**
   * The camp NIGHT WATCH (owner asks 2027-01-02): camping rolls for a possible
   * night-time COMBAT encounter — the SAME frequency-gated formula as the
   * wander roll (frequency die + terrain/weather/route/shift mods + the
   * pressure climb as it stands), but the pick is restricted to COMBAT rows
   * (typeFilter) so the camp seam never fires a discovery or a challenge. The
   * roll is the app's SUGGESTION — the fired encounter rides the EXISTING
   * pendingEvent lane (EventDialog): the GM's Accept forces the encounter,
   * the GM's Skip forces none (the dialog's two buttons ARE the override).
   * `bypassFrequency` is the GM's force variant (force an encounter even when
   * the roll would say no).
   *
   * Returns `{ event }` when one FIRES, `{ refused: reason }` when a gate
   * blocks the roll (an open challenge owns the table — the one-interrupt-at-
   * a-time seam), or `null` when the roll or the pool simply declined (the
   * night passes quietly; nothing is wrong).
   */
  const rollCampEncounter = useCallback(({ terrain, bypassFrequency = false } = {}) => {
    if (!terrain) return { refused: 'No terrain at the camp hex — the night watch cannot roll.' };
    // The open-challenge gate reads the STORE synchronously (the stepToHex
    // idiom), not the synced closure: the resolve lane's owed-beat roll runs in
    // the SAME tick that cleared the challenge (setActiveChallenge(null) writes
    // the store synchronously) — a closure read would see the just-resolved
    // instance and refuse the night that was owed.
    if (getStore('campaign').get(TRAVEL_ACTIVE_CHALLENGE_KEY)) {
      return { refused: 'The journey challenge owns the table — resolve it before the night watch.' };
    }
    const routeArchetype = routeArchetypeOf(travelRoute);
    const fires = bypassFrequency
      || shouldTriggerEvent(terrain, weather, eventFrequency, {
        routeArchetype,
        eventModShift: eventModShiftValue(eventModShift),
        pressureQuietHexes: pressureCounter,
      });
    if (!fires) return null;
    const picked = pickTravelEvent({
      terrain,
      routeArchetype,
      eventRows: eventPools.events,
      challengeRows: eventPools.challenges,
      usedIds: eventsUsed,
      typeFilter: 'combat',
    });
    if (!picked) return null;
    const event = enhanceCombatEvent(picked.instance, terrain);
    recordEventUsed(picked.instance.id);
    pauseForEvent(event);
    // The fire lane owns the ambush line wherever it fires — the
    // fireTravelInterrupt idiom. The narration law: the trigger row stays
    // SILENT; only the GM's Accept press speaks (the event_accept row).
    setLastMessage(`⚡ ${event.title}`);
    // R6 law: any encounter firing resets the pressure climb to the opening face.
    onEncounterFired();
    return { event };
  }, [
    travelRoute, weather, eventFrequency, eventModShift,
    pressureCounter, eventPools, eventsUsed, enhanceCombatEvent, pauseForEvent,
    recordEventUsed, setLastMessage, onEncounterFired,
  ]);

  /**
   * The GM's camp-night FORCE arm (owner clarification 2027-01-02: the roll is
   * the app's suggestion — the GM may force the combat encounter instead, and
   * the door lives ON the camp modal). Arms the owed beat on the OPEN camp
   * instance: `nightForce: true` rides the shared key (every device sees the
   * armed face), and the resolve lane fires the night watch with the frequency
   * bypassed the moment the foraging adjudication lands. Returns false when no
   * owed camp beat is open (the modal's door is gated on the same predicate —
   * this is the validate-first belt).
   */
  const forceCampNightWatch = useCallback(() => {
    const instance = activeChallenge;
    if (!instance || typeof instance !== 'object') return false;
    if (instance.source !== 'camp' || instance.nightWatch !== true) return false;
    if (instance.nightForce === true) return true; // already armed — idempotent
    setActiveChallenge({ ...instance, nightForce: true });
    return true;
  }, [activeChallenge, setActiveChallenge]);

  /**
   * Resolve the open challenge (Phase 1: the GM's adjudicate/confirm press —
   * plan §1 "GM confirms the outcome"; the GM may also override the determined
   * outcome with any of the three). Applies the outcome's effects, clears the
   * shared key, and resumes the interrupted mode (the party rejoins the road).
   * Returns { instance, outcome, effects, effectsSummary } for the caller's
   * audit row, or null when there is nothing to resolve.
   *
   * The camp night watch's owed beat (owner clarification 2027-01-02: the
   * encounter is a camp-night beat that fires AFTER the enforced foraging
   * phase): a camp-forage instance carrying `nightWatch` rolls the watch the
   * moment its adjudication lands — the night comes once the food is settled.
   * `nightForce` is the GM's force variant (bypasses the frequency roll). The
   * fired encounter rides the returned `nightEncounter` leg for the caller's
   * ambush row.
   */
  const resolveChallenge = useCallback((outcome) => {
    const instance = activeChallenge;
    if (!instance || typeof instance !== 'object') return null;
    if (outcome !== 'success' && outcome !== 'partial' && outcome !== 'fail') return null;
    const effects = outcomeEffects(instance, outcome);
    applyChallengeEffects(effects);
    setActiveChallenge(null);
    if (travelMode === MODES.PAUSED) {
      setTravelMode(modeBeforePauseRef.current || MODES.PLANNING);
    }
    const nightWatch = instance.nightWatch === true
      ? rollCampEncounter({ terrain: instance.terrain, bypassFrequency: instance.nightForce === true })
      : null;
    return {
      instance,
      outcome,
      effects,
      effectsSummary: summarizeEffects(effects),
      nightEncounter: nightWatch?.event ?? null,
    };
  }, [activeChallenge, travelMode, MODES, modeBeforePauseRef, applyChallengeEffects, setActiveChallenge, setTravelMode, rollCampEncounter]);

  /**
   * The GM's Provoke Event (plan §4): force one event roll NOW on the party's
   * current-hex terrain (the CALLER derives it — the same currentPosition ||
   * partyPosition + hexTerrainAt derivation every HexMap audit row uses). The
   * frequency roll is bypassed; the dedupe ledger and the re-skin pass still
   * apply; the journey slot does NOT fire here (a provoked event is a wander
   * event, not the route's set-piece). Returns { challenge } | { event } |
   * null for the caller's audit row (the GM gate lives in the TravelPanel
   * button face — a visitor never renders the affordance).
   */
  const provokeEvent = useCallback((tileTerrain) => {
    if (!tileTerrain) return null;
    return fireTravelInterrupt({ terrain: tileTerrain, bypassFrequency: true });
  }, [fireTravelInterrupt]);

  /**
   * R8 (Phase 4): the camp seam's ENFORCED forage challenge — the forage row
   * opened through the SAME adjudication lane as every challenge (the GM's
   * modal, the attempts tally, the adjudicate/confirm press — it waits
   * indefinitely like every prompt). Loud refusal when the pool is not warm or
   * the row is gone: a fabricated challenge is never minted (no-fallback law).
   * `tileTerrain` rides the instance (the camp hex's terrain — the modal's
   * terrain face reads it). The camp night watch's owed leg rides too (owner
   * clarification 2027-01-02: the encounter is a camp-night beat that fires
   * AFTER this foraging phase resolves — `nightWatch` owed; the GM's force
   * arm later marks it `nightForce` on the shared key). Returns whether the
   * challenge OPENED — the camp seam stands the immediate watch down when the
   * enforced challenge owns the camp.
   */
  const openForageChallenge = useCallback((tileTerrain, nightWatch = false) => {
    const row = (eventPools.challenges || []).find((r) => r && r.id === FORAGE_CHALLENGE_ID);
    if (!row) {
      console.error('[useTravelChallengeLanes] forage challenge refused — the travel-challenges pool carries no wilderness-forage row (or is still warming).');
      return false;
    }
    openChallenge(buildChallengeInstance(row, { source: 'camp', terrain: tileTerrain, nightWatch }));
    return true;
  }, [eventPools, openChallenge]);

  return {
    activeChallenge,
    eventsUsed,
    eventModShift,
    fireTravelInterrupt,
    consumeEventModShift,
    rollChallengeApproach,
    resolveChallenge,
    provokeEvent,
    openForageChallenge,
    rollCampEncounter,
    forceCampNightWatch,
  };
}
