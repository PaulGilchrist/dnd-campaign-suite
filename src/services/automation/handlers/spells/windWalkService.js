// LANE WW2 (owner dispatch 2026-11-30 — A-full, A-rests-end-everything,
// A-author-resistance-bytes): Wind Walk staged-revert machine, end-of-cloud
// descent, and the W3 dash-or-revert enforcement predicates. windWalkHandler.js
// (WW1) stays the CAST lane; this file is the machine lane, shaped after the
// polymorph/shapechange revert services — the ONLY house pattern for a clock
// leg that must WRITE state at maturity (clearExpirationEffects' static legs
// can only clear, never stamp; the three wind_walk dispatch entries there call
// into here). Like those siblings this file NEVER imports the expirations
// barrel (cycle weight): clocks ride raw 'pendingExpirations' entries per the
// addExpiration :23 store contract (polymorphService.js:122-146 lineage).
//
// PROSE LAW (disk rows quoted verbatim — Data Authority):
//  5e public/data/spells.json: "The only actions a creature can take in this
//  form are the Dash action or to revert to its normal form. Reverting takes 1
//  minute, during which time a creature is incapacitated and can't move. Until
//  the spell ends, a creature can revert to cloud form, which also requires the
//  1-minute transformation." … "If a creature is in cloud form and flying when
//  the effect ends, the creature descends 60 feet per round for 1 minute until
//  it lands, which it does safely. If it can't land after 1 minute, the
//  creature falls the remaining distance."
//  2024 public/data/2024/spells.json: "The only actions a target can take in
//  this form are the Dash action or a Action to begin reverting to its normal
//  form. Reverting takes 1 minute, during which the target has the Stunned
//  condition. Until the spell ends, the target can revert to cloud form, which
//  also requires a action followed by a 1-minute transformation." … identical
//  descent clause ("descends 60 feet per round for 1 minute until it lands,
//  which it does safely").
// ⇒ RE-REVERT WINDOW (W2 prose ruling): re-entering cloud form is NOT a new
// casting — "Until the spell ends, a creature can revert to cloud form, which
// also requires the 1-minute transformation": it rides the live spell clock,
// costs no slot, and is itself one more 1-minute transformation. A creature
// MID-revert is incapacitated (5e, "can't move") / Stunned (2024 — starting
// back also "requires a action" the Stunned condition forbids), so a press
// DURING a transformation refuses; the prose authors no mid-flight cancel leg,
// the engine invents none.
// ⇒ W-RULE-2 (owner ruling 2026-11-30): a short/long rest ends EVERYTHING
// cleanly. The cloud clock is {4800,'rest'} (WW1); the revert clock is
// {10,'combat'} — byte-truth (expirationQueue.js SWEEP_CLASS_SEAMS) is that
// 'combat' drains at newCombat AND both rests; both drained legs converge on
// the SAME full-cleanup functions below (the revert leg carries the condition
// inverse), so a rest mid-revert leaves no stranded condition.
// ⇒ W4 ALTITUDE HONESTY: the engine has no altitude state (WW1 finding). The
// descent models the AUTHORED 10-round window (te badge + safe-landing seam);
// the 60-ft-per-round arithmetic — and "falls the remaining distance" if it
// can't land — stay GM narrative. The descent leg fires ONLY on count
// MATURITY of the cloud clock (elapsed ≥ authored 8 h at turn seams), never at
// an early rest sweep — a rest ends everything cleanly (W-RULE-2), and the
// descent prose conditions on "in cloud form and flying", impossible at rest.
import { getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { sweepClassForRounds } from '../../../rules/effects/durationLadder.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

export const WIND_WALK_BUFF_NAME = 'Wind Walk';
export const WIND_WALK_EFFECT = 'wind_walk';
export const WIND_WALK_REVERT_EFFECT = 'wind_walk_revert';
export const WIND_WALK_DESCENT_EFFECT = 'wind_walk_descent';
// Single per-target machine-state anchor: { phase: 'gaseous' | 'reverting' |
// 'reverted', direction: 'to_normal' | 'to_cloud' (reverting only), source,
// duration, flySpeed, hover, resistanceTypes, condition, revertRounds,
// restriction, descent }. Display mirrors stay the WW1 activeBuffs row +
// campaign targetEffects row; THIS key is the machine's only truth.
export const WIND_WALK_FORM_KEY = 'windWalkForm';
// Both disk rows author revertRounds: 10 (the prose "1 minute" at 1 round = 6
// seconds). The ONLY prose-known fallback (identical both rulesets); a missing
// condition byte has NO shared fallback (5e incapacitated vs 2024 Stunned
// differ) and honestly arms none, LOUD.
const REVERT_PROSE_ROUNDS = 10;
// House 'pendingExpirations' store byte (forcecageHandler.js:175-178 note:
// importing KEY from the expirations barrel would pull the whole engine into
// this service's graph).
const CLOCK_KEY = 'pendingExpirations';

function lower(value) {
    return String(value || '').toLowerCase();
}

// ── Anchor reads ─────────────────────────────────────────────────────────────

export function readWindWalkForm(targetName, campaignName) {
    const state = getRuntimeValue(targetName, WIND_WALK_FORM_KEY, campaignName);
    return state && typeof state === 'object' && typeof state.phase === 'string' ? state : null;
}

/** W3 attack chokepoint predicate (attackBlockers.js family member): a
 *  gaseous-form attacker may take only the Dash action or revert — an attack
 *  press refuses. Reverting attackers are gated by their incapacitated/stunned
 *  condition (cannotAct lane); only 'gaseous' + the authored dash_or_revert
 *  restriction blocks here. */
export function isWindWalkGaseousBlocked(attackerName, _targetName, campaignName) {
    if (!attackerName) return false;
    const state = readWindWalkForm(attackerName, campaignName);
    return !!state && state.phase === 'gaseous' && state.restriction === 'dash_or_revert';
}

/** W3 cast gate helper (blockChecks.js): a transformation in progress (both
 *  directions — the creature is incapacitated/Stunned through the minute) is
 *  no time to cast. The gaseous-direction cast block rides the buff's
 *  blocksSpellcasting leg instead; this predicate covers reverting-to-CLOUD
 *  where the cloud buff is (correctly) not standing. */
export function isWindWalkReverting(playerName, campaignName) {
    if (!playerName) return false;
    const state = readWindWalkForm(playerName, campaignName);
    return !!state && state.phase === 'reverting';
}

// ── Raw clock lane (polymorphService.js:122-146 shape) ──────────────────────

function armWindWalkClock(storeOwner, { target, effects, rounds }, campaignName) {
    const stored = getRuntimeValue(storeOwner, CLOCK_KEY, campaignName);
    const list = Array.isArray(stored) ? stored : [];
    const entry = {
        target,
        effects,
        appliedRound: getCurrentCombatRound(campaignName),
        expiryRounds: rounds,
        expireOnCreatureName: null,
    };
    const until = sweepClassForRounds(rounds);
    if (until) entry.until = until;
    return [...list, entry];
}

/** True only when the clock's authored count has GENUINELY matured at this
 *  turn seam (same predicate the machinery itself uses, processExpirationList:
 *  currentRound >= appliedRound + expiryRounds). Early drain at a rest/initiative
 *  sweep answers false — the elapsed-time maturity leg for W4 descent. */
function clockMatured(clock, campaignName) {
    const applied = clock?.appliedRound;
    const expiry = clock?.expiryRounds;
    if (!Number.isFinite(applied) || !Number.isFinite(expiry)) return false;
    return getCurrentCombatRound(campaignName) >= applied + expiry;
}

// ── Display-stamp helpers (exact inverses, WW1 shapes) ──────────────────────

function readBuffs(targetName, campaignName) {
    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    return Array.isArray(stored) ? stored : [];
}

function cloudBuffRow(state) {
    return {
        name: WIND_WALK_BUFF_NAME,
        effect: WIND_WALK_EFFECT,
        duration: state.duration,
        flySpeed: state.flySpeed,
        hover: state.hover === true,
        resistanceTypes: state.resistanceTypes || [],
        // W3: the row's actionRestriction byte feeds the ESTABLISHED
        // blocksSpellcasting leg (blockChecks.checkBlockedBySpellcastingBuff —
        // the Wild Shape shape_shift twin; refusal row + popup already lived
        // there, zero new machinery). 'dash_or_revert' is the only authored
        // restriction and both rulesets' prose agrees ("The only actions …
        // are the Dash action or to revert").
        blocksSpellcasting: state.restriction === 'dash_or_revert',
        sourceCharacter: state.source,
    };
}

function cloudTeRow(state) {
    return {
        target: state.target,
        source: state.source,
        effect: WIND_WALK_EFFECT,
        duration: state.duration,
        flySpeed: state.flySpeed,
        hover: state.hover === true,
    };
}

function removeTargetEffects(campaignName, predicate) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const cleaned = storedEffects.filter(predicate);
    if (cleaned.length !== storedEffects.length) {
        writeTargetEffectsBucket(cleaned, campaignName);
    }
    return cleaned;
}

