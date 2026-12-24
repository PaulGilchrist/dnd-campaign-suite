import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import storage from '../../../ui/storage.js';
import { playerIsImmuneToCondition } from '../../../combat/automation/automationImmunities.js';
import { breakConcentration } from '../../../combat/concentration/concentrationService.js';
import { spellNoticePopup, resolveSelectedSpellTargets, registerSpellConcentration } from './areaSpellUtils.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock) for the
// PER-TARGET Prone leg: Sleet Storm authored 'Up to 1 minute' (disk 5e
// spells.json, concentration:true) / 2024 'Concentration, up to 1 minute' ⇒
// {rounds:10, until:'combat'} (canonical parser ×10). BACKSTOP ONLY — the
// concentration te + clearPendingExpirations (concentrationService.js:289)
// remain the primary ender; first seam wins. The SP-056 ZONE leg above keeps
// its own zone-derived expiry clock (untouched).
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

// S297 (owner ruling 2026-12-23 — "all book written rules honestly
// implemented"): the 2024 rules text FOLDS the concentration loss into the
// DEX-save failure — "it must succeed on a Dexterity saving throw or have
// the Prone condition and lose Concentration" (2024 PHB / SRD 5.2; the disk
// row public/data/2024/spells.json carries the text verbatim; D&D Beyond /
// DungeonLib / Wikidot / Roll20 mirrors agree) — while the 2014 book keeps
// the CON save the SOLE concentration-loss path (the SRD sentence: DEX
// failure = "it falls prone"; the turn-start CON save per the official PHB
// errata V2.0 — the leg S249 landed). ONE discriminant for both lanes;
// absent rules ⇒ the settled 5e default (rulesFactory.js:27 idiom —
// `rules || '5e'`, `=== '2024'`).
const foldsConcentrationIntoDexFail = (rules) => rules === '2024';

