import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { applyTeleportTokenMove } from '../../../combat/teleportService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';

// No-fallback law (B5-13 family / charter Class A — A3b die-guard wave, the
// protectiveFieldHandler resolveValidatedPsionicDie template): validate-first
// gate on the resolver's die face. The resolver refuses a corrupt/missing
// energy_die_type with a non-numeric face (the token survives verbatim —
// getPsionicEnergyDieSize returns null, no pair emitted); rolling the face
// as-is rolls NaN into the distance (Math.floor(Math.random() * NaN) + 1),
// and a silent `|| 6` would fabricate a d6. A valid die is used as-is; a
// corrupt/missing/non-positive die is refused LOUDLY (the helper names holder
// + raw face) and returns null — the caller's refusal teleports nothing and
// spends nothing.
function resolveValidatedPsionicDie(resolvedDie, playerName) {
    const dieSize = Number(resolvedDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(dieSize) || dieSize <= 0) {
        console.error('[psychicTeleportationHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:', playerName, resolvedDie);
        return null;
    }
    return dieSize;
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const featureName = action.name || 'Psychic Teleportation';
    const usesKey = 'psionicEnergy';
    // Canonical resolver shape (A3 protectiveFieldHandler fixpass#583 /
    // guardedMindHandler CLA-027 canon): max via ?? so an explicit max:0 is
    // honored — `||` resurrected the 6 default over a genuine 0 pool.
    const defaultMax = playerStats._trackedResources?.[usesKey]?.max ?? 6;
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? defaultMax);

    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 1, the
    // autoRerollHandler:448-467 Psionic Energy twin — SINGLE-operand form per
    // the SESSION 29 wave-77 absent-stored ruling, digest #25 residual): a
    // corrupt stored bucket coerces to NaN through Number(), AND — the
    // divergent face the TIER-2 two-operand presence form missed (stored
    // absent → first operand FALSE) — an ABSENT stored bucket flows the corrupt
    // _trackedResources max into currentUses the same way. `NaN <= 0` is FALSE:
    // the zero gate below would PASS and the spend would write NaN−1 (counter
    // back to "full" = infinite uses). The guard validates the resolved
    // counter's finitude REGARDLESS of stored presence (the healingHandler:626
    // / reactionDamageHandler:181 fail-closed idiom). Refuse loudly naming the
    // defect, ZERO writes, no no_psionic_energy refusal row (developer guard —
    // a corrupt pool is NOT an exhaustion face). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[psychicTeleportationHandler] Refusing Psychic Teleportation spend — psionicEnergy is not a finite number (corrupt stored bucket or corrupt tracked max):', playerName, { storedUses, defaultMax });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its stored psionicEnergy counter is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }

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

    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave):
    // validate-first on the resolver's die face BEFORE the roll — a corrupt
    // face rolls NaN into the distance; the helper logged the defect loudly
    // and returns null. The refusal teleports nothing, spends nothing, and
    // logs no row (developer guard: corrupt data is not a feature face, so
    // no W13=A row), zero writes.
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    const psionicDieSize = resolveValidatedPsionicDie(resolvedDie, playerName);
    if (psionicDieSize == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its Psionic Energy die is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const dieRoll = Math.floor(Math.random() * psionicDieSize) + 1;
    const teleportDistance = dieRoll * 10;

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

    const description = `${featureName}: Expend 1 Psionic Energy to manifest a Psychic Blade, then throw it to an unoccupied space up to ${teleportDistance} feet away. Teleport to that space. Psionic Energy: ${currentUses - 1}/${defaultMax}.`;

    // L5-003 §8.1: when token-moving is enforced, the blade's target is the
    // selected combat target — teleport lands in the nearest legal unoccupied
    // space within the rolled distance. Off ⇒ moved:false, prose unchanged.
    const cs = getCombatSummary(campaignName);
    const anchor = getTargetFromAttacker(cs, playerName);
    const move = await applyTeleportTokenMove({
        campaignName,
        mapName: _mapName,
        creatureName: playerName,
        anchorName: anchor?.name || null,
        maxFeet: teleportDistance,
    });
    const finalDescription = move.moved
        ? `${description} Token moved (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}) — ${Math.round(move.distanceFeet)} ft.`
        : description;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: featureName,
        description: `${playerName} used ${featureName}: Teleported up to ${teleportDistance} feet (Rolled ${psionicDieSize} for ${dieRoll} × 10). Psionic Energy: ${currentUses - 1}/${defaultMax}.${move.moved ? ` Token moved (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}).` : ''}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[psychicTeleportation] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: finalDescription,
            automation: auto,
        },
    };
}
