import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import storage from '../../ui/storage.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { addConcentration } from '../../combat/concentration/concentrationService.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { hasTranceTrait } from '../effects/tranceRules.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { sweepClassForRounds } from '../effects/durationLadder.js';
import { executeHandler } from '../../automation/index.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

export const SLEEP_TE_EFFECT = 'sleep_staged';

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function targetOf(te) {
    return Array.isArray(te?.target) ? te.target[0] : te?.target;
}

// fix#343 (#1414 te-source collision class, reader half; fix#112 weakeningBreath
// precedent): ALL instances of the key on the target — every distinct-source te
// adjudicates its OWN ladder at its OWN dc/saveType. Identity law: the registry
// dedups target+effect+source (targetEffectDefinitions.js:1508-1509) and every
// producer stamps te.source=casterName (stageSleepEffect :108; sleepHandler.js:194
// casterName=playerStats.name :107; SaveAttackAoeModal :766 same) — census proved
// producers complete, so this is a purely reader-side fix. Pre-fix `.find` picked
// the first row and silently adjudicated a second dragon's CON ladder at the
// spell's (or another dragon's) dc envelope.
function findSleepEffects(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.filter(te => te.effect === SLEEP_TE_EFFECT && targetOf(te) === targetName);
}

function sleepIndex(effects, targetName, casterName) {
    return effects.findIndex(te => te.effect === SLEEP_TE_EFFECT && targetOf(te) === targetName && te.source === casterName);
}

// Sibling-ladder guard (fix#343): conditions are TARGET-scoped stores — while
// another source's sleep ladder on the same target still rides `stage`
// (strict lowercase — the :197 gate law), the stored condition belongs to it.
function siblingSleepHoldsStage(effects, targetName, stage) {
    return effects.some(te => te.effect === SLEEP_TE_EFFECT && targetOf(te) === targetName && te.stage === stage);
}

function blocksSleepViaImmunities(immunities) {
    return immunities.includes('exhaustion') || immunities.includes('magical sleep');
}

const SLEEP_IMMUNE_MONSTER_TYPES = ['undead', 'construct'];

// 5e-2014 charm clause — owner ruling W12(a) (test-maintain-gated.md SESSION
// 25 Wave 12, :161): the 5e Sleep text ("Undead and creatures immune to being
// charmed aren't affected by this spell" — public/data/spells.json Sleep row)
// is service-law for 5e-context creatures; charmed-only fey (the Fey Spirit
// rows) are unaffected by the 5e Sleep spell. The 2024 Sleep text carries NO
// charm clause — its lawed gates (exhaustion via the disk text, Trance via
// "Creatures that don't sleep, such as elves", the type gate) are UNCHANGED.
// Rules-field branch: the creature's OWN `rules` field decides the face —
// '2024' skips the clause; an explicit '5e' or an ABSENT field (→ default
// '5e', the rulesFactory.js:27 `rules || '5e'` idiom) honors it.
function is5eCharmContext(rulesField) {
    return (rulesField || '5e') !== '2024';
}

function playerSleepImmunity(csCreature, characters) {
    const character = (characters || []).find(ch => ch.name === csCreature.name);
    const stats = character?.computedStats || character;
    if (!stats) return false;
    if (hasTranceTrait(stats)) return true;
    if (blocksSleepViaImmunities((stats.immunities || []).map(lower))) return true;
    // 5e charm clause (W12(a)): the character's own rules field — roster rows
    // carry the character JSON's top-level rules (App.jsx:963
    // `{ ...character, computedStats }` idiom); the charm immunity reads the
    // SAME immunities key the exhaustion gate above uses.
    if (!is5eCharmContext(character?.rules)) return false;
    return (stats.immunities || []).map(lower).includes('charmed');
}

function monsterDataSleepImmunity(monster) {
    // condition_immunities is the canonical split key on every row since the
    // no-legacy sweep (2026-11-16) — the mixed-`immunities` fallback is gone.
    const conditionImmunities = (monster.condition_immunities || []).map(lower);
    if (conditionImmunities.includes('exhaustion')) return true;
    // 5e charm clause (W12(a)): monster rows carry NO rules field — monsters
    // .json is 5e-shared (no public/data/2024/monsters.json exists), so the
    // bestiary face's rules context is the '5e' default (absent field, per
    // the is5eCharmContext idiom) and the clause reads the SAME canonical
    // condition_immunities key the exhaustion oracle above uses.
    return conditionImmunities.includes('charmed');
}

