import { setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../encounters/combatData.js';

// PP173/#402 Wave 19 — the DISENGAGE-ACTION EVENT SOURCE: the campaign-level
// lastDisengageAction record {creatureName, sourceName, round, timestamp},
// stamped at EVERY producer lane that grants the Disengage action:
//   - the base-action seam (useCharActionsBaseActions.handleDisengageAction —
//     the CharActions.jsx base-action row's Disengage span click),
//   - the bonus-action lanes ALONGSIDE their no_opportunity_attacks state
//     writes (the state writes STAY — OA enforcement consumes them via
//     opportunityTrigger.js; the event is the disjunct's OWN read path, never
//     a dual reader of the state):
//     bonusActionChoiceHandler (Cunning Action Disengage option),
//     stepOfTheWindHandler (FP upgrade), attackRiderHandler (Withdraw option),
//     healingHandler (Tactical Shift), executeManeuver +
//     executeActionManeuvers (Evasive Footwork, ac_bonus_disengage — both
//     execution seams; their self-target te rider landed with owner-rider
//     B4-7b, 2026-12-20 — pre-B4-7b they stamped WITHOUT state).
//     The ONE event-only lane: primalCompanionHandler (companion command) —
//     traced inert-face verdict (B4-7b #2, 2026-12-20): the companion exists
//     only as a combatSummary creature (never a map token), so it never
//     becomes an OA-consumption target (CharReactions.buildProtectedRefusal
//     reads te rows by the OA press's target — an armed/marked mover;
//     opportunityTrigger.defenderBlockedReason reads defender map TOKENS;
//     NPC-to-NPC never provokes). A companion te row would have no honest
//     reader — do NOT force one.
// Consumer: the 2024 Sentinel Guardian disjunct gate
// (reactionDamageHandler.js gateGuardianAllyDefense — trigger
// creature_disengages_or_hits_other_within_5ft: "Immediately after a creature
// within 5 feet of you takes the Disengage action OR hits a target other than
// you with an attack...").
// PP169/#398's lastSpellCast is the exact sibling precedent — record shape,
// round source, and registration law: the round for the gate's round-seam
// staleness guard comes from the SYNC cached board (getCombatSummary — the
// cache lags server truth, so a same-combat stamp never over-reports its
// round into a false stale); a cold cache degrades to round 1 (the documented
// round-1 aliasing residual — the lastAttack gates always shared it). Key
// registered in CAMPAIGN_KEYS (campaignKeys.js) so the disengage echo adopts
// campaign-level on every mounted tab (the disengaging creature's tab is not
// the Guardian holder's, where the reaction is pressed) + the server
// SPECIAL_TOP_LEVEL_KEYS (server/utils/changeDataKeys.js). The literal lives
// HERE once — every producer lane and the gate import it (no circular-import
// mirror needed: this module imports only the runtime store + the combat
// cache, neither of which touches the automation barrel).
export const LAST_DISENGAGE_ACTION_KEY = 'lastDisengageAction';

// Stamp the Disengage-action event. creatureName = the creature that took the
// Disengage action (the Guardian disjunct's "a creature within 5 feet of you"
// — on the Primal Companion lane this is the COMPANION, not the ranger who
// commanded it). sourceName = the producing feature/lane name (event detail
// carried on the record; the gate's fire-path row mirrors the #398 idiom and
// does not re-quote it). Sync fire-and-forget like the #398
// stampSpellCastEvent (setRuntimeValue returns a promise the caller need not
// await — the server-first broadcast rides the runtime store).
export function stampDisengageActionEvent({ creatureName, sourceName, campaignName }) {
    setRuntimeValue('campaign', LAST_DISENGAGE_ACTION_KEY, {
        creatureName,
        sourceName,
        round: getCombatSummary(campaignName)?.round ?? 1,
        timestamp: Date.now(),
    }, campaignName);
}