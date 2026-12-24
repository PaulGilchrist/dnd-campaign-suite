import { cloneDeep } from 'lodash'
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import storage from '../../services/ui/storage.js'
import { addEntry } from '../../services/ui/logService.js'
import { getNextCreatureName, getPreviousCreatureName } from '../../services/encounters/initiativeService.js'
import { clearPerRoundMajestyTrackers } from '../../services/combat/auras/unbreakableMajesty.js'
import { expireStaleEffects, applyTurnStartEffects, applyTurnEndConditionRemoval } from '../../services/rules/effects/expirations.js'
import { applySleepTurnEnd } from '../../services/rules/features/sleepService.js'
import { applyFrightfulPresenceTurnEnd } from '../../services/rules/features/frightfulPresenceService.js'
import { applyWeakeningBreathTurnEnd } from '../../services/rules/features/weakeningBreathService.js'
import { applyParalyzingBreathTurnEnd } from '../../services/rules/features/paralyzingBreathService.js'
import { applyBlindnessDeafnessTurnEnd } from '../../services/rules/features/blindnessDeafnessService.js'
import { applyHoldTurnEnd } from '../../services/rules/features/holdMonsterService.js'
import { applyCrownOfMadnessTurnEnd } from '../../services/rules/features/crownOfMadnessService.js'
import { applyPetrifyingBiteTurnEnd } from '../../services/rules/features/cockatricePetrifyService.js'
import { applyEyeRaysTurnEnd } from '../../services/rules/features/beholderEyeRayService.js'
import { applySoulTomeTrapTurnEnd } from '../../services/rules/features/soulTomeTrapService.js'
import { applyRepeatSaveTurnEnd } from '../../services/rules/features/repeatSaveService.js'
import { applyZoneRepeatTurnEnd } from '../../services/rules/features/zoneRepeatTurnEndService.js'
import { applyStinkingCloudTurnEnd } from '../../services/automation/handlers/spells/stinkingCloudHandler.js'
import { applyCommanderStrikeTurnEnd, applyEvasiveFootworkTurnEnd } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityUtils.js'
import { getCombatSummary } from '../../services/encounters/combatData.js'
import { isSecondTurnEntry } from '../../services/combat/thiefsReflexesService.js'
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { resetForTurn, openTurn, closeTurn, rearmReactions } from '../../services/combat/turnState.js'
import { clearPendingOa, prunePendingOas } from '../../services/combat/pendingOpportunityAttacks.js'
import { drainRoundWrapClocks } from '../../services/rules/effects/zoneDurationClock.js'

// Round-scoped turn-seam dedupe key. The turn START pass (applyTurnStartGate) and
// the turn-start EXPIRY sweep (expireStaleEffects) are separate passes but share one
// seam per step, so both gates key identically and re-arm each new round.
function turnSeamGateKey(round, creatureName) {
    return `${round}:${creatureName}`
}

