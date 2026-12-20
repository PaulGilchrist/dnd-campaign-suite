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
    const storedCount = getRuntimeValue(playerName, freeCastCountKey, campaignName);
    const currentCount = Number(storedCount ?? usesMax);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 (c) defense-in-depth —
    // census lane 5; mistyWandererHandler readFreeCastCount FENCE W shape — the
    // SAME _Steps_of_the_Fey_freeCastCount bucket family): a corrupt stored
    // bucket coerces to NaN; this handler has NO zero gate (exhaustion is the
    // taunt modal's presentation — its hasUses blocks option selection), so the
    // NaN rode into the modal payload as newCount: a "NaN remaining" display
    // leak plus a live free-cast Skip leg over a corrupt counter (bounded: the
    // modal blocks selection so no decrement write lands). The default leg is
    // the evaluator-backed usesMax (NOT provably finite from this expression —
    // the FENCE W ruling), so the TWO-operand presence form applies: only a
    // PRESENT non-finite stored bucket is refused; an absent key keeps the
    // rules-true usesMax default. The guard sits BEFORE the combat context,
    // the save DC, and the ability_use log row: FAILS CLOSED with a
    // defect-naming popup, ZERO writes, no log row (a corrupt store is NOT an
    // exhaustion face). Finiteness, not typeof.
    if (storedCount != null && !Number.isFinite(currentCount)) {
        console.error(`[mistyEscapeHandler] Refusing ${featureName} — stored ${freeCastCountKey} is not a finite number:`, playerName, storedCount);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its stored ${freeCastCountKey} counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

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
