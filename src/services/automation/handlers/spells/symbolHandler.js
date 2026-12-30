import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration, KEY as EXPIRATIONS_KEY } from '../../../rules/effects/expirations.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { loadCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { rollD20, rollExpression } from '../../../dice/diceRoller.js';
import { applyDamageToTarget, computeDamageAfterSave, normalizeSaveType } from '../../../rules/combat/applyDamage.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { checkOncePerTurn, markOncePerTurn } from '../../common/oncePerTurn.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { addTargetResult } from '../../common/damageRollback.js';
import { addEntry } from '../../../ui/logService.js';
import { registerTargetEffect, getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';
import { playerIsImmuneToCondition } from '../../../combat/automation/automationService.js';
import { getAuraConditionImmunities, auraCoversCondition, logAuraConditionImmunity } from '../../../combat/auras/auraConditionImmunity.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { is2024 } from '../../../rules/rules-helpers.js';
import utils from '../../../ui/utils.js';

/**
 * THEME 3 (owner ruling 2026-12-21 — Symbol build, "scope as its own wave"):
 * the Symbol spell as a GM-triggered mechanic.
 *
 * DISK AUTHORITY (quoted — both rows carry NO automation block, so the cast
 * lane synthesizes the token in triggerSpellsGz.js exactly like the GZ twins;
 * the glyph tables below were cross-checked VERBATIM against the rows' own
 * description prose and the ruling's parenthetical tables — no divergence):
 *   5e   spells.json:10021 — duration "Until dispelled", concentration false,
 *        Touch, 1 minute casting, lv7 Abjuration, area cube 10 (the
 *        inscription area). NO dc / NO damage / NO glyph fields — the glyph
 *        table lives in the description prose: Death CON 10d10 necrotic (half
 *        on success) · Discord CON · Fear WIS (+drops-holding clause) ·
 *        Hopelessness CHA · Insanity INT · Pain CON · Sleep WIS (10 minutes)
 *        · Stunning WIS — 8 glyphs / 4 save types.
 *   2024 2024/spells.json:13247 — duration "Until dispelled or triggered",
 *        dc {WIS, none} (the notice check: Wisdom (Perception)), damage
 *        {Necrotic, 10d10 at 7/8/9} (the Death glyph), area sphere
 *        60-foot-radius, status_effects [Frightened, Incapacitated,
 *        Unconscious, Stunned]. Prose table: Death, Discord, Fear, Pain,
 *        Sleep, Stunning — 6 glyphs / 2 save types (Hopelessness+Insanity
 *        cut, Discord CON→WIS, Fear's drops-holding clause removed, notice
 *        INT→WIS, "A creature is targeted only once per turn").
 *
 * LANE SHAPE (Guardian-of-Faith armed-state twin + Eyebite save twin):
 *  - CAST consumes early (triggerSpellsGz handleSymbol leg — the 2024 row's
 *    dc+damage bytes are the GLYPH's trigger payload, never a cast burst) and
 *    returns the glyph chooser modal; the chosen glyph ARMS as an activeBuffs
 *    record on the caster ("until dispelled or triggered" — INDETERMINATE
 *    armed phase: no clock, class-5 GM-manual doctrine, AGENTS.md Duration
 *    policy; the badge × dispels it).
 *  - GM TRIGGER (initiative card badge → SymbolTriggerModal): the GM picks the
 *    creatures in the 60-ft sphere (the ruling's documented approximation —
 *    the app does NOT auto-detect late-entering creatures; GM-adjudication
 *    precedent for area effects). Once-per-turn via the fleet round latch
 *    (oncePerTurn.js — the same glyph cannot fire twice in one round).
 *  - FIRST trigger flips the record to phase 'active' and arms the GLOW clock:
 *    the book's "glows … for 10 minutes" ⇒ clauseDurationClock('10 minutes')
 *    ⇒ FINITE 100 rounds + until:'combat' (owner duration law — never
 *    Infinity; swept early by a new initiative roll, short rest, or long
 *    rest). The glyph stays triggerable on later rounds (RAW: the glowing
 *    sphere keeps targeting); the latch bounds re-fires to one per round.
 *  - PER-GLYPH SAVES resolve per the ACTIVE EDITION's table (edition split at
 *    cast via is2024 — the canonical reader): players get indefinite save
 *    prompts (no-timers law), NPCs/monsters auto-roll (fixpass#728 routing —
 *    only an exact 'player' type takes the prompt branch).
 *  - Effect seams: Death = verified damage lane (full on fail, HALF on
 *    success — both branches roll). Fear/Pain/Sleep/Stunning = condition
 *    stamps (Tasha's-idiom {type:'condition'} clocks + activeConditionMeta,
 *    #981 canon) behind the CLA-019 aura/immunity gate (Eyebite twin).
 *    Discord/Hopelessness/Insanity = te rows (registry-first: symbol_discord /
 *    symbol_hopelessness / symbol_insanity — getEffectDefinition-validated at
 *    arm) with remove_target_effect clocks. Sleep's 10 minutes = 100 rounds;
 *    every other glyph effect = 1 minute = 10 rounds; all until:'combat'.
 */

const SYMBOL_BUFF_PREFIX = 'Symbol';
// The book's post-trigger glow clause ("glows … for 10 minutes", both rows'
// prose) — the ruling's "finite 100-round count + until:'combat'".
const GLOW_DURATION_TEXT = '10 minutes';
// The Death glyph's book constant (both rows' prose + the ruling table,
// verified verbatim). The 2024 row's own damage ladder WINS when present
// (Data Authority); the 2014 row authors no damage field.
const SYMBOL_DEATH_DAMAGE_EXPRESSION = '10d10';

// 2014 glyph table — 8 glyphs / 4 save types (CON/WIS/CHA/INT), verbatim
// against spells.json:10021's prose + the ruling 3.3 parenthetical.
const SYMBOL_GLYPHS_5E = [
    { key: 'death', label: 'Death', saveType: 'CON', dcSuccess: 'half', durationText: null, damageType: 'Necrotic',
      chooserText: 'Constitution save — 10d10 Necrotic damage on a failed save, half as much on a success.' },
    { key: 'discord', label: 'Discord', saveType: 'CON', dcSuccess: 'none', durationText: '1 minute', teKey: 'symbol_discord',
      chooserText: 'Constitution save — on a failure the target bickers and argues for 1 minute: incapable of meaningful communication, with Disadvantage on attack rolls and ability checks.' },
    { key: 'fear', label: 'Fear', saveType: 'WIS', dcSuccess: 'none', durationText: '1 minute', condition: 'frightened',
      chooserText: 'Wisdom save — on a failure the target is Frightened for 1 minute; while Frightened it drops whatever it is holding and must move at least 30 feet away from the glyph on each of its turns, if able.' },
    { key: 'hopelessness', label: 'Hopelessness', saveType: 'CHA', dcSuccess: 'none', durationText: '1 minute', teKey: 'symbol_hopelessness',
      chooserText: 'Charisma save — on a failure the target is overwhelmed with despair for 1 minute: it can\'t attack or target any creature with harmful abilities, spells, or other magical effects.' },
    { key: 'insanity', label: 'Insanity', saveType: 'INT', dcSuccess: 'none', durationText: '1 minute', teKey: 'symbol_insanity',
      chooserText: 'Intelligence save — on a failure the target is driven insane for 1 minute: it can\'t take actions, can\'t understand what other creatures say, can\'t read, and speaks only in gibberish (the DM controls its erratic movement).' },
    { key: 'pain', label: 'Pain', saveType: 'CON', dcSuccess: 'none', durationText: '1 minute', condition: 'incapacitated',
      chooserText: 'Constitution save — on a failure the target is Incapacitated with excruciating pain for 1 minute.' },
    { key: 'sleep', label: 'Sleep', saveType: 'WIS', dcSuccess: 'none', durationText: '10 minutes', condition: 'unconscious',
      chooserText: 'Wisdom save — on a failure the target falls Unconscious for 10 minutes; it awakens if it takes damage or if someone uses an action to shake it awake.' },
    { key: 'stunning', label: 'Stunning', saveType: 'WIS', dcSuccess: 'none', durationText: '1 minute', condition: 'stunned',
      chooserText: 'Wisdom save — on a failure the target is Stunned for 1 minute.' },
];

// 2024 glyph table — 6 glyphs / 2 save types (CON/WIS), verbatim against
// 2024/spells.json:13247's prose + the ruling 3.3 parenthetical (Discord
// CON→WIS; Fear's drops-holding clause removed).
const SYMBOL_GLYPHS_2024 = [
    { key: 'death', label: 'Death', saveType: 'CON', dcSuccess: 'half', durationText: null, damageType: 'Necrotic',
      chooserText: 'Constitution save — 10d10 Necrotic damage on a failed save or half as much on a success.' },
    { key: 'discord', label: 'Discord', saveType: 'WIS', dcSuccess: 'none', durationText: '1 minute', teKey: 'symbol_discord',
      chooserText: 'Wisdom save — on a failure the target argues with other creatures for 1 minute: incapable of meaningful communication, with Disadvantage on attack rolls and ability checks.' },
    { key: 'fear', label: 'Fear', saveType: 'WIS', dcSuccess: 'none', durationText: '1 minute', condition: 'frightened',
      chooserText: 'Wisdom save — on a failure the target has the Frightened condition for 1 minute; while Frightened it must move at least 30 feet away from the glyph on each of its turns, if able.' },
    { key: 'pain', label: 'Pain', saveType: 'CON', dcSuccess: 'none', durationText: '1 minute', condition: 'incapacitated',
      chooserText: 'Constitution save — on a failure the target has the Incapacitated condition for 1 minute.' },
    { key: 'sleep', label: 'Sleep', saveType: 'WIS', dcSuccess: 'none', durationText: '10 minutes', condition: 'unconscious',
      chooserText: 'Wisdom save — on a failure the target has the Unconscious condition for 10 minutes; it awakens if it takes damage or if someone takes an action to shake it awake.' },
    { key: 'stunning', label: 'Stunning', saveType: 'WIS', dcSuccess: 'none', durationText: '1 minute', condition: 'stunned',
      chooserText: 'Wisdom save — on a failure the target has the Stunned condition for 1 minute.' },
];

export function getSymbolGlyphs(edition) {
    return edition === '2024' ? SYMBOL_GLYPHS_2024 : SYMBOL_GLYPHS_5E;
}

// The Death glyph's damage expression — the row's own damage ladder WINS when
// the row authors one (the 2024 row does); highest-below-rung idiom =
// resolveGuardianDamage twin. The 2014 row authors no damage field → the
// book constant (cited above — not a fabricated fallback).
function resolveDeathDamageExpression(spell) {
    const ladder = spell?.damage?.damage_at_slot_level;
    if (ladder && typeof ladder === 'object') {
        // Class A (#1072): the rung key comes from the cast face's validated
        // spell.level (handle() is this resolver's ONLY caller and refuses a
        // missing level before reaching here) — the retired `|| 7` tail is gone.
        const slotLevel = spell.level;
        const levels = Object.keys(ladder).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
        const expression = ladder[String(slotLevel)] ?? ladder[slotLevel]
            ?? (levels.filter(l => l <= slotLevel).length ? ladder[String(levels.filter(l => l <= slotLevel).pop())] : null);
        if (typeof expression === 'string' && expression.trim()) return expression.trim();
    }
    return SYMBOL_DEATH_DAMAGE_EXPRESSION;
}

// The once-per-turn latch key (fleet idiom — oncePerTurn.js): holder-scoped to
// the caster's own store, ends in "Round" so the board-Clear eviction
// (clearCombatLatches) re-arms it for the new combat.
function triggerLatchKey(glyphKey) {
    return `_Symbol_${glyphKey}_triggerRound`;
}

function findSymbolRecord(casterName, glyphKey, campaignName) {
    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    return (Array.isArray(stored) ? stored : [])
        .find(b => b && b.effect === 'symbol' && b.glyph === glyphKey && b.caster === casterName) || null;
}

// HONEST-LOGGING gate (bug-symbol-second-glyph-arm-silently-dropped): the
// symbol_armed / symbol_dispelled rows may only claim a record state the
// server ACTUALLY holds. The write lane now confirms every reachable shape
// (scoped PATCH receipt + the whole-mirror structural fallbacks for skipped
// additions and one-of-many removals), so an UNCONFIRMED write (transport
// failure swallowed by the lane → undefined receipt, or a refused status)
// refuses loudly with the fleet refusal-row contract instead of logging a
// lie — the old face logged the claim before/independently of the verdict.
// Returns the caller's refusal result when unconfirmed, null when confirmed.
function unconfirmedRecordWriteRefusal(campaignName, casterName, subject, receipt, failResult) {
    if (receipt && receipt.ok) return null;
    const detail = receipt === undefined ? 'no receipt (write unconfirmed)' : `HTTP ${receipt.status}`;
    console.error(`[symbolHandler] ${subject} on ${casterName} could not be confirmed (${detail}); refusing to claim a record state that may not stand.`);
    logFeatureRefusal(campaignName, { featureName: 'Symbol', characterName: casterName, reason: 'record_write_unconfirmed', why: `the armed-glyph record write could not be confirmed by the server (${detail}).` });
    return failResult;
}

// Clone-first write (#1420 shared-reference law) — guardian's
// updateGuardianBuff twin. Resolves the write lane's receipt (setRuntimeValue
// returns it) so callers can gate a log claim on a confirmed landing —
// bug-symbol-second-glyph-arm-silently-dropped honest-logging law.
async function updateSymbolRecord(casterName, campaignName, buffName, patch) {
    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    const next = buffs
        .filter(b => !(patch.__remove && b.name === buffName))
        .map(b => b.name === buffName ? { ...b, ...(patch.__remove ? {} : patch) } : b);
    return setRuntimeValue(casterName, 'activeBuffs', next, campaignName);
}

// A re-cast/dispel of a glyph whose glow clock is still queued must drop that
// clock FIRST (the guardian double-clock bug class — a stale remove_active_buff
// firing later would evict a freshly re-armed record). dropQueuedGuardianExpiry twin.
function dropQueuedSymbolExpiry(casterName, buffName, campaignName) {
    const expirations = getRuntimeValue(casterName, EXPIRATIONS_KEY, campaignName);
    if (!Array.isArray(expirations) || !expirations.length) return;
    const kept = expirations.filter(e => !(Array.isArray(e?.effects) && e.effects.some(ef => ef.type === 'remove_active_buff' && ef.buffName === buffName)));
    if (kept.length !== expirations.length) {
        setRuntimeValue(casterName, EXPIRATIONS_KEY, kept, campaignName);
    }
}

/**
 * CAST face — returns the glyph chooser modal (the GZ leg synthesizes
 * {type:'symbol'} and routes here through HANDLER_MAP, the Eyebite twin).
 */
export async function handle(action, playerStats, campaignName, _mapName) {
    const spell = action.spell || {};
    // Charter Class A (B5-13 no-fallback law — #1072 handler-side slot family):
    // the retired `spell.level || 7` tails — the modal-payload slotLevel here
    // and the Death-glyph ladder rung in resolveDeathDamageExpression (this
    // face is its ONLY caller) — FABRICATED Symbol's base level onto a corrupt
    // cast row, and the payload value persisted into the armed activeBuffs
    // record. Validate-first (== null — a legal level 0 flows through), loud
    // console.error naming the defect + the corrupt row, honest refusal (null —
    // console-only per the B3-1 family shape): no modal, zero writes.
    if (spell.level == null) {
        console.error(`[symbolHandler] handle: refusing cast — spell.level is missing; corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No modal, no write.`);
        return null;
    }
    const edition = is2024(playerStats) ? '2024' : '5e';
    const saveDc = playerStats.spellAbilities?.saveDc ?? buildSaveDc({ saveDc: 'spell_save_dc' }, playerStats);

    return {
        type: 'modal',
        modalName: 'symbolGlyph',
        payload: {
            attackerName: playerStats.name,
            saveDc,
            campaignName,
            slotLevel: spell.level,
            edition,
            glyphs: getSymbolGlyphs(edition),
            deathDamageExpression: resolveDeathDamageExpression(spell),
        },
    };
}

/**
 * ARM face — the chooser's commit: writes/refreshes the caster's armed-glyph
 * activeBuffs record + the arming log. Validate-first (no-fallback law): an
 * unknown glyph key / non-finite DC / unregistered te key refuses LOUD with
 * zero writes.
 */
export async function armSymbolGlyph({ casterName, glyphKey, saveDc, slotLevel, edition, deathDamageExpression, campaignName }) {
    const glyph = getSymbolGlyphs(edition).find(g => g.key === glyphKey);
    if (!glyph) {
        console.error(`[symbolHandler] armSymbolGlyph refused — unknown glyph key "${glyphKey}" for edition ${edition} (zero writes).`);
        logFeatureRefusal(campaignName, { featureName: 'Symbol', characterName: casterName, reason: 'glyph_not_in_edition_table', why: `the ${edition} Symbol glyph table has no "${glyphKey}" glyph.` });
        return { armed: false, description: `Symbol refused: the ${edition} glyph table has no "${glyphKey}" glyph. Nothing was inscribed.` };
    }
    if (!Number.isFinite(saveDc)) {
        console.error(`[symbolHandler] armSymbolGlyph refused — save DC ${JSON.stringify(saveDc)} is not finite (zero writes).`);
        logFeatureRefusal(campaignName, { featureName: 'Symbol', characterName: casterName, reason: 'save_dc_unresolvable', why: 'the spell save DC could not be resolved.' });
        return { armed: false, description: 'Symbol refused: the spell save DC could not be resolved. Nothing was inscribed.' };
    }
    // REGISTRY-FIRST law, enforced at the write seam: a te-bearing glyph whose
    // key is missing from the registry refuses (the badges/EffectAdder lane
    // would render a ghost).
    if (glyph.teKey && !getEffectDefinition(glyph.teKey)) {
        console.error(`[symbolHandler] armSymbolGlyph refused — te key "${glyph.teKey}" is missing from the registry (zero writes).`);
        logFeatureRefusal(campaignName, { featureName: 'Symbol', characterName: casterName, reason: 'te_key_unregistered', why: `the "${glyph.teKey}" effect key is not registered.` });
        return { armed: false, description: `Symbol refused: the "${glyph.teKey}" effect key is not registered. Nothing was inscribed.` };
    }

    const buffName = `${SYMBOL_BUFF_PREFIX} (${glyph.label})`;
    dropQueuedSymbolExpiry(casterName, buffName, campaignName);

    const record = {
        name: buffName,
        effect: 'symbol',
        glyph: glyph.key,
        label: glyph.label,
        saveType: glyph.saveType,
        dcSuccess: glyph.dcSuccess || 'none',
        teKey: glyph.teKey || null,
        condition: glyph.condition || null,
        damageExpression: glyph.key === 'death' ? (deathDamageExpression || SYMBOL_DEATH_DAMAGE_EXPRESSION) : null,
        damageType: glyph.damageType || null,
        durationText: glyph.durationText || null,
        saveDc,
        slotLevel,
        caster: casterName,
        armedRound: getCurrentCombatRound(campaignName),
        phase: 'armed',
        activeRound: null,
    };
    const stored = getRuntimeValue(casterName, 'activeBuffs', campaignName);
    const buffs = Array.isArray(stored) ? stored : [];
    // Single standing record per (caster, glyph) — a re-cast REFRESHES it
    // (the guardian's single-standing-guardian boundary; different glyphs arm
    // side by side, RAW-legal).
    const refreshed = buffs.some(b => b.name === buffName)
        ? buffs.map(b => b.name === buffName ? { ...b, ...record } : b)
        : [...buffs, record];
    const receipt = await setRuntimeValue(casterName, 'activeBuffs', refreshed, campaignName);
    const refusal = unconfirmedRecordWriteRefusal(campaignName, casterName, `the Symbol (${glyph.label}) record write`, receipt,
        { armed: false, description: 'Symbol refused: the inscription could not be confirmed by the server. Nothing was inscribed.' });
    if (refusal) return refusal;

    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'symbol_armed',
        characterName: casterName,
        abilityName: 'Symbol',
        description: `${casterName} inscribes a Symbol (${glyph.label}) — the glyph is armed until dispelled or triggered. When triggered it fills a 60-foot-radius sphere with dim light for 10 minutes, and each creature in the sphere makes a ${glyph.saveType} saving throw (DC ${saveDc}) or suffers the glyph's ${glyph.label} effect.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[symbolHandler:arm-log-error]', e); });

    return { armed: true, record };
}

/**
 * GM DISPENSE face — the badge ×: removes the record + the log. The queued
 * glow clock (if any) is dropped with it (no stale evictor left behind).
 */
export async function dispelSymbolGlyph({ casterName, glyphKey, campaignName }) {
    const record = findSymbolRecord(casterName, glyphKey, campaignName);
    if (!record) {
        console.error(`[symbolHandler] dispelSymbolGlyph refused — no armed Symbol (${glyphKey}) record on ${casterName} (zero writes).`);
        return { dispelled: false };
    }
    dropQueuedSymbolExpiry(casterName, record.name, campaignName);
    const receipt = await updateSymbolRecord(casterName, campaignName, record.name, { __remove: true });
    const refusal = unconfirmedRecordWriteRefusal(campaignName, casterName, `the Symbol (${record.label}) record removal`, receipt,
        { dispelled: false, description: 'Symbol refused: the dispel could not be confirmed by the server. Nothing was dispelled.' });
    if (refusal) return refusal;
    await addEntry(campaignName, {
        type: 'automation',
        automationType: 'symbol_dispelled',
        characterName: casterName,
        abilityName: 'Symbol',
        description: `${casterName}'s Symbol (${record.label}) is dispelled — the glyph ends without triggering.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[symbolHandler:dispel-log-error]', e); });
    return { dispelled: true };
}

