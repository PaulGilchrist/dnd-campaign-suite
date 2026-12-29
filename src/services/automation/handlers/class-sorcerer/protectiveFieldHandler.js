import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyHealingToTarget } from '../../../rules/combat/applyHealing.js';
import { findLastAttack } from '../../common/damageRollback.js';

// No-fallback law (B5-13 family / charter Class A — B6-8 follow-on #3):
// validate-first gate on the resolver's die face. The resolver refuses a
// corrupt/missing energy_die_type with a non-numeric face (the token
// survives verbatim); a silent `|| 6` here would fabricate a d6, and
// rolling the face as-is would roll NaN into the reduction. A valid die is
// used as-is; a corrupt/missing/non-positive die is refused LOUDLY (the
// helper names holder + raw face) and returns null — the caller's refusal
// spends nothing. (Helper extraction is behavior-preserving — complexity
// ratchet: the inline guard pushed handle over the ceiling and the baseline
// is never raised, the confirmPsychicWhispers precedent.)
function resolveValidatedPsionicDie(resolvedDie, playerName) {
    const dieSize = Number(resolvedDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(dieSize) || dieSize <= 0) {
        console.error('[protectiveFieldHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:', playerName, resolvedDie);
        return null;
    }
    return dieSize;
}

function rollProtectiveFieldDie(psionicDieSize) {
    const dieRoll = rollExpression(`1d${psionicDieSize}`);
    // No-fallback law (B5-13 family / charter Class A — A8 roll-tail wave):
    // validate-first on the roll RESULT. The die face is already validated
    // finite+positive (resolveValidatedPsionicDie), but a corrupt face that
    // passes that gate yet makes `1d<face>` unparseable (a non-integer die —
    // rollExpression's parse contract refuses it) returns null, and the old
    // `|| psionicDieSize` tail FABRICATED the die size as the roll value. A
    // null/invalid roll is refused loudly here (the error names the die +
    // the roll face) and returns null — the caller's refusal spends nothing.
    const dieValue = dieRoll?.total;
    if (!Number.isFinite(dieValue)) {
        console.error('[protectiveFieldHandler] psionic die roll returned no valid result — refusing to fabricate a roll value:', psionicDieSize, dieRoll);
        return null;
    }
    return { dieValue };
}

// No-fallback law (B5-13 family / charter Class A — modifier-laundering census,
// the resolveValidatedPsionicDie template): validate-first on the Intelligence
// modifier. The retired `|| 0` tail that used to sit inside
// rollProtectiveFieldDie LAUNDERED a missing/corrupt INT row to a finite 0,
// folding a fabricated +0 into the die+INT reduction that the caller's
// spend/heal/log rows write. DIRECT-ROW shape: Number()-normalize; non-finite
// → loud console.error (names holder + raw face) and return null — the
// caller's refusal spends nothing. (Helper extraction is behavior-preserving —
// complexity ratchet: the inline guard would push handle over the ceiling, the
// resolveValidatedPsionicDie precedent.) Rules-true 0/negative INT is finite
// and folds signed unchanged.
function resolveValidatedIntMod(playerStats) {
    const intRow = playerStats.abilities?.find(a => a.name === 'Intelligence');
    const intMod = Number(intRow?.bonus);
    if (!Number.isFinite(intMod)) {
        console.error('[protectiveFieldHandler] Intelligence bonus is missing or corrupt — refusing to fabricate a modifier:', playerStats.name, intRow?.bonus);
        return null;
    }
    return intMod;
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

// Behavior-preserving leg extraction (complexity-ratchet law — the A8
// roll-tail guard pushed handle over the ceiling and the baseline is never
// raised; the knockThrustTargetProne / confirmPsychicWhispers precedents):
// the defender-heal leg moved out VERBATIM — spend → heal → log rows. Both
// validate-first guards (corrupt die, corrupt roll) refuse BEFORE this leg
// runs, so a refused field never heals.
async function healDefenderIfNeeded(campaignName, defenderName, reduction) {
    if (defenderName && reduction > 0) {
        const combatSummary = await getCombatContext(campaignName);
        if (combatSummary) {
            applyHealingToTarget(combatSummary, defenderName, reduction, campaignName);
        }
    }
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
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = resolveUses(storedUses, defaultMax);

    // Validate-first guard (SESSION 29 wave-77 absent-stored ruling, digest
    // #25 residual): the CLA-027 resolveUses contract above re-arms an absent
    // bucket to max AS STORED — a corrupt _trackedResources max ('abc' survives
    // the `?? 6` leg) flows into currentUses RAW, `NaN/'abc' <= 0` is FALSE,
    // and the zero gate below would PASS into the NaN−1 spend. SINGLE-operand
    // finiteness check on the resolved counter (the healingHandler:626 idiom) —
    // the resolveUses self-heal contract is untouched for every finite-max
    // face. Refuse loudly naming the defect, ZERO writes, no no_psionic_energy
    // refusal row (developer guard — a corrupt pool is NOT an exhaustion
    // face). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error('[protectiveFieldHandler] Refusing Protective Field spend — psionicEnergy is not a finite number (corrupt stored bucket or corrupt tracked max):', playerName, { storedUses, defaultMax });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its Psionic Energy counter is invalid. Nothing was spent.`,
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

    // Intentional non-attack reader — ungated per ruling 2026-12-19 :1119.
    // Feature text (2024 classes.json): "Reaction to reduce damage by Psionic
    // Energy Die roll + Intelligence modifier" — the automation trigger is
    // 'any_damage' (damage from ANY source, not an attack roll). This read only
    // resolves defenderName (who the reduction heals), so the #803 attack-only
    // rollType gate does NOT apply to this lane.
    const attackResult = await findLastAttack(campaignName);
    const defenderName = attackResult?.attackEvent?.targetName || null;

    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    // No-fallback law (B5-13 family / charter Class A — B6-8 follow-on #3):
    // the resolver refuses a corrupt/missing energy_die_type with a
    // non-numeric face (the token survives verbatim — see
    // getPsionicEnergyDieSize). The validated die comes back null on a
    // corrupt face (the helper logged the defect loudly); the refusal here
    // rolls nothing, spends nothing, logs no row (developer guard: corrupt
    // data is not an exhaustion face, so no W13=A row), zero writes.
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
    const rolledDie = rollProtectiveFieldDie(psionicDieSize);
    // No-fallback law (B5-13 family / charter Class A — A8 roll-tail wave):
    // a null/invalid roll result refuses HERE — before the spend, the
    // healing, and every log row (the roll itself is a pure RNG call, zero
    // writes; developer guard: a corrupt roll is not an exhaustion face, so
    // no W13=A row). Mirrors the corrupt-die refusal above — same popup
    // idiom, defect-naming copy.
    if (rolledDie == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its Psionic Energy die roll could not be resolved. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const { dieValue } = rolledDie;
    // No-fallback law (B5-13 family / charter Class A — modifier-laundering
    // census): a missing/corrupt INT row refuses HERE — before the spend, the
    // healing, and every log row (developer guard: a corrupt character row is
    // not an exhaustion face, so no W13=A row). Mirrors the corrupt-die/roll
    // refusals above — same popup idiom, defect-naming copy.
    const intMod = resolveValidatedIntMod(playerStats);
    if (intMod == null) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its Intelligence modifier is invalid. Nothing was spent.`,
                automation: auto,
            },
        };
    }
    const reduction = dieValue + intMod;

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

    await healDefenderIfNeeded(campaignName, defenderName, reduction);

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
        resolved: true, // ledger #21 Design I — damage reduced + heal + Psionic Energy spent (committed use); charges the reaction
    };
}
