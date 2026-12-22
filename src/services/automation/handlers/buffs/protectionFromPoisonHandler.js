import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { logFeatureRefusal } from '../../common/refusalLog.js';
function conditionMatches(c, targetCondition) {
    return (typeof c === 'string' ? c.toLowerCase() : '').trim() === (typeof targetCondition === 'string' ? targetCondition.toLowerCase() : '').trim();
}

const SPELL_NAME = 'Protection from Poison';
const EFFECT_KEY = 'protection_from_poison';

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Protection from Poison rows
// (BOTH rulesets) author '1 hour' on the protection_from_poison automation,
// and the PRIMARY gate+confirm picker lane (useCustomHandlers
// handleProtectionFromPoisonConfirm) now threads it onto the synthesized
// automation. The retired `|| '1 hour'` tail fabricating the duration onto
// the buff/te rows is DELETED.
function resolveProtectionFromPoisonDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingAidDuration twin). Returns the refusal popup for the caller.
function refuseMissingProtectionFromPoisonDuration(action, playerStats, campaignName) {
    console.error('[protectionFromPoisonHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):', action);
    logFeatureRefusal(campaignName, {
        featureName: action.name,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk rows (BOTH rulesets) author range 'Touch' on the
// protection_from_poison automation, and every dispatch lane threads a proven
// range, so a block without one is corrupt: the retired `auto.range || 'Touch'`
// tail silently fabricated the range onto the picker. Owner adjudication lineage
// (#1092 S16, 2026-12-22): the row is the sole author — the handler must never
// author ANY range (a book-true default is still a fabrication; the corrupt-only
// face refuses).
function resolveProtectionFromPoisonRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first guard
// + loud console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
// (applyProtectionFromPoison does NOT consume range — the buff/te rows carry no
// range field — so the range face lives on handle()/the picker only.)
function refuseMissingProtectionFromPoisonRange(action, playerStats, campaignName) {
    console.error('[protectionFromPoisonHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):', action.automation);
    logFeatureRefusal(campaignName, {
        featureName: action.name || SPELL_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the automation block's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || SPELL_NAME} refused: the automation block's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape):
    // validate-first — a corrupt/missing range refuses here (loud + refusal row
    // + popup, zero writes), never laundered onto the picker as a fabricated
    // 'Touch'. The disk Protection from Poison rows (BOTH rulesets) author
    // range 'Touch' on the protection_from_poison automation block, and every
    // dispatch lane threads a proven range (the generic lane passes the disk
    // block; the confirm lane's synth stamps the gate's row-sourced
    // pending.range), so a block without one is corrupt. Owner adjudication
    // lineage (#1092 S16, 2026-12-22): the row is the sole author — the handler
    // must never author ANY range (a book-true default is still a fabrication;
    // the corrupt-only face refuses). The retired `auto.range || 'Touch'` tail
    // is DELETED.
    const range = resolveProtectionFromPoisonRange(auto);
    if (!range) return refuseMissingProtectionFromPoisonRange(action, playerStats, campaignName);

    const combatSummary = getCombatSummary(campaignName);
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

    const casterName = playerStats.name;
    const allCreatureNames = combatSummary.creatures.map(c => c.name);
    if (!allCreatureNames.includes(casterName)) {
        allCreatureNames.unshift(casterName);
    }

    return {
        type: 'popup',
        payload: {
            type: 'protection_from_poison_target_selection',
            name: SPELL_NAME,
            creatureTargets: allCreatureNames,
            range,
            automation: auto,
        },
    };
}

export async function applyProtectionFromPoison(action, playerStats, campaignName, _mapName, result) {
    if (!result || !result.targetName) {
        return null;
    }

    const targetName = result.targetName;
    const casterName = playerStats.name;
    const auto = action.automation || {};
    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the retired '1 hour' never
    // launders onto the buff/te rows (the #1082 idiom).
    const duration = resolveProtectionFromPoisonDuration(auto);
    if (!duration) return refuseMissingProtectionFromPoisonDuration(action, playerStats, campaignName);

    // Remove Poisoned condition from target
    const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const filtered = conditions.filter(c => !conditionMatches(String(c), 'poisoned'));

    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    }

    // Add active buff with poison resistance
    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const existingBuff = activeBuffs.find(b => b.name === SPELL_NAME);

    const newBuff = {
        name: SPELL_NAME,
        effect: EFFECT_KEY,
        duration,
        sourceCharacter: casterName,
        resistanceTypes: ['Poison'],
        saveAdvantageTypes: ['poisoned'],
    };

    if (existingBuff) {
        const newBuffs = activeBuffs.filter(b => b.name !== SPELL_NAME);
        newBuffs.push(newBuff);
        setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
    } else {
        setRuntimeValue(targetName, 'activeBuffs', [...activeBuffs, newBuff], campaignName);
    }

    // Register target effect for badge rendering
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const existingFiltered = storedEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === EFFECT_KEY && te.source === casterName);
    });
    const newEffect = {
        target: targetName,
        effect: EFFECT_KEY,
        source: casterName,
        duration,
    };
    writeTargetEffectsBucket([...existingFiltered, newEffect], campaignName);

    // SP-095: no concentration registered — spell data says concentration:false
    // (RAW 2024 Protection from Poison does not require concentration).

    // Register expiration — 2026-11-29 OWNER-LAW lane-5 conversion (the
    // Infinity+creature-anchor hold is RETIRED here): disk spells.json (BOTH
    // rulesets) authors "1 hour" with concentration: false — an authored
    // duration, so the law's shape-(a) design-hold does not apply. FINITE count
    // at 1 round = 6 seconds ⇒ 1 hour → 600 rounds, carrying the sweep marker
    // DERIVED off the same count via the canonical sweepClassForRounds (lane D
    // 2026-11-29: 1 hour ⇒ 'rest' — a short rest or long rest drains it even
    // before the count matures; a new initiative roll NEVER does; AGENTS.md
    // Duration policy, expirationQueue SWEEP_CLASS_SEAMS.rest); whichever seam
    // hits first wins, never a wall clock.
    // A re-cast on the same target first retires the stale clock (animalShapes
    // purge idiom) so the old count can never mature onto the new ward early.
    const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
    const expList = Array.isArray(expirations) ? expirations : [];
    const staleRemoved = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === 'remove_active_buff' && ef.buffName === SPELL_NAME)));
    if (staleRemoved.length !== expList.length) {
        setRuntimeValue(casterName, 'pendingExpirations', staleRemoved, campaignName);
    }
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'remove_active_buff', buffName: SPELL_NAME },
        { type: 'remove_target_effect', effectKey: EFFECT_KEY, source: casterName },
    ], campaignName, rounds: 600, until: sweepClassForRounds(600) });

    // Log to campaign
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: SPELL_NAME,
        description: `${casterName} cast ${SPELL_NAME} on ${targetName}. Poisoned condition removed. Target has Advantage on saving throws vs Poisoned and Resistance to Poison damage. Duration 1 hour (600 rounds at 1 round = 6 seconds), no concentration. Expires at a short rest or a long rest — or when the 600-round count matures, whichever seam hits first.`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[protectionFromPoisonHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: SPELL_NAME,
            automationType: auto.type,
            description: `${SPELL_NAME} applied to ${targetName}. Poisoned condition removed. Target has Advantage on saving throws vs Poisoned and Resistance to Poison damage.`,
            automation: auto,
        },
    };
}

export function isProtectionFromPoisonActive(playerName, campaignName) {
    const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
    return activeBuffs.some(b => b.name === SPELL_NAME && b.effect === EFFECT_KEY);
}
