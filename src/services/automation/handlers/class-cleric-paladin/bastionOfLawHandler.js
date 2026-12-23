import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCurrentSorceryPoints } from '../../../../hooks/combat/useMetamagic.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getClassFeatures } from '../../../../services/character/classFeatures.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const WARD_DICE_KEY = 'bastionOfLawWardDice';
const WARD_TARGET_KEY = 'bastionOfLawWardTarget';
const WARD_ACTIVE_KEY = 'bastionOfLawActive';
const WARD_SOURCE_KEY = 'bastionOfLawWardSource';
const WARD_USED_KEY = 'bastionOfLawWardUsed';
const LAST_ATTACK_DAMAGE_KEY = 'bastionOfLawLastAttackDamage';

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Bastion of Law';

    const maxSP = auto.maxSP || 5;
    const minSP = auto.minSP || 1;

    // Get ally list for the player (includes self if no allies selected)
    const allyNames = getAllyList(playerName);

    // Resolve ally names to creature data from combat summary
    const cs = await getCombatContext(campaignName);
    const creatureTargets = allyNames
        .map(allyName => {
            const creature = cs?.creatures?.find(c => c.name === allyName);
            if (!creature) return null;
            return {
                name: creature.name,
                type: creature.type,
                currentHp: creature.currentHp,
                maxHp: creature.maxHp,
            };
        })
        .filter(Boolean);

    if (creatureTargets.length === 0) {
        // S258 (Class C final sweep, #1298 remainder): Face-D — the activation
        // press is denied at the target-picker face: the ally roster (always
        // ≥ self via getAllyList) resolves to ZERO creatures in the combat
        // summary (combat context absent, or no listed ally is in combat), so
        // no target can be armed BEFORE the modal opens (nothing spent — the
        // spend rides handleApply, downstream of this gate). Token
        // 'no_armed_target' REUSED — the fleet canon for "no target can be
        // armed, whether combat context is absent or the roster is empty"
        // (bardicInspirationHandler.js:122/:145 + psionicStrikeHandler.js:512
        // twins). Row before the unchanged popup; why rides the popup copy
        // first-letter-lowercased (this file's resource_cost_unavailable row
        // idiom in handleApply).
        const refusalText = `${featureName}: No creatures available to select.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_armed_target', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: refusalText,
                automation: auto,
            },
        };
    }

    // S269 (Class E, S267 #1307 family extension): the former `sorceryPointMax`
    // payload leg read `playerStats.resources?.sorceryPoints?.max` — DEAD
    // (playerStats.resources is never assigned in src; rulesFactory stamps
    // _trackedResources), so it threaded undefined on every production press
    // and the modal's finiteness gate already fails closed to zero spendable.
    // The dead read + leg retire; behavior unchanged.
    return {
        type: 'modal',
        modalName: 'bastionOfLaw',
        payload: {
            featureName,
            creatureTargets,
            playerName,
            campaignName,
            auto,
            maxSP,
            minSP,
        },
    };
}

export async function handleApply(action, playerStats, campaignName, spAmount, targetName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Bastion of Law';

    const maxSP = auto.maxSP || 5;
    const minSP = auto.minSP || 1;
    const sp = Math.min(maxSP, Math.max(minSP, Number(spAmount) || 1));

    // Check sorcery points availability — FLEET SP-spend canon (S276 census
    // convergence, #1312 follow-on): getCurrentSorceryPoints(playerName,
    // sheetMaxSP) with the sheet max as the absent-bucket fallback — the exact
    // shape the 7-handler fleet rides (revelationInFlesh / clockworkCavalcade /
    // dragonWings / warpingImplosion / tranceOfOrder / reactionBonus /
    // sorceryHandler). Census: an absent bucket is a LEGITIMATE healthy state,
    // not corruption — (1) a mid-session wizard add never rides the
    // tracked-resource seed lane (App.jsx useRuntimeSeedAndRebake's
    // seededCampaignRef guard early-returns for the same campaign), and (2) a
    // Long Rest nulls the gated sorceryPoints key for its owner
    // (restRules-longRest.js buildLongRestCharData) — the sheet-max fallback
    // IS the book refill (regain all expended Sorcery Points on a Long Rest).
    // maxSorceryPoints derives from the disk class_levels sorcery_points column
    // (classRules2024.js:302 / classRules.js:141) — the book-granted pool
    // expression; a sheet the book grants no pool to derives 0, so the honest
    // "have 0" refusal stands there unchanged. The S269 falsifier holds: the
    // dead playerStats.resources leg stays retired — the fallback rides
    // getClassFeatures, never the phantom resources field.
    const sheetMaxSP = getClassFeatures(playerStats)?.maxSorceryPoints || 0;
    const spCurrent = getCurrentSorceryPoints(playerName, sheetMaxSP);

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric sorceryPoints bucket coerces to NaN
    // through Number(), and `NaN < sp` is FALSE — the gate below would PASS and
    // the deduction would write NaN−sp into sorceryPoints. The default leg is
    // provably finite (maxSorceryPoints || 0), so non-finite can ONLY be a
    // corrupt stored bucket — the corrupt face still refuses loudly while the
    // unseeded face falls back to the book pool above. Refuse loudly naming the
    // defect (static copy — no corrupt value in player-facing text), ZERO
    // writes, no refusal-log row. Finiteness, not typeof.
    if (!Number.isFinite(spCurrent)) {
        console.error('[bastionOfLaw] Refusing Sorcery Point spend — stored sorceryPoints is not a finite number:', playerName)
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: Not enough Sorcery Points.`,
                automation: auto,
            },
        };
    }

    if (spCurrent < sp) {
        // S256 (Class D refusal-row family, #1292 follow-on): Face-D — plain
        // resource exhaustion at the activation spend, BEFORE the deduction
        // below (nothing spent). Token 'resource_cost_unavailable' REUSED — the
        // fleet plain-exhaustion canon (damageReductionHandler.js:711, the
        // resolveRedirectCost "{ ok:false, message } — plain exhaustion" face;
        // the corrupt-bucket guard above stays console-only per PP143 — a
        // corrupt store is NOT an exhaustion face). Row before the unchanged
        // popup, why rides the popup copy first-letter-lowercased.
        const refusalText = `${featureName}: Not enough Sorcery Points. Need ${sp}, have ${spCurrent}.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'resource_cost_unavailable', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: refusalText,
                automation: auto,
            },
        };
    }

    // Deduct sorcery points
    await setRuntimeValue(playerName, 'sorceryPoints', spCurrent - sp, campaignName);

    // Create ward: number of d8 dice equal to SP spent
    const wardDice = Array(sp).fill('1d8');

    // Set ward state on the TARGET (not the sorcerer)
    await setRuntimeValue(targetName, WARD_ACTIVE_KEY, true, campaignName);
    await setRuntimeValue(targetName, WARD_DICE_KEY, wardDice, campaignName);
    await setRuntimeValue(targetName, WARD_SOURCE_KEY, playerName, campaignName);
    await setRuntimeValue(targetName, WARD_USED_KEY, 0, campaignName);
    await setRuntimeValue(targetName, LAST_ATTACK_DAMAGE_KEY, 0, campaignName);

    // Also track on sorcerer for long rest cleanup
    await setRuntimeValue(playerName, WARD_TARGET_KEY, targetName, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} activated ${featureName} on ${targetName}, spending ${sp} Sorcery Points to create a ward with ${sp}d8 dice.`,
    }).catch((e) => { console.error("[bastionOfLawHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName} activated on ${targetName}. Ward has ${sp}d8 dice. ${targetName} can use this ward as a Reaction when they take damage.`,
            automation: auto,
        },
    };
}

