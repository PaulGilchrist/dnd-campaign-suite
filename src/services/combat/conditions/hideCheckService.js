import { isHostileNPC } from '../../rules/combat/rangeValidation.js';
import { registerTargetEffect } from './targetEffectDefinitions.js';
import { getHiddenState } from './hiddenStateService.js';

// ── S302 — the Hide-check producer (Phase 1+2) ─────────────────────────────
// The book-true Hide resolution SHARED by both Hide producers: the base-action
// lane (useCharActionsBaseActions.handleHideAction) and the bonus-action
// chooser's Hide grant (bonusActionChoiceHandler.grantHide — the Class-C family
// twin that carried the same fabricated DC). The roll mechanism stays
// LANE-LOCAL (the base lane rolls through its injected rollSkillCheck; the
// chooser lane through the internal-skill-check event); this service owns the
// observer resolution, the Passive-Perception contest, and the hidden-state
// WRITE only.
//
// BOOK-VERIFIED 2026-12-23 (Phase 0):
//   2014 — Basic Rules 2014 ch.7 "HIDING" sidebar
//   (dndbeyond.com/sources/dnd/basic-rules-2014/using-ability-scores):
//   "When you try to hide, make a Dexterity (Stealth) check... the DM compares
//   your Dexterity (Stealth) check with that creature's passive Wisdom
//   (Perception) score, which equals 10 + the creature's Wisdom modifier, as
//   well as any other bonuses or penalties." — a CONTEST against the observers'
//   Passive Wisdom (Perception). NO 2014 book face defines a flat DC for Hide;
//   the lane's old `const dc = 15` was a fabricated default (charter Class A
//   no-fallback violation) and is REMOVED here. 2014 hiding grants the HIDDEN
//   state, NOT the Invisible condition ("2014 hidden ≠ Invisible").
//   2024 — PHB 2024 p.368 Hide action / 2024 Basic Rules glossary
//   (dndbeyond.com/sources/dnd/br-2024/rules-glossary#HideAction): "you must
//   succeed on a DC 15 Dexterity (Stealth) check... On a successful check, you
//   have the Invisible condition. Make note of your check's total, which is the
//   DC for a creature to find you with a Wisdom (Perception) check." — the flat
//   DC 15 IS book-true for 2024, and the grant is the Invisible CONDITION (the
//   2024 Magical-Ambush resolver reads it; S287 execution/index.js).
//
// PER-OBSERVER LAW (S287 hiddenStateService — REUSED, never forked): the 2014
// producer writes the registered `hidden` te with observers = the creatures
// whose Passive Wisdom (Perception) the Stealth check BEAT. The beat is STRICT
// (> not >=): a contest tie keeps the pre-contest state (2014 Contests rule,
// Basic Rules ch.7 — "If the contest results in a tie, the situation remains
// the same as it was before the contest"), and the pre-contest state is "seen".
// The 2024 lane grants the Invisible condition instead and writes NO hidden te
// (the 2024 resolver keys the condition; the te is defined as the 2014 state).
//
// OBSERVER SET ("GM-confirmed observers"): the creatures on the GM's combat
// board that could notice the hider — every OTHER living, non-player creature
// the GM has not marked friendly (isHostileNPC: a null attitude reads hostile,
// the book's "most creatures stay alert" default). Player characters are the
// hider's allies (they see the hider; you do not hide from your party) and
// carry no resolvable Passive Perception on a board row, so both legs exclude
// them. The GM adjusts the roster on the board; the badge-remove door + the
// S302 reveal seams handle the rest.

// The ruleset discriminant idiom the fleet already uses (rulesFactory.js:28,
// S287 execution/index.js:252): `rules === '2024'` — everything else is 2014.
export function isRules2024(playerStats) {
    return playerStats?.rules === '2024';
}

// ── S306 — the Hide grant's stealth-advantage marker (the reveal seams'
// integration point) ─────────────────────────────────────────────────────────
// Every successful Hide grant (both producers, both rulesets) stamps the buff
// `{ name: 'Hide', effect: 'advantage_on_stealth' }`. hiddenRevealService's
// positive-marker gate keys on exactly this NAME+EFFECT pair to end the 2024
// Hide-granted Invisible condition at the book seams — 2024 PHB p.368: the
// condition "ends on you immediately after… you make a sound louder than a
// whisper, an enemy finds you, you make an attack roll, or you cast a spell
// with a verbal component". S306: the grant-side dedup is scoped to the
// MARKER ITSELF (name + effect), never to the bare effect key — a DIFFERENT
// feature's advantage_on_stealth buff (Blessing of the Trickster, 2024 PHB
// Trickery Domain Cleric 3: "Advantage on Dexterity (Stealth) checks… lasts
// until you finish a Long Rest or you use this feature again"; the 2014 row
// is the Trickery Domain Cleric 1 feature, PHB 2014) must NOT suppress it:
// the old effect-scoped check dropped the marker for a blessed hider, killing
// the automatic terminators (the GM badge-remove is only the manual fallback).
// MERGE semantics: the marker coexists with any other buff — each owns its
// own row and its own ender (the blessing's long-rest/re-use ender is never
// touched by a reveal; the marker's ender is the reveal seams). The effect
// KEY is shared on purpose — CharSheet.conditionEffects reads
// advantage_on_stealth as a boolean, so coexisting rows never double the
// advantage.
const HIDE_BUFF_NAME = 'Hide';
const HIDE_BUFF_EFFECT = 'advantage_on_stealth';

