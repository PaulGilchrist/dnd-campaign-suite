import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { MELEE_REACH_FEET } from '../../../combat/baseCombatActions.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../../rules/combat/applyDamage.js';
import { getAbilityModifier } from '../../../shared/abilityLookup.js';
import { isPolearmWeapon } from '../../common/polearmUtils.js';
import { getRuntimeUsesKey } from '../../../shared/usesKey.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { spellOriginLastAttack } from '../../../encounters/monsterSpellReflection.js';
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';

// CLA-361: Thought Shield ("Whenever a creature deals Psychic damage to you, that
// creature takes the same amount of damage that you take") — once-per-round reaction
// latch keyed on the holder's playerStats.name, round from a FRESH getCombatContext
// (CLA-335/CLA-315/CLA-297 family). Cleared at round wrap in initiative.jsx /
// navigationHandlers.js.
const THOUGHT_SHIELD_ROUND_KEY = '_Thought_Shield_usedRound';

// CLA-297: Retaliation ("when you take damage from a creature within 5 feet of you")
// once-per-round reaction latch, round-keyed like the CLA-274 Psychic Blade precedent
// (re-arms when the combat round advances; also cleared at round wrap in
// initiative.jsx / navigationHandlers.js).
const ADJACENT_DAMAGE_REACTION_ROUND_KEY = '_Retaliation_usedRound';

// FT-103: Reactive Strike ("While you're holding a Quarterstaff, a Spear, or a
// weapon that has the Heavy and Reach properties... one melee attack against a
// creature that enters the 5-foot reach") — once-per-round Reaction latch on the
// holder's name, round from a FRESH getCombatContext (CLA-361/CLA-297 family).
// Cleared at round wrap in Initiative.jsx clearPlayerRoundFlags +
// navigationHandlers.js PLAYER_ROUND_LATCH_KEYS.
const REACTIVE_STRIKE_ROUND_KEY = '_Reactive_Strike_usedRound';

// fixpass#399: Mage Slayer ("When you see a creature within 5 feet of you casting
// a spell...") — once-per-round Reaction latch on the holder's name for the
// creature_within_5ft_casts_spell trigger, CLA-297/CLA-361 family. The closest
// sibling is the Retaliation sub-lane in handleMeleeReactionAttack (same
// function, same trigger-keyed stamp block). Re-arm semantics: the `===`
// comparison self-re-arms when the round advances (a stamp blocks only its own
// round), and the Board-Clear seam evicts the key through the /round$/i pattern
// census in oncePerTurn.js clearCombatLatches. fixpass#400: the clear-lane
// registration landed — the key is listed in BOTH belt-and-suspenders lanes
// (navigationHandlers.js PLAYER_ROUND_LATCH_KEYS / Initiative.jsx
// clearPlayerRoundFlags, the #340 mechanism): the === reader cannot distinguish
// "this round" from a REUSED round number, so a combat-A round-1 survivor would
// alias round 1 of combat B; the two clear lanes re-arm it at the round-wrap /
// initiative-roll seams. (fixpass#401 registered the Counterspell co-facial
// in both clear lanes — the reaction-lane registration census is now
// complete.)
const MAGE_SLAYER_ROUND_KEY = '_Mage_Slayer_usedRound';

// fixpass#402 follow-on 1: Guardian ("Immediately after a creature within 5
// feet of you takes the Disengage action or hits a target other than you with
// an attack...") — once-per-round Reaction latch on the holder's name for the
// creature_disengages_or_hits_other_within_5ft trigger, the #398→#399 class on
// the Sentinel Guardian face: repeated same-round presses re-fired while
// enforcement is off (the enforcement layer is a NO-OP there — the assertCanAct
// fast path — and never consults per-feature keys; turnState.js is "Orthogonal
// to the existing per-feature round latches"), so this lane's own latch is the
// only face that binds same-round re-fires — the Retaliation/Counterspell/
// Mage Slayer canon stamps. Re-arm semantics: the `===` comparison self-re-arms
// when the round advances (a stamp blocks only its own round), and the two
// clear lanes (navigationHandlers.js PLAYER_ROUND_LATCH_KEYS / Initiative.jsx
// clearPlayerRoundFlags, the #340/#400/#401 registration mechanism) re-arm it
// at the round-wrap / initiative-roll seams — an UNREGISTERED latch would alias
// a combat-A round-1 survivor onto combat B's round 1 through the === reader
// (the cross-combat same-round collision face #400/#401 just closed).
const GUARDIAN_ALLY_DEFENSE_ROUND_KEY = '_Guardian_usedRound';

// CLA-158: Hand of Harm ("When a creature you can see within 5 feet of you hits
// on an attack roll...") — holder-targeted round latch, CLA-361/CLA-383 family.
// Cleared at round wrap in Initiative.jsx clearPlayerRoundFlags +
// navigationHandlers.js PLAYER_ROUND_LATCH_KEYS.
function holderHitReactionLatchKey(featureName) {
    return `_${String(featureName).replace(/\s+/g, '_')}_usedRound`;
}

// CLA-158: level-scaled damage expression ({'11':'2d6','17':'3d6'}), same
// semantics as bonusAttacksHandler's resolveHandOfHarmExpression lane — the raw
// classes.json row carries the lv3 base and the scaling map, so the handler must
// resolve it at execution time (lv20 standalone HoH = 3d6, not 1d6).
function resolveReactionDamageExpression(auto, playerStats) {
    const scaling = auto.scaling || {};
    let expression = auto.damageExpression || '';
    const levels = Object.keys(scaling).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
    for (const level of levels) {
        if (playerStats.level >= level) expression = String(scaling[level]);
    }
    return expression;
}

function holderHitRefuse(action, playerName, campaignName, description) {
    const slug = String(action.name).toLowerCase().replace(/[^a-z0-9]+/g, '_');
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: `${slug}_refused`,
        name: action.name,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[reactionDamage] Error logging refusal:', e); });
    return refusalPopup(action, action.automation, description);
}

