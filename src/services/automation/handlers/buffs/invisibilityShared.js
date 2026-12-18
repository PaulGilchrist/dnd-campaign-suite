import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock), SHARED
// lane: the clock is DERIVED per cast off the caller-threaded authored duration
// string (Invisibility 5e 'Up to 1 hour' / 2024 'Concentration, up to 1 hour' ⇒
// {rounds:600, until:'rest'}; Greater Invisibility 'Up to 1 minute' /
// 'Concentration, up to 1 minute' ⇒ {rounds:10, until:'combat'}) via the
// canonical parser clauseDurationClock — one emitter, both classes, no
// per-spell constant can cover the lane. Unparseable text is LOUD, arms NO
// clock (MA-1215 never-fabricate). DOCTRINE: BACKSTOP ONLY — CONCENTRATION
// remains the primary ender (clearPendingExpirations, concentrationService.js:289,
// untouched) and the attack/cast/roll-initiative early ender stays primary too;
// whichever seam/clock hits first ends it.
function invisibilityBackstopClock(durationText, logPrefix) {
    const clock = clauseDurationClock(durationText);
    if (!clock) {
        console.error(`[${logPrefix}] Unparseable authored duration "${durationText}" — no backstop clock armed (concentration/attack-cast enders remain)`);
    }
    return clock;
}

function applyInvisibilityToSingleTarget({ playerStats, campaignName, targetName, buffName, abilityName, invisKeyPrefix, duration, logPrefix }) {
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
    if (!buffs.some(b => b.name === buffName)) {
        buffs.push({
            name: buffName,
            effect: 'invisible',
            duration,
            sourceCharacter: playerStats.name,
        });
        setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
    }

    const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const condArray = Array.isArray(conditions) ? conditions : [];
    if (!condArray.some(c => String(c).toLowerCase() === 'invisible')) {
        setRuntimeValue(targetName, 'activeConditions', [...condArray, 'invisible'], campaignName);
    }

    setRuntimeValue('campaign', `${invisKeyPrefix}${targetName}`, playerStats.name, campaignName);

    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const invisEffect = {
        target: targetName,
        effect: 'invisible',
        source: playerStats.name,
        condition: 'invisible',
        duration: 'concentration',
    };
    writeTargetEffectsBucket([...targetEffects, invisEffect], campaignName);

    const invisClock = invisibilityBackstopClock(duration, logPrefix);
    addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_active_buff', buffName }
    ], campaignName, rounds: invisClock?.rounds, until: invisClock?.until });

    const isSelf = targetName === playerStats.name;
    // DATA-AUTHORITY gate: the attack-end clause is a regular-Invisibility
    // rule fact ONLY — both disk rows for Greater Invisibility (public/data/
    // spells.json, public/data/2024/spells.json) and the spell text end it on
    // spell cast / concentration loss, with NO attack-end clause. Gate on the
    // passed spell identity so the clause never lands in the greater lane.
    const attackEndClause = abilityName === 'Invisibility'
        ? ' Spell ends if target makes an attack roll, deals damage, casts a spell, or rolls initiative.'
        : '';
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName,
        description: `${playerStats.name} cast ${abilityName} on ${isSelf ? 'themself' : targetName}. Target gains the Invisible condition.${attackEndClause}`,
    }).catch((e) => { console.error(`[${logPrefix}] Error logging:`, e); });
}

// Shared apply logic for Invisibility / Greater Invisibility: stamps buff, condition,
// campaign key, target effect, expiration and log entry per target, then returns info popup.
export function applyInvisibilityToTargets({
    action, playerStats, campaignName, targetNames,
    buffName, abilityName, invisKeyPrefix, logPrefix, duration,
}) {
    if (!Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const targets = [];

    for (const targetName of targetNames) {
        applyInvisibilityToSingleTarget({ playerStats, campaignName, targetName, buffName, abilityName, invisKeyPrefix, logPrefix, duration });
        targets.push(targetName);
    }

    const targetsList = targets.length === 1 ? targets[0] : targets.join(', ');
    // Single-target popup names the true BENEFICIARY (the target — Shield of
    // Faith idiom), not the caster: on a single-ally cast the caster naming
    // themselves misattributed the gain. Self-cast is unchanged (target === caster).
    const description = targets.length === 1
        ? `${targetsList} gained ${abilityName} from ${action.name}.`
        : `${targets.length} targets gained ${abilityName} from ${action.name}: ${targetsList}.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}
