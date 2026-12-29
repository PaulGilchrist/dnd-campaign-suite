import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { filterMeleeAttacks } from '../../../combat/filterMeleeAttacks.js';
import { findLastAttack, rollbackDamage } from '../../common/damageRollback.js';
import { infoPopup } from '../../common/infoPopup.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const USES_KEY = 'gloriousDefenseUses';

function buildOutcomeDescription({ featureName, targetName, attackerName, d20, bonus, ac, chaMod, newAc, hit, wouldHit }) {
    let description = `<b>${featureName}</b><br/>`;
    description += `Target: ${targetName}<br/>`;
    description += `Attacker: ${attackerName}<br/>`;
    description += `Original roll: d20(${d20}) + ${bonus} = ${d20 + bonus} vs AC ${ac != null ? ac : '—'} → <b>${hit ? 'HIT' : 'MISS'}</b><br/>`;
    description += `With CHA modifier (${chaMod}): d20(${d20}) + ${bonus} = ${d20 + bonus} vs AC ${newAc != null ? newAc : '—'} → <b>${wouldHit == null ? 'N/A' : wouldHit ? 'HIT' : 'MISS'}</b><br/>`;
    return description;
}

// ac is the resolved AC the popup displays (effectiveAc ?? targetAc) — the
// verdict must never evaluate a different AC than the display shows.
function computeChaAdjustedOutcome(attackEvent, ac, chaMod) {
    const { d20, bonus } = attackEvent;
    const newAc = ac != null ? ac + chaMod : null;
    const wouldHit = newAc != null ? (d20 + bonus >= newAc) : null;
    return { newAc, wouldHit };
}

// fixpass#842 NaN-GATE TIER-2 FENCE B lane 7 — the uses gate, ONE canonical
// shape per file, extracted as this helper (the complexity ceiling forces the
// file-local extraction; the fleet gateFallingReaction/gateBuffUses pattern).
// The hook twin useLoggedDiceRollSaves triggerGloriousDefenseCounterAttack
// guards this SAME key with the SAME max(1, CHA) derivation single-operand:
// the class-derived usesMax default leg is provably finite, so non-finite can
// ONLY be a corrupt stored bucket. A corrupt bucket coerces to NaN,
// `NaN <= 0` is FALSE — the zero gate would PASS and the spend would write
// NaN−1 (the PP130 root-cause shape). Both faces refuse BEFORE the attack
// lookup: the corrupt face loudly names the defect (console.error), ZERO
// writes, NO no_uses_remaining refusal row (developer guard — a corrupt store
// is NOT an exhaustion face). Finiteness, not typeof. Returns { refusal } on
// either face; { currentUses } on the finite face.
function gateGloriousDefenseUses({ playerName, featureName, campaignName, auto, usesMax }) {
    const storedUses = getRuntimeValue(playerName, USES_KEY, campaignName);
    const currentUses = Number(storedUses ?? usesMax);

    // Validate-first guard — see the helper header (corrupt face).
    if (!Number.isFinite(currentUses)) {
        console.error('[gloriousDefenseHandler] Refusing Glorious Defense — stored gloriousDefenseUses bucket is not a finite number:', playerName, storedUses);
        return { refusal: infoPopup(featureName, `${featureName} could not be used — its stored ${USES_KEY} counter is invalid. Nothing was spent.`, auto) };
    }

    if (currentUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges on a Long Rest).' });
        return { refusal: infoPopup(featureName, `${featureName} has no uses remaining. Recharges on a Long Rest.`, auto) };
    }

    return { currentUses };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Glorious Defense';

    // Check uses remaining
    // Class A (no-fallback law) + family direct-row shape: the `|| 0` tail launders a
    // corrupt/missing Charisma row into a fabricated 0 — chaBonus feeds BOTH the uses
    // gate's usesMax default leg AND the verdict-feeding chaMod (:92 →
    // computeChaAdjustedOutcome): a fabricated 0 flips the block verdict (max(1, 0) =
    // +1 AC) and fabricates the uses pool. The gate consumes chaBonus, so the guard
    // sits BEFORE it (validate-first). Non-finite → loud console.error + honest refusal
    // (the face's own infoPopup idiom — the use is refused, NOTHING is spent), zero
    // writes, NO no_uses_remaining refusal row (W13-A — a corrupt row is NOT an
    // exhaustion face). Rules-true 0/negative CHA is finite and rides the max(1, CHA)
    // floor unchanged (the still-hits + uses-default tests own those faces).
    const chaRow = playerStats.abilities?.find(a => a.name === 'Charisma');
    const chaBonus = Number(chaRow?.bonus);
    if (!Number.isFinite(chaBonus)) {
        console.error('[gloriousDefenseHandler] Refusing Glorious Defense — Charisma modifier is missing or corrupt:', playerName, playerStats.abilities);
        return infoPopup(featureName, `${featureName} could not be used — the character's Charisma modifier is invalid. Nothing was spent.`, auto);
    }
    const usesMax = Math.max(1, chaBonus);
    const usesGate = gateGloriousDefenseUses({ playerName, featureName, campaignName, auto, usesMax });
    if (usesGate.refusal) return usesGate.refusal;
    const currentUses = usesGate.currentUses;

    // Read the last attack to determine if it targeted this Paladin.
    // Q14 (owner ruling 2026-12-19): attack-records-only gate — the direct
    // findLastAttack read refuses non-attack stamps (save, spell-save, check, …)
    // and is fail-closed on a missing rollType (#689 canonical shape,
    // damageRollback.js findAttackRollAgainstTarget).
    const lastAttack = await findLastAttack(campaignName) || {};
    const attackEvent = lastAttack.attackEvent;

    if (!attackEvent || attackEvent.rollType !== 'attack') {
        return infoPopup(featureName, `${featureName}: No recent attack roll found. This reaction must be used in response to an attack.`, auto);
    }

    if (lastAttack.totalDamage <= 0) {
        return infoPopup(featureName, `${featureName}: The last attack dealt no damage.`, auto);
    }

    const targetName = lastAttack.targetName;
    const ac = attackEvent.effectiveAc ?? attackEvent.targetAc;
    const attackerName = lastAttack.attackerName || 'Unknown creature';
    const chaMod = Math.max(1, chaBonus);
    const { newAc, wouldHit } = computeChaAdjustedOutcome(attackEvent, ac, chaMod);

    // Calculate if the attack would still hit with the CHA bonus applied
    const originalHit = attackEvent.hit === true;

    let description = buildOutcomeDescription({ featureName, targetName, attackerName, d20: attackEvent.d20, bonus: attackEvent.bonus, ac, chaMod, newAc, hit: attackEvent.hit, wouldHit });

    if (originalHit && wouldHit === false) {
        return await blockAndCounterattack({ auto, playerStats, playerName, campaignName, featureName, targetName, attackerName, chaMod, currentUses, description });
    }

    return infoPopup(featureName, appendOutcomeNote(description, originalHit, wouldHit), auto);
}