// CLA-158: gate for the holder-targeted trigger creature_within_5ft_hits_on_attack_roll.
// The holder is the DEFENDER — the target is taken from lastAttack (mirrors the
// CLA-150 Glorious Defense seam: findLastAttack + target-side trigger), never the
// holder's own armed-target slot, which is empty post-hit and made the reaction
// permanently refuse ("requires a target"). RAW wording is the attack ROLL hitting
// ("hits on an attack roll"), so a 0-damage hit (immunity) still triggers — unlike
// the CLA-150 damage-rollback rider which requires totalDamage>0. Adjacency is
// lenient per playbook §42 (isWithinRange passes gridless/unpositioned).
async function gateCreatureHitHolder(action, auto, playerStats, campaignName) {
    const playerName = playerStats.name;
    const refuse = (description) => holderHitRefuse(action, playerName, campaignName, description);

    const lastAttack = await findLastAttack(campaignName);
    const attackerName = lastAttack.attackerName;

    if (!lastAttack.attackEvent || !attackerName) {
        return { refusal: refuse(`No recent attack found. ${action.name} triggers when a creature within 5 feet of you hits you on an attack roll.`) };
    }
    if (attackerName === playerName) {
        return { refusal: refuse(`${action.name}: you cannot trigger this reaction on yourself.`) };
    }
    if (lastAttack.targetName !== playerName) {
        return { refusal: refuse(`You were not the target of the last attack (${lastAttack.targetName} was). ${action.name} only triggers when a creature within 5 feet of you hits you.`) };
    }
    if (lastAttack.attackEvent.hit !== true) {
        return { refusal: refuse(`The last attack by ${attackerName} missed — ${action.name} requires a hit on an attack roll.`) };
    }

    const rangeFt = rangeToFeet(auto.range) ?? 5;
    const withinRange = await isWithinRange(playerName, attackerName, rangeFt);
    if (!withinRange) {
        return { refusal: refuse(`${attackerName} is not within ${rangeFt} feet of you. ${action.name} requires the attacker to be within ${rangeFt} feet.`) };
    }

    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    const latchKey = holderHitReactionLatchKey(action.name);
    const usedRound = Number(getRuntimeValue(playerName, latchKey, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family PRECEDENT — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch coerces to NaN
    // through Number(), and `NaN === currentRound` is FALSE — the once-per-round
    // gate FAILS OPEN and admits same-round re-use (a DECISION leak, not a NaN
    // write — the stamp side writes a finite round). The ?? 0 default leg is
    // provably finite, so non-finite can ONLY be a corrupt stored bucket. FAIL
    // CLOSED: loud console.error + defect-naming popup, ZERO writes, NO
    // refusal-log row (a corrupt store is NOT an already-used row). Bounded,
    // never a brick: the round-wrap / initiative-roll clear lanes null this key
    // unconditionally (PLAYER_ROUND_LATCH_KEYS / clearPlayerRoundFlags).
    // Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[reactionDamageHandler] Refusing holder-hit reaction — stored round latch is not a finite number:', playerName, latchKey);
        return { refusal: refusalPopup(action, action.automation, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`) };
    }
    if (usedRound === currentRound) {
        return { refusal: refuse(`You have already used ${action.name} this round — your Reaction is spent until your next turn.`) };
    }

    return { attackerName, latchKey, currentRound };
}

function refusalPopup(action, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
            automation: auto,
        },
    };
}

// Gates for the generic no-save reaction_damage consumers whose data declares
// trigger 'damage_from_adjacent_creature' (CLA-297 Retaliation). Every OTHER
// dataset trigger rides its own gate before the generic path: Reactive
// Strike's creature_enters_reach_while_holding_polearm rides the dedicated
// FT-103 lane (gateReactiveStrike, handle()-dispatched before this function),
// Mage Slayer's creature_within_5ft_casts_spell rides gateNearbySpellCast
// (fixpass#398), and the 2024 Sentinel Guardian's
// creature_disengages_or_hits_other_within_5ft rides gateGuardianAllyDefense
// (fixpass#402). The generic path below serves only trigger-less rows.
// W13=A (unlogged-refusal residue part iv-a): all six non-latch gates below are
// POST-PRESS denials of the '1 reaction' press — the same press path as the
// round-latch face fixed in part (iii) (CharReactions.handleReactionClick →
// executeHandler; the popup denial renders via setPopupHtml). Each gets its
// '<feature>_refused' row before the unchanged popup, nothing spent. Token
// provenance: no_recent_attack / not_target_of_last_attack = the in-file
// Energy-Redirection twins, byte-exact; no_damage_dealt = the giantAncestry
// attackerHitRefusal token (direction-agnostic totalDamage-0 blocker, applied
// here in the logFeatureRefusal reason-field shape); out_of_range = the
// reaction-family range token (bardic attacker-range lane / countercharm);
// self_attack / attack_was_ranged are MINTED — no fleet or in-file twin names
// the self-attacker / ranged-attack blockers.
async function gateAdjacentDamageReaction(action, auto, playerStats, lastAttackResult, campaignName) {
    const playerName = playerStats.name;
    const lastAttack = lastAttackResult.attackEvent;
    const attackerName = lastAttackResult.attackerName;

    if (!lastAttack || !attackerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return refusalPopup(action, auto, `${action.name}: No recent attack found. ${action.name} triggers when a creature within 5 feet of you deals damage to you.`);
    }
    if (attackerName === playerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'self_attack', why: 'you cannot attack yourself — the triggering attack must come from another creature.' });
        return refusalPopup(action, auto, `${action.name}: you cannot attack yourself — the triggering attack must come from another creature.`);
    }
    if (lastAttackResult.targetName !== playerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_target_of_last_attack', why: 'you were not the target of the last attack.' });
        return refusalPopup(action, auto, `You were not the target of the last attack (${lastAttackResult.targetName} was). ${action.name} only triggers when you take damage.`);
    }
    if (!(lastAttackResult.totalDamage > 0)) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_damage_dealt', why: 'the last attack dealt you no damage.' });
        return refusalPopup(action, auto, `The last attack dealt you no damage. ${action.name} triggers only when you take damage.`);
    }
    if (lastAttack.weaponType === 'ranged') {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'attack_was_ranged', why: 'the last attack was a Ranged attack.' });
        return refusalPopup(action, auto, `The last attack was a Ranged attack. ${action.name} only triggers when a creature within 5 feet of you deals damage to you.`);
    }
    const within5ft = await isWithinRange(playerName, attackerName, 5);
    if (!within5ft) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'out_of_range', why: `${attackerName} is not within 5 feet of you.` });
        return refusalPopup(action, auto, `${attackerName} is not within 5 feet of you. ${action.name} requires the attacker to be adjacent.`);
    }
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    const usedRound = Number(getRuntimeValue(playerName, ADJACENT_DAMAGE_REACTION_ROUND_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16, same lane shape as the holder-hit gate
    // above): a corrupt stored latch coerces to NaN, `NaN === currentRound` is
    // FALSE and the once-per-round gate FAILS OPEN (same-round re-use — a DECISION
    // leak, not a NaN write). The ?? 0 default leg is provably finite, so non-finite
    // can ONLY be a corrupt stored bucket. FAIL CLOSED: loud console.error +
    // defect-naming popup, ZERO writes, NO logFeatureRefusal row (a corrupt store
    // is NOT an already_used_this_round row). Bounded: the round-wrap /
    // initiative-roll clear lanes null this key unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[reactionDamageHandler] Refusing adjacent-damage reaction — stored round latch is not a finite number:', playerName, ADJACENT_DAMAGE_REACTION_ROUND_KEY);
        return refusalPopup(action, auto, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`);
    }
    if (usedRound === currentRound) {
        // W13=A closure sweep (unlogged-refusal residue part (iii)): this round-latch
        // denial was popup-only — a divergence from the holder-hit lane's refuse()
        // (which logs). Row via the in-file house-rule helper (new rows via
        // common/refusalLog.js, the W13=G12c promotion idiom) with the fleet
        // round-latch token 'already_used_this_round' (parry / commandingPresence).
        // Before the popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'already_used_this_round', why: 'already used this round — your Reaction is spent until your next turn.' });
        return refusalPopup(action, auto, `You have already used ${action.name} this round — your Reaction is spent until your next turn.`);
    }
    return null;
}

// fixpass#398: trigger gate for the Mage Slayer row (5e feats.json mage-slayer —
// the ONLY row in any dataset carrying the creature_within_5ft_casts_spell token;
// the 2024 mage-slayer is an ASI row with no automation). Pre-fix the generic
// no-save path accepted ANY press unvalidated: targetName rode
// lastAttack.attackerName raw (null with no recent event, stale after a different
// creature's attack) and a press after a plain WEAPON attack fired the reaction —
// the filed fail-open (PP150/#379 follow-on 3). Gate shape = the in-lane
// gateAdjacentDamageReaction/gateCreatureHitHolder idiom: existence → self →
// spell-origin → adjacency; every refusal a logFeatureRefusal row + the
// refusalPopup, nothing spent. fixpass#399: the once-per-round latch joined this
// gate as its FINAL check (after adjacency — the gateAdjacentDamageReaction
// order): the enforcement layer is a NO-OP while enforcement is off (the
// assertCanAct fast path) and never consults per-feature keys (turnState.js:
// "Orthogonal to the existing per-feature round latches"), so this lane's own
// latch is the only face that binds same-round re-fires — the sibling
// Retaliation/Reactive Strike/Thought Shield/Hand of Harm/Counterspell latches.
// Stamp seam: the trigger-keyed block in handleMeleeReactionAttack (the
// Retaliation block is the exact sibling).
// Spell-origin rides spellOriginLastAttack (monsterSpellReflection MA-1488
// byte-mirror of the MA-0013 isSpellOriginLastAttack seam — the landed
// spell-cast event-class predicate: save/DC stamps (saveProcessing
// isSpellDamage), monster spell stamps (CLA-324), and school-stamped spell-
// attack casts (damageSchool — the MA-0245 Fire Bolt stamp shape). Graph-
// neutral reuse: every monsterSpellReflection import is already in this file's
// import set. RESIDUAL (reported, not lane-fixable): casts that stamp no
// lastAttack record at all (utility casts — no damage/save/roll) are invisible
// to ANY lastAttack-based gate and refuse loudly here; closing that face needs
// stamp-pipeline work.
async function gateNearbySpellCast(action, auto, playerStats, lastAttackResult, campaignName) {
    const playerName = playerStats.name;
    const attackEvent = lastAttackResult.attackEvent;
    const casterName = lastAttackResult.attackerName;

    if (!attackEvent || !casterName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_attack', why: 'no recent spell cast found.' });
        return refusalPopup(action, auto, `${action.name}: No recent spell cast found. ${action.name} triggers when a creature within 5 feet of you casts a spell.`);
    }
    if (casterName === playerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'self_attack', why: 'you cannot trigger this reaction on yourself — the triggering spell must come from another creature.' });
        return refusalPopup(action, auto, `${action.name}: you cannot trigger this reaction on yourself — the triggering spell must come from another creature.`);
    }
    if (!spellOriginLastAttack(attackEvent)) {
        // Token MINTED — no fleet or in-file twin names the non-spell blocker
        // (the self_attack/attack_was_ranged minting precedent above).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_a_spell_cast', why: 'the most recent attack was not a spell cast.' });
        return refusalPopup(action, auto, `${action.name}: The most recent attack was not a spell cast. ${action.name} triggers when a creature within 5 feet of you casts a spell.`);
    }
    const rangeFt = rangeToFeet(auto.range) ?? 5;
    const withinRange = await isWithinRange(playerName, casterName, rangeFt);
    if (!withinRange) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'out_of_range', why: `${casterName} is not within ${rangeFt} feet of you.` });
        return refusalPopup(action, auto, `${casterName} is not within ${rangeFt} feet of you. ${action.name} requires the caster to be adjacent.`);
    }
    // fixpass#399: the once-per-round latch read — FINAL check (the
    // gateAdjacentDamageReaction order: a trigger-invalid press gets its
    // trigger-reason row, never the already-used row). Fleet round-latch token
    // 'already_used_this_round' (parry / commandingPresence twins above).
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    const usedRound = Number(getRuntimeValue(playerName, MAGE_SLAYER_ROUND_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16, same lane shape as the
    // gateAdjacentDamageReaction gate above): a corrupt stored latch coerces to
    // NaN, `NaN === currentRound` is FALSE and the once-per-round gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write). The ?? 0 default
    // leg is provably finite, so non-finite can ONLY be a corrupt stored bucket.
    // FAIL CLOSED: loud console.error + defect-naming popup, ZERO writes, NO
    // logFeatureRefusal row (a corrupt store is NOT an already-used row).
    // Bounded: the Board-Clear /round$/i census evicts this key; the round
    // advances self-re-arm the === comparison. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[reactionDamageHandler] Refusing Mage Slayer — stored round latch is not a finite number:', playerName, MAGE_SLAYER_ROUND_KEY);
        return refusalPopup(action, auto, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`);
    }
    if (usedRound === currentRound) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'already_used_this_round', why: 'already used this round — your Reaction is spent until your next turn.' });
        return refusalPopup(action, auto, `You have already used ${action.name} this round — your Reaction is spent until your next turn.`);
    }
    return null;
}

// fixpass#402: trigger gate for the 2024 Sentinel "Guardian" row
// (2024/feats.json:2488-2495 — the ONLY row in any dataset carrying the
// creature_disengages_or_hits_other_within_5ft token; the 5e Sentinel is a
// flat passive_rule feat with NO reaction automation — no twin). Pre-fix the
// generic no-save path accepted ANY press unvalidated: targetName rode
// lastAttack.attackerName raw and a press after a plain weapon attack (even
// one against the holder) fired the reaction — the filed fail-open (PP169
// filing 4, the #398 Mage Slayer face's sibling). Gate shape = the in-lane
// gateCreatureHitHolder/gateNearbySpellCast idiom: existence → self →
// holder-targeted → hit → adjacency; every refusal a logFeatureRefusal row +
// the refusalPopup, nothing spent.
// THE TRIGGER IS A DISJUNCTION and only ONE disjunct is verifiable:
// "takes the Disengage action OR hits a target other than you with an
// attack". The hits-another disjunct is fully checkable from the lastAttack
// stamp (hit + targetName + attackerName — storeCampaignLastAttack stamps all
// three on every attack, PC and monster lanes alike) + the §42
// gridless-lenient isWithinRange adjacency (rangeToFeet(auto.range) ?? 5 —
// the row's '5_ft' parses to 5). The DISENGAGE disjunct has NO event source
// anywhere in the app: the base Disengage action is a tooltip-only display
// span (CharActions.jsx base-action-info — no click handler, no stamp); the
// bonus-action disengage lanes stamp a multi-source no_opportunity_attacks
// STATE (not an event, and semantically inverted — it PREVENTS OAs); the
// movement OA trigger lane (opportunityTrigger.js onTokenMoveLanded) is
// enforcement-gated "left reach" grid-token vocabulary, a different event
// class. A disengage-only press therefore refuses loudly here (the
// hits-another legs below) — the residual-blindness canon (#398's
// utility-cast residual); the GM's manual Opportunity Attack row remains the
// adjudicated disengage-OA path. Closing the disengage face needs a
// Disengage-action event source — stamp-pipeline work, reported not
// lane-fixable. fixpass#402 follow-on 1: the once-per-round latch joined this
// gate as its FINAL check (after adjacency — the gateNearbySpellCast order),
// the #398→#399 class on this face; the key is registered in BOTH clear lanes
// in the SAME dispatch (navigationHandlers.js PLAYER_ROUND_LATCH_KEYS +
// Initiative.jsx clearPlayerRoundFlags, the #340/#400/#401 mechanism) — an
// unregistered latch would reintroduce the cross-combat aliasing face.
async function gateGuardianAllyDefense(action, auto, playerStats, lastAttackResult, campaignName) {
    const playerName = playerStats.name;
    const attackEvent = lastAttackResult.attackEvent;
    const attackerName = lastAttackResult.attackerName;

    if (!attackEvent || !attackerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return refusalPopup(action, auto, `${action.name}: No recent attack found. ${action.name} triggers when a creature within 5 feet of you hits a target other than you with an attack.`);
    }
    if (attackerName === playerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'self_attack', why: 'you cannot trigger this reaction on yourself — the triggering attack must come from another creature.' });
        return refusalPopup(action, auto, `${action.name}: you cannot trigger this reaction on yourself — the triggering attack must come from another creature.`);
    }
    if (lastAttackResult.targetName === playerName) {
        // Token MINTED — no fleet or in-file twin names the holder-as-target
        // blocker (the not_a_spell_cast/self_attack/attack_was_ranged minting
        // precedent). Guardian needs a target OTHER than the holder.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'target_was_you', why: 'the last attack targeted you, not another creature.' });
        return refusalPopup(action, auto, `${action.name}: The last attack targeted you — ${action.name} triggers when a creature within 5 feet of you hits a target other than you with an attack.`);
    }
    if (attackEvent.hit !== true) {
        // Fleet twin 'attack_missed' (hurlThroughHellHandler / psionicStrikeHandler
        // / giantAncestryUtils) — the blocker is "no hit on an attack roll",
        // which a save-based-stamp shape (storeSpellLastAttack — no hit key)
        // also satisfies.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'attack_missed', why: 'the last attack missed.' });
        return refusalPopup(action, auto, `The last attack by ${attackerName} missed — ${action.name} requires a hit on a target other than you with an attack.`);
    }
    const rangeFt = rangeToFeet(auto.range) ?? 5;
    const withinRange = await isWithinRange(playerName, attackerName, rangeFt);
    if (!withinRange) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'out_of_range', why: `${attackerName} is not within ${rangeFt} feet of you.` });
        return refusalPopup(action, auto, `${attackerName} is not within ${rangeFt} feet of you. ${action.name} requires the attacker to be adjacent.`);
    }
    // fixpass#402 follow-on 1: the once-per-round latch read — FINAL check (the
    // gateAdjacentDamageReaction/gateNearbySpellCast order: a trigger-invalid
    // press gets its trigger-reason row, never the already-used row). Fleet
    // round-latch token 'already_used_this_round' (the parry / commandingPresence
    // twins above).
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    const usedRound = Number(getRuntimeValue(playerName, GUARDIAN_ALLY_DEFENSE_ROUND_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16, same lane shape as the
    // gateNearbySpellCast gate above): a corrupt stored latch coerces to
    // NaN, `NaN === currentRound` is FALSE and the once-per-round gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write). The ?? 0 default
    // leg is provably finite, so non-finite can ONLY be a corrupt stored bucket.
    // FAIL CLOSED: loud console.error + defect-naming popup, ZERO writes, NO
    // logFeatureRefusal row (a corrupt store is NOT an already-used row).
    // Bounded: the round-wrap / initiative-roll clear lanes null this key
    // unconditionally (PLAYER_ROUND_LATCH_KEYS / clearPlayerRoundFlags).
    // Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[reactionDamageHandler] Refusing Guardian — stored round latch is not a finite number:', playerName, GUARDIAN_ALLY_DEFENSE_ROUND_KEY);
        return refusalPopup(action, auto, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`);
    }
    if (usedRound === currentRound) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'already_used_this_round', why: 'already used this round — your Reaction is spent until your next turn.' });
        return refusalPopup(action, auto, `You have already used ${action.name} this round — your Reaction is spent until your next turn.`);
    }
    return null;
}