export async function isSleepImmune(campaignName, csCreature, characters) {
    if (!csCreature) return false;

    if (SLEEP_IMMUNE_MONSTER_TYPES.includes(lower(csCreature.monsterType))) return true;
    if (blocksSleepViaImmunities((csCreature.immunities || []).map(lower))) return true;

    if (csCreature.type === 'player') {
        return playerSleepImmunity(csCreature, characters);
    }

    const monster = await getMonsterData(csCreature.name);
    return monster ? monsterDataSleepImmunity(monster) : false;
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

const SAVE_TYPE_WORDS = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

// Accepts 'WIS' or 'Wisdom'; defaults keep the Sleep spell byte-identical.
function saveTypeAbbr(saveType) {
    const s = String(saveType || 'wis').toLowerCase();
    if (SAVE_TYPE_WORDS[s]) return s;
    return Object.keys(SAVE_TYPE_WORDS).find(k => SAVE_TYPE_WORDS[k].toLowerCase() === s) || 'wis';
}

function saveTypeWord(saveType) {
    return SAVE_TYPE_WORDS[saveTypeAbbr(saveType)] || String(saveType || 'Wisdom');
}

// MA-0068: options parameterize monster Sleep Breath staging (CON save, no
// caster concentration). OWNER DURATION LAW (AGENTS.md restated 2026-11-29 —
// supersedes the 2026-10/16 Infinity-sentinel program): 1 round = 6 seconds,
// every authored duration stores a FINITE count at that rate carrying the
// until:'combat' sweep marker. BOTH faces author ≥1 minute — the Sleep spell
// disk duration is "Concentration, up to 1 minute" (spell face: 1 minute ⇒
// 10 rounds; the absent-key default keeps that face) and the breath disk
// rows author unconscious_minutes:10 (Adult+Ancient Brass: 10 minutes ⇒ 100
// rounds) — so each face escalates on its OWN finite count + marker
// (expirationQueue.js:7-22; sweepCombatScopedExpirations drains at a new
// initiative roll, short rest, or long rest — maturity OR sweep, whichever
// hits first; `rounds: Infinity` is RETIRED, never emitted here). The count
// is DERIVED from the transported authored minutes × 10, never a laundered
// hardcode (Spiritual Weapon fix#108 precedent: the clock is only the
// auto-success backstop — it never pre-empts the spell's concentration
// break; wakeSleepOnDamage stays the real ender for both faces either way).
// unconsciousMinutes is DISPLAY/PROVENANCE copy riding the te verbatim; its
// absent-key default (1) is the RULES-DEFINED Sleep-spell duration (the
// fix#343-C sparse-te census: a te missing these keys IS the spell face —
// the GM adder field set for sleep_staged is ['source','dc']
// (targetEffectDefinitions.js:533) under label 'Sleep'). An explicitly
// passed byte that is not a finite ≥1 minute is a PRODUCER BUG: throw LOUD
// (no-fallbacks law), never silently substitute another count.
function sleepStageSpec(options = {}) { // demoted #1420 census: ZERO external importers — callers stageSleepTargets :141 / applySleepTurnEnd per-instance loop only; test pins ride the public stageSleepTargets surface (#82-class twin of fix#297's getInspiringSmitePassives)
    // Retired ×10 transport bytes are producer bugs, never silently ignored:
    // a caller still handing unconsciousRounds/wrong-until would otherwise
    // stage the SPELL face (default 1) while believing it armed the breath.
    if (options.unconsciousRounds !== undefined) {
        console.error('[sleepService] retired unconsciousRounds byte on a staging transport — the #755 transport is { until: "combat", unconsciousMinutes }; refusing', options);
        throw new Error('sleep staging accepts unconsciousMinutes (combat-scoped), never unconsciousRounds');
    }
    if (options.until !== undefined && options.until !== 'combat') {
        console.error('[sleepService] non-combat-scoped until byte on a staging transport — both sleep faces are ≥1 minute ⇒ combat-scoped; refusing; got', options.until);
        throw new Error('sleep staging accepts until: "combat" only');
    }
    if (options.unconsciousMinutes !== undefined && (!Number.isFinite(Number(options.unconsciousMinutes)) || Number(options.unconsciousMinutes) < 1)) {
        console.error('[sleepService] refusing to stage sleep with a non-combat-scoped unconsciousMinutes byte — never a fabricated round clock; got', options.unconsciousMinutes);
        throw new Error('sleep staging requires unconsciousMinutes >= 1 (finite count at 1 round = 6 seconds + until:combat marker)');
    }
    const concentrate = options.concentrate !== false;
    return {
        concentrate,
        label: options.label || 'Sleep',
        logLabel: options.logLabel || 'Sleep spell',
        unconsciousMinutes: options.unconsciousMinutes ?? 1,
        until: 'combat',
        saveType: saveTypeAbbr(options.saveType || 'WIS').toUpperCase(),
        duration: concentrate ? 'concentration' : (options.duration || 'staged_until_repeat_save'),
    };
}

function stageSleepEffect(targetName, casterName, saveDc, spec) {
    return {
        target: targetName,
        effect: SLEEP_TE_EFFECT,
        source: casterName,
        condition: 'incapacitated',
        stage: 'incapacitated',
        dc: saveDc,
        saveType: spec.saveType,
        duration: spec.duration,
        label: spec.label,
        logLabel: spec.logLabel,
        // Authored minutes ride verbatim (display/provenance AND the
        // escalation clock counts them at 1 round = 6 seconds); until:'combat'
        // is the sweep marker — finite count + marker, never Infinity.
        unconsciousMinutes: spec.unconsciousMinutes,
        until: spec.until,
    };
}

export async function stageSleepTargets(campaignName, casterName, targetNames, saveDc, options = {}) {
    const spec = sleepStageSpec(options);
    const staged = [];
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];

    for (const targetName of targetNames) {
        applyCondition(targetName, 'incapacitated', campaignName, false);
        const sleepEffect = stageSleepEffect(targetName, casterName, saveDc, spec);
        // fix#343: source-matched dedup (registry law registerTargetEffect
        // :1508-1509). The CALLER knows its own source: casterName is
        // stageSleepTargets' 2nd parameter — sleepHandler.js:194 passes
        // playerStats.name (:107, the spell caster); SaveAttackAoeModal.jsx:766
        // passes the breathing dragon's name. Same-source re-cast RESETS this
        // caster's ladder (in-place replace); a DIFFERENT-source staging now
        // COEXISTS as its own ladder instead of silently clobbering the other
        // producer's CON/100-round breath envelope (pre-fix spell-vs-dragon
        // clobber pin flipped at sleepService.test.js #439/#1295).
        const existingIdx = sleepIndex(effects, targetName, casterName);
        if (existingIdx >= 0) {
            effects[existingIdx] = sleepEffect;
        } else {
            effects.push(sleepEffect);
        }
        staged.push(targetName);
    }

    writeTargetEffectsBucket(effects, campaignName);

    if (!spec.concentrate) return staged;

    const cs = getCombatSummary(campaignName);
    if (cs?.creatures) {
        const caster = cs.creatures.find(c => c.name === casterName);
        if (caster && caster.concentration?.spell !== 'Sleep') {
            addConcentration(cs, casterName, 'Sleep', saveDc);
            storage.set('combatSummary', cs, campaignName);
        }
    }

    return staged;
}

