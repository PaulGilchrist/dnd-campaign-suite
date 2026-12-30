import { evaluateAutoExpression, resolveDiceExpression } from '../../../combat/automation/automationService.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { infoPopup } from '../../common/infoPopup.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../../rules/combat/applyDamage.js';
import { rollExpression, rollD20, rollDisadvantage, rollExpressionDoubled, canRollExpression } from '../../../dice/diceRoller.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { parseMagicItemName } from '../../../rules/core/attackWeaponUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangePairToFeet } from '../../../rules/combat/rangeValidation.js';

// fixpass#709 (OWNER RULING — test-maintain-gated.md SESSION 25 WAVE 1,
// Dampen Elements "resistance" disposition): "resistance" is the dataset's
// ONLY damage-derived reductionExpression (5e Cleric/Nature Dampen Elements,
// classes.json:3005 — "grant resistance to the creature against that instance
// of the damage"). The ruling resolves the token to HALVING of the triggering
// damage via the engine's canonical resistance math — Math.floor(totalDamage /
// 2), the same sentinel computeDamageAfterResistances uses (applyDamage.js:55)
// — NOT an invention: the earlier "inventing semantics is barred" blocker was
// lifted by this ruling. This lane's model is retroactive (the damage has
// already landed), so granting resistance against that instance = healing the
// reduction amount back to the damaged creature. The feature text ("you or a
// creature within 30 feet") scopes the reaction beyond the holder: the
// in-range ally's damage instance passes the gate and the heal goes to THEM.
const RESISTANCE_HALVING_SENTINEL = 'resistance';
const RESISTANCE_ALLY_RANGE_FT = 30;

function hasShield(playerStats) {
    const equipped = playerStats.inventory?.equipped || [];
    for (const itemName of equipped) {
        if (!itemName || typeof itemName !== 'string') continue;
        const { baseName } = parseMagicItemName(itemName);
        const item = playerStats.equipment?.find(e => e.name === baseName);
        if (item) {
            if (item.armor_category === 'Shield') return true;
        }
    }
    return false;
}

function hasShieldOrWeapon(playerStats) {
    const equipped = playerStats.inventory?.equipped || [];
    for (const itemName of equipped) {
        if (!itemName || typeof itemName !== 'string') continue;
        const { baseName } = parseMagicItemName(itemName);
        const item = playerStats.equipment?.find(e => e.name === baseName);
        if (item) {
            if (item.armor_category === 'Shield') return true;
            if (item.equipment_category === 'Weapon') return true;
        }
    }
    return false;
}

// fixpass#880 / #50 (owner ruling — handoff :2091, CODE wave): the trigger
// vocabulary this lane's matchers can honestly verify. The bare `return true`
// fail-open tail (the former end of matchesSupplementalTrigger — #50's defect,
// every unrecognized trigger string matched) is RETIRED: a trigger string
// outside this set is a DATA DEFECT, refused loudly by attackTriggerRefusal's
// validate-first guard (console.error + 'unknown_trigger' refusal row + popup,
// zero writes) instead of being treated as a match. The set is the guard's
// single source of truth; every member has its own case in matchesTrigger /
// matchesSupplementalTrigger below — a new trigger needs BOTH its case and
// its set membership. Falsy triggers bypass the guard by contract (a row that
// authors no trigger is unconditional — matchesTrigger's first leg).
const KNOWN_TRIGGER_STRINGS = new Set([
    'bludgeoning_piercing_slashing_damage',
    'acid_cold_fire_lightning_thunder_damage',
    'any_damage',
    'ranged_weapon_attack_hit',
    'falling',
    'nonmagical_bludgeoning_piercing_slashing',
    'damage_taken_of_chosen_resistance_type',
    'creature_hits_ally_within_5ft',
]);

function matchesTrigger(lastAttack, trigger) {
    if (!trigger) return true;

    if (trigger === 'bludgeoning_piercing_slashing_damage') {
        const types = lastAttack.damageTypes || [];
        return types.some(t =>
            t.toLowerCase() === 'bludgeoning' ||
            t.toLowerCase() === 'piercing' ||
            t.toLowerCase() === 'slashing'
        );
    }

    // fixpass#709 rider 3 (OWNER RULING SESSION 25 WAVE 1): the Dampen
    // Elements trigger had NO case here — it fell through to the bare
    // `return true` below, so ANY damage type satisfied it. The typed case
    // now gates on the five elemental types, the same shape as the
    // bludgeoning/piercing/slashing sibling above (CLA-315 Slow Fall family:
    // every typed trigger gets its own case, never the fail-open default).
    if (trigger === 'acid_cold_fire_lightning_thunder_damage') {
        const types = lastAttack.damageTypes || [];
        return types.some(t =>
            t.toLowerCase() === 'acid' ||
            t.toLowerCase() === 'cold' ||
            t.toLowerCase() === 'fire' ||
            t.toLowerCase() === 'lightning' ||
            t.toLowerCase() === 'thunder'
        );
    }

    if (trigger === 'any_damage') {
        const types = lastAttack.damageTypes || [];
        return types.length > 0 || lastAttack.totalDamage > 0;
    }

    if (trigger === 'ranged_weapon_attack_hit') {
        return lastAttack.attackEvent?.weaponType === 'ranged';
    }

    if (trigger === 'falling') {
        // CLA-315: Slow Fall triggers on FALL damage only. The in-app producer
        // is the GM 'Falling' te chip lane (fallDamage.js, CLA-315), which
        // stamps trigger === 'falling' onto the lastAttack; only a lastAttack
        // explicitly stamped trigger === 'falling' passes. Weapon attacks
        // must never satisfy it (was failing open on any lastAttack).
        return lastAttack.trigger === 'falling' || lastAttack.attackEvent?.trigger === 'falling';
    }

    // B2-2 (owner ruling 2026-12-20 BATCH 2 — interception-feat-routing): the
    // three supplemental trigger cases live in matchesSupplementalTrigger below
    // — extracted as a file-local helper to keep matchesTrigger under the
    // complexity ratchet (#295 law — the fleet idiom: this file's
    // redirectDeclinesWithoutSaveModel / interceptionHandler's
    // recordGateRefusal). fixpass#880 / #50 (owner ruling — handoff :2091)
    // OVERRULES the original scope ("close the three named triggers, no
    // global fail-open removal"): the former bare-`return true` tail is
    // RETIRED — attackTriggerRefusal's validate-first guard refuses any
    // trigger outside KNOWN_TRIGGER_STRINGS loudly, and the helper's tail now
    // fails closed (see its comment).
    return matchesSupplementalTrigger(lastAttack, trigger);
}

// B2-2 (owner ruling 2026-12-20 BATCH 2 — interception-feat-routing): three
// authored triggers had NO case in matchesTrigger and fell through to its bare
// `return true` fail-open (the CLA-315/#709 family law: every typed trigger
// gets its own case, never the fail-open default). Each case gates on the half
// its inputs (the lastAttack record) can honestly verify; the unverifiable half
// is named in the comment and owned by the lane that holds the data.
function matchesSupplementalTrigger(lastAttack, trigger) {
    if (trigger === 'nonmagical_bludgeoning_piercing_slashing') {
        // 5e Heavy Armor Master (public/data/feats.json) — the B/P/S half is
        // the verifiable gate, the same shape as the bludgeoning/piercing/
        // slashing sibling in matchesTrigger. The nonmagical half is
        // GM-adjudicated: CLA-023 forbids guessing magic from damage type (the
        // GM's attacker-keyed magicalWeaponAttacks flag is the signal source),
        // and the record-only inputs cannot gate that half here.
        const types = lastAttack.damageTypes || [];
        return types.some(t =>
            t.toLowerCase() === 'bludgeoning' ||
            t.toLowerCase() === 'piercing' ||
            t.toLowerCase() === 'slashing'
        );
    }

    if (trigger === 'damage_taken_of_chosen_resistance_type') {
        // Resistance cantrip (public/data/2024/spells.json only — the 5e row
        // migrated to resistance_save_bonus with NO trigger in #56) — the
        // chosen-type byte match is the PASSIVE lane's gate (automationPassives
        // chosenResistanceGateAllows, runtime resistanceChosenDamageType) and
        // Energy Redirection's handler home (reactionDamageHandler). This case
        // closes the fail-open on the verifiable "damage taken" half: a
        // zero-damage stamp no longer satisfies the trigger.
        const types = lastAttack.damageTypes || [];
        return types.length > 0 || lastAttack.totalDamage > 0;
    }

    if (trigger === 'creature_hits_ally_within_5ft') {
        // Interception family — B2-2 routes the feat row (and the fighting-style
        // synthesis) to type 'interception' (interceptionHandler), so this case
        // is defense-in-depth for any damage_reduction-lane consumer: the
        // canonical attack-roll stamp (#803 law — interceptionHandler's own
        // record gate) is required; a save/check/missing-rollType record fails
        // CLOSED. The ally/within-5-ft/hit halves are the handler lane's gates —
        // it owns the record, range, and holder-exclusion checks.
        return lastAttack.attackEvent?.rollType === 'attack';
    }

    // fixpass#880 / #50 (owner ruling — handoff :2091): the tail FAILS CLOSED.
    // This was the bare `return true` — #50's defect: EVERY unrecognized
    // trigger string matched, so the handler fired on data the lane cannot
    // verify. attackTriggerRefusal's validate-first guard (KNOWN_TRIGGER_STRINGS)
    // refuses unknown triggers loudly before this helper ever runs; this tail
    // is the helper's own defense-in-depth — it never fabricates a match for a
    // string it cannot verify (the same fail-closed spirit as the
    // creature_hits_ally_within_5ft case above: a record it cannot verify
    // fails closed, never open).
    return false;
}

