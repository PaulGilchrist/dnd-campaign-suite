import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { findLastAttack } from '../../common/damageRollback.js';

function rollProtectiveFieldDie(psionicDieSize, playerStats) {
    const dieRoll = rollExpression(`1d${psionicDieSize}`);
    const dieValue = dieRoll?.total || psionicDieSize;
    const intMod = playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus || 0;
    return { dieValue, intMod };
}

// CLA-027 pool contract (canon: guardedMindHandler resolveUses): stored
// null/absent = re-armed (fall back to max); a non-finite stored value
// self-heals to max — never a NaN write. Explicit numeric — including a
// genuine 0 — is honored.
function resolveUses(stored, maxUses) {
    if (stored == null) return maxUses;
    const numeric = Number(stored);
    return Number.isFinite(numeric) ? numeric : maxUses;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Protective Field';
    const usesKey = 'psionicEnergy';
    // Canonical resolver shape (guardedMindHandler CLA-027 canon): max via ??
    // so an explicit max:0 is honored (|| resurrected the default over a
    // genuine 0); the stored read routed through resolveUses' isFinite gate so
    // a non-finite stored value self-heals to max instead of writing NaN.
    const defaultMax = playerStats._trackedResources?.[usesKey]?.max ?? 6;
    const currentUses = resolveUses(getRuntimeValue(playerName, usesKey, campaignName), defaultMax);

    if (currentUses <= 0) {
        // W13=A refusal row (popup kept): 'no_psionic_energy' — the shared
        // Psionic Energy pool token (guardedMindHandler / confirmPsychicWhispers
        // precedent), not the per-feature no_uses_remaining. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName,
            characterName: playerName,
            reason: 'no_psionic_energy',
            why: 'no Psionic Energy remaining (recharges on a Short or Long Rest).',
        });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName}: No Psionic Energy remaining. Recharges on a Short or Long Rest.`,
                automation: auto,
            },
        };
    }

    // Intentional non-attack reader — ungated per ruling 2026-12-19 :1119.
    // Feature text (2024 classes.json): "Reaction to reduce damage by Psionic
    // Energy Die roll + Intelligence modifier" — the automation trigger is
    // 'any_damage' (damage from ANY source, not an attack roll). This read only
    // resolves defenderName (who the reduction heals), so the #803 attack-only
    // rollType gate does NOT apply to this lane.
    const attackResult = await findLastAttack(campaignName);
    const defenderName = attackResult?.attackEvent?.targetName || null;

    const psionicDieSize = evaluateAutoExpression('psionic_energy_die', playerStats);
    const { dieValue, intMod } = rollProtectiveFieldDie(psionicDieSize, playerStats);
    const reduction = dieValue + intMod;

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

    if (defenderName && reduction > 0) {
        const combatSummary = await getCombatContext(campaignName);
        if (combatSummary) {
            applyHealingToTarget(combatSummary, defenderName, reduction, campaignName);
        }
    }

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} to reduce damage by ${reduction} (Rolled ${psionicDieSize} for ${dieValue} + INT ${intMod}).${defenderName ? ` Damage reduced to ${defenderName}.` : ''}`,
    }).catch((e) => { console.error("[protectiveFieldHandler:log-error]", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            automationType: auto.type,
            description: `${featureName}: Reduce damage by <strong>${reduction}</strong> (Rolled ${psionicDieSize} for ${dieValue} + INT ${intMod}). Psionic Energy: ${currentUses - 1}/${defaultMax}.${defenderName ? ` Damage to ${defenderName} reduced.` : ''}`,
            automation: auto,
        },
    };
}
