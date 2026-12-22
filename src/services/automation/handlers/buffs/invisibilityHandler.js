import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { applyInvisibilityToTargets } from './invisibilityShared.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const INVISIBILITY_BUFF_NAME = 'Invisibility';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// ('Up to 1 hour' 5e / 'Concentration, up to 1 hour' 2024), so a row without
// one is corrupt: the retired `spell.duration || 'Concentration, up to 1
// hour'` tail silently fabricated the duration into the picker popup and the
// shared-lane buff row + {600,'rest'} backstop clock.
function resolveInvisibilityDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal shared by handle() and
// applyInvisibility() (validate-first guard + loud console.error +
// logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingAidDuration twin). Returns the refusal popup for the caller.
function refuseMissingInvisibilityDuration(action, playerStats, campaignName) {
    console.error('[invisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: INVISIBILITY_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${INVISIBILITY_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Invisibility rows (BOTH rulesets) author range
// 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range), so a row without one is corrupt: the retired
// `spell.range || 'Touch'` tail silently fabricated the range onto the picker
// popup. Owner adjudication lineage (#1092 S16, 2026-12-22): the row is the
// sole author — the handler must never author ANY range (a book-true default
// is still a fabrication; the corrupt-only face refuses).
function resolveInvisibilityRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin. Returns the refusal popup for the
// caller. (applyInvisibility does NOT consume range — the shared-lane buff row
// carries no range field — so the range face lives on handle()/the picker only.)
function refuseMissingInvisibilityRange(action, playerStats, campaignName) {
    console.error('[invisibilityHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: INVISIBILITY_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${INVISIBILITY_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup or (via apply) the shared-lane buff row / backstop clock.
    const duration = resolveInvisibilityDuration(spell);
    if (!duration) return refuseMissingInvisibilityDuration(action, playerStats, campaignName);

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveInvisibilityRange(spell);
    if (!range) return refuseMissingInvisibilityRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'invisibility_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyInvisibility(action, playerStats, campaignName, _mapName, targetNames) {
    // Chooser-decline shape first (the family's apply* entry contract —
    // aidHandler twin): an empty/invalid target list is a silent null.
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    // Class A #1078: validate-first — the shared lane receives only the
    // proven duration (the #1062 idiom; zero writes on refusal).
    const duration = resolveInvisibilityDuration(action.spell || {});
    if (!duration) return refuseMissingInvisibilityDuration(action, playerStats, campaignName);

    return applyInvisibilityToTargets({
        action,
        playerStats,
        campaignName,
        targetNames,
        buffName: INVISIBILITY_BUFF_NAME,
        abilityName: 'Invisibility',
        invisKeyPrefix: '_activeInvisibility_',
        logPrefix: 'invisibility',
        duration,
    });
}

export function isInvisibilityActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === INVISIBILITY_BUFF_NAME && b.effect === 'invisible');
}
