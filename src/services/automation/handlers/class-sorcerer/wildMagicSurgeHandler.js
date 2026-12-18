import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { checkOncePerTurn, markOncePerTurn } from '../../common/oncePerTurn.js';
import { rollD20, rollDie } from '../../../dice/diceRoller.js';

const SURGE_EFFECTS_KEY = 'wildMagicSurgeEffects';

async function getSurgeEffects(playerName, campaignName) {
    const effects = getRuntimeValue(playerName, SURGE_EFFECTS_KEY, campaignName);
    return Array.isArray(effects) ? effects : [];
}

async function setSurgeEffects(playerName, campaignName, effects) {
    await setRuntimeValue(playerName, SURGE_EFFECTS_KEY, effects, campaignName, true);
}

async function addSurgeEffect(playerName, campaignName, surgeEntry) {
    const effects = await getSurgeEffects(playerName, campaignName);
    const newEffects = [...effects, surgeEntry];
    await setSurgeEffects(playerName, campaignName, newEffects);
}

function hasDoubleRoll(playerName, playerStats, campaignName) {
    return getRuntimeValue(playerName, 'wildMagicDoubleRoll', campaignName) === true ||
        (playerStats.automation?.passives ?? []).some(p => p.type === 'auto_effect' && p.effect === 'wild_magic_double_roll');
}

function getSurgeTable(playerStats) {
    return playerStats.wildMagicSurgeTable || [];
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const isAutoSurge = !!auto?.autoSurge;

    if (!isAutoSurge) {
        const skip = await checkOncePerTurn(action.name, 'surgeUsedRound', playerName, campaignName);
        if (skip) {
            // W14(a) refusal row (fixpass#684): the once-per-turn SKIP lane is
            // reclassified from the ability_use row to the fleet <feature>_refused
            // idiom — the zero-uses refusal siblings below, with the fleet turn-latch
            // token 'already_used_this_turn' (dreadAmbush/hurlThroughHell/psionicStrike
            // twins). Nothing spent.
            logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'already_used_this_turn', why: 'already used this turn (once per turn).' });
            return skip;
        }
    }

    const activeEffects = await getSurgeEffects(playerName, campaignName);
    const hasRollOnTableEffect = activeEffects.some(e => e && e.effect && e.effect.includes('Roll on the surge table at the start of each turn'));

    // Canonical surge-trigger d20 lane (fix#169 recipe): nat-20 gate die
    // rolls through diceRoller so global dice-seeding and the GM overlay see it.
    const d20Roll = rollD20();

    // CLA-389: the d20 nat-20 gate precedes the Controlled Chaos branch —
    // previously the armed double-roll short-circuited BEFORE the gate, so
    // every slot cast opened the chooser. The chooser now opens only when a
    // surge-table roll actually occurs (nat 20, auto-surge, or the
    // roll-on-table rider); an armed double-roll stamp never survives a
    // gate miss.
    if (!isAutoSurge && !hasRollOnTableEffect && d20Roll !== 20) {
        if (getRuntimeValue(playerName, 'wildMagicDoubleRoll', campaignName) === true) {
            await setRuntimeValue(playerName, 'wildMagicDoubleRoll', false, campaignName, true);
        }
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: action.name,
            description: `${action.name}: Rolled ${d20Roll} on d20 (not a 20). No surge occurs.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[wildMagicSurge] Error logging roll:", e); });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name}: Rolled ${d20Roll} (not a 20). No surge occurs.`,
                automation: auto,
            },
        };
    }

    const doubleRoll = hasDoubleRoll(playerName, playerStats, campaignName);

    if (doubleRoll) {
        await setRuntimeValue(playerName, 'wildMagicDoubleRoll', false, campaignName, true);
        if (!isAutoSurge) {
            await markOncePerTurn(action.name, 'surgeUsedRound', playerStats, campaignName);
        }
        return {
            type: 'modal',
            modalName: 'wildMagicSurge',
            payload: {
                featureName: action.name,
            surgeTable: getSurgeTable(playerStats),
                campaignName,
                playerStats,
                mode: 'controlledChaos',
                // Same-file census (fix#169 lane): the d100 surge-table dice
                // join the canonical diceRoller scalar-die lane (rollDie) —
                // no rollExpression infra exists for wild magic to respect.
                roll1: rollDie(100),
                roll2: rollDie(100),
            },
        };
    }

    if (!isAutoSurge) {
        await markOncePerTurn(action.name, 'surgeUsedRound', playerStats, campaignName);
    }

    return {
        type: 'modal',
        modalName: 'wildMagicSurge',
        payload: {
            featureName: action.name,
            surgeTable: getSurgeTable(playerStats),
            campaignName,
            playerStats,
            mode: 'roll',
            // Same-file census (fix#169 lane): the d100 surge-table die joins
            // the canonical diceRoller scalar-die lane (rollDie).
            roll: rollDie(100),
        },
    };
}

