import { buildSaveDc } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { is2024 } from '../../../rules/rules-helpers.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';

async function applyPowerWordStun(targetName, action, campaignName, dc, targetCurrentHp) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'stunned');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'stunned'], campaignName);

    // Store condition metadata with DC and ability for recurring CON save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        stunned: {
            ...(existingMeta.stunned || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    // Update lastAttack for counterspell rollback
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['stunned'],
        appliedDamage: 0,
    });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Stunned',
        reason: action.name,
        note: `${targetName} is Stunned by ${action.name} (${targetCurrentHp} HP).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[powerWordStun] Error:", e); });

    return `${targetName} has ${targetCurrentHp} HP (150 or fewer). ${targetName} is Stunned.`;
}

async function applyPowerWordSpeedZero({ targetName, casterName, action, campaignName, targetCurrentHp }) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    setRuntimeValue(targetName, 'activeConditions', [...conditions, 'speed_zero'], campaignName);

    // Update lastAttack for counterspell rollback
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: 0,
        total: 0,
        conditions: ['speed_zero'],
        appliedDamage: 0,
    });

    // Set expiration: speed_zero ends at start of caster's next turn
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'speed_zero', condition: 'speed_zero' },
    ], campaignName, rounds: undefined, expireOnCreatureName: casterName });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Speed 0',
        reason: action.name,
        note: `${targetName} has Speed 0 from ${action.name} (${targetCurrentHp !== null ? targetCurrentHp + ' HP' : 'HP unknown'}). Ends at start of caster's next turn.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[powerWordStun] Error:", e); });

    return `${targetName} has ${targetCurrentHp !== null ? targetCurrentHp + ' HP' : 'unknown HP'} (more than 150). ${targetName}'s Speed is 0 until the start of your next turn.`;
}

// 5e: "Otherwise, the spell has no effect." — zero writes: no condition, no
// expiration, no ledger row (nothing applied → nothing to roll back). The
// pre-branch storeSpellLastAttack cast ledger stays: the spell WAS cast (slot
// spent, counterspellable); the honest log face is the ability_use cast row,
// mirroring the #1046 5e no-effect idiom.
function applyPowerWordNoEffect({ targetName, casterName, action, campaignName, targetCurrentHp }) {
    const hpLabel = targetCurrentHp !== null ? `${targetCurrentHp} HP (more than 150)` : 'unknown HP';
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${targetName} has ${hpLabel}. ${action.name} has no effect.`,
    }).catch((e) => { console.error("[powerWordStun] Error:", e); });

    return `${targetName} has ${hpLabel}. ${action.name} has no effect.`;
}

// The >150 band dispatcher, edition-split (BOOK > DATA > CODE — #1198,
// mirroring the #1046 fleshToStone success-path split + its extraction shape):
// 2024 → the Speed-0 anchor, 5e → "the spell has no effect". Extracted so
// handle keeps its original branch shape under the complexity ratchet.
async function applyPowerWordOver150({ targetName, casterName, action, campaignName, targetCurrentHp, speedZeroFace }) {
    if (speedZeroFace) {
        // 2024: "Otherwise, its Speed is 0 until the start of your next turn."
        return applyPowerWordSpeedZero({ targetName, casterName, action, campaignName, targetCurrentHp });
    }
    // 5e: "Otherwise, the spell has no effect." — see applyPowerWordNoEffect.
    return applyPowerWordNoEffect({ targetName, casterName, action, campaignName, targetCurrentHp });
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No creatures in combat. ${action.name} has no effect.`,
            },
        };
    }

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'CON',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No target selected. ${action.name} has no effect.`,
            },
        };
    }

    // Get target's current HP from combat context
    const targetCreature = cs.creatures.find(c => c.name === targetName);
    const targetCurrentHp = targetCreature?.currentHp ?? targetCreature?.hit_points?.current ?? null;

    // The >150 band is EDITION-SPLIT (BOOK > DATA > CODE — #1198, mirroring the
    // #1046 fleshToStone success-path split). 5e SRD 5.1: "If the target has
    // 150 hit points or fewer, it is stunned. Otherwise, the spell has no
    // effect." — the else band is NOTHING (Speed 0 does not exist in the 5e
    // text). 2024 SRD 5.2: "If the target has 150 Hit Points or fewer, it has
    // the Stunned condition. Otherwise, its Speed is 0 until the start of your
    // next turn." — the else band is the Speed-0 anchor. Both disk rows carry
    // both faces verbatim (public/data/spells.json / public/data/2024/spells.json);
    // the CODE diverged by applying the 2024 Speed-0 face to BOTH editions.
    // The ≤150 band is edition-identical (stun + end-of-turn CON repeat in both
    // texts) and stays ungated. The edition is the caster's rules field
    // (is2024, explicit-wins defaults '5e' — the spell row dispatches from the
    // caster's ruleset list, so the caster's edition IS the spell's edition).
    let description;

    if (targetCurrentHp !== null && targetCurrentHp <= 150) {
        // BOTH editions: "it is stunned" (5e) / "it has the Stunned condition" (2024)
        description = await applyPowerWordStun(targetName, action, campaignName, dc, targetCurrentHp);
    } else {
        // >150 band, edition-split by the caster's rules field (is2024,
        // explicit-wins defaults '5e'): 2024 → Speed 0, 5e → no effect.
        description = await applyPowerWordOver150({ targetName, casterName, action, campaignName, targetCurrentHp, speedZeroFace: is2024(playerStats) });
    }

    // B2-3 no-save-no-claim (#925 Class-D): NO save_result row — Power Word Stun
    // rolls no save at cast in EITHER edition (5e disk row: "it is stunned.
    // Otherwise, the spell has no effect"; 2024: "Stunned condition ... Speed is
    // 0"; both: the CON save is the END-OF-TURN repeat, carried by the
    // activeConditionMeta written in applyPowerWordStun). The honest rows: the
    // per-band condition-applied entry + the counterspell ledger (addTargetResult)
    // — the saveless-application precedent #898's 5e Otto's lane cites back
    // (ottosDanceHandler.js:300-302). The 5e no-effect band applies nothing, so
    // its honest row is the ability_use cast entry applyPowerWordNoEffect writes.

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: description,
        },
    };
}