// Canonical condition strip (clearExpirationEffects.js stripConditionsMerged
// law, local mirror because that helper is private): ONE merged bucket write
// carrying the filtered activeConditions AND the activeConditionMeta purge.
function conditionStripUpdates(targetName, condition, campaignName) {
    if (!condition) return {};
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName);
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => !(typeof c === 'string'
        ? lower(c) === lower(condition)
        : lower(c?.key || c?.name) === lower(condition)));
    const updates = filtered.length === conditions.length ? {} : { activeConditions: filtered };
    const meta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const metaKey = lower(condition);
    if (meta[metaKey]) {
        const remainingMeta = { ...meta };
        delete remainingMeta[metaKey];
        updates.activeConditionMeta = remainingMeta;
    }
    return updates;
}

function conditionApplyUpdates(targetName, condition, campaignName) {
    if (!condition) return {};
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName);
    const conditions = Array.isArray(stored) ? stored : [];
    if (conditions.some(c => lower(typeof c === 'string' ? c : c?.key || c?.name) === lower(condition))) return {};
    return { activeConditions: [...conditions, condition] };
}

function logRow(campaignName, row) {
    addEntry(campaignName, { timestamp: Date.now(), ...row })
        .catch((e) => { console.error('[wind-walk] Error logging:', e); });
}

