import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { playerIsImmuneToCondition } from '../../../combat/automation/automationImmunities.js';
import { getEffectDefinition, registerTargetEffect } from '../../../combat/conditions/targetEffectDefinitions.js';
import { spellNoticePopup, resolveSelectedSpellTargets, registerSpellConcentration } from './areaSpellUtils.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock) for the
// PER-TARGET Poisoned leg: Stinking Cloud authored 'Up to 1 minute' (disk 5e
// spells.json, concentration:true) / 2024 'Concentration, up to 1 minute' ⇒
// {rounds:10, until:'combat'} (canonical parser ×10). BACKSTOP ONLY — the
// concentration te + clearPendingExpirations (concentrationService.js:289)
// remain the primary ender; first seam wins. The zone-tracking clock above
// keeps its own derived expiry (untouched).
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Concentration, up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

/**
 * Stinking Cloud spell handler.
 * Mechanics:
 * - 20-foot-radius Sphere of yellow, nauseating gas, Heavily Obscured
 * - Concentration, up to 1 minute
 * - CON save or Poisoned condition until end of current turn
 * - While Poisoned by Stinking Cloud: can't take Action or Bonus Action
 *   (consumed via the 'no_action_and_bonus_action' te → cannotAct gates)
 * - Zone tracking lives under `_stinkingCloud_<caster>` on the caster's store
 *   (SP-108 sleetStorm pattern): expireStaleEffects Phase 4 re-forces a CON
 *   save at each creature's TURN START while its stinking_cloud te persists.
 * - applyStinkingCloudTurnEnd sheds Poisoned + the action block at the end of
 *   the affected creature's own turn ("until the end of the current turn").
 * - Expires on concentration loss (concentration sweep of the duration:
 *   'concentration' tes), initiative roll, short rest, long rest
 * - Strong wind (Gust of Wind) disperses the cloud (unmodellable — no wind
 *   consumer exists in this engine)
 */