// S297: the concentration-break idiom, shared by the THREE seams that break a
// target's concentration for Sleet Storm — the 2024 cast-lane fold, the 2024
// area-lane (turn-start) fold, and the 2014 CON leg. Read the sync-cache
// board, breakConcentration, and persist + notify + log ONLY when something
// was held (self-gating: a non-concentrating target breaks nothing — no
// storage write, no concentration_lost row). logTag names the calling lane's
// console.error prefix ('[sleetStorm]' cast vs '[sleetStormAreaSave]' area).
function breakSleetConcentration(campaignName, targetName, logTag) {
    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) return;
    const brokenSpell = breakConcentration(combatSummary, targetName);
    if (!brokenSpell) return;
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
    addEntry(campaignName, {
        type: 'concentration_lost',
        characterName: targetName,
        spellName: brokenSpell,
        reason: 'Sleet Storm spell',
        note: `${targetName} lost concentration on ${brokenSpell} due to Sleet Storm.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`${logTag} Error:`, e); });
}

// S297: the edition-conditional clause appended to the DEX-fail outcome
// prose. The 2014 book grants the failure Prone ONLY (both clauses empty —
// the turn-start CON save is the sole concentration-loss path); the 2024 text
// folds the loss in. Two verb forms: `lose` (after "become"/plural "are")
// vs `loses` (third-person singular — a named target).
function sleetOutcomeClauses(foldsConcentration) {
    return foldsConcentration
        ? { lose: ' and lose Concentration', loses: ' and loses Concentration' }
        : { lose: '', loses: '' };
}

/**
 * Sleet Storm spell handler (2014 + 2024 rulesets).
 * Mechanics:
 * - 150-foot range, 40-foot-tall 20-foot-radius Cylinder
 * - Heavily Obscured area, exposed flames doused
 * - Difficult Terrain in the Cylinder
 * - Concentration, up to 1 minute
 * - DEX save on entry or start of turn — Prone on failure. The 2024 text
 *   folds "and lose Concentration" into the same failure (S297); the 2014
 *   book makes the turn-start CON save the sole concentration-loss path.
 */

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);
    const casterName = playerStats.name;
    // S297: the cast ruleset discriminates the DEX-fail outcome faces — 2024
    // folds the concentration loss into the failure; 2014 grants Prone only
    // (the turn-start CON leg owns the loss). Same discriminant the zone
    // record's `rules` byte feeds the area lane (S249 stamp below).
    const foldsConcentration = foldsConcentrationIntoDexFail(playerStats.rules);
    const { lose, loses } = sleetOutcomeClauses(foldsConcentration);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return spellNoticePopup(action.name, 'No creatures in combat. Sleet Storm has no effect.');
    }

    // Get selected targets from metaCtx; if none, use all creatures
    const targets = resolveSelectedSpellTargets(cs, action);

    if (targets.length === 0) {
        return spellNoticePopup(action.name, 'No creatures selected for Sleet Storm.');
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'DEX',
        saveDc: dc,
        attackScope: 'aoe',
    });

    // Store sleet storm area tracking for recurring saves
    const trackingKey = `_sleetStorm_${casterName.replace(/\s+/g, '_')}`;
    setRuntimeValue(casterName, trackingKey, {
        caster: casterName,
        mapName: _mapName,
        campaignName,
        saveDc: dc,
        saveType: 'DEX',
        // S249 F2 (owner ruling 2026-12-23 — "all book written rules to be
        // honestly implemented"): the cast ruleset rides the zone record. The
        // turn-start CON leg (processSleetStormAreaSave) keys the 2014
        // "If a creature starts its turn in the spell's area and is
        // concentrating on a spell ... or lose concentration" save (official
        // PHB errata V2.0 text — media.wizards.com PH-Errata + D&D Beyond SA&E)
        // off it; the 2024 rows fold concentration loss into the DEX save
        // (silvariansnotes change-table: 2014 names "Dexterity, Constitution",
        // 2024 names "Dexterity" only) and carry NO CON leg. Absent field ⇒
        // the settled 5e default (rulesFactory.js:27 idiom) — never a guessed
        // ruleset. Raw provenance byte (the reader applies the default).
        rules: playerStats.rules,
        radius: 20, // 20-foot-radius cylinder
        timestamp: Date.now(),
        // #482 idiom (fixpass#663): the claim rides the SAME parse as the
        // zone clock below (auto.duration only — the sleet clock has no
        // spell-row leg; concentration owns the zone boundary). The ONLY
        // production dispatch is the service-synthesized envelope
        // (sleetStormService carries no duration), so a literal fallback
        // here would fire on EVERY cast and launder the missing byte into
        // a stored claim. Absent → NO claim (undefined drops on store
        // serialization).
        duration: auto.duration,
    }, campaignName);

    // Set expiration for the sleet storm area (webAreaSaveHandler /
    // stinkingCloudHandler twin, owner duration law AGENTS.md 2026-11-29):
    // ≥1-minute authored durations ('1_minute' disk text) arm the canonical
    // FINITE count at 1 round = 6 seconds — 1×10 = 10 rounds — carrying the
    // until:'combat' sweep marker (expirationQueue.js:9-26), so a new
    // initiative roll, short rest, or long rest drains the clock even before
    // the count matures. The 2026-10 rounds: Infinity sentinel is RETIRED —
    // never emitted or shadowed here. Sub-minute "N_rounds" still arms a
    // finite clock; unparseable/indefinite arms NO clock (MA-1215: never
    // invent one).
    const expiry = (() => {
        const lower = String(auto.duration || '').toLowerCase().replace(/_/g, ' ');
        const rounds = clauseDurationRounds(lower);
        if (rounds != null) return { rounds, until: null };
        const combatScoped = clauseDurationClock(lower);
        if (combatScoped) return combatScoped;
        return null;
    })();

    if (expiry) {
        addExpiration({ attackerName: casterName, targetName: casterName, effects: [
            { type: 'remove_sleet_storm_area', sleetKey: trackingKey }
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }

    // Register concentration for this spell
    registerSpellConcentration(campaignName, casterName, 'Sleet Storm', playerStats);

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // Check for prone immunity on each target individually
        if (isProneImmune(target)) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: casterName,
                abilityName: action.name,
                description: `${targetName} is immune to Sleet Storm (Prone immunity).`,
            }).catch((e) => { console.error("[sleetStorm] Error:", e); });
            results.push(`${targetName} is immune.`);
            savedCount++;
            continue;
        }

        // #34(iii) cast-time condition-immunity gate — the hoisted
        // sleetCastTargetIsImmune sibling (player-only, roster-resolved;
        // mirrors the turn-start area-save lane, beside the cs-row isProneImmune
        // face above). An immune creature is never put through the save: honest
        // skip row, no Prone.
        if (sleetCastTargetIsImmune(target, targetName, characters, campaignName)) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: casterName,
                abilityName: action.name,
                description: `${targetName} is immune to Sleet Storm (Prone immunity).`,
            }).catch((e) => { console.error("[sleetStorm] Error:", e); });
            results.push(`${targetName} is immune.`);
            savedCount++;
            continue;
        }

        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // producers (areaExecute 'sleet_storm', sleetStormService) stamp metaCtx { targets } or none.
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'DEX',
            saveDc: dc,
            dcSuccess: 'none',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            // S297: edition-aware face — the 2014 book grants Prone ONLY on
            // the DEX failure; the 2024 text folds the concentration loss in.
            description: `${casterName} casts Sleet Storm! ${targetName} must make a DEX save (DC ${dc}) or become Prone${lose}.`,
            promptId,
        }).catch((e) => { console.error("[sleetStorm] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await addTargetResult(campaignName, {
                targetName,
                saveResult: 'success',
                roll: saveResult.roll ?? 0,
                total: saveResult.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });
            addEntry(campaignName, {
                type: 'save_result',
                characterName: casterName,
                rollType: 'save-sleet-storm',
                targetName,
                saveDc: dc,
                saveType: 'DEX',
                success: true,
                description: `${targetName} succeeded on DEX save against Sleet Storm.`,
            }).catch((e) => { console.error("[sleetStorm] Error:", e); });
        } else {
            affectedCount++;
            await applySleetStormProneTarget({ campaignName, casterName, targetName, dc, saveResult, foldsConcentration });
            results.push(`${targetName} is Prone${loses}.`);
        }
    }

    const summary = affectedCount > 0
        ? `Sleet Storm affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Prone${lose}.`
        : `No creatures affected by Sleet Storm. ${savedCount} creature(s) saved.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: summary,
        },
    };
}

