import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check Channel Divinity charges
    const classLevel = playerStats.class?.class_levels?.[(playerStats.level || 1) - 1];
    const maxCharges = classLevel?.channel_divinity || classLevel?.class_specific?.channel_divinity_charges || 2;
    const storedCharges = getRuntimeValue(playerName, 'channelDivinityCharges', campaignName);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    if (currentCharges <= 0) {
        // W13=A refusal row (popup kept): vow_of_enmity_refused, zero spend.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_channel_divinity_charges', why: 'no Channel Divinity charges remaining.' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: auto.type,
                description: 'No Channel Divinity charges remaining.',
                automation: auto,
            },
        };
    }

    // Get the current combat target
    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerName) : null;
    const targetName = target?.name || null;

    if (!targetName) {
        return {
            type: 'modal',
            modalName: 'vowOfEnmityTarget',
            payload: {
                action,
                playerStats,
                campaignName,
            },
        };
    }

    return activateVowOfEnmity(action, playerStats, campaignName, targetName, currentCharges);
}

export async function applyTargetChoice(action, playerStats, campaignName, chosenTargetName) {
    if (!chosenTargetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: action.automation.type,
                description: 'No target selected.',
                automation: action.automation,
            },
        };
    }
    const classLevel = playerStats.class?.class_levels?.[(playerStats.level || 1) - 1];
    const maxCharges = classLevel?.channel_divinity || classLevel?.class_specific?.channel_divinity_charges || 2;
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges', campaignName);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;
    return activateVowOfEnmity(action, playerStats, campaignName, chosenTargetName, currentCharges);
}

// Determine if this is a free reactivation (previous target at 0 HP or missing)
async function resolveVowReactivation(previousTarget, campaignName) {
    if (!previousTarget) return { isFree: false, costMessage: '' };
    const cs = await getCombatContext(campaignName);
    const prevCreature = cs?.creatures?.find(c => c.name === previousTarget);
    if (!prevCreature) {
        // Previous target not in combatSummary — missing
        return { isFree: true, costMessage: ' Previous target removed from combat — no Channel Divinity cost.' };
    }
    const prevHp = prevCreature.currentHp ?? prevCreature.hit_points?.current ?? 0;
    if (prevHp <= 0) {
        return { isFree: true, costMessage: ' Previous target defeated — no Channel Divinity cost.' };
    }
    return { isFree: false, costMessage: '' };
}

async function activateVowOfEnmity(action, playerStats, campaignName, targetName, currentCharges) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const previousTarget = getRuntimeValue(playerName, 'vowOfEnmityTarget', campaignName);

    const { isFree, costMessage: freeCostMessage } = await resolveVowReactivation(previousTarget, campaignName);
    let costMessage = freeCostMessage;

    let description;

    if (isFree) {
        // Free reactivation
        if (previousTarget && previousTarget !== targetName) {
            description = `${action.name} reactivated against ${targetName}. Transferred from ${previousTarget}.${costMessage}`;
        } else {
            description = `${action.name} reactivated against ${targetName}.${costMessage}`;
        }
    } else {
        // Costs 1 CD
        const newCharges = currentCharges - 1;
        await setRuntimeValue(playerName, 'channelDivinityCharges', newCharges, campaignName);
        costMessage = newCharges > 0 ? ` (${newCharges} Channel Divinity charge${newCharges !== 1 ? 's' : ''} remaining).` : ' (Channel Divinity depleted).';

        if (previousTarget && previousTarget !== targetName) {
            description = `${action.name} transferred from ${previousTarget} to ${targetName}.${costMessage}`;
        } else {
            description = `${action.name} activated against ${targetName}.${costMessage}`;
        }
    }

    // Store the vow target and cost flag
    await setRuntimeValue(playerName, 'vowOfEnmityTarget', targetName, campaignName);
    await setRuntimeValue(playerName, 'vowOfEnmityCostPaid', true, campaignName);

    // Add vow_of_enmity to target's activeBuffs (for contextBuilder and badge)
    const targetBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const newTargetBuffs = [...targetBuffs, {
        name: action.name,
        effect: 'vow_of_enmity',
        duration: auto.duration || '1_minute',
        source: playerName,
    }];
    await setRuntimeValue(targetName, 'activeBuffs', newTargetBuffs, campaignName);

    // Set up listener to clear vow when target drops to 0 HP
    setupVowTransferListener(playerName, targetName, campaignName);

    // Log to campaign log
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} against ${targetName}.${costMessage}`,
    }).catch((e) => { console.error('[vowOfEnmity] Error logging:', e); });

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

function setupVowTransferListener(playerName, targetName, campaignName) {
    const checkVowTarget = async () => {
        const cs = await getCombatContext(campaignName);
        if (!cs) return;
        const creature = cs.creatures?.find(c => c.name === targetName);
        if (creature) {
            const currentHp = creature.currentHp ?? creature.hit_points?.current ?? 0;
            if (currentHp <= 0) {
                // Target is at 0 HP - clear the vow from attacker and target
                await setRuntimeValue(playerName, 'vowOfEnmityTarget', null, campaignName);
                await setRuntimeValue(playerName, 'vowOfEnmityCostPaid', null, campaignName);
                // fix#354(b) site 3/4 (leg 1, attacker store): validate-first idiom
                // per invisibilityService.js:20-35 (fix#349(a): validation gates
                // precede every write, ZERO write on invalid) + fix#352 loud
                // console.error naming the data defect. Pre-fix the tolerant ternary
                // `Array.isArray(stored) ? stored : []` CLOBBERED a non-array store
                // with [] (fix#170 census / fix#337S stamp ledger :1817).
                const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
                if (!Array.isArray(stored)) {
                    console.error('[vowOfEnmity] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:', playerName, stored);
                } else {
                    const filtered = stored.filter(b => b.effect !== 'vow_of_enmity');
                    await setRuntimeValue(playerName, 'activeBuffs', filtered, campaignName);
                }

                // fix#354(b) site 4/4 (leg 2, target store): same idiom, guarded
                // independently — a corrupt attacker store never blocks a valid
                // target clear, and vice versa. Valid store -> filter+write verbatim.
                const targetBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName);
                if (!Array.isArray(targetBuffs)) {
                    console.error('[vowOfEnmity] Refusing vow_of_enmity activeBuffs rewrite — stored activeBuffs is not an array:', targetName, targetBuffs);
                } else {
                    const filteredTargetBuffs = targetBuffs.filter(b => b.effect !== 'vow_of_enmity');
                    await setRuntimeValue(targetName, 'activeBuffs', filteredTargetBuffs, campaignName);
                }
            }
        }
    };

    window.addEventListener('combat-summary-updated', checkVowTarget);
}
