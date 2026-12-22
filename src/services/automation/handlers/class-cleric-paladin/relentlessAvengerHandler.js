import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerName) : null;
    const targetName = target?.name || null;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} — <i>No target selected — effect noted for manual application.</i>`,
                automation: auto,
            },
        };
    }

    // Class-D log honesty (#925 canon, #1017): the use row is stamped only once
    // the handler commits to the effect — the no-target path above logs nothing
    // (the sentinelGuardianHandler mirror).
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${action.name} used against ${targetName}`,
    }).catch((e) => { console.error("[relentlessAvengerHandler:log-error]", e); });

    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffect = {
        target: targetName,
        source: action.name,
        option: 'Relentless Avenger',
        effect: 'speed_zero',
        value: null,
        duration: auto.duration || 'until_end_of_current_turn',
    };
    const updatedEffects = [...storedEffects, newEffect];
    writeTargetEffectsBucket(updatedEffects, campaignName);

    const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const speedZeroAlready = conditions.some(c => String(c).toLowerCase() === 'speed_zero');
    if (!speedZeroAlready) {
        setRuntimeValue(targetName, 'activeConditions', [...conditions, 'speed_zero'], campaignName);
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${targetName}'s Speed is reduced to 0 until end of current turn. You may move up to half your Speed as part of this Reaction.`,
            automation: auto,
        },
    };
}