function isProneImmune(target) {
    const targetImmunities = target.weaknessesAndResistivities?.immunities || [];
    return Array.isArray(targetImmunities) && targetImmunities.some(
        imm => String(imm).toLowerCase() === 'prone'
    );
}

// Roster resolution for the cast-time immunity gate (#34(iii), fixpass #1046):
// the caller's characters roster (App computedCharacters, threaded as handle()'s
// 5th arg via areaExecute → executeHandler) per target, `computedStats ||
// character` — the stinkingCloudHandler.resolveCastTargetStats /
// expireStaleEffects.resolveTargetStats idiom (the runtime 'computedStats'
// bucket has NO producer; the threaded roster is the source).
function resolveCastTargetStats(targetName, characters) {
    const targetCharacter = (characters || []).find(ch => ch && ch.name === targetName);
    return targetCharacter?.computedStats || targetCharacter;
}

// #34(iii) cast-time condition-immunity gate (fixpass #1046) — mirrors the
// turn-start area-save lane (shouldSkipSleetAreaSave → playerIsImmuneToCondition
// 'prone') so CAST time and TURN START agree on the same immunity (the #995
// lane-divergence fix: the cast loop used to impose Prone on a creature the
// recurring lane would skip). Sits BESIDE the pre-existing cs-row isProneImmune
// face (complementary, not redundant). Player-only + roster-resolved stats (the
// stinking-cloud cast-gate idiom); hoisted to module scope to keep handle()
// under the complexity ceiling (the stinkingCloudHandler / compulsionHandler
// BATCH-2 hoist idiom).
function sleetCastTargetIsImmune(target, targetName, characters, campaignName) {
    if (target.type !== 'player') return false;
    return playerIsImmuneToCondition({
        conditionKey: 'prone',
        playerStats: resolveCastTargetStats(targetName, characters),
        getRuntimeValue,
        campaignName,
    });
}