// Per-target dispatch: monsters/type-less/unknown rows auto-roll (the
// fixpass#728 routing — ONLY an exact 'player' type takes the prompt branch);
// players get the indefinite prompt (no-timers law) + the pending save_result
// row (success: null — the fixpass#507 face-3 canon: PENDING is not FAILED).
async function dispatchTargetSaves({ record, targets, characters, campaignName }) {
    const casterName = record.caster;
    const results = [];
    const pending = [];
    for (const creature of targets) {
        const targetName = creature.name;
        const saveBonus = creature.saveBonuses?.[normalizeSaveType(record.saveType).toLowerCase()] ?? 0;
        const isNpc = creature.type !== 'player';
        if (isNpc) {
            const saveRoll = rollD20();
            const saveTotal = saveRoll + saveBonus;
            const success = saveTotal >= record.saveDc;
            sendSaveResult(campaignName, targetName, {
                promptId: utils.guid(),
                success,
                roll: saveRoll,
                total: saveTotal,
                saveBonus,
                rawRolls: [saveRoll, saveRoll],
            });
            const outcome = await resolveSymbolTargetSave({ record, targetName, success, detail: { roll: saveRoll, total: saveTotal, saveBonus }, characters, campaignName });
            results.push(outcome);
        } else {
            // FLEET BOOKING LANE (bug-symbol-trigger-modal-vanishes-player-saves-
            // unresolvable leg C): the raw sendSavePrompt + local-pending shape
            // this branch used to ride NEVER booked the promptId into the
            // campaign's pendingSaveListenerPrompts book, so App.jsx
            // redispatchSaveResult fired the save-result window event on NO
            // client — a cross-tab answer (the realistic flow: GM triggers, the
            // PLAYER answers on their own device) drained nowhere and the
            // pending save_result row orphaned at success:null forever.
            // createSaveListener is the established booker (the executeManeuver
            // runManeuverSave / openHandTechnique / warMagicCantrip / spellThief
            // twins): it stamps pendingSavePrompts + pendingSaveListenerPrompts,
            // sends the arrival prompt, and resolves its promise on the fleet
            // save-result lane. suppressOutcomeLog: the symbol lane stamps its
            // OWN attributed verdict row (resolveSymbolTargetSave) — the generic
            // fleet row would double-stamp (the one-roll-one-row law,
            // bug-save-result-rows-attribute-character-unknown). The promise is
            // fire-and-forget (the established never-await doctrine): the
            // SymbolTriggerModal resolving stage owns the UI drain while it is
            // mounted; the floating resolution only sweeps the book row.
            const { promptId } = createSaveListener(campaignName, {
                targetName,
                attackerName: casterName,
                saveType: record.saveType,
                saveDc: record.saveDc,
                sourceName: casterName,
                suppressOutcomeLog: true,
            });
            pending.push({ promptId, targetName, saveType: record.saveType, saveDc: record.saveDc });
            await addEntry(campaignName, {
                type: 'save_result',
                characterName: casterName,
                rollType: 'save-symbol',
                targetName,
                saveDc: record.saveDc,
                saveType: record.saveType,
                success: null,
                description: `${targetName} must make a ${record.saveType} save (DC ${record.saveDc}) against ${casterName}'s Symbol (${record.label})...`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[symbolHandler:prompt-log-error]', e); });
        }
    }
    return { results, pending };
}

/**
 * GM TRIGGER face — the ruling's approximation: the GM picks the creatures in
 * the 60-ft sphere (no spatial/LOS automation — option (a) is NOT built).
 * Round latch: the same glyph cannot fire twice in one round (fleet
 * oncePerTurn idiom). First trigger arms the 100-round glow clock; later
 * triggers (later rounds) re-fire the glowing glyph.
 */
export async function triggerSymbolGlyph({ casterName, glyphKey, campaignName, targetNames, characters = [] }) {
    const record = findSymbolRecord(casterName, glyphKey, campaignName);
    if (!record) {
        console.error(`[symbolHandler] triggerSymbolGlyph refused — no armed Symbol (${glyphKey}) record on ${casterName} (zero writes).`);
        logFeatureRefusal(campaignName, { featureName: 'Symbol', characterName: casterName, reason: 'symbol_glyph_not_armed', why: 'no armed glyph of that kind is standing on the caster.' });
        return { triggered: false, description: `No armed Symbol (${glyphKey}) glyph is standing on ${casterName}. Nothing happened.` };
    }

    const cs = await loadCombatSummary(campaignName);
    if (!cs || !Array.isArray(cs.creatures)) {
        console.error('[symbolHandler] triggerSymbolGlyph refused — the combat summary is unavailable (zero writes).');
        return { triggered: false, description: 'The combat summary is unavailable — the glyph did not fire. Nothing happened.' };
    }

    const featureName = `${SYMBOL_BUFF_PREFIX} (${record.label})`;
    const latch = await checkOncePerTurn(featureName, triggerLatchKey(record.glyph), casterName, campaignName);
    if (latch) {
        // Fleet refusal shape (checkOncePerTurn's own popup) — zero writes.
        return { triggered: false, popup: latch };
    }

    const targets = [];
    for (const name of targetNames || []) {
        const creature = cs.creatures.find(c => c.name === name);
        if (!creature) {
            console.error(`[symbolHandler] triggerSymbolGlyph — selected creature "${name}" is not on the combat summary; skipped for that row (loud, zero write).`);
            continue;
        }
        targets.push(creature);
    }
    if (!targets.length) {
        return { triggered: false, description: 'No creatures were selected — the glyph did not fire. Nothing happened.' };
    }

    await markOncePerTurn(featureName, triggerLatchKey(record.glyph), { name: casterName }, campaignName);

    let glowArmed = false;
    if (record.phase !== 'active') {
        // OWNER DURATION LAW: the book's "glows … for 10 minutes" ⇒ FINITE
        // 100-round count + until:'combat' (clauseDurationClock — never
        // Infinity; the armed phase itself carries NO clock — "until dispelled
        // or triggered" is indeterminate, class-5 GM-manual).
        const glow = clauseDurationClock(GLOW_DURATION_TEXT);
        await updateSymbolRecord(casterName, campaignName, record.name, { phase: 'active', activeRound: getCurrentCombatRound(campaignName) });
        addExpiration({
            attackerName: casterName,
            targetName: casterName,
            effects: [{ type: 'remove_active_buff', buffName: record.name }],
            campaignName,
            rounds: glow.rounds,
            until: glow.until,
        });
        glowArmed = true;
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'symbol_triggered',
            characterName: casterName,
            abilityName: 'Symbol',
            description: `${casterName}'s Symbol (${record.label}) is triggered! The glyph glows, filling a 60-foot-radius sphere with dim light for 10 minutes (${glow.rounds} rounds armed at 1 round = 6 seconds, swept early by a new combat or a rest) — ${targets.length} creature${targets.length === 1 ? '' : 's'} targeted.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[symbolHandler:trigger-log-error]', e); });
    } else {
        await addEntry(campaignName, {
            type: 'automation',
            automationType: 'symbol_triggered',
            characterName: casterName,
            abilityName: 'Symbol',
            description: `${casterName}'s glowing Symbol (${record.label}) fires again — ${targets.length} creature${targets.length === 1 ? '' : 's'} targeted.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[symbolHandler:retrigger-log-error]', e); });
    }

    const { results, pending } = await dispatchTargetSaves({ record, targets, characters, campaignName });
    return { triggered: true, glowArmed, results, pending };
}