function appendOutcomeNote(description, originalHit, wouldHit) {
    if (originalHit && wouldHit === true) {
        return `${description}<br/><i>The attack still hits despite your Glorious Defense.</i>`;
    }
    if (!originalHit) {
        return `${description}<br/><i>The attack already missed — Glorious Defense has no additional effect.</i>`;
    }
    return description;
}

async function blockAndCounterattack({ auto, playerStats, playerName, campaignName, featureName, targetName, attackerName, chaMod, currentUses, description }) {
    description += `<br/><i>The attack now misses due to your Glorious Defense!</i>`;
    const damageRolledBack = await rollbackDamage(attackerName, targetName, campaignName, featureName);
    if (damageRolledBack > 0) {
        description += `<br/>Damage negated: ${damageRolledBack} HP restored to ${targetName}.`;
    }

    // Decrement uses
    await setRuntimeValue(playerName, USES_KEY, currentUses - 1, campaignName);

    // Find the Paladin's main melee weapon for the counterattack
    const meleeAttacks = filterMeleeAttacks(playerStats.attacks);
    const attack = meleeAttacks.length > 0 ? meleeAttacks[0] : (playerStats.attacks || [])[0];

    if (!attack) {
        // ledger #21 Design I — the BLOCK committed (damage rolled back + uses
        // spent above); only the counterattack leg is missing, so this is still a
        // committed use → the resolution marker charges the reaction.
        // Class-D log honesty (#925 canon, #1017): the committed block gets the
        // SAME ability_use row class as the counterattack face — claiming exactly
        // what happened (block + negation + spend) and NOT the counterattack.
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${playerName} used ${featureName} to protect ${targetName} from ${attackerName} — the attack misses due to the CHA modifier (${chaMod}). ${damageRolledBack > 0 ? `${damageRolledBack} damage was negated.` : ''} No melee attack available for the counterattack.`,
            targetName: attackerName,
            timestamp: Date.now(),
        }).catch((e) => { console.error(`[${featureName}] Error:`, e); });
        return infoPopup(featureName, `${description}<br/><br/>No melee attack available for the counterattack.`, auto, { resolved: true });
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to protect ${targetName} from ${attackerName} — the attack misses due to the CHA modifier (${chaMod}) and ${playerName} makes a melee counterattack. ${damageRolledBack > 0 ? `${damageRolledBack} damage was negated.` : ''}`,
        targetName: attackerName,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${featureName}] Error:`, e); });

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName: attackerName,
            sourceName: featureName,
        },
    };
}

export function hasGloriousDefenseActive(playerStats) {
    const isPaladin = playerStats?.class?.name === 'Paladin';
    if (!isPaladin) return false;
    const subclassName = playerStats.class?.major?.name || playerStats.class?.subclass?.name;
    return subclassName === 'Oath of Glory';
}
