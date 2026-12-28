import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addConcentration } from '../../../combat/concentration/concentrationService.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { loadSpells } from '../../../ui/dataLoader.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

/**
 * Forcecage spell handler (per-ruleset).
 * Mechanics:
 * - 100-foot range, Cube-shaped prison of magical force (cage or box)
 * - Creatures completely inside the area are trapped (selected via CreatureSelectionModal)
 * - Trapped creatures can't leave by nonmagical means
 * - No attack, spell, or effect can pass between inside and outside the prison
 * - W17=A (owner ruling 2026-11-30, textbook): there is NO repeat escape save.
 *   A trapped creature only gets a CHA save when it ATTEMPTS teleportation or
 *   interplanar travel (success exits and wastes the magic, failure can't exit
 *   and wastes it) — the teleport-attempt gate was BUILT 2026-11-30 (owner
 *   ruling W19=A): gateForcecageTeleportAttempt below intercepts the cast at
 *   the execution chokepoint (spellCastService/execution runCastBlockChecks),
 *   identification driven by the disk travel_mode tag (spells.json rows).
 * - Cage extends into the Ethereal Plane (blocks ethereal travel)
 * - Can't be dispelled by Dispel Magic
 * - G2 FACET 3 (owner ruling D3=B-then-A 2026-11-29 — textbook-verified, the
 *   disk rows are TRUE and the handler's blanket concentration stamp was the
 *   defect): 5e public/data/spells.json '1 hour' concentration FALSE (SRD);
 *   2024 public/data/2024/spells.json 'Concentration, up to 1 hour' TRUE. The
 *   per-ruleset diskRow envelope from forcecageService.js (#1365) rides
 *   action.automation.duration/.concentration and SELECTS the semantics here:
 *   5e casts write ZERO concentration (no addConcentration, te concentration
 *   false, log copy without the 'Concentration' word); 2024 keeps it.
 *   BOTH rulesets arm the same finite clock off the authored hour via the
 *   canonical parser clauseDurationClock ⇒ {rounds:600, until:'rest'}
 *   (≥1 h <24 h ladder rung: a short OR long rest sweeps it — an initiative
 *   roll never drains an hour-scale clock; maturity at +600 is the whichever-
 *   first partner). For 5e the clock is the ender (nothing else clears the
 *   cage); for 2024 CONCENTRATION remains the primary ender
 *   (clearPendingExpirations, concentrationService.js:289, untouched) and the
 *   clock is the fix#32-Hex BACKSTOP. The badge-CHA-save reroll seam
 *   (createRollConditionSaveHandler handleForcecageSuccess) was RETIRED
 *   2026-11-30 (owner ruling W17=A) — Forcecage grants no repeat save.
 * - No-fallback face (B5-13, charter Class A, A7 barkskin template
 *   2026-12-20): the duration byte is VALIDATED (getForcecageDuration) — a
 *   corrupt/missing byte rides LOUD null: NO fabricated '1 hour' claim (the
 *   5e label laundering onto the 2024 row), NO clock, NO dead Infinity hold;
 *   the cage stands until the rest sweep or manual GM removal.
 */

function getForcecageEffects() {
    const effects = getRuntimeValue('campaign', 'targetEffects') || [];
    return Array.isArray(effects) ? effects.filter(te => te.effect === 'forcecage') : [];
}

// No-fallback law (B5-13, charter Class A): never fabricate a duration. The
// forcecage rows are EDITION-DIVERGENT (owner ruling D3=B-then-A 2026-11-29,
// G2 FACET 3): 5e public/data/spells.json authors '1 hour' / concentration
// false; 2024 public/data/2024/spells.json authors 'Concentration, up to 1
// hour' / concentration TRUE. The former `auto.duration || '1 hour'` fallback
// laundered the 5e claim text onto ANY corrupt row — edition-wrong for the
// 2024 row, and it fabricated the {600,'rest'} clock downstream. LOUD +
// honest null (barkskinHandler getBarkskinDuration template, A7 2026-12-20):
// the cage stands with NO duration claim and NO clock — removal stays
// rest-sweep/GM-manual owned. The D3 ruling derives the clock from the
// AUTHORED hour; with no authored byte there is no clock to derive (MA-1215:
// never invent a clock the rules don't author) and the dead Infinity hold
// (addExpiration's `rounds ?? Infinity` default) is never written either
// (dead-hold ruling, backlog :367).
function getForcecageDuration(auto) {
    if (typeof auto.duration !== 'string' || auto.duration.trim() === '') {
        console.error(`[forcecage] Missing/invalid authored duration (action.automation.duration = ${JSON.stringify(auto.duration)}) — NO duration claim and NO clock armed (B5-13: never fabricate '1 hour'; the 5e row authors '1 hour'/non-concentration and the 2024 row authors 'Concentration, up to 1 hour' — a fabricated label launders one edition's claim onto the other; investigate the disk row)`);
        return null;
    }
    return auto.duration;
}

