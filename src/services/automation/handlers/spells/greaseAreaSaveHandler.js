import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../rules/effects/expirationQueue.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import * as mapsService from '../../../maps/mapsService.js';
import { playerIsImmuneToCondition } from '../../../combat/automation/automationImmunities.js';
import { addTargetResult } from '../../common/damageRollback.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';
import { spellNoticePopup, resolveSelectedSpellTargets } from './areaSpellUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

function getAreaRadius(auto) {
    const size = auto.size || '10-foot';
    const match = size.match(/(\d+)-foot/);
    return match ? parseInt(match[1], 10) : 10;
}

function getGreaseTrackingKey(casterName) {
    return `_grease_${casterName.replace(/\s+/g, '_')}`;
}

// OWNER DURATION LAW (AGENTS.md, restated 2026-11-29 — 1 round = 6 seconds):
// the '1_minute' → 10-round recipe is the canonical FINITE count for the
// authored 1-minute zone; sub-minute 'N_round' counts parse straight
// through. Both arms live OUTSIDE handle() (complexity cap) — see
// zoneExpirationUntil for the sweep-marker split.
function zoneDurationRounds(auto) {
    const lower = (auto.duration || '').toLowerCase();
    if (lower.startsWith('1_minute')) return 10;
    const match = lower.match(/(\d+)_round/);
    if (match) return parseInt(match[1], 10);
    return undefined;
}

// The grease zone is a COMBAT-duration surface (SP-126 stinking-family
// zone — swept re-saves ride turn starts, NOT a B2 out-of-combat
// persistence shape), so the class derivation routes through the UNIVERSAL
// ELAPSED-TIME LADDER single source sweepClassForRounds (expirationQueue.js;
// lane C dedupe of this fix#36-era local ladder — equivalence: this parser
// emits 10 or N_round, and 10–599 rounds class to 'combat' exactly as the
// old ≥10 blanket): the authored '1_minute' ⇒ 10 rounds ⇒ the 'combat'
// marker (expirationQueue.js SWEEP_CLASS_SEAMS): maturity OR sweep (new
// initiative roll / short rest / long rest), whichever seam hits first.
// Sub-minute counts stay plain finite L1–4 clocks (null —
// clauseDurationRounds precedent, zoneDurationClock.js) and unparsed
// durations never fabricate a boundary (MA-1215). Q7 disk fix (owner ruling
// 2026-11-29): both Grease rows now author '1_minute' (the snake format this
// parser accepts), so the zone clock ARMS — the '1 minute' (space)
// parser-dormant defect is closed at the data, no repair branch here.
function zoneExpirationUntil(durationRounds) {
    return sweepClassForRounds(durationRounds) ?? null;
}