// Returns the resolved reduction {total, rolls, display}, or null when the
// expression cannot be resolved. fixpass#709 rider 2 (OWNER RULING SESSION 25
// WAVE 1, fleet no-fallback law): the old silent {total: 0} fallback fabricated
// a false-success "reduce damage by 0" row while full damage landed on an
// already-consumed reaction — the caller now refuses loudly on null (console.error
// + logFeatureRefusal + refusal popup, zero reduction, no ability_use/hp_change
// writes). Rider 1: the 'resistance' halving sentinel never reaches the
// expression evaluator — the playerStats-derived token vocabulary has no
// damage-derived value, which was the live defect; it halves the triggering
// damage with the canonical resistance math (applyDamage.js:55 parity).
function rollReductionExpression(expression, playerStats, totalDamage) {
    if (!expression) return { total: 0, rolls: [], display: '0' };

    if (expression === RESISTANCE_HALVING_SENTINEL) {
        const halved = Math.floor(totalDamage / 2);
        return { total: halved, rolls: [], display: `${expression} = ${halved}` };
    }

    const evaluated = evaluateAutoExpression(expression, playerStats);

    if (typeof evaluated === 'number') {
        return { total: evaluated, rolls: [], display: `${expression} = ${evaluated}` };
    }

    const roll = rollExpression(evaluated);

    if (roll && roll.total !== undefined) {
        return { total: roll.total, rolls: roll.rolls, display: `${expression} = ${roll.total}` };
    }

    return null;
}

function triggerRefusal(auto, featureName, playerName, campaignName) {
    const isFalling = auto.trigger === 'falling';
    const refusalText = isFalling
        ? `${featureName}: You are not falling — this Reaction can only be used when you take falling damage.`
        : `${featureName}: The last attack's damage type does not match the trigger condition (${auto.trigger}).`;
    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled row (name: not abilityName:, no machine reason, no 'Nothing
    // spent.', bucket-hardcoded automationType) is replaced by the fleet
    // logFeatureRefusal row — automationType now follows the <feature-slug>_refused
    // law (Slow Fall → slow_fall_refused; other rows carry their OWN feature slug,
    // e.g. Deflect Attacks → deflect_attacks_refused); popup stays byte-identical;
    // nothing spent (the gate sits BEFORE every spend/write in handle() = Face-D).
    logFeatureRefusal(campaignName, {
        featureName,
        characterName: playerName,
        reason: isFalling ? 'not_falling' : 'trigger_condition_not_met',
        why: isFalling
            ? 'you are not falling — this Reaction can only be used when you take falling damage.'
            : `the last attack's damage type does not match the trigger condition (${auto.trigger}).`,
    });
    return infoPopup(featureName, refusalText, auto);
}

async function gateFallingReaction({ auto, combatContext, playerName, usedRoundKey, featureName, campaignName }) {
    if (auto.trigger !== 'falling') return null;
    const currentRound = combatContext?.round || 1;
    // W11(a) single-shape read (#822 record-shape convergence): the stamp is the
    // canonical { round, activeCreature } record (or absent — the null leg keeps
    // the provably finite 0 default; the round-wrap / initiative-roll clear lanes
    // null this key unconditionally, so the guard below can never brick the
    // latch).
    const storedLatch = getRuntimeValue(playerName, usedRoundKey, campaignName);
    const usedRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16; the reactionDamageHandler
    // holder-hit / adjacent-damage / Mage-Slayer twins and the executeActionManeuvers
    // Commander's Strike / Riposte / Parry guards are the fleet shape): a corrupt
    // stored latch resolves to a non-finite round (a non-record face has no .round;
    // a record's .round can be NaN/'abc'), and `NaN !== currentRound` is TRUE —
    // the inverted once-per-round gate FAILS OPEN and admits same-round re-use (a
    // DECISION leak, not a NaN write — the stamp side writes a finite round). The
    // null-leg 0 default is provably finite, so non-finite can ONLY be a corrupt
    // stored bucket. FAIL CLOSED: loud console.error + defect-naming popup, ZERO
    // writes, NO slow_fall_refused row (a corrupt store is NOT an already-used
    // row). Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[damageReductionHandler] Refusing falling reaction — stored round latch is not a finite number:', playerName, usedRoundKey);
        return infoPopup(featureName, `${featureName} could not be used — its stored round latch is invalid. Nothing was spent.`, auto);
    }
    if (usedRound !== currentRound) {
        // W11(a): canonical { round, activeCreature } record shape.
        await setRuntimeValue(playerName, usedRoundKey, { round: currentRound, activeCreature: playerName }, campaignName);
        return null;
    }
    const refusalText = `You have already used ${featureName} this round — your Reaction is spent until your next turn.`;
    // W13=A conversion (owner ruling 2026-12-19 BATCH 2, fixpass#804 fleet idiom):
    // the hand-rolled row (name:, no machine reason, no 'Nothing spent.',
    // 'slow_fall_refused' hardcoded regardless of featureName) is replaced by the
    // fleet logFeatureRefusal row — automationType follows the <feature-slug>_refused
    // law (Slow Fall → slow_fall_refused preserved); popup byte-identical; nothing
    // spent (the Reaction was spent on the earlier use this round).
    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'already_used_this_round', why: refusalText });
    return infoPopup(featureName, refusalText, auto);
}

function equipmentPopup(action, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description,
            automation: auto,
        },
    };
}

// Equipment prerequisites. Returns a refusal popup, or null when equipped.
// W13=A (unlogged-refusal family, tail-C): both refusals are terminal denials
// of the reaction-row press — CharReactions.handleReactionClick → handleAutomationReaction
// → executeHandler → damage_reduction bucket (automation/index.js) → setPopupHtml —
// and the gate sits BEFORE every spend/write in handle() = Face-D. Each fires a
// fire-and-forget fleet refusalLog row before its unchanged popup: the file has
// NO reusable refusal helper (triggerRefusal/gateFallingReaction are token-less
// trigger/latch one-offs), so PP31/PP32 law — fleet canon, never bespoke.
// campaignName is threaded per the PP33 positional precedent (sole call site:
// handle()).
function equipmentRefusal(action, auto, playerStats, campaignName) {
    if (auto.requiresShield && !hasShield(playerStats)) {
        // Token 'no_shield_equipped' REUSED byte-exact — tail-B C2 twin
        // (reactionDebuffHandler handle() front-door requiresShield gate:
        // identical popup copy, shield-only semantics).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_shield_equipped', why: 'you must be holding a Shield to use this Reaction.' });
        return equipmentPopup(action, auto, `${action.name}: You must be holding a Shield to use this Reaction.`);
    }
    if (auto.requiresShieldOrWeapon && !hasShieldOrWeapon(playerStats)) {
        // Token 'no_shield_or_weapon_equipped' REUSED byte-exact — tail-B B2
        // twin (interceptionHandler shield-or-weapon gate: identical popup
        // copy, shield-or-weapon semantics).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerStats.name, reason: 'no_shield_or_weapon_equipped', why: 'you must be holding a Shield or a Simple or Martial weapon to use this Reaction.' });
        return equipmentPopup(action, auto, `${action.name}: You must be holding a Shield or a Simple or Martial weapon to use this Reaction.`);
    }
    return null;
}

function triggerNoticePopup(featureName, auto, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
            automation: auto,
        },
    };
}