// Once-per-round/turn latches cleared for every player at the round wrap.
const PLAYER_ROUND_LATCH_KEYS = [
    // CLA-370: pass roundToSet — the cache still shows the old round here.
    '_CunningStrike_usedRound',
    // CLA-016: Assassinate first-round sneak bonus once-per-round latch re-arms at round wrap.
    '_assassinate_usedRound',
    '_Charge_Attack_usedRound',
    '_FastHands_usedRound',
    '_CunningAction_usedRound',
    '_Cleave_UsedRound',
    '_Nick_UsedRound',
    '_PsychicBlade_attack_round',
    '_PsychicBlade_secondBlade_round',
    '_Retaliation_usedRound',
    // FT-103: Polearm Master Reactive Strike once-per-round Reaction latch re-arms at round wrap.
    '_Reactive_Strike_usedRound',
    // S312 Face 2: 2014 Polearm Master reach-reaction once-per-round Reaction latch re-arms at round wrap.
    '_Polearm_Master_usedRound',
    '_ShadowyDodge_usedRound',
    '_ShadowyDodge_appliedAttack',
    '_Slow_Fall_usedRound',
    // FT-104: Dual Wielder once-per-turn extra attack latch re-arms at round wrap.
    '_DualWielder_UsedRound',
    // SP-128: Expeditious Retreat Dash once-per-turn latch re-arms at round wrap.
    '_Expeditious_Retreat_dash_usedRound',
    // CLA-405: Fleet Step Step-of-the-Wind grant (armed by a non-Step Bonus
    // Action, "immediately after") expires at round wrap.
    '_Fleet_Step_grantRound',
    // CLA-113: Destructive Stride once-per-turn-per-creature latch re-arms at round wrap.
    '_Destructive_Stride_usedRound',
    // FT-007: Boon of Combat Prowess round latch re-arms at round wrap (start of holder's next turn).
    '_Boon_of_Combat_Prowess_usedRound',
    '_Stones_Endurance_usedRound',
    // CLA-393: Wrath of the Sea once-per-turn attack latch re-arms at round wrap.
    '_Wrath_of_the_Sea_usedRound',
    // CLA-004: Action Surge once-per-turn latch re-arms at round wrap.
    'actionSurgeUsedThisRound',
    // CLA-383: Warding Flare reaction round latch re-arms at round wrap.
    '_Warding_Flare_usedRound',
    // CLA-071: Cutting Words reaction round latch + attack-instance marker re-arm at round wrap.
    '_Cutting_Words_usedRound',
    '_Cutting_Words_appliedAttack',
    '_Cutting_Words_flushTs',
    // CLA-041: Branches of the Tree reaction round latch re-arms at round wrap.
    '_Branches_of_the_Tree_usedRound',
    // CLA-381: War Magic cantrip-replacement once-per-turn latch re-arms at round wrap.
    '_War_Magic_usedRound',
    // #1451: Arcane Apotheosis free-Metamagic waiver is once per TURN (disk 2024 L20) —
    // consumed at the waived-cast confirm (MetamagicPopup), re-arms at round wrap.
    '_Arcane_Apotheosis_usedRound',
    // FT-099: War Caster Reactive Spell once-per-round reaction latch re-arms at round wrap.
    '_Reactive_Spell_usedRound',
    // FT-094: Telekinetic Shove once-per-turn latch re-arms at round wrap.
    '_Telekinetic_Shove_usedRound',
    // CLA-361: Thought Shield reflect round latch re-arms at round wrap.
    '_Thought_Shield_usedRound',
    // CLA-158: Hand of Harm holder-hit reaction round latch re-arms at round wrap.
    '_Hand_of_Harm_usedRound',
    // CLA-346: Superior Hunter's Prey once-per-turn spread latch re-arms at round wrap.
    '_Superior_Hunters_Prey_UsedRound',
    '_Superior_Hunters_Defense_usedRound',
    '_Riposte_usedRound',
    '_Riposte_appliedAttack',
    'pendingRiposteDieValue',
    // MN-013: Parry reaction round latch re-arms at round wrap.
    '_Parry_usedRound',
    // MN-003: Commander's Strike once-per-turn grant latch re-arms at round wrap.
    '_Commanders_Strike_usedRound',
    // MN-004: Commanding Presence reaction round latch re-arms at round wrap.
    '_Commanding_Presence_usedRound',
    'surgeUsedRound',
    'illusoryRealityUsedRound',
    'portentUsedThisTurn',
    'psionicStrikeUsedThisTurn',
    '_BrutalStrike_usedRound',
    '_fortifiedHealth_usedRound',
    '_auraOfVitalityFree_usedRound',
    '_Shield_Bash_usedRound',
    'piercerPunctureUsedThisTurn',
    // FT-036: Grappler "Punch and Grab" once-per-turn grapple latch + Bonus-Action
    // press stamp re-arm at round wrap.
    '_Grappler_usedRound',
    '_bonusActionAttackRound',
    // CLA-356: Telekinetic Master bonus-action weapon attack — once per turn latch re-arms at round wrap.
    '_Telekinetic_Master_attack_usedRound',
    // CLA-368: Twinkling Constellations turn-start constellation switch press latch re-arms at round wrap.
    '_Twinkling_Constellations_usedRound',
    // fixpass#340: cross-combat same-round collision backstop (belt-and-suspenders
    // with the Initiative.jsx initiative-roll lane): the Interception reaction
    // spend marker {round, activeCreature, lastAttackTimestamp} and the Extra
    // Attack once-per-turn grant {round, activeCreature} re-arm at round wrap —
    // a reset-miss survivor whose round EQUALS the new combat's round (e.g.
    // {round:1} from combat A) would otherwise read as SPENT at round 1 of
    // combat B (the === and >= readers alike).
    'interceptionUsedRound',
    '_extraAttackGrantedTurn',
    // fixpass#400: Mage Slayer reaction round latch (reactionDamageHandler.js
    // MAGE_SLAYER_ROUND_KEY, the #399 landing) — the same cross-combat
    // same-round collision face as the #340 pair above: the gateNearbySpellCast
    // === reader reads a combat-A round-1 survivor as SPENT at round 1 of
    // combat B; the belt-and-suspenders pair (this wrap lane + the
    // Initiative.jsx initiative-roll lane) re-arms it at both seams, and the
    // Board-Clear /round$/i census (oncePerTurn.js clearCombatLatches) is the
    // third eviction face.
    '_Mage_Slayer_usedRound',
    // fixpass#401: Counterspell reaction round latch (counterSpellHandler.js
    // _Counterspell_usedRound, the CLA-322 stamp) — the IDENTICAL cross-combat
    // same-round collision face as Mage Slayer above: the inverted
    // `usedRound !== currentRound` reader of counterspellRoundRefusal cannot
    // distinguish "this round" from a REUSED round number, so a combat-A
    // round-1 survivor falsely refuses round 1 of combat B; the
    // belt-and-suspenders pair re-arms it at both seams, and the Board-Clear
    // /round$/i census is the third eviction face.
    '_Counterspell_usedRound',
    // fixpass#402 follow-on 1: Guardian reaction round latch
    // (reactionDamageHandler.js GUARDIAN_ALLY_DEFENSE_ROUND_KEY,
    // _Guardian_usedRound — the #402 gate's landed latch) — the IDENTICAL
    // cross-combat same-round collision face as Mage Slayer/Counterspell
    // above: the gateGuardianAllyDefense === reader cannot distinguish "this
    // round" from a REUSED round number, so a combat-A round-1 survivor reads
    // as SPENT at round 1 of combat B; the belt-and-suspenders pair re-arms it
    // at both seams, and the Board-Clear /round$/i census is the third eviction
    // face.
    '_Guardian_usedRound',
]