/**
 * Pure merge: returns the buffs list with the Hide reveal marker appended
 * UNLESS the marker itself (name + effect identity) is already present. A
 * pre-existing marker means the grant is idempotent (same list back, byte
 * parity); a pre-existing DIFFERENT advantage_on_stealth buff is preserved
 * alongside the marker. Never drops, never widens the reveal gate.
 */
export function withHideStealthMarker(buffs) {
    const list = Array.isArray(buffs) ? buffs : [];
    const hasMarker = list.some(b => b && b.name === HIDE_BUFF_NAME && b.effect === HIDE_BUFF_EFFECT);
    return hasMarker ? list : [...list, { name: HIDE_BUFF_NAME, effect: HIDE_BUFF_EFFECT }];
}

/**
 * The observer set for a hider: every other living, non-player creature on the
 * GM's board that is not marked friendly. Pure — reads the loaded combat
 * summary only.
 */
export function resolveHideObservers(combatSummary, hiderName) {
    const creatures = Array.isArray(combatSummary?.creatures) ? combatSummary.creatures : [];
    return creatures.filter(c =>
        c &&
        c.name !== hiderName &&
        c.currentHp !== 0 &&
        c.type !== 'player' &&
        isHostileNPC(c)
    );
}

/**
 * Resolve each observer's Passive Wisdom (Perception) — the authored/computed
 * value from its stat block (monsters.json senses.passive_perception; campaign
 * NPCs via npcToMonsterFormat's 10 + WIS-mod). NO-FALLBACK LAW: an observer
 * whose Perception cannot be resolved is reported LOUDLY (console.error names
 * the creature + the missing field) and carries passivePerception null — a null
 * can never be BEATEN (computeBeatenObservers skips it), so the hider is never
 * fabricated as hidden from an unverifiable observer.
 *
 * @param {Array} observerRows the resolveHideObservers output
 * @param {Array} creatures the combat-summary creature list (getMonsterData arg)
 * @param {Function} getMonsterData the lane's monster-lookup channel
 * @returns {Promise<Array<{name: string, passivePerception: number|null}>>}
 */
export async function resolveObserverPerceptions(observerRows, creatures, getMonsterData) {
    const resolved = [];
    for (const observer of observerRows) {
        const monsterData = await getMonsterData(observer.name, creatures);
        const passivePerception = monsterData?.senses?.passive_perception;
        if (typeof passivePerception !== 'number' || !Number.isFinite(passivePerception)) {
            console.error(`[hideCheck] observer ${observer.name} carries no resolvable passive Wisdom (Perception) (senses.passive_perception missing or non-numeric) — the observer cannot be beaten and is never fabricated as beaten.`);
            resolved.push({ name: observer.name, passivePerception: null });
            continue;
        }
        resolved.push({ name: observer.name, passivePerception });
    }
    return resolved;
}

/**
 * The creatures the Stealth check BEAT: strict `rollTotal > passivePerception`
 * (contest ties keep the pre-contest "seen" state). A null (unresolvable)
 * Perception is never beaten. A missing rollTotal (undefined) beats nothing —
 * the honest failure face, never a fabricated success.
 */
export function computeBeatenObservers(observerPerceptions, rollTotal) {
    return observerPerceptions.filter(o =>
        o.passivePerception != null && rollTotal > o.passivePerception
    );
}

/**
 * Write the 2014 per-observer hidden te through the canonical registration
 * (registerTargetEffect — dedupe by target+effect+source, badge + EffectAdder
 * integration come from the targetEffectDefinitions registration). duration is
 * overridden to null: hidden is class 5 (no clock — manual GM removal + the
 * S302 reveal seams), and registerTargetEffect's 'concentration' default would
 * wrongly tie the state to every concentration/rest drain (they match
 * `duration === 'concentration'`).
 */
export function writeHiddenState(campaignName, hiderName, beatenNames) {
    registerTargetEffect(campaignName, hiderName, 'hidden', 'Hide', {
        observers: beatenNames,
        duration: null,
    });
}

/**
 * The beaten-observer citation for popup/log copy: "Goblin 1 (PP 12), Orc 1
 * (PP 15)". Shared by both producers so the citation shape stays one.
 */
export function formatBeatenObservers(beaten) {
    return beaten.map(o => `${o.name} (PP ${o.passivePerception})`).join(', ');
}

/**
 * True when the creature already carries hidden state (the 2014 already-hidden
 * refusal). REUSES S287's reader — getHiddenState folds every hidden row (the
 * observers union + hiddenFromAll law live there); this is the null-check face
 * only, never a re-implementation of the row fold.
 */
export function isAlreadyHidden(creatureName, campaignName) {
    return getHiddenState(creatureName, campaignName) !== null;
}