// Last-attack trigger gates. Returns a refusal popup, or null when the trigger is valid.
// fixpass#709 rider 4 (OWNER RULING SESSION 25 WAVE 1): the holder-only scope
// gate was wrong for the resistance-halving row — its feature text scopes to
// "you or a creature within 30 feet" (the owner explicitly confirmed the scope
// expansion). The in-scope ally's damage instance passes (isWithinRange — the
// fleet's single source of truth for range, gridless-lenient by contract);
// every other row keeps the holder-only gate, because their feature texts are
// holder-scoped ("when you are hit…").
async function attackTriggerRefusal(auto, lastAttack, playerName, featureName, campaignName) {
    // fixpass#880 / #50 (owner ruling — handoff :2091, CODE wave): the
    // unknown-trigger fail-open default is RETIRED. An unrecognized trigger
    // string is a DATA DEFECT, not a rules condition — validate-first (before
    // every situational gate): loud console.error naming the defect + the
    // MINTED 'unknown_trigger' refusal row (no existing token describes a
    // data defect honestly — 'trigger_condition_not_met' would misdescribe it
    // as a recognized trigger that simply did not match) + the refusal popup,
    // ZERO writes (no heal, no ability_use/hp_change — the #709 rider-2
    // unresolvable-automation face's shape). The guard precedes the
    // attackEvent/target gates so the defect face wins even when no attack
    // record exists. Falsy triggers skip it by contract (matchesTrigger's
    // unconditional-row leg).
    if (auto.trigger && !KNOWN_TRIGGER_STRINGS.has(auto.trigger)) {
        console.error(`[damageReductionHandler] ${featureName}: unrecognized trigger "${auto.trigger}" — failing closed (#50 ruling); refusing instead of treating the unknown trigger as a match.`);
        logFeatureRefusal(campaignName, {
            featureName,
            characterName: playerName,
            reason: 'unknown_trigger',
            why: `the automation's trigger "${auto.trigger}" is not recognized by this lane — the trigger cannot be verified.`,
        });
        return triggerNoticePopup(featureName, auto, `${featureName}: its trigger "${auto.trigger}" is not recognized — no damage reduction applies. Nothing spent.`);
    }

    // S168 census (#1185 O-2 — W13=A refusal-row family, Class D): the two notice
    // faces below are GENUINE game refusals (a missing prerequisite / an out-of-scope
    // attack target), not corrupt/data-hole faces — and both gates sit BEFORE every
    // spend/write in handle() = Face-D. Per the family law they keep the fleet
    // logFeatureRefusal row + popup BY DESIGN (the console-only carve-out is for
    // corrupt faces only — none here). Tokens REUSED byte-exact from the landed
    // fleet twins; the why rides the popup copy, first letter lowercased (this
    // file's refuse() idiom — interveneShieldTriggerRefusal).
    if (!lastAttack.attackEvent) {
        // Token 'no_recent_attack' REUSED (psionicStrikeHandler:82 /
        // reactionDebuffHandler:577 / interceptionHandler:31 — the attack-domain
        // twins; this lane's record is the attack event, so the interveneShield
        // lane's 'no_recent_roll' — reserved for its SAVE record — does not apply).
        const refusalText = `No recent attack found. ${featureName} can only be used after taking damage in combat.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return triggerNoticePopup(featureName, auto, refusalText);
    }
    const isHalvingRow = auto.reductionExpression === RESISTANCE_HALVING_SENTINEL;
    if (lastAttack.targetName !== playerName) {
        const inAllyScope = isHalvingRow && await isWithinRange(playerName, lastAttack.targetName, RESISTANCE_ALLY_RANGE_FT);
        if (!inAllyScope) {
            // Token 'not_target_of_last_attack' REUSED (this file's
            // interveneShield gate — "targetName !== holder — the exact fleet
            // check semantics"; reactionDamageHandler:239/:1515 + spellThiefHandler:154
            // twins). The why rides the variant copy — the 30-ft ally clause names
            // the halving row's book scope ("you or a creature within 30 feet").
            const refusalText = isHalvingRow
                ? `The last attack did not target you or a creature within 30 feet of you. ${featureName} can only be used when you or a creature within 30 feet of you takes the triggering damage.`
                : `The last attack did not target you. ${featureName} can only be used when you are the target.`;
            logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'not_target_of_last_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
            return triggerNoticePopup(featureName, auto, refusalText);
        }
    }

    // Zero-damage damage gate (totalDamage census family — no_damage_dealt):
    // findLastAttack ALWAYS returns totalDamage as a number, and 0 is
    // engine-produced, not corrupt-only — (a) a zero-damage hit (a target
    // attacked through immunity / the Hand-of-Ultimate-Mercy clamp-to-0 / full
    // Arcane-Ward absorption: applyDamage stamps actualDamage 0 via
    // recordActualDamageInLastAttack, and damageTypes ride unconditionally via
    // buildLastAttackUpdate); (b) a miss record (hit:false, no damage fields →
    // 0). No gate above rejects falsy/≤0 totalDamage: the typed arms check
    // damageTypes membership (a zero-damage stamp CARRIES types), and
    // 'any_damage' / chosen-resistance check `types.length > 0 || totalDamage
    // > 0` (a typed zero-damage stamp PASSES — the :602 claim that they "fail
    // the any_damage gate" was disproven by the code). The fabricated 0 used
    // to run rollReductionExpression anyway and then either FIRE the redirect
    // flow (Focus/Ki SPEND + redirect damage rolled at another creature for a
    // 0-damage attack) or log "reduce damage by X" + the resolved:true charge.
    // Validate-first HERE — placement is LOAD-BEARING: this must precede
    // matchesTrigger's return, gateFallingReaction's round-latch stamp, and
    // every downstream heal/write. Loud refusal + ZERO writes (no heal, no
    // latch, no ability_use/hp_change row, no charge). Token 'no_damage_dealt'
    // REUSED — this file's interveneShieldTriggerRefusal zero_on_success lane
    // (the direction-agnostic damage-zero blocker; fleet: reactionDamageHandler
    // gateAdjacentDamageReaction / giantAncestryUtils attackerHitRefusal).
    if (!(lastAttack.totalDamage > 0)) {
        const refusalText = `The last attack dealt no damage. ${featureName} can only be used when the attack deals damage.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_damage_dealt', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return triggerNoticePopup(featureName, auto, refusalText);
    }

    if (!matchesTrigger(lastAttack, auto.trigger)) {
        return triggerRefusal(auto, featureName, playerName, campaignName);
    }
    return null;
}

// Heal the DAMAGED creature by the reduced amount and log the hp_change entry.
// fixpass#709 rider 4: the healed creature is the one the resistance applies
// to — the holder on every holder-scoped row (the gate guarantees
// targetName === playerName there), the in-scope ally on the halving row.
async function applyDeflectHeal({ cs, actualHeal, targetName, campaignName, playerStats, featureName, reductionRoll, totalDamage }) {
    let healedAmount = 0;
    if (cs && actualHeal > 0) {
        const healResult = await applyHealingToTarget(cs, targetName, actualHeal, campaignName);
        healedAmount = healResult?.actualHeal ?? 0;
    }
    if (healedAmount > 0) {
        await logDeflectHeal({ targetName, campaignName, playerStats, cs, featureName, healedAmount, reductionRoll, totalDamage });
    }
    return healedAmount;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Deflect Attacks';

    const refuse = equipmentRefusal(action, auto, playerStats, campaignName);
    if (refuse) return refuse;

    if (auto.effect === 'zero_on_success') {
        return await handleZeroOnSuccess(action, playerStats, campaignName);
    }

    const lastAttack = await findLastAttack(campaignName);

    const triggerRefuse = await attackTriggerRefusal(auto, lastAttack, playerName, featureName, campaignName);
    if (triggerRefuse) return triggerRefuse;

    // CLA-315: Reaction economy latch for the 'falling' trigger consumers
    // (Slow Fall) — mirrors the CLA-297 Retaliation / CLA-310 Shadowy Dodge
    // recipe: stamp holder playerStats.name, re-arms when the combat round
    // advances (also cleared at round wrap in initiative.jsx /
    // navigationHandlers.js).
    const combatContext = await getCombatContext(campaignName);
    const usedRoundKey = `_${featureName.replace(/\s+/g, '_')}_usedRound`;
    const fallingRefusal = await gateFallingReaction({ auto, combatContext, playerName, usedRoundKey, featureName, campaignName });
    if (fallingRefusal) return fallingRefusal;

    // The gate inside attackTriggerRefusal proves totalDamage > 0 — the retired
    // `|| 0` tail was dead (Class-E: it fabricated a 0 only on the now-refused
    // zero-damage record).
    const totalDamage = lastAttack.totalDamage;
    // primaryDamage/secondaryDamage are DISPLAY-ONLY (the buildAttackDetailsHTML
    // "N primary + M secondary" line — no committed value rides them); their
    // `|| 0` tails stay per the census same-wave note.
    const primaryDamage = lastAttack.primaryDamage || 0;
    const secondaryDamage = lastAttack.secondaryDamage || 0;

    const reductionRoll = rollReductionExpression(auto.reductionExpression, playerStats, totalDamage);
    // fixpass#709 rider 2 (OWNER RULING SESSION 25 WAVE 1): an unresolvable
    // reduction expression REFUSES loudly — console.error + the fleet refusal
    // row (token 'automation_unresolvable' REUSED byte-exact — the
    // bonusAttacksHandler SESSION 10 ruling #7(A) unresolvable-automation
    // twin) + the refusal popup, with ZERO reduction and no ability_use /
    // hp_change writes. The retired silent {total: 0} fallback consumed the
    // pressed reaction and logged a false-success "reduce damage by 0" row
    // while full damage landed — the fleet no-fallback law bars it. The gate
    // sits BEFORE every heal/write in handle() = Face-D (the reaction charge
    // itself is consumed at the press, CharReactions.jsx — product behavior
    // this lane does not own).
    if (!reductionRoll) {
        console.error(`[damageReduction] ${featureName}: reduction expression "${auto.reductionExpression}" could not be resolved — refusing with zero reduction (no silent zero).`);
        logFeatureRefusal(campaignName, {
            featureName,
            characterName: playerName,
            reason: 'automation_unresolvable',
            why: `the reduction expression "${auto.reductionExpression}" could not be resolved — no damage reduction applies.`,
        });
        return triggerNoticePopup(featureName, auto, `${featureName}: The reduction expression could not be resolved — no damage reduction applies. Nothing spent.`);
    }
    const reductionAmount = reductionRoll.total;
    const actualHeal = Math.min(reductionAmount, totalDamage);
    const damageAfterReduction = Math.max(0, totalDamage - reductionAmount);

    // The damaged creature is the one the resistance applies to (rider 4):
    // the holder on every holder-scoped row, the in-scope ally on the
    // halving row. Rules-equivalent: granting resistance against that
    // instance = healing the reduction amount back to the damaged creature.
    const damagedTarget = lastAttack.targetName;

    const cs = combatContext;
    const healedAmount = await applyDeflectHeal({ cs, actualHeal, targetName: damagedTarget, campaignName, playerStats, featureName, reductionRoll, totalDamage });

    const attackDetailsHTML = buildAttackDetailsHTML({ lastAttack, targetName: damagedTarget, totalDamage, primaryDamage, secondaryDamage, reductionRoll, healedAmount, damageAfterReduction });

    if (damageAfterReduction === 0 && auto.redirect) {
        const popupResult = {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `<b>${featureName}</b>: Damage reduced to 0!${attackDetailsHTML}`,
                automation: auto,
            },
            resolved: true, // ledger #21 Design I — damage reduced + heal applied (committed use); charges the reaction
        };

        const redirectResult = await handleRedirect(action, playerStats, campaignName, featureName, lastAttack.primaryDamageType);
        if (redirectResult) {
            return redirectResult;
        }
        return popupResult;
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to reduce damage by ${reductionRoll.display} (${healedAmount > 0 ? `healed for ${healedAmount} HP` : 'no healing needed'}).`,
    }).catch((e) => { console.error("[damageReduction] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `<b>${featureName}</b>: Reduce damage by <strong>${reductionRoll.display}</strong>.${auto.trigger ? ` Trigger: ${auto.trigger}.` : ''}${attackDetailsHTML}`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — damage reduced + heal applied (committed use); charges the reaction
    };
}

async function logDeflectHeal({ targetName, campaignName, playerStats, cs, featureName, healedAmount, reductionRoll, totalDamage }) {
    // HP display truth, honest per frame: the healed creature's own runtime
    // bucket first, else the holder's stats frame when the healed creature IS
    // the holder (the pinned shape). A non-holder (the halving row's in-scope
    // ally, rider 4) reads its OWN combat-summary row — NEVER the holder's
    // playerStats frame (never-fabricate law: the ally's HP is not derivable
    // from the holder).
    const isHolder = targetName === playerStats.name;
    const allyRow = isHolder ? null : cs?.creatures?.find(c => c.name === targetName);
    const currentHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName)
        ?? (isHolder ? playerStats.computedStats?.currentHp : allyRow?.currentHp)
        ?? 0;
    const maxHp = getRuntimeValue(targetName, 'hitPoints', campaignName)
        ?? (isHolder ? playerStats.computedStats?.maxHp : allyRow?.maxHp)
        ?? 0;
    await addEntry(campaignName, {
        type: 'hp_change',
        targetName,
        delta: healedAmount,
        currentHp,
        maxHp,
        isHealing: true,
        sourceName: featureName,
        note: `${reductionRoll.display} HP from ${totalDamage} damage reduced by ${featureName}`,
    }).catch((e) => { console.error("[damageReduction] Error logging heal:", e); });
}

function buildAttackDetailsHTML({ lastAttack, targetName, totalDamage, primaryDamage, secondaryDamage, reductionRoll, healedAmount, damageAfterReduction }) {
    const attackEvent = lastAttack.attackEvent;
    if (!attackEvent) return '';
    return `
        <br/><br/><b>Last Attack:</b> ${attackEvent.attackerName || 'Unknown'} → ${targetName}<br/>
        <b>Original damage:</b> ${totalDamage} (${primaryDamage} primary + ${secondaryDamage} secondary)<br/>
        <b>Damage types:</b> ${(lastAttack.damageTypes || []).join(', ') || 'None'}<br/>
        <b>Deflect roll:</b> ${reductionRoll.display}<br/>
        <b>Damage reduced to:</b> <strong>${damageAfterReduction}</strong><br/>
        ${healedAmount > 0 ? `<b>Healed:</b> ${healedAmount} HP` : '<b>Healed:</b> 0 HP (already at max or no damage to reduce)'}
    `;
}

// fixpass#623 (artifact head #5 — LIVE defect): executeRedirect used to stamp
// every redirect with a hardcoded ['Force'] + "Force damage" copy — an
// app-invention. 2024 PHB p.103 (Deflect Attacks, textbook-verified by #618):
// "The damage is the same type dealt by the attack." All three redirect data
// rows trigger on non-Force damage (5e Deflect Missiles: ranged_weapon_attack_hit;
// 2024 Deflect Attacks: B/P/S; 2024 Deflect Energy: any_damage), so the Force
// stamp was wrong on essentially every live redirect. Threaded fix: the
// triggering attack's type rides along as redirectDamageType =
// lastAttack.primaryDamageType — findLastAttack's canonical single-type field
// (attack stamps sync it to damageTypes[0] per applyDamage.js buildLastAttackUpdate;
// spell-save stamps surface their damageType through findLastAttack's fallback —
// reading damageTypes[0] instead would redirect those as untyped). MULTI-TYPE
// edge (row-sanctioned pick-at-dispatch judgment): the redirect is ONE new
// damage instance taking the attack's primary type — secondary types are not
// duplicated; the fleet twin is reactionDamageHandler's energyRedirection
// (matchingTypes[0] threaded through modal copy + apply + log). Typeless is
// unreachable by construction (every damage-bearing stamper syncs
// primaryDamageType; zero-damage stamps are refused by the no_damage_dealt
// damage gate in attackTriggerRefusal BEFORE any trigger matching — the
// census DISPROVED the former "fail the any_damage gate" claim, a typed
// zero-damage stamp used to pass — and AoE stamps fail the targetName gate) —
// no fallback branch per the no-fallback law.
// Signature note: the redundant `auto` param (always action.automation — a
// derived value passed beside its source) collapses into an internal
// derivation, keeping the positional signature at the max-params ceiling.
// Q11/#725 (owner ruling 2026-12-19) 5e branch — the save-model gate: the
// redirect modal is composed ENTIRELY from the row's authored fields
// (redirectSave + redirectDamage + the DC contract). A redirect row that
// authors NO save model — the 5e Deflect Missiles row (#725 reverted it to
// the 2014 textbook mechanic: spend 1 ki → ranged attack with the caught
// missile; there is NO saving throw and NO fixed damage formula in 5e, and
// the ranged-attack leg is not expressible in this lane's data vocabulary)
// — gets no fabricated model and no ki spend: the caller's "Damage reduced
// to 0" popup stands (Face-D, nothing spent; the 2014 ranged-attack leg is
// a feature-build follow-on, reported). Returns true when the decline fired;
// the decline logs the use (every automation logs — the 2024 lane defers its
// ability_use row to the modal's resolution, this decline has no modal).
// Extracted as a helper to keep handleRedirect under the complexity ceiling.
async function redirectDeclinesWithoutSaveModel(auto, featureName, playerStats, campaignName) {
    // BATCH-3 (:1110, owner ruling 2026-12-19 — fixpass#872): the gate now
    // recognizes the redirectAttack leg — a row declaring the 2014 ki→ranged-
    // attack model (the 5e Deflect Missiles shape) routes to the attack leg
    // instead of declining. The save-model face (redirectSave + redirectDamage)
    // is unchanged; a row authoring NEITHER model keeps the honest decline.
    // (The name predates the attack face; the condition is the canonical
    // resolution — one decline path, two recognized models.)
    if ((auto.redirectSave && auto.redirectDamage) || auto.redirectAttack) return false;
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: featureName,
        description: `${playerStats.name} used ${featureName} to reduce damage to 0.`,
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });
    return true;
}

