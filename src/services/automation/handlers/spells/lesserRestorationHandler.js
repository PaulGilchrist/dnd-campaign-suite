import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const ALLOWED_CONDITIONS = ['blinded', 'deafened', 'paralyzed', 'poisoned'];

function conditionMatches(c, targetCondition) {
    return (typeof c === 'string' ? c.toLowerCase() : '').trim() === (typeof targetCondition === 'string' ? targetCondition.toLowerCase() : '').trim();
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape):
// the validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Lesser Restoration rows (BOTH rulesets) author
// range 'Touch' on the lesser_restoration automation block, and every dispatch
// lane threads a proven range (the generic lane passes the disk block; the
// confirm lane's synth stamps the gate's row-sourced pending.range), so a block
// without one is corrupt: the retired `auto.range || 'Touch'` tail silently
// fabricated the range onto the picker. Owner adjudication lineage (#1092 S16,
// 2026-12-22): the row is the sole author — the handler must never author ANY
// range (a book-true default is still a fabrication; the corrupt-only face
// refuses).
function resolveLesserRestorationRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
// (applyLesserRestoration does NOT consume range — the condition-strip work is
// target/selection-owned — so the range face lives on handle()/the picker only.)
function refuseMissingLesserRestorationRange(action, playerStats, campaignName) {
    console.error('[lesserRestorationHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):', action.automation);
    logFeatureRefusal(campaignName, {
        featureName: action.name || 'Lesser Restoration',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the automation block's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || 'Lesser Restoration'} refused: the automation block's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker as a fabricated 'Touch'.
    const range = resolveLesserRestorationRange(auto);
    if (!range) return refuseMissingLesserRestorationRange(action, playerStats, campaignName);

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

    const creatureTargets = combatSummary.creatures
        .filter(c => c.name !== playerStats.name)
        .map(c => {
            const conditions = getRuntimeValue(c.name, 'activeConditions') || [];
            const applicableConditions = conditions.filter(cond =>
                ALLOWED_CONDITIONS.includes(typeof cond === 'string' ? cond.toLowerCase() : '')
            );
            return {
                name: c.name,
                hasApplicableConditions: applicableConditions.length > 0,
                conditions: applicableConditions,
            };
        });

    const selfConditions = getRuntimeValue(playerStats.name, 'activeConditions') || [];
    const selfApplicableConditions = selfConditions.filter(cond =>
        ALLOWED_CONDITIONS.includes(typeof cond === 'string' ? cond.toLowerCase() : '')
    );

    const allTargets = [
        { name: playerStats.name, hasApplicableConditions: selfApplicableConditions.length > 0, conditions: selfApplicableConditions, isSelf: true },
        ...creatureTargets,
    ];

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `Select a target and condition to remove.`,
            automation: auto,
            targets: allTargets,
            range,
        },
    };
}

export async function applyLesserRestoration(action, playerStats, campaignName, mapName, result) {
    if (!result || !result.targetName) {
        return null;
    }

    const targetName = result.targetName;
    const conditionToRemove = result.condition;

    if (!conditionToRemove) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName}: No condition selected.`,
            },
        };
    }

    const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const filtered = conditions.filter(c => !conditionMatches(String(c), conditionToRemove));

    if (filtered.length === conditions.length) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName}: No applicable condition found to remove.`,
            },
        };
    }

    setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${playerStats.name} cast ${action.name} on ${targetName}: Removed ${conditionToRemove} condition.`,
        targetName,
        timestamp: Date.now(),
    });

    addEntry(campaignName, {
        type: 'spell_effect',
        characterName: playerStats.name,
        spellName: action.name,
        targetName,
        effects: [`${conditionToRemove} condition removed`],
        timestamp: Date.now(),
    }).catch((e) => { console.error("[lesserRestoration] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName}: Removed ${conditionToRemove} condition.`,
        },
    };
}