function getChosenResistanceTypes(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, '_Energy_Resistances_chosenTypes', campaignName);
    return Array.isArray(stored) ? stored : [];
}

async function consumeResourceCost(auto, playerStats, campaignName, actionName) {
    if (auto.resourceCost === 'focus_point') {
        // CLA-158: the old blanket skip (isHandOfHarm && hasFlurryHealingHarm)
        // charged 0 FP on EVERY standalone Hand of Harm press once the monk held
        // the lv11 passive. The Flurry lane's free harm legs route through
        // bonusAttacksHandler.handleBonusAttacks (they never reach this
        // handler) — standalone RAW cost is 1 Focus Point, so charge it here.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const maxFocus = classLevel?.focus_points || 0;
        const currentFocus = Number(getRuntimeValue(playerStats.name, 'focusPoints', campaignName) ?? maxFocus);

        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
        // elementalBurstHandler #360 precedent — same focusPoints shape): a
        // non-numeric focusPoints bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — the gate below would PASS and the spend would
        // write NaN−1. The default leg is provably finite (focus_points || 0,
        // coerced), so non-finite can ONLY be a corrupt stored bucket. Refuse
        // loudly naming the defect, ZERO writes. Finiteness, not typeof.
        // PP143 ruling (2026-12-18): the {ok:false, corrupt:true} marker + a
        // DEFECT-NAMING message (never the exhaustion copy) — a corrupt store
        // is NOT an exhaustion face, so the caller must not write a
        // resource_cost_unavailable / holderHitRefuse row (family law:
        // refusalLog.js — data-hole guards stay console-only).
        if (!Number.isFinite(currentFocus)) {
            console.error('[reactionDamageHandler] Refusing Focus Point spend — stored focusPoints is not a finite number:', playerStats.name);
            return { ok: false, corrupt: true, message: 'its stored focusPoints counter is invalid' };
        }

        if (currentFocus <= 0) {
            return { ok: false, message: 'No Focus Points remaining.' };
        }

        await setRuntimeValue(playerStats.name, 'focusPoints', currentFocus - 1, campaignName);
        return { ok: true };
    }

    if (auto.uses_expression) {
        const usesKey = getRuntimeUsesKey(actionName);
        const maxUses = evaluateAutoExpression(auto.uses_expression, playerStats);
        const storedUses = getRuntimeValue(playerStats.name, usesKey, campaignName);
        const currentUses = Number(storedUses ?? maxUses);
        // Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom): a
        // non-numeric uses bucket coerces to NaN through Number(), and
        // `NaN <= 0` is FALSE — the gate below would PASS and the spend would
        // write NaN−1. TWO-operand form: the default leg is the automation
        // expression evaluator (NOT provably finite — it can return ±Infinity),
        // so only a PRESENT non-finite stored bucket is refused here; an
        // evaluator-side non-finite default is a data defect for its own line.
        // Refuse loudly naming the defect, ZERO writes. Finiteness, not typeof.
        // PP143 ruling (2026-12-18): the {ok:false, corrupt:true} marker + a
        // DEFECT-NAMING message (never the exhaustion copy) — a corrupt store
        // is NOT an exhaustion face, so the caller must not write a
        // resource_cost_unavailable / holderHitRefuse row (family law:
        // refusalLog.js — data-hole guards stay console-only).
        if (storedUses != null && !Number.isFinite(currentUses)) {
            console.error('[reactionDamageHandler] Refusing uses spend — stored uses bucket is not a finite number:', playerStats.name, usesKey, storedUses);
            return { ok: false, corrupt: true, message: 'its stored uses counter is invalid' };
        }
        if (currentUses <= 0) {
            return { ok: false, message: `${actionName} has no uses remaining.` };
        }
        await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
        return { ok: true };
    }

    return { ok: true };
}