// CLA-019 gate (Eyebite twin): aura-covered conditions are suppressed on a
// failed save (save still fails, condition never lands; suppression is
// logged), plus the character-level immunity gate. A lookup rejection is
// LOUD and aborts the resolution (the caller's lane keeps the honest face).
async function checkConditionImmunity({ record, targetName, characters, campaignName }) {
    let auraImmunities;
    try {
        auraImmunities = await getAuraConditionImmunities({ targetName, characters });
    } catch (e) {
        console.error(`[symbolHandler] Aura immunity lookup failed for ${targetName} — resolution aborted (loud):`, e);
        return { lookupFailed: true };
    }
    const targetCharacter = characters?.find(c => utils.getName(c.name) === targetName);
    const targetStats = targetCharacter?.computedStats || targetCharacter;
    const auraCovered = auraCoversCondition(auraImmunities, record.condition);
    const characterImmune = Boolean(targetStats) && playerIsImmuneToCondition({
        conditionKey: record.condition,
        playerStats: targetStats,
        getRuntimeValue,
        campaignName,
        auraImmunities: auraImmunities.immunities,
    });
    return { auraCovered, auraImmunities, immune: auraCovered || characterImmune };
}

// Death glyph: 10d10 Necrotic — full on fail, HALF on success (both branches
// roll; the row's ladder expression rides the record). The verified damage
// lane applies the post-save amount.
async function applyDeathGlyphDamage({ record, targetName, success, detail, characters, campaignName }) {
    const roll = rollExpression(record.damageExpression);
    if (!roll) {
        console.error(`[symbolHandler] Death glyph damage expression "${record.damageExpression}" unresolvable for ${targetName} — no damage applied (loud, never fabricate).`);
        return { text: `${targetName} — the Death glyph's damage could not be rolled; nothing applied.` };
    }
    const damageAfterSave = computeDamageAfterSave(roll.total, success, record.dcSuccess || 'none');
    if (!(damageAfterSave > 0)) {
        console.error(`[symbolHandler] Death glyph post-save damage computed 0 for ${targetName} from ${roll.total} — no damage applied (loud).`);
        return { text: `${targetName} — the Death glyph's damage resolved to nothing.` };
    }
    const fresh = await loadCombatSummary(campaignName);
    const result = await applyDamageToTarget(fresh, targetName, damageAfterSave, [record.damageType || 'Necrotic'], {
        campaignName,
        characters,
        ignoreResistance: false,
        attackerName: record.caster,
    });
    if (!result) {
        console.error(`[symbolHandler] Death glyph damage ${damageAfterSave} could not be applied to ${targetName} (victim absent — loud no-op).`);
        return { text: `${targetName} — the glyph's damage could not be applied.` };
    }
    const dealt = Number.isFinite(result.finalDamage) ? result.finalDamage : damageAfterSave;
    addTargetResult(campaignName, { targetName, saveResult: success ? 'success' : 'failure', roll: detail.roll ?? 0, total: detail.total ?? 0, conditions: [], appliedDamage: dealt });
    return { text: `${targetName} takes ${dealt} Necrotic from the Death glyph (${success ? 'half — the save succeeded' : 'full — the save failed'}).` };
}