async function applySleetStormProneTarget({ campaignName, casterName, targetName, dc, saveResult, foldsConcentration }) {
    const { loses } = sleetOutcomeClauses(foldsConcentration);

    // Apply Prone condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'prone');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'prone'], campaignName);

    // Store condition metadata with DC and ability for recurring DEX save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        prone: {
            ...(existingMeta.prone || {}),
            dc,
            ability: 'dex',
            source: 'sleet_storm',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['prone'],
        appliedDamage: 0,
    });

    // Add expiration for concentration — Prone removed when concentration breaks
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'prone' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // S297: the concentration break is the 2024 FOLD's job ONLY — the 2024
    // text grants "the Prone condition and lose Concentration" on the DEX
    // failure. The 2014 book makes the DEX failure PRONE-ONLY: the turn-start
    // CON save (processSleetStormConcentrationSave) is the SOLE
    // concentration-loss path, so NO break rides this leg for 2014. The break
    // idiom self-gates: a target holding nothing breaks nothing (no persist,
    // no concentration_lost row).
    if (foldsConcentration) {
        breakSleetConcentration(campaignName, targetName, '[sleetStorm]');
    }

    // Track the DEX-failed target on the caster's sleet list (PENDING-WIRING
    // bookkeeping — grep-verified never read; the break itself is edition-
    // gated above, so the list is a hit record, not a loss claim)
    const casterConcentrationKey = `_sleetStorm_concentration_${casterName.replace(/\s+/g, '_')}`;
    const existingConcentration = getRuntimeValue(casterName, casterConcentrationKey, campaignName) || [];
    const concentrationList = Array.isArray(existingConcentration) ? [...existingConcentration] : [];
    if (!concentrationList.includes(targetName)) {
        concentrationList.push(targetName);
        setRuntimeValue(casterName, casterConcentrationKey, concentrationList, campaignName);
    }

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Prone',
        reason: 'Sleet Storm spell',
        // S297: edition-aware face — 2014 states Prone only; the 2024 fold
        // states the book's full failure outcome.
        note: `${targetName} is Prone by Sleet Storm${loses}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[sleetStorm] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-sleet-storm',
        targetName,
        saveDc: dc,
        saveType: 'DEX',
        success: false,
        description: `${targetName} failed DEX save against Sleet Storm. Becomes Prone${loses}.`,
    }).catch((e) => { console.error("[sleetStorm] Error:", e); });

    // Track Sleet Storm effect with concentration duration for cleanup
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(targetEffects) ? [...targetEffects] : [];
    const sleetEffect = {
        target: targetName,
        effect: 'sleet_storm',
        source: casterName,
        conditions: ['prone'],
        dc: dc,
        duration: 'concentration',
        lostConcentration: true,
    };
    const existingIdx = effects.findIndex(
        te => te.target === targetName && te.effect === 'sleet_storm'
    );
    if (existingIdx >= 0) {
        effects[existingIdx] = sleetEffect;
    } else {
        effects.push(sleetEffect);
    }
    writeTargetEffectsBucket(effects, campaignName);
}

async function shouldSkipSleetAreaSave({ casterName, targetName, campaignName, mapName, tracking, targetStats }) {
    if (mapName) {
        try {
            const inArea = await isWithinRange(casterName, targetName, tracking.radius);
            if (!inArea) return true;
        } catch (error) {
            // If map data unavailable, proceed with save
            console.warn('[sleetStormHandler] Map data unavailable, proceeding with save:', error);
        }
    }

    const existingConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const isAlreadyProne = existingConditions.some(c => String(c).toLowerCase() === 'prone');
    if (isAlreadyProne) return true;

    // async getCombatContext MUST be awaited (greaseAreaSaveHandler twin, :140) —
    // an un-awaited Promise has no .creatures, so the player-immunity leg below
    // was structurally unreachable in production (bug 2026-11-23).
    const targetCharacter = (await getCombatContext(campaignName))?.creatures?.find(c => c.name === targetName);
    if (targetCharacter?.type === 'player') {
        // playerIsImmuneToCondition's contract reads the stats object it is
        // handed (immunities/allFeatures/name — see automationImmunities.js);
        // the targetStats param IS that stats object — the rules-derived
        // computedStats threaded by the expireStaleEffects sweep from the
        // caller's roster (`characters.find(...) → computedStats || character`,
        // the applyTurnStartGate sibling idiom). The old runtime `computedStats`
        // bucket read had NO producer, so the gate was data-starved for every
        // real PC (bug-zone-save-computedstats-bucket-has-no-producer, 2026-11-23).
        if (playerIsImmuneToCondition({
            conditionKey: 'prone',
            playerStats: targetStats,
            getRuntimeValue,
            campaignName,
        })) {
            return true;
        }
    }

    return false;
}

async function applySleetAreaSaveFailure(campaignName, casterName, targetName, saveResult, tracking) {
    // S297: the zone record's cast ruleset (S249 stamp) discriminates the
    // turn-start outcome — 2024 folds the concentration loss into the DEX
    // failure (break below); 2014 keeps the turn-start CON leg the sole loss
    // path (processSleetStormConcentrationSave), so NO break rides this leg.
    const foldsConcentration = foldsConcentrationIntoDexFail(tracking.rules);
    const { loses } = sleetOutcomeClauses(foldsConcentration);

    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'prone');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'prone'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['prone'],
        appliedDamage: 0,
    });

    // S297: the 2024 FOLD — the DEX failure grants the Prone condition AND
    // the concentration loss ("...or have the Prone condition and lose
    // Concentration" — 2024 text; the start-of-turn seam rides this lane).
    // The break idiom self-gates: a non-concentrating target breaks nothing
    // (no persist, no concentration_lost row). 2014/default: NO break here —
    // the pinned lane delta stands (the turn-start CON leg is the 2014
    // concentration-loss path), so the prose below must not claim one either.
    if (foldsConcentration) {
        breakSleetConcentration(campaignName, targetName, '[sleetStormAreaSave]');
    }

    // Track the DEX-failed target on the caster's sleet list (PENDING-WIRING
    // bookkeeping — grep-verified never read; a hit record, not a loss claim)
    const casterConcentrationKey = `_sleetStorm_concentration_${casterName.replace(/\s+/g, '_')}`;
    const existingConcentration = getRuntimeValue(casterName, casterConcentrationKey, campaignName) || [];
    const concentrationList = Array.isArray(existingConcentration) ? [...existingConcentration] : [];
    if (!concentrationList.includes(targetName)) {
        concentrationList.push(targetName);
        setRuntimeValue(casterName, casterConcentrationKey, concentrationList, campaignName);
    }

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-sleet-storm',
        targetName,
        saveDc: tracking.saveDc,
        saveType: tracking.saveType,
        success: false,
        // S297: edition-aware face — the 2014/default DEX failure states
        // Prone only (the CON leg's own rows carry the loss); the 2024 fold
        // states the book's full failure outcome (the break above runs).
        description: `${targetName} failed ${tracking.saveType} save against Sleet Storm. Becomes Prone${loses}.`,
    }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });
}

async function recordSleetAreaSaveSuccess(campaignName, casterName, targetName, saveResult, tracking) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-sleet-storm',
        targetName,
        saveDc: tracking.saveDc,
        saveType: tracking.saveType,
        success: true,
        description: `${targetName} succeeded on ${tracking.saveType} save against Sleet Storm.`,
    }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });
}

export async function processSleetStormAreaSave(casterName, targetName, campaignName, _mapName, targetStats) {
    const trackingKey = `_sleetStorm_${casterName.replace(/\s+/g, '_')}`;
    const tracking = getRuntimeValue(casterName, trackingKey, campaignName);

    if (!tracking || !tracking.saveDc) {
        return null;
    }

    if (await shouldSkipSleetAreaSave({ casterName, targetName, campaignName, mapName: _mapName, tracking, targetStats })) {
        return null;
    }

    // S297: the zone record's cast ruleset discriminates the turn-start
    // outcome faces — 2024 folds the concentration loss into the DEX failure
    // (applySleetAreaSaveFailure breaks); 2014 states Prone only (the CON leg
    // below owns the loss). Same discriminant as the cast lane (S249 stamp).
    const foldsConcentration = foldsConcentrationIntoDexFail(tracking.rules);
    const { lose, loses } = sleetOutcomeClauses(foldsConcentration);

    // fixpass#442 (grease-twin idiom, greaseAreaSaveHandler :276/:284): the
    // area lane FORWARDS tracking.saveType — a raw ability token, no registry
    // derivation — into the listener, both log rows and every prose surface.
    // The sole producer (handle :68) writes 'DEX' (the 2024 rows author
    // saveType:'DEX'; the 5e row authors no automation), so prod bytes are
    // unchanged. The CONDITION prose is EDITION-AWARE (S297): the 2024 fold
    // states the loss; the 2014/default face states Prone only — the old
    // ":2485 hardcoded condition-prose" note is retired with this fix.
    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: tracking.saveType,
        saveDc: tracking.saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Sleet Storm',
        description: `${targetName} must make a ${tracking.saveType} save (DC ${tracking.saveDc}) or become Prone${lose} (Sleet Storm area).`,
        promptId,
    }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });

    const saveResult = await promise;

    if (!saveResult.success) {
        await applySleetAreaSaveFailure(campaignName, casterName, targetName, saveResult, tracking);
    } else {
        await recordSleetAreaSaveSuccess(campaignName, casterName, targetName, saveResult, tracking);
    }

    // S249 F2 (owner ruling 2026-12-23 — "all book written rules to be
    // honestly implemented"): the 2014 CON-save leg #1273 F2 found
    // unimplemented. The 2024 rows fold concentration loss into the DEX save
    // (no separate CON save in the 2024 text — S297: the fold's break rides
    // applySleetAreaSaveFailure) — the CON leg is 2014-only, keyed off the
    // zone record's cast ruleset (absent ⇒ the settled 5e default,
    // rulesFactory.js:27 idiom).
    const conSaveResult = !foldsConcentration
        ? await processSleetStormConcentrationSave({ casterName, targetName, campaignName, tracking })
        : null;

    // The CON clause rides the popup ONLY when the leg fired (concentrating
    // 2014 target) — every non-concentrating / 2024 face stays byte-identical.
    const conClause = conSaveResult == null ? ''
        : conSaveResult.success
            ? ` ${targetName} succeeded the CON save (DC ${tracking.saveDc}) — keeps Concentration.`
            : ` ${targetName} failed the CON save (DC ${tracking.saveDc}) — loses Concentration.`;

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Sleet Storm',
            // S297: edition-aware face — the 2014/default DEX failure states
            // Prone only (the CON clause above carries the loss); the 2024
            // fold states the book's full outcome (the break ran above).
            description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} the ${tracking.saveType} save (DC ${tracking.saveDc}). ${!saveResult.success ? `Becomes Prone${loses}.` : 'Unaffected.'}${conClause}`,
        },
    };
}

