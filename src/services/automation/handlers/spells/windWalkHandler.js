// LANE WW1 (owner sanction 2026-11-30, W-WALK ruling A — "Sanction row + accept
// deep build"): Wind Walk foundation slice — THE CAST lane. The disk rows
// (BOTH rulesets) carry the sanctioned automation block (type 'wind_walk',
// target 'multi_willing_creature', maxTargets 10, form 'gaseous', flySpeed 300,
// resistanceTypes B/P/S (WW2 W1 cold-disk add per each row's OWN prose),
// hover (2024-only per prose law), conditionWhileReverting 'incapacitated'
// (5e) / 'stunned' (2024), revertRounds 10, actionRestriction 'dash_or_revert',
// descentOnEnd '60ft_per_round_10_rounds').
//
// THIS SLICE (WW1) is the gaseous FORM STATE lane, NOT a creature-swap:
// per target an activeBuffs wind_walk row (flySpeed/hover markers consumed by
// the charSummaryCalc fly-speed seam — dragon_wings/avenging_angel twin;
// resistanceTypes consumed by the applyDamage addBuffResistances + CharSummary
// display seams), a campaign targetEffects mirror, the machine anchor
// (windWalkForm — read/written by the WW2 service lane), and the OWNER
// DURATION LAW backstop clock DERIVED off the disk duration byte via the
// canonical clauseDurationClock parser: '8 hours' → { rounds: 4800, until:
// 'rest' } (1 round = 6 seconds; ≥1 h <24 h ⇒ 'rest' — a short or long rest
// sweeps early, an initiative roll NEVER does; count maturity or sweep,
// whichever hits first). Unparseable duration text is LOUD and arms NO clock
// (MA-1215 never-fabricate).
//
// LANE WW2 (owner dispatch 2026-11-30): the staged Dash-or-revert machine,
// the 1-minute revert clocks, the descent window and the W3 gate predicates
// live in windWalkService.js (this file stamps the machine anchor the service
// drives). 5e resistance prose qualifier report: the engine's resistance
// grammar names damage TYPES only (no magical/nonmagical test exists in the
// damage pipeline) — see the lane report; no new value token was invented.
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { addEntry } from '../../../ui/logService.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import {
    cancelWindWalkCloudClock,
    windWalkBuffRowFor,
    windWalkTeRowFor,
} from './windWalkService.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

const WIND_WALK_BUFF_NAME = 'Wind Walk';
const WIND_WALK_EFFECT = 'wind_walk';
// Rules-known defaults ONLY (AGENTS.md Code Simplicity 'No fallbacks'): the
// prose on BOTH rows authors "up to ten" and 300 fly speed. A disk
// hole logs LOUD and falls to the prose value, never a guess. Class A #1078
// carved the DURATION out of this family: the retired
// `spell.duration || WIND_WALK_DURATION` ('8 hours') tail was a SILENT
// fabrication (it never even logged) laundering a made-up duration into the
// picker popup, the {4800,'rest'} backstop clock, the buff row and the WW2
// machine anchor — duration is now validate-first (resolveWindWalkDuration
// below), never a prose fallback. Class A #1115 (S43) carved the RANGE out
// too: the retired `spell.range || WIND_WALK_RANGE` ('30 feet') tail was the
// same SILENT fabrication on the picker payload — range is now validate-first
// (resolveWindWalkRange below), never a prose fallback.
const WIND_WALK_MAX_TARGETS = 10;
const WIND_WALK_FLY_SPEED = 300;
// WW2 W1: BOTH rows' prose authors the resistance in the SAME expressible
// grammar — 2024 verbatim ("Resistance to Bludgeoning, Piercing, and
// Slashing damage"), 5e "resistance to damage from nonmagical weapons"
// (nonmagical weapon attacks deal B/P/S; the engine's damage pipeline has no
// magical/nonmagical test, so the closest expressible reading is the same
// B/P/S triple — semantic gap reported, NO new token invented). Prose-known
// disk-hole fallback only; the rows now author the byte.
const WIND_WALK_RESISTANCE_PROSE = ['Bludgeoning', 'Piercing', 'Slashing'];
const WIND_WALK_RESTRICTION_PROSE = 'dash_or_revert';

