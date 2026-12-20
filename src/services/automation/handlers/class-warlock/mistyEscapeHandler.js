import { addEntry } from '../../../ui/logService.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Misty Escape';

    // Check that the player has recently taken damage
    // Intentional non-attack reader — ungated per ruling 2026-12-19 :1119.
    // Feature text (2014 + 2024 classes.json): "When you take damage, you can use
    // your reaction…" / "cast Misty Step as a Reaction in response to taking
    // damage" — the trigger is DAMAGE taken (any source), not an attack roll, so
    // the #803 attack-only rollType gate does NOT apply to this lane.
    const attackResult = await findLastAttack(campaignName);
    const damageEvent = attackResult.attackEvent;
    if (!damageEvent || attackResult.targetName !== playerName || !attackResult.totalDamage) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `No recent damage taken. ${featureName} can only be used as a Reaction when you take damage.`,
                automation: auto,
            },
        };
    }

    // Read Steps of the Fey count for the modal
    const usesMax = evaluateAutoExpression(auto.uses_expression || 'CHA modifier_min_1', playerStats) || 1;
    const freeCastCountKey = '_Steps_of_the_Fey_freeCastCount';
    const currentCount = Number(getRuntimeValue(playerName, freeCastCountKey, campaignName) ?? usesMax);

    // Get combat context for eligible targets (creatures within 5 ft of the space you left/appear in)
    const cs = await getCombatContext(campaignName);
    const eligibleTargets = cs?.creatures?.filter(c => c.name !== playerName) || [];

    const saveDc = buildSaveDc(auto, playerStats);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName} — Reaction Misty Step cast. Choose Disappearing Step (Invisible) or Dreadful Step (2d10 Psychic damage) for nearby creatures.`,
    }).catch((e) => { console.error("[mistyEscapeHandler:log-error]", e); });

    return {
        type: 'modal',
        modalName: 'stepsOfTheFeyTaunt',
        payload: {
            mode: 'mistyEscape',
            title: 'Misty Step',
            targets: eligibleTargets,
            action,
            playerStats,
            campaignName,
            saveDc,
            featureName,
            newCount: currentCount,
            freeCastCountKey,
        },
    };
}
