import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { applyInvisibilityToTargets } from './invisibilityShared.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

const GREATER_INVISIBILITY_BUFF_NAME = 'GreaterInvisibility';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// ('Up to 1 minute' 5e / 'Concentration, up to 1 minute' 2024), so a row
// without one is corrupt: the retired `spell.duration || 'Concentration, up
// to 1 minute'` tail silently fabricated the duration into the picker popup
// and the shared-lane buff row + {10,'combat'} backstop clock.
function resolveGreaterInvisibilityDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyGreaterInvisibility runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS greaterInvisibility spec), and handle()'s picker popup
// (greater_invisibility_target_selection) has ZERO JSX consumers — a dead-end
// reached only via the slot-charging trigger/pipeline route. The W13=A refusal
// row (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is
// TRUE only BEFORE a spend) would be a FALSE claim here. Loud console.error +
// honest popup carrying NO spend claim + ZERO writes (no buff row, no tracking
// key, no clock, no log) — the #1153 post-spend reference shape. Shared by
// handle() (the picker lane) + applyGreaterInvisibility() (the post-spend
// confirm lane); both call sites take the console-only shape (one row class →
// one shape).
function refuseMissingGreaterInvisibilityDuration(action) {
    console.error('[greaterInvisibilityHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `Greater Invisibility refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Greater Invisibility rows (BOTH rulesets) author
// range 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range), so a row without one is corrupt: the retired
// `spell.range || 'Touch'` tail silently fabricated the range onto the picker
// popup. Owner adjudication lineage (#1092 S16, 2026-12-22): the row is the
// sole author — the handler must never author ANY range (a book-true default
// is still a fabrication; the corrupt-only face refuses).
function resolveGreaterInvisibilityRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin. Returns the refusal popup for the
// caller. (applyGreaterInvisibility does NOT consume range — the shared-lane
// buff row carries no range field — so the range face lives on
// handle()/the picker only.)
function refuseMissingGreaterInvisibilityRange(action, playerStats, campaignName) {
    console.error('[greaterInvisibilityHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        // Popup-copy family literal (shared with refuseMissingGreaterInvisibilityDuration's
        // popup copy — S64 note, fixpass#1175: #1163 re-shaped that duration
        // guard to the POST-SPEND doctrine, so the two are no longer twins;
        // the GREATER_INVISIBILITY_BUFF_NAME constant is 'GreaterInvisibility'
        // without the space; the refusal copy + slug family use the spaced form).
        featureName: 'Greater Invisibility',
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `Greater Invisibility refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName, _characters) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // picker popup or (via apply) the shared-lane buff row / backstop clock.
    const duration = resolveGreaterInvisibilityDuration(spell);
    if (!duration) return refuseMissingGreaterInvisibilityDuration(action);

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveGreaterInvisibilityRange(spell);
    if (!range) return refuseMissingGreaterInvisibilityRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const allCreatures = combatSummary?.creatures || [];

    const creatureTargets = allCreatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'greater_invisibility_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyGreaterInvisibility(action, playerStats, campaignName, _mapName, targetNames) {
    // Chooser-decline shape first (the family's apply* entry contract —
    // aidHandler twin): an empty/invalid target list is a silent null.
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    // Class A #1078: validate-first — the shared lane receives only the
    // proven duration (the #1062 idiom; zero writes on refusal).
    const duration = resolveGreaterInvisibilityDuration(action.spell || {});
    if (!duration) return refuseMissingGreaterInvisibilityDuration(action);

    return applyInvisibilityToTargets({
        action,
        playerStats,
        campaignName,
        targetNames,
        buffName: GREATER_INVISIBILITY_BUFF_NAME,
        abilityName: 'Greater Invisibility',
        invisKeyPrefix: '_activeGreaterInvisibility_',
        logPrefix: 'greater-invisibility',
        duration,
    });
}

export function isGreaterInvisibilityActive(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    return activeBuffs.some(b => b.name === GREATER_INVISIBILITY_BUFF_NAME && b.effect === 'invisible');
}
