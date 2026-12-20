import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { setRuntimeValue, getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { infoPopup } from '../../common/infoPopup.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../../rules/combat/applyDamage.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { parseMagicItemName } from '../../../rules/core/attackWeaponUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';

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

    return true;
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
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: isFalling ? 'slow_fall_refused' : 'damage_reduction_refused',
        name: featureName,
        description: refusalText,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[damageReduction] Error logging refusal:", e); });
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
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerName,
        automationType: 'slow_fall_refused',
        name: featureName,
        description: refusalText,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[damageReduction] Error logging refusal:", e); });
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
    if (!lastAttack.attackEvent) {
        return triggerNoticePopup(featureName, auto, `No recent attack found. ${featureName} can only be used after taking damage in combat.`);
    }
    const isHalvingRow = auto.reductionExpression === RESISTANCE_HALVING_SENTINEL;
    if (lastAttack.targetName !== playerName) {
        const inAllyScope = isHalvingRow && await isWithinRange(playerName, lastAttack.targetName, RESISTANCE_ALLY_RANGE_FT);
        if (!inAllyScope) {
            return triggerNoticePopup(featureName, auto, isHalvingRow
                ? `The last attack did not target you or a creature within 30 feet of you. ${featureName} can only be used when you or a creature within 30 feet of you takes the triggering damage.`
                : `The last attack did not target you. ${featureName} can only be used when you are the target.`);
        }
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

    const totalDamage = lastAttack.totalDamage || 0;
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
// primaryDamageType; zero-damage stamps fail the any_damage gate, AoE stamps
// fail the targetName gate) — no fallback branch per the no-fallback law.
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
    if (auto.redirectSave && auto.redirectDamage) return false;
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

async function handleRedirect(action, playerStats, campaignName, featureName, redirectDamageType) {
    const auto = action.automation;

    if (await redirectDeclinesWithoutSaveModel(auto, featureName, playerStats, campaignName)) return null;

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
    const { cost, resource, currentResource } = costResult;

    await setRuntimeValue(playerName, resource, currentResource - cost, campaignName);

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
            // damage text IS the evaluated expression, verbatim — executeRedirect
            // rolls redirectDamageExpression (the row's AUTHORED redirectDamage,
            // guaranteed by the save-model gate above), so the modal copy can no
            // longer describe a row with a hand-composed formula
            // (reactionDamageHandler:1300-1305 / quiveringPalmHandler:200
            // raw-expression copy idiom; no hand-composed dice + bonus sum).
            // Q11: the save type is likewise the row's AUTHORED redirectSave —
            // never a hardcoded DEX.
            featureDescription: `Target makes a ${auto.redirectSave} saving throw (DC ${finalSaveDc}) or takes ${redirectDamageExpression} ${redirectDamageType} damage.`,
            description: `You reduced the damage to 0. You expend 1 ${resource.replace('_', ' ')} to redirect the force to a creature.`,
            onTargetSelected: async (targetName) => {
                await executeRedirect({ playerName, targetName, campaignName, redirectDamageExpression, featureName, playerStats, finalSaveDc, redirectDamageType, redirectSave: auto.redirectSave });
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

async function executeRedirect({ playerName, targetName, campaignName, redirectDamageExpression, featureName, playerStats, finalSaveDc, redirectDamageType, redirectSave }) {
    if (!targetName) return;

    const cs = await getCombatContext(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];

    const evaluated = evaluateAutoExpression(redirectDamageExpression, playerStats);

    let redirectDamage = 0;
    let rollDisplay = '';

    if (typeof evaluated === 'number') {
        redirectDamage = evaluated;
        rollDisplay = `${redirectDamageExpression} = ${evaluated}`;
    } else {
        const roll = rollExpression(evaluated);
        if (roll && roll.total !== undefined) {
            redirectDamage = roll.total;
            rollDisplay = `${redirectDamageExpression} = ${roll.total}`;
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

// Intervene Shield trigger gates — returns a refusal popup, or null when valid.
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
    const featureName = action.name || 'Intervene Shield';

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

    await logInterveneShieldHeal(campaignName, playerName, playerStats, featureName, actualHeal);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName}: You interpose your shield and heal for ${actualHeal} HP!`,
            automation: auto,
        },
    };
}

async function logInterveneShieldHeal(campaignName, playerName, playerStats, featureName, actualHeal) {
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
