import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';


const LONGSTRIDER_BUFF_NAME = 'Longstrider';

function getLongstriderDuration(spell) {
    return spell.duration || '1 hour';
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    const rangeFt = rangeToFeet(spell.range || 'Touch');

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'longstrider_target_selection',
            name: action.name,
            creatureTargets,
            range: spell.range || 'Touch',
            rangeFt,
            duration: getLongstriderDuration(spell),
            attackerPos,
        },
    };
}

export async function applyLongstrider(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    const duration = getLongstriderDuration(spell);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingLongstrider = buffs.some(b => b.name === LONGSTRIDER_BUFF_NAME);
        if (!existingLongstrider) {
            buffs.push({
                name: LONGSTRIDER_BUFF_NAME,
                effect: 'speed_boost',
                speedBonus: 10,
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        // LANE G1 (owner ruling D4=A 2026-11-29 — Lane D census suspect
        // lands here): Longstrider authors '1 hour', concentration FALSE on
        // both disk rulesets ⇒ hour-scale ladder class: FINITE 600 rounds at
        // 1 round = 6 seconds + the class DERIVED via sweepClassForRounds
        // (600 ⇒ 'rest': a short or long rest sweeps the +10-ft buff early,
        // an initiative roll never does; or count maturity, whichever seam
        // hits first). The pre-fix ghost call (no rounds/no until) was an
        // immortal raw hold; the remove_active_buff drain leg is the exact
        // inverse of the activeBuffs push above.
        addExpiration({ attackerName: playerStats.name, targetName, effects: [
            { type: 'remove_active_buff', buffName: LONGSTRIDER_BUFF_NAME }
        ], campaignName, rounds: 600, until: sweepClassForRounds(600) });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: LONGSTRIDER_BUFF_NAME,
            description: `${playerStats.name} cast ${LONGSTRIDER_BUFF_NAME} on ${targetName}. Speed increased by 10 feet.`,
        }).catch((e) => { console.error("[longstriderHandler] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: targetNames.length === 1
                ? `${targetNames[0]} gained +10 feet speed from ${action.name}.`
                : `${targetNames.join(', ')} gained +10 feet speed from ${action.name}.`,
        },
    };
}
