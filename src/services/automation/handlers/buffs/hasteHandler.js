import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { armBuffBackstopClock } from '../../common/buffBackstopClock.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const HASTE_BUFF_NAME = 'Haste';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// ('Up to 1 minute' 5e / 'Concentration, up to 1 minute' 2024), so a row
// without one is corrupt: the retired `spell.duration || 'Concentration, up
// to 1 minute'` tail silently fabricated the duration into the picker popup,
// the buff row and the {10,'combat'} backstop clock.
function resolveHasteDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal shared by handle() and applyHaste()
// (validate-first guard + loud console.error + logFeatureRefusal + popup, ZERO
// writes) — the #1062 idiom (refuseMissingAidDuration twin). Returns the
// refusal popup for the caller.
function refuseMissingHasteDuration(action, playerStats, campaignName) {
    console.error('[hasteHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: HASTE_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${HASTE_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2, spell-row
// shape): the validated range face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Haste rows (BOTH rulesets)
// author top-level range '30 feet', so a row without one is corrupt: the
// retired `spell.range || '30 feet'` tail silently fabricated the range onto
// the picker popup. Owner adjudication lineage (#1092 S16, 2026-12-22): the
// row is the sole author — the handler must never author ANY range (a
// book-true default is still a fabrication; the corrupt-only face refuses).
// (applyHaste does NOT consume range — the range face lives on handle()/the
// picker only.)
function resolveHasteRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
function refuseMissingHasteRange(action, playerStats, campaignName) {
    console.error('[hasteHandler] Spell row carries no range — refusing the picker with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: HASTE_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${HASTE_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup or (via apply) the buff row / backstop clock.
    const duration = resolveHasteDuration(spell);
    if (!duration) return refuseMissingHasteDuration(action, playerStats, campaignName);

    // Class A #1115 (S43): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated '30 feet'.
    const range = resolveHasteRange(spell);
    if (!range) return refuseMissingHasteRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'haste_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyHaste(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1078: validate-first — the fabricated duration never launders
    // into the buff row / backstop clock (the #1062 idiom; zero writes on
    // refusal).
    const duration = resolveHasteDuration(spell);
    if (!duration) return refuseMissingHasteDuration(action, playerStats, campaignName);

    const appliedTargets = [];
    const alreadyTargets = [];

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingHaste = buffs.some(b => b.name === HASTE_BUFF_NAME);
        if (existingHaste) {
            // Re-application to an already-hasted target has no effect per
            // the spell's effect (triage #15 re-application family, twin of
            // barkskinHandler): no save-advantage re-increment, no backstop
            // clock re-arm, no log row, and no "gained" count — the popup
            // states the honest no-effect instead.
            alreadyTargets.push(targetName);
            continue;
        }
        appliedTargets.push(targetName);

        buffs.push({
            name: HASTE_BUFF_NAME,
            effect: 'haste',
            duration,
            sourceCharacter: playerStats.name,
        });
        setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);

        const conditionEffects = getRuntimeValue(targetName, 'conditionEffects', campaignName) || {};
        const existingAdvantages = conditionEffects.saveAdvantageAbilities || [];
        const updatedAdvantages = existingAdvantages.includes('DEX') ? existingAdvantages : [...existingAdvantages, 'DEX'];
        const newConditionEffects = {
            ...conditionEffects,
            saveAdvantageCount: (conditionEffects.saveAdvantageCount || 0) + 1,
            saveAdvantageAbilities: updatedAdvantages,
        };
        setRuntimeValue(targetName, 'conditionEffects', newConditionEffects, campaignName);

        // G2 D1=B: the former designed-hold emitter is folded into the shared
        // buffBackstopClock emitter (single source of truth) — authored 1 minute
        // ⇒ {rounds:10, until:'combat'} backstop; concentration stays primary.
        armBuffBackstopClock({ attackerName: playerStats.name, targetName, buffName: HASTE_BUFF_NAME, durationText: duration, campaignName });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: 'Haste',
            description: `${playerStats.name} cast Haste on ${targetName}. Target's speed is doubled, gains +2 AC, and has advantage on DEX saving throws. Target gains an additional action each turn (Attack, Dash, Disengage, Hide, or Use Object). When the spell ends, the target loses this extra action.`,
        }).catch((e) => { console.error('[haste] Error logging:', e); });
    }

    const description = buildDescription(appliedTargets, alreadyTargets, action.name);

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}

// Family idiom (triage #15 re-application family, twin of barkskinHandler's
// buildDescription): the "gained" claim covers the FRESH targets only; each
// already-hasted target gets the honest no-effect sentence instead.
function buildDescription(applied, already, actionName) {
    const parts = [];
    if (applied.length > 0) {
        const targetsList = applied.length === 1 ? applied[0] : applied.join(', ');
        parts.push(applied.length === 1
            ? `${applied[0]} gained Haste from ${actionName}.`
            : `${applied.length} targets gained Haste from ${actionName}: ${targetsList}.`);
    }
    if (already.length > 0) {
        const alreadyList = already.length === 1 ? already[0] : already.join(', ');
        parts.push(`Haste has no effect on ${alreadyList} — ${already.length === 1 ? 'the target is' : 'the targets are'} already hasted.`);
    }
    return parts.join(' ');
}

export function isHasteActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === HASTE_BUFF_NAME && b.effect === 'haste');
}
