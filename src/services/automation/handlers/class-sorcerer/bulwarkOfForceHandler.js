import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

const BULWARK_KEY = 'bulwarkOfForceActive';
const BULWARK_TARGETS_KEY = 'bulwarkOfForceTargets';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check if bulwark is already active
    const isActive = getRuntimeValue(playerName, BULWARK_KEY, campaignName);
    if (isActive) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} is already active.`,
                automation: auto,
            },
        };
    }

    // Class A (no-fallback law) + family direct-row shape: the pre-fix `|| 0` tail laundered
    // a corrupt/missing Intelligence row into a fabricated maxTargets of 1. The action firing
    // IS the feature's presence proof (Bulwark of Force — "Int modifier max", 2024 Steel Soul
    // 15), so a non-finite here can ONLY be a corrupt row. Validate-first: non-finite → loud
    // console.error + honest refusal popup, ZERO writes (no modal). Rules-true 0/negative INT
    // is finite and rides the Math.max(1, …) floor unchanged.
    const intMod = Number(playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus);
    if (!Number.isFinite(intMod)) {
        console.error(`[bulwarkOfForce] Intelligence modifier is missing or corrupt on player "${playerName}" — refusing to open the target picker with a fabricated maxTargets. Action refused.`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a valid Intelligence modifier — the character row is corrupt. Action refused.`,
                automation: auto,
            },
        };
    }
    const maxTargets = Math.max(1, intMod);

    // Gather creature targets from combat context (exclude self)
    const combatSummary = await getCombatContext(campaignName);
    const creatureTargets = combatSummary?.creatures
        ? combatSummary.creatures
            .filter(c => c.name !== playerName)
            .map(c => ({ name: c.name }))
        : [];

    return {
        type: 'modal',
        modalName: 'bulwarkOfForceTarget',
        payload: {
            action,
            playerStats,
            campaignName,
            creatureTargets,
            maxTargets,
        },
    };
}

export async function activateBulwarkOfForce(action, playerStats, campaignName, targetNames) {
    const playerName = playerStats.name;
    const auto = action.automation;
    // Class A (no-fallback law) + family direct-row shape (write-leg twin of the handle()
    // picker guard): a corrupt/missing Intelligence row would launder into a fabricated
    // maxTargets clamp on the written bulwarkOfForceTargets list (a resolving game-state
    // write). Refuse loudly BEFORE any write — zero setRuntimeValue/addExpiration/addEntry.
    // Rules-true 0/negative INT is finite and rides the Math.max(1, …) floor unchanged.
    const intMod = Number(playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus);
    if (!Number.isFinite(intMod)) {
        console.error(`[bulwarkOfForce] Intelligence modifier is missing or corrupt on player "${playerName}" — refusing to activate with a fabricated maxTargets. No writes.`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} requires a valid Intelligence modifier — the character row is corrupt. Activation refused.`,
                automation: auto,
            },
        };
    }
    const maxTargets = Math.max(1, intMod);

    // Clamp targets to max allowed
    const finalTargets = (targetNames || []).slice(0, maxTargets);

    // Activate the bulwark
    await setRuntimeValue(playerName, BULWARK_KEY, true, campaignName);
    await setRuntimeValue(playerName, BULWARK_TARGETS_KEY, finalTargets, campaignName);

    // Set up expiration for start of next turn
    addExpiration({ attackerName: playerName, targetName: playerName, effects: [
        { type: 'remove_bulwark_of_force' }
    ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

    // Log the ability use
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Bulwark of Force, granting Half Cover to ${finalTargets.join(', ') || 'no one'}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[bulwarkOfForce] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            description: `${action.name} activated! Granting Half Cover to ${finalTargets.length} target(s) (${finalTargets.join(', ') || 'none'}).`,
            automation: auto,
        },
    };
}
