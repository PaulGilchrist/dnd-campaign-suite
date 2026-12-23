import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addEntry } from '../../../ui/logService.js';

import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { playerIsImmuneToCondition } from '../../../combat/automation/automationImmunities.js';
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';
import { spellNoticePopup, resolveSelectedSpellTargets, registerSpellConcentration } from './areaSpellUtils.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

/**
 * Web spell handler for 2024 ruleset.
 * Mechanics:
 * - 60-foot range, 20-foot Cube of sticky webbing
 * - Concentration, up to 1 hour
 * - DEX save at cast for every creature in the area — Restrained on failure
 * - Zone tracking lives under `_web_<caster>` on the caster's store
 *   (SP-108 sleetStorm pattern); a `web` zone te marks every creature in the
 *   area. expireStaleEffects Phase 5 re-forces a recurring STR save at each
 *   carrier's TURN START — Restrained on failure; success leaves it free.
 *   Already-Restrained creatures skip the recurring save (breaking free via
 *   a STR (Athletics) action is a GM-adjudicated residual).
 * - Expires when its authored clock drains — the Web rows' ≥1-hour authors
 *   land on the 'rest' ladder rung (600 rounds + until:'rest': a short OR long
 *   rest drains it, an initiative roll NEVER does — see the sweep-class note
 *   below) — or when concentration breaks (duration:'concentration' te sweep).
 * Accepted gaps (no consumers in this engine): Difficult Terrain / Lightly
 * Obscured prose, STR (Athletics) break-free modal, anchoring/collapse,
 * flammability / 2d4 fire / burn-away.
 */

// Cast-time DEX save succeeded: record the outcome + log row.
async function saveSuccess({ campaignName, casterName, targetName, dc, saveResult, saveType, rollType, successDescription }) {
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
        rollType,
        targetName,
        saveDc: dc,
        saveType,
        success: true,
        description: successDescription,
    }).catch((e) => { console.error("[web] Error:", e); });
}

function stampWebZoneEffects(campaignName, casterName, targets, dc) {
    const storedZoneEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const zoneEffects = Array.isArray(storedZoneEffects) ? [...storedZoneEffects] : [];
    for (const zoneTarget of targets) {
        const webEffect = {
            target: zoneTarget.name,
            effect: 'web',
            source: casterName,
            dc: dc,
            duration: 'concentration',
        };
        const existingIdx = zoneEffects.findIndex(
            te => te.target === zoneTarget.name && te.effect === 'web' && te.source === casterName
        );
        if (existingIdx >= 0) {
            zoneEffects[existingIdx] = webEffect;
        } else {
            zoneEffects.push(webEffect);
        }
    }
    writeTargetEffectsBucket(zoneEffects, campaignName);
}

