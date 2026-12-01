import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const REGEN_NAME = 'Regenerate';
const REGEN_EFFECT_KEY = 'regenerate';

function isRegenerateSpell(spell) {
    return (spell.name || '') === REGEN_NAME;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    if (!isRegenerateSpell(spell)) {
        return null;
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No combat context found. Cannot apply Regenerate.',
            },
        };
    }

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'regenerate_target_selection',
            name: action.name,
            creatureTargets,
            range: spell.range || 'Touch',
            automation: action.automation || {},
        },
    };
}

function resolveInitialHealExpression(spell) {
    const slotLevel = spell.level || 7;
    const healAtSlotLevel = spell.heal_at_slot_level;
    if (!healAtSlotLevel) return '4d8 + 15';
    const expression = healAtSlotLevel[slotLevel] || healAtSlotLevel[Object.keys(healAtSlotLevel).map(Number).sort((a, b) => a - b).pop()];
    return expression || '4d8 + 15';
}

function stampRegenerateEffect(targetName, casterName, campaignName) {
    // Register target effect badge
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const effects = Array.isArray(targetEffects) ? [...targetEffects] : [];
    // Remove any existing regenerate effect on this target
    const filtered = effects.filter(te => !(te.target === targetName && te.effect === REGEN_EFFECT_KEY));
    filtered.push({
        target: targetName,
        effect: REGEN_EFFECT_KEY,
        source: casterName,
    });
    writeTargetEffectsBucket(filtered, campaignName);
}

function resolveRegenerateHealAmount(initialRoll) {
    if (typeof initialRoll === 'number' && initialRoll > 0) return initialRoll;
    console.error('[regenerate] Initial heal expression did not resolve to a positive number, defaulting to 33:', initialRoll);
    return 33;
}

// evaluateAutoExpression returns dice notation un-rolled; roll it for a
// numeric total + individual dice so the rolled result can be surfaced.
function rollInitialHeal(expression, playerStats) {
    const evaluated = evaluateAutoExpression(expression, playerStats);
    if (typeof evaluated === 'number') {
        return { total: resolveRegenerateHealAmount(evaluated), rolls: null };
    }
    const roll = rollExpression(String(evaluated));
    if (!roll || typeof roll.total !== 'number' || Number.isNaN(roll.total)) {
        return { total: resolveRegenerateHealAmount(null), rolls: null };
    }
    return { total: roll.total, rolls: roll.rolls };
}

// PC max HP truth is runtime/change-data `hitPoints` — combatSummary player
// entries are 1/1 placeholders (hpModifier.js canonical pattern); monsters
// carry real HP on the combatSummary entry.
function resolveRegenerateMaxHp({ creature, targetName, playerStats, campaignName }) {
    if (creature?.type === 'player') {
        return getRuntimeValue(targetName, 'hitPoints', campaignName) ?? creature?.maxHp ?? playerStats.hitPoints ?? 0;
    }
    return creature?.maxHp || playerStats.hitPoints || 0;
}

function resolveRegenerateHp({ combatSummary, targetName, playerStats, campaignName }) {
    const creature = combatSummary?.creatures?.find(c => c.name === targetName);
    const maxHp = resolveRegenerateMaxHp({ creature, targetName, playerStats, campaignName });
    const storedHp = getRuntimeValue(targetName, 'currentHitPoints', campaignName);
    const currentHp = storedHp != null && storedHp !== '' ? Number(storedHp) : (creature?.currentHp ?? maxHp);
    return { maxHp, currentHp };
}

export async function applyRegenerateEffect(action, playerStats, campaignName, mapName, targetName) {
    if (!targetName) {
        return null;
    }

    const casterName = playerStats.name;
    const spell = action.spell || {};

    // Calculate initial heal: 4d8 + 15
    const initialHealExpression = resolveInitialHealExpression(spell);

    const { total: healAmount, rolls: initialRolls } = rollInitialHeal(initialHealExpression, playerStats);

    // Get creature max HP / current HP
    const combatSummary = getCombatSummary(campaignName);
    const { maxHp, currentHp } = resolveRegenerateHp({ combatSummary, targetName, playerStats, campaignName });
    const actualHeal = Math.max(0, Math.min(healAmount, maxHp - currentHp));

    // Apply initial healing through the canonical heal path
    let applyResult = null;
    if (actualHeal > 0 && combatSummary) {
        applyResult = applyHealingToTarget(combatSummary, targetName, actualHeal, campaignName);
    }
    const appliedHeal = applyResult ? Math.max(0, applyResult.actualHeal) : actualHeal;
    const newHp = applyResult ? applyResult.newHp : Math.min(maxHp, currentHp + appliedHeal);

    // Log the initial heal (skip when nothing was restored — the popup carries the honest zero-heal message)
    if (appliedHeal > 0) {
        addEntry(campaignName, {
            type: 'hp_change',
            targetName,
            delta: appliedHeal,
            currentHp: newHp,
            maxHp,
            isHealing: true,
            sourceName: casterName,
            note: 'Regenerate',
            formula: initialHealExpression,
            rollTotal: healAmount,
            rolls: initialRolls || undefined,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[regenerate] Error logging heal:", e); });
    }

    // Set regenerateActive on target to trigger turn-start healing
    setRuntimeValue(targetName, 'regenerateActive', true, campaignName);

    stampRegenerateEffect(targetName, casterName, campaignName);

    // Log ability use
    const healText = appliedHeal > 0
        ? `Regained ${appliedHeal} HP (rolled ${initialHealExpression} = ${healAmount})`
        : `Already at full HP (rolled ${initialHealExpression} = ${healAmount}, no HP restored)`;
    const popupText = `Regenerate on ${targetName}: ${healText}. Target gains 1 HP per turn and is restored to full HP when the effect ends.`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: popupText,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[regenerate] Error logging ability use:", e); });

    // Log spell effect
    addEntry(campaignName, {
        type: 'spell_effect',
        characterName: casterName,
        spellName: action.name,
        targetName,
        effects: [`Initial heal: ${appliedHeal} HP (rolled ${initialHealExpression} = ${healAmount}), Ongoing: 1 HP/turn`],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[regenerate] Error logging spell effect:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: popupText,
        },
    };
}

export function isRegenerateActive(targetName, campaignName) {
    const stored = getRuntimeValue(targetName, 'regenerateActive', campaignName);
    return stored === true;
}