// isCreatureTrappedInForcecage: DEAD EXPORT — REMOVED 2026-11-30 (owner
// ruling W7=A, trapped-check retirement sweep). Zero call sites repo-wide and
// unused inside this module (isForcecageBlocked below reads
// getForcecageEffects() directly; the retired handleEscape twin — deleted
// 2026-11-29, Q6 — did its own find()). Symmetric twin of the
// banishment/maze/imprisonment removals in the same sweep.

/**
 * True when an attack/effect between attacker and target must be blocked by
 * a Forcecage barrier. Allowed only when both are inside the same cage or
 * both are outside any cage.
 */
export function isForcecageBlocked(attackerName, targetName, _campaignName) {
    if (!attackerName || !targetName) return false;
    const forcecageEffects = getForcecageEffects();
    if (forcecageEffects.length === 0) return false;

    const attackerTrapped = forcecageEffects.some(te => te.target === attackerName);
    const targetTrapped = forcecageEffects.some(te => te.target === targetName);

    if (!attackerTrapped && !targetTrapped) return false;
    if (attackerTrapped && targetTrapped) {
        // Both trapped — allowed only if they share the same cage (same source)
        const attackerSources = forcecageEffects
            .filter(te => te.target === attackerName)
            .map(te => te.source);
        return !forcecageEffects.some(te => te.target === targetName && attackerSources.includes(te.source));
    }
    return true;
}

// ── W19=A (owner ruling 2026-11-30) — teleport-attempt gate ─────────────────
// Book (5e SRD, Forcecage): "A creature inside the cage can't leave it by
// nonmagical means. If the creature tries to use teleportation or interplanar
// travel to leave the cage, it must first make a Charisma saving throw. On a
// success, the creature can use that magic to exit the cage. On a failure, the
// creature can't exit the cage and wastes the use of the spell or effect. The
// cage also extends into the Ethereal Plane, blocking ethereal travel."
// Travel identification is DISK-DRIVEN (#1466 read-from-disk law, Globe
// threshold twin in blockChecks.js): the top-level travel_mode field on the
// spell row — 'teleport'|'planar' force the CHA save, 'ethereal' is blocked
// outright (no save — it is not an exit-by-teleport), absent means the spell
// is not a travel effect and the cast is untouched. The cage set is per-
// creature simplicity (owner W19 brief): any forcecage te with target ===
// caster means the caster is inside A cage; the te's stored dc byte is the
// save DC. The save rides createSaveListener (baneService/relentlessRage self-
// save shape): the adjudication prompt waits INDEFINITELY (no-timers law) and
// this cast's continuation frame parks on the outcome — the accepted parked-
// consumer family with the honest save_lapsed reload lane in savePrompt.js.
// Outcomes, at the runCastBlockChecks seam (the slot is ALREADY paid upstream
// in prepareSpellCast on every cast lane — pay-early §CLA-208 governs these
// in-world failures, so a nullified cast 'wastes the use' by construction):
//   SUCCESS → the caster's own te is removed by source-match, the cast
//     proceeds (gate returns null); GT-a=A (2026-11-30): the escape also
//     CANCELS the defeated cage clocks on their casters' stores
//     (cancelForcecageEscapeClocks). Other creatures' cages are never touched
//     (GF law: escape does not end the cage for others) and the caster's
//     concentration is never written (fix#51 law: the 2024 caster keeps
//     concentrating on the cage they were escaped from).
//   FAILURE → the cast is nullified with the refusal-log idiom (fix#46/GW
//     family: forcecage_teleport_refused campaign row, slot-expended copy) +
//     the automationPopup face; the te stays.
//   DISMISSAL (GT-d=B, 2026-11-30) → declining the adjudication abandons the
//     attempt: the same nullified shape as the lost save (refused row, reason
//     'dismissed the escape save'), te/clocks intact — the lane arms its
//     listener with the savePrompt.js resolveOnDismiss opt-in, so no
//     indefinite park here.
// MULTI-CAGE: the creature attempts to leave every cage covering the area —
// one save per cage, sequentially, each at its own stored dc. All succeed ⇒
// every faced cage is removed (each was independently defeated). The FIRST
// failure nullifies the attempt (the magic dies on the failed cage — "wastes
// the use of the spell or effect"); the remaining cages never face the
// attempt and the succeeded cages STAY (the creature did not leave, so those
// prisons never released it).
const TRAVEL_GATE_MODES = new Set(['teleport', 'planar']);