// Q14 corrupt-face extension (owner ruling 2026-12-19) — the #708/PP143
// {ok:false, corrupt:true} idiom, structural twin: reactionDamageHandler's
// consumeResourceCost (same Number(getRuntimeValue(...) ?? max) shape, same
// two-face split). Faces:
//   { ok: true, cost, resource, currentResource } — the spend may proceed.
//   { ok: false, message } — plain exhaustion: the caller writes the
//     resource_cost_unavailable row + popup (copy byte-identical to the
//     retired inline gate).
//   { ok: false, corrupt: true, message } — a corrupt (non-finite) stored
//     bucket: DEFECT-NAMING message, never the exhaustion copy; the caller
//     writes a defect-naming popup with ZERO campaign rows (PP143 family law:
//     data-hole guards stay console-only — a corrupt store is NOT an
//     exhaustion face, so no resource_cost_unavailable / "You only have NaN"
//     row may ride here).
function resolveRedirectCost(auto, playerStats, campaignName) {
    const playerName = playerStats.name;
    const cost = auto.redirectCost?.amount || 1;
    const resource = auto.redirectCost?.resource || 'focus_points';
    const maxResource = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.focus_points || 0;
    const storedResource = getRuntimeValue(playerName, resource, campaignName);
    const currentResource = Number(storedResource ?? maxResource);

    // Validate-first guard (fixpass#18 NaN-GATE family; #361 PART 2(3)
    // precedent): a non-numeric stored bucket coerces to NaN through Number(),
    // and `NaN < cost` is FALSE — the cost gate FAILS OPEN and the spend would
    // write NaN−cost into the runtime store. The default leg is provably
    // finite (focus_points || 0, coerced), so non-finite can ONLY be a corrupt
    // stored bucket. FAIL CLOSED: loud console.error naming the defect, ZERO
    // writes. Finiteness, not typeof.
    if (!Number.isFinite(currentResource)) {
        console.error('[damageReductionHandler] Refusing redirect spend — stored ' + resource + ' is not a finite number:', playerName, storedResource);
        return { ok: false, corrupt: true, message: `its stored ${resource.replace('_', ' ')} counter is invalid` };
    }

    if (currentResource < cost) {
        return { ok: false, message: `You need ${cost} ${resource.replace('_', ' ')} to redirect force. You only have ${currentResource}.` };
    }

    return { ok: true, cost, resource, currentResource };
}

