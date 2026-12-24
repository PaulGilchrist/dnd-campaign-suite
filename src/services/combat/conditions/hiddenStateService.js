import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';

// ── S287 (owner ruling 2026-12-23, Decision 2 "model it") ─────────────────
// Per-observer hidden tracking — the 2014 Hide-check state that Magical
// Ambush keys on. BOOK-VERIFIED 2026-12-23:
//   2014 PHB (Arcane Trickster, Magical Ambush, 9th): "if you are hidden
//   from a creature when you cast a spell on it, the creature has
//   disadvantage on any saving throw it makes against the spell this turn"
//   (mirrors: dndroll.wikidot.com/rogue:arcane-trickster,
//   dndfifthed.wikidot.com/rogue:arcane-trickster, mormy.net characterforge
//   2014 ruleset; the app's own 2014 disk row public/data/classes.json:9990-9997
//   byte-matches the text).
//   2024 PHB keys the SAME feature on the Invisible CONDITION instead ("If
//   you have the Invisible condition when you cast a spell on a creature...")
//   — the resolver discriminant in execution/index.js routes per
//   playerStats.rules; this module owns the 2014 hidden STATE only.
//   Sage Advice (Crawford 2017-08-03, sageadvice.eu): "Magical Ambush works
//   with any spell that forces a creature to make a saving throw" — area
//   saves included (the overlay-armed lane this module's signal serves).
//
// STORE SHAPE (one canonical shape): a targetEffect row
//   { target: <creatureName>, effect: 'hidden', source?, observers?: string[] }
// in the campaign targetEffects bucket — registry-registered in
// targetEffectDefinitions.js, so the GM EffectAdder door surfaces it and the
// CreatureCard badge lane renders it for free.
//
// PER-OBSERVER LAW (owner ruling: "a creature is hidden from some observers,
// not globally"):
//   - observers absent or empty  → hidden from ALL observers. The GM
//     EffectAdder picker carries no observers field (its field set is
//     value/ability/dc/source/notes), so a GM-stamped hidden row declares
//     universal hidden.
//   - observers non-empty        → hidden from exactly the listed observers
//     (the shape a future Hide-check producer writes per Stealth roll).
//
// NO CLOCK: hidden persists until manually removed — class 5 (AGENTS.md
// duration law: no automatic seam clears it; the book's reveal ends — seen,
// noise, attacking — are GM-enforced). NO game-state timers anywhere here.

const HIDDEN_EFFECT_KEY = 'hidden';

// Charter Class A (B5-13 no-fallback law): the bucket read validates first —
// a missing/null key is the legitimate empty state (the SP-002 idiom the
// resolver's caster read shares), a NON-array is corrupt: loud console.error
// + throw, zero fabrication. The cast-seam consumer
// (resolveMagicalAmbushContextOrDegrade in execution/index.js) self-catches
// the throw and degrades to the no-ambush shape; the area-lane consumer never
// reaches the store (it consumes the cast-seam signal — see below).
function readHiddenRows(creatureName, campaignName) {
    const stored = getRuntimeValue('campaign', 'targetEffects', campaignName);
    if (stored != null && !Array.isArray(stored)) {
        console.error('[hiddenState] targetEffects is not an array — hidden-state read refused');
        throw new Error('targetEffects must be an array for hidden-state reads');
    }
    return (stored || []).filter(te => te && te.target === creatureName && te.effect === HIDDEN_EFFECT_KEY);
}

/**
 * The creature's hidden state, resolved across every hidden row it carries:
 * null = not hidden; { hiddenFromAll, hiddenFrom } otherwise. Multiple rows
 * (different sources) UNION: hiddenFromAll when ANY row carries no observer
 * list; hiddenFrom is the union of every listed observer.
 */
export function getHiddenState(creatureName, campaignName) {
    const rows = readHiddenRows(creatureName, campaignName);
    if (rows.length === 0) return null;
    let hiddenFromAll = false;
    const observers = new Set();
    for (const row of rows) {
        const list = Array.isArray(row.observers) ? row.observers : null;
        if (list === null || list.length === 0) {
            hiddenFromAll = true;
        } else {
            for (const observer of list) observers.add(observer);
        }
    }
    return { hiddenFromAll, hiddenFrom: [...observers] };
}

/**
 * The per-observer query on a resolved hidden state: does the state cover
 * observerName? Pure — pairs with getHiddenState at the cast seam and with
 * the area lane's signal fold below.
 */
export function isHiddenFromState(hiddenState, observerName) {
    if (hiddenState === null) return false;
    return hiddenState.hiddenFromAll === true || hiddenState.hiddenFrom.includes(observerName);
}

/**
 * S287 Decision 1ii — the AREA-save-lane consumer: fold the cast-seam
 * Magical Ambush signal (stamped at the execution/index.js CLA-219 chokepoint
 * as metaCtx.magicalAmbush, riding the metaCtx spread through
 * buildSingleTargetSaveContext) into per-creature saving-throw disadvantage.
 *
 * PURE on the signal — the cast-seam resolution already happened ("when you
 * cast" is the book moment); zero store reads here. Signal shape (produced by
 * resolveMagicalAmbushContext):
 *   null                              → no magical_ambush passive: never.
 *   { mode: 'invisible', armed, ... } → 2024: the Invisible CONDITION keys
 *                                        the feature; armed disadvantages
 *                                        EVERY creature in the area.
 *   { mode: 'hidden', hiddenFromAll, hiddenFrom }
 *                                     → 2014: per-observer — the creature is
 *                                        disadvantaged only when the caster's
 *                                        hidden state covers it.
 */
export function ambushDisadvantagesCreature(magicalAmbush, creatureName) {
    if (magicalAmbush == null) return false;
    if (magicalAmbush.mode === 'invisible') return magicalAmbush.armed === true;
    if (magicalAmbush.mode === 'hidden') {
        if (!Array.isArray(magicalAmbush.hiddenFrom)) {
            console.error('[hiddenState] magicalAmbush hidden-mode signal without a hiddenFrom array — ambush disadvantage refused:', magicalAmbush);
            return false;
        }
        return isHiddenFromState(
            { hiddenFromAll: magicalAmbush.hiddenFromAll === true, hiddenFrom: magicalAmbush.hiddenFrom },
            creatureName
        );
    }
    console.error('[hiddenState] magicalAmbush signal carries an unknown mode — ambush disadvantage refused:', magicalAmbush);
    return false;
}