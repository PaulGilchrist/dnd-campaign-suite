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

/**
 * Sleet Storm spell handler for 2024 ruleset.
 * Mechanics:
 * - 150-foot range, 40-foot-tall 20-foot-radius Cylinder
 * - Heavily Obscured area, exposed flames doused
 * - Difficult Terrain in the Cylinder
 * - Concentration, up to 1 minute
 * - DEX save on entry or start of turn — Prone + lose Concentration on failure
 */

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);
    const casterName = playerStats.name;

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
            description: `${casterName} casts Sleet Storm! ${targetName} must make a DEX save (DC ${dc}) or become Prone and lose Concentration.`,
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
            await applySleetStormProneTarget(campaignName, casterName, targetName, dc, saveResult);
            results.push(`${targetName} is Prone and loses Concentration.`);
        }
    }

    const summary = affectedCount > 0
        ? `Sleet Storm affects ${affectedCount} creature(s). ${results.join(' ')} ${savedCount} creature(s) saved. Affected creatures are Prone and lose Concentration.`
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

async function applySleetStormProneTarget(campaignName, casterName, targetName, dc, saveResult) {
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

    // Actually break concentration for this creature if they have one
    const combatSummary = getCombatSummary(campaignName);
    if (combatSummary) {
        const brokenSpell = breakConcentration(combatSummary, targetName);
        if (brokenSpell) {
            storage.set('combatSummary', combatSummary, campaignName);
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
            addEntry(campaignName, {
                type: 'concentration_lost',
                characterName: targetName,
                spellName: brokenSpell,
                reason: 'Sleet Storm spell',
                note: `${targetName} lost concentration on ${brokenSpell} due to Sleet Storm.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[sleetStorm] Error:", e); });
        }
    }

    // Track concentration loss for this creature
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
        note: `${targetName} is Prone by Sleet Storm and loses Concentration.`,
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
        description: `${targetName} failed DEX save against Sleet Storm. Becomes Prone and loses Concentration.`,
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

    // Track concentration loss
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
        description: `${targetName} failed ${tracking.saveType} save against Sleet Storm. Becomes Prone and loses Concentration.`,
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

    // fixpass#442 (grease-twin idiom, greaseAreaSaveHandler :276/:284): the
    // area lane FORWARDS tracking.saveType — a raw ability token, no registry
    // derivation — into the listener, both log rows and every prose surface.
    // The sole producer (handle :68) writes 'DEX' (the 2024 rows author
    // saveType:'DEX'; the 5e row authors no automation), so prod bytes are
    // unchanged. The CONDITION prose ('Prone … lose Concentration') stays
    // hardcoded — the :2485 condition-prose face, separate owner sign-off.
    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: tracking.saveType,
        saveDc: tracking.saveDc,
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: 'Sleet Storm',
        description: `${targetName} must make a ${tracking.saveType} save (DC ${tracking.saveDc}) or become Prone and lose Concentration (Sleet Storm area).`,
        promptId,
    }).catch((e) => { console.error("[sleetStormAreaSave] Error:", e); });

    const saveResult = await promise;

    if (!saveResult.success) {
        await applySleetAreaSaveFailure(campaignName, casterName, targetName, saveResult, tracking);
    } else {
        await recordSleetAreaSaveSuccess(campaignName, casterName, targetName, saveResult, tracking);
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: 'Sleet Storm',
            description: `${targetName} ${saveResult.success ? 'succeeded' : 'failed'} the ${tracking.saveType} save (DC ${tracking.saveDc}). ${!saveResult.success ? 'Becomes Prone and loses Concentration.' : 'Unaffected.'}`,
        },
    };
}