// W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 6 — the #821
// fleet audit pattern; the pre-picker-spend waste class): the ONE Focus/Ki
// decrement for the whole redirect press lives HERE — handleRedirect only
// GATES, so opening the deflectRedirect picker and cancelling it (onSkip)
// spends NOTHING. Re-reads the bucket fresh at confirm (the picker dwell may
// have drained it — the confirmVitalityOfTheTree re-gate precedent), riding
// resolveRedirectCost's validate-first semantics (the landed #810 guard —
// never re-implemented): corrupt bucket → loud console refusal, ZERO writes
// and ZERO campaign rows (PP143 family law); exhaustion → the W13=A
// 'resource_cost_unavailable' row + popup. The refusal faces are the
// handle-time gate's faces reconstructed here (the #810 gate hunk stays
// byte-undisturbed; the payRadianceChargeOnConfirm / radianceOfDawnHandler
// #821 twin shapes its own confirm faces the same way). Returns the refusal
// popup, or null when paid. EXTRACTED to keep the modal closure
// decision-neutral (the #295 complexity-ratchet law).
async function payRedirectCostOnConfirm({ auto, playerStats, campaignName, featureName, playerName }) {
    const costResult = resolveRedirectCost(auto, playerStats, campaignName);
    if (!costResult.ok) {
        if (costResult.corrupt) {
            // PP143: console-only — the loud console.error already fired
            // inside resolveRedirectCost; ZERO campaign rows, defect-naming
            // popup (a corrupt store is NOT an exhaustion face).
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: featureName,
                    description: `${featureName} could not be used — ${costResult.message}. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'resource_cost_unavailable', why: costResult.message.charAt(0).toLowerCase() + costResult.message.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: ${costResult.message}`,
                automation: auto,
            },
        };
    }
    const { cost, resource, currentResource } = costResult;
    await setRuntimeValue(playerName, resource, currentResource - cost, campaignName);
    return null;
}

