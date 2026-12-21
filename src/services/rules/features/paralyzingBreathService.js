import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// MA-0248: Ancient Silver Dragon Paralyzing Breath. A failed CON save (DC 24)
// first FAILURE stages Incapacitated until the end of the target's next turn,
// when it repeats the save; a SECOND failure Paralyzes it, repeating the save
// at the end of each of its turns and ending on a success, with an automatic
// success after the authored minute count (disk: 1 minute).
//
// OWNER DURATION LAW (AGENTS.md restated 2026-11-29 — supersedes the
// 2026-10/16 Infinity-sentinel program): 1 round = 6 seconds. Every
// staged_paralysis disk row authors paralyzed_minutes ≥ 1 (Ancient Silver
// Dragon + Silver Dragon Wyrmling: 1 minute), so the escalation clock is the
// canonical FINITE count at that rate — 1×10 = 10 rounds — carrying the
// until:'combat' sweep marker (expirationQueue.js:7-22;
// sweepCombatScopedExpirations drains it at a new initiative roll / short
// rest / long rest — whichever seam hits FIRST wins; counts tick only at
// round seams, never wall-clock). `rounds: Infinity` is RETIRED — never
// emitted here. The escalation count is DERIVED from the transported authored
// minutes, never a laundered hardcode; a producer that loses the transport
// bytes mid-flight still throws LOUD (no-fallbacks law).
//
// MA-0068 staged-sleep shape (stage te + turn-END repeat-save seam + clock),
// sibling to weakeningBreathService MA-0102 — NOT the sleep_staged te:
// paralysis never wakes on damage, so it rides its own registered te key and
// sleepService.wakeSleepOnDamage (keyed to sleep_staged) stays untouched.
// Zero damage row — HP untouched; ladder events all log (AGENTS.md logging).
// fix#343 (#1390 te-source collision class): readers are now SOURCE-AWARE —
// every staged te on a target adjudicates its own ladder (fix#112 mirror);
// the turn-END returns { handled, results[] }, one row per source instance.

export const PARALYZING_STAGED_TE = 'paralyzing_staged';

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function targetOf(te) {
    // #1390 array-branch deleted (writers census QED, fix#285 shape): sole te
    // constructor is stageEffect below — `target: targetName` SCALAR, armed by
    // stageParalysisTargets one name at a time (SaveAttackAoeModal.jsx:812
    // passes [targetName] as a NAME list, each its own te). ZERO producers ever
    // write an array-shaped target for paralyzing_staged te, in src or tests.
    return te?.target;
}

function capitalize(word) {
    const s = String(word || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
}

const SAVE_TYPE_WORDS = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

function saveTypeAbbr(saveType) {
    const s = String(saveType || 'con').toLowerCase();
    if (SAVE_TYPE_WORDS[s]) return s;
    return Object.keys(SAVE_TYPE_WORDS).find(k => SAVE_TYPE_WORDS[k].toLowerCase() === s) || 'con';
}

// fix#343 (#1390/#1295 te-source collision class, reader half): identity law
// is target+effect+source (registerTargetEffect, targetEffectDefinitions.js
// :1508-1509; registry fields for paralyzing_staged include 'source' :549)
// and EVERY producer stamps te.source=source: casterName (:73 — the attacker
// dragon's combat-instance name, SaveAttackAoeModal.jsx:812 casterName:
// playerStats.name). Producers were audited complete this pass, so the fix
// is purely reader-side, the exact fix#112 weakeningBreath precedent: ALL
// instances per target adjudicate their OWN ladder at their OWN dc, and
// every mutation triple-matches (effect && target && source, strict ===,
// #1517 null canon). Pre-fix the source-blind find/findIndex let a second
// same-named dragon's ladder silently replace/inherit the first dragon's te.
function findStagedEffects(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.filter(te => te.effect === PARALYZING_STAGED_TE && targetOf(te) === targetName);
}

function stagedIndex(effects, targetName, casterName) {
    return effects.findIndex(te => te.effect === PARALYZING_STAGED_TE && targetOf(te) === targetName && te.source === casterName);
}

// #1390 quirk preserved: any stage that is not lowercase 'paralyzed' rides
// the stage-1 (Incapacitated) leg.
function derivedStage(te) {
    return te.stage === 'paralyzed' ? 'paralyzed' : 'incapacitated';
}

// Sibling-ladder guard (fix#343 corollary of fix#112 two-ladders-two-DCs):
// conditions are TARGET-scoped stores — while ANOTHER source's ladder on the
// same target still rides `stage`, that stored condition belongs to it and
// one dragon's repeat-save outcome must not strip it.
function siblingHoldsStage(effects, targetName, stage) {
    return effects.some(te => te.effect === PARALYZING_STAGED_TE && targetOf(te) === targetName && derivedStage(te) === stage);
}

function applyCondition(targetName, condition, campaignName, skipSync) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== lower(condition));
    setRuntimeValue(targetName, 'activeConditions', [...filtered, condition], campaignName, skipSync);
}

function removeCondition(targetName, condition, campaignName, skipSync) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== lower(condition));
    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName, skipSync);
    }
}

// #755 producer-contract guard (no-fallbacks law): the MonsterCardModal
// stagedParalysis transport is { until: 'combat', paralyzedMinutes } verbatim
// (MonsterCardModal.jsx stagedParalysisForAction) — every staged_paralysis
// disk row authors paralyzed_minutes ≥ 1, so ≥1-minute ⇒ COMBAT-SCOPED per
// the no-timers duration policy. A missing/invalid key is a producer bug:
// throw LOUD, never fabricate the retired 10-round countdown. Sub-minute
// transports are also REFUSED here (loud, pinned): policy would demand a
// finite round clock this ladder does not implement — if a sub-minute
// paralysis row is ever authored, this seam must grow that clock
// deliberately, never by silent pass-through.
function requireCombatScopedParalysis(options) {
    const paralyzedMinutes = Number(options.paralyzedMinutes);
    if (options.until !== 'combat' || !Number.isFinite(paralyzedMinutes) || paralyzedMinutes < 1) {
        console.error(`[paralyzingBreathService] refusing to stage ${PARALYZING_STAGED_TE} without the combat-scoped transport { until: 'combat', paralyzedMinutes >= 1 } — got`, options);
        throw new Error('stageParalysisTargets requires { until: "combat", paralyzedMinutes } — never a fabricated round clock');
    }
    return paralyzedMinutes;
}

// Escalation-clock minutes: the te's AUTHORED paralyzedMinutes counted at
// 1 round = 6 seconds. A sparse GM-added te (registry adder fields are
// ['source','dc']-sparse) falls back to the RULES-DEFINED 1 minute — BOTH
// staged_paralysis disk rows author paralyzed_minutes: 1 (Ancient Silver
// Dragon + Silver Dragon Wyrmling), so the fallback is book-true for every
// row this lane can meet. (F25 census 2026-12-21: the former "dc ?? 24"
// sibling was NOT rules-defined — the two rows author DC 24 vs 13 — and was
// replaced by the validate-first refusal at the turn-END consumer below.)
const RULES_PARALYZED_MINUTES = 1;

function authoredParalyzedMinutes(te) {
    const minutes = Number(te?.paralyzedMinutes);
    return Number.isFinite(minutes) && minutes >= 1 ? minutes : RULES_PARALYZED_MINUTES;
}

function stageEffect(targetName, casterName, saveDc, options) {
    return {
        target: targetName,
        effect: PARALYZING_STAGED_TE,
        source: casterName,
        condition: 'incapacitated',
        stage: 'incapacitated',
        dc: saveDc,
        saveType: saveTypeAbbr(options.saveType || 'CON').toUpperCase(),
        duration: 'staged_until_repeat_save',
        label: options.label || 'Paralyzing Breath',
        logLabel: options.logLabel || options.label || 'Paralyzing Breath',
        // Authored minutes ride verbatim (display/provenance AND the
        // escalation clock counts them at 1 round = 6 seconds); until:'combat'
        // is the sweep marker — finite count + marker, never Infinity.
        paralyzedMinutes: requireCombatScopedParalysis(options),
        until: 'combat',
    };
}

