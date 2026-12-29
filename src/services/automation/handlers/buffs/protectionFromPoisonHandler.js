import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { sweepClassEarlyEndCopy } from '../../../rules/effects/durationLadder.js';
import { clauseDurationRounds, clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

function conditionMatches(c, targetCondition) {
    return (typeof c === 'string' ? c.toLowerCase() : '').trim() === (typeof targetCondition === 'string' ? targetCondition.toLowerCase() : '').trim();
}

const SPELL_NAME = 'Protection from Poison';
const EFFECT_KEY = 'protection_from_poison';

// Class A #1089 (the #1082 duration sibling — wardingBondHandler
// resolveWardingBondDuration / refuseMissingWardingBondDuration idiom, VERBATIM
// shape): the validated duration face (null = corrupt/missing — the caller
// refuses loudly, never fabricates). The disk Protection from Poison rows
// (BOTH rulesets) author '1 hour' on the protection_from_poison automation,
// and the PRIMARY gate+confirm picker lane (useCustomHandlers
// handleProtectionFromPoisonConfirm) now threads it onto the synthesized
// automation. The retired `|| '1 hour'` tail fabricating the duration onto
// the buff/te rows is DELETED.
function resolveProtectionFromPoisonDuration(auto) {
    const duration = auto?.duration;
    return typeof duration === 'string' && duration.trim() !== '' ? duration : null;
}

// §45-hoist → S66/#1119 re-shape: the missing-duration refusal — the #1062
// idiom (refuseMissingAidDuration twin), re-shaped to the POST-SPEND doctrine.
// The confirm lane pays the slot via prepareSpellCast BEFORE calling
// applyProtectionFromPoison (useCustomHandlers handleProtectionFromPoisonConfirm),
// so the W13=A refusal row (logFeatureRefusal — its "Nothing spent." tail at
// refusalLog.js:44 is TRUE only BEFORE a spend) would be a FALSE claim here.
// Loud console.error + honest popup carrying NO spend claim + ZERO writes —
// the #1153 post-spend reference shape. (Contrast: the range guard below lives
// on the handle()/picker lane — a separate face this re-shape does not touch;
// lane 70 aligned it console-only under the developer data-hole law.)
function refuseMissingProtectionFromPoisonDuration(action) {
    console.error('[protectionFromPoisonHandler] Spell row carries no duration — refusing the apply with zero writes (never fabricate):', action);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name} refused: the spell row's duration could not be resolved — zero writes.`,
        },
    };
}

// S27/#1153 (the SP-074 clock family twin — deathWardHandler
// parseDeathWardDurationExpiry / mageArmorHandler parseMageArmorDurationExpiry
// VERBATIM shape): parse the PROVEN duration into the owner-duration-law
// clock shape. Sub-minute "N rounds" ⇒ plain finite count (no marker);
// ≥1-minute clauses ⇒ the canonical clauseDurationClock conversion (1 round =
// 6 seconds + the sweepClassForRounds ladder class); UNPARSEABLE ⇒ null —
// designed-immortal dead-hold ruling (backlog :367 / fixpass#30): NO clock
// entry is written at all, the buff stands until manual removal. The retired
// hardcoded `rounds: 600` fabricates an hour-scale clock for EVERY row that
// passes the duration guard — the disk rows (BOTH rulesets) author '1 hour'
// ⇒ {600,'rest'}, byte-identical to the retired hardcode in production.
function parseProtectionFromPoisonDurationExpiry(duration) {
    const lower = String(duration || '').toLowerCase();
    const rounds = clauseDurationRounds(lower);
    if (rounds != null) return { rounds, until: null };
    const clock = clauseDurationClock(lower);
    if (clock) return clock;
    return null;
}

// Class D #1153 (S27 prose face — same row class → same stamps/claims): the
// cast-log duration claim DERIVES from the PROVEN duration + the armed clock
// (the threaded truth) — never the retired hardcoded '1 hour'/600/'rest'
// string. Fleet Q9 recipe (lane C dedupe — sweepClassEarlyEndCopy is the
// single source of class-true early-end copy; saveMarginRiderClauseText /
// postCastRiderHandler fork shape): ladder-class clocks name their own seams
// (never another class's wording); sub-minute clocks show the plain count;
// an unparseable duration gets honest absence (no fabricated clock claim).
// 'no concentration' is the SP-095 book contract (concentration:false, BOTH
// rulesets) — constant across every branch.
function protectionFromPoisonDurationClaim(duration, expiry) {
    if (!expiry) {
        return `Duration ${duration}, no concentration. No expiry clock armed — the authored duration does not parse to a finite count; the ward stands until manual removal.`;
    }
    const earlyEnd = sweepClassEarlyEndCopy(expiry.until);
    if (earlyEnd) {
        return `Duration ${duration} (${expiry.rounds} rounds at 1 round = 6 seconds), no concentration. ${earlyEnd[0].toUpperCase()}${earlyEnd.slice(1)}.`;
    }
    return `Duration ${duration}, no concentration. Lasts ${expiry.rounds} round${expiry.rounds === 1 ? '' : 's'}.`;
}

// Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape): the
// validated range face (null = corrupt/missing — the caller refuses loudly,
// never fabricates). The disk rows (BOTH rulesets) author range 'Touch' on the
// protection_from_poison automation, and every dispatch lane threads a proven
// range, so a block without one is corrupt: the retired `auto.range || 'Touch'`
// tail silently fabricated the range onto the picker. Owner adjudication lineage
// (#1092 S16, 2026-12-22): the row is the sole author — the handler must never
// author ANY range (a book-true default is still a fabrication; the corrupt-only
// face refuses).
function resolveProtectionFromPoisonRange(auto) {
    const range = auto?.range;
    return typeof range === 'string' && range.trim() !== '' ? range : null;
}

// §45-hoist → W13-A data-hole alignment (lane 70, owner ruling 2026-12-29):
// the missing-range refusal shared by handle() (validate-first guard + loud
// console.error + popup, ZERO writes) — the #1092 refuseMissingDeathWardRange
// twin. Class C W13-A: a corrupt row range is a developer data-hole — BOTH
// rulesets' disk Protection from Poison rows author range 'Touch' on the
// protection_from_poison automation block (the row is the sole author, #1092
// S16) — so refusalLog law W13-A keeps this guard console-only; the
// logFeatureRefusal row is retired with its 'range_missing' machine token.
// Signature trimmed to (action): the row was the only consumer of
// playerStats/campaignName and trailing unused params trip no-unused-vars
// (after-used); the single call site in handle() is the only caller.
// Returns the refusal popup for the caller. (applyProtectionFromPoison does
// NOT consume range — the buff/te rows carry no range field — so the range
// face lives on handle()/the picker only.)
function refuseMissingProtectionFromPoisonRange(action) {
    console.error('[protectionFromPoisonHandler] Automation block carries no range — refusing the picker with zero writes (never fabricate):', action.automation);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${action.name || SPELL_NAME} refused: the automation block's range could not be resolved. Nothing spent.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};

    // Class A #1110 (S35 — the #1092 range-guard fleet twin, auto-block shape):
    // validate-first — a corrupt/missing range refuses here (loud console.error
    // + popup, zero writes — W13-A console-only, the range_missing row retired
    // with lane 70's data-hole alignment), never laundered onto the picker as a
    // fabricated 'Touch'. The disk Protection from Poison rows (BOTH rulesets)
    // author range 'Touch' on the protection_from_poison automation block, and
    // every dispatch lane threads a proven range (the generic lane passes the
    // disk block; the confirm lane's synth stamps the gate's row-sourced
    // pending.range), so a block without one is corrupt. Owner adjudication
    // lineage (#1092 S16, 2026-12-22): the row is the sole author — the handler
    // must never author ANY range (a book-true default is still a fabrication;
    // the corrupt-only face refuses). The retired `auto.range || 'Touch'` tail
    // is DELETED.
    const range = resolveProtectionFromPoisonRange(auto);
    if (!range) return refuseMissingProtectionFromPoisonRange(action);

    const combatSummary = getCombatSummary(campaignName);
    if (!combatSummary) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No combat context found. Cannot apply ${action.name}.`,
            },
        };
    }

    const casterName = playerStats.name;
    const allCreatureNames = combatSummary.creatures.map(c => c.name);
    if (!allCreatureNames.includes(casterName)) {
        allCreatureNames.unshift(casterName);
    }

    return {
        type: 'popup',
        payload: {
            type: 'protection_from_poison_target_selection',
            name: SPELL_NAME,
            creatureTargets: allCreatureNames,
            range,
            automation: auto,
        },
    };
}

export async function applyProtectionFromPoison(action, playerStats, campaignName, _mapName, result) {
    if (!result || !result.targetName) {
        return null;
    }

    const targetName = result.targetName;
    const casterName = playerStats.name;
    const auto = action.automation || {};
    // Class A #1089: validate-first — a corrupt/missing duration refuses here
    // (loud + refusal row + popup, zero writes), so the retired '1 hour' never
    // launders onto the buff/te rows (the #1082 idiom).
    const duration = resolveProtectionFromPoisonDuration(auto);
    if (!duration) return refuseMissingProtectionFromPoisonDuration(action);
    // S27/#1153: the clock + the log claim both ride the PROVEN duration
    // through the canonical law parser (single source — no hardcoded count).
    const expiry = parseProtectionFromPoisonDurationExpiry(duration);

    // Remove Poisoned condition from target
    const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
    const filtered = conditions.filter(c => !conditionMatches(String(c), 'poisoned'));

    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    }

    // Add active buff with poison resistance
    const stored = getRuntimeValue(targetName, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(stored) ? stored : [];
    const existingBuff = activeBuffs.find(b => b.name === SPELL_NAME);

    const newBuff = {
        name: SPELL_NAME,
        effect: EFFECT_KEY,
        duration,
        sourceCharacter: casterName,
        resistanceTypes: ['Poison'],
        saveAdvantageTypes: ['poisoned'],
    };

    if (existingBuff) {
        const newBuffs = activeBuffs.filter(b => b.name !== SPELL_NAME);
        newBuffs.push(newBuff);
        setRuntimeValue(targetName, 'activeBuffs', newBuffs, campaignName);
    } else {
        setRuntimeValue(targetName, 'activeBuffs', [...activeBuffs, newBuff], campaignName);
    }

    // Register target effect for badge rendering
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const existingFiltered = storedEffects.filter(te => {
        const teTarget = Array.isArray(te.target) ? te.target[0] : te.target;
        return !(teTarget === targetName && te.effect === EFFECT_KEY && te.source === casterName);
    });
    const newEffect = {
        target: targetName,
        effect: EFFECT_KEY,
        source: casterName,
        duration,
    };
    writeTargetEffectsBucket([...existingFiltered, newEffect], campaignName);

    // SP-095: no concentration registered — spell data says concentration:false
    // (RAW 2024 Protection from Poison does not require concentration).

    // Register expiration — S27/#1153: the clock RIDE THE PROVEN DURATION
    // through parseProtectionFromPoisonDurationExpiry (the SP-074 family
    // parser) instead of the retired hardcoded `rounds: 600` (which fabricated
    // an hour-scale clock for EVERY row). Disk spells.json (BOTH rulesets)
    // authors "1 hour" with concentration: false ⇒ clauseDurationClock ⇒
    // {rounds:600, until:'rest'} — byte-identical to the retired hardcode in
    // production (lane D 2026-11-29: a short rest OR long rest drains it even
    // before the count matures; a new initiative roll NEVER does; AGENTS.md
    // Duration policy, expirationQueue SWEEP_CLASS_SEAMS.rest); whichever seam
    // hits first wins, never a wall clock. An unparseable duration arms NO
    // clock (designed-immortal dead-hold ruling — no entry written at all).
    // A re-cast on the same target first retires the stale clock (animalShapes
    // purge idiom) so the old count can never mature onto the new ward early —
    // the retire stays UNCONDITIONAL (even a duration-less re-cast must not
    // leave a stale count able to strip the new ward early).
    const expirations = getRuntimeValue(casterName, 'pendingExpirations', campaignName);
    const expList = Array.isArray(expirations) ? expirations : [];
    const staleRemoved = expList.filter(e => !(e.target === targetName && (e.effects || []).some(ef => ef.type === 'remove_active_buff' && ef.buffName === SPELL_NAME)));
    if (staleRemoved.length !== expList.length) {
        setRuntimeValue(casterName, 'pendingExpirations', staleRemoved, campaignName);
    }
    if (expiry) {
        addExpiration({ attackerName: casterName, targetName, effects: [
            { type: 'remove_active_buff', buffName: SPELL_NAME },
            { type: 'remove_target_effect', effectKey: EFFECT_KEY, source: casterName },
        ], campaignName, rounds: expiry.rounds, until: expiry.until });
    }

    // Log to campaign
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: SPELL_NAME,
        description: `${casterName} cast ${SPELL_NAME} on ${targetName}. Poisoned condition removed. Target has Advantage on saving throws vs Poisoned and Resistance to Poison damage. ${protectionFromPoisonDurationClaim(duration, expiry)}`,
        targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[protectionFromPoisonHandler] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: SPELL_NAME,
            automationType: auto.type,
            description: `${SPELL_NAME} applied to ${targetName}. Poisoned condition removed. Target has Advantage on saving throws vs Poisoned and Resistance to Poison damage.`,
            automation: auto,
        },
    };
}

export function isProtectionFromPoisonActive(playerName, campaignName) {
    const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
    return activeBuffs.some(b => b.name === SPELL_NAME && b.effect === EFFECT_KEY);
}