function clearPlayerRoundLatches(creatureName, campaignName) {
    setRuntimeValue(creatureName, '_cunningStrikeCostUsed', 0, campaignName)
    for (const key of PLAYER_ROUND_LATCH_KEYS) {
        setRuntimeValue(creatureName, key, null, campaignName)
    }
}

// Round-wrap-only work: bump the round counter, strip structural second-turn
// entries, re-arm per-creature round latches (CLA-360 double-tick guard).
function runRoundWrapHousekeeping({ updatedSummary, creatures, campaignName, roundToSet, setCombatSummary }) {
    updatedSummary.round = roundToSet
    updatedSummary.creatures = updatedSummary.creatures.filter(c => !isSecondTurnEntry(c))
    setCombatSummary(updatedSummary)
    // WM-008: campaign-level weapon-mastery auto-apply latch re-arms at round wrap.
    setRuntimeValue('campaign', '_Vex_appliedTarget', null, campaignName)
    for (const creature of creatures) {
        if (isSecondTurnEntry(creature)) continue
        // CLA-370: pass roundToSet — the cache still shows the old round here.
        clearPerRoundMajestyTrackers(creature.name, campaignName, roundToSet)
        if (creature.type === 'player') clearPlayerRoundLatches(creature.name, campaignName)
    }
    // L5-003 §8.3 rank 3: initiative-count-20 cadence seam — lair zones
    // ("until initiative count 20 next round") mature HERE at the wrap, the
    // top of initiative, independent of owner/target activity. Zones flag
    // off ⇒ zero writes (byte-identical L1–4). Pass roundToSet (CLA-370).
    drainRoundWrapClocks({ campaignName, roundToSet })
}

// CLA-360 ST-seam law (mirrors assertCanAct.js readActiveCreature, c076dfdf1): a
// (Second Turn) row IS the holder's extra turn (owner ruling 2026-11-09), so every
// economy STATE transition resolves the twin row to its holderName before keying
// turnState — the gate already lets the holder act through the seam, and the writer
// must re-arm/close the SAME entry the charges land on. A turnState record is NEVER
// keyed under the synthetic label (phantom-bucket family 583d078ff/930393775/
// d55d4160a): every charge keys on the acting creature (the holder), so a synthetic
// record would be un-spendable budget rotting in the shared bucket.
// Exported: the TurnEconomyStrip DISPLAY lanes (Initiative header mount) resolve the
// same seam so the readout mirrors exactly what the gate charges (FY 2026-11-09:
// twin/header strips read the synthetic name and never moved all second turn).
export function economyNameFor(summary, name) {
    if (!name || !summary || !Array.isArray(summary.creatures)) return name
    const row = summary.creatures.find(c => c && c.name === name)
    if (row && isSecondTurnEntry(row) && row.holderName) return row.holderName
    return name
}

// L5-001: turn-economy transition pass, riding the existing turn/round-wrap seams.
// Off ⇒ ZERO writes (L1–4 untouched); on ⇒ close outgoing turn, re-arm reactions at
// the round wrap, open the new active creature's economy. Orthogonal to the
// PLAYER_ROUND_LATCH_KEYS idiom above — those stay authoritative for their features.
function applyTurnStateTransition({ campaignName, summary, outgoingName, newActiveName, roundIncrement }) {
    const enforcement = getRuntimeValue('campaign', 'enforcement')
    if (!enforcement || enforcement.mode !== 'on') return
    let ts = cloneDeep(getRuntimeValue('campaign', 'turnState') || {})
    const outgoingEconomyName = economyNameFor(summary, outgoingName)
    if (outgoingEconomyName) ts = closeTurn(ts, outgoingEconomyName)
    if (roundIncrement) ts = rearmReactions(ts)
    // Holder→twin seam: resolves to the holder → the extra turn re-arms the holder's
    // own budget (RAW: Thief's Reflexes = "take an extra turn"). Twin→X seam closes it.
    ts = resetForTurn(ts, economyNameFor(summary, newActiveName))
    setRuntimeValue('campaign', 'turnState', ts, campaignName)
}

// L5-001: enforcement gate (action lane) for the initiative rewind target —
// re-opens turnActive WITHOUT refunding spent budgets (rewind is not a real
// turn start; budget rollback belongs to snapshot undo — plan §16).
function markRewoundTurnActive(campaignName, summary, newActiveName) {
    const enforcement = getRuntimeValue('campaign', 'enforcement')
    if (!enforcement || enforcement.mode !== 'on') return
    const ts = openTurn(cloneDeep(getRuntimeValue('campaign', 'turnState') || {}), economyNameFor(summary, newActiveName))
    setRuntimeValue('campaign', 'turnState', ts, campaignName)
}

// Pending-trigger OA drop law (bug-monster-oa-resolution-auto-missed-by-melee-
// range-gate): a marker lives only until its defender's next turn is TAKEN or
// ENDED — passing the turn on without resolving spends the reaction the trigger
// already charged (no refund). The guard is bucket CONTENT (zero writes when
// empty), not enforcement flags, so markers armed earlier in the session still
// drop cleanly if the flags change mid-combat. The prune leg evicts markers
// whose MOVER left the encounter (away/dead/off-board) since the trigger.
function dropPendingOasAtTurnSeam({ campaignName, summary, outgoingName, newActiveName }) {
    const outgoingEconomyName = economyNameFor(summary, outgoingName)
    if (outgoingEconomyName) clearPendingOa(campaignName, outgoingEconomyName)
    if (newActiveName) clearPendingOa(campaignName, economyNameFor(summary, newActiveName))
    prunePendingOas(campaignName, summary)
}

// Shared turn-start gate: arm the round-scoped gate key, persist it, and run
// turn-start effects for the newly active creature (BUG CLA-198). Returns the
// summary to persist — turn-start effects may have cached a damaged copy.
// Single-home law (2026-11-19 RF double-writer sweep): the persisted gate lives
// ONLY in the __initiative__ bucket — every reader goes through
// getRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature') (Initiative.jsx
// hydration + the MN-007 turn-walk authorities). The combatSummary field below is
// not a second home: it rides the stamped summary as the remount-seed copy that
// Initiative.jsx adopts (bucket wins). The old loose top-level
// `lastAppliedTurnStartCreature` change-data key had ZERO readers; its writer is
// deleted here — do not resurrect it.
async function applyTurnStartGate({ gateKey, newActiveName, characters, campaignName, lastAppliedTurnStartCreatureRef, updatedSummary }) {
    lastAppliedTurnStartCreatureRef.current = gateKey
    setRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature', gateKey, campaignName)
    updatedSummary.lastAppliedTurnStartCreature = gateKey
    const newActiveChar = characters.find(ch => ch.name === newActiveName || ch.name.startsWith(newActiveName + ' '))
    await applyTurnStartEffects(newActiveName, newActiveChar?.computedStats || newActiveChar, campaignName, characters)
    return getCombatSummary(campaignName) || updatedSummary
}