function readFormBytes(auto) {
    let flySpeed = auto.flySpeed;
    if (!Number.isFinite(flySpeed)) {
        console.error(`[wind-walk] disk hole: automation carries no numeric flySpeed — prose value ${WIND_WALK_FLY_SPEED} applied`);
        flySpeed = WIND_WALK_FLY_SPEED;
    }
    // hover is authored on the 2024 row ONLY (prose law, see header) — an
    // absent byte honestly means "no hover", never a defaulted true.
    const hover = auto.hover === true;
    let resistanceTypes = auto.resistanceTypes;
    if (!Array.isArray(resistanceTypes)) {
        console.error(`[wind-walk] disk hole: automation carries no resistanceTypes array — prose resistance (${WIND_WALK_RESISTANCE_PROSE.join(', ')}) applied`);
        resistanceTypes = WIND_WALK_RESISTANCE_PROSE;
    }
    let restriction = auto.actionRestriction;
    if (!restriction) {
        console.error(`[wind-walk] disk hole: automation carries no actionRestriction byte — prose value '${WIND_WALK_RESTRICTION_PROSE}' applied ("the only actions … are the Dash action or … revert")`);
        restriction = WIND_WALK_RESTRICTION_PROSE;
    }
    // Machine bytes (WW2): no shared prose fallback exists for the condition
    // (5e 'incapacitated' vs 2024 'stunned' — a hole honestly arms NONE,
    // LOUD); revertRounds is prose-known 10 on BOTH rows (the authored
    // "1 minute"); a missing descentOnEnd honestly means no descent window.
    if (!auto.conditionWhileReverting) {
        console.error('[wind-walk] disk hole: automation carries no conditionWhileReverting byte — the revert minute runs WITHOUT a condition leg (rulesets disagree; never guessed)');
    }
    return { flySpeed, hover, resistanceTypes, restriction, condition: auto.conditionWhileReverting || null, revertRounds: auto.revertRounds, descent: auto.descentOnEnd || null };
}