// ── W2 press lane (house affordance: CharSummary Wind Walk badge click) ─────

function pressRefusal(campaignName, targetName, reason, why) {
    logFeatureRefusal(campaignName, { featureName: WIND_WALK_BUFF_NAME, characterName: targetName, reason, why });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: WIND_WALK_BUFF_NAME,
            description: `${WIND_WALK_BUFF_NAME} refused: ${why} Nothing spent.`,
        },
    };
}

/** Press the revert affordance while gaseous → begin the 1-minute reversion to
 *  normal form; press while 'reverted' (normal form, spell clock still live) →
 *  begin the 1-minute reversion back to cloud form (prose: "Until the spell
 *  ends, a creature can revert to cloud form, which also requires the 1-minute
 *  transformation" — NOT a new casting, no slot). A press mid-transformation
 *  and a press with no Wind Walk anchor refuse via refusalLog rows. */
export function pressWindWalkRevert(presserStats, campaignName) {
    const targetName = presserStats.name;
    const state = readWindWalkForm(targetName, campaignName);
    if (!state) {
        return pressRefusal(campaignName, targetName, 'no_wind_walk_form', `${targetName} is not under Wind Walk — there is no cloud form to revert from.`);
    }
    if (state.phase === 'reverting') {
        return pressRefusal(campaignName, targetName, 'revert_already_in_progress', `a ${REVERT_PROSE_ROUNDS}-round transformation (${state.direction === 'to_cloud' ? 'back to cloud form' : 'to normal form'}) is already underway — the prose's incapacitated/Stunned minute bars starting another.`);
    }
    const direction = state.phase === 'gaseous' ? 'to_normal' : 'to_cloud';
    const condition = state.condition || null;
    if (!condition) {
        console.error('[wind-walk] disk hole: cast-time anchor carries no conditionWhileReverting byte — the revert minute runs WITHOUT a condition leg (5e/2024 prose disagree on the condition; never guessed)');
    }

    let rounds = state.revertRounds;
    if (!Number.isFinite(rounds) || rounds < 1) {
        console.error(`[wind-walk] disk hole: anchor carries no numeric revertRounds — prose value ${REVERT_PROSE_ROUNDS} rounds (1 minute) applied`);
        rounds = REVERT_PROSE_ROUNDS;
    }

    // The revert clock: FINITE authored count + DERIVED ladder class
    // (sweepClassForRounds(10) ⇒ 'combat' — drains at a new initiative roll,
    // a short rest AND a long rest, whichever-first with the count maturity;
    // both drain routes converge on completeWindWalkRevert below). W-RULE-2
    // clean rest endings ride that byte-truth, not an assumption.
    const armed = armWindWalkClock(targetName, {
        target: targetName,
        // The leg carries the condition inverse so the drain is the exact
        // full-cleanup handler regardless of WHICH seam fires it.
        effects: [{ type: 'wind_walk_revert_end', source: state.source, condition }],
        rounds,
    }, campaignName);

    // ONE merged write on the target bucket (§5 MA-0809 / BA-001 same-route
    // law): anchor flip + condition + clock. Campaign te mirror rides its own
    // bucket's single write.
    setRuntimeObject(targetName, {
        [WIND_WALK_FORM_KEY]: { ...state, phase: 'reverting', direction },
        ...conditionApplyUpdates(targetName, condition, campaignName),
        [CLOCK_KEY]: armed,
    }, campaignName);

    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    writeTargetEffectsBucket([
        ...storedEffects.filter(te => !(te.effect === WIND_WALK_REVERT_EFFECT && te.target === targetName && te.source === state.source)),
        { target: targetName, source: state.source, effect: WIND_WALK_REVERT_EFFECT, direction, duration: '1_minute' },
    ], campaignName);

    const toWords = direction === 'to_normal' ? 'revert to its normal form' : 'revert to cloud form';
    const conditionWords = condition ? ` During the minute the target has the ${condition} condition.` : '';
    logRow(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: WIND_WALK_BUFF_NAME,
        description: `${targetName} begins to ${toWords} (Wind Walk — a ${rounds}-round transformation at 1 round = 6 seconds).${conditionWords}`,
    });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: WIND_WALK_BUFF_NAME,
            description: `${targetName} begins the 1-minute transformation (${rounds} rounds) to ${toWords}.${condition ? ` The target is ${condition} throughout.` : ''}`,
        },
    };
}

