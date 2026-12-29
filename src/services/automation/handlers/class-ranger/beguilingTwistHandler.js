import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { buildSaveDc } from '../../common/savePrompt.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';

const CHARMED_FRIGHTENED_CONDITIONS = ['charmed', 'frightened'];

// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds):
// Beguiling Twist's redirect-condition clock (owner-duration-law twin of
// postCastRiderHandler.riderDurationToExpiry, fix#31, and
// dragonWingsHandler.wingsDurationToExpiry, fix#24). Disk authors exactly
// '1_minute' (2024 classes.json reaction_save row) → the canonical FINITE
// minutes×10 count + until:'combat' sweep marker; a pure sub-minute
// 'N_rounds' stays a plain finite clock; an unparseable/missing authored
// duration is a producer data hole — LOUD, never a fabricated clock.
// The feature's confirm emission point (CharReactions.handleBeguilingTwistConfirm)
// calls this BEFORE creating the save listener or touching any state.
export function twistDurationToExpiry(duration) {
    const lower = String(duration || '').toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    console.error(`[beguilingTwist] Unparseable authored duration "${duration}" — refusing to arm a fabricated clock`);
    throw new Error(`beguilingTwistHandler: unparseable duration "${duration}" — expected N_rounds (finite) or a ≥1-minute combat-scoped duration`);
}

function normalizeName(name) {
    return String(name || '').trim().toLowerCase();
}

function findTriggeringSaveOrCondition(lastAttack) {
    if (!lastAttack) return null;

    // Check for GM manual condition event
    if (lastAttack.rollType === 'condition' && CHARMED_FRIGHTENED_CONDITIONS.includes(lastAttack.conditionKey)) {
        return {
            targetName: lastAttack.targetName,
            conditionKey: lastAttack.conditionKey,
            timestamp: lastAttack.timestamp,
        };
    }

    // Check for save event with saveConditions or saveType indicating condition
    if (lastAttack.rollType === 'save' && lastAttack.saveResult === 'success') {
        const saveConditions = lastAttack.saveConditions || [];
        const matchingCondition = saveConditions.find(c => CHARMED_FRIGHTENED_CONDITIONS.includes(c));
        if (matchingCondition) {
            return {
                targetName: lastAttack.targetName,
                conditionKey: matchingCondition,
                timestamp: lastAttack.timestamp,
            };
        }

        // saveType can be 'charmed' or 'frightened' for condition-based saves
        if (CHARMED_FRIGHTENED_CONDITIONS.includes(lastAttack.saveType)) {
            return {
                targetName: lastAttack.targetName,
                conditionKey: lastAttack.saveType,
                timestamp: lastAttack.timestamp,
            };
        }
    }

    return null;
}

// Class A #16 family (Class C extension, charter B4-1 — the resolveAttacks-
// VsAllyRangeFeet #1141 template: string discipline + the real rangeToFeet +
// positive-finite finiteness; Infinity 'sight' faces refuse). The ROW is the
// sole author: a missing/blank/non-string/unparseable/non-positive face is
// corrupt-only — null means the caller refuses loudly, never fabricates.
function resolveRangeFeet(auto) {
    const text = typeof auto?.range === 'string' && auto.range.trim() !== '' ? auto.range : null;
    if (text == null) return null;
    const feet = rangeToFeet(text);
    if (feet == null || !Number.isFinite(feet) || feet <= 0) return null;
    return feet;
}

export async function handle(action, playerStats, campaignName) {
    const auto = action.automation;
    const featureName = action.name || 'Beguiling Twist';

    // Class A #16 family (Class C extension, charter B4-1 — the direct sibling
    // of the retired conditionHandler `rangeToFeet(auto.range) || 60` tail):
    // the retired `rangeToFeet(auto?.range) || DEFAULT_RANGE_FT` tail
    // FABRICATED a 120-ft gate onto any corrupt row whose range is
    // absent/blank/unparseable/'self'/zero/non-positive — target filtering +
    // the modal's rangeFt would carry a made-up figure. Disk authors exactly
    // '120_ft' (2024/classes.json:8725 — the Fey Wanderer reaction_save row),
    // so 120 is that row's own authorship, not a universal default, and
    // absence is corrupt-only. Validate-first (the #16 template): loud
    // console.error + honest popup, ZERO writes, before the combat-context
    // read. LATENT does not defer. Class C W13-A alignment (owner ruling
    // 2026-12-29): a corrupt automation range is a developer data-hole —
    // refusalLog law W13-A keeps developer-only data-hole guards console-only;
    // the logFeatureRefusal row is retired with its 'range_missing' machine
    // token (the rule-blocked faces keep their rows).
    const rangeFt = resolveRangeFeet(auto);
    if (rangeFt == null) {
        console.error('[beguilingTwistHandler] Refusing ' + featureName + ' — automation block carries no usable range; corrupt row, zero writes (never fabricate):', auto);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} refused: the automation block carries no usable range. Nothing spent.`,
                automation: auto,
            },
        };
    }

    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `Cannot determine targets. ${featureName} requires combat data to identify potential targets.`,
                automation: auto,
            },
        };
    }

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const trigger = findTriggeringSaveOrCondition(lastAttack);
    if (!trigger) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `No recent save against Charmed or Frightened found. ${featureName} must be used shortly after a successful save against Charmed or Frightened.`,
                automation: auto,
            },
        };
    }

    const allCreatures = combatSummary.creatures || [];
    if (allCreatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `No creatures available to target with ${featureName}.`,
                automation: auto,
            },
        };
    }

    // CLA-034: data authors saveDc:"spell_save_dc" — resolve via the shared
    // spell_save_dc seam (Ranger = 8 + WIS + PB), never a hardcoded ability.
    const saveDc = buildSaveDc(auto, playerStats);

    // CLA-034: data authors target:"different_creature" — the creature that
    // made the triggering save is never a valid redirect target. The
    // validate-first-resolved data range (#16 family guard above) goes through
    // isWithinRange (gridless boards are lenient; advisory noted).
    const eligibleTargets = [];
    for (const creature of allCreatures) {
        if (normalizeName(creature.name) === normalizeName(trigger.targetName)) continue;
        if (!(await isWithinRange(playerStats.name, creature.name, rangeFt))) continue;
        eligibleTargets.push(creature);
    }

    if (eligibleTargets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} targets a DIFFERENT creature within ${rangeFt} feet — ${trigger.targetName} succeeded on that save and cannot be the target, and no other creature is eligible.`,
                automation: auto,
            },
        };
    }

    return {
        type: 'modal',
        modalName: 'beguilingTwist',
        payload: {
            targets: eligibleTargets,
            action,
            playerStats,
            campaignName,
            conditionKey: trigger.conditionKey,
            saveDc,
            featureName,
            rangeFt,
            triggeredBy: trigger.targetName,
        },
    };
}
