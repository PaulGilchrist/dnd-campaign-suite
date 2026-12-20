import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getAllyList } from '../../../../hooks/useAllySelection.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { infoPopup } from '../../common/infoPopup.js';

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

    // Live sorcery-point sheet max for the modal's pool-aware bound (W16
    // ruling — backlog #404 Face A). RAW thread — no `|| 0`: the falsy-clamp
    // class on the handleApply fall-through is FG-fenced (rank 84 TRACE-FIRST,
    // W18 ruling). An absent resource key threads undefined and the modal's
    // finiteness gate fails closed to zero spendable — the backstop's landing.
    const sorceryPointMax = playerStats.resources?.sorceryPoints?.max;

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
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No creatures available to select.`,
                automation: auto,
            },
        };
    }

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
            sorceryPointMax,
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

    // Check sorcery points availability
    const spPool = getRuntimeValue(playerName, 'sorceryPoints');
    // WHY the `|| 0` (ruling 2026-12-19 [1] rank 84 — STAYS): a truthy default
    // on a DERIVATION CHAIN (the malformed-sheet face: no resource max ⇒ the
    // spend is honestly unaffordable, "have 0"), NOT the NaN-gate corrupt-row
    // vector below (the finiteness gate is that — ruling-confirmed distinct).
    // Dropping it would thread undefined into spCurrent and misroute the sheet
    // defect into the corrupt-bucket refusal. FG rank 63 left it riding.
    const spMax = playerStats.resources?.sorceryPoints?.max || 0;
    const spCurrent = spPool != null ? Number(spPool) : spMax;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): a non-numeric sorceryPoints bucket coerces to NaN
    // through Number(), and `NaN < sp` is FALSE — the gate below would PASS and
    // the deduction would write NaN−sp into sorceryPoints. The default leg is
    // provably finite (|| 0), so non-finite can ONLY be a corrupt stored
    // bucket. Refuse loudly naming the defect (static copy — no corrupt value
    // in player-facing text), ZERO writes, no refusal-log row. Finiteness, not
    // typeof.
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
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: Not enough Sorcery Points. Need ${sp}, have ${spCurrent}.`,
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
        return infoPopup(featureName, `${featureName}: The last attack did not target you.`, auto);
    }

    const wardDice = getRuntimeValue(playerName, WARD_DICE_KEY) || [];
    const wardActive = getRuntimeValue(playerName, WARD_ACTIVE_KEY);

    if (!wardActive || wardDice.length === 0) {
        return infoPopup(featureName, `${featureName}: No ward active.`, auto);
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