// Condition glyph (Fear/Pain/Sleep/Stunning): the Tasha's-idiom stamp —
// condition + meta + the {type:'condition'} clock (#981 canon) + the applied
// row. OWNER DURATION LAW: '1 minute' → 10 rounds / '10 minutes' (Sleep) →
// 100 rounds, both until:'combat' (clauseDurationClock — never Infinity).
async function applyConditionGlyph({ record, targetName, detail, campaignName }) {
    const clock = clauseDurationClock(record.durationText || '1 minute');
    if (!clock) {
        console.error(`[symbolHandler] Glyph "${record.glyph}" duration "${record.durationText}" unparseable — the effect lands WITHOUT a clock (loud; rest sweeps/GM manual remain the enders).`);
    }
    const conditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== record.condition);
    setRuntimeValue(targetName, 'activeConditions', [...filtered, record.condition], campaignName);
    const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    setRuntimeValue(targetName, 'activeConditionMeta', {
        ...existingMeta,
        [record.condition]: { ...(existingMeta[record.condition] || {}), dc: record.saveDc, ability: String(record.saveType).toLowerCase() },
    }, campaignName);
    if (clock) {
        addExpiration({ attackerName: record.caster, targetName, effects: [{ type: 'condition', condition: record.condition }], campaignName, rounds: clock.rounds, until: clock.until });
    }
    const conditionLabel = record.condition.charAt(0).toUpperCase() + record.condition.slice(1);
    await addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: conditionLabel,
        reason: 'Symbol spell',
        note: `${targetName} gains the ${conditionLabel} condition from ${record.caster}'s Symbol (${record.label}).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[symbolHandler:condition-log-error]', e); });
    addTargetResult(campaignName, { targetName, saveResult: 'failure', roll: detail.roll ?? 0, total: detail.total ?? 0, conditions: [record.condition], appliedDamage: 0 });
    return { text: `${targetName} fails the save — ${conditionLabel} for ${record.durationText}.` };
}

// te glyph (Discord/Hopelessness/Insanity): the registry-validated key
// stamps + its remove_target_effect clock + the grant row.
async function applyTeGlyph({ record, targetName, detail, campaignName }) {
    const clock = clauseDurationClock(record.durationText || '1 minute');
    if (!clock) {
        console.error(`[symbolHandler] Glyph "${record.glyph}" duration "${record.durationText}" unparseable — the effect lands WITHOUT a clock (loud; rest sweeps/GM manual remain the enders).`);
    }
    registerTargetEffect(campaignName, targetName, record.teKey, record.caster, { dc: record.saveDc, saveType: record.saveType, duration: record.durationText });
    if (clock) {
        addExpiration({ attackerName: record.caster, targetName, effects: [{ type: 'remove_target_effect', effectKey: record.teKey, source: record.caster, target: targetName }], campaignName, rounds: clock.rounds, until: clock.until });
    }
    await addEntry(campaignName, {
        type: 'automation',
        automationType: `${record.teKey}_granted`,
        characterName: record.caster,
        targetName,
        abilityName: 'Symbol',
        description: `${targetName} fails the Symbol (${record.label}) glyph — the ${record.label} effect takes hold for ${record.durationText}${clock ? ` (${clock.rounds} rounds at 1 round = 6 seconds)` : ''}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[symbolHandler:te-grant-log-error]', e); });
    addTargetResult(campaignName, { targetName, saveResult: 'failure', roll: detail.roll ?? 0, total: detail.total ?? 0, conditions: [], appliedDamage: 0 });
    return { text: `${targetName} fails the save — the ${record.label} effect takes hold.` };
}

