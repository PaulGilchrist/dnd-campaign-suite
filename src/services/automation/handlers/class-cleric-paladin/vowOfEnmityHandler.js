import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// B5-13 no-fallback resolver (fixpass#1259): the retired `?? 2` default
// FABRICATED 2 Channel Divinity uses on any row that authors none — levels the
// book grants none (5e Paladin L1-2: Channel Divinity arrives at 3rd) received
// a fake grant. Absent authorship is a corrupt row, not a grant: loud
// console.error + honest refusal (max 0 → the exhaustion gate refuses with
// no_channel_divinity_charges, zero writes). Never fabricate.
function resolveMaxChannelDivinityCharges(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    const authoredCharges = classLevel?.channel_divinity ?? classLevel?.class_specific?.channel_divinity_charges;
    if (authoredCharges == null) {
        console.error('[vowOfEnmity] Refusing Channel Divinity max — class row authors no channel_divinity charges:', playerStats.name, playerStats.level);
        return 0;
    }
    return authoredCharges;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    // Check Channel Divinity charges
    const maxCharges = resolveMaxChannelDivinityCharges(playerStats);
    const storedCharges = getRuntimeValue(playerName, 'channelDivinityCharges', campaignName);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;

    // Validate-first guard (fixpass#18 NaN-GATE family idiom, revivificationHandler
    // run2#1831 precedent): a non-numeric channelDivinityCharges bucket coerces
    // to NaN through Number(), and `NaN <= 0` is FALSE — the gate below would
    // PASS and activateVowOfEnmity would write NaN into the runtime store.
    // Refuse loudly naming the defect, ZERO writes, no refusal-log row (a corrupt
    // store is NOT a W13=A exhaustion row). No `storedCharges != null` antecedent:
    // the default leg (authored charges, guarded to 0 when absent — fixpass#1259)
    // is provably finite, so non-finite can ONLY be a corrupt stored bucket — and
    // the single-operand test keeps this ratchet-capped handle() within the
    // complexity ceiling (#295 law). Finiteness, not typeof.
    if (!Number.isFinite(currentCharges)) {
        console.error('[vowOfEnmity] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerName, storedCharges);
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
    const maxCharges = resolveMaxChannelDivinityCharges(playerStats);
    const storedCharges = getRuntimeValue(playerStats.name, 'channelDivinityCharges', campaignName);
    const currentCharges = storedCharges != null ? Number(storedCharges) : maxCharges;
    // Validate-first guard (fixpass#18 NaN-GATE family idiom): the confirm lane
    // re-reads the store with NO exhaustion gate of its own — a corrupt bucket
    // would sail straight into activateVowOfEnmity's `currentCharges - 1` write.
    // Same idiom as the handle() gate above: loud console.error, the same
    // refusal popup, ZERO writes. Finite faces untouched — finiteness, not typeof.
    if (storedCharges != null && !Number.isFinite(currentCharges)) {
        console.error('[vowOfEnmity] Refusing Channel Divinity spend — stored channelDivinityCharges is not a finite number:', playerStats.name, storedCharges);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                automationType: action.automation.type,
                description: 'No Channel Divinity charges remaining.',
                automation: action.automation,
            },
        };
    }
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

// One transfer listener per attacker (module-scoped, page lifetime — NOT game
// state, so it stays out of the runtime store). A re-cast REPLACES the prior
// listener instead of stacking duplicates, and each listener removes itself
// once the vow has cleared — its job is done. Keyed by player name so two
// paladins holding concurrent vows each keep their own listener.
const vowTransferListeners = new Map();

// Detach a player's transfer listener. When `listener` is passed, only that
// exact listener is removed — a stale listener finishing its clear legs must
// never kill the listener a newer activation just installed.
function removeVowTransferListener(playerName, listener) {
    const current = vowTransferListeners.get(playerName);
    if (!current || (listener && current !== listener)) return;
    window.removeEventListener('combat-summary-updated', current);
    vowTransferListeners.delete(playerName);
}

function setupVowTransferListener(playerName, targetName, campaignName) {
    // Re-cast: detach this attacker's prior listener before subscribing the
    // new one — no stacking across activations.
    removeVowTransferListener(playerName);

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

                // The vow is cleared — this listener's job is done. Detach so
                // later summary updates (SSE lane) never re-run the clear legs.
                // Identity-guarded: a concurrent re-cast may have replaced it.
                removeVowTransferListener(playerName, checkVowTarget);
            }
        }
    };

    vowTransferListeners.set(playerName, checkVowTarget);
    window.addEventListener('combat-summary-updated', checkVowTarget);
}
