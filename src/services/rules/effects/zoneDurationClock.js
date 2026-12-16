/**
 * Level 5 (L5-003) §8.3 — duration-clock producer (triage category #1).
 *
 * The CONSUMER half of the expiry system is long done: every turn boundary
 * (`expireStaleEffects` at navigationHandlers/sseHandlers ticks) drains each
 * owner's `pendingExpirations` and runs `clearExpirationEffects` (~45 clear
 * types incl. remove_target_effect / remove_summoned_creatures /
 * clear_runtime_value). The GAP was producer-side: monster zone/summon/aura
 * lanes registered targetEffects with authored duration PROSE but never a
 * clock — the badge stood until manual removal ("…expiry GM-enforced").
 *
 * This module closes that gap honestly:
 *  - enforcement OFF or `zones` flag off ⇒ returns null with ZERO writes —
 *    byte-identical Levels 1–4 (no extra runtime traffic at all).
 *  - The duration text must PARSE — sub-minute durations ("2 rounds",
 *    initiative-count-20) arm finite round clocks; indefinite durations
 *    ("concentration", "until dismissed") get NO fabricated clock
 *    (MA-1215 discipline: never invent a clock the rules don't author).
 *  - OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — supersedes the
 *    2026-10 Infinity-sentinel program): authored durations ≥1 MINUTE store
 *    a FINITE round count converted at 1 round = 6 seconds (minutes×10,
 *    hours×600: 1 minute → 10, 1 hour → 600, 24 hours → 14,400) AND the
 *    UNIVERSAL ELAPSED-TIME LADDER sweep class (sweepClassForRounds,
 *    expirationQueue.js: ≥1 min <1 h 'combat' — swept at a new initiative
 *    roll, short rest, or long rest; ≥1 h <24 h 'rest'; ≥24 h 'longRest').
 *    Whichever seam hits first wins. `rounds: Infinity` is RETIRED — finite
 *    count + class marker is the shape (one merged addExpiration §38; the
 *    sweeps below are the fix#20-era seams).
 */
import { getRuntimeValue, setRuntimeValue, getAllStoreKeys } from '../../../hooks/runtime/useRuntimeState.js';
import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { addExpiration, mergeAfterDispatch, processExpirationList, sweepCombatScopedExpirations, sweepClassForRounds } from './expirationQueue.js';
import { KEY } from './turnStartEffects.js';
import { addEntry } from '../../ui/logService.js';

/** Duration→rounds for SUB-MINUTE authored durations only: "2 rounds"→2.
 *  Initiative-20 lair cadence ("until initiative count 20 on the next round")
 *  maps to rounds:1 — mature at the very next round wrap, where the
 *  round-wrap drain (drainRoundWrapClocks) clears them exactly at the top of
 *  initiative — the nearest engine seam to RAW count 20.
 *  ≥1 MINUTE durations return undefined HERE — the owner duration law
 *  (AGENTS.md 2026-11-29) converts them via clauseDurationClock to a
 *  finite minutes×10 / hours×600 count carrying the sweepClassForRounds
 *  ladder class marker. Unparseable/indefinite ⇒ undefined (no clock, never
 *  a guess). */
export function clauseDurationRounds(duration) {
    const s = String(duration || '').toLowerCase();
    const rounds = s.match(/(\d+)\s*_?\s*rounds?/);
    if (rounds) return parseInt(rounds[1], 10);
    const long = s.match(/(\d+)\s*(minute|hour)/);
    if (long) return undefined; // ≥1 minute ⇒ clauseDurationClock: finite ×10/×600 + marker
    const initIdx = s.indexOf('initiative');
    if (initIdx >= 0) {
        // Guard: "until the dragon uses this lair action again or dies; mud
        // hardens at initiative count 20" is BOUNDED BY RE-CREST, not by the
        // initiative clause — never clock those to the cadence.
        const boundedBy = ['again', 'dies', 'dismissed'].map((t) => s.indexOf(t)).filter((i) => i >= 0);
        if (boundedBy.length && Math.min(...boundedBy) < initIdx) return undefined;
        return 1;
    }
    return undefined;
}