// The suppressed face (CLA-019 gate fired): the save still FAILED, but the
// condition never lands — the auto-success row + the immune target-result are
// the honest record (Eyebite twin copy).
async function suppressConditionByImmunity({ record, immunity, targetName, featureName, saveType, saveDc, detail, campaignName }) {
    if (immunity.auraCovered) {
        logAuraConditionImmunity({ campaignName, targetName, conditionKey: record.condition, auraImmunities: immunity.auraImmunities, sourceAbility: featureName });
    }
    await addEntry(campaignName, {
        type: 'save_result',
        characterName: record.caster,
        rollType: 'save-symbol',
        targetName,
        saveDc,
        saveType,
        success: true,
        description: `${targetName} is immune to ${record.condition} and automatically succeeds on the save against ${featureName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[symbolHandler:immune-log-error]', e); });
    addTargetResult(campaignName, { targetName, saveResult: 'immune', roll: detail.roll ?? 0, total: detail.total ?? 0, conditions: [], appliedDamage: 0 });
    return { text: `${targetName} is immune to ${record.condition} — unaffected.` };
}

/**
 * SAVE-RESOLUTION face — applies the glyph's effect for ONE answered save
 * (NPC instant lane + player save-result lane share it). Death rolls its
 * 10d10 once and takes the post-save amount (full fail / half success).
 * Condition glyphs ride the CLA-019 aura/immunity gate (Eyebite twin); te
 * glyphs stamp the registry-validated key + its remove_target_effect clock.
 */
export async function resolveSymbolTargetSave({ record, targetName, success, detail = {}, characters = [], campaignName }) {
    const casterName = record.caster;
    const featureName = `${SYMBOL_BUFF_PREFIX} (${record.label})`;
    const saveType = record.saveType;
    const saveDc = record.saveDc;

    if (!success && record.condition) {
        const immunity = await checkConditionImmunity({ record, targetName, characters, campaignName });
        if (immunity.lookupFailed) return { targetName, resolved: false };
        if (immunity.immune) {
            return { targetName, ...(await suppressConditionByImmunity({ record, immunity, targetName, featureName, saveType, saveDc, detail, campaignName })) };
        }
    }

    await addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-symbol',
        targetName,
        saveDc,
        saveType,
        success,
        description: success
            ? `${targetName} succeeded on ${saveType} save against ${featureName}.`
            : `${targetName} failed ${saveType} save against ${featureName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[symbolHandler:save-result-log-error]', e); });

    if (record.glyph === 'death') {
        return { targetName, ...(await applyDeathGlyphDamage({ record, targetName, success, detail, characters, campaignName })) };
    }

    if (success) {
        addTargetResult(campaignName, { targetName, saveResult: 'success', roll: detail.roll ?? 0, total: detail.total ?? 0, conditions: [], appliedDamage: 0 });
        return { targetName, text: `${targetName} succeeded on the ${saveType} save. Unaffected.` };
    }

    // FAILED — the glyph's effect lands (condition or te; death returned above).
    if (record.condition) {
        return { targetName, ...(await applyConditionGlyph({ record, targetName, detail, campaignName })) };
    }
    if (record.teKey) {
        return { targetName, ...(await applyTeGlyph({ record, targetName, detail, campaignName })) };
    }

    // Unreachable by construction (every non-death glyph carries condition or
    // teKey — the tables above are the only producers) — loud honest tail.
    console.error(`[symbolHandler] resolveSymbolTargetSave — record for glyph "${record.glyph}" carries neither condition nor teKey (data hole; loud no-op).`);
    return { targetName, text: `${targetName} — the glyph's effect could not be resolved.` };
}

export { SYMBOL_BUFF_PREFIX, GLOW_DURATION_TEXT, SYMBOL_GLYPHS_5E, SYMBOL_GLYPHS_2024 };