import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

/**
 * LANE GZ (GX4=C owner ruling 2026-11-30) — True Seeing engine lane.
 *
 * DISK AUTHORITY (quoted, both rulesets):
 *   5e   spells.json "True Seeing": duration "1 hour", concentration FALSE,
 *        range "Touch", level 6, divination — "the creature has truesight,
 *        notices secret doors hidden by magic, and can see into the Ethereal
 *        Plane, all out to a range of 120 feet."
 *   2024 spells.json "True Seeing": duration "1 hour", concentration FALSE,
 *        range "Touch" — "the willing creature you touch has Truesight with a
 *        range of 120 feet."
 *
 * LANE SHAPE (strongest existing hour-scale buff pattern = Lane G1
 * longstriderHandler, verified 2026-11-30): picker gate (spellGates
 * gateTrueSeeing) → confirm runner (useSimpleSpellHandlers SIMPLE_SPECS) →
 * applyTrueSeeing writes the activeBuffs row + ONE ladder clock; the
 * noDamage trigger chain leg (triggerSpells handleTrueSeeing) dispatches
 * handle(), which returns the same target-selection popup shape as the
 * Longstrider twin.
 *
 * DURATION LAW (AGENTS.md ladder, restated 2026-11-29): authored '1 hour' ⇒
 * FINITE 600 rounds at 1 round = 6 seconds, sweep class DERIVED via the
 * canonical parser clauseDurationClock (600 ⇒ 'rest': a short OR long
 * rest sweeps the truesight early, a new initiative roll never does; count
 * maturity or sweep, whichever seam hits first). Unparseable duration text is
 * LOUD and arms NO clock (MA-1215: never fabricate); the generic short-rest
 * activeBuffs wipe (restRules-shortRest.js applyShortRestBuffClears keeps
 * only Mage Armor/shape_shift) and the long-rest full wipe remain the seam
 * enders regardless.
 *
 * ENGINE HOOKS: the truesight benefit rides the SAME verified see-invisible
 * seams as the See Invisibility buff lane (charSummaryCalc seeInvisibilityActive
 * + handlePlayerSaveDamage), extended to accept effect 'true_seeing' —
 * truesight subsumes see-invisibility per the quoted text. Illusion-piercing
 * and Ethereal-plane sight have NO engine representation today (nothing to
 * hook — same surface the See Invisibility lane leaves GM-adjudicated); the
 * 120-ft range is stamped as seeInvisibleRange on the buff row.
 */