// CLA-158: holder-targeted trigger — the holder was the one hit, so the
// reaction's target is the attacker from lastAttack (CLA-150 seam), gated
// on hit + adjacency + once-per-round latch BEFORE any resource spend.
// Non-holder triggers keep the existing armed-target resolution byte-identical.
async function resolveSaveBranchTarget({ action, auto, playerStats, campaignName }) {
    let holderGate = null;
    let targetName = null;

    if (auto.trigger === 'creature_within_5ft_hits_on_attack_roll') {
        holderGate = await gateCreatureHitHolder(action, auto, playerStats, campaignName);
        if (holderGate.refusal) return { refusal: holderGate.refusal };
        targetName = holderGate.attackerName;
    } else {
        const targetInfo = await resolveTarget(campaignName, playerStats.name);
        if (!targetInfo?.target) {
            // W13=A (part iv-a): post-press denial — row before the unchanged
            // popup. The sibling resource refusals below already log
            // (resource_cost_unavailable, W13=G12c); this target gate was the
            // lane's last popup-only face. Fleet token 'no_armed_target'
            // (warMagicSpellHandler — same missing-armed-target semantics); why
            // mirrors the popup copy minus the feature-name prefix (the helper
            // frames it).
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_armed_target', why: 'requires a target. Select a creature in combat and try again.' });
            return { refusal: refusalPopup(action, auto, `${action.name} requires a target. Select a creature in combat and try again.`) };
        }
        targetName = targetInfo.target.name;
    }

    const resourceResult = await consumeResourceCost(auto, playerStats, campaignName, action.name);
    if (!resourceResult.ok) {
        // PP143 ruling (2026-12-18): a corrupt resource store is NOT an
        // exhaustion face — family law (refusalLog.js: data-hole guards stay
        // console-only; the #361 NaN-GATE guard family). consumeResourceCost
        // already logged loudly naming the defect; the caller adds the
        // defect-naming popup and ZERO campaign rows — no
        // resource_cost_unavailable row, and no holderHitRefuse row (the
        // holder-gate residue rides the same ruling).
        if (resourceResult.corrupt) {
            return { refusal: refusalPopup(action, auto, `${action.name} could not be used — ${resourceResult.message}. Nothing was spent.`) };
        }
        // CLA-158: refusals log (CLA-337 storms_thunder_refused shape) — popup-only
        // refusals were the §7 gap. This lane's only resourceCost consumer is the
        // focus_point Hand of Harm row.
        if (holderGate) {
            return { refusal: holderHitRefuse(action, playerStats.name, campaignName, `${action.name} refused — ${resourceResult.message} Nothing was spent.`) };
        }
        // W13=G12c promotion (G11-b list): the non-holder sibling of the :232
        // holder-lane refusal was popup-only — log via the shared helper
        // (house rule: new rows via common/refusalLog.js), popup kept, the
        // spend itself failed so nothing was spent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'resource_cost_unavailable', why: resourceResult.message });
        return { refusal: refusalPopup(action, auto, resourceResult.message) };
    }

    // Stamp the latch before the save prompt so a spent Reaction cannot refire
    // within the round (CLA-361 order; FP pre-modal spend = paid value, CLA-113).
    if (holderGate) {
        await setRuntimeValue(playerStats.name, holderGate.latchKey, holderGate.currentRound, campaignName);
    }

    return { targetName };
}