// First-failed-save staging (cone picker NPC auto-leg and PC prompt leg both
// route here via SaveAttackAoeModal): Incapacitated + staged te. NO caster
// concentration, NO damage-wake consumer (stageSleepTargets concentrate:false
// shape, minus the sleep wake hook). The combat-scoped transport is validated
// ONCE UP FRONT — a refused staging leaves ZERO state behind (no
// half-staged Incapacitated target beside a missing te).
export async function stageParalysisTargets(campaignName, casterName, targetNames, saveDc, options = {}) {
    requireCombatScopedParalysis(options);
    const staged = [];
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];

    for (const targetName of targetNames) {
        applyCondition(targetName, 'incapacitated', campaignName, false);
        const stagedEffect = stageEffect(targetName, casterName, saveDc, options);
        // fix#343: source-matched dedup — the CALLER knows its own source:
        // casterName is stageParalysisTargets' 2nd parameter (SaveAttackAoeModal
        // :812 passes casterName: playerStats.name — the breathing dragon). A
        // same-source re-stage RESETS this dragon's ladder; a DIFFERENT-source
        // re-stage now COEXISTS as its own ladder (two ladders, two DCs)
        // instead of silently overwriting the first dragon's te envelope.
        const existingIdx = stagedIndex(effects, targetName, casterName);
        if (existingIdx >= 0) {
            effects[existingIdx] = stagedEffect;
        } else {
            effects.push(stagedEffect);
        }
        staged.push(targetName);
    }

    writeTargetEffectsBucket(effects, campaignName);
    return staged;
}

// Player repeats via queued save prompt; NPCs auto-roll inline
// (sleepService resolveSleepRepeatSave shape).
async function resolveRepeatSave({ csCreature, targetName, casterName, saveDc, campaignName, label }) {
    if (csCreature?.type !== 'player') {
        const saveBonus = csCreature?.saveBonuses?.con ?? 0;
        const roll = Math.floor(Math.random() * 20) + 1;
        return { roll, saveBonus, success: (roll + saveBonus) >= saveDc };
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc,
        dcSuccess: 'none',
        sourceName: casterName,
        condition: `${label} (repeat save)`,
    });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: label,
        description: `${targetName} repeats its Constitution save (DC ${saveDc}) at the end of its turn.`,
        promptId,
    }).catch((e) => { console.error('[paralyzingBreathService] Error logging repeat save:', e); });

    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Repeat-save success: strip THIS source's staged te (+ the current stage
// condition, unless a sibling ladder on the same target still rides it) —
// endSleepOnSaveSuccess shape, fix#112 AND-triple strip mirror
// (weakeningBreathService.js:118-124, clearExpirationEffects.js:255-261).
function endStagedParalysis({ targetName, casterName, campaignName, skipSync, label, stage }) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const idx = stagedIndex(effects, targetName, casterName);
    if (idx >= 0) effects.splice(idx, 1);
    writeTargetEffectsBucket(effects, campaignName, skipSync);
    if (!siblingHoldsStage(effects, targetName, stage)) {
        removeCondition(targetName, stage, campaignName, skipSync);
    }
    addEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: capitalize(stage),
        reason: `${label} ends (repeat save succeeded)`,
        sourceName: casterName,
    }).catch((e) => { console.error('[paralyzingBreathService] Error logging condition removal:', e); });
}