export async function handleTamedSurge(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const usesKey = 'tamedSurgeUses';
    const currentUses = getRuntimeValue(playerName, usesKey);
    const normalizedUses = currentUses === null || currentUses === undefined ? 1 : Number(currentUses);

    if (normalizedUses <= 0) {
        // W13=G12c promotion (G11-a list): press-path zero-uses refusal was
        // popup-only; log before the popup (nothing spent).
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges after a Long Rest).' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining. Recharges after a Long Rest.`,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'wildMagicSurge',
        payload: {
            featureName: action.name,
            surgeTable: playerStats.wildMagicSurgeTable || [],
            campaignName,
            playerStats,
            mode: 'tamedSurge',
        },
    };
}

export async function onSurgeSelected(featureName, playerStats, campaignName, selectedRoll, surgeEntry) {
    const playerName = playerStats.name;
    // Fixed stamp (fixpass#175): the vacuous featureName ternary collapsed —
    // both branches were byte-identical { type: 'wild_magic_surge' } literals.
    const auto = { type: 'wild_magic_surge' };

    const existingEffects = await getSurgeEffects(playerName, campaignName);
    const alreadyApplied = existingEffects.some(e => e.roll === selectedRoll && e.effect === surgeEntry.effect);
    if (alreadyApplied) {
        return null;
    }

    const surgeEffect = {
        roll: selectedRoll,
        effect: surgeEntry.effect,
        duration: surgeEntry.duration || null,
        timestamp: Date.now(),
    };
    await addSurgeEffect(playerName, campaignName, surgeEffect);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} triggered Wild Magic Surge (${selectedRoll}): ${surgeEntry.effect}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[wildMagicSurge] Error logging surge:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: `<b>${featureName}: SURGE! (Rolled ${selectedRoll})</b><br/><br/>${surgeEntry.effect}`,
            automation: auto,
        },
    };
}

export async function onTamedSurgeSelected(action, playerStats, campaignName, selectedSurge) {
    const playerName = playerStats.name;
    const auto = action.automation || { type: 'wild_magic_tamed' };

    const usesKey = 'tamedSurgeUses';
    const currentUses = getRuntimeValue(playerName, usesKey);
    const normalizedUses = currentUses === null || currentUses === undefined ? 1 : Number(currentUses);

    if (normalizedUses <= 0) return null;

    const newUses = normalizedUses - 1;

    const surgeEffect = {
        roll: 'tamed',
        effect: selectedSurge.effect,
        duration: selectedSurge.duration || null,
        timestamp: Date.now(),
    };
    await addSurgeEffect(playerName, campaignName, surgeEffect);

    await setRuntimeValue(playerName, usesKey, newUses, campaignName, true);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used Tamed Surge to select: ${selectedSurge.effect.substring(0, 120)}...`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[wildMagicSurge] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `<b>${action.name}: Tamed Surge!</b><br/><br/>${selectedSurge.effect}`,
            automation: auto,
        },
    };
}

export async function handleFeatsOfChaos(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const usesKey = 'featsOfChaosUses';
    const currentUses = getRuntimeValue(playerName, usesKey);
    const normalizedUses = currentUses === null || currentUses === undefined ? 1 : Number(currentUses);
    if (normalizedUses <= 0) {
        // W13=A refusal row (fixpass#501): mirror handleTamedSurge's zero-uses
        // promotion above — log before the popup, nothing spent.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_uses_remaining', why: 'no uses remaining (recharges by casting a Sorcerer spell with a spell slot or finishing a Long Rest).' });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} has no uses remaining. Must cast Sorcerer spell with spell slot or finish Long Rest to recharge.`,
                automation: auto,
            },
        };
    }

    const newUses = normalizedUses - 1;
    await setRuntimeValue(playerName, usesKey, newUses, campaignName, true);
    await setRuntimeValue(playerName, 'featsOfChaosActive', true, campaignName, true);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} activated Feats of Chaos: Advantage on next D20 test.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[FeatsOfChaos] Error logging:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `<b>Advantage on next D20 test.</b><br/>Next Sorcerer spell cast with spell slot will trigger a Wild Magic Surge and recharge this feature.`,
            automation: auto,
        },
    };
}

export async function onFeatsOfChaosConsume(action, playerStats, campaignName) {
    const playerName = playerStats.name;
    const usesKey = 'featsOfChaosUses';
    const currentUses = Number(getRuntimeValue(playerName, usesKey) ?? 0);

    if (currentUses > 0) {
        const newUses = currentUses - 1;
        await setRuntimeValue(playerName, usesKey, newUses, campaignName, true);
    }

    await setRuntimeValue(playerName, 'featsOfChaosActive', false, campaignName, true);

    return { featsOfChaosConsumed: true };
}