/** OWNER DURATION LAW parser (AGENTS.md, restated 2026-11-29): authored
 *  durations of ≥1 MINUTE convert to the CANONICAL law shape — a FINITE
 *  round count at 1 round = 6 seconds (minutes×10, hours×600: 1 minute → 10,
 *  10 minutes → 100, 1 hour → 600, 24 hours → 14,400) carrying the
 *  UNIVERSAL ELAPSED-TIME LADDER sweep class from sweepClassForRounds
 *  (expirationQueue.js — lane C, 2026-11-29): ≥1 min <1 h ⇒ 'combat'; ≥1 h
 *  <24 h ⇒ 'rest'; ≥24 h ⇒ 'longRest'. The blanket until:'combat' this
 *  parser used to emit for EVERY ≥1-minute row is REVERSED by the ladder —
 *  an initiative roll must NEVER drain an hour/day-scale clock. Whichever
 *  seam hits first (count maturity OR sweep) clears the entry once. The
 *  2026-10 Infinity sentinel is RETIRED (never emitted here); the pre-2026-10
 *  bare CLA-334 countdown is superseded by finite count + marker.
 *  NAME HISTORY (lane C LOUD NAME NOTE resolved, tidy batch B 2026-11-30):
 *  this parser was originally named `clauseCombatScopedDuration` — stale
 *  since the ladder made it emit the whole class ladder, not just 'combat'.
 *  Renamed to `clauseDurationClock` (a clock for any rung); the RETURNED
 *  `until` remains the authority, never the name.
 *  Returns { rounds, until } for a ≥1-minute clause (until undefined only if
 *  a law-converted count somehow falls sub-minute — impossible at ≥1
 *  minute), else undefined (sub-minute N_rounds stay with
 *  clauseDurationRounds; indefinite text gets no fabricated clock — MA-1215). */
export function clauseDurationClock(duration) {
    const clause = String(duration || '').toLowerCase().match(/(\d+)\s*_?\s*(minute|hour)/);
    if (!clause) return undefined;
    const value = parseInt(clause[1], 10);
    const rounds = clause[2] === 'minute' ? value * 10 : value * 600;
    return { rounds, until: sweepClassForRounds(rounds) };
}

/** One log-prose recipe for every armed-clock consumer. `armedRounds` is the
 *  finite count, or the sweep-CLASS sentinel ('combat' / 'rest' / 'longRest')
 *  for a ladder-class arm (finite count + marker — the sentinel only picks
 *  the prose; the STORED entry always carries the number). Q9 display law:
 *  each class reads its own seams — the 'rest'/'longRest' copy never borrows
 *  the initiative-roll claim (lane C, 2026-11-29). */
const ARM_NOTE_BY_CLASS = {
    combat: 'combat duration — finite round count (1 round = 6 seconds) armed, swept early at the next initiative roll or a rest (enforcement: zones)',
    rest: 'hour-scale duration — finite round count (1 round = 6 seconds) armed, swept early at a short or long rest (enforcement: zones)',
    longRest: 'day-scale duration — finite round count (1 round = 6 seconds) armed, swept early at a long rest (enforcement: zones)',
};
export function durationArmNote(armedRounds) {
    const note = ARM_NOTE_BY_CLASS[armedRounds];
    return note !== undefined ? note : `${armedRounds} rounds (enforcement: zones)`;
}

/** True only while enforcement.mode==='on' AND the zones flag is on. */
export function zonesClockEnforcementLive(campaignName) {
    if (!campaignName) return false;
    const enforcement = getRuntimeValue('campaign', 'enforcement');
    return !!enforcement && enforcement.mode === 'on' && !!enforcement.zones;
}