// Player repeats via queued save prompt; NPCs auto-roll inline.
async function resolveSleepRepeatSave({ csCreature, targetName, casterName, saveDc, campaignName, spec }) {
    if (csCreature?.type !== 'player') {
        const saveBonus = csCreature?.saveBonuses?.[saveTypeAbbr(spec.saveType)] ?? 0;
        const roll = Math.floor(Math.random() * 20) + 1;
        return { roll, saveBonus, success: (roll + saveBonus) >= saveDc };
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: spec.saveType,
        saveDc,
        dcSuccess: 'none',
        sourceName: casterName,
        condition: `${spec.label} (repeat save)`,
    });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: spec.label,
        description: `${targetName} repeats its ${saveTypeWord(spec.saveType)} save (DC ${saveDc}) at the end of its turn.`,
        promptId,
    }).catch((e) => { console.error('[sleepService] Error logging repeat save:', e); });

    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Successful repeat save: strip THIS source's staged Sleep te (+ Incapacitated
// unless a sibling ladder still rides that stage — fix#343 guard).
function endSleepOnSaveSuccess({ targetName, casterName, campaignName, skipSync, logLabel }) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const idx = sleepIndex(effects, targetName, casterName);
    if (idx >= 0) effects.splice(idx, 1);
    writeTargetEffectsBucket(effects, campaignName, skipSync);
    if (!siblingSleepHoldsStage(effects, targetName, 'incapacitated')) {
        removeCondition(targetName, 'incapacitated', campaignName, skipSync);
    }
    addEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: 'Incapacitated',
        reason: `${logLabel} ends (repeat save succeeded)`,
    }).catch((e) => { console.error('[sleepService] Error logging condition removal:', e); });
}