async function applyWardHeal(playerName, campaignName, playerStats, actualHeal) {
    const storedHp = getRuntimeValue(playerName, 'currentHitPoints', campaignName);
    const currentHp = storedHp ?? 0;
    // Max-HP derivation + conditional clamp (ruling 2026-12-19 [1] rank 84 —
    // KEEP AS-IS, design-exact). The rules-true cap is DAMAGE TAKEN (applied
    // upstream in handleSpendDice); the max-HP clamp below is an
    // IMPLEMENTATION ARTIFACT of delivering reduction as a heal-back-up (the
    // fleet HP≤max rule). Leg 1 mirrors the sheet (CharSheet.jsx:435); leg 2
    // (playerStats.hitPoints) is ALWAYS the spender's OWN sheet max — ward
    // keys are cast onto the target and read from the spender, pinned by the
    // lastAttack.targetName guard (#473 DESIGN-EXACT, cross-substitution
    // structurally impossible). BOTH legs falsy ⇒ 0 fires ONLY on a malformed
    // sheet, and must take the UNCLAMPED branch: the fleet chokepoint's
    // canonical answer to an unknown max is NO-UPPER-CLAMP (clampHpLadder,
    // hpModifier.js:71-80), and pre-b2879e042 the unconditional Math.min(0, x)
    // ZEROED the character here. Adjacent corrupt-bucket faces STAY per the
    // ruling (not live defects — need externally-corrupted buckets no live
    // writer produces): the truthy non-numeric bucket shadow ('abc' > 0 is
    // false ⇒ unclamped on a valid sheet) and a corrupt-currentHitPoints
    // NaN-write. Do not "fix" any of this.
    const baseHp = getRuntimeValue(playerName, 'hitPoints', campaignName);
    const maxHp = baseHp || playerStats.hitPoints || 0;
    const newHp = maxHp > 0 ? Math.min(maxHp, Math.max(0, currentHp + actualHeal)) : currentHp + actualHeal;
    const healedAmount = newHp - currentHp;
    if (healedAmount !== 0) {
        await setRuntimeValue(playerName, 'currentHitPoints', newHp, campaignName);
    }
    return healedAmount;
}