async function handleRedirect(action, playerStats, campaignName, featureName, redirectDamageType) {
    const auto = action.automation;

    if (await redirectDeclinesWithoutSaveModel(auto, featureName, playerStats, campaignName)) return null;

    // BATCH-3 (:1110): the redirectAttack leg — the row authors the 2014
    // ki→ranged-attack model (the 5e Deflect Missiles shape). Dispatch BEFORE
    // the save-model flow below (byte-undisturbed for save-model rows); a row
    // carrying BOTH models resolves to the attack leg — the dispatch order IS
    // the canonical resolution (no dual reader, no-legacy).
    if (auto.redirectAttack) {
        return handleRedirectAttack(action, playerStats, campaignName, featureName, redirectDamageType);
    }

    const playerName = playerStats.name;

    // Q14 corrupt-face extension (owner ruling 2026-12-19): the cost gate is
    // resolved + validated by resolveRedirectCost above — the #708/PP143
    // {ok:false, corrupt:true} idiom. The corrupt face FAILS CLOSED with a
    // defect-naming popup and zero campaign rows; the exhaustion face keeps
    // its resource_cost_unavailable row + popup byte-identically.
    const costResult = resolveRedirectCost(auto, playerStats, campaignName);
    if (!costResult.ok) {
        if (costResult.corrupt) {
            // PP143: a corrupt resource store is NOT an exhaustion face —
            // defect-naming popup, ZERO campaign rows (console.error already
            // fired inside the helper; data-hole guards stay console-only).
            // The retired inline gate failed OPEN here: `NaN < cost` is false,
            // so a non-finite bucket passed the comparison and the spend wrote
            // NaN−cost — and the naive inversion would have fabricated a
            // "You only have NaN" resource_cost_unavailable row instead.
            return {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: featureName,
                    description: `${featureName} could not be used — ${costResult.message}. Nothing was spent.`,
                    automation: auto,
                },
            };
        }
        // W13=A (unlogged-refusal family, tail-D): pre-spend denial of the
        // redirect press — the setRuntimeValue spend below this gate never runs
        // = Face-D, nothing spent. Token 'resource_cost_unavailable' REUSED
        // (W13=G12c, reactionDamageHandler:273 — the fleet cost-payment-failure
        // token; resource-agnostic by design because the resource is data-driven:
        // the 5e Monk row pays ki_points, the 2024 rows focus_points — a
        // focus-points-named token would misdescribe the 5e row, and the
        // no_focus_points fleet twins are <=0 empty-pool gates, not cost gates).
        // The why rides the refuse() charAt-lowercase idiom off the popup copy.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'resource_cost_unavailable', why: costResult.message.charAt(0).toLowerCase() + costResult.message.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: ${costResult.message}`,
                automation: auto,
            },
        };
    }
    const { resource } = costResult;

    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5 item 6 — the
    // #821 fleet pattern): the Focus/Ki decrement is NOT here — handleRedirect
    // only GATES (the resolveRedirectCost faces above refuse honestly: an
    // exhausted bucket never opens the picker; a corrupt one refuses
    // console-only). The ONE spend lives in payRedirectCostOnConfirm, called
    // from the onTargetSelected confirm leg below, which re-reads the bucket
    // fresh — a cancelled pick (onSkip) now spends NOTHING (the pre-picker
    // waste class this fix removes). Canonical idiom:
    // payRadianceChargeOnConfirm (radianceOfDawnHandler #821) /
    // gateStarryFormUse consumeUses (starryFormHandler #821).

    const cs = await getCombatContext(campaignName);
    if (!cs || !cs.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No creatures available to redirect force to.`,
                automation: auto,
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
    const targets = cs.creatures.map(c => {
        const hp = c.type === 'player'
            ? { currentHp: getRuntimeValue(c.name, 'currentHitPoints') ?? getRuntimeValue(c.name, 'hitPoints') ?? 0, maxHp: getRuntimeValue(c.name, 'hitPoints') ?? 0 }
            : { currentHp: c.currentHp ?? c.maxHp, maxHp: c.maxHp };
        return { ...c, ...hp };
    });

    const redirectDamageExpression = auto.redirectDamage;

    // Owner ruling 6.6(1) (fixpass#954) extended to the save-model leg —
    // ledger cluster #9 ruling (c): the LOG and the DISPLAY fold the row's
    // bracketed martial-arts-die token TOGETHER. The missile-throw leg's
    // landed fold (handleRedirectAttack below) is the existing standard —
    // this is the SAME computation reused, not re-implemented: resolve the
    // die once, replace every [martial_arts_die] occurrence in the authored
    // copy. A no-data or corrupt die emits NO token pair, so the token
    // survives verbatim (A15 no-fallback — an honest raw shape, never a
    // fabricated die); token-free expressions fold to themselves (a no-op
    // replace). The ROLL still evaluates the RAW authored expression
    // (evaluateAutoExpression folds the bracketed token numerically via the
    // B1-2 pair list) — only the human-facing copy folds.
    const resolvedMaDie = resolveDiceExpression('[martial_arts_die]', playerStats, 1);
    const redirectDamageExpressionFolded = String(redirectDamageExpression).replace(/\[martial_arts_die\]/g, () => String(resolvedMaDie));

    // Q11 data-driven DC: buildSaveDc resolves the row's authored Monk's Focus
    // contract — the 2024 Deflect Attacks / Deflect Energy rows carry
    // saveDc:'ability' + saveAbility:'WIS' (the Quivering-Palm/CLA-277 shape)
    // → 8 + WIS modifier + PB ("Some features that use Focus Points require
    // your target to make a saving throw. The save DC equals 8 plus your
    // Wisdom modifier and Proficiency Bonus." — 2024 PHB Monk's Focus,
    // SRD 5.2.1 re-verified at Q11 dispatch; the redirect leg spends 1 Focus
    // Point and forces the DEX save). fixpass#615's retired code-side
    // 8+WIS+PB default is GONE — no dual reader once the data drives it
    // (no-legacy); the numeric-saveDc explicit-override pass-through (#615,
    // pinned) rides inside buildSaveDc.
    const finalSaveDc = buildSaveDc(auto, playerStats);

    return {
        type: 'modal',
        modalName: 'deflectRedirect',
        payload: {
            title: `${featureName} — Redirect Force`,
            targets,
            confirmLabel: 'Redirect Force',
            confirmIcon: 'fa-bolt',
            // fixpass SESSION-23-artifact-632 EASY head #1 (the #414 class): the
            // damage text IS the evaluated expression — executeRedirect rolls
            // redirectDamageExpression (the row's AUTHORED redirectDamage,
            // guaranteed by the save-model gate above), so the modal copy can no
            // longer describe a row with a hand-composed formula
            // (reactionDamageHandler:1300-1305 / quiveringPalmHandler:200
            // raw-expression copy idiom; no hand-composed dice + bonus sum).
            // Owner ruling 6.6(1) (#954 extension — ledger #9): the copy rides
            // the FOLDED expression — the bracketed [martial_arts_die] token
            // resolved to the character's die (the missile-throw leg's landed
            // fold, computed above) — so the raw token never surfaces in
            // player-facing copy (log + display fold TOGETHER).
            // Q11: the save type is likewise the row's AUTHORED redirectSave —
            // never a hardcoded DEX.
            featureDescription: `Target makes a ${auto.redirectSave} saving throw (DC ${finalSaveDc}) or takes ${redirectDamageExpressionFolded} ${redirectDamageType} damage.`,
            description: `You reduced the damage to 0. You expend 1 ${resource.replace('_', ' ')} to redirect the force to a creature.`,
            onTargetSelected: async (targetName) => {
                // W10(a) spend-on-confirm: the null-target guard precedes the
                // pay leg — a null-target confirm never touches the bucket
                // (FT-046 slice-then-gate, radianceOfDawnHandler #821; the
                // energyRedirection twin's onTargetSelected null guard,
                // reactionDamageHandler.js:1578). A refusal popup (picker-dwell
                // drain / corrupt bucket) is returned for the host to surface
                // (CharReactions handleRedirectConfirm).
                if (!targetName) return null;
                const payRefusal = await payRedirectCostOnConfirm({ auto, playerStats, campaignName, featureName, playerName });
                if (payRefusal) return payRefusal;
                await executeRedirect({ playerName, targetName, campaignName, redirectDamageExpression, redirectDamageExpressionFolded, featureName, playerStats, finalSaveDc, redirectDamageType, redirectSave: auto.redirectSave });
            },
            onSkip: async () => {
                await addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: featureName,
                    description: `${playerName} used ${featureName} to reduce damage to 0 but chose not to redirect force.`,
                }).catch((e) => { console.error("[damageReduction] Skip redirect:", e); });
            },
        },
    };
}

async function executeRedirect({ playerName, targetName, campaignName, redirectDamageExpression, redirectDamageExpressionFolded, featureName, playerStats, finalSaveDc, redirectDamageType, redirectSave }) {
    if (!targetName) return;

    const cs = await getCombatContext(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];

    // The ROLL evaluates the RAW authored expression (the bracketed token
    // folds numerically inside evaluateAutoExpression — the B1-2 pair list);
    // the human-facing rollDisplay copy rides the FOLDED expression (the
    // #954 extension — ruling 6.6(1): "the roll leg's '= N' math rides the
    // SAME folded copy; show-your-work token forms belong in a debug lane,
    // never in a campaign log row").
    const evaluated = evaluateAutoExpression(redirectDamageExpression, playerStats);

    let redirectDamage = 0;
    let rollDisplay = '';

    if (typeof evaluated === 'number') {
        redirectDamage = evaluated;
        rollDisplay = `${redirectDamageExpressionFolded} = ${evaluated}`;
    } else {
        const roll = rollExpression(evaluated);
        if (roll && roll.total !== undefined) {
            redirectDamage = roll.total;
            rollDisplay = `${redirectDamageExpressionFolded} = ${roll.total}`;
        } else {
            redirectDamage = 0;
        }
    }

    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType: redirectSave,
        saveDc: finalSaveDc,
        actionName: featureName,
    });

    const saveResult = await promise;

    const damageOnSave = computeDamageAfterSave(redirectDamage, saveResult.success, null);

    if (damageOnSave > 0 && cs) {
        await applyDamageToTarget(cs, targetName, damageOnSave, [redirectDamageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} redirected force to ${targetName}. ${targetName} ${saveResult.success ? 'succeeded' : 'failed'} ${redirectSave} save (DC ${finalSaveDc}) and took ${damageOnSave} ${redirectDamageType} damage (${rollDisplay}).`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });
}

// ── BATCH-3 (:1110, owner ruling 2026-12-19 — fixpass#872): the 2014 Deflect
// Missiles ranged-attack leg ─────────────────────────────────────────────────
// The book (PHB 2014 p.78 / SRD 5.1 — web-verified 2026-12-20 against the
// D&D Beyond 2014 Monk page; the disk row's own description quotes it
// verbatim): "If you reduce the damage to 0, you can catch the missile if it
// is small enough for you to hold in one hand and you have at least one hand
// free. If you catch a missile in this way, you can spend 1 ki point to make a
// ranged attack with the weapon or piece of ammunition you just caught, as
// part of the same reaction. You make this attack with proficiency, regardless
// of your weapon proficiencies, and the missile counts as a monk weapon for
// the attack, which has a normal range of 20 feet and a long range of 60
// feet."
// RULES VERDICT on the gate: the ki-throw is GATED on the damage-to-zero — the
// catch (the throw's prerequisite) exists only "if you reduce the damage to
// 0". The caller's `damageAfterReduction === 0 && auto.redirect` gate already
// enforces exactly that; this leg rides beneath the same gate, never
// independently.
// The row declares the leg via redirectAttack { range, damage } — ONE canonical
// shape (the save-model leg's redirectSave + redirectDamage is the other
// redirect face; the decline gate routes a row with neither). The attack
// resolves with the fleet's EXISTING primitives only — rollD20 /
// rollDisadvantage (the canonical d20 lane; the forced-d20 QA seam rides
// rollD20), rangePairToFeet + isWithinRange (the range vocabulary + the fleet's
// single source of truth for range, gridless-lenient by contract),
// applyDamageToTarget + addEntry (the lane's apply/log idioms) — NO re-
// implementation and NO new latch (the no-latch-duplication law): the reaction
// charge is consumed at the press (CharReactions owns it — this lane stamps no
// round latch), and the ki bucket through the landed payRedirectCostOnConfirm
// is the ONE spend.
// The attack bonus is the book-fixed counting — proficiency ("with
// proficiency, regardless of your weapon proficiencies") + the missile counting
// as a monk weapon (Martial Arts DEX) — i.e. the existing weapon-lane semantics
// (buildMonkAttacks hitBonus = Dexterity + Proficiency), resolved through this
// lane's existing expression vocabulary. Both tokens always resolve to numbers,
// so the result is provably numeric (guarantee-proven-upstream idiom — no
// local guard).
const MISSILE_ATTACK_BONUS_EXPRESSION = 'DEX modifier + proficiency_bonus';