export async function handle(action, playerStats, campaignName, _mapName, characters = []) {
    const auto = action.automation;

    if (auto?.trigger === 'psychic_damage_received') {
        return await handleThoughtShield(action, playerStats, campaignName);
    }

    if (auto?.trigger === 'creature_enters_reach_while_holding_polearm') {
        return await handleReactiveStrike(action, auto, playerStats, campaignName);
    }

    if (auto?.trigger === 'damage_taken_of_chosen_resistance_type') {
        return await handleEnergyRedirection(action, playerStats, campaignName);
    }

    if (!auto.saveType) {
        return await handleMeleeReactionAttack(action, auto, playerStats, campaignName);
    }

    const resolved = await resolveSaveBranchTarget({ action, auto, playerStats, campaignName });
    if (resolved.refusal) return resolved.refusal;
    const targetName = resolved.targetName;

    // CLA-158: Monk spellcasting ability is Wisdom — buildSaveDc's 'ability'
    // path defaults to CON without this stamp (CLA-144 convention).
    const saveAbility = auto.saveAbility || (playerStats.class?.name === 'Monk' ? 'WIS' : 'CON');
    const saveDc = buildSaveDc({ ...auto, saveAbility }, playerStats);
    const saveType = auto.saveType || 'CON';
    const { promptId } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerStats.name,
        saveType,
        saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} triggered — ${targetName} must make ${saveType} save (DC ${saveDc})`,
        promptId,
    }).catch((e) => { console.error("[reactionDamage] Error:", e); });

    const handleSaveResult = async (event) => {
        if (event.detail.promptId !== promptId) return;

        if (!event.detail.success) {
            await applySaveFailureEffects({ auto, action, playerStats, campaignName, targetName, characters });
        }

        window.removeEventListener('save-result', handleSaveResult);
    };

    window.addEventListener('save-result', handleSaveResult);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            targetName,
            description: `${targetName} must make a ${saveType} saving throw (DC ${saveDc}).`,
            automation: auto,
        },
    };
}

async function applyFailDamage({ auto, action, playerStats, campaignName, targetName, characters }) {
    const damageExpression = resolveReactionDamageExpression(auto, playerStats);
    if (!damageExpression) return;
    const damageResult = rollExpression(damageExpression);
    if (!damageResult) return;

    const damageType = auto.damageType || 'Necrotic';
    addEntry(campaignName, {
        type: 'roll',
        characterName: playerStats.name,
        rollType: 'damage',
        name: action.name + ' Damage',
        targetName,
        damageType,
        total: damageResult.total,
        formula: damageExpression,
        rolls: damageResult.rolls,
        description: `${action.name} dealt ${damageResult.total} ${damageType} damage to ${targetName}.`,
    }).catch((e) => { console.error("[reactionDamage] Error:", e); });

    const cs = await getCombatContext(campaignName);
    if (cs) {
        await applyDamageToTarget(cs, targetName, damageResult.total, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
    } else {
        console.error('[reactionDamage] No combat context — damage not applied:', { actionName: action.name, targetName });
    }
}

async function applyFailInfliction({ auto, action, campaignName, targetName, playerName }) {
    if (!auto.alsoInflicts) return;
    const inflicted = auto.alsoInflicts;
    // CLA-158: campaignName threaded (CLA-150 buildProtectedRefusal shape) — an
    // unthreaded read can miss the live campaign store. Registered te lane
    // (disadvantage_next_attack) consumed/cleared by attackPostProcessing.
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const newEffects = [...storedEffects, {
        target: targetName,
        source: action.name,
        option: inflicted,
        effect: inflicted,
        duration: 'until_used',
    }];
    await writeTargetEffectsBucket(newEffects, campaignName);

    // fixpass#416: log truth — the condition row DERIVES from the same token the
    // te row commits (the old hardcoded 'Disadvantage on next attack roll' prose
    // lied for every other token): the registry label is the single source of
    // truth for a registered token; for an unregistered token the raw value IS
    // the data truth (getEffectDefinition returns undefined for unknown keys).
    const definition = getEffectDefinition(inflicted);
    addEntry(campaignName, {
        type: 'condition',
        characterName: targetName,
        action: 'applied',
        condition: definition ? definition.label : inflicted,
        reason: `${playerName || action.name}'s ${action.name} (failed saving throw)`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[reactionDamage] Error logging inflicted condition:', e); });
}

function applyFailPhysiciansTouch({ playerStats, campaignName, targetName }) {
    const hasPhysiciansTouch = playerStats.specialActions?.some(f => f.name === "Physician's Touch");
    if (!hasPhysiciansTouch) return;
    const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const condArray = Array.isArray(conditions) ? conditions : [];
    if (!condArray.includes('poisoned')) {
        setRuntimeValue(targetName, 'activeConditions', [...condArray, 'poisoned'], campaignName);
    }
}

async function applySaveFailureEffects({ auto, action, playerStats, campaignName, targetName, characters }) {
    await applyFailDamage({ auto, action, playerStats, campaignName, targetName, characters });
    await applyFailInfliction({ auto, action, campaignName, targetName, playerName: playerStats.name });
    applyFailPhysiciansTouch({ playerStats, campaignName, targetName });
}

// FT-102 (FIXED, ea10fa115): refusals log `automation` + `<feature>_refused`
// with a reason token (playbook §5, CLA-337 shape) — popup-only refusals were
// the §7 gap. FT-103 Reactive Strike spends its Reaction as a round latch on
// the holder, so refusals are zero-spend: nothing stamped, nothing logged spent.
function reactiveStrikeRefuse(action, playerName, campaignName, description) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'reactive_strike_refused',
        name: action.name,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[reactiveStrike] Error logging refusal:', e); });
    return refusalPopup(action, action.automation, description);
}

// FT-103: resolve the Reactive Strike attack — the RAW says "one melee attack
// against a creature that enters the 5-foot reach you have WITH THAT WEAPON",
// so the equipped polearm's action row is the canonical dice source (Glaive =
// 1d10+Slashing+STR). Equipped state comes from playerStats.inventory.equipped,
// NEVER the campaign-global lastAttack weapon identity (FT-102 stale-gate family:
// ~12 rider/consume seams re-stamp lastAttack full-replacement — playbook §2523).
async function findEquippedPolearmAttack(playerStats) {
    const equipped = playerStats.inventory?.equipped || [];
    const polearmNames = [];
    for (const name of equipped) {
        const baseName = String(name).replace(/\s*\+\s*\d+\b.*$/, '').trim();
        if (await isPolearmWeapon(name) || await isPolearmWeapon(baseName)) {
            polearmNames.push(name);
        }
    }
    if (polearmNames.length === 0) return null;
    const attacks = playerStats.attacks || [];
    const polearmMelee = attacks.filter(a =>
        a.type === 'Action' && polearmNames.includes(a.weaponName || a.name));
    // RAW Reactive Strike is a MELEE attack with that weapon — prefer the
    // melee row over a thrown-Spear ranged row of the same name.
    return polearmMelee.find(a => a.range === MELEE_REACH_FEET)
        || polearmMelee[0]
        || attacks.find(a => a.type === 'Action' && a.range === MELEE_REACH_FEET)
        || attacks[0]
        || null;
}

// FT-103: target-identity refusals for the reach-entry gate (target rides the
// armed-target slot — the entering creature the GM selected on the initiative
// card, same seam the OA lane uses).
function reactiveStrikeTargetRefusal(action, cs, targetName, playerName, refuse) {
    if (!targetName) {
        return refuse(`${action.name} requires a target — select the entering creature as your target and try again. Nothing was spent.`);
    }
    if (targetName === playerName) {
        return refuse(`${action.name}: you cannot attack yourself — the triggering creature must be another creature.`);
    }
    const targetCreature = cs?.creatures?.find(c => c.name === targetName);
    if (targetCreature && targetCreature.currentHp <= 0) {
        return refuse(`${targetName} is already defeated. Cannot make a Reactive Strike against a creature that's already down.`);
    }
    return null;
}