async function deactivateWard(playerName, campaignName) {
    await setRuntimeValue(playerName, WARD_ACTIVE_KEY, false, campaignName);
    await setRuntimeValue(playerName, WARD_SOURCE_KEY, null, campaignName);
    await setRuntimeValue(playerName, WARD_USED_KEY, null, campaignName);
    await setRuntimeValue(playerName, LAST_ATTACK_DAMAGE_KEY, null, campaignName);
    // Also clear sorcerer tracking
    const wardTarget = getRuntimeValue(playerName, WARD_TARGET_KEY);
    if (wardTarget) {
        await setRuntimeValue(wardTarget, WARD_TARGET_KEY, null, campaignName);
    }
}

function rollWardDice(dicePool, preRoll) {
    const rollResult = preRoll || rollExpression(dicePool.join('+'));
    return (rollResult ? rollResult.total : 0) || 0;
}

export async function handleSpendDice(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Bastion of Law';
    const numDice = action.numDice;

    // Check that this character is the target of the last attack
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!lastAttack || lastAttack.targetName !== playerName) {
        // S253 (Class D refusal-row family, #1289 follow-on): Face-D — the
        // ward-dice reaction press is denied by a rule prerequisite BEFORE any
        // ward write/heal in this call (nothing spent here; the SP spend
        // happened at the earlier handleApply activation). Compound gate
        // (missing record / wrong target) shares the one refusal face. Token
        // 'not_target_of_last_attack' REUSED (reactionDamageHandler.js:239/:1515
        // + damageReductionHandler.js:411 fleet twins — the exact
        // targetName !== holder check). Row before the unchanged popup, why
        // rides the popup copy first-letter-lowercased (the damageReductionHandler
        // refuse() idiom).
        const refusalText = `${featureName}: The last attack did not target you.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'not_target_of_last_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return infoPopup(featureName, refusalText, auto);
    }

    const wardDice = getRuntimeValue(playerName, WARD_DICE_KEY) || [];
    const wardActive = getRuntimeValue(playerName, WARD_ACTIVE_KEY);

    if (!wardActive || wardDice.length === 0) {
        // S256: Face-D — the ward-dice reaction press is denied BEFORE any ward
        // write/heal in this call (nothing spent here; the SP spend happened at
        // the earlier handleApply activation). Compound gate (ward inactive /
        // dice exhausted) shares the one refusal face. Token 'ward_not_active'
        // MINTED — no fleet token names the missing-ward blocker; the
        // 'illusion_not_active' (tempTeleportHandler.js:112) X_not_active naming
        // twin. Row before the unchanged popup, why rides the popup copy
        // first-letter-lowercased (the S253 row above).
        const refusalText = `${featureName}: No ward active.`;
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'ward_not_active', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return infoPopup(featureName, refusalText, auto);
    }

    // If no dice count specified, return modal for user to choose
    if (numDice == null) {
        const totalDamage = lastAttack.actualDamage ?? (lastAttack.primaryDamage + lastAttack.secondaryDamage);
        await setRuntimeValue(playerName, LAST_ATTACK_DAMAGE_KEY, totalDamage, campaignName);
        await setRuntimeValue(playerName, WARD_USED_KEY, 0, campaignName);
        return {
            type: 'modal',
            modalName: 'bastionOfLawSpend',
            payload: {
                featureName,
                playerName,
                campaignName,
            },
        };
    }

    const diceToSpend = Math.min(numDice || 1, wardDice.length);
    const dicePool = wardDice.slice(0, diceToSpend);
    const remainingDice = wardDice.slice(diceToSpend);

    // Roll the dice (allow pre-rolled result to avoid double-rolling). The
    // roll + pool write precede the heal DELIBERATELY (ruling 2026-12-19 [1]
    // — rejected option (b), family-canon refusal, stays rejected): gating the
    // reaction on sheet shape would require reordering this sequence and would
    // block a rules-legal reaction over an unrelated sheet defect.
    const totalReduction = rollWardDice(dicePool, action.preRollResult);

    // Update remaining dice
    await setRuntimeValue(playerName, WARD_DICE_KEY, remainingDice, campaignName);

    // Clamp healing to remaining unwarded damage — the rules-true cap is
    // DAMAGE TAKEN and holds REGARDLESS of any max (ruling 2026-12-19 [1]:
    // the book frame "reduce damage by total rolled" — Clockwork Sorcery lv6,
    // 2024/classes.json:11187-11198, no 5e twin — never mentions max or
    // overheal; the max-HP clamp in applyWardHeal is the heal-back-up
    // artifact, not the rule).
    const lastAttackDamage = getRuntimeValue(playerName, LAST_ATTACK_DAMAGE_KEY) || 0;
    const wardUsed = getRuntimeValue(playerName, WARD_USED_KEY) || 0;
    const remainingDamage = Math.max(0, lastAttackDamage - wardUsed);
    const actualHeal = Math.min(totalReduction, remainingDamage);

    // Heal the target (damage reduction = healing)
    const healedAmount = await applyWardHeal(playerName, campaignName, playerStats, actualHeal);

    // Track ward usage
    const newWardUsed = wardUsed + actualHeal;
    await setRuntimeValue(playerName, WARD_USED_KEY, newWardUsed, campaignName);

    // If no dice remain, deactivate ward (removes the reaction)
    if (remainingDice.length === 0) {
        await deactivateWard(playerName, campaignName);
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} spent ${diceToSpend}d8 from ${featureName} ward, reducing damage by ${healedAmount}. ${remainingDice.length} dice remaining.`,
    }).catch((e) => { console.error("[bastionOfLawHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName}: Rolled ${diceToSpend}d8 for total ${totalReduction}. Damage reduced by ${healedAmount}. ${remainingDice.length} dice remaining.`,
            automation: auto,
        },
        damageReduction: totalReduction,
        actualHeal: healedAmount,
        remainingDice: remainingDice.length,
    };
}