/** Revert-clock maturity/sweep leg (clearExpirationEffects dispatch): the
 *  full-cleanup converger. Condition + revert te are ALWAYS stripped (exact
 *  inverse of the press — a post-anchor-loss drain still strands nothing);
 *  then the anchor decides the form leg. No anchor (the 8-hour spell ended
 *  mid-transformation): stop after the cleanup — reverting-to-cloud never
 *  re-grants a form whose spell has ended. */
export function completeWindWalkRevert(effect, targetName, _ownerName, campaignName) {
    const state = readWindWalkForm(targetName, campaignName);
    const condition = effect?.condition || state?.condition || null;
    const source = effect?.source || state?.source || null;
    const cleanup = conditionStripUpdates(targetName, condition, campaignName);
    removeTargetEffects(campaignName, te => !(te.effect === WIND_WALK_REVERT_EFFECT && te.target === targetName && te.source === source));

    if (!state || state.phase !== 'reverting') {
        if (Object.keys(cleanup).length) setRuntimeObject(targetName, cleanup, campaignName);
        return;
    }

    const buffs = readBuffs(targetName, campaignName);
    if (state.direction === 'to_cloud') {
        // Reversion to cloud form completes: re-stamp the WW1 display mirrors
        // from the anchor bytes, drop the minute's condition, end the revert.
        setRuntimeObject(targetName, {
            [WIND_WALK_FORM_KEY]: { ...state, phase: 'gaseous', direction: null },
            ...cleanup,
            activeBuffs: buffs.some(b => b.name === WIND_WALK_BUFF_NAME) ? buffs : [...buffs, cloudBuffRow({ ...state, target: targetName })],
        }, campaignName);
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        writeTargetEffectsBucket([
            ...storedEffects.filter(te => !(te.effect === WIND_WALK_EFFECT && te.target === targetName && te.source === state.source)),
            cloudTeRow({ ...state, target: targetName }),
        ], campaignName);
        logRow(campaignName, {
            type: 'ability_use',
            characterName: targetName,
            abilityName: WIND_WALK_BUFF_NAME,
            description: `${targetName} completes the transformation back to gaseous cloud form (Wind Walk) — Fly Speed ${state.flySpeed} feet.`,
        });
        return;
    }

    // Reversion to normal form completes: cloud rows (buff + te) come down,
    // the condition goes, and the anchor stays at 'reverted' — the spell
    // clock lives on and the prose window for reverting back to cloud form
    // ("Until the spell ends…") stays open.
    setRuntimeObject(targetName, {
        [WIND_WALK_FORM_KEY]: { ...state, phase: 'reverted', direction: null },
        ...cleanup,
        activeBuffs: buffs.filter(b => b.name !== WIND_WALK_BUFF_NAME),
    }, campaignName);
    removeTargetEffects(campaignName, te => !(te.effect === WIND_WALK_EFFECT && te.target === targetName && te.source === state.source));
    logRow(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: WIND_WALK_BUFF_NAME,
        description: `${targetName} completes the 1-minute reversion to normal form (Wind Walk stays on the spell clock — reverting back to cloud form remains possible until the spell ends).`,
    });
}

// ── W4 descent lane ──────────────────────────────────────────────────────────

function parseDescentRounds(descentOnEnd) {
    const match = String(descentOnEnd || '').match(/(\d+)_rounds/);
    return match ? parseInt(match[1], 10) : null;
}

/** Cloud-clock leg (clearExpirationEffects dispatch, FIRST leg so the anchor
 *  is still readable): clears the machine anchor. When the creature was in
 *  gaseous cloud form AND the clock matured on its authored count (never an
 *  early rest-sweep drain — W-RULE-2 keeps rests clean), arms the 1-minute
 *  safe-descent window. The trailing static legs (remove_active_buff +
 *  remove_target_effect) take the display mirrors with them. */
