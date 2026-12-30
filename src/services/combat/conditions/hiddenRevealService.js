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
//
// MANUAL-DOOR callers (bug-hidden-badge-removal-leaks-stealth-advantage-marker):
// the GM badge-× doors must not be WEAKER than the seams — the te-badge ×
// (ConditionEffectBadges REMOVE_HANDLERS.target_effect) and the condition-
// badge × (createAutoBreakConditionHandler) couple their removal to the
// marker through the SAME name+effect identity via removeHideStealthMarker
// (and the te door's source gate through creatureHasHideGrantHiddenTe), so a
// manual end never leaks the grant's stealth-advantage buff.

const HIDDEN_EFFECT_KEY = 'hidden';
const HIDE_BUFF_NAME = 'Hide';
const HIDE_BUFF_EFFECT = 'advantage_on_stealth';
// The Hide grant's own 2014 hidden te source stamp — hideCheckService
// .writeHiddenState → registerTargetEffect(..., 'hidden', 'Hide', …). The
// manual te-badge door keys its marker coupling on this identity, so a GM
// EffectAdder manual hidden row (a DIFFERENT source) never touches the grant.
const HIDE_TE_SOURCE = 'Hide';

function creatureHasHiddenTe(creatureName, campaignName) {
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName);
    return Array.isArray(stored) && stored.some(te => te && te.target === creatureName && te.effect === HIDDEN_EFFECT_KEY);
}

function creatureHasHideBuff(creatureName, campaignName) {
    const stored = getRuntimeValue(creatureName, 'activeBuffs', campaignName);
    return Array.isArray(stored) && stored.some(b => b && b.name === HIDE_BUFF_NAME && b.effect === HIDE_BUFF_EFFECT);
}

/**
 * The Hide grant's OWN 2014 hidden te row (effect 'hidden', source 'Hide').
 * The manual te-badge × door reads this BEFORE evicting the bucket — only the
 * grant's own row couples its removal to the marker (a GM EffectAdder manual
 * hidden row from another source leaves the grant alone).
 */
export function creatureHasHideGrantHiddenTe(creatureName, campaignName) {
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName);
    return Array.isArray(stored) && stored.some(
        te => te && te.target === creatureName && te.effect === HIDDEN_EFFECT_KEY && te.source === HIDE_TE_SOURCE
    );
}

/**
 * The shared leg-2 buff strip — ONE name+effect filter for the Hide marker,
 * owned by the reveal seams' leg 2 AND the manual badge-× door export below.
 * Never fork this filter: the seams and the manual doors must never diverge
 * on the marker's identity (a Blessing-of-the-Trickster row shares the effect
 * KEY and survives every strip — name+effect is the gate, never the bare key).
 */
function stripHideMarkerBuff(creatureName, campaignName) {
    const buffs = getRuntimeValue(creatureName, 'activeBuffs', campaignName);
    const buffArray = Array.isArray(buffs) ? buffs : [];
    const filteredBuffs = buffArray.filter(
        b => !(b && b.name === HIDE_BUFF_NAME && b.effect === HIDE_BUFF_EFFECT)
    );
    setRuntimeValue(creatureName, 'activeBuffs', filteredBuffs, campaignName);
}

/**
 * The MANUAL badge-× doors' marker coupling (bug-hidden-badge-removal-leaks-
 * stealth-advantage-marker): the GM's manual end of a hidden state strips the
 * Hide grant's `{ name: 'Hide', effect: 'advantage_on_stealth' }` marker with
 * the SAME name+effect identity the reveal seams use — never the bare effect
 * key (a Blessing-of-the-Trickster row shares the key and must survive).
 * Positive-marker gated: a spell-Granted invisibility carries NO marker
 * (invisibilityShared releases it at grant time), so its creature is untouched.
 * The condition leg is the CALLER's — the condition-badge door removes the
 * 'invisible' condition itself; the te-badge door has no condition leg.
 * Returns true only when the marker was actually present, so a caller never
 * claims a removal that did not happen.
 */
export function removeHideStealthMarker(creatureName, campaignName) {
    if (!creatureName) return false;
    if (!creatureHasHideBuff(creatureName, campaignName)) return false;
    stripHideMarkerBuff(creatureName, campaignName);
    return true;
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
        stripHideMarkerBuff(creatureName, campaignName);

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
