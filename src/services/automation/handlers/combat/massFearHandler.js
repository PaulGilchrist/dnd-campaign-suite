import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const auto = action.automation || action;
    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerStats.name) : null;
    const targetName = target?.name || null;
    return resolveMassFear({
    campaignName,
    casterName: playerStats.name,
    primaryTargetName: targetName,
    option: auto,
    playerStats,
});
}

async function collectFearTargets(cs, casterName, primaryTargetName, primaryTarget, range) {
    const targets = [];
    for (const c of cs.creatures) {
        if (c.name === casterName) continue;
        if (c.name === primaryTargetName) { targets.push(c); continue; }
        if (!primaryTarget) { targets.push(c); continue; }
        const inRange = await isWithinRange(primaryTargetName, c.name, range);
        if (inRange) targets.push(c);
    }
    return targets;
}

function buildMassFearConfig(option, playerStats) {
    const auto = { ...option, saveDc: option.saveDc || 'ability', saveAbility: option.saveAbility || 'WIS' };
    const saveType = option.saveType || 'WIS';
    const dc = buildSaveDc(auto, playerStats);
    const range = parseInt((option.range || '10_ft').replace(/_ft$/, ''), 10);
    const condition = option.condition || 'frightened';
    const conditionLabel = condition.charAt(0).toUpperCase() + condition.slice(1);
    const abilityName = option.name || 'Mass Fear';
    return { saveType, dc, range, condition, conditionLabel, abilityName };
}

function applyFearCondition(campaignName, casterName, targetName, condition) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== condition.toLowerCase());
    setRuntimeValue(targetName, 'activeConditions', [...filtered, condition], campaignName);

    // LANE G1 (owner ruling D4=A 2026-11-29): 2024/classes.json:8932 Mass Fear
    // option authors "Frightened until start of next turn" — a SUB-MINUTE
    // duration ⇒ class 1: plain FINITE count, NO sweep marker
    // (sweepClassForRounds(2) ⇒ undefined; no sweep seam may drain it early).
    // rounds: 2 is the house 'until (the start of) the next turn' idiom
    // (saveProcessing.js:741/1083, weaponMasteryHandler.js:143 —
    // appliedRound+2 matures two round-seams later, the engine's nearest
    // boundary to the authored next-turn seam). The clock IS the clear
    // identity here: the pre-fix ghost call carried no rounds — an immortal
    // frightened hold no seam could drain.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition },
    ], campaignName, rounds: 2 });
}

export async function resolveMassFear({ campaignName, casterName, primaryTargetName, option, playerStats }) {
    const { saveType, dc, range, condition, conditionLabel, abilityName } = buildMassFearConfig(option, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: abilityName,
                description: 'No creatures in combat.',
            },
        };
    }

    const primaryTarget = cs.creatures.find(c => c.name === primaryTargetName);

    const targets = await collectFearTargets(cs, casterName, primaryTargetName, primaryTarget, range);

    if (targets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: abilityName,
                description: 'No targets in range.',
            },
        };
    }

    let affected = 0;
    let saved = 0;
    const affectedNames = [];

    for (const target of targets) {
        const targetName = target.name;

        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType,
            saveDc: dc,
            dcSuccess: 'none',
            condition: condition,
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName,
            description: `${casterName} uses Mass Fear! ${targetName} must make a ${saveType} save (DC ${dc}) or become ${conditionLabel}.`,
            promptId,
        }).catch((e) => { console.error('[massFear] Error:', e); });

        const saveResult = await promise;

        if (saveResult.success) {
            saved++;
        } else {
            affected++;
            affectedNames.push(targetName);

            applyFearCondition(campaignName, casterName, targetName, condition);
        }
    }

    const summary = affected > 0
        ? `${abilityName}: ${affected} creature(s) affected — ${affectedNames.join(', ')}. ${saved} creature(s) saved.`
        : `${abilityName}: No creatures affected. ${saved} creature(s) saved.`;

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName,
        description: summary,
    }).catch((e) => { console.error('[massFear] Error:', e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: abilityName,
            description: summary,
        },
    };
}
