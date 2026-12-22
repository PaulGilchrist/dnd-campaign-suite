import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';


const LONGSTRIDER_BUFF_NAME = 'Longstrider';

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// '1 hour', so a row without one is corrupt: the retired
// `spell.duration || '1 hour'` tail silently fabricated the duration into the
// picker popup and the buff row (the {600,'rest'} clock is a disk constant,
// but the buff-row duration + picker copy carried the fabrication).
function resolveLongstriderDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist: the missing-duration refusal shared by handle() and
// applyLongstrider() (validate-first guard + loud console.error +
// logFeatureRefusal + popup, ZERO writes) — the #1062 idiom
// (refuseMissingAidDuration twin). Returns the refusal popup for the caller.
function refuseMissingLongstriderDuration(action, playerStats, campaignName) {
    console.error('[longstriderHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: LONGSTRIDER_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'duration_missing',
        why: "the spell row's duration could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${LONGSTRIDER_BUFF_NAME} refused: the spell row's duration could not be resolved. Nothing spent.`,
        },
    };
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, VERBATIM shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk Longstrider rows (BOTH rulesets) author range
// 'Touch' top-level, and every dispatch lane threads the sheet row
// (action.spell.range), so a row without one is corrupt: the retired
// `spell.range || 'Touch'` tail silently fabricated the range onto the picker
// popup. Owner adjudication lineage (#1092 S16, 2026-12-22): the row is the
// sole author — the handler must never author ANY range (a book-true default
// is still a fabrication; the corrupt-only face refuses).
function resolveLongstriderRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal shared by handle() (validate-first
// guard + loud console.error + logFeatureRefusal + popup, ZERO writes) — the
// #1092 refuseMissingDeathWardRange twin. Returns the refusal popup for the
// caller. (applyLongstrider does NOT consume range — the buff row carries no
// range field — so the range face lives on handle()/the picker only.)
function refuseMissingLongstriderRange(action, playerStats, campaignName) {
    console.error('[longstriderHandler] Spell row carries no range — refusing the cast with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: LONGSTRIDER_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${LONGSTRIDER_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup or (via apply) the buff row.
    const duration = resolveLongstriderDuration(spell);
    if (!duration) return refuseMissingLongstriderDuration(action, playerStats, campaignName);

    // Class A #1110 (S35): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated 'Touch'.
    const range = resolveLongstriderRange(spell);
    if (!range) return refuseMissingLongstriderRange(action, playerStats, campaignName);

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
            type: 'longstrider_target_selection',
            name: action.name,
            creatureTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

export async function applyLongstrider(action, playerStats, campaignName, _mapName, targetNames) {
    if (!targetNames || !Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const spell = action.spell || {};
    // Class A #1078: validate-first — the fabricated duration never launders
    // into the buff row (the #1062 idiom; zero writes on refusal).
    const duration = resolveLongstriderDuration(spell);
    if (!duration) return refuseMissingLongstriderDuration(action, playerStats, campaignName);

    for (const targetName of targetNames) {
        const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
        const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
        const existingLongstrider = buffs.some(b => b.name === LONGSTRIDER_BUFF_NAME);
        if (!existingLongstrider) {
            buffs.push({
                name: LONGSTRIDER_BUFF_NAME,
                effect: 'speed_boost',
                speedBonus: 10,
                duration,
                sourceCharacter: playerStats.name,
            });
            setRuntimeValue(targetName, 'activeBuffs', buffs, campaignName);
        }

        // LANE G1 (owner ruling D4=A 2026-11-29 — Lane D census suspect
        // lands here): Longstrider authors '1 hour', concentration FALSE on
        // both disk rulesets ⇒ hour-scale ladder class: FINITE 600 rounds at
        // 1 round = 6 seconds + the class DERIVED via sweepClassForRounds
        // (600 ⇒ 'rest': a short or long rest sweeps the +10-ft buff early,
        // an initiative roll never does; or count maturity, whichever seam
        // hits first). The pre-fix ghost call (no rounds/no until) was an
        // immortal raw hold; the remove_active_buff drain leg is the exact
        // inverse of the activeBuffs push above.
        addExpiration({ attackerName: playerStats.name, targetName, effects: [
            { type: 'remove_active_buff', buffName: LONGSTRIDER_BUFF_NAME }
        ], campaignName, rounds: 600, until: sweepClassForRounds(600) });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: LONGSTRIDER_BUFF_NAME,
            description: `${playerStats.name} cast ${LONGSTRIDER_BUFF_NAME} on ${targetName}. Speed increased by 10 feet.`,
        }).catch((e) => { console.error("[longstriderHandler] Error:", e); });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: targetNames.length === 1
                ? `${targetNames[0]} gained +10 feet speed from ${action.name}.`
                : `${targetNames.join(', ')} gained +10 feet speed from ${action.name}.`,
        },
    };
}