async function handleRedirectAttack(action, playerStats, campaignName, featureName, redirectDamageType) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // The row's authored range — the fleet's range vocabulary (dual notation
    // "20/60 ft." → {normal, long}; the scalar leg keeps the normal figure).
    // Unparseable = a data hole: loud refusal, zero spend — the #709 rider-2
    // unresolvable-expression face (same token).
    const rangePair = rangePairToFeet(auto.redirectAttack.range);
    if (rangePair == null) {
        console.error(`[damageReduction] ${featureName}: redirectAttack range "${auto.redirectAttack.range}" could not be resolved — refusing the missile throw.`);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'automation_unresolvable', why: `the redirectAttack range "${auto.redirectAttack.range}" could not be resolved — no missile throw is possible.` });
        return triggerNoticePopup(featureName, auto, `${featureName}: The missile's range could not be resolved — no missile throw is possible. Nothing spent.`);
    }

    // The row's authored damage expression — resolved ONCE at open (number =
    // flat; rollable string = dice). Unresolvable = loud refusal, zero spend
    // (the same #709 rider-2 face).
    const damageExpr = evaluateAutoExpression(auto.redirectAttack.damage, playerStats);
    const damageIsFlat = typeof damageExpr === 'number';
    const damageIsDice = !damageIsFlat && typeof damageExpr === 'string' && canRollExpression(damageExpr);
    if (!damageIsFlat && !damageIsDice) {
        console.error(`[damageReduction] ${featureName}: redirectAttack damage "${auto.redirectAttack.damage}" could not be resolved — refusing the missile throw.`);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'automation_unresolvable', why: `the redirectAttack damage "${auto.redirectAttack.damage}" could not be resolved — no missile throw is possible.` });
        return triggerNoticePopup(featureName, auto, `${featureName}: The missile's damage could not be resolved — no missile throw is possible. Nothing spent.`);
    }

    // The cost gate — the landed resolveRedirectCost faces (validate-first;
    // the #810/#828 idiom, byte-twin of the save-model leg's gate in
    // handleRedirect — never re-implemented).
    const costResult = resolveRedirectCost(auto, playerStats, campaignName);
    if (!costResult.ok) {
        if (costResult.corrupt) {
            // PP143: console-only — zero campaign rows, defect-naming popup.
            return triggerNoticePopup(featureName, auto, `${featureName} could not be used — ${costResult.message}. Nothing was spent.`);
        }
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'resource_cost_unavailable', why: costResult.message.charAt(0).toLowerCase() + costResult.message.slice(1) });
        return triggerNoticePopup(featureName, auto, `${featureName}: ${costResult.message}`);
    }
    const { resource } = costResult;

    // Targets — the save-model leg's hydration ladder (fixpass#542 HP-key
    // alias), byte-mirrored. Duplicated here to keep the landed handleRedirect
    // body byte-undisturbed per the BATCH-3 constraint; extract-on-next-touch
    // is a reported follow-on.
    const cs = await getCombatContext(campaignName);
    if (!cs || !cs.creatures || cs.creatures.length === 0) {
        return triggerNoticePopup(featureName, auto, `${featureName}: No creatures available to throw the caught missile at.`);
    }
    const targets = cs.creatures.map(c => {
        const hp = c.type === 'player'
            ? { currentHp: getRuntimeValue(c.name, 'currentHitPoints') ?? getRuntimeValue(c.name, 'hitPoints') ?? 0, maxHp: getRuntimeValue(c.name, 'hitPoints') ?? 0 }
            : { currentHp: c.currentHp ?? c.maxHp, maxHp: c.maxHp };
        return { ...c, ...hp };
    });

    // The attack bonus — book-fixed counting through the lane's expression
    // vocabulary (see the lane header; provably numeric).
    const attackBonus = evaluateAutoExpression(MISSILE_ATTACK_BONUS_EXPRESSION, playerStats);

    // Owner ruling #51 (digest #51 rec (a) — "fold the token in the display
    // copy (resolved 1d6 + DEX modifier shape — the B2-6 resolved-copy
    // precedent)"; wave 77 "all as recommended"): the DISPLAY copy folds the
    // row's raw bracketed martial-arts-die token to the character's resolved
    // die. The canonical resolver is the ONE source (no re-implementation); a
    // no-data or corrupt die emits NO token pair, so the token survives
    // verbatim (A15 no-fallback — an honest raw shape, never a fabricated
    // die). Token-free expressions fold to themselves (a no-op replace).
    // Owner ruling 6.6(1) (2026-12-21): the CAMPAIGN LOG folds the token too —
    // logs are read by humans; the roll leg's "= N" math rides the SAME folded
    // copy (show-your-work token forms belong in a debug lane, never in a
    // campaign log row).
    const resolvedMaDie = resolveDiceExpression('[martial_arts_die]', playerStats, 1);
    const displayDamage = String(auto.redirectAttack.damage).replace(/\[martial_arts_die\]/g, () => String(resolvedMaDie));

    return {
        type: 'modal',
        modalName: 'deflectRedirect',
        payload: {
            title: `${featureName} — Throw Missile`,
            targets,
            confirmLabel: 'Throw Missile',
            confirmIcon: 'fa-bullseye',
            featureDescription: `Ranged attack with the caught missile — normal range ${rangePair.normal} ft, long range ${rangePair.long} ft — dealing ${displayDamage} ${redirectDamageType} damage on a hit.`,
            description: `You reduced the damage to 0 and caught the missile. You expend 1 ${resource.replace('_', ' ')} to make a ranged attack with it.`,
            onTargetSelected: async (targetName) => {
                // FT-046 slice-then-gate (the landed save-leg twin): a null-
                // target confirm never touches the bucket.
                if (!targetName) return null;
                // Long-range gate — isWithinRange, the fleet's single source of
                // truth (gridless-lenient by contract). BEFORE the spend: an
                // out-of-range throw spends NOTHING (W13=A row + popup).
                if (!(await isWithinRange(playerName, targetName, rangePair.long))) {
                    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'out_of_range', why: `${targetName} is beyond the missile's ${rangePair.long}-foot long range.` });
                    return triggerNoticePopup(featureName, auto, `${featureName}: ${targetName} is beyond the missile's ${rangePair.long}-foot long range. Nothing spent.`);
                }
                // AC gate — the service lane cannot adjudicate a hit against an
                // unknown AC (the fixpass#25 null-AC-coerces-to-miss fabrication
                // class): loud refusal, zero spend. Player combatSummary rows
                // carry no ac (placeholder rows) — the GM adjudicates those at
                // the table; the app declines honestly.
                const throwCs = await getCombatContext(campaignName);
                const targetRow = throwCs?.creatures?.find(c => c.name === targetName);
                if (!targetRow || !Number.isFinite(targetRow.ac)) {
                    logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'target_ac_unknown', why: `${targetName} has no known Armor Class — the thrown missile cannot be resolved against it.` });
                    return triggerNoticePopup(featureName, auto, `${featureName}: ${targetName}'s Armor Class is unknown — the missile cannot be resolved against it. Nothing spent.`);
                }
                // Spend — the landed #864 pay leg (re-gates the bucket fresh at
                // confirm; the dwell-drain / corrupt-bucket refusal faces ride
                // byte-twin from payRedirectCostOnConfirm).
                const payRefusal = await payRedirectCostOnConfirm({ auto, playerStats, campaignName, featureName, playerName });
                if (payRefusal) return payRefusal;
                // The range band — beyond normal (within long): disadvantage
                // (standard 5e ranged semantics). Two isWithinRange consults —
                // no new distance mechanism; gridless → both lenient-true →
                // the normal band.
                const inNormalRange = await isWithinRange(playerName, targetName, rangePair.normal);
                return executeMissileThrow({
                    playerName, targetName, campaignName, featureName, auto,
                    targetAc: targetRow.ac, attackBonus, damageExpr, damageIsFlat,
                    damageExprFolded: displayDamage, redirectDamageType,
                    disadvantage: !inNormalRange,
                });
            },
            onSkip: async () => {
                await addEntry(campaignName, {
                    type: 'ability_use',
                    characterName: playerName,
                    abilityName: featureName,
                    description: `${playerName} used ${featureName} to reduce damage to 0 but chose not to throw the caught missile.`,
                }).catch((e) => { console.error("[damageReduction] Skip missile throw:", e); });
            },
        },
    };
}