// FT-103: gridless GM-adjudicated reach-entry model — token movement is grep-zero
// app-wide (playbook §70) and EB-joined combatants arrive tokenless (CLA-046), so
// the GM clicks the row when a creature enters reach and the entering creature rides
// the armed-target slot (same verified seam the OA lane uses, CharReactions.jsx
// handleOpportunityAttack / resolveTarget). Gate order: round latch → equipped
// polearm → target identity → range. Refusals spend nothing.
async function gateReactiveStrike(action, auto, playerStats, campaignName) {
    const playerName = playerStats.name;
    const refuse = (description) => reactiveStrikeRefuse(action, playerName, campaignName, description);

    const cs = await getCombatContext(campaignName);
    const currentRound = Number(cs?.round ?? 1);
    const usedRound = Number(getRuntimeValue(playerName, REACTIVE_STRIKE_ROUND_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch coerces to NaN,
    // `NaN === currentRound` is FALSE and the once-per-round gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write). The ?? 0 default leg
    // is provably finite, so non-finite can ONLY be a corrupt stored bucket. FAIL
    // CLOSED: loud console.error + defect-naming popup, ZERO writes, NO
    // reactive_strike_refused row (a corrupt store is NOT an already-used row).
    // Bounded: the round-wrap / initiative-roll clear lanes null this key
    // unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[reactionDamageHandler] Refusing Reactive Strike — stored round latch is not a finite number:', playerName, REACTIVE_STRIKE_ROUND_KEY);
        return { refusal: refusalPopup(action, action.automation, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`) };
    }
    if (usedRound === currentRound) {
        return { refusal: refuse(`You have already used ${action.name} this round — your Reaction is spent until your next turn.`) };
    }

    const attack = await findEquippedPolearmAttack(playerStats);
    if (!attack) {
        return { refusal: refuse(`${action.name} requires you to be holding a Quarterstaff, Spear, or a weapon with the Heavy and Reach properties.`) };
    }

    const targetInfo = await resolveTarget(campaignName, playerName);
    const targetName = targetInfo?.target?.name || null;
    const targetRefusal = reactiveStrikeTargetRefusal(action, cs, targetName, playerName, refuse);
    if (targetRefusal) return { refusal: targetRefusal };

    const rangeFt = rangeToFeet(auto.range) ?? 5;
    const inRange = await isWithinRange(playerName, targetName, rangeFt);
    if (!inRange) {
        return { refusal: refuse(`${targetName} is not within ${rangeFt} feet of you. ${action.name} attacks a creature entering the ${rangeFt}-foot reach you have with your polearm.`) };
    }

    return { attack, targetName, currentRound, rangeFt };
}

async function handleReactiveStrike(action, auto, playerStats, campaignName) {
    const gate = await gateReactiveStrike(action, auto, playerStats, campaignName);
    if (gate.refusal) return gate.refusal;
    const { attack, targetName, currentRound, rangeFt } = gate;

    // Stamp the latch BEFORE the attack resolves (CLA-361 order) so a spent
    // Reaction cannot refire within the round even if the attack popup is
    // abandoned mid-flight.
    await setRuntimeValue(playerStats.name, REACTIVE_STRIKE_ROUND_KEY, currentRound, campaignName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} used ${action.name} (Reaction) — melee attack against ${targetName}, who entered the ${rangeFt}-foot reach of their ${attack.name}.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[reactiveStrike] Error logging ability_use:', e); });

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName,
            sourceName: action.name,
        },
    };
}

// fixpass#399 ratchet offset (behavior-preserving extraction — the #394/#395/
// #397 landed idiom): the fresh-round latch stamp shared by BOTH trigger-keyed
// commit blocks in handleMeleeReactionAttack (the inline shape was
// getCombatContext → `?.round || 1` → setRuntimeValue, duplicated per block —
// the file's no-duplication canon). Reads a FRESH cs at the commit seam (CLA-
// 361 order) and stamps the holder-side round latch.
async function stampReactionRoundLatch(playerName, latchKey, campaignName) {
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    await setRuntimeValue(playerName, latchKey, currentRound, campaignName);
}

async function handleMeleeReactionAttack(action, auto, playerStats, campaignName) {
    const lastAttackResult = await findLastAttack(campaignName);
    const targetName = lastAttackResult.attackerName || null;

    if (auto.trigger === 'damage_from_adjacent_creature') {
        const refusal = await gateAdjacentDamageReaction(action, auto, playerStats, lastAttackResult, campaignName);
        if (refusal) return refusal;
    }

    // fixpass#398: the Mage Slayer spell-cast trigger gate — the trigger row is
    // gated BEFORE the attack-row selection, same sub-lane shape as the
    // damage_from_adjacent_creature gate above (see gateNearbySpellCast).
    if (auto.trigger === 'creature_within_5ft_casts_spell') {
        const refusal = await gateNearbySpellCast(action, auto, playerStats, lastAttackResult, campaignName);
        if (refusal) return refusal;
    }

    // fixpass#402: the Sentinel Guardian ally-defense trigger gate — same
    // sub-lane shape, BEFORE the attack-row selection (see
    // gateGuardianAllyDefense). fixpass#402 follow-on 1: the gate now ends in
    // the once-per-round latch read (FINAL check, the gateNearbySpellCast
    // order); the stamp lives in the trigger-keyed commit block below — the
    // Retaliation/Mage Slayer sibling shape.
    if (auto.trigger === 'creature_disengages_or_hits_other_within_5ft') {
        const refusal = await gateGuardianAllyDefense(action, auto, playerStats, lastAttackResult, campaignName);
        if (refusal) return refusal;
    }

    const meleeAttacks = (playerStats.attacks || []).filter(
        a => a.type === 'Action' && a.range === MELEE_REACH_FEET
    );
    const attack = meleeAttacks.length > 0 ? meleeAttacks[0] : (playerStats.attacks || [])[0];

    if (!attack) {
        // W13=A (part iv-a): post-press denial — the press reached here with the
        // trigger satisfied (Retaliation sub-lane) or as the generic press; this
        // is the terminal popup denial, so it gets its row before the unchanged
        // popup. Nothing is stamped/spent (the round-latch stamp sits after this
        // gate). Token mirrors the fleet 'no_spells_available' shape
        // (warMagicSpellHandler) — no attack-side fleet twin exists.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_melee_attack_available', why: 'no melee attack available.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No melee attack available.`,
                automation: auto,
            },
        };
    }

    if (auto.trigger === 'damage_from_adjacent_creature') {
        await stampReactionRoundLatch(playerStats.name, ADJACENT_DAMAGE_REACTION_ROUND_KEY, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} used ${action.name} (Reaction) — melee attack against ${targetName} in response to the ${lastAttackResult.totalDamage} damage taken from them.`,
            targetName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[reactionDamage] Error logging ability_use:', e); });
    }

    // fixpass#399: the Mage Slayer once-per-round latch stamp — the Retaliation
    // block above is the exact sibling (same function, same trigger-keyed shape,
    // stamp AFTER the no-attack gate so a refused press spends nothing; the
    // shared helper re-reads cs for a FRESH round at the commit seam).
    // PP170 filing 2 (#399 follow-on 2, constitution law: every automation
    // logs on trigger): the fire-path ability_use row joins the stamp — the
    // Retaliation row above is the exact sibling template (same fire shape:
    // stamp → row → attack_roll return). The row's trigger clause names the
    // trigger EVENT — the spell cast — per the trigger token
    // creature_within_5ft_casts_spell (sibling-template copy, no invented
    // product copy). The attack_roll return's weapon-attack row (CharReactions
    // rollAttack, isOpportunityAttack) is INCIDENTAL — shared with the base
    // attack lane, about the swing, not the reaction.
    if (auto.trigger === 'creature_within_5ft_casts_spell') {
        await stampReactionRoundLatch(playerStats.name, MAGE_SLAYER_ROUND_KEY, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} used ${action.name} (Reaction) — melee attack against ${targetName} in response to their spell cast.`,
            targetName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[reactionDamage] Error logging ability_use:', e); });
    }

    // fixpass#402 follow-on 3 (PP173; ride-along with #472 — the PP170 filing 2
    // twin, constitution law: every automation logs on trigger): the Guardian
    // fire-path ability_use row — pre-fix the fire logged NOTHING about the
    // reaction itself. The Retaliation/Mage Slayer rows above are the exact
    // sibling template (fire shape: stamp → row → attack_roll return). The
    // row's trigger clause names the trigger EVENT per the trigger token
    // creature_disengages_or_hits_other_within_5ft — the gate's own verbatim
    // vocabulary ("hits a target other than you with an attack",
    // gateGuardianAllyDefense's refusal copy), the #472 sibling-template
    // derivation (no invented product copy).
    // fixpass#402 follow-on 1: the once-per-round latch stamp joins the row —
    // the #399 stampReactionRoundLatch idiom in the SAME trigger-keyed block,
    // stamped BEFORE the #475 row (the Retaliation/Mage Slayer shape: stamp →
    // row → attack_roll return, so a spent Reaction cannot refire within the
    // round even if the attack popup is abandoned mid-flight). The key is
    // registered in BOTH clear lanes in THIS dispatch (navigationHandlers.js
    // PLAYER_ROUND_LATCH_KEYS + Initiative.jsx clearPlayerRoundFlags, the
    // #340/#400/#401 mechanism) — shipping an unregistered latch would
    // reintroduce the cross-combat aliasing face #400/#401 just closed.
    if (auto.trigger === 'creature_disengages_or_hits_other_within_5ft') {
        await stampReactionRoundLatch(playerStats.name, GUARDIAN_ALLY_DEFENSE_ROUND_KEY, campaignName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} used ${action.name} (Reaction) — melee attack against ${targetName} in response to their attack on a target other than you.`,
            targetName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[reactionDamage] Error logging ability_use:', e); });
    }

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName,
            sourceName: action.name,
        },
    };
}

// CLA-361: every gate refusal now writes a thought_shield_refused log line
// (CLA-337 storms_thunder_refused shape) — popup-only refusals were the §7 gap.
function thoughtShieldRefuse(action, warlockName, campaignName, description) {
    addEntry(campaignName, {
        type: 'automation',
        characterName: warlockName,
        automationType: 'thought_shield_refused',
        name: action.name,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[thoughtShield] Error logging refusal:', e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

// CLA-361: once-per-round reaction latch (CLA-335 recipe — round read from the
// FRESH cs, never a stale mirror). Checked BEFORE the lastAttack identity gates
// because the persisted reflect re-stamps lastAttack with the warlock as attacker
// (CLA-337 caveat), so the latch is the authoritative guard that a spent Reaction
// cannot refire — refuses spend nothing.
async function gateThoughtShieldRoundLatch(action, cs, warlockName, campaignName) {
    const refuse = (description) => thoughtShieldRefuse(action, warlockName, campaignName, description);

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!lastAttack) {
        return { refusal: refuse('No recent attack found. Thought Shield requires a creature to have dealt psychic damage to you.') };
    }

    const currentRound = cs.round || 1;
    const usedRound = Number(getRuntimeValue(warlockName, THOUGHT_SHIELD_ROUND_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch coerces to NaN,
    // `NaN === currentRound` is FALSE and the once-per-round gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write). The ?? 0 default leg
    // is provably finite, so non-finite can ONLY be a corrupt stored bucket. FAIL
    // CLOSED: loud console.error + defect-naming popup in the lane's own popup
    // shape, ZERO writes, NO thought_shield_refused row (a corrupt store is NOT an
    // already-used row). Bounded: the round-wrap / initiative-roll clear lanes
    // null this key unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[reactionDamageHandler] Refusing Thought Shield — stored round latch is not a finite number:', warlockName, THOUGHT_SHIELD_ROUND_KEY);
        return { refusal: { type: 'popup', payload: { type: 'automation_info', name: action.name, description: `${action.name} could not reflect — its stored round latch is invalid. Nothing was spent.` } } };
    }
    if (usedRound === currentRound) {
        return { refusal: refuse(`You have already used ${action.name} this round — your Reaction is spent until your next turn.`) };
    }

    return { lastAttack, currentRound };
}

function gateThoughtShieldPsychicIdentity(action, warlockName, campaignName, lastAttack) {
    const refuse = (description) => thoughtShieldRefuse(action, warlockName, campaignName, description);

    if (lastAttack.targetName !== warlockName) {
        return { refusal: refuse(`You were not the target of the last attack (${lastAttack.targetName} was). Thought Shield only works when you take psychic damage.`) };
    }

    if (!lastAttack.damageTypes?.some(d => d.toLowerCase() === 'psychic')) {
        return { refusal: refuse(`The last attack dealt ${lastAttack.damageTypes?.join(', ') || 'unknown'} damage, not psychic damage. Thought Shield only reflects psychic damage.`) };
    }

    // fixpass#637 (#628 family law, honest-0 reader face): actualDamage is the
    // POST-application damage — every stamper that can reach the psychic gate
    // stamps an HONEST 0 on resistance floors, immunity, full absorption and
    // engine refusals (applyDamage recordActualDamageInLastAttack stamps
    // wardDamage; handlePlainDamage storeDamageLastAttack always stamps it).
    // The old `|| rawDamage` leg fell through that honest 0 to the PRE-
    // application total, so a resisted/immune hit reflected raw damage the
    // warlock never took — contradicting the lane's own "same amount" contract
    // and making the zero-damage refusal below unreachable. One canonical
    // shape: the applied number; absent (the corrupt-store refusal face, where
    // the engine logged the damage as NOT applied) reads as an honest 0.
    const actualWarlockDamage = lastAttack.actualDamage ?? 0;
    if (actualWarlockDamage <= 0) {
        return { refusal: refuse('The attacker dealt no damage to you (immune/resistant). Thought Shield reflects the damage you took, which was 0.') };
    }

    return { actualWarlockDamage };
}

async function gateThoughtShieldTrigger(action, cs, warlockName, campaignName) {
    const roundGate = await gateThoughtShieldRoundLatch(action, cs, warlockName, campaignName);
    if (roundGate.refusal) return roundGate;
    const { lastAttack, currentRound } = roundGate;

    const identity = gateThoughtShieldPsychicIdentity(action, warlockName, campaignName, lastAttack);
    if (identity.refusal) return identity;

    const refuse = (description) => thoughtShieldRefuse(action, warlockName, campaignName, description);

    const attackerCreatureName = lastAttack.attackerName;
    if (!attackerCreatureName) {
        return { refusal: refuse('No attacker found to reflect damage to.') };
    }

    const attackerCreature = cs.creatures.find(c => c.name === attackerCreatureName);
    if (!attackerCreature) {
        return { refusal: refuse(`Attacker "${attackerCreatureName}" not found in combat.`) };
    }

    if (attackerCreature.currentHp <= 0) {
        return { refusal: refuse(`${attackerCreatureName} is already defeated. Cannot reflect damage to a creature that's already down.`) };
    }

    // CLA-361: range gate — the feature's data declares range 5_ft. Canonical
    // isWithinRange (CLA-337 recipe): strict token distances on a mapped rig,
    // lenient true when gridless/unpositioned.
    const rangeFt = rangeToFeet(action.automation?.range) ?? 5;
    const inRange = await isWithinRange(attackerCreatureName, warlockName, rangeFt);
    if (!inRange) {
        return { refusal: refuse(`${attackerCreatureName} is not within ${rangeFt} feet of you. Thought Shield requires the attacker to be within ${rangeFt} feet.`) };
    }

    return { currentRound, actualWarlockDamage: identity.actualWarlockDamage, attackerCreatureName };
}

async function handleThoughtShield(action, playerStats, campaignName) {
    const warlockName = playerStats.name;

    const allFeatures = [
        ...(playerStats.characterAdvancement || []),
        ...(playerStats.reactions || []),
    ];
    const hasThoughtShield = allFeatures.some(f => f.name === 'Thought Shield');
    if (!hasThoughtShield) {
        // W13=A (part iv-a): the lane's own CLA-361 comment ("every gate refusal
        // now writes a thought_shield_refused log row") claimed this — route the
        // early gate through the lane's own refuse helper (the same row shape as
        // the gate refusals below + byte-identical popup, zero control-flow
        // change) so the comment is true for EVERY refusal face in the lane.
        return thoughtShieldRefuse(action, warlockName, campaignName, `${warlockName} does not have Thought Shield.`);
    }

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        // W13=A (part iv-a): same lane canon — thought_shield_refused row +
        // identical popup (the CLA-361 comment covers this face too).
        return thoughtShieldRefuse(action, warlockName, campaignName, 'No combat context available.');
    }

    const gate = await gateThoughtShieldTrigger(action, cs, warlockName, campaignName);
    if (gate.refusal) return gate.refusal;
    const { currentRound, actualWarlockDamage, attackerCreatureName } = gate;

    // Stamp the latch before applying so a thrown apply cannot leave the
    // Reaction refirable within the same round.
    await setRuntimeValue(warlockName, THOUGHT_SHIELD_ROUND_KEY, currentRound, campaignName);

    // CLA-361 FIX: persist through the verified applyDamageToTarget consumer
    // (CLA-337 Storm's Thunder pattern) — it writes combatSummary via storage.set
    // (monster currentHp), emits the hp_change log row, and handles the attacker's
    // concentration DC/save. The reflect amount is the post-resistance damage the
    // warlock actually took, so ignoreResistance=true ("same amount" — RAW).
    const reflectedDamage = actualWarlockDamage;
    const characters = cs.creatures.filter(c => c.type === 'player');
    const applyResult = await applyDamageToTarget(cs, attackerCreatureName, reflectedDamage, ['Psychic'], { campaignName, characters: characters, ignoreResistance: true, attackerName: warlockName });

    if (!applyResult) {
        console.error('[thoughtShield] applyDamageToTarget failed — reflected damage not applied:', { warlockName, attackerCreatureName, reflectedDamage });
        return thoughtShieldRefuse(action, warlockName, campaignName, `Reflected damage could not be applied to ${attackerCreatureName}.`);
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: warlockName,
        abilityName: action.name,
        description: `${warlockName} reflects ${reflectedDamage} psychic damage back to ${attackerCreatureName} using Thought Shield (${attackerCreatureName} at ${applyResult.newHp} HP).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[thoughtShield] Error logging:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${warlockName} reflects ${reflectedDamage} psychic damage back to ${attackerCreatureName}!`,
        },
    };
}