const TRUE_SEEING_BUFF_NAME = 'True Seeing';
const TRUE_SEEING_EFFECT = 'true_seeing';
// Disk text: "all out to a range of 120 feet" (5e) / "Truesight with a range
// of 120 feet" (2024).
const TRUESIGHT_RANGE_FT = 120;
// W11=A canonical post-migration duration token (badge formatter renders the
// time-words; the disk prose byte '1 hour' keeps flowing into log copy).
const TRUE_SEEING_DURATION_TOKEN = '1_hour';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets, quoted above)
// author duration '1 hour', so a row without one is corrupt: the retired
// `spell.duration || '1 hour'` tail silently fabricated the duration into the
// picker popup, the {600,'rest'} clock derivation and the log copy. NOTE:
// this guard refuses ONLY missing/blank/non-string durations — an authored
// but UNPARSEABLE duration keeps the MA-1215 leg below (loud, no clock).
function resolveTrueSeeingDurationText(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyTrueSeeing runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS trueSeeing spec), and handle()'s picker popup
// (true_seeing_target_selection) has ZERO JSX consumers — a dead-end reached
// only via the slot-charging trigger/pipeline route. The W13=A refusal row
// (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is TRUE
// only BEFORE a spend) would be a FALSE claim here. Loud console.error + honest
// popup carrying NO spend claim + ZERO writes (no buff row, no clock, no log) —
// the #1153 post-spend reference shape. Shared by handle() (the picker lane) +
// applyTrueSeeing() (the post-spend confirm lane); both call sites take the
// console-only shape (one row class → one shape).
function refuseMissingTrueSeeingDuration(action) {
    console.error('[trueSeeingHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${TRUE_SEEING_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk True Seeing rows (BOTH rulesets) author range
// 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range), so a row without one is corrupt: the retired
// `spell.range || 'Touch'` tail silently fabricated the range onto the picker
// popup. Owner adjudication lineage (#1092 S16, 2026-12-22): the row is the
// sole author — the handler must never author ANY range (a book-true default
// is still a fabrication; the corrupt-only face refuses).
function resolveTrueSeeingRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin. Returns the refusal popup for the
// caller. (applyTrueSeeing does NOT consume range — the buff row carries no
// range field; the 120-ft truesight radius is the TRUESIGHT_RANGE_FT constant
// — so the range face lives on handle()/the picker only.)
function refuseMissingTrueSeeingRange(action, playerStats, campaignName) {
    console.error('[trueSeeingHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: TRUE_SEEING_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${TRUE_SEEING_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

// Lane G1 twin: drop any queued remove_active_buff expiry for this buff from
// the CASTER's store so a stale clock can never kill a fresh casting
// (spiritualWeaponHandler dropQueuedForceExpiry pattern).
function dropQueuedBuffExpiry(casterName, buffName, campaignName) {
    const expirations = getRuntimeValue(casterName, KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(Array.isArray(e?.effects) && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === buffName)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, KEY, kept, campaignName);
    }
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // picker popup or (via apply) the clock derivation / log copy.
    const durationText = resolveTrueSeeingDurationText(spell);
    if (!durationText) return refuseMissingTrueSeeingDuration(action);

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveTrueSeeingRange(spell);
    if (!range) return refuseMissingTrueSeeingRange(action, playerStats, campaignName);

    const rangeFt = rangeToFeet(range);

    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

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

    const creatureTargets = combatSummary.creatures.map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'true_seeing_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration: durationText,
            attackerPos,
        },
    };
}

export async function applyTrueSeeing(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1078: validate-first — the fabricated duration never launders
    // into the clock derivation / buff row / log copy (the #1062 idiom; zero
    // writes on refusal). An authored-but-unparseable duration keeps the
    // MA-1215 leg below (loud, no clock).
    const durationText = resolveTrueSeeingDurationText(spell);
    if (!durationText) return refuseMissingTrueSeeingDuration(action);
    // Owner duration law: the ladder clock is DERIVED from the authored disk
    // duration text via the canonical parser (1 hour ⇒ {rounds:600,
    // until:'rest'}). Unparseable text arms NO clock (MA-1215).
    const clock = clauseDurationClock(durationText);
    if (!clock) {
        console.error(`[trueSeeingHandler] Unparseable authored duration "${durationText}" — no ladder clock armed (rest sweeps/manual remain the enders; MA-1215: never fabricate).`);
    }

    for (const targetName of targetNames) {
        const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
        const buffs = Array.isArray(stored) ? stored : [];
        const buffRow = {
            name: TRUE_SEEING_BUFF_NAME,
            effect: TRUE_SEEING_EFFECT,
            seeInvisibleRange: TRUESIGHT_RANGE_FT,
            duration: TRUE_SEEING_DURATION_TOKEN,
            sourceCharacter: playerStats.name,
        };
        // Re-casting refreshes rather than stacks (buffToggle name-key law).
        const refreshed = buffs.some(b => b.name === TRUE_SEEING_BUFF_NAME)
            ? buffs.map(b => b.name === TRUE_SEEING_BUFF_NAME ? { ...b, ...buffRow } : b)
            : [...buffs, buffRow];
        await setRuntimeValue(targetName, 'activeBuffs', refreshed, campaignName);

        dropQueuedBuffExpiry(playerStats.name, TRUE_SEEING_BUFF_NAME, campaignName);
        if (clock) {
            addExpiration({
                attackerName: playerStats.name,
                targetName,
                effects: [{ type: 'remove_active_buff', buffName: TRUE_SEEING_BUFF_NAME }],
                campaignName,
                rounds: clock.rounds,
                ...(clock.until ? { until: clock.until } : {}),
            });
        }

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: TRUE_SEEING_BUFF_NAME,
            description: `${playerStats.name} cast ${TRUE_SEEING_BUFF_NAME} on ${targetName}. Truesight out to ${TRUESIGHT_RANGE_FT} feet for ${durationText} — the target sees invisible creatures, sees through illusions, and sees into the Ethereal Plane (secret-door/Ethereal detail GM-adjudicated).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[trueSeeingHandler] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: targetNames.length === 1
                ? `${targetNames[0]} gains truesight out to ${TRUESIGHT_RANGE_FT} feet for ${durationText}.`
                : `${targetNames.join(', ')} gain truesight out to ${TRUESIGHT_RANGE_FT} feet for ${durationText}.`,
        },
    };
}