// Class A #1078 (the #1062 duration sibling — aidHandler resolveAidDuration /
// guardianOfFaithHandler resolveGuardianDurationText idiom, VERBATIM shape):
// the validated duration face (null = corrupt/missing — the caller refuses
// loudly, never fabricates). The disk rows (BOTH rulesets) author duration
// '8 hours', so a row without one is corrupt: the retired
// `spell.duration || WIND_WALK_DURATION` tail silently fabricated the
// duration into the picker popup, the {4800,'rest'} backstop clock, the buff
// row and the WW2 machine anchor. NOTE: this guard refuses ONLY
// missing/blank/non-string durations — an authored but UNPARSEABLE duration
// keeps the MA-1215 leg in applyWindWalkToSingleTarget (loud, no clock).
function resolveWindWalkDuration(spell) {
    const duration = spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// applyWindWalk runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE applyFn —
// the SIMPLE_SPELL_SPECS windWalk spec; the file's own :172-175 note records
// the gated confirm lane as the LIVE target chooser), and handle()'s picker
// popup (wind_walk_target_selection) has ZERO JSX consumers — a dead-end
// reached only via the slot-charging trigger/pipeline route. The W13=A refusal
// row (logFeatureRefusal — its "Nothing spent." tail at refusalLog.js:44 is
// TRUE only BEFORE a spend) would be a FALSE claim here. Loud console.error +
// honest popup carrying NO spend claim + ZERO writes (no buff row, no clock, no
// WW2 anchor, no log) — the #1153 post-spend reference shape. Shared by
// handle() (the picker lane) + applyWindWalk() (the post-spend confirm lane);
// both call sites take the console-only shape (one row class → one shape).
function refuseMissingWindWalkDuration(action) {
    console.error('[windWalkHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action.spell);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${WIND_WALK_BUFF_NAME} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Class A #1115 (S43 — the #1092 range-guard fleet twin, round 2, spell-row
// shape): the validated range face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Wind Walk rows (BOTH rulesets)
// author top-level range '30 feet', so a row without one is corrupt: the
// retired `spell.range || WIND_WALK_RANGE` tail silently fabricated the range
// onto the picker popup. Owner adjudication lineage (#1092 S16,
// 2026-12-22): the row is the sole author — the handler must never author ANY
// range (a book-true default is still a fabrication; the corrupt-only face
// refuses). (applyWindWalk does NOT consume range — the range face lives on
// handle()/the picker only.)
function resolveWindWalkRange(spell) {
    const range = spell?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist: the missing-range refusal (validate-first guard + loud
// console.error + logFeatureRefusal + popup, ZERO writes) — the #1092
// refuseMissingDeathWardRange twin. Returns the refusal popup for the caller.
function refuseMissingWindWalkRange(action, playerStats, campaignName) {
    console.error('[windWalkHandler] Spell row carries no range — refusing the picker with zero writes (never fabricate):', action.spell);
    logFeatureRefusal(campaignName, {
        featureName: WIND_WALK_BUFF_NAME,
        characterName: playerStats.name,
        reason: 'range_missing',
        why: "the spell row's range could not be resolved",
    });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${WIND_WALK_BUFF_NAME} refused: the spell row's range could not be resolved. Nothing spent.`,
        },
    };
}

// Picker-popup shape on the cast-service lane (greaterInvisibilityHandler /
// trueSeeingHandler twins). The LIVE target chooser is the gated confirm lane
// (spellGates gateWindWalk → CreatureSelectionModal, maxTargets from the disk
// byte → useSimpleSpellHandlers windWalk spec → applyWindWalk below).
export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const spell = action.spell || {};

    // Class A #1078: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), never laundered onto the
    // picker popup or (via apply) the clock/buff/anchor writes.
    const duration = resolveWindWalkDuration(spell);
    if (!duration) return refuseMissingWindWalkDuration(action);

    // Class A #1115 (S43): validate-first — a corrupt/missing range refuses
    // here (loud + refusal row + popup, zero writes), never laundered onto the
    // picker popup as a fabricated '30 feet'.
    const range = resolveWindWalkRange(spell);
    if (!range) return refuseMissingWindWalkRange(action, playerStats, campaignName);

    let maxTargets = auto.maxTargets;
    if (!Number.isFinite(maxTargets)) {
        console.error(`[wind-walk] disk hole: automation carries no numeric maxTargets — prose value ${WIND_WALK_MAX_TARGETS} applied`);
        maxTargets = WIND_WALK_MAX_TARGETS;
    }

    const rangeFt = rangeToFeet(range);
    const positions = _mapName ? await resolveMapPositions(campaignName, _mapName, playerStats.name) : null;
    const attackerPos = positions?.attackerPos || null;

    const combatSummary = getCombatSummary(campaignName);
    const creatureTargets = (combatSummary?.creatures || []).map(c => c.name);

    return {
        type: 'popup',
        payload: {
            type: 'wind_walk_target_selection',
            name: action.name,
            creatureTargets,
            maxTargets,
            range,
            rangeFt,
            duration,
            attackerPos,
        },
    };
}

function applyWindWalkToSingleTarget({ playerStats, campaignName, targetName, duration, form }) {
    const storedBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(storedBuffs) ? storedBuffs : [];
    // The anchor + row bytes are built once; the cast lane and the WW2
    // reverting-to-cloud re-stamp share windWalkBuffRowFor/windWalkTeRowFor.
    const state = {
        phase: 'gaseous',
        direction: null,
        target: targetName,
        source: playerStats.name,
        duration,
        flySpeed: form.flySpeed,
        hover: form.hover,
        resistanceTypes: form.resistanceTypes,
        condition: form.condition,
        revertRounds: form.revertRounds,
        restriction: form.restriction,
        descent: form.descent,
    };
    if (!buffs.some(b => b.name === WIND_WALK_BUFF_NAME)) {
        // New-array spread (playbook 44d): in-place mutation makes valuesEqual
        // see a===b and silently skip the POST.
        setRuntimeValue(targetName, 'activeBuffs', [...buffs, windWalkBuffRowFor(state)], campaignName);
    }

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    writeTargetEffectsBucket([
        ...targetEffects.filter(te => !(te.effect === WIND_WALK_EFFECT && te.target === targetName && te.source === playerStats.name)),
        windWalkTeRowFor(state),
    ], campaignName);

    // WW2 machine anchor (windWalkService drives phase from here).
    setRuntimeValue(targetName, 'windWalkForm', state, campaignName);

    // OWNER DURATION LAW backstop: derived per cast off the disk byte via the
    // canonical parser — '8 hours' ⇒ {4800,'rest'} (never a per-spell
    // constant, never a fabricated clock). A re-cast cancels this target's
    // stale caster-store clock first (SF3 shape) so the fresh seam is the
    // only ender. The WW2 leg (anchor clear + maturity-only descent) runs
    // FIRST so the service reads the machine state while it still stands;
    // the remove_active_buff + remove_target_effect legs stay the exact
    // inverse of the two stamps above.
    const clock = clauseDurationClock(duration);
    if (!clock) {
        console.error(`[wind-walk] Unparseable authored duration "${duration}" — no backstop clock armed (manual GM removal remains)`);
    } else {
        cancelWindWalkCloudClock(playerStats.name, targetName, campaignName);
        addExpiration({
            attackerName: playerStats.name,
            targetName,
            effects: [
                { type: 'wind_walk_cloud_end' },
                { type: 'remove_active_buff', buffName: WIND_WALK_BUFF_NAME },
                { type: 'remove_target_effect', effectKey: WIND_WALK_EFFECT, source: playerStats.name, target: targetName },
            ],
            campaignName,
            rounds: clock.rounds,
            until: clock.until,
        });
    }

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Wind Walk',
        description: `${targetName} assumes a gaseous cloud form (Wind Walk, ${duration}) — Fly Speed ${form.flySpeed} feet${form.hover ? ' (hover)' : ''}, Resistance to ${form.resistanceTypes.join(', ')} damage. In cloud form the only actions available are Dash or reverting to normal form (a 1-minute transformation).`,
    }).catch((e) => { console.error('[wind-walk] Error logging:', e); });
}

export function applyWindWalk(action, playerStats, campaignName, _mapName, targetNames) {
    if (!Array.isArray(targetNames) || targetNames.length === 0) {
        return null;
    }

    const auto = action.automation || {};
    const spell = action.spell || {};
    // Class A #1078: validate-first — the fabricated duration never launders
    // into the clock/buff/anchor writes (the #1062 idiom; zero writes on
    // refusal). An authored-but-unparseable duration keeps the MA-1215 leg
    // in applyWindWalkToSingleTarget (loud, no clock).
    const duration = resolveWindWalkDuration(spell);
    if (!duration) return refuseMissingWindWalkDuration(action);
    const form = readFormBytes(auto);

    const targets = [];
    for (const targetName of targetNames) {
        applyWindWalkToSingleTarget({ playerStats, campaignName, targetName, duration, form });
        targets.push(targetName);
    }

    const description = targets.length === 1
        ? `${targets[0]} assumes gaseous cloud form (Wind Walk).`
        : `${targets.length} targets assume gaseous cloud form (Wind Walk): ${targets.join(', ')}.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description,
        },
    };
}