// Class A #1082 (the #1078 duration sibling — shieldOfFaithHandler
// resolveShieldOfFaithDuration / refuseMissingShieldOfFaithDuration idiom,
// VERBATIM shape): the validated duration face (null = corrupt/missing — the
// caller refuses loudly, never fabricates). The disk Web rows (BOTH rulesets)
// author the duration on the web_area_save automation entry ('Concentration,
// up to 1 hour'), and the chooser lane threads the sheet row (action.spell.
// duration) — so a row missing BOTH legs is corrupt: the retired
// `auto.duration || action.spell?.duration || 'Concentration, up to 1 hour'`
// tails silently fabricated the duration into the zone tracking store AND the
// {600,'rest'} expiry clock.
function resolveWebDuration(action) {
    const auto = action.automation || {};
    const duration = auto.duration || action.spell?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// handle() IS the applier here (single call site — no separate apply leg, no
// picker popup), and it runs AFTER the gated confirm lane pays the slot
// (useConfirmableFlow createConfirmHandler → prepareSpellCast BEFORE spec.run
// → areaExecute → executeHandler → handle(); the SIMPLE_SPELL_SPECS web spec).
// The W13=A refusal row (logFeatureRefusal — its "Nothing spent." tail at
// refusalLog.js:44 is TRUE only BEFORE a spend) would be a FALSE claim here.
// Loud console.error + honest popup carrying NO spend claim + ZERO writes (no
// zone tracking, no te stamps, no clock, no saves, no log) — the #1153
// post-spend reference shape (one row class → one shape).
function refuseMissingWebDuration(action) {
    console.error('[webAreaSaveHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Duration → expiry-clock for the Web zone and its Restrained clocks.
// OWNER DURATION LAW (AGENTS.md restated 2026-11-29 — supersedes policy T3):
// authored durations ≥1 MINUTE store the canonical FINITE count at 1 round =
// 6 seconds (the disk Web durations — 5e 'Up to 1 hour' / 2024
// 'Concentration, up to 1 hour' — convert to 1×600 = 600 rounds) AND the
// UNIVERSAL ELAPSED-TIME LADDER class from sweepClassForRounds (lane C: the
// Web rows' ≥1 HOUR authors ⇒ until:'rest' — a short OR long rest drains
// the clock even before its count matures, an initiative roll NEVER does;
// the fix#31-era blanket until:'combat' is REVERSED), whichever seam hits
// first wins. Re-uses the canonical parsers from zoneDurationClock.js
// (armDurationClockIfEnforced rides the same shape); the 2026-10
// rounds: Infinity sentinel is RETIRED — never emitted or shadowed here.
// Indefinite/unparseable duration ⇒ no clock at all (concentration te
// sweep owns that boundary; MA-1215: never invent a clock).
function parseWebDurationExpiry(duration) {
    // Class A #1082: the caller's validate-first-proven duration (the retired
    // `|| 'Concentration, up to 1 hour'` fabrication is DELETED — a missing
    // duration refuses at the handle() guard before this runs, so the face is
    // never reached with a corrupt/absent byte).
    const lower = duration.toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const combatScoped = clauseDurationClock(lower);
    if (combatScoped) return combatScoped;
    return null;
}

async function restrainWebTarget({ campaignName, casterName, targetName, dc, saveResult, expiry }) {
    // Apply Restrained condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'restrained');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'restrained'], campaignName);

    // Store condition metadata with DC and ability for recurring STR save
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        restrained: {
            ...(existingMeta.restrained || {}),
            dc,
            ability: 'str',
        },
    }, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['restrained'],
        appliedDamage: 0,
    });

    // Add expiration for concentration — Restrained removed when the
    // spell ends (owner duration law: finite 600 rounds for 'up to 1 hour' +
    // until:'rest' marker — a short OR long rest drains it earlier, an
    // initiative roll never does) — ONE merged entry (two sequential
    // addExpiration calls race server-side, playbook 42ab).
    if (expiry) {
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'condition', condition: 'restrained' },
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Restrained',
        reason: 'Web spell',
        note: `${targetName} is Restrained by Web: Speed is 0, attack rolls against you have Advantage, your attack rolls have Disadvantage, and you have Disadvantage on Dexterity saving throws. STR save (DC ${dc}) each turn or remain Restrained.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[web] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-web',
        targetName,
        saveDc: dc,
        saveType: 'DEX',
        success: false,
        description: `${targetName} failed DEX save against Web. Becomes Restrained by sticky webbing.`,
    }).catch((e) => { console.error("[web] Error:", e); });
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
// turn-start area-save lane (webTargetIsImmune → playerIsImmuneToCondition
// 'restrained') so CAST time and TURN START agree on the same immunity (the
// #995 lane-divergence fix: the cast loop used to impose Restrained on a
// creature the recurring lane would skip). Player-only + roster-resolved stats
// (the stinking-cloud cast-gate idiom); hoisted to module scope to keep handle()
// under the complexity ceiling (the stinkingCloudHandler / compulsionHandler
// BATCH-2 hoist idiom). The zone te stamp is the GM-adjudicated zone-stamp
// design (#4) — untouched here.
function webCastTargetIsImmune(target, targetName, characters, campaignName) {
    if (target.type !== 'player') return false;
    return playerIsImmuneToCondition({
        conditionKey: 'restrained',
        playerStats: resolveCastTargetStats(targetName, characters),
        getRuntimeValue,
        campaignName,
    });
}

// Summary construction hoisted to module scope to keep handle() under the
// complexity ceiling (the stinkingCloudHandler.buildStinkingCloudSummary twin
// idiom) — pure function of the cast-loop tallies, byte-identical output.
function buildWebSummary(affectedCount, savedCount, results, dc) {
    return affectedCount > 0
        ? `Web affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Restrained (Speed 0, attack rolls against them have Advantage, their attacks have Disadvantage, Disadvantage on DEX saves). Restrained creatures can use their action to make a STR (Athletics) check vs DC ${dc} to break free.`
        : `No creatures affected by Web. ${savedCount} creature(s) saved.`;
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};

    // Class A #1082: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), so the fabricated duration
    // never launders into the zone tracking store / {600,'rest'} expiry clock
    // (the #1078 idiom).
    const duration = resolveWebDuration(action);
    if (!duration) return refuseMissingWebDuration(action);

    const dc = buildSaveDc(auto, playerStats);
    const casterName = playerStats.name;

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return spellNoticePopup(action.name, 'No creatures in combat. Web has no effect.');
    }

    // Get selected targets from metaCtx — includes ALL creatures (including caster)
    const targets = resolveSelectedSpellTargets(cs, action);

    if (targets.length === 0) {
        return spellNoticePopup(action.name, 'No creatures selected for Web.');
    }

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'DEX',
        saveDc: dc,
        attackScope: 'aoe',
    });

    // Store the web zone area for recurring turn-start saves
    // (SP-108 sleetStorm `_sleetStorm_<caster>` pattern).
    const trackingKey = `_web_${casterName.replace(/\s+/g, '_')}`;
    setRuntimeValue(casterName, trackingKey, {
        caster: casterName,
        mapName: _mapName,
        campaignName,
        saveDc: dc,
        saveType: 'DEX',
        radius: 20, // 20-foot cube
        timestamp: Date.now(),
        // Class A #1082: bare pass-through of the caller's validate-first-
        // proven duration (the retired `|| 'Concentration, up to 1 hour'`
        // fabrication; the #1074 faces idiom).
        duration,
    }, campaignName);

    // Zone marker te for every creature in the area (registry 'web') — the
    // expireStaleEffects Phase 5 seam re-forces a save for each carrier at
    // its turn start while concentration persists.
    if (!getEffectDefinition('web')) {
        console.error('[webAreaSaveHandler] "web" missing from targetEffectDefinitions registry');
    }
    stampWebZoneEffects(campaignName, casterName, targets, dc);

    // Expiration: the zone's authored duration drives ONE merged clock.
    // ≥1 minute ("Concentration, up to 1 hour") arms the canonical FINITE
    // owner-law count — 600 rounds at 1 round = 6 seconds — carrying the
    // until:'rest' sweep marker (AGENTS.md 2026-11-29 ladder: ≥1-hour
    // authors ⇒ 'rest'): the round seams mature the count and
    // sweepCombatScopedExpirations drains it earlier at a short OR long rest
    // — an initiative roll NEVER does (the zone te + tracking key clear
    // effects ride the same entry); concentration loss sweeps the
    // duration:'concentration' tes separately via cleanupConcentrationEffects.
    const expiry = parseWebDurationExpiry(duration);

    if (expiry) {
        addExpiration({ attackerName: casterName, targetName: casterName, effects: [
            { type: 'clear_runtime_value', creatureName: casterName, key: trackingKey },
            { type: 'remove_target_effect', effectKey: 'web', source: casterName },
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }

    registerSpellConcentration(campaignName, casterName, 'Web', playerStats);

    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // #34(iii) cast-time condition-immunity gate — the hoisted
        // webCastTargetIsImmune sibling (player-only, roster-resolved; mirrors
        // the turn-start area-save lane). An immune creature is never put
        // through the save: honest skip row, no Restrained.
        if (webCastTargetIsImmune(target, targetName, characters, campaignName)) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: casterName,
                abilityName: action.name,
                description: `${targetName} is immune to Web (Restrained immunity).`,
            }).catch((e) => { console.error("[web] Error:", e); });
            results.push(`${targetName} is immune.`);
            savedCount++;
            continue;
        }

        // B7-A #30 — dead metaCtx.heightenTarget byte removed (S268 family sweep):
        // the lane's only producer (areaExecute 'web_area_save') stamps metaCtx { targets } only.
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
            description: `${casterName} casts Web! ${targetName} must make a DEX save (DC ${dc}) or become Restrained by sticky webbing.`,
            promptId,
        }).catch((e) => { console.error("[web] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await saveSuccess({ campaignName, casterName, targetName, dc, saveResult, saveType: 'DEX', rollType: 'save-web', successDescription: `${targetName} succeeded on DEX save against Web.` });
        } else {
            affectedCount++;
            await restrainWebTarget({ campaignName, casterName, targetName, dc, saveResult, expiry });
            results.push(`${targetName} is Restrained.`);
        }
    }

    return spellNoticePopup(action.name, buildWebSummary(affectedCount, savedCount, results, dc));
}

// async getCombatContext MUST be awaited (greaseAreaSaveHandler twin, :139-141):
// an un-awaited Promise has no .creatures, so the player-immunity leg was
// structurally unreachable in production (bug 2026-11-23). The targetStats param
// IS the stats object playerIsImmuneToCondition reads (immunities/allFeatures/
// name — automationImmunities.js): the rules-derived computedStats threaded by
// the expireStaleEffects sweep from the caller's roster (`characters.find(...) →
// computedStats || character`, the applyTurnStartGate sibling idiom). The old
// runtime `computedStats` bucket read had NO producer, so the gate was
// data-starved for every real PC (bug-zone-save-computedstats-bucket-has-no-producer, 2026-11-23).
async function webTargetIsImmune(targetName, campaignName, targetStats) {
    const targetCharacter = (await getCombatContext(campaignName))?.creatures?.find(c => c.name === targetName);
    if (targetCharacter?.type !== 'player') return false;
    return playerIsImmuneToCondition({
        conditionKey: 'restrained',
        playerStats: targetStats,
        getRuntimeValue,
        campaignName,
    });
}

async function restrainRecurringWebTarget(campaignName, casterName, targetName, dc, saveResult) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'restrained');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'restrained'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['restrained'],
        appliedDamage: 0,
    });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-web',
        targetName,
        saveDc: dc,
        saveType: 'STR',
        success: false,
        description: `${targetName} failed STR save against Web. Becomes Restrained.`,
    }).catch((e) => { console.error("[webAreaSave] Error:", e); });
}