async function handleEnergyRedirection(action, playerStats, campaignName) {
    const playerName = playerStats.name;
    const auto = action.automation;

    const chosenTypes = getChosenResistanceTypes(playerName, campaignName);
    if (chosenTypes.length === 0) {
        // W13=A (owner ruling 2026-11-30) refusal row: the reaction press is
        // denied by the gate (Energy Resistances chosen types absent — the disk
        // row is a '1 reaction' feature), so the popup gets its campaign-log
        // row alongside. Before any spend (the gate precedes every write);
        // popup copy byte-identical. Sibling mid-chain refusers below were a
        // reported family residue — consumed by the part-(iii) closure sweep
        // (each mid-chain gate now logs; see the no_combat_context row).
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'no_chosen_resistance_types',
            why: 'you have not chosen damage types for Energy Resistances.',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires you to have chosen damage types for Energy Resistances.`,
                automation: auto,
            },
        };
    }

    const cs = await getCombatContext(campaignName);
    if (!cs) {
        // W13=A closure sweep (unlogged-refusal residue part (iii)): the five mid-chain
        // gates below are all POST-PRESS denials of the '1 reaction' press (press lane:
        // CharReactions.handleReactionClick → executeHandler; trigger
        // damage_taken_of_chosen_resistance_type) — each gets its '<feature>_refused'
        // row alongside the unchanged popup, before any spend. The Face-C shape (silent
        // internal eligibility, caller-discarded null) does NOT apply: every gate here
        // surfaces a player-facing denial.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_combat_context', why: 'no combat context available.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No combat context available.',
            },
        };
    }

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!lastAttack) {
        // W13=A closure sweep: post-press denial — row before the unchanged popup.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No recent attack found. Energy Redirection requires you to have taken damage of a type you've chosen resistance against.`,
            },
        };
    }

    if (lastAttack.targetName !== playerName) {
        // W13=A closure sweep: post-press denial — row before the unchanged popup
        // (the holder-hit lane logs this identical semantic gate via refuse()).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_target_of_last_attack', why: 'you were not the target of the last attack.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `You were not the target of the last attack (${lastAttack.targetName} was). Energy Redirection only works when you take damage.`,
            },
        };
    }

    const damageTypes = lastAttack.damageTypes || [];
    const matchingTypes = damageTypes.filter(dt =>
        chosenTypes.some(ct => ct.toLowerCase() === dt.toLowerCase())
    );
    if (matchingTypes.length === 0) {
        // W13=A closure sweep: post-press denial — row before the unchanged popup.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'damage_type_not_chosen', why: 'the last attack did not deal one of your chosen resistance types.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `The last attack dealt ${damageTypes.join(', ') || 'unknown'} damage, not one of your chosen resistance types (${chosenTypes.join(', ')}).`,
            },
        };
    }

    // fixpass#542 HP-KEY ALIAS trace — ALIVE, keep (the bucket-hydration
    // ladder): `currentHitPoints` is lazily stamped (FIRST HP EVENT ONLY — the
    // mount seed writes `{hitPoints:max}` alone until then), so a
    // freshly-entered bucket carrying the max key with no current mirror means
    // AT MAX, never an invisible 0 (resolvePlayerHpTruth canon; the same
    // bucketMax rung resolvePlayerRowHpTruth's rebake law uses). `?? 0` = the
    // no-truth (hpPending) collapse. Monsters read the row (their HP truth).
    const targets = cs.creatures
        .filter(c => c.name !== playerName)
        .map(c => {
            const hp = c.type === 'player'
                ? { currentHp: getRuntimeValue(c.name, 'currentHitPoints') ?? getRuntimeValue(c.name, 'hitPoints') ?? 0, maxHp: getRuntimeValue(c.name, 'hitPoints') ?? 0 }
                : { currentHp: c.currentHp ?? c.maxHp, maxHp: c.maxHp };
            return { ...c, ...hp };
        });

    if (targets.length === 0) {
        // W13=A closure sweep: post-press denial — row before the unchanged popup.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_redirect_target', why: 'no other creatures available to redirect to.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: No other creatures available to redirect to.`,
                automation: auto,
            },
        };
    }

    const conBonus = getAbilityModifier(playerStats.abilities, 'CON');
    const prof = playerStats.proficiency || 0;
    const saveDc = 8 + conBonus + prof;
    const saveType = auto.saveType || 'DEX';

    return {
        type: 'modal',
        modalName: 'energyRedirection',
        payload: {
            title: `${action.name} — Redirect Energy`,
            targets,
            confirmLabel: 'Redirect',
            confirmIcon: 'fa-bolt',
            // fixpass#414 (run2#1832): the damage text IS the row's data
            // expression, verbatim — the roll below evaluates
            // auto.damageExpression, so the modal text can no longer describe
            // 2d12 for a non-2d12 row (the quiveringPalmHandler:200
            // raw-expression copy idiom; no hand-composed dice + bonus sum).
            featureDescription: `Target must make a ${saveType} saving throw (DC ${saveDc}) or take ${auto.damageExpression} ${matchingTypes[0]} damage.`,
            description: `You redirect damage of the ${matchingTypes[0]} type toward another creature you can see within 60 feet.`,
            onTargetSelected: async (targetName) => {
                if (!targetName) return null;

                const evaluated = evaluateAutoExpression(auto.damageExpression, playerStats);
                const roll = rollExpression(evaluated);
                const redirectDamage = roll?.total ?? 0;

                const { promise } = createSaveListener(campaignName, {
                    targetName,
                    saveType,
                    saveDc,
                });
                const saveResult = await promise;

                const damageOnSave = computeDamageAfterSave(redirectDamage, saveResult.success, null);
                if (damageOnSave > 0) {
                    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
                    await applyDamageToTarget(cs, targetName, damageOnSave, [matchingTypes[0]], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
                }

                await addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: action.name,
                    description: `${playerName} redirects ${matchingTypes[0]} energy to ${targetName}. ${targetName} ${saveResult.success ? 'succeeded' : 'failed'} their ${saveType} save (DC ${saveDc}) and took ${damageOnSave} ${matchingTypes[0]} damage.`,
                    targetName,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[energyRedirection] Error:", e); });

                return {
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: action.name,
                        targetName,
                        description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} their ${saveType} save (DC ${saveDc}) and took ${damageOnSave} ${matchingTypes[0]} damage.`,
                    },
                };
            },
            onSkip: async () => {
                await addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: action.name,
                    description: `${playerName} chose not to redirect energy.`,
                }).catch((e) => { console.error("[energyRedirection] Skip:", e); });
            },
        },
    };
}
