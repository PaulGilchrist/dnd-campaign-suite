import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';

const ALL_DAMAGES_EXCEPT_FORCE = [
    'acid', 'bludgeoning', 'cold', 'fire', 'lightning',
    'piercing', 'poison', 'slashing', 'thunder',
    'necrotic', 'psychic', 'radiant'
];

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const wasActive = activeBuffs.some(b => b.name === action.name);

    if (wasActive) {
        const newBuffs = activeBuffs.filter(b => b.name !== action.name);
        setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${playerName} ended ${action.name}.`,
        }).catch((e) => { console.error("[superiorDefenseHandler:log-error]", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} ended.`,
                automation: auto,
            },
        };
    }

    const cost = auto.cost || 3;
    const maxFocus = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level)?.focus_points || 0;
    const currentFocus = Number(getRuntimeValue(playerName, 'focusPoints', campaignName) ?? maxFocus);

    // Validate-first guard (fixpass⚠#480 twin-family census — CLASS C extension
    // of the healingHandler gateMonkHealCommit spend-chokepoint finiteness idiom,
    // the reactionDamageHandler consumeResourceCost / elementalBurstHandler #360
    // twin shape): a corrupt focus face reaches here non-finite — the stored
    // bucket via Number() (NaN) or a corrupt-TRUTHY class face via the `||`
    // ladder ('abc' → NaN) — and `NaN < cost` is FALSE: the insufficient gate
    // FAILS OPEN and the spend below would write NaN−cost into the focusPoints
    // bucket. Refuse loudly naming the defect, ZERO writes, no refusal-log row
    // (a corrupt store is NOT an exhaustion face — family law PP143). Finiteness,
    // not typeof.
    if (!Number.isFinite(currentFocus)) {
        console.error('[superiorDefenseHandler] Refusing Superior Defense — resolved focusPoints is not a finite number:', playerName, currentFocus);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `${action.name} could not be used — its focus counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

    if (currentFocus < cost) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: `Not enough Focus Points. ${action.name} requires ${cost} Focus Points.`,
                automation: auto,
            },
        };
    }

    await setRuntimeValue(playerName, 'focusPoints', currentFocus - cost, campaignName);

    const buff = {
        name: action.name,
        effect: 'damage_resistance',
        duration: auto.duration || '1_minute',
        resistanceTypes: ALL_DAMAGES_EXCEPT_FORCE,
    };

    const newBuffs = [...activeBuffs, buff];
    setRuntimeValue(playerName, 'activeBuffs', newBuffs, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated ${action.name}. Resistance to all damage except Force for 1 minute or until Incapacitated.`,
    }).catch((e) => { console.error("[superiorDefenseHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated. Resistance to all damage except Force for 1 minute or until Incapacitated. (${currentFocus - cost} Focus Points remaining)`,
            automation: auto,
        },
    };
}