// BUG CLA-307: run the OUTGOING owner's turn-END pass (Self-Restoration
// condition_removal) BEFORE the new active creature's turn-start effects, so the
// owner's Charmed/Frightened/Poisoned vanish at the end of their own turn, not at
// their next turn start. Sync POST here (GM client is the writer of truth).
function applyOutgoingTurnEndPasses(activeCreatureName, campaignName, characters) {
    const outgoingChar = characters.find(ch => ch.name === activeCreatureName || ch.name.startsWith(activeCreatureName + ' '))
    applyTurnEndConditionRemoval(activeCreatureName, outgoingChar?.computedStats || outgoingChar, campaignName)
        .catch((e) => { console.error('[navigationHandlers] CLA-307 turn-end removal failed:', e) })
    // SP-107: staged Sleep targets repeat their WIS save at the end of their own turn —
    // success sheds Incapacitated, failure escalates to Unconscious for the duration.
    applySleepTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] SP-107 sleep turn-end save failed:', e) })
    // SP-111: Stinking Cloud Poisoned + action/bonus-action block last only
    // until the end of the OUTGOING creature's current turn.
    applyStinkingCloudTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] SP-111 stinking cloud turn-end cleanup failed:', e) })
    // MA-0048: Frightful Presence (Adult Blue Dracolich) — the OUTGOING creature
    // repeats its WIS save at the end of its own frightened turn; success sheds
    // Frightened and grants 24h immunity to this dracolich's FP.
    applyFrightfulPresenceTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0048 frightful presence turn-end save failed:', e) })
    // MA-0102: Weakening Breath (Adult Gold Dragon) — the OUTGOING creature
    // repeats its STR save at Disadvantage at the end of its own weakened
    // turn; success ends the effect (authored 1 min = finite 10-round clock,
    // 1 round = 6 seconds; a new initiative roll or a rest drains it earlier).
    applyWeakeningBreathTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0102 weakening breath turn-end save failed:', e) })
    // MA-0248: Paralyzing Breath (Ancient Silver Dragon) — the OUTGOING
    // creature repeats its CON save at the end of its own staged turn;
    // a first fail escalates Incapacitated → Paralyzed (authored 1 min =
    // finite 10-round auto-success clock, 1 round = 6 seconds, drained
    // earlier by a new initiative roll or a rest — owner duration law),
    // every repeat save ends the effect on
    // a success (paralyzingBreathService MA-0068/MA-0102 shapes).
    applyParalyzingBreathTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0248 paralyzing breath turn-end save failed:', e) })
    // Blindness/Deafness (owner ruling 2026-12-18) — the OUTGOING creature
    // repeats its CON save at the end of its own turn while a repeatSave-marked
    // blinded/deafened condition meta exists (the cast lane stamps the marker;
    // the flat 10-round until:'combat' clock stays as the authored 1-minute
    // BACKSTOP — the repeat save is the primary RAW ender, paralyzingBreath
    // ladder+clock precedent). The manual badge-click retry is gated to the
    // holder's own turn (dispatchGatedRepeatSaveClick in the same service).
    applyBlindnessDeafnessTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] Blindness/Deafness turn-end repeat save failed:', e) })
    // Hold Monster/Hold Person (owner ruling 2026-12-19 Q13 item 1 — the #756
    // B/D template) — the OUTGOING creature repeats its WIS save at the end of
    // its own turn while a holdRepeatSave-marked paralyzed condition meta
    // exists (the cast handler stamps the marker on the failed save; the flat
    // 10-round until:'combat' clock stays as the authored up-to-1-minute
    // BACKSTOP and CONCENTRATION remains the primary ender — the repeat save
    // is the RAW escape mechanism, holdMonsterService.applyHoldTurnEnd).
    applyHoldTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] Hold repeat save turn-end failed:', e) })
    // Crown of Madness (S247 FACE 3 — owner ruling 2026-12-23 "all book written
    // rules to be honestly implemented") — the OUTGOING creature repeats its WIS
    // save at the end of its own turn while a crownRepeatSave-marked charmed
    // condition meta exists (the cast handler stamps the marker on the failed
    // save; the flat 10-round until:'combat' clock stays as the authored
    // up-to-1-minute BACKSTOP and CONCENTRATION remains the primary ender — the
    // repeat save is the RAW escape mechanism,
    // crownOfMadnessService.applyCrownOfMadnessTurnEnd, the #756 B/D template).
    applyCrownOfMadnessTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] Crown of Madness repeat save turn-end failed:', e) })
    // MA-0501: Petrifying Bite (Cockatrice) — the OUTGOING Restrained target
    // repeats its CON save at the end of its own staged turn; success sheds
    // Restrained and retires the ladder, a failure is the second failure →
    // Petrified until cured — class 5, GM-enforced (cockatricePetrifyService
    // MA-0248 ladder shape).
    applyPetrifyingBiteTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0501 petrifying bite turn-end save failed:', e) })
    // MA-0374: Beholder Eye Rays ladders — the OUTGOING target repeats its
    // CON save at the end of its own turn while eye_ray_paralyzed /
    // eye_ray_petrifying te exists: Paralyzing Ray repeat (auto-success
    // after the authored 1 min rides the finite rounds:10 expiration clock
    // + until:'combat' sweep marker, owner duration law); Petrification Ray
    // second fail → Petrified (beholderEyeRayService).
    applyEyeRaysTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0374 eye ray turn-end save failed:', e) })
    // MA-0298: Soul Tome trap (Arcanaloth Banishing Claw) — the OUTGOING
    // trapped creature repeats its CHA save at the end of its own turn;
    // success strips the indefinite te + Incapacitated and it escapes into
    // the space it left (placement GM-enforced); a fail keeps the trap
    // (bound-at-3 stays GM-adjudicated — no fail-counter consumer).
    applySoulTomeTrapTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0298 soul tome turn-end save failed:', e) })
    // MA-0610: GENERIC turn-END repeat-save roller (repeatSaveService) — the
    // OUTGOING creature holding a te authored with a repeat_save descriptor
    // (Djinni whirlwind: Restrained-gated STR DC 17) repeats the save at the
    // end of its own turn; success strips te + gated condition on itself.
    // Frightful presence / weakening breath / soul tome keep their own
    // service-specific turn-end seams byte-identical.
    applyRepeatSaveTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MA-0610 repeat save turn-end failed:', e) })
    // H3 (§17): turn-END zone-damage repeat (Insect Cloud family) — the
    // OUTGOING victim holding a repeatTurnEnd zone te repeats its save at the
    // end of its own turn; untyped zone damage lands full-on-fail, halved
    // on-success. ENFORCEMENT-GATED: enforcement.mode==='on' AND
    // enforcement.zones===true — off ⇒ zero rolls, zero writes (L1–4 parity).
    applyZoneRepeatTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] H3 zone repeat turn-end failed:', e) })
    // MN-003: Commander's Strike — a die bonus armed on the OUTGOING creature
    // that never landed its granted attack lapses at the end of its own turn
    // (miss-persistence hygiene; idempotent, no-op without an armed bonus).
    applyCommanderStrikeTurnEnd(campaignName, activeCreatureName)
        .catch((e) => { console.error('[navigationHandlers] MN-003 commander strike turn-end lapse failed:', e) })
    // S252 F2: Evasive Footwork (2014) — the OUTGOING 5e holder's AC bonus
    // ends at their turn end: the book's ender is "until you stop moving",
    // and the turn end is the tightest observable stop seam (the holder
    // cannot move again until their next turn; the app has no mid-turn
    // movement-stop observer). The 2024 twin keeps its book-true
    // "until the start of your next turn" clock — the consumer is
    // rules-gated ('5e' strict) inside combatSuperiorityUtils.
    applyEvasiveFootworkTurnEnd(campaignName, activeCreatureName, outgoingChar?.rules)
        .catch((e) => { console.error('[navigationHandlers] S252 evasive footwork turn-end failed:', e) })
}