// Failed stage-1 repeat save: escalate THIS source's te to Unconscious on the
// owner-law finite clock (authored minutes × 10) + the sweepClassForRounds-
// derived sweep marker + logs (fix#343: triple-match so a sibling dragon's te
// on the same target is never the row edited).
function escalateSleepTe({ targetName, casterName, campaignName, skipSync, spec }) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const idx = sleepIndex(effects, targetName, casterName);
    if (idx >= 0) {
        effects[idx] = { ...effects[idx], stage: 'unconscious', condition: 'unconscious' };
    }
    writeTargetEffectsBucket(effects, campaignName, skipSync);
    if (!siblingSleepHoldsStage(effects, targetName, 'incapacitated')) {
        removeCondition(targetName, 'incapacitated', campaignName, skipSync);
    }
    applyCondition(targetName, 'unconscious', campaignName, skipSync);
    // Both faces author ≥1 minute ⇒ this call arms its OWN owner-law FINITE
    // count — authored minutes × 10 at 1 round = 6 seconds — carrying the
    // sweep-class marker DERIVED via sweepClassForRounds from that count
    // (durationLadder.js law ladder). fixpass#380 idiom convergence: the
    // marker was hand-written 'combat' — ladder-equivalent for every current
    // disk value (spell 1 min ⇒ 10, breath 10 min ⇒ 100; both <1h ⇒ 'combat',
    // pinned unchanged) but law-false for a future ≥1h authored row (⇒
    // 'rest'). Maturity OR sweep, whichever hits first
    // (expirationQueue.js:7-22); wakeSleepOnDamage stays the real ender.
    // Face split (lane-C hygiene reflow 2026-11-29): the BRASS BREATH face's
    // authored minutes arrive on the transport below — disk rows author
    // unconscious_minutes:10 ⇒ 100 rounds on this pin. The SPELL face's
    // authored 1 minute (⇒ 10 rounds) is the sleepStageSpec absent-key
    // default and is lawed there, with its own face.
    const stunRounds = spec.unconsciousMinutes * 10;
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'condition', condition: 'unconscious' },
        { type: 'remove_target_effect', effectKey: SLEEP_TE_EFFECT, source: casterName, target: targetName },
    ], campaignName, rounds: stunRounds, until: sweepClassForRounds(stunRounds) });
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Unconscious',
        reason: `${spec.logLabel} (failed repeat save)`,
        sourceName: casterName,
        note: `${targetName} falls Unconscious. The effect ends early if ${targetName} takes damage or someone within 5 feet uses an action to shake it awake.`,
    }).catch((e) => { console.error('[sleepService] Error logging unconscious condition:', e); });
}

// Turn-END repeat save (#1414 fix#343, fix#112 per-source-instance shape):
// every sleep_staged te on the OUTGOING creature at stage 'incapacitated'
// repeats its OWN save at its OWN dc/saveType — spell ladders (WIS) and
// breath ladders (CON, #1378 dual-face key) never inherit each other's
// envelope anymore. Instances process sequentially in store order; a PC under
// two sleep sources gets two queued prompts, each waiting indefinitely
// (turn-based, no-clock law). A sourceless te cannot be attributed — REFUSED
// LOUDLY (no-fallbacks law; producers always stamp te.source :108).
// Sparse te still defaults to the spell shape — registry-consistent, the
// GM adder offers only ['source','dc'] (targetEffectDefinitions.js:533), so
// a te missing saveType/unconsciousMinutes IS the spell by definition
// (breath producers always stamp CON/authored minutes + until:'combat'). #1295's saveType-discriminator
// note retired: source is now the ladder identity; saveType stays the badge's
// face, never the ladder's owner.
export async function applySleepTurnEnd(campaignName, targetName, options = {}) {
    const sleepEffects = findSleepEffects(targetName, campaignName).filter(te => te.stage === 'incapacitated');
    if (!sleepEffects.length) {
        return { handled: false };
    }

    const skipSync = options.skipSync === true;
    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);

    const results = [];
    for (const sleepEffect of sleepEffects) {
        const casterName = sleepEffect.source;
        if (casterName == null) {
            console.error(`[sleepService] sourceless ${SLEEP_TE_EFFECT} te on ${targetName} — refusing to adjudicate its ladder`);
            continue;
        }
        // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 10` was a
        // FABRICATION — no book DC in this lane equals 10. The spell face's DC
        // is the CASTER's spell save DC (sleepHandler threads it; never a fixed
        // number) and the breath faces author per-monster statblock DCs (Adult
        // Brass 18 / Ancient Brass 21). A dc-less te is a data hole: REFUSE the
        // ladder (sourceless-shape mirror), zero writes, loud log — the GM must
        // stamp the te's dc (the registry adder offers ['source','dc']).
        if (sleepEffect.dc == null) {
            console.error(`[sleepService] ${SLEEP_TE_EFFECT} te on ${targetName} (source ${casterName}) carries NO dc — refusing to adjudicate its ladder: no fabricated save DC (the retired ?? 10 matched no book DC; the GM must stamp the te's dc)`);
            continue;
        }
        const saveDc = sleepEffect.dc;
        const spec = sleepStageSpec({
            saveType: sleepEffect.saveType,
            label: sleepEffect.label,
            logLabel: sleepEffect.logLabel,
            unconsciousMinutes: sleepEffect.unconsciousMinutes,
        });

        const { roll, saveBonus, success } = await resolveSleepRepeatSave({ csCreature, targetName, casterName, saveDc, campaignName, spec });
        const total = roll + saveBonus;

        addEntry(campaignName, {
            type: 'save_result',
            characterName: casterName,
            rollType: 'save-sleep-repeat',
            targetName,
            saveDc,
            saveType: spec.saveType,
            success,
            roll,
            total,
            saveBonus,
            description: success
                ? `${targetName} succeeded on its repeat ${saveTypeWord(spec.saveType)} save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — ${spec.label} ends.`
                : `${targetName} failed its repeat ${saveTypeWord(spec.saveType)} save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — falls Unconscious.`,
        }).catch((e) => { console.error('[sleepService] Error logging repeat save result:', e); });

        if (success) {
            endSleepOnSaveSuccess({ targetName, casterName, campaignName, skipSync, logLabel: spec.logLabel });
        } else {
            escalateSleepTe({ targetName, casterName, campaignName, skipSync, spec });
        }
        results.push({ source: casterName, success, roll, total });
    }

    if (!results.length) return { handled: false };
    return { handled: true, results };
}