export function endWindWalkCloud(_effect, targetName, casterName, campaignName, clock) {
    const state = readWindWalkForm(targetName, campaignName);
    const wasGaseous = !!state && state.phase === 'gaseous';
    const matured = wasGaseous && clockMatured(clock, campaignName);
    const rounds = matured ? parseDescentRounds(state.descent) : null;
    if (matured && state.descent && (!Number.isFinite(rounds) || rounds < 1)) {
        console.error(`[wind-walk] disk hole: descentOnEnd "${state.descent}" carries no numeric round count — no descent window armed (landing GM-narrated)`);
    }

    if (!wasGaseous || !matured || !Number.isFinite(rounds) || rounds < 1) {
        setRuntimeValue(targetName, WIND_WALK_FORM_KEY, null, campaignName);
        return;
    }

    // Honest minimal model (no altitude state, WW1 finding): the authored
    // 1-minute window (60 ft/round at 1 round = 6 s ⇒ rounds + DERIVED ladder
    // class), te badge visible, maturity = the safe landing. 60-ft arithmetic
    // and the "falls the remaining distance" tail stay GM narrative.
    // ONE merged target-bucket write (§5 same-route law): anchor + clock.
    const armed = armWindWalkClock(targetName, {
        target: targetName,
        effects: [{ type: 'wind_walk_descent_end', source: casterName }],
        rounds,
    }, campaignName);
    setRuntimeObject(targetName, { [WIND_WALK_FORM_KEY]: null, [CLOCK_KEY]: armed }, campaignName);
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    writeTargetEffectsBucket([
        ...storedEffects.filter(te => !(te.effect === WIND_WALK_DESCENT_EFFECT && te.target === targetName && te.source === casterName)),
        { target: targetName, source: casterName, effect: WIND_WALK_DESCENT_EFFECT, rounds, rate: '60_ft_per_round' },
    ], campaignName);
    // PLAYER-VISIBLE COPY LAW (improve 2026-11-30): the row carries ONLY the
    // authored prose outcome. The implementation honesty (no altitude state —
    // the 60-ft math and "falls the remaining distance" tail stay GM
    // narrative) belongs in the comment above, never in the append-only log.
    logRow(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: WIND_WALK_BUFF_NAME,
        description: `${targetName} is in cloud form and flying as Wind Walk ends — the creature descends 60 feet per round for ${rounds} rounds (1 minute) until it lands, which it does safely.`,
    });
}

/** Descent-clock leg: the safe landing. te badge comes down; the landing row
 *  prints only when the window was still standing (idempotent re-drain — a
 *  rest sweep that already stripped the badge stays silent). */
export function finishWindWalkDescent(effect, targetName, _ownerName, campaignName) {
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const standing = stored.filter(te => te.effect === WIND_WALK_DESCENT_EFFECT && te.target === targetName && (!effect?.source || te.source === effect.source));
    removeTargetEffects(campaignName, te => !standing.includes(te));
    if (standing.length === 0) return;
    logRow(campaignName, {
        type: 'ability_use',
        characterName: targetName,
        abilityName: WIND_WALK_BUFF_NAME,
        description: `${targetName} completes the Wind Walk descent and lands safely (no falling damage).`,
    });
}

// ── Cast-lane helpers (used by windWalkHandler.applyWindWalk) ───────────────

/** SF3 cancel shape (starryFormHandler/forcecageHandler lineage): a re-cast
 *  retires the target's stale cloud clock on the CASTER's store before the
 *  fresh arm — exact identity filter (same target + Wind Walk buff-removal
 *  leg), every foreign entry byte-untouched. */
export function cancelWindWalkCloudClock(casterName, targetName, campaignName) {
    const armed = getRuntimeValue(casterName, CLOCK_KEY, campaignName);
    if (!Array.isArray(armed)) return;
    const kept = armed.filter(en => !(en?.target === targetName
        && Array.isArray(en.effects)
        && en.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === WIND_WALK_BUFF_NAME)));
    if (kept.length !== armed.length) {
        setRuntimeValue(casterName, CLOCK_KEY, kept, campaignName);
    }
}

// Stamp-shape accessors so the cast lane (windWalkHandler.applyWindWalk) and
// the reverting-to-cloud re-stamp here share ONE buff/te row definition.
export function windWalkBuffRowFor(state) {
    return cloudBuffRow(state);
}

export function windWalkTeRowFor(state) {
    return cloudTeRow(state);
}