/**
 * Creates the handleNextCreature handler.
 */
export function createNextCreatureHandler({
    combatSummaryRef,
    activeCreatureName,
    campaignName,
    characters,
    roundRef,
    lastAppliedTurnStartCreatureRef,
    lastExpirySweepCreatureRef = { current: null },
    setCombatSummary,
    setActiveCreatureName,
    setRuntimeStateTick,
}) {
    return async function handleNextCreature() {
        const cs = combatSummaryRef.current
        if (!cs) return
        const { newActiveName, roundIncrement } = getNextCreatureName(cs, activeCreatureName)
        // CLA-360: structural second-turn entries (Thief's Reflexes) are stripped at
        // the round-1 wrap so they never re-fire in round 2+, and never receive
        // round-latch clears or turn-start/end effect passes (double-tick guard).
        const activeEntry = cs.creatures.find(c => c.name === activeCreatureName)
        const newActiveEntry = cs.creatures.find(c => c.name === newActiveName)
        // Round-wrap-only work: bump the round counter and clear per-round trackers.
        const roundToSet = (roundRef.current ?? 1) + (roundIncrement ? 1 : 0)
        const updatedSummary = cloneDeep(cs)
        // BUG (MA-1966 infra): every tracker step advances the boundary stamp — the
        // cloned summary would otherwise re-bake a stale activeCreatureName into the
        // persisted combatSummary on every POST (getCombatContext now also prefers the
        // live top-level key, but the mirror must stay fresh for cache consumers/SSE).
        updatedSummary.activeCreatureName = newActiveName
        if (roundIncrement) {
            runRoundWrapHousekeeping({ updatedSummary, creatures: cs.creatures, campaignName, roundToSet, setCombatSummary })
        }
        storage.set('activeCreatureName', newActiveName, campaignName)
        setActiveCreatureName(newActiveName)
        // L5-001: reset the new creature's economy at the turn seam (no-op when enforcement off).
        applyTurnStateTransition({ campaignName, summary: cs, outgoingName: activeCreatureName, newActiveName, roundIncrement })
        // Pending-OA drop law: the outgoing turn ENDING and the new turn being
        // TAKEN both retire that defender's marker (spent reaction stays spent).
        dropPendingOasAtTurnSeam({ campaignName, summary: cs, outgoingName: activeCreatureName, newActiveName })
        if (activeCreatureName && !isSecondTurnEntry(activeEntry)) {
            applyOutgoingTurnEndPasses(activeCreatureName, campaignName, characters)
        }
        const gateKey = turnSeamGateKey(roundToSet, newActiveName)
        // CLA-360 double-tick guard mirrored on the expiry seam: a twin row never
        // receives a turn-start pass, so expireStaleEffects must not run under the
        // synthetic label either — its expireForCreature mirror read would seed a
        // phantom `<Holder> (Second Turn)` char bucket ({pendingExpirations:[]}).
        // Double-arm guard (bug-turn-start-zone-saves-double-arm-via-echo-mirror):
        // stamp the round-scoped expiry gate SYNCHRONOUSLY before running the sweep,
        // so the POSTed activeCreatureName echoing back into this same tab finds the
        // gate matched in sseHandlers.applyEchoBoundaryPasses and skips its mirror
        // sweep — one zone-save arm per seam (same dedupe doctrine as the
        // applyTurnStartPass gate below).
        if (!isSecondTurnEntry(newActiveEntry)) {
            lastExpirySweepCreatureRef.current = gateKey
            expireStaleEffects(campaignName, newActiveName, characters)
        }
        // BUG CLA-198: turn-start effects must run for EVERY newly active creature, not just
        // the round-wrap creature at index 0 — owner-centric auras (Inner Radiance) tick on the
        // owner's own turn boundary. The round-scoped gate key keeps this to one application
        // per creature per round (mirrors the SSE echo path in sseHandlers.js).
        const shouldApply = lastAppliedTurnStartCreatureRef.current !== gateKey && !isSecondTurnEntry(newActiveEntry)
        let finalSummary = updatedSummary
        if (shouldApply) {
            // Turn-start effects may have persisted damaged copies to the cache —
            // persist the cache (round + damage) last so nothing stale overwrites it.
            finalSummary = await applyTurnStartGate({ gateKey, newActiveName, characters, campaignName, lastAppliedTurnStartCreatureRef, updatedSummary })
        }
        // BUG (MA-1966 infra): stamp the live boundary onto the summary we persist so
        // the cs.activeCreatureName mirror advances on every Next step (a cache copy
        // adopted from turn-start effects must carry the new active creature too).
        finalSummary.activeCreatureName = newActiveName
        storage.set('combatSummary', finalSummary, campaignName)
        setCombatSummary(cloneDeep(finalSummary))
        if (shouldApply) {
            setRuntimeStateTick(t => t + 1)
        }
    }
}