// Repeat-save first fail: escalate THIS source's te Incapacitated → Paralyzed
// (applySleepTurnEnd escalation shape). The expiration clock is the owner-law
// FINITE count — the te's authored minutes at 1 round = 6 seconds — carrying
// the until:'combat' sweep marker (expirationQueue.js:7-22): maturity OR
// sweep, whichever seam hits first, ends it. The te mutation triple-matches
// so a sibling dragon's te on the same target is never the row edited
// (fix#343).
function escalateToParalyzed({ targetName, casterName, campaignName, skipSync, label, paralyzedMinutes }) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const idx = stagedIndex(effects, targetName, casterName);
    if (idx >= 0) {
        effects[idx] = { ...effects[idx], stage: 'paralyzed', condition: 'paralyzed' };
    }
    writeTargetEffectsBucket(effects, campaignName, skipSync);
    if (!siblingHoldsStage(effects, targetName, 'incapacitated')) {
        removeCondition(targetName, 'incapacitated', campaignName, skipSync);
    }
    applyCondition(targetName, 'paralyzed', campaignName, skipSync);
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'paralyzed' },
        { type: 'remove_target_effect', effectKey: PARALYZING_STAGED_TE, source: casterName, target: targetName },
    ], campaignName, rounds: paralyzedMinutes * 10, until: 'combat' });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Paralyzed',
        reason: `${label} (failed repeat save)`,
        sourceName: casterName,
        note: `${targetName} is Paralyzed. It repeats the save at the end of each of its turns, ending the effect on itself on a success; after ${paralyzedMinutes} minute${paralyzedMinutes === 1 ? '' : 's'} it succeeds automatically (lasts ${paralyzedMinutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
    }).catch((e) => { console.error('[paralyzingBreathService] Error logging paralyzed condition:', e); });
}

// Turn-END consumer (navigationHandlers.applyOutgoingTurnEndPasses seam —
// beside applySleepTurnEnd / applyWeakeningBreathTurnEnd). #1390 fix#343: the
// caller seam carries NO dragon identity (campaignName + outgoing creature
// only), so the ladder is adjudicated PER SOURCE INSTANCE — every
// paralyzing_staged te on the target repeats its own save at its own dc;
// success strips that instance's own te + logs its own source; a first fail
// escalates Incapacitated → Paralyzed on the owner-law clock (the te's
// authored minutes at 1 round = 6 seconds + the until:'combat' sweep
// marker — maturity OR sweep, whichever hits first); a fail while Paralyzed
// keeps it (the count advances only at round seams and the marker drains it
// only at the combat seams).
// Instances process sequentially in store order; a PC under two dragons gets
// two queued prompts, each waiting indefinitely (turn-based, no-clock law).
// A sourceless te cannot be attributed to any dragon — REFUSED LOUDLY
// (no-fallbacks law; producers always stamp te.source :73, so a sourceless
// row is a GM/orphan artifact the GM must resolve; it never ladders).
export async function applyParalyzingBreathTurnEnd(campaignName, targetName, options = {}) {
    const stagedEffects = findStagedEffects(targetName, campaignName);
    if (!stagedEffects.length) {
        return { handled: false };
    }

    const skipSync = options.skipSync === true;
    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);

    const results = [];
    for (const stagedEffect of stagedEffects) {
        const casterName = stagedEffect.source;
        if (casterName == null) {
            console.error(`[paralyzingBreathService] sourceless ${PARALYZING_STAGED_TE} te on ${targetName} — refusing to adjudicate its ladder`);
            continue;
        }
        // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 24` was a
        // FABRICATION on this MULTI-monster lane — the two staged_paralysis
        // disk rows author per-monster statblock DCs (Silver Dragon Wyrmling
        // 13 / Ancient Silver Dragon 24, both book-verified); 24 was wrong for
        // the wyrmling. A dc-less te is a data hole: REFUSE that ladder
        // (sourceless-shape mirror above), zero writes, loud log — the GM must
        // stamp the te's dc.
        if (stagedEffect.dc == null) {
            console.error(`[paralyzingBreathService] ${PARALYZING_STAGED_TE} te on ${targetName} (source ${casterName}) carries NO dc — refusing to adjudicate its ladder: no fabricated save DC (the retired ?? 24 was wrong for the Silver Dragon Wyrmling's 13; the GM must stamp the te's dc)`);
            continue;
        }
        const saveDc = stagedEffect.dc;
        const label = stagedEffect.label || 'Paralyzing Breath';
        const stage = derivedStage(stagedEffect);
        const paralyzedMinutes = authoredParalyzedMinutes(stagedEffect);

        const { roll, saveBonus, success } = await resolveRepeatSave({ csCreature, targetName, casterName, saveDc, campaignName, label });
        const total = roll + saveBonus;

        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-paralyzing-repeat',
            targetName,
            saveDc,
            saveType: 'CON',
            success,
            roll,
            total,
            saveBonus,
            description: success
                ? `${targetName} succeeded on its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — ${label} ends.`
                : stage === 'incapacitated'
                    ? `${targetName} failed its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — becomes Paralyzed.`
                    : `${targetName} failed its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — remains Paralyzed (auto-succeeds after ${paralyzedMinutes} minute${paralyzedMinutes === 1 ? '' : 's'} — lasts ${paralyzedMinutes * 10} rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
        }).catch((e) => { console.error('[paralyzingBreathService] Error logging repeat save result:', e); });

        if (success) {
            endStagedParalysis({ targetName, casterName, campaignName, skipSync, label, stage });
        } else if (stage === 'paralyzed') {
            // remains Paralyzed — write-inert; the finite count advances only
            // at round seams and the until:'combat' marker drains it at the
            // combat seams (new initiative roll / short or long rest).
        } else {
            escalateToParalyzed({ targetName, casterName, campaignName, skipSync, label, paralyzedMinutes });
        }
        results.push({ source: casterName, success, roll, total });
    }

    if (!results.length) return { handled: false };
    return { handled: true, results };
}