const BLOCK_TE_EFFECT = 'no_action_and_bonus_action';

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Stinking Cloud rows (BOTH
// rulesets) author top-level duration only ('Up to 1 minute' 5e /
// 'Concentration, up to 1 minute' 2024 — no stinking_cloud automation row),
// and BOTH production lanes now carry it: the service envelope threads
// spell.duration onto the synthesized automation, and the sheet-chooser lane
// (useSimpleSpellHandlers areaAction) threads the sheet row as the spell leg.
// The retired `|| 'Concentration, up to 1 minute'` tail fabricating the
// duration on a duration-less (corrupt) row is DELETED.
function resolveStinkingCloudDuration(auto, action) {
    const duration = auto?.duration || action?.spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// handle() IS the applier here (single call site — no separate apply leg, no
// picker popup; the aoe_condition_results popup is the RESULT face, not a
// picker), and it runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE spec.run
// → runStinkingCloud → executeHandler → handle(); the SIMPLE_SPELL_SPECS
// stinkingCloud spec). The W13=A refusal row (logFeatureRefusal — its "Nothing
// spent." tail at refusalLog.js:44 is TRUE only BEFORE a spend) would be a
// FALSE claim here. Loud console.error + honest popup carrying NO spend claim +
// ZERO writes (no zone tracking, no te stamps, no clock, no saves, no log) —
// the #1153 post-spend reference shape (one row class → one shape).
function refuseMissingStinkingCloudDuration(action) {
    console.error('[stinkingCloudHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

/**
 * Remove the Poisoned condition and the no_action_and_bonus_action block te
 * for a creature at the END of its own turn (SP-111 "until the end of the
 * current turn"). Only fires when the creature carries a stinking_cloud zone
 * te from a live cloud — manual/GM poison is never auto-shed here.
 * Idempotent: only writes/logs when state is actually present.
 */
export async function applyStinkingCloudTurnEnd(campaignName, targetName) {
    if (!targetName) return;

    const tes = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    if (!Array.isArray(tes)) return;
    const hasCloud = tes.some(te => te && te.effect === 'stinking_cloud' && te.target === targetName);
    if (!hasCloud) return;

    const remaining = tes.filter(te => !(te && te.effect === BLOCK_TE_EFFECT && te.target === targetName));
    if (remaining.length !== tes.length) {
        await writeTargetEffectsBucket(remaining, campaignName);
    }

    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    if (conditions.some(c => String(c).toLowerCase() === 'poisoned')) {
        await setRuntimeValue(targetName, 'activeConditions',
            conditions.filter(c => String(c).toLowerCase() !== 'poisoned'), campaignName);
        addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: 'Poisoned',
            reason: 'Stinking Cloud (end of current turn)',
            timestamp: Date.now(),
        }).catch((e) => { console.error('[stinkingCloudTurnEnd] Error:', e); });
    }
}

/**
 * Recurring turn-start CON save for a creature starting its turn inside the
 * Stinking Cloud zone (SP-108 sleetStorm processSleetStormAreaSave mirror).
 * Called from expireStaleEffects Phase 4 at each creature's turn start.
 */
// Poison immunity (or no need to breathe) = automatic success. SHARED by BOTH
// lanes: the turn-start sweep below AND the cast-time handle() per-target gate
// (bug-stinking-cloud-cast-applies-poison-to-immune-creature, 2026-11-24 — the
// cast lane used to consult ONLY the cs-row weaknessesAndResistivities, a
// monster-data field absent from the minimal PC stub rows, so the two sibling
// lanes disagreed about the same immunity).
async function stinkingCloudTargetImmune(targetCreature, targetName, campaignName, targetStats) {
    const targetImmunities = targetCreature?.weaknessesAndResistivities?.immunities || [];
    if (Array.isArray(targetImmunities) && targetImmunities.some(imm => String(imm).toLowerCase() === 'poison')) {
        return true;
    }
    if (targetCreature?.type !== 'player') return false;
    // The targetStats param IS the stats object playerIsImmuneToCondition reads
    // (top-level immunities/allFeatures/name — automationImmunities.js): the
    // rules-derived computedStats threaded by the expireStaleEffects sweep from
    // the caller's roster (`characters.find(...) → computedStats || character`,
    // the applyTurnStartGate sibling idiom). The old runtime `computedStats`
    // bucket read had NO producer, so the gate was data-starved for every real
    // PC (bug-zone-save-computedstats-bucket-has-no-producer, 2026-11-23).
    return playerIsImmuneToCondition({
        conditionKey: 'poisoned',
        playerStats: targetStats,
        getRuntimeValue,
        campaignName,
    });
}

export async function processStinkingCloudAreaSave(casterName, targetName, campaignName, _mapName, targetStats) {
    const trackingKey = `_stinkingCloud_${casterName.replace(/\s+/g, '_')}`;
    const tracking = getRuntimeValue(casterName, trackingKey, campaignName);

    if (!tracking || !tracking.saveDc) {
        return null;
    }

    if (_mapName) {
        try {
            const inArea = await isWithinRange(casterName, targetName, tracking.radius || 20);
            if (!inArea) return null;
        } catch (error) {
            // If map data unavailable, proceed with save
            console.warn('[stinkingCloudHandler] Map data unavailable, proceeding with save:', error);
        }
    }

    const targetCreature = (await getCombatContext(campaignName))?.creatures?.find(c => c.name === targetName);

    if (await stinkingCloudTargetImmune(targetCreature, targetName, campaignName, targetStats)) {
        return null;
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc: tracking.saveDc,
        dcSuccess: 'none',
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Stinking Cloud',
        description: `${targetName} starts its turn in Stinking Cloud and must make a CON save (DC ${tracking.saveDc}) or become Poisoned until the end of the current turn (can't take an Action or Bonus Action).`,
        promptId,
    }).catch((e) => { console.error("[stinkingCloudAreaSave] Error:", e); });

    const saveResult = await promise;

    if (!saveResult.success) {
        await applyStinkingCloudPoison(campaignName, casterName, targetName, tracking.saveDc, saveResult);
    } else {
        await clearStinkingCloudPoison(campaignName, casterName, targetName, tracking.saveDc, saveResult);
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Stinking Cloud',
            description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} the CON save (DC ${tracking.saveDc}) at turn start. ${saveResult.success ? 'Unaffected.' : 'Poisoned until the end of the current turn — can\'t take an Action or Bonus Action.'}`,
        },
    };
}

async function applyStinkingCloudPoison(campaignName, casterName, targetName, saveDc, saveResult) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'poisoned');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'poisoned'], campaignName);

    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        poisoned: {
            ...(existingMeta.poisoned || {}),
            dc: saveDc,
            ability: 'con',
            source: 'stinking_cloud',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['poisoned'],
        appliedDamage: 0,
    });

    if (!getEffectDefinition(BLOCK_TE_EFFECT)) {
        console.error(`[stinkingCloudHandler] "${BLOCK_TE_EFFECT}" missing from targetEffectDefinitions registry`);
    }
    registerTargetEffect(campaignName, targetName, BLOCK_TE_EFFECT, casterName, {
        duration: 'until_end_of_current_turn',
        reason: 'Poisoned by Stinking Cloud (can\'t take an Action or Bonus Action)',
    });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-stinking-cloud',
        targetName,
        saveDc,
        saveType: 'CON',
        success: false,
        description: `${targetName} failed its turn-start CON save (DC ${saveDc}) against Stinking Cloud and is Poisoned until the end of the current turn — can't take an Action or Bonus Action.`,
    }).catch((e) => { console.error("[stinkingCloudAreaSave] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Poisoned',
        reason: 'Stinking Cloud (turn start)',
        note: `${targetName} is Poisoned by Stinking Cloud. While Poisoned, the creature can't take an Action or Bonus Action.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[stinkingCloudAreaSave] Error:", e); });
}

async function clearStinkingCloudPoison(campaignName, casterName, targetName, saveDc, saveResult) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    if (conditions.some(c => String(c).toLowerCase() === 'poisoned')) {
        setRuntimeValue(targetName, 'activeConditions',
            conditions.filter(c => String(c).toLowerCase() !== 'poisoned'), campaignName);
        addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: 'Poisoned',
            reason: 'Stinking Cloud (turn-start save succeeded)',
            timestamp: Date.now(),
        }).catch((e) => { console.error("[stinkingCloudAreaSave] Error:", e); });
    }

    const tes = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const remaining = tes.filter(te => !(te.effect === BLOCK_TE_EFFECT && te.target === targetName && te.source === casterName));
    if (remaining.length !== tes.length) {
        await writeTargetEffectsBucket(remaining, campaignName);
    }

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
        rollType: 'save-stinking-cloud',
        targetName,
        saveDc,
        saveType: 'CON',
        success: true,
        description: `${targetName} succeeded on its turn-start CON save (DC ${saveDc}) against Stinking Cloud.`,
    }).catch((e) => { console.error("[stinkingCloudAreaSave] Error:", e); });
}

// Roster resolution for the cast-time immunity gate: the caller's characters
// roster (App computedCharacters) per target, `computedStats || character` —
// the expireStaleEffects.resolveTargetStats / sleepService.playerSleepImmunity
// idiom (hoisted to module scope: handle() sits at the complexity ceiling).
function resolveCastTargetStats(targetName, characters) {
    const targetCharacter = (characters || []).find(ch => ch && ch.name === targetName);
    return targetCharacter?.computedStats || targetCharacter;
}

// Results-face record for one adjudicated save (improve-condition-aoe-results-face):
// same numbers the save_result log row carries, shaped for the shared
// ResultsSummaryModal rows (saveEquationText seam). Hoisted module-level:
// handle() sits at the complexity ceiling and the ?? defaults would tip it.
function buildSaveResultRecord(targetName, saveResult) {
    return {
        targetName,
        success: saveResult.success === true,
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        saveBonus: saveResult.saveBonus ?? 0,
        conditionApplied: saveResult.success !== true,
    };
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};

    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), so the retired fabricated
    // 'Concentration, up to 1 minute' never launders onto the zone tracking
    // claim or the zone clock (the #1082 idiom).
    const duration = resolveStinkingCloudDuration(auto, action);
    if (!duration) return refuseMissingStinkingCloudDuration(action);

    const dc = buildSaveDc(auto, playerStats);
    const casterName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return spellNoticePopup(action.name, 'No creatures in combat. Stinking Cloud has no effect.');
    }

    // Get selected targets from metaCtx; if none, use all creatures
    const targets = resolveSelectedSpellTargets(cs, action);

    if (targets.length === 0) {
        return spellNoticePopup(action.name, 'No creatures selected for Stinking Cloud.');
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'CON',
        saveDc: dc,
        attackScope: 'aoe',
    });

    // Store the cloud zone area for recurring turn-start saves
    // (SP-108 sleetStorm `_sleetStorm_<caster>` pattern).
    const trackingKey = `_stinkingCloud_${casterName.replace(/\s+/g, '_')}`;
    setRuntimeValue(casterName, trackingKey, {
        caster: casterName,
        mapName: _mapName,
        campaignName,
        saveDc: dc,
        saveType: 'CON',
        radius: 20, // 20-foot-radius sphere
        timestamp: Date.now(),
        // Class A #1089: the claim rides the validate-first-PROVEN duration
        // (resolveStinkingCloudDuration above — auto.duration threaded by the
        // service envelope, or the sheet row's spell leg). The #482 idiom
        // (fixpass#663) honest-absence shape is superseded: a row without a
        // duration now REFUSES at the guard above (zero writes), so this row
        // always carries the authored byte — never a laundered literal.
        duration,
    }, campaignName);

    // Expiration: the zone's authored duration drives ONE merged clock.
    // ≥1 minute ("Concentration, up to 1 minute") arms the canonical FINITE
    // owner-law count — 10 rounds at 1 round = 6 seconds — carrying the
    // until:'combat' sweep marker (AGENTS.md 2026-11-29): the round seams
    // mature the count and sweepCombatScopedExpirations drains it earlier at
    // a new initiative roll, short rest, or long rest (the tracking key +
    // zone tes ride the same entry); concentration loss sweeps the
    // 'concentration' tes separately via cleanupConcentrationEffects.
    const expiry = resolveStinkingCloudDurationExpiry(duration);

    if (expiry) {
        addExpiration({ attackerName: casterName, targetName: casterName, effects: [
            { type: 'clear_runtime_value', creatureName: casterName, key: trackingKey },
            { type: 'remove_target_effect', effectKey: 'stinking_cloud', source: casterName },
            { type: 'remove_target_effect', effectKey: BLOCK_TE_EFFECT, source: casterName },
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }

    registerSpellConcentration(campaignName, casterName, 'Stinking Cloud', playerStats);

    let affectedCount = 0;
    let savedCount = 0;
    let immuneCount = 0;
    const results = [];
    // Results-face records (improve-condition-aoe-results-face, 2026-11-24): one
    // per adjudicated/skipped target, in the shape the shared condition-lane
    // Results face renders (AOEConditionModal.subcomponents ResultsSummaryModal —
    // `.abjure-result` rows via saveEquationText). Display-only sibling of the
    // save_result log rows; the machine truth (tes, conditions, logs) is untouched.
    const saveResultRecords = [];

    // Cast-time entry adjudication — INTENTIONAL, LOAD-BEARING (#1021
    // verify-first 2026-12-21 — RATIFIED + recorded, zero behavior change):
    // the failing branch (applyCloudPoisonedTarget) is the SOLE production
    // writer of the per-target stinking_cloud zone te — the membership marker
    // BOTH dedicated lanes key off (turn-start sweep: expireStaleEffects
    // Phase 4 filters te.effect === 'stinking_cloud' per target; turn-end
    // shed: applyStinkingCloudTurnEnd's hasCloud gate). Removing it would
    // darken both tested lanes. Book deviation RECORDED, not hidden: BOTH
    // editions pin the save at TURN START only (2014 PHB p. 278 "…at the
    // start of its turn…"; 2024 PHB p. 320 "Each creature that starts its
    // turn in the Sphere…") — no cast-time save is pinned; the cast-time
    // application is the ratified tradeoff keeping the lane alive. A book-true
    // redesign (stamp membership at cast, no cast save) flips the
    // aoe_condition_results contract + sweep/shed entry semantics = owner
    // semantics call (#995 zone-stamp design), never a free removal.
    for (const target of targets) {
        const targetName = target.name;

        // Check immunity on each target individually through the SAME gate the
        // turn-start sweep runs: cs-row Poison damage immunity (monsters) OR,
        // for players, the immunity registry (playerIsImmuneToCondition) against
        // the roster-resolved PlayerStats (resolveCastTargetStats, threaded as
        // handle()'s 5th arg). An immune creature is never put through the save:
        // honest skip row, no Poisoned condition, no te rows.
        if (await stinkingCloudTargetImmune(target, targetName, campaignName, resolveCastTargetStats(targetName, characters))) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: casterName,
                abilityName: action.name,
                description: `${targetName} is immune to Stinking Cloud (Poison immunity).`,
            }).catch((e) => { console.error("[stinkingCloud] Error:", e); });
            results.push(`${targetName} is immune.`);
            saveResultRecords.push({ targetName, success: true, immune: true, roll: null, total: 0, saveBonus: 0, conditionApplied: false });
            immuneCount++;
            continue;
        }

        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // producers (runStinkingCloud, stinkingCloudService) stamp metaCtx { targets } or none.
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: 'CON',
            saveDc: dc,
            dcSuccess: 'none',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: action.name,
            description: `${casterName} casts Stinking Cloud! ${targetName} must make a CON save (DC ${dc}) or become Poisoned.`,
            promptId,
        }).catch((e) => { console.error("[stinkingCloud] Error:", e); });

        const saveResult = await promise;
        saveResultRecords.push(buildSaveResultRecord(targetName, saveResult));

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
                rollType: 'save-stinking-cloud',
                targetName,
                saveDc: dc,
                saveType: 'CON',
                success: true,
                description: `${targetName} succeeded on CON save against Stinking Cloud.`,
            }).catch((e) => { console.error("[stinkingCloud] Error:", e); });
        } else {
            affectedCount++;
            await applyCloudPoisonedTarget(campaignName, casterName, targetName, dc, saveResult);
            results.push(`${targetName} is Poisoned.`);
        }
    }

    // Results-face payload (improve-condition-aoe-results-face): the sheet-cast
    // chooser lane (SIMPLE_SPELL_SPECS → runStinkingCloud) hands this to the
    // shared popup transport; CharSheet.modals renderPopup routes the type to
    // the condition lane's ResultsSummaryModal (`.abjure-result` rows,
    // saveEquationText equations, honest Poisoned/unaffected/immune copy — no
    // damage or halving claims). Early refusal pops stay plain automation_info.
    return {
        type: 'popup',
        payload: {
            type: 'aoe_condition_results',
            name: action.name,
            description: buildStinkingCloudSummary(affectedCount, savedCount, immuneCount, results),
            conditionLabel: 'Poisoned',
            saveDc: dc,
            results: saveResultRecords,
        },
    };
}

// Expiration clock for the zone (webAreaSaveHandler.parseWebDurationExpiry
// twin, owner duration law AGENTS.md 2026-11-29): takes the
// validate-first-PROVEN duration (resolveStinkingCloudDuration — the #1089
// guard refuses a row without one, so the retired `|| 'Concentration, up to
// 1 minute'` fabrication tail is GONE). The authored duration is ≥1 MINUTE
// ('Concentration, up to 1 minute' — disk 5e spells.json "Up to 1 minute" /
// 2024 spells.json "Concentration, up to 1 minute", the sleetStorm sibling
// mirrors this lane), so it arms the canonical FINITE count at 1 round = 6
// seconds — 1×10 = 10 rounds — carrying the until:'combat' sweep marker
// (expirationQueue.js:9-26): a new initiative roll, short rest, or long rest
// drains the clock even before the count matures, whichever seam hits first
// wins. The 2026-10 rounds: Infinity sentinel is RETIRED — never emitted or
// shadowed here. Sub-minute "N rounds" still arms a finite clock;
// indefinite/unparseable text arms NO clock (MA-1215: never invent one) — the
// concentration-loss sweep (cleanupConcentrationEffects) owns that boundary.
function resolveStinkingCloudDurationExpiry(duration) {
    const lower = duration.toLowerCase().replace(/_/g, ' ');
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    return null;
}

function buildStinkingCloudSummary(affectedCount, savedCount, immuneCount, results) {
    const immuneNote = immuneCount > 0 ? `${immuneCount} creature(s) immune.` : '';
    if (affectedCount > 0) {
        return `Stinking Cloud affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. ${immuneNote} Affected creatures are Poisoned (can't take Actions or Bonus Actions) until the end of their current turn.`;
    }
    return `No creatures affected by Stinking Cloud. ${savedCount} creature(s) saved. ${immuneNote}`;
}

async function applyCloudPoisonedTarget(campaignName, casterName, targetName, dc, saveResult) {
    // Apply Poisoned condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'poisoned');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'poisoned'], campaignName);

    // Store condition metadata with DC and ability for recurring CON save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        poisoned: {
            ...(existingMeta.poisoned || {}),
            dc,
            ability: 'con',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['poisoned'],
        appliedDamage: 0,
    });

    // Add expiration for concentration — Poisoned removed when concentration breaks
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'poisoned' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    // Note: initiative-rolled event has nothing to do with turn/round expiration.
    // It fires once at the start of a new combat to reset once-per-combat trackers.
    // Turn/round-based expiration is handled by expireStaleEffects in the initiative component.

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Poisoned',
        reason: 'Stinking Cloud spell',
        note: `${targetName} is Poisoned by Stinking Cloud. While Poisoned, the creature can't take an Action or Bonus Action.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[stinkingCloud] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-stinking-cloud',
        targetName,
        saveDc: dc,
        saveType: 'CON',
        success: false,
        description: `${targetName} failed CON save against Stinking Cloud and is Poisoned.`,
    }).catch((e) => { console.error("[stinkingCloud] Error:", e); });

    // Track Stinking Cloud effect with concentration duration for cleanup
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const effects = Array.isArray(targetEffects) ? [...targetEffects] : [];
    const stinkingEffect = {
        target: targetName,
        effect: 'stinking_cloud',
        source: casterName,
        conditions: ['poisoned'],
        dc: dc,
        duration: 'concentration',
    };
    const existingIdx = effects.findIndex(
        te => te.target === targetName && te.effect === 'stinking_cloud'
    );
    if (existingIdx >= 0) {
        effects[existingIdx] = stinkingEffect;
    } else {
        effects.push(stinkingEffect);
    }
    await writeTargetEffectsBucket(effects, campaignName);

    // Poisoned-in-this-way rider: block Action + Bonus Action until the
    // end of the current turn (consumed by computeConditionEffects →
    // cannotAct gates; shed at turn end by applyStinkingCloudTurnEnd).
    if (!getEffectDefinition(BLOCK_TE_EFFECT)) {
        console.error(`[stinkingCloudHandler] "${BLOCK_TE_EFFECT}" missing from targetEffectDefinitions registry`);
    }
    registerTargetEffect(campaignName, targetName, BLOCK_TE_EFFECT, casterName, {
        duration: 'until_end_of_current_turn',
        reason: 'Poisoned by Stinking Cloud (can\'t take an Action or Bonus Action)',
    });
}
