import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape):
// the validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Remove Curse rows (BOTH rulesets) author
// range 'Touch' on the remove_curse automation block, and every dispatch lane
// threads a proven range (the generic lane passes the disk block; the confirm
// lane's synth stamps the gate's row-sourced pending.range; the
// removeCurseService synth stamps the row's top-level range), so a block
// without one is corrupt: the retired `auto.range || 'Touch'` tail silently
// fabricated the range onto the picker. Owner adjudication lineage (#1092 S16,
// 2026-12-22): the row is the sole author — the handler must never author ANY
// range (a book-true default is still a fabrication; the corrupt-only face
// refuses).
function resolveRemoveCurseRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
// (applyRemoveCurse does NOT consume range — the curse-strip work is target-
// owned — so the range face lives on handle()/the picker only.)
function refuseMissingRemoveCurseRange(action, playerStats, campaignName) {
    console.error('[removeCurseHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):', action.automation);
    logFeatureRefusal(campaignName, {
        featureName: action.name || 'Remove Curse',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the automation block's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || 'Remove Curse'} refused: the automation block's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker as a fabricated 'Touch'.
    const range = resolveRemoveCurseRange(auto);
    if (!range) return refuseMissingRemoveCurseRange(action, playerStats, campaignName);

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

    const hasConditionCurse = (name) => {
        const conditions = getRuntimeValue(name, 'activeConditions') || [];
        return conditions.some(c => String(c).toLowerCase() === 'cursed');
    };

    const creatureTargets = combatSummary.creatures
        .filter(c => c.name !== playerStats.name)
        .map(c => {
            const activeBuffs = getRuntimeValue(c.name, 'activeBuffs') || [];
            const cursedBuffs = activeBuffs.filter(b => b.type === 'cursed' || b.cursed);
            const attunement = getRuntimeValue(c.name, 'attunement') || [];
            const hasCurse = cursedBuffs.length > 0 || attunement.length > 0 || hasConditionCurse(c.name);
            return {
                name: c.name,
                hasCurse: hasCurse,
                cursedBuffs: cursedBuffs,
                attunement: attunement,
            };
        });

    const selfBuffs = getRuntimeValue(playerStats.name, 'activeBuffs') || [];
    const selfCursedBuffs = selfBuffs.filter(b => b.type === 'cursed' || b.cursed);
    const selfAttunement = getRuntimeValue(playerStats.name, 'attunement') || [];
    const selfHasCurse = selfCursedBuffs.length > 0 || selfAttunement.length > 0 || hasConditionCurse(playerStats.name);

    const allTargets = [
        { name: playerStats.name, hasCurse: selfHasCurse, cursedBuffs: selfCursedBuffs, attunement: selfAttunement, isSelf: true },
        ...creatureTargets,
    ];

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `Select a target to remove curses from.`,
            automation: auto,
            targets: allTargets,
            range,
        },
    };
}

export async function applyRemoveCurse(action, playerStats, campaignName, mapName, result) {
    if (!result || !result.targetName) {
        return null;
    }

    const targetName = result.targetName;
    const removedItems = [];

    // Remove cursed buffs
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs') || [];
    const cursedBuffs = activeBuffs.filter(b => b.type === 'cursed' || b.cursed);
    if (cursedBuffs.length > 0) {
        const newBuffs = activeBuffs.filter(b => b.type !== 'cursed' && !b.cursed);
        setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
        removedItems.push(`Curse (removed ${cursedBuffs.length} cursed effect(s))`);

        for (const cursedBuff of cursedBuffs) {
            addEntry(campaignName, {
                type: 'buff',
                action: 'removed',
                characterName: targetName,
                buffName: cursedBuff.name || 'Curse',
                reason: 'Remove Curse',
                timestamp: Date.now(),
            }).catch((e) => { console.error("[removeCurse] Error:", e); });
        }
    }

    // Remove cursed condition (applied via GM EffectAdder)
    const activeConditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const hasCurseCondition = activeConditions.some(c => String(c).toLowerCase() === 'cursed');
    if (hasCurseCondition) {
        const filteredConditions = activeConditions.filter(c => String(c).toLowerCase() !== 'cursed');
        setRuntimeValue(targetName, 'activeConditions', filteredConditions, campaignName);

        const conditionMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
        if (conditionMeta.cursed) {
            const remainingMeta = { ...conditionMeta };
            delete remainingMeta.cursed;
            setRuntimeValue(targetName, 'activeConditionMeta', remainingMeta, campaignName);
        }

        removedItems.push('Cursed condition');
        addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: 'Cursed',
            reason: 'Remove Curse',
            timestamp: Date.now(),
        }).catch((e) => { console.error("[removeCurse] Error:", e); });
    }

    // Break attunement to cursed magic items
    const attunement = getRuntimeValue(targetName, 'attunement') || [];
    if (attunement.length > 0) {
        setRuntimeValue(targetName, 'attunement', [], campaignName);
        removedItems.push(`Attunement broken (removed ${attunement.length} attuned item(s))`);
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
        }).catch((e) => { console.error("[removeCurse] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: removedItems.length > 0
                ? `${targetName}: ${removedItems.join('; ')}`
                : `${targetName}: No curses or attunement found.`,
        },
    };
}