async function lookupTravelMode(spellName, rules) {
    const version = rules === '2024' ? '2024' : '5e';
    const spells = await loadSpells(version);
    const row = (Array.isArray(spells) ? spells : []).find(s => s?.name === spellName);
    // absent travel_mode is the NORMAL state for non-travel spells — quiet pass.
    return row?.travel_mode ?? null;
}

function forcecageGatePopup(description) {
    return {
        automationPopup: {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Forcecage',
                description,
            },
        },
    };
}

function logForcecageGateRow(campaignName, { automationType, reason, casterName, spellName, description }) {
    addEntry(campaignName, {
        type: 'automation',
        automationType,
        reason,
        characterName: casterName,
        abilityName: spellName,
        spellName,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[forcecage] Error logging teleport-gate row:', e); });
}

// GT-a=A (lane GY, owner ruling 2026-11-30) — teleport-escape CLOCK CANCEL.
// imprisonTarget arms a {600,'rest'} pendingExpirations entry ON THE CAGE
// CASTER'S store (addExpiration keys the store off attackerName); once the
// escapee's te is gone that entry is a stale no-op — worse, its effects are
// source+target+effect-keyed, so it could EARLY-SWEEP a same-caster re-cage
// of this SAME creature at the older seam. Exact SF3 cancelStarryFormClock
// shape (starryFormHandler.js:58: getRuntimeValue → filter → setRuntimeValue,
// non-array reads inert): foreign casters' stores are never opened, and
// entries for other targets/effects/cages stay byte-untouched. The te removal
// and these per-caster-store writes cannot merge into one write (different
// stores — BA-001 has no same-route collision to fix): one write per distinct
// defeated source. The 'pendingExpirations' store byte rides the lane literal
// (starryFormHandler.js:52-56 note: importing KEY from the expirations barrel
// would pull the whole engine into this handler's graph).
async function cancelForcecageEscapeClocks(campaignName, escapeeName, exitedSources) {
    for (const source of exitedSources) {
        const armed = getRuntimeValue(source, 'pendingExpirations', campaignName);
        if (!Array.isArray(armed)) continue;
        const kept = armed.filter(en => !(en?.target === escapeeName
            && Array.isArray(en.effects)
            && en.effects.some(ef => ef.type === 'remove_target_effect'
                && ef.effectKey === 'forcecage' && ef.source === source)));
        if (kept.length !== armed.length) {
            await setRuntimeValue(source, 'pendingExpirations', kept, campaignName);
        }
    }
}

// One faced cage's adjudication (W19=A loop body; GT-d=B adds the DISMISSED
// channel): stage the CHA save at the te's stored dc (armed with the
// resolveOnDismiss opt-in — a Dismiss here means the player/GM declined the
// adjudication, i.e. abandoned the escape attempt, so this lane's parked frame
// answers it instead of parking forever; every OTHER listener lane keeps the
// never-resolves doctrine untouched), log the attempt row, await the outcome.
// Returns { skip } for a cage with no numeric dc byte (data hole: LOUD, does
// not gate), { dismissed } for the declined prompt, else { success }.
async function adjudicateForcecageCageSave(campaignName, spell, travelMode, casterName, cage) {
    if (!Number.isFinite(cage.dc)) {
        console.error(`[forcecage] Forcecage te on ${casterName} (source ${cage.source}) carries no numeric dc byte — that cage cannot force a teleport-attempt save; it does not gate the attempt.`);
        return { skip: true };
    }
    const { promise } = createSaveListener(campaignName, {
        targetName: casterName,
        saveType: 'CHA',
        saveDc: cage.dc,
        dcSuccess: 'none',
        sourceName: `Forcecage (${cage.source})`,
        resolveOnDismiss: true,
        // Escape-gate linkage (backlog 2026-12-01 run F): identifies THIS
        // cage's te row so the consumerless rescue lane can stamp a lapsed
        // advisory on it when a reloaded page answers the escape save and
        // the te-removal continuation below is dead with the old page.
        gateEffect: { effect: 'forcecage', target: casterName, source: cage.source },
    });
    logForcecageGateRow(campaignName, {
        automationType: 'forcecage_teleport_attempt',
        reason: 'teleport_or_planar_attempt',
        casterName,
        spellName: spell.name,
        description: `${casterName} attempts to leave a Forcecage cast by ${cage.source} using ${spell.name} — ${travelMode} travel to exit the cage forces a CHA save (DC ${cage.dc}).`,
    });
    const saveResult = await promise;
    if (saveResult?.dismissed === true) return { dismissed: true };
    return { success: saveResult?.success === true };
}

export async function gateForcecageTeleportAttempt(spell, playerStats, campaignName) {
    const casterName = playerStats.name;
    const cages = getForcecageEffects().filter(te => te.target === casterName);
    if (cages.length === 0) return null;

    const travelMode = await lookupTravelMode(spell.name, playerStats.rules);
    if (travelMode === null) return null;

    if (travelMode === 'ethereal') {
        const description = `${spell.name} blocked — ${casterName} is held in a Forcecage and the cage extends into the Ethereal Plane, blocking ethereal travel. No save applies; the magic is wasted (spell slot expended).`;
        logForcecageGateRow(campaignName, {
            automationType: 'forcecage_ethereal_refused',
            reason: 'ethereal_travel_blocked',
            casterName,
            spellName: spell.name,
            description,
        });
        return forcecageGatePopup(description);
    }

    if (!TRAVEL_GATE_MODES.has(travelMode)) {
        console.error(`[forcecage] Unknown travel_mode "${travelMode}" on the disk row for "${spell.name}" — gate cannot classify; the cast proceeds ungated (fix the JSON, never paper over data).`);
        return null;
    }

    const faced = [];
    let failedCage = null;
    for (const cage of cages) {
        const outcome = await adjudicateForcecageCageSave(campaignName, spell, travelMode, casterName, cage);
        if (outcome.skip) continue;
        if (outcome.dismissed) {
            // Dismiss = the lost-save branch (GT-d=B): the attempt is
            // abandoned, the slot was already spent upstream in
            // prepareSpellCast so the use is wasted, the te STAYS (zero
            // writes — this returns before the success branch's te/clock
            // removals, and the clock of every already-won cage must survive
            // because the creature never left), and an honest
            // forcecage_teleport_refused row + popup carry the outcome.
            const description = `${spell.name} refused: ${casterName} dismissed the CHA save (DC ${cage.dc}) against the Forcecage cast by ${cage.source} — the escape save was declined, so the attempt is abandoned and the use of the spell or effect is wasted (spell slot expended). The creature remains trapped.`;
            logForcecageGateRow(campaignName, {
                automationType: 'forcecage_teleport_refused',
                reason: 'dismissed the escape save',
                casterName,
                spellName: spell.name,
                description,
            });
            return forcecageGatePopup(description);
        }
        faced.push({ cage, success: outcome.success });
        if (!outcome.success) {
            failedCage = cage;
            break;
        }
    }

    if (!failedCage) {
        if (faced.length > 0) {
            const exitedSources = new Set(faced.map(f => f.cage.source));
            const stored = getRuntimeValue('campaign', 'targetEffects') || [];
            const effects = Array.isArray(stored) ? stored : [];
            const next = effects.filter(te => !(te.effect === 'forcecage' && te.target === casterName && exitedSources.has(te.source)));
            if (next.length !== effects.length) {
                writeTargetEffectsBucket(next, campaignName);
            }
            // GT-a=A: the escape also cancels every defeated cage's armed
            // clock on its caster's store (see cancelForcecageEscapeClocks).
            await cancelForcecageEscapeClocks(campaignName, casterName, exitedSources);
            for (const { cage } of faced) {
                logForcecageGateRow(campaignName, {
                    automationType: 'forcecage_teleport_escape',
                    reason: 'save_succeeded',
                    casterName,
                    spellName: spell.name,
                    description: `${casterName} exited the Forcecage cast by ${cage.source} with ${spell.name} — succeeded the CHA save (DC ${cage.dc}). The magic is not wasted; the cage remains for any other trapped creature.`,
                });
            }
        }
        return null;
    }

    const description = `${spell.name} refused: ${casterName} failed the CHA save (DC ${failedCage.dc}) against the Forcecage cast by ${failedCage.source} — the creature can't exit the cage and wastes the use of the spell or effect (spell slot expended). The creature remains trapped.`;
    logForcecageGateRow(campaignName, {
        automationType: 'forcecage_teleport_refused',
        reason: 'save_failed',
        casterName,
        spellName: spell.name,
        description,
    });
    return forcecageGatePopup(description);
}

// removeForcecageEffect: dead export — REMOVED 2026-11-30 (owner ruling
// W17=A). Its sole production consumer was createRollConditionSaveHandler's
// handleForcecageSuccess reroll seam, retired with the ruling. The te enders
// now are the {600,'rest'} clock (both rulesets; 5e ender / 2024 backstop),
// 2024 concentration loss (clearPendingExpirations), the rest-sweep filters
// (restRules-shortRest/restRules-longRest), and the manual GM badge-×
// (ConditionEffectBadges REMOVE_HANDLERS.target_effect) — none of which route
// through this function (expiry removals use the generic handleRemoveTargetEffect).

function imprisonTarget(targetName, casterName, dc, campaignName, { isConcentrating, durationLabel, clock }) {
    // Track the Forcecage effect with DC and source for cleanup and the
    // teleport-attempt gate (W19=A: gateForcecageTeleportAttempt reads this dc
    // byte when a trapped creature casts a travel_mode-tagged spell; there is
    // still no automatic reroll — W17=A)
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(storedEffects) ? [...storedEffects] : [];
    const forcecageEffect = {
        target: targetName,
        effect: 'forcecage',
        source: casterName,
        dc: dc,
        saveAbility: 'CHA',
        // FACET 3 (D3): 5e te reflects the authored '1 hour' NON-concentrating
        // duration (no concentration flag); 2024 keeps the concentration stamp.
        // A corrupt duration byte (B5-13) rides as null — honest absence: no
        // consumer reads the forcecage te duration byte (the badge face reads
        // source/dc/concentration; the cage walls/gate/sweeps read
        // target/source/effect/dc).
        duration: isConcentrating ? 'concentration' : durationLabel,
        ...(isConcentrating ? { concentration: true } : {}),
    };
    const existingIdx = effects.findIndex(
        te => te.target === targetName && te.effect === 'forcecage'
    );
    if (existingIdx >= 0) {
        effects[existingIdx] = forcecageEffect;
    } else {
        effects.push(forcecageEffect);
    }
    writeTargetEffectsBucket(effects, campaignName);

    // FACET 3: the pre-fix unmarked hold becomes the authored-hour clock
    // {rounds:600, until:'rest'} (canonical parser off the disk duration). 5e:
    // the clock is the ENDER (nothing else clears the cage); 2024: BACKSTOP under
    // concentration (clearPendingExpirations stays primary) — first seam wins.
    // A missing/unparseable duration arms NO entry at all (dead-hold ruling,
    // backlog :367 / barkskin A7 `if (expiry)` precedent): addExpiration's
    // `rounds ?? Infinity` default would land a DEAD never-maturing hold (store
    // pollution, and the loud "no clock armed" copy above would be a lie). The
    // cage stands until the rest sweep (the unconditional involvesResting
    // forcecage filter), the manual GM badge-×, or a teleport-escape success.
    if (clock) {
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_target_effect', effectKey: 'forcecage', target: targetName, source: casterName },
        ], campaignName, rounds: clock.rounds, until: clock.until });
    }

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Forcecaged',
        reason: 'Forcecage spell',
        // FACET 3: class-true duration copy — 5e drops the false 'Concentration'
        // word (authored '1 hour'); 2024 keeps 'Concentration, up to 1 hour'.
        // A missing duration (B5-13) drops the sentence entirely — the log never
        // rides "null." and never claims a duration the row did not author.
        note: `${targetName} is trapped in a Forcecage cast by ${casterName}. Cannot leave by nonmagical means. No attack, spell, or effect can pass between inside and outside the prison. No repeat save — attempting teleportation or interplanar travel forces a CHA save (DC ${dc}): success exits the cage, failure wastes the magic. Cage extends into the Ethereal Plane. Can't be dispelled by Dispel Magic.${durationLabel ? ` ${durationLabel}.` : ''}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[forcecage] Error:", e); });
}

function resolveForcecageDc(auto, playerStats) {
    let dc = buildSaveDc(auto, playerStats);
    if (auto.saveDc === 'ability' && playerStats.spellAbilities?.saveDc != null) {
        dc = playerStats.spellAbilities.saveDc;
    }
    return dc;
}

function registerForcecageConcentration(casterName, playerStats, campaignName) {
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) return;
    // SP-103 canonical (shapechangeService.js:15-16 twin): the concentration DC
    // IS the caster's spell-save DC (the cached builder value), never an invented
    // formula. Class A (gated item 2): the retired `|| 8 + (proficiency || 2)`
    // tail FABRICATED a DC on a corrupt row — loud refusal + skip the stamp.
    const concentrationDc = playerStats.spellAbilities?.saveDc;
    if (!concentrationDc) {
        console.error('[forcecage] playerStats.spellAbilities.saveDc is missing — refusing to stamp a fabricated concentration DC (corrupt character row):', casterName);
        return;
    }
    addConcentration(combatSummary, casterName, 'Forcecage', concentrationDc);
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = resolveForcecageDc(auto, playerStats);
    const casterName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures in combat. Forcecage has no effect.',
            },
        };
    }

    // Selected targets come from the CreatureSelectionModal. No fallback — missing
    // targets means the handler was invoked without a proper selection.
    const selectedTargetNames = action.metaCtx?.creatures;
    if (!Array.isArray(selectedTargetNames) || selectedTargetNames.length === 0) {
        console.error(`[forcecage] No creatures selected for Forcecage. action.metaCtx.creatures is missing.`);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures selected for Forcecage. Nothing is trapped.',
            },
        };
    }

    const targets = cs.creatures.filter(c => selectedTargetNames.includes(c.name));
    if (targets.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: 'No creatures selected for Forcecage. Nothing is trapped.',
            },
        };
    }

    // FACET 3 (D3=B-then-A): the ruleset diskRow (duration + concentration flag)
    // rides action.automation from forcecageService.js. The clock is DERIVED off
    // the authored hour via the canonical parser — 5e '1 hour' and 2024
    // 'Concentration, up to 1 hour' both ⇒ {rounds:600, until:'rest'}.
    // No-fallback law (B5-13, charter Class A): the duration byte is VALIDATED,
    // never fabricated — getForcecageDuration (see its ruling citation).
    const durationLabel = getForcecageDuration(auto);
    const isConcentrating = auto.concentration === true;
    const clock = durationLabel !== null ? clauseDurationClock(durationLabel) : null;
    if (durationLabel !== null && !clock) {
        console.error(`[forcecage] Unparseable authored duration "${durationLabel}" — no clock armed (manual GM removal only)`);
    }

    // Register concentration ONLY when the ruleset row is concentrated (2024).
    // 5e Forcecage (concentration:false) writes ZERO concentration — the clock
    // and the manual GM badge-× are the only enders (W17=A: no escape reroll).
    if (isConcentrating) {
        registerForcecageConcentration(casterName, playerStats, campaignName);
    }

    const trapped = [];

    for (const target of targets) {
        imprisonTarget(target.name, casterName, dc, campaignName, { isConcentrating, durationLabel, clock });
        trapped.push(target.name);
    }

    const summary = trapped.length > 0
        ? `Forcecage traps ${trapped.length} creature(s): ${trapped.join(', ')}. Trapped creatures can't leave by nonmagical means. No attack, spell, or effect can pass between inside and outside the prison. There is no repeat escape save — a creature attempting teleportation or interplanar travel must first make a CHA save (DC ${dc}).`
        : 'No creatures trapped by Forcecage.';

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}