// S249 F2 (owner ruling 2026-12-23 — "all book written rules to be honestly
// implemented and accurate to those rules"): the 2014 CON-save leg the #1273
// F2 census found unimplemented ("unimplemented in any lane").
//
// BOOK VERIFY (the #1273 trigger ambiguity, settled): the SRD 5.1 sentence
// carries NO explicit trigger seam — "If a creature is concentrating in the
// spell's area, the creature must make a successful constitution saving throw
// against your spell save DC or lose concentration." (open5e wotc-srd / PHB
// 276 + silvariansnotes SRD 5.1, both verbatim). The OFFICIAL PHB ERRATA
// settles it: V2.0 (November 2018 — media.wizards.com/2018/dnd/downloads/
// PH-Errata.pdf; re-published 2020; the D&D Beyond "Sage Advice & Errata —
// Player's Handbook 2014" source; dndbeyond/wikidot/blackcitadelrpg/tabrpg
// mirrors all carry the errata text): "Sleet Storm (p. 276). The start of the
// third paragraph now reads, 'If a creature STARTS ITS TURN in the spell's
// area and is concentrating on a spell, the creature must make ...'" — the
// save fires at the TURN-START seam (rpg.stackexchange 151371 accepted answer:
// "Just walking in and out won't be a problem. It's only an issue that forces
// a concentration save if they start their turn in the spell's area."),
// failure LOSES concentration, success KEEPS it. The 2024 rewrite folded the
// CON save into the DEX save (silvariansnotes change-table: 2014 names
// "Dexterity, Constitution", 2024 names "Dexterity" only) — so the leg is
// 2014-only (the caller gates on tracking.rules).
//
// Seam: the leg rides THIS lane's turn-start seam (the landed caster-turn
// initiative approximation — areaSave header, re-verified 2026-11-27) and the
// lane's landed enumeration (the sleet_storm te targets the sweep forces).
// NOT concentrating ⇒ no leg (the book threatens only concentrating creatures
// — the raw read is the combatSummary creature row's .concentration). Prone
// targets never reach here: the lane's landed already-prone skip gate stands
// (a prone concentrating creature faces the CON save once standing — reported
// limitation of the pinned skip law). Break idiom: the shared
// breakSleetConcentration helper — sync-cache board, breakConcentration,
// storage.set persist, combat-summary-updated event, concentration_lost row.
async function processSleetStormConcentrationSave({ casterName, targetName, campaignName, tracking }) {
    const cs = await getCombatContext(campaignName);
    const targetRow = cs?.creatures?.find(c => c.name === targetName);
    if (!targetRow?.concentration) return null;

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc: tracking.saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Sleet Storm',
        description: `${targetName} is concentrating in the Sleet Storm area and must make a CON save (DC ${tracking.saveDc}) or lose concentration.`,
        promptId,
    }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });

    const saveResult = await promise;

    if (!saveResult.success) {
        // Break — the shared idiom (breakSleetConcentration): the sync cache
        // board is the break/persist surface (getCombatContext above is the
        // lane's established async READ surface — two landed surfaces, each
        // doing what it already does elsewhere).
        breakSleetConcentration(campaignName, targetName, '[sleetStormAreaSave]');
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-sleet-storm',
            targetName,
            saveDc: tracking.saveDc,
            saveType: 'CON',
            success: false,
            description: `${targetName} failed CON save against Sleet Storm. Loses concentration.`,
        }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });
    } else {
        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-sleet-storm',
            targetName,
            saveDc: tracking.saveDc,
            saveType: 'CON',
            success: true,
            description: `${targetName} succeeded on CON save against Sleet Storm. Keeps concentration.`,
        }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });
    }

    return saveResult;
}