/**
 * Creates the handlePreviousCreature handler.
 * Rewind law: step the turn pointer back ONE position in initiative order —
 * roundDecrement:false walks creatures[index-1] within the round; at the index-0
 * wrap the target is the previous round's last creature. At the round-1 floor the
 * target does not exist: refuse with one initiative_rewind_refused log, zero writes
 * (#868 flip — was a silent no-op).
 */
export function createPreviousCreatureHandler({
    combatSummaryRef,
    activeCreatureName,
    campaignName,
    characters,
    roundRef,
    lastAppliedTurnStartCreatureRef,
    lastExpirySweepCreatureRef = { current: null },
    setCombatSummary,
    setActiveCreatureName,
    setRuntimeStateTick,
    isPreviousDisabled,
}) {
    return async function handlePreviousCreature() {
        // Disabled arm stays Silent-by-design: the container renders the button
        // `disabled` in exactly this state (isPreviousDisabled, Initiative.jsx) and
        // gates ArrowLeft in its keydown handler, so the click never fires — the
        // greyed button IS the acknowledgment. Only the stale-floor arm below can
        // be reached by a live click.
        if (isPreviousDisabled) return
        const cs = combatSummaryRef.current
        if (!cs) return
        const { newActiveName, roundDecrement } = getPreviousCreatureName(cs, activeCreatureName)
        // #341 no-silent-no-op law (fix#79 refusal family): roundDecrement:true means the
        // pointer sat at index 0, so the rewind target is the LAST creature of the PREVIOUS
        // round — a position that does not exist once round is already 1 (absolute combat
        // start). Within-round back-steps are the untouched roundDecrement:false arm above
        // (getPreviousCreatureName walks creatures[index-1]). Stay put — honestly: ONE
        // campaign-log refusal, zero state writes. The container's disabled Prev button
        // (isPreviousDisabled + the keydown gate, Initiative.jsx) covers fresh state;
        // this arm acknowledges stale-prop clicks so the button never appears dead.
        // NO-CLOCK law: refusal moves nothing — not the pointer, not the round, no clock.
        if (roundDecrement && (roundRef.current ?? 1) <= 1) {
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'initiative_rewind_refused',
                characterName: activeCreatureName,
                description: 'Initiative rewind refused — at_start_of_round_1: round 1 is the first round, there is no earlier turn to rewind to.',
            }).catch((e) => { console.error('[navigationHandlers] round-1 rewind refusal log failed:', e) })
            return
        }
        // Round-wrap-only work: decrement the round counter.
        const roundToSet = (roundRef.current ?? 1) - (roundDecrement ? 1 : 0)
        const updatedSummary = cloneDeep(cs)
        updatedSummary.activeCreatureName = newActiveName
        if (roundDecrement) {
            updatedSummary.round = roundToSet
            setCombatSummary(updatedSummary)
        }
        const gateKey = turnSeamGateKey(roundToSet, newActiveName)
        // CLA-360: structural second-turn entries never receive turn-start effect
        // passes — hoisted above the expiry seam so it shares the same guard (a twin
        // rewind must not seed a phantom char bucket under the synthetic label).
        // Double-arm guard (bug-turn-start-zone-saves-double-arm-via-echo-mirror):
        // stamp the round-scoped expiry gate synchronously before the sweep, exactly
        // like the next-handler — the rewound activeCreatureName echo must not
        // re-sweep this seam in the same tab.
        const secondTurnTarget = isSecondTurnEntry(cs.creatures.find(c => c.name === newActiveName))
        if (!secondTurnTarget) {
            lastExpirySweepCreatureRef.current = gateKey
            expireStaleEffects(campaignName, newActiveName, characters)
        }
        // BUG CLA-307: no turn-END pass here — rewinding is not a real turn end.
        // The owner's Self-Restoration removal already fired on the forward Next step
        // that passed this boundary; running it again on rewind would double-log.
        // BUG CLA-198: mirror the next-handler — turn-start effects run on every
        // turn step, deduped by the round-scoped gate key.
        const shouldApply = lastAppliedTurnStartCreatureRef.current !== gateKey && !secondTurnTarget
        let finalSummary = updatedSummary
        if (shouldApply) {
            finalSummary = await applyTurnStartGate({ gateKey, newActiveName, characters, campaignName, lastAppliedTurnStartCreatureRef, updatedSummary })
        }
        // BUG (MA-1966 infra): mirror the next-handler — rewinding also advances the
        // boundary stamp consumed by the legendary gate (getCombatContext).
        finalSummary.activeCreatureName = newActiveName
        storage.set('combatSummary', finalSummary, campaignName)
        setCombatSummary(cloneDeep(finalSummary))
        if (shouldApply) {
            setRuntimeStateTick(t => t + 1)
        }
        storage.set('activeCreatureName', newActiveName, campaignName)
        setActiveCreatureName(newActiveName)
        // L5-001: rewind re-opens turnActive without refunding budgets (CLA-307 philosophy).
        // Rewinding INTO a twin row re-opens the HOLDER's economy (never the synthetic label).
        markRewoundTurnActive(campaignName, cs, newActiveName)
        for (const creature of cs.creatures) {
            if (isSecondTurnEntry(creature)) continue
            clearPerRoundMajestyTrackers(creature.name, campaignName, roundToSet)
        }
    }
}