async function recordWebAreaSaveSuccess(campaignName, casterName, targetName, dc, saveResult) {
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
        rollType: 'save-web',
        targetName,
        saveDc: dc,
        saveType: 'STR',
        success: true,
        description: `${targetName} succeeded on STR save against Web.`,
    }).catch((e) => { console.error("[webAreaSave] Error:", e); });
}

export async function processWebAreaSave(casterName, targetName, campaignName, mapName, targetStats) {
    const trackingKey = `_web_${casterName.replace(/\s+/g, '_')}`;
    const tracking = getRuntimeValue(casterName, trackingKey, campaignName);

    if (!tracking || !tracking.saveDc) {
        return null;
    }

    if (mapName) {
        try {
            const inArea = await isWithinRange(casterName, targetName, tracking.radius);
            if (!inArea) return null;
        } catch (error) {
            // If map data unavailable, proceed with save
            console.warn('[webAreaSaveHandler] Map data unavailable, proceeding with save:', error);
        }
    }

    const existingConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const isAlreadyRestrained = existingConditions.some(c => String(c).toLowerCase() === 'restrained');
    if (isAlreadyRestrained) return null;

    if (await webTargetIsImmune(targetName, campaignName, targetStats)) return null;

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'STR',
        saveDc: tracking.saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Web',
        description: `${targetName} must make a STR save (DC ${tracking.saveDc}) or become Restrained (Web area).`,
        promptId,
    }).catch((e) => { console.error("[webAreaSave] Error:", e); });

    const saveResult = await promise;

    if (!saveResult.success) {
        await restrainRecurringWebTarget(campaignName, casterName, targetName, tracking.saveDc, saveResult);
    } else {
        await recordWebAreaSaveSuccess(campaignName, casterName, targetName, tracking.saveDc, saveResult);
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Web',
            description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} the STR save (DC ${tracking.saveDc}). ${!saveResult.success ? 'Becomes Restrained.' : 'Unaffected.'}`,
        },
    };
}
