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

// fixpass#842 NaN-GATE TIER-2 FENCE S (lanes 12-14): the three
// tamedSurgeUses / featsOfChaosUses lanes share ONE normalize shape —
// null/undefined → 1 (the rules-true unset baseline), else Number(stored).
// The default leg is the literal 1 — provably finite — so a non-finite
// normalized value can ONLY be a corrupt stored bucket ('abc' → NaN), and
// `NaN <= 0` is FALSE: each lane's zero gate fails open and its spend writes
// NaN−1 (counter back to "full" = infinite uses). ONE canonical guard shape
// per file, extracted as this helper: the BARE !Number.isFinite check (no
// presence operand — the literal default leg makes the stored bucket the
// only possible source of non-finiteness). Corrupt face: loud console.error
// naming the defect, ZERO writes, honest refusal; NO refusal-log row
// (developer guard — a corrupt store is NOT an exhaustion face). Finiteness,
// not typeof. The null→1 unset leg is byte-identical to the old normalize
// (fresh-creature behavior unchanged). Returns null on the corrupt face.
function normalizeStoredUses(stored, usesKey, playerName, featureLabel) {
    if (stored === null || stored === undefined) return 1;
    const normalized = Number(stored);
    if (!Number.isFinite(normalized)) {
        console.error(`[wildMagicSurgeHandler] Refusing ${featureLabel} uses gate — stored ${usesKey} is not a finite number:`, playerName, stored);
        return null;
    }
    return normalized;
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
    const normalizedUses = normalizeStoredUses(currentUses, usesKey, playerName, 'Tamed Surge');

    // Corrupt stored bucket (fixpass#842 FENCE S lane 12): honest refusal,
    // zero writes, no no_uses_remaining row — the chooser never opens.
    if (normalizedUses === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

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
    const normalizedUses = normalizeStoredUses(currentUses, usesKey, playerName, 'Tamed Surge');

    // Corrupt stored bucket (fixpass#842 FENCE S lane 13): refuse — nothing
    // applied, nothing spent (the loud console.error already fired inside the
    // helper; zero writes, no row). Same null face as the zero-uses leg —
    // the caller (WildMagicSurgeModal) closes the chooser either way.
    if (normalizedUses === null) return null;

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
    const normalizedUses = normalizeStoredUses(currentUses, usesKey, playerName, 'Feats of Chaos');

    // Corrupt stored bucket (fixpass#842 FENCE S lane 14): honest refusal,
    // zero writes (no uses spend, no active flag), no no_uses_remaining row.
    if (normalizedUses === null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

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
    // Validate-first guard (fixpass#842 FENCE-S ADDENDUM, owner ruling
    // 2026-12-19 — surfaced by the fixpass#846 census): the consume leg's
    // canonical read keeps the `?? 0` unset leg byte-identical, but a CORRUPT
    // stored bucket ('abc' → NaN) used to fail the `> 0` spend guard closed on
    // the WRITE while the leg still cleared featsOfChaosActive and returned
    // consumed — the player lost the feature for free and the corrupt value
    // silently survived. FAIL CLOSED: loud console.error naming the defect,
    // ZERO writes (the corrupt bucket is LEFT in place — the guard idiom never
    // repairs), the active flag survives, and the return says nothing was
    // consumed. Finiteness, not typeof.
    const storedUses = getRuntimeValue(playerName, usesKey);
    const currentUses = Number(storedUses == null ? 0 : storedUses);
    if (!Number.isFinite(currentUses)) {
        console.error(`[wildMagicSurgeHandler] Refusing Feats of Chaos consume — stored ${usesKey} is not a finite number:`, playerName, storedUses);
        return { featsOfChaosConsumed: false };
    }

    if (currentUses > 0) {
        const newUses = currentUses - 1;
        await setRuntimeValue(playerName, usesKey, newUses, campaignName, true);
    }

    await setRuntimeValue(playerName, 'featsOfChaosActive', false, campaignName, true);

    return { featsOfChaosConsumed: true };
}
