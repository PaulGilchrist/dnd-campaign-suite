import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression, canRollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { loadCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const DREAD_AMBUSH_USED_THIS_TURN_KEY = 'dreadAmbushUsedThisTurn';
const DREAD_AMBUSH_USES_KEY = 'dreadAmbushUses';

// No-fallback law (charter Class A — fixpass#1111-residual S47 face [a], the
// #1107 resolveConfirmRowFaces sibling shape): the handler's three fabrication
// tails — `auto.damageType || 'Psychic'`, `auto.damageExpression || '2d6'` and
// the `damageRoll?.total || 0` roll tail — are GONE. The census: the sole disk
// row (2024/classes.json Dread Ambush — the only ruleset that authors this
// feature) DECLARES damageType "Psychic", damageExpression "2d6" and scaling
// { "11": "2d8" }, so every tail only ever fired on a corrupt row — and
// #1111's builder fix (the dread_ambush_damage face) now passes the honest
// damageType null through, which the `|| 'Psychic'` tail re-fabricated. ONE
// validate-first resolver for the row faces: { ok: false, reason, why } for the
// first corrupt face (the caller's loud refusal — console.error + refusal row +
// popup, ZERO writes, fires BEFORE the combat read and every spend, W13=A), or
// { ok: true, damageType, damageExpr } on a healthy row. The canRollExpression
// gate refuses junk dice BEFORE the roll (the #1111 face-[e] leg); the residual
// null-roll face refuses AFTER the roll with NOTHING SPENT (the caller's
// damage_roll_unrollable guard). The scaling leg resolves the row's OWN authored
// expressions by level — the honest base is the row's declared expression, never
// a fabricated default. Out-of-line for the eslint complexity budget (the §45
// hoist precedent this file's own checkAmbushUses family follows).
function resolveDreadAmbushRowFaces(auto, playerStats) {
    const damageType = typeof auto.damageType === 'string' && auto.damageType.trim() !== '' ? auto.damageType : null;
    if (!damageType) {
        return { ok: false, reason: 'damage_type_missing', why: "the automation row's damage type could not be resolved" };
    }
    let damageExpr = auto.damageExpression;
    if (auto.scaling) {
        const entries = Object.entries(auto.scaling)
            .map(([k, v]) => ({ level: parseInt(k, 10), expr: String(v) }))
            .filter(e => !isNaN(e.level))
            .sort((a, b) => a.level - b.level);
        for (const entry of entries) {
            if (playerStats.level >= entry.level) {
                damageExpr = entry.expr;
            }
        }
    }
    if (typeof damageExpr !== 'string' || damageExpr.trim() === '') {
        return { ok: false, reason: 'damage_expression_missing', why: "the automation row's damage expression could not be resolved" };
    }
    if (!canRollExpression(damageExpr)) {
        return { ok: false, reason: 'dice_base_unrollable', why: "the automation row's damage expression carries no rollable dice" };
    }
    return { ok: true, damageType, damageExpr };
}

function ambushRefusal(featureName, description, auto) {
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

function checkAmbushUses(auto, playerStats, playerName, featureName, campaignName) {
    if (!auto.uses_expression) return { currentUses: 0, refusal: null };
    const maxUses = evaluateAutoExpression(auto.uses_expression, playerStats);
    // maxUses and playerName available via dreadAmbush params
    const storedUses = getRuntimeValue(playerName, DREAD_AMBUSH_USES_KEY);
    const currentUses = Number(storedUses ?? maxUses);
    // Validate-first guard (fixpass#842 census NaN-GATE TIER-2 FENCE M lane 8
    // idiom — the reactionDamageHandler.js:706 / darkOnesLuckHandler.js:44
    // two-operand templates): a corrupt stored dreadAmbushUses bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and the spend would write NaN−1 (counter back to "full" = infinite
    // uses). TWO-operand presence form: the default leg is the automation
    // expression evaluator (NOT provably finite — it can return ±Infinity), so
    // only a PRESENT non-finite stored bucket is refused; an absent key keeps
    // the rules-true seed. Corrupt face: loud console.error naming the defect
    // + this lane's refusal popup (defect copy, NEVER the exhaustion copy),
    // ZERO writes, no no_uses_remaining row (developer guard — a corrupt store
    // is NOT an exhaustion row). Finiteness, not typeof.
    if (storedUses != null && !Number.isFinite(currentUses)) {
        console.error(`[dreadAmbushHandler] Refusing Dread Ambush uses read — stored ${DREAD_AMBUSH_USES_KEY} is not a finite number:`, playerName, storedUses);
        return { currentUses: null, refusal: ambushRefusal(featureName, `${featureName} could not be used — its stored ${DREAD_AMBUSH_USES_KEY} counter is invalid. Nothing was spent.`, auto) };
    }
    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        // no uses remaining
        return { currentUses, refusal: ambushRefusal(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest.`, auto) };
    }
    return { currentUses, refusal: null };
}

function checkAmbushOncePerTurn(auto, playerName, featureName, campaignName) {
    if (!auto.oncePerTurn) return null;
    // W11(a) single-shape read: the stamp is the canonical { round, activeCreature }
    // record (or absent — the record read of a non-record face is undefined, which
    // never equals the current round, exactly as the old null face did).
    const storedRound = getRuntimeValue(playerName, DREAD_AMBUSH_USED_THIS_TURN_KEY);
    if (storedRound?.round === getCurrentCombatRound(campaignName)) {
        // W13=A closure sweep (unlogged-refusal residue part (iii)): the once-per-turn
        // latch denial was popup-only while the zero-uses gate above logs — mirror the
        // in-file logged idiom + the fleet turn-latch token 'already_used_this_turn'
        // (PP18 E-face precedent). Before the popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'already_used_this_turn', why: 'already used this turn (once per turn).' });
        return ambushRefusal(featureName, `${featureName}: Already used this turn. Once per turn.`, auto);
    }
    return null;
}

function checkAmbushAttackGates(featureName, attackEvent, playerName, auto, campaignName) {
    // W13=A (unlogged-refusal residue part iv-b): the three attack gates below
    // were popup-only while this file's zero-uses gate (:46-52) and once-per-turn
    // latch (PP19) both log — the in-file lane canon is established. Press-lane
    // trace: the sole production entry is the reaction-row press (CharReactions.
    // handleReactionClick → executeHandler); each denial popup is the terminal
    // player-facing surface, NOTHING returned is discarded, and the uses decrement
    // is downstream — so each gate DENIES the press with nothing spent = Face-D.
    // Token provenance: no_recent_attack / no_damage_dealt REUSED byte-exact
    // (reactionDamageHandler:155/:167, PP29 fleet tokens); not_your_attack MINTED
    // (no fleet twin names the attacker-mismatch blocker — giantAncestry's
    // attackerRollGate attacker face is popup-only, reactionDamage's
    // not_target_of_last_attack is the target direction).
    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): Dread Ambush is
    // an ATTACK-ONLY lane — 2024 Gloom Stalker "Dreadful Strike: when you hit with
    // a weapon, deal extra 2d6 Psychic damage" (2024/classes.json; the only
    // ruleset carrying dread_ambush_damage). A non-attack stamp (save, spell-save,
    // check, …) or a missing rollType is refused — fail-closed, #689 canonical shape.
    if (!attackEvent || attackEvent.rollType !== 'attack') {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return ambushRefusal(featureName, `${featureName}: No recent attack found. Must be used after you deal damage with a weapon attack.`, auto);
    }
    // Verify character was the attacker
    if (attackEvent.attackerName !== playerName) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'not_your_attack', why: 'the last attack was not made by you.' });
        return ambushRefusal(featureName, `${featureName}: You must be the attacker to use this feature.`, auto);
    }
    // Verify damage was applied
    if (!attackEvent.damageApplied) {
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_damage_dealt', why: 'the last attack dealt no damage.' });
        return ambushRefusal(featureName, `${featureName}: No damage was applied by your last attack.`, auto);
    }
    return null;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Dread Ambush';

    // Check uses remaining
    const { currentUses, refusal: usesRefusal } = checkAmbushUses(auto, playerStats, playerName, featureName, campaignName);
    if (usesRefusal) return usesRefusal;

    // Check oncePerTurn
    const roundRefusal = checkAmbushOncePerTurn(auto, playerName, featureName, campaignName);
    if (roundRefusal) return roundRefusal;

    // No-fallback law (charter Class A — S47 face [a]): the row-face validation
    // fires BEFORE the combat read and every spend (the #1107 handle-lane
    // range-guard placement — searingVengeanceHandler's resolveAutomationRangeFeet
    // family): a corrupt row refuses loudly naming the defect, ZERO writes,
    // nothing rolled. The landed data-hole sibling idiom: console.error +
    // refusal row + popup.
    const rowFaces = resolveDreadAmbushRowFaces(auto, playerStats);
    if (!rowFaces.ok) {
        console.error(`[dreadAmbushHandler] Refusing — automation row data hole (${rowFaces.reason}, never fabricate):`, auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: rowFaces.reason, why: rowFaces.why });
        return ambushRefusal(featureName, `${featureName} refused: ${rowFaces.why}. Nothing spent.`, auto);
    }

    // Get last attack
    const attackResult = await findLastAttack(campaignName);
    const gateRefusal = checkAmbushAttackGates(featureName, attackResult.attackEvent, playerName, auto, campaignName);
    if (gateRefusal) return gateRefusal;

    const targetName = attackResult.targetName;

    // Roll and apply damage — No-fallback law (charter Class A — S47 face [a],
    // the #1111 face-[e] sibling): the retired `damageRoll?.total || 0` tail
    // fabricated a 0-damage roll whenever rollExpression returned null for an
    // unrollable expression. The canRoll gate in resolveDreadAmbushRowFaces
    // refuses junk BEFORE the roll; this guard is the residual face (an
    // expression that canRoll-passes whose roll still returns null) — it refuses
    // with NOTHING SPENT (no damage, no uses decrement, no latch, no ability_use
    // row; W13=A: every refusal site sits before its resource spend).
    const damageRoll = rollExpression(rowFaces.damageExpr);
    if (!damageRoll) {
        console.error("[dreadAmbushHandler] Refusing — the automation row's damage expression could not be rolled (never fabricate):", auto);
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'damage_roll_unrollable', why: "the automation row's damage expression could not be rolled" });
        return ambushRefusal(featureName, `${featureName} refused: the automation row's damage expression could not be rolled. Nothing spent.`, auto);
    }
    const damageTotal = damageRoll.total;

    const combatSummary = await loadCombatSummary(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    applyDamageToTarget(combatSummary, targetName, damageTotal, [rowFaces.damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });

    // Decrement uses
    if (auto.uses_expression) {
        await setRuntimeValue(playerName, DREAD_AMBUSH_USES_KEY, currentUses - 1, campaignName);
    }

    // Mark oncePerTurn — W11(a): canonical { round, activeCreature } record shape.
    if (auto.oncePerTurn) {
        const currentRound = getCurrentCombatRound(campaignName);
        await setRuntimeValue(playerName, DREAD_AMBUSH_USED_THIS_TURN_KEY, { round: currentRound, activeCreature: playerName }, campaignName);
    }

    // Log to campaign log — the row's damageType byte and formula ride the
    // validate-first-proven ROW-SOURCED faces (the retired `|| 'Psychic'` /
    // `|| '2d6'` fabrications are gone; the #1107 roll-row honesty lesson).
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to deal ${damageTotal} ${rowFaces.damageType} damage to ${targetName} (rolled ${rowFaces.damageExpr}).`,
        targetName,
        damageType: rowFaces.damageType,
        damageTotal,
        formula: rowFaces.damageExpr,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[dreadAmbushHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            targetName,
            description: `${featureName}: Dealt <strong>${damageTotal}</strong> ${rowFaces.damageType} damage to ${targetName}. (Rolled ${rowFaces.damageExpr}.)`,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — damage applied + uses/latch stamped (committed use); charges the reaction
    };
}
