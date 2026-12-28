import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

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

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2,
// OPTION-object shape): the validated range face (null = corrupt/missing —
// the caller refuses loudly, never fabricates). The 2024 Mass Fear option
// (the only authored row: 2024/classes.json Gloom Stalker → Stalker's Flurry
// → Mass Fear) authors range '10_ft', so an option without one is corrupt:
// the retired `option.range || '10_ft'` tail silently fabricated the 10-ft
// radius onto the fear-target collection. The ROW is the sole author (#1092
// S16 lineage — a book-true default is still a fabrication; the corrupt-only
// face refuses). Gated item 16 (2026-12-27) closes the latent NaN gap one
// step further: a fully non-numeric range string ('abc') is a valid string
// that parseInt'd to a NaN radius — the silent "No targets" fabrication.
// The guard returns the PARSED numeric radius (the builder consumes it
// directly), so a range that cannot parse refuses here with null instead.
function resolveMassFearRange(option) {
    const range = option?.range;
    if (typeof range !== 'string' || range.trim() === '') return null;
    const feet = parseInt(range.replace(/_ft$/, ''), 10);
    return Number.isNaN(feet) ? null : feet;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
function refuseMissingMassFearRange(option, playerStats, campaignName) {
    const abilityName = option?.name || 'Mass Fear';
    console.error('[massFearHandler] Option range missing or non-numeric — refusing with zero writes (never fabricate):', option);
    logFeatureRefusal(campaignName, {
        featureName: abilityName,
        characterName: playerStats?.name,
        reason: 'range_missing',
        why: "the option's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: abilityName,
            description: `${abilityName} refused: the option's range could not be resolved. Nothing spent.`,
        },
    };
}

function buildMassFearConfig(option, playerStats, rangeFeet) {
    // ?? not ||: an authored numeric saveDc: 0 must ride through to the
    // buildSaveDc below as 0 (savePrompt.js contract — #495 idiom).
    const auto = { ...option, saveDc: option.saveDc ?? 'ability', saveAbility: option.saveAbility || 'WIS' };
    const saveType = option.saveType || 'WIS';
    const dc = buildSaveDc(auto, playerStats);
    // Class A #1115 (S43) + gated item 16: rangeFeet is the validate-firsted
    // parsed radius — the caller (resolveMassFear) refuses a
    // corrupt/missing/non-numeric option.range BEFORE this builder runs, so
    // the retired `|| '10_ft'` fabrication tail AND the NaN radius are both
    // gone (no second parse can resurrect a corrupt range).
    const condition = option.condition || 'frightened';
    const conditionLabel = condition.charAt(0).toUpperCase() + condition.slice(1);
    const abilityName = option.name || 'Mass Fear';
    return { saveType, dc, range: rangeFeet, condition, conditionLabel, abilityName };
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

export async function resolveMassFear({ campaignName, casterName, primaryTargetName, option, playerStats, characters }) {
    // Class A #1115 (S43) + gated item 16: validate-first — a
    // corrupt/missing/non-numeric option range refuses here (loud + refusal
    // row + popup, zero writes), never laundered into the fear-target
    // collection as a fabricated '10_ft' radius or a NaN radius that would
    // silently answer "No targets in range".
    const rangeFeet = resolveMassFearRange(option);
    if (rangeFeet === null) return refuseMissingMassFearRange(option, playerStats, campaignName);

    const { saveType, dc, range, condition, conditionLabel, abilityName } = buildMassFearConfig(option, playerStats, rangeFeet);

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

        // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34 — S8/#1100):
        // the 2024 GENERAL condition-immunity rule (2024 PHB p.28) — a 2024
        // creature immune to a condition AUTOMATICALLY SUCCEEDS on effects
        // imposing it. Mass Fear's frightened application (the only authored
        // row: 2024/classes.json Gloom Stalker → Stalker's Flurry → Mass Fear,
        // condition: "frightened") is gated PER TARGET before any prompt or
        // write — all-or-nothing per #34(iv): no save prompt, no "uses Mass
        // Fear!" announcement, no activeConditions write, no expiration. The
        // #1037/#1040/#1064/#1073 idiom verbatim: the oracle reads the target
        // by name; the roster rides the threaded `characters` (the
        // attackRiderHandler mass_fear delegation forwards it — #1068's
        // dispatcher-face 5th param + #1064's modal-face 6th arg land here).
        // The auto-success counts as SAVED (the family's own claim: "...
        // automatically succeeds on the saving throw"), keeping the summary
        // shape byte-identical. A caller without a roster (the stalkersFlurry
        // pipeline face — its #34(i) pipeline-ctx threading is owner-scale
        // face (c)) degrades through the oracle's pinned roster-miss face:
        // consulted as undefined → NOT immune → the save lane proceeds.
        if (await isConditionImmune2024({ name: targetName }, characters, condition)) {
            addEntry(campaignName, {
                type: 'save_result',
                name: abilityName,
                characterName: casterName,
                targetName,
                saveDc: dc,
                saveType,
                success: true,
                description: `${targetName} automatically succeeds on the save against ${abilityName} (immune to the ${conditionLabel} condition).`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[massFear] Error:', e); });
            saved++;
            continue;
        }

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