/**
 * Arm one engine expiry clock for an authored duration — ONLY when the
 * zones enforcement flag is live and the duration parses. Returns the armed
 * rounds, or null (no clock — advisory stays as written).
 *
 * @param {object} ctx
 * @param {string} ctx.campaignName
 * @param {string} ctx.ownerName     store the clock rides on (the caster)
 * @param {string} ctx.targetName    clearExpirationEffects' target name
 * @param {Array}  ctx.effects       clearExpirationEffects effect entries
 * @param {string|null} ctx.durationText  authored duration ('1 minute'…)
 */
export function armDurationClockIfEnforced(ctx) {
    const { campaignName, ownerName, targetName, effects, durationText } = ctx;
    if (!campaignName || !ownerName || !Array.isArray(effects) || effects.length === 0) return null;
    if (!zonesClockEnforcementLive(campaignName)) return null;
    const rounds = clauseDurationRounds(durationText);
    if (rounds != null) {
        addExpiration({ attackerName: ownerName, targetName, effects, campaignName, rounds });
        return rounds;
    }
    // Owner duration law (2026-11-29): authored ≥1 minute ⇒ FINITE count at
    // 1 round = 6 seconds + the ladder sweep marker from sweepClassForRounds
    // — never Infinity, never a blanket class. The returned sentinel is the
    // marker CLASS ('combat'/'rest'/'longRest'), display prose only; the
    // stored entry carries the finite number (see durationArmNote).
    const combatScoped = clauseDurationClock(durationText);
    if (combatScoped) {
        addExpiration({ attackerName: ownerName, targetName, effects, campaignName, rounds: combatScoped.rounds, until: combatScoped.until });
        return combatScoped.until;
    }
    return null;
}

/**
 * no-timers plan T4 seams — sweep-class ladder drains.
 *
 * BOARD CLEAR ONLY: Initiative's explicit "Clear" board reset ends every
 * 'combat'-class clock across ALL stores — the GM ended the table's combat by
 * name. Ladder law (AGENTS.md 2026-11-29): seam 'newCombat' drains the
 * 'combat' class ONLY — 'rest'/'longRest'-class entries and unmarked/
 * indeterminate holds NEVER drain here. NOTE (owner ruling 2026-11-10):
 * individual initiative rolls and EB Joins are NOT board-wide seams anymore
 * and must never call this; per-actor expiry boundaries go through
 * clearAllExpirationEffects / sweepRestClocks. Enforcement off / zones off ⇒
 * ZERO writes (byte-identical L1–4).
 */
export async function sweepNewCombatClocks(campaignName) {
    if (!campaignName || !zonesClockEnforcementLive(campaignName)) return 0;
    const swept = sweepCombatScopedExpirations({ campaignName, seam: 'newCombat' });
    if (swept > 0) {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'enforcement_clock_expired',
            characterName: 'Campaign',
            description: `Combat board cleared: ${swept} combat-scoped effect${swept === 1 ? '' : 's'} ended (enforcement: zones).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[zoneDurationClock:new-combat-sweep-log]', e); });
    }
    return swept;
}

/**
 * REST seams (short & long): the RESTING CREATURE's clocks drain by class
 * (AGENTS.md ladder 2026-11-29) — a SHORT rest drains 'combat' + 'rest', a
 * LONG rest drains 'combat' + 'rest' + 'longRest'; 'longRest' NEVER drains
 * at a short rest, and unmarked/indeterminate entries drain at no seam.
 * Rests are explicit player actions, one of the three boundaries the
 * turn-based principle names. Per-creature seam law (owner ruling
 * 2026-11-10): a rest signals old-combat-ends/new-combat-begins for the
 * resting character ONLY — the sweep is scoped to that creature's own store
 * (clocked entries targeting them from other stores are drained by
 * clearAllExpirationEffects on the same lane). Unconditional by design:
 * marker-class entries are only ever written while enforcement is armed, so
 * enforcement-off play has nothing to sweep and stays byte-identical.
 */
export async function sweepRestClocks(campaignName, restKind, restCharacterName) {
    if (!campaignName || !restCharacterName) return 0;
    const seam = restKind === 'long' ? 'longRest' : 'shortRest';
    const swept = sweepCombatScopedExpirations({ campaignName, ownerName: restCharacterName, seam });
    if (swept > 0) {
        // Audit COPY law (backlog 2026-11-30): a rest drains a MIX of ladder
        // classes (short: 'combat' + 'rest'; long: all three), so the row
        // never names a class — neutral "timed effects" keeps an 8-hour
        // Foresight from being logged as "combat-scoped". The sweeper
        // returns a plain count; per-class labels would need it to leak the
        // drain breakdown, which this copy-only change must not touch. The
        // board-clear seam above keeps "combat-scoped" — it drains ONLY the
        // 'combat' class by ladder law, so the label is class-true there.
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'enforcement_clock_expired',
            characterName: restCharacterName,
            description: `${restKind === 'long' ? 'Long' : 'Short'} rest: ${restCharacterName}'s ${swept} timed effect${swept === 1 ? '' : 's'} ended (enforcement: zones).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[zoneDurationClock:rest-sweep-log]', e); });
    }
    return swept;
}