async function executeMissileThrow({ playerName, targetName, campaignName, featureName, auto, targetAc, attackBonus, damageExpr, damageIsFlat, damageExprFolded, redirectDamageType, disadvantage }) {
    // The d20 — the canonical rollD20 primitive (the forced-d20 QA seam rides
    // it); the band leg rolls TWO dice and keeps the lower (rollDisadvantage —
    // the existing primitive, no re-implementation).
    let attackDie;
    if (disadvantage) {
        attackDie = rollDisadvantage();
    } else {
        const face = rollD20();
        attackDie = { total: face, rolls: [face] };
    }
    const attackTotal = attackDie.total + attackBonus;
    // Natural 20 — the app's attack convention (the diceRoller forced-d20 seam
    // exists for this face): a critical hit regardless of AC; the damage dice
    // roll twice (rollExpressionDoubled — dice only, the RAW crit math; flat
    // damage carries no dice to double). The crit check keys on the USED die
    // (attackDie.total — the single face, or the LOWER of the two under
    // disadvantage: a lone 20 among the pair is NOT a critical, the used die
    // is the lower one). The open-time canRollExpression validation proves the
    // dice face rolls (same parser — no local guard).
    const isCrit = attackDie.total === 20;
    const hit = isCrit || attackTotal >= targetAc;

    let damage = 0;
    let damageDisplay = '';
    if (hit) {
        if (damageIsFlat) {
            damage = damageExpr;
            damageDisplay = `${damageExprFolded} = ${damage}`;
        } else {
            const roll = isCrit ? rollExpressionDoubled(damageExpr) : rollExpression(damageExpr);
            damage = roll.total;
            damageDisplay = `${damageExprFolded} = ${damage}${isCrit ? ' (doubled)' : ''}`;
        }
    }

    if (hit && damage > 0) {
        const cs = await getCombatContext(campaignName);
        const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
        await applyDamageToTarget(cs, targetName, damage, [redirectDamageType], { campaignName, characters, ignoreResistance: false, attackerName: playerName });
    }

    const rollsLabel = attackDie.rolls.join(', ');
    const attackCopy = `d20(${rollsLabel}) + ${attackBonus} = ${attackTotal} vs AC ${targetAc}`;
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: hit
            ? `${playerName} threw the caught missile at ${targetName}. Attack ${attackCopy} — ${isCrit ? 'CRITICAL HIT' : 'HIT'}; ${targetName} took ${damage} ${redirectDamageType} damage (${damageDisplay}).`
            : `${playerName} threw the caught missile at ${targetName}. Attack ${attackCopy} — MISS; no damage.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });

    return triggerNoticePopup(featureName, auto, hit
        ? `${featureName}: The caught missile ${isCrit ? 'critically ' : ''}hits ${targetName} for ${damage} ${redirectDamageType} damage.`
        : `${featureName}: The caught missile misses ${targetName}.`);
}

// Interpose Shield trigger gates — returns a refusal popup, or null when valid.
// W13=A (unlogged-refusal family, tail-D): all six gates DENY the zero_on_success
// press (CharReactions → damage_reduction bucket → handleZeroOnSuccess) with the
// heal/log writes strictly downstream = Face-D terminal refusals; each fires its
// fleet row inside refuse() before the unchanged popup return (the PP35
// equipmentRefusal shape). campaignName threaded as the 5th positional param
// (PP33 precedent); sole call site: handleZeroOnSuccess. Tokens (PP33
// direction/field law, from the gate code): no_recent_roll REUSED (PP32 mint;
// PP34 A1 boonOfFate byte-structural twin — the pure !record gate on the
// roll-generic campaign lastAttack key; this lane's record is a SAVE and all ten
// no_recent_attack fleet sites are attack-domain lanes) · not_a_saving_throw
// MINTED (rollType gate; not_an_attack is the attack-direction twin, no save-side
// token exists) · not_target_of_last_attack REUSED (targetName !== holder — the
// exact fleet check semantics; the record is a save, but the fleet vocabulary
// calls the findLastAttack record "lastAttack" on every lane) ·
// not_a_dexterity_save MINTED (saveType gate; no save-type token in the registry)
// · save_failed REUSED (forcecageHandler:314 — saveResult-failure blocker; the
// countercharm save_succeeded mirror proves the fleet result-token pair) ·
// no_damage_dealt REUSED (reactionDamageHandler:167 — direction-agnostic
// damage-zero blocker).
function interveneShieldTriggerRefusal(featureName, auto, playerName, lastAttack, campaignName) {
    const refuse = (reason, token) => {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: token, why: reason.charAt(0).toLowerCase() + reason.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: ${reason}`,
                automation: auto,
            },
        };
    };

    if (!lastAttack) return refuse('No recent attack or saving throw found.', 'no_recent_roll');
    if (lastAttack.rollType !== 'save') return refuse('The last roll was not a saving throw.', 'not_a_saving_throw');
    if (lastAttack.targetName !== playerName) return refuse('You were not the target of the last saving throw.', 'not_target_of_last_attack');
    if (lastAttack.saveType !== 'DEX') return refuse('The last saving throw was not a Dexterity save.', 'not_a_dexterity_save');
    if (lastAttack.saveResult !== 'success') return refuse('The last saving throw did not succeed.', 'save_failed');

    const rawDamage = lastAttack.rawDamage || lastAttack.primaryDamage || 0;
    if (rawDamage <= 0) return refuse('No damage was dealt by the last attack.', 'no_damage_dealt');
    return null;
}

async function handleZeroOnSuccess(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Interpose Shield';

    if (!hasShield(playerStats)) {
        // W13=A (unlogged-refusal family, tail-D): copy-identical twin of the
        // equipmentRefusal shield leg (same hasShield check, same popup copy) —
        // the file's idiom is uniform: every press-lane refusal popup carries its
        // fleet row first. Reachability ruling: the dataset's only zero_on_success
        // row (2024 Shield Master) carries requiresShield, so the outer LOGGED gate
        // fires first for every current row; this inner gate is future-row defense
        // (any zero_on_success row omitting the flag). FIXED rather than
        // boonOfFate-roll-failed STOPped: that STOP's grounds were structural
        // unreachability (hardcoded literal) + system-fault semantics; here the
        // unreachability is per-row authored data and the blocker is a genuine
        // rules refusal (prerequisite missing). Gate precedes every heal/write =
        // nothing spent. Token 'no_shield_equipped' REUSED byte-exact (this file's
        // equipmentRefusal shield leg, tail-B C2 twin).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_shield_equipped', why: 'you must be holding a Shield to use this Reaction.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: You must be holding a Shield to use this Reaction.`,
                automation: auto,
            },
        };
    }

    const lastAttackResult = await findLastAttack(campaignName);
    const lastAttack = lastAttackResult.attackEvent;

    const refusal = interveneShieldTriggerRefusal(featureName, auto, playerName, lastAttack, campaignName);
    if (refusal) return refusal;

    const rawDamage = lastAttack.rawDamage || lastAttack.primaryDamage || 0;
    const healAmount = Math.floor(rawDamage / 2);

    const cs = await getCombatContext(campaignName);
    let actualHeal = 0;
    if (cs && healAmount > 0) {
        const healResult = await applyHealingToTarget(cs, playerName, healAmount, campaignName);
        actualHeal = healResult?.actualHeal ?? 0;
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to heal for ${actualHeal} HP after a successful Dexterity save against ${lastAttack.attackerName}'s attack.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[interveneShield] Error logging:", e); });

    await logInterposeShieldHeal(campaignName, playerName, playerStats, featureName, actualHeal);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName}: You interpose your shield and heal for ${actualHeal} HP!`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — shield heal applied (committed use); charges the reaction
    };
}

async function logInterposeShieldHeal(campaignName, playerName, playerStats, featureName, actualHeal) {
    if (actualHeal <= 0) return;
    const currentHp = getRuntimeValue(playerName, 'currentHitPoints', campaignName) ?? playerStats.computedStats?.currentHp ?? 0;
    const maxHp = getRuntimeValue(playerName, 'hitPoints', campaignName) ?? playerStats.computedStats?.maxHp ?? 0;
    await addEntry(campaignName, {
        type: 'hp_change',
        targetName: playerName,
        delta: actualHeal,
        currentHp,
        maxHp,
        isHealing: true,
        abilityName: featureName,
    }).catch((e) => { console.error("[interveneShield] Error logging heal:", e); });
}