export function wakeSleepTarget(campaignName, targetName, reason, options = {}) {
    const sleepEffects = findSleepEffects(targetName, campaignName);
    if (!sleepEffects.length) return false;

    const skipSync = options.skipSync === true;
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    // fix#343 adjudication for this reader: effect+target-wide strip STAYS.
    // Every disk sleep row reads "the effect ends early if the target takes
    // damage or someone ... shakes it awake" — a wake event ends EVERY sleep
    // instance on the target simultaneously, by target scope, not source
    // scope; the callers carry no effect-source to match anyway
    // (applyDamage.js:1059 passes the SLEEPER + damage, never the waking
    // aggro's ladder owner). Source-filtering here would strand losing
    // ladders' te behind cleared conditions. Per-instance consequence of
    // multi-source coexistence: each retired te logs its OWN source/stage.
    const filtered = effects.filter(te => !(te.effect === SLEEP_TE_EFFECT && targetOf(te) === targetName));
    writeTargetEffectsBucket(filtered, campaignName, skipSync);
    removeCondition(targetName, 'incapacitated', campaignName, skipSync);
    removeCondition(targetName, 'unconscious', campaignName, skipSync);

    for (const te of sleepEffects) {
        addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: te.condition === 'unconscious' ? 'Unconscious' : 'Incapacitated',
            reason: `Sleep ends (${reason})`,
            sourceName: te.source,
        }).catch((e) => { console.error('[sleepService] Error logging sleep wake:', e); });
    }

    return true;
}

export function wakeSleepOnDamage(campaignName, targetName, damageDealt) {
    if (!(damageDealt > 0)) return false;
    return wakeSleepTarget(campaignName, targetName, 'target took damage');
}

export async function triggerSleep({ spell, metaCtx, playerStats, campaignName, mapName, characters }) {
    let spellSaveDc;
    if (metaCtx?.spellSaveDc == null) {
        if (playerStats.spellAbilities?.saveDc == null) {
            if (playerStats.proficiency == null) {
                console.error('[sleepService] triggerSleep: playerStats.proficiency is missing');
                throw new Error('playerStats.proficiency is required for sleep spell');
            }
            spellSaveDc = 8 + playerStats.proficiency;
        } else {
            spellSaveDc = playerStats.spellAbilities.saveDc;
        }
    } else {
        spellSaveDc = metaCtx.spellSaveDc;
    }

    const action = {
        name: spell.name,
        automation: {
            type: 'sleep',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        metaCtx: { ...(metaCtx || {}), spellSaveDc },
        spellSlotLevel: (() => {
            if (metaCtx?.slotLevel == null && spell.level == null) {
                console.error('[sleepService] triggerSleep: slot level is missing (metaCtx.slotLevel and spell.level)');
                throw new Error('slot level is required for sleep spell');
            }
            return metaCtx?.slotLevel || spell.level;
        })(),
    };

    try {
        return await executeHandler(action, playerStats, campaignName, mapName, characters);
    } catch (e) {
        console.error(`[sleepService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}