// Class A #1082 (the #1078 duration sibling — shieldOfFaithHandler
// resolveShieldOfFaithDuration / refuseMissingShieldOfFaithDuration idiom,
// VERBATIM shape): the validated duration face (null = corrupt/missing — the
// caller refuses loudly, never fabricates). The disk Grease rows (BOTH
// rulesets) author '1_minute' on the grease_area_save automation entry (owner
// ruling Q7 2026-11-29), so a row without one is corrupt: the retired
// `auto.duration || '1 minute'` tails silently fabricated the duration into the
// zone tracking store AND the te stamp.
function resolveGreaseDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S98/#1163 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// handle() IS the applier here (single call site — no separate apply leg, no
// picker popup), and its only dispatch route is the automation registry
// (grease_area_save → executeHandler), which production reaches only INSIDE
// executeSpellCast — downstream of the metamagic confirm/skip prepareSpellCast
// pay + the runCast bucket charge. The W13=A refusal row (logFeatureRefusal —
// its "Nothing spent." tail at refusalLog.js:44 is TRUE only BEFORE a spend)
// would be a FALSE claim here. Loud console.error + honest popup carrying NO
// spend claim + ZERO writes (no zone tracking, no te stamp, no clock, no saves,
// no log) — the #1153 post-spend reference shape (one row class → one shape).
function refuseMissingGreaseDuration(action) {
    console.error('[greaseAreaSaveHandler] Spell row carries no duration — refusing the cast with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// Zone marker te for every creature in the area (SP-126 web
// stampWebZoneEffects pattern) — expireStaleEffects Phase 6 re-forces a DEX
// save for each carrier at ITS turn start while the caster's `_grease_`
// zone tracking stands; the remove_grease_area clock expiry sweeps both.
function stampGreaseZoneEffects(campaignName, casterName, targets, dc, duration) {
    const storedZoneEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const zoneEffects = Array.isArray(storedZoneEffects) ? [...storedZoneEffects] : [];
    for (const zoneTarget of targets) {
        const greaseEffect = {
            target: zoneTarget.name,
            effect: 'grease',
            source: casterName,
            dc: dc,
            duration: duration,
        };
        const existingIdx = zoneEffects.findIndex(
            te => te.target === zoneTarget.name && te.effect === 'grease' && te.source === casterName
        );
        if (existingIdx >= 0) {
            zoneEffects[existingIdx] = greaseEffect;
        } else {
            zoneEffects.push(greaseEffect);
        }
    }
    writeTargetEffectsBucket(zoneEffects, campaignName);
}

// S263 hoist — caster map position for the zone tracking store (the
// stinkingCloudHandler.buildStinkingCloudSummary complexity-ceiling idiom the
// web/sleet handlers share): the caster's grid cell when found on the active
// map, null otherwise — and null on map-load failure (the cast proceeds
// position-less; the tracking store's center leg is pinned null in
// greaseAreaSaveHandler.handle.test.js).
async function resolveCasterPosition(campaignName, playerStats, mapName) {
    if (!mapName) return null;
    try {
        const mapData = await mapsService.loadMapData(campaignName, mapName);
        const casterPlayer = mapData?.players?.find(p => p.name === playerStats.name);
        return casterPlayer ? { gridX: casterPlayer.gridX, gridY: casterPlayer.gridY } : null;
    } catch (error) {
        console.warn('[greaseAreaSaveHandler] Caster position unavailable:', error);
        return null;
    }
}

// Roster resolution for the cast-time immunity gate (#34(iii) — the
// webAreaSaveHandler.resolveCastTargetStats / stinkingCloudHandler twin): the
// caller's characters roster (App computedCharacters, threaded as handle()'s
// 5th arg via areaExecute → executeHandler) per target, `computedStats ||
// character` — the runtime 'computedStats' bucket has NO producer
// (bug-zone-save-computedstats-bucket-has-no-producer).
function resolveCastTargetStats(targetName, characters) {
    const targetCharacter = (characters || []).find(ch => ch && ch.name === targetName);
    return targetCharacter?.computedStats || targetCharacter;
}

// S263 — #34(iii) cast-time condition-immunity gate (fixpass #1046 idiom — the
// webCastTargetIsImmune / sleetCastTargetIsImmune twin): mirrors the recurring
// lane's greaseTargetIsImmune so CAST time and TURN START agree on the same
// immunity (the #995 lane-divergence fix). Player-only + roster-resolved stats;
// conditionKey derives from the applied condition token (fixpass#441 — the SAME
// token recordGreaseFailure applies via addCondition).
function greaseCastTargetIsImmune(target, targetName, conditionName, characters, campaignName) {
    if (target.type !== 'player') return false;
    return playerIsImmuneToCondition({
        conditionKey: conditionName.toLowerCase(),
        playerStats: resolveCastTargetStats(targetName, characters),
        getRuntimeValue,
        campaignName,
    });
}

// S263 — summary construction (webAreaSaveHandler.buildWebSummary /
// sleetStormHandler twin idiom), hoisted to module scope to keep handle() under
// the complexity ceiling. Pure function of the cast-loop tallies; the condition
// word DERIVES from conditionName (fixpass#441 prose law — the same token the
// loop applies).
function buildGreaseSummary(affectedCount, savedCount, results, conditionName) {
    return affectedCount > 0
        ? `Grease affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are ${conditionName}.`
        : `No creatures affected by Grease. ${savedCount} creature(s) saved.`;
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation;

    // Class A #1082: validate-first — a corrupt/missing duration refuses here
    // (loud + honest popup, zero writes), so the fabricated '1 minute'
    // never launders into the zone tracking store / te stamp (the #1078 idiom).
    const duration = resolveGreaseDuration(auto);
    if (!duration) return refuseMissingGreaseDuration(action);

    const saveDc = buildSaveDc(auto, playerStats);
    const conditionName = auto.conditionInflicted || 'Prone';
    const saveType = auto.saveType || 'DEX';
    const rangeFeet = getAreaRadius(auto);

    const cs = await getCombatContext(campaignName);

    const casterPos = await resolveCasterPosition(campaignName, playerStats, _mapName);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} activated — ${saveType} save DC ${saveDc}, ${rangeFeet}ft square area.`,
    }).catch((e) => { console.error("[greaseAreaSaveHandler:log-error]", e); });

    // Store grease area tracking for recurring saves
    const trackingKey = getGreaseTrackingKey(playerStats.name);
    // S263: hoisted to a const — the SAME tracking object feeds the runtime
    // store (the recurring lane's reader) AND the cast-time save loop's
    // recordGreaseFailure/recordGreaseSuccess calls (one canonical shape).
    const tracking = {
        caster: playerStats.name,
        center: casterPos,
        mapName: _mapName,
        campaignName,
        saveDc,
        saveType,
        condition: conditionName,
        radius: rangeFeet,
        timestamp: Date.now(),
        // Class A #1082: bare pass-through of the caller's validate-first-
        // proven duration (the retired `|| '1 minute'` fabrication; the #1074
        // faces idiom).
        duration,
    };
    setRuntimeValue(playerStats.name, trackingKey, tracking, campaignName);

    // Zone marker te for every creature in the area — the expireStaleEffects
    // Phase 6 seam re-forces a save for each carrier at its turn start while
    // the caster's zone tracking stands (real in-area/prone/immunity filtering
    // happens per-sweep inside processGreaseAreaSave).
    if (!getEffectDefinition('grease')) {
        console.error('[greaseAreaSaveHandler] "grease" missing from targetEffectDefinitions registry');
    }
    // S263: ONE target resolution feeds BOTH the te stamp's carrier list and
    // the cast-time save face's prompt list — the web/sleet shape
    // (webAreaSaveHandler.handle's single `targets` const; areaSpellUtils.js:19-22
    // — no-metaCtx default is ALL creatures INCLUDING the caster).
    const hasCombat = Boolean(cs?.creatures?.length);
    const targets = hasCombat ? resolveSelectedSpellTargets(cs, action) : [];
    if (hasCombat) {
        // Class A #1082: bare pass-through of the validated duration (the
        // retired `|| '1 minute'` fabrication; the #1074 faces idiom).
        stampGreaseZoneEffects(campaignName, playerStats.name, targets, saveDc, duration);
    }

    // Set expiration for the grease area — finite count + owner-law sweep
    // marker split per zoneDurationRounds/zoneExpirationUntil above.
    const durationRounds = zoneDurationRounds(auto);

    if (durationRounds) {
        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'remove_grease_area', greaseKey: trackingKey }
        ], campaignName, rounds: durationRounds, until: zoneExpirationUntil(durationRounds) });
    }

    // ── CAST-TIME SAVE FACE (S263 — the book's "when the grease appears" clause,
    // BOTH rulesets: each creature standing in the area makes the DEX save or
    // falls Prone THE MOMENT the grease appears) ──
    // The gated areaExecute lane has NO modal transport: the setCondition modal
    // this handle() used to return rode areaExecute's DISCARDED return, so the
    // cast-time face was orphaned (pre-wiring it was served by savePath's
    // aoeCondition modal — now only the empty-board fallthrough). This loop is
    // the web/sleet inline twin (webAreaSaveHandler.handle /
    // sleetStormHandler.handle): per selected target, in target order —
    // cast-time immunity gate → save prompt → awaited outcome → condition/log
    // commit. The recurring lane above stays armed (tracking + te + clock);
    // this loop is the APPEARANCE-MOMENT face. No heightenTarget disadvantage
    // read: B7-A #30 (2026-12-20) ruled the byte dead in the areaExecute lane
    // (areaAction's metaCtx is { targets } only — no producer stamps it).
    let affectedCount = 0;
    let savedCount = 0;
    const results = [];

    for (const target of targets) {
        const targetName = target.name;

        // #34(iii) cast-time condition-immunity gate — the hoisted
        // greaseCastTargetIsImmune sibling (player-only, roster-resolved;
        // mirrors the recurring lane's greaseTargetIsImmune). An immune
        // creature is never put through the save: honest skip row, no condition.
        if (greaseCastTargetIsImmune(target, targetName, conditionName, characters, campaignName)) {
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${targetName} is immune to Grease (${conditionName} immunity).`,
            }).catch((e) => { console.error("[greaseAreaSave] Error:", e); });
            results.push(`${targetName} is immune.`);
            savedCount++;
            continue;
        }

        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType,
            saveDc,
            // Book-true binary face: both disk Grease rows author dc_success
            // 'none' (the web/sleet cast-lane literal twin).
            dcSuccess: 'none',
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${playerStats.name} casts Grease! ${targetName} must make a ${saveType} save (DC ${saveDc}) or become ${conditionName}.`,
            promptId,
        }).catch((e) => { console.error("[greaseAreaSave] Error:", e); });

        const saveResult = await promise;

        if (saveResult.success) {
            savedCount++;
            await recordGreaseSuccess(campaignName, playerStats.name, targetName, tracking, saveResult);
        } else {
            affectedCount++;
            await recordGreaseFailure(campaignName, playerStats.name, targetName, tracking, saveResult);
            results.push(`${targetName} is ${conditionName}.`);
        }
    }

    return spellNoticePopup(action.name, buildGreaseSummary(affectedCount, savedCount, results, conditionName));
}

async function greaseTargetIsImmune(targetName, tracking, campaignName, targetStats) {
    const targetCharacter = (await getCombatContext(campaignName))?.creatures?.find(c => c.name === targetName);
    if (targetCharacter?.type !== 'player') return false;
    // The targetStats param IS the stats object playerIsImmuneToCondition reads
    // (top-level immunities/allFeatures/name — automationImmunities.js): the
    // rules-derived computedStats threaded by the expireStaleEffects sweep from
    // the caller's roster (`characters.find(...) → computedStats || character`,
    // the applyTurnStartGate sibling idiom). The old runtime `computedStats`
    // bucket read had NO producer, so the gate was data-starved for every real
    // PC (bug-zone-save-computedstats-bucket-has-no-producer, 2026-11-23).
    return playerIsImmuneToCondition({
        conditionKey: tracking.condition.toLowerCase(),
        playerStats: targetStats,
        getRuntimeValue,
        campaignName,
    });
}

function targetHasCondition(targetName, condition, campaignName) {
    const existingConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    return existingConditions.some(c => String(c).toLowerCase() === condition);
}

async function recordGreaseFailure(campaignName, casterName, targetName, tracking, saveResult) {
    const cs = await getCombatContext(campaignName);
    const conditionDef = { key: tracking.condition.toLowerCase(), label: tracking.condition.charAt(0).toUpperCase() + tracking.condition.slice(1) };
    addCondition({ combatSummary: cs, creatureName: targetName, conditionDef, dc: tracking.saveDc, ability: tracking.saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats: null });

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [tracking.condition.toLowerCase()],
        appliedDamage: 0,
    });

    // fixpass#441 prose law: the condition word in every Grease prose surface
    // DERIVES from tracking.condition — the SAME token the behavior applies
    // (the addCondition key above, the immunity conditionKey) — so a log/popup
    // can never misreport what was inflicted. The #416-#418 registry-label
    // idiom resolves to its UNREGISTERED branch here: condition names live
    // OUTSIDE the te.effect registry (getEffectDefinition matches def.effect
    // exactly; 'prone'/'blinded' are absent), so the raw token IS the data
    // truth — no lookup (dead for this namespace), no fabricated prose. All
    // shipped rows author conditionInflicted:'Prone' (Q7 census), so output
    // is byte-identical for them; both legs pinned in .areaSave (the
    // shipped-'Prone' full census + the divergent-'Blinded' census).
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-grease',
        targetName,
        saveDc: tracking.saveDc,
        saveType: tracking.saveType,
        success: false,
        description: `${targetName} failed ${tracking.saveType} save against Grease. Becomes ${tracking.condition}.`,
    }).catch((e) => { console.error("[greaseAreaSave] Error:", e); });
}

async function recordGreaseSuccess(campaignName, casterName, targetName, tracking, saveResult) {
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
        rollType: 'save-grease',
        targetName,
        saveDc: tracking.saveDc,
        saveType: tracking.saveType,
        success: true,
        description: `${targetName} succeeded on ${tracking.saveType} save against Grease.`,
    }).catch((e) => { console.error("[greaseAreaSave] Error:", e); });
}

export async function processGreaseAreaSave(casterName, targetName, campaignName, _mapName, targetStats) {
    const trackingKey = getGreaseTrackingKey(casterName);
    const tracking = getRuntimeValue(casterName, trackingKey, campaignName);

    if (!tracking || !tracking.center || !tracking.saveDc) {
        return null;
    }

    // Check if target is still in the grease area
    if (!_mapName) return null;

    try {
        const inArea = await isWithinRange(casterName, targetName, tracking.radius);

        if (!inArea) return null;

        if (await greaseTargetIsImmune(targetName, tracking, campaignName, targetStats)) {
            return null;
        }

        // Check if target is already Prone (no need to re-save)
        if (targetHasCondition(targetName, 'prone', campaignName)) return null;

        // Trigger save for this creature
        const { promptId, promise } = createSaveListener(campaignName, {
            targetName,
            saveType: tracking.saveType,
            saveDc: tracking.saveDc,
        });

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: casterName,
            abilityName: 'Grease',
            description: `${targetName} must make a ${tracking.saveType} save (DC ${tracking.saveDc}) or become ${tracking.condition} (Grease area).`,
            promptId,
        }).catch((e) => { console.error("[greaseAreaSave] Error:", e); });

        const saveResult = await promise;

        if (!saveResult.success) {
            await recordGreaseFailure(campaignName, casterName, targetName, tracking, saveResult);
        } else {
            await recordGreaseSuccess(campaignName, casterName, targetName, tracking, saveResult);
        }

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: 'Grease',
                description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} the ${tracking.saveType} save (DC ${tracking.saveDc}). ${!saveResult.success ? `Becomes ${tracking.condition}.` : 'Unaffected.'}`,
            },
        };
    } catch {
        return null;
    }
}
