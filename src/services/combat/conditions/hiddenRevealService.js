import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { writeTargetEffectsBucket } from './targetEffectsBucket.js';
import { addEntry } from '../../ui/logService.js';

// ── S302 — the hidden-state reveal seams (Phase 3) ───────────────────────────
// The Hide lane's popup promises the hidden state ends "until you attack, take
// damage…". This service owns the EVENT-DRIVEN reveal: an attack roll, a spell
// cast, or damage taken ENDS the hidden state. Every seam LOGS (the
// every-automation-logs law). NO TIMERS — the seams fire only on the named
// game events (AGENTS.md no-game-timers law: nothing resolves game state on a
// clock). Noise / "seen" stay GM-manual — the badge-remove door already works.
//
// WHAT A REVEAL REMOVES (two independent legs, each positive-marker gated so
// spell/GI invisibility is NEVER touched):
//   1. the hidden te leg — every `hidden` te row the creature carries (the 2014
//      per-observer state, S287). Removed by filtering the targetEffects bucket
//      (the canonical writeTargetEffectsBucket lane).
//   2. the Hide-granted Invisible leg — the 2024 Hide grant is the Invisible
//      CONDITION + the `{ name: 'Hide', effect: 'advantage_on_stealth' }` buff.
//      The buff is the Hide marker: it is removed AND the bare 'invisible'
//      condition with it — but ONLY when the marker is present, so a spell
//      Invisibility (invisibilityService latch) or Greater Invisibility (which
//      does NOT end on a hostile action — #1382) is never disturbed by these
//      seams.
//
// Seam callers (each passes the reason for the log):
//   - useLoggedDiceRollAttack runAttackPrePhase  → revealHiddenOnAttackRoll
//   - useSpellCastExecutor runCast               → revealHiddenOnSpellCast
//   - applyDamage applyDamageToTarget            → revealHiddenOnDamageTaken

const HIDDEN_EFFECT_KEY = 'hidden';
const HIDE_BUFF_NAME = 'Hide';
const HIDE_BUFF_EFFECT = 'advantage_on_stealth';

function creatureHasHiddenTe(creatureName, campaignName) {
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName);
    return Array.isArray(stored) && stored.some(te => te && te.target === creatureName && te.effect === HIDDEN_EFFECT_KEY);
}

function creatureHasHideBuff(creatureName, campaignName) {
    const stored = getRuntimeValue(creatureName, 'activeBuffs', campaignName);
    return Array.isArray(stored) && stored.some(b => b && b.name === HIDE_BUFF_NAME && b.effect === HIDE_BUFF_EFFECT);
}

/**
 * The shared reveal body. Returns true when a hidden state was actually
 * removed (a seam logs only on a real removal — an inert press never fabricates
 * a log row). Both legs are independent; each is positive-marker gated.
 */
function removeHiddenState(creatureName, campaignName, reason) {
    const hasTe = creatureHasHiddenTe(creatureName, campaignName);
    const hasHideBuff = creatureHasHideBuff(creatureName, campaignName);
    if (!hasTe && !hasHideBuff) return false;

    // Leg 1 — the hidden te rows (2014 per-observer state).
    if (hasTe) {
        const stored = getRuntimeValue('campaign', 'targetEffects', campaignName);
        const filtered = (Array.isArray(stored) ? stored : []).filter(
            te => !(te && te.target === creatureName && te.effect === HIDDEN_EFFECT_KEY)
        );
        writeTargetEffectsBucket(filtered, campaignName);
    }

    // Leg 2 — the Hide-granted Invisible condition + marker buff (2024 grant).
    // ONLY when the Hide buff marker is present (spell/GI invisibility untouched).
    if (hasHideBuff) {
        const buffs = getRuntimeValue(creatureName, 'activeBuffs', campaignName);
        const buffArray = Array.isArray(buffs) ? buffs : [];
        const filteredBuffs = buffArray.filter(
            b => !(b && b.name === HIDE_BUFF_NAME && b.effect === HIDE_BUFF_EFFECT)
        );
        setRuntimeValue(creatureName, 'activeBuffs', filteredBuffs, campaignName);

        const conditions = getRuntimeValue(creatureName, 'activeConditions', campaignName);
        const condArray = Array.isArray(conditions) ? conditions : [];
        const filteredConditions = condArray.filter(c => String(c).toLowerCase() !== 'invisible');
        if (filteredConditions.length !== condArray.length) {
            setRuntimeValue(creatureName, 'activeConditions', filteredConditions, campaignName);
        }
    }

    addEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: creatureName,
        condition: 'Hidden',
        reason: `Hidden ends (${reason})`,
        sourceName: 'Hide',
    }).catch((e) => { console.error('[hiddenReveal] Error logging hidden reveal:', e); });

    return true;
}

/** Attack-roll seam: the hidden creature made an attack roll (2024 book: "you
 *  make an attack roll" ends the condition; the app's popup promises it). */
export function revealHiddenOnAttackRoll(creatureName, campaignName) {
    if (!creatureName) return false;
    return removeHiddenState(creatureName, campaignName, 'made an attack roll');
}

/** Spell-cast seam: the hidden creature cast a spell (2024 book: "you cast a
 *  spell with a verbal component" ends the condition; the app's seam simplifies
 *  to any cast). */
export function revealHiddenOnSpellCast(creatureName, campaignName) {
    if (!creatureName) return false;
    return removeHiddenState(creatureName, campaignName, 'cast a spell');
}

/** Damage-taken seam: the hidden creature took damage (the app's popup promise
 *  + the dispatch mandate; mirrors the SP-107 wakeSleepOnDamage damage>0 guard). */
export function revealHiddenOnDamageTaken(campaignName, creatureName, damageDealt) {
    if (!(damageDealt > 0)) return false;
    if (!creatureName) return false;
    return removeHiddenState(creatureName, campaignName, 'took damage');
}
