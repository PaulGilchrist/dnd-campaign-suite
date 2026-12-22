import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

function conditionMatches(c, targetCondition) {
    return (typeof c === 'string' ? c.toLowerCase() : '').trim() === (typeof targetCondition === 'string' ? targetCondition.toLowerCase() : '').trim();
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape):
// the validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Greater Restoration rows (BOTH rulesets) author
// range 'Touch' on the greater_restoration automation block, and every dispatch
// lane threads a proven range (the generic lane passes the disk block; the
// confirm lane's synth stamps the gate's row-sourced pending.range), so a block
// without one is corrupt: the retired `auto.range || 'Touch'` tail silently
// fabricated the range onto the picker. Owner adjudication lineage (#1092 S16,
// 2026-12-22): the row is the sole author — the handler must never author ANY
// range (a book-true default is still a fabrication; the corrupt-only face
// refuses).
function resolveGreaterRestorationRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
// (applyGreaterRestoration does NOT consume range — the exhaustion/condition/
// curse-strip work is target/selection-owned — so the range face lives on
// handle()/the picker only.)
function refuseMissingGreaterRestorationRange(action, playerStats, campaignName) {
    console.error('[greaterRestorationHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):', action.automation);
    logFeatureRefusal(campaignName, {
        featureName: action.name || 'Greater Restoration',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the automation block's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || 'Greater Restoration'} refused: the automation block's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker as a fabricated 'Touch'.
    const range = resolveGreaterRestorationRange(auto);
    if (!range) return refuseMissingGreaterRestorationRange(action, playerStats, campaignName);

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

    const creatureTargets = combatSummary.creatures
        .filter(c => c.name !== playerStats.name)
        .map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'greater_restoration_selection',
            name: action.name,
            creatureTargets,
            range,
            automation: auto,
        },
    };
}

async function removeExhaustion(targetName, campaignName, removedItems) {
    const currentLevel = getRuntimeValue(targetName, 'exhaustionLevel') || 0;
    if (currentLevel <= 0) return;
    const newLevel = Math.max(0, currentLevel - 1);
    setRuntimeValue(targetName, 'exhaustionLevel', newLevel, campaignName);
    removedItems.push(`1 Exhaustion level (was ${currentLevel}, now ${newLevel})`);
}

async function removeConditionSelection(targetName, campaignName, removedItems, selection) {
    const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const filtered = conditions.filter(c => !conditionMatches(String(c), selection.condition));
    if (filtered.length === conditions.length) return;
    setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    removedItems.push(`${selection.condition} condition`);
}

async function removeCurse(targetName, campaignName, removedItems) {
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs') || [];
    const cursedBuffs = activeBuffs.filter(b => b.type === 'cursed' || b.cursed);
    if (cursedBuffs.length === 0) return;
    const newBuffs = activeBuffs.filter(b => b.type !== 'cursed' && !b.cursed);
    setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
    removedItems.push(`Curse (removed ${cursedBuffs.length} cursed effect(s))`);

    for (const cursedBuff of cursedBuffs) {
        addEntry(campaignName, {
            type: 'buff',
            action: 'removed',
            characterName: targetName,
            buffName: cursedBuff.name || 'Curse',
            reason: 'Greater Restoration',
            timestamp: Date.now(),
        }).catch((e) => { console.error("[greaterRestoration] Error:", e); });
    }
}

async function removeAbilityReduction(targetName, campaignName, removedItems) {
    const abilityReductions = getRuntimeValue(targetName, 'abilityReductions') || {};
    const reducedAbilities = Object.keys(abilityReductions);
    if (reducedAbilities.length === 0) return;
    const newReductions = {};
    for (const ability of reducedAbilities) {
        const removedReduction = abilityReductions[ability];
        setRuntimeValue(targetName, `${ability}_original`, removedReduction.original, campaignName);
        const currentVal = getRuntimeValue(targetName, ability);
        if (currentVal !== removedReduction.original) {
            setRuntimeValue(targetName, ability, removedReduction.original, campaignName);
        }
    }
    setRuntimeValue(targetName, 'abilityReductions', newReductions, campaignName);
    removedItems.push(`Ability score reduction(s) on ${reducedAbilities.join(', ')}`);
}

async function removeHpMaxReduction(targetName, campaignName, removedItems) {
    const hpMaxReduction = getRuntimeValue(targetName, 'hpMaxReduction') || 0;
    if (hpMaxReduction <= 0) return;
    const baseHp = getRuntimeValue(targetName, 'hitPoints') || 0;
    const currentHp = getRuntimeValue(targetName, 'currentHitPoints') || baseHp;
    const newBaseHp = baseHp + hpMaxReduction;
    setRuntimeValue(targetName, 'hitPoints', newBaseHp, campaignName);
    const newCurrentHp = Math.min(newBaseHp, currentHp + hpMaxReduction);
    setRuntimeValue(targetName, 'currentHitPoints', newCurrentHp, campaignName);
    setRuntimeValue(targetName, 'hpMaxReduction', 0, campaignName);
    removedItems.push(`Hit Point maximum reduction (-${hpMaxReduction} HP max restored)`);
}

const SELECTION_REMOVERS = {
    exhaustion: removeExhaustion,
    condition: removeConditionSelection,
    curse: removeCurse,
    ability_reduction: removeAbilityReduction,
    hp_max_reduction: removeHpMaxReduction,
};

export async function applyGreaterRestoration(action, playerStats, campaignName, mapName, result) {
    if (!result || !result.targetName) {
        return null;
    }

    const targetName = result.targetName;
    const selections = result.selections || [];
    const removedItems = [];

    for (const selection of selections) {
        const removeSelection = SELECTION_REMOVERS[selection.type];
        if (removeSelection) {
            await removeSelection(targetName, campaignName, removedItems, selection);
        }
    }

    if (removedItems.length > 0) {
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} cast ${action.name} on ${targetName}: ${removedItems.join('; ')}.`,
            targetName,
            timestamp: Date.now(),
        });

        addEntry(campaignName, {
            type: 'spell_effect',
            characterName: playerStats.name,
            spellName: action.name,
            targetName,
            effects: removedItems,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[greaterRestoration] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: removedItems.length > 0
                ? `${targetName}: ${removedItems.join('; ')}`
                : `${targetName}: No removable effects found.`,
        },
    };
}