/**
 * §8.3 rank 3 — the initiative-count-20 cadence seam.
 *
 * Lair zones ("lasts until initiative count 20 on the next round") mature at
 * the round WRAP — the top of initiative, which is exactly where the tracker
 * fires count 20 in this engine (the lair entries have no token of their own).
 * The normal consumers only drain a store when its OWNER or TARGET becomes
 * active, so a lair zone would linger until some creature's boundary later in
 * the round. This pass drains every round-matured clock across ALL stores at
 * the wrap, independent of activity — clearExpirationEffects handlers are
 * idempotent, and expireOnCreatureName anchors are untouched here (activeName
 * is null ⇒ only pure round clocks mature).
 *
 * Enforcement OFF / zones off ⇒ ZERO writes (byte-identical L1–4).
 * Returns the number of expired clock entries (0 = nothing happened).
 */
export function drainRoundWrapClocks({ campaignName, roundToSet }) {
    if (!campaignName) return 0;
    if (!zonesClockEnforcementLive(campaignName)) return 0;
    const currentRound = Number.isFinite(roundToSet) ? roundToSet : getCurrentCombatRound(campaignName);
    let drained = 0;
    const allKeys = getAllStoreKeys() || [];
    for (const key of allKeys) {
        if (typeof key !== 'string') continue;
        const list = getRuntimeValue(key, KEY);
        if (!Array.isArray(list) || !list.length) continue;
        const { processed, expiredCount, changed } = processExpirationList(list, currentRound, key, campaignName, null);
        if (changed) {
            // NB-1 reload-merge: a dispatch leg may arm a fresh clock on this
            // same store mid-dispatch (the FP immunity grant — the producer
            // mergeAfterDispatch names), and the wrap drain is the FIRST seam
            // to see a count-matured clock (runRoundWrapHousekeeping drains
            // before any turn-boundary sweep), so nothing pre-empts it. Re-read
            // and drop the fired entries by identity; byte-parity with
            // `processed` when nothing armed mid-dispatch.
            const expired = list.filter(e => !processed.includes(e));
            setRuntimeValue(key, KEY, mergeAfterDispatch(getRuntimeValue(key, KEY), processed, expired), campaignName);
            drained += expiredCount;
        }
    }
    if (drained > 0) {
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'enforcement_clock_expired',
            characterName: 'Campaign',
            description: `Initiative-20 cadence: ${drained} zone/effect clock${drained === 1 ? '' : 's'} expired at the round-${currentRound} wrap (enforcement: zones).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[zoneDurationClock:round-wrap-drain-log]', e); });
    }
    return drained;
}
