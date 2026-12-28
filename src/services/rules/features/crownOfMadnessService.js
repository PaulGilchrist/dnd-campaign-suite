import { executeHandler } from '../../automation/index.js';
import { getCombatContext, getTargetFromAttacker } from '../combat/damageUtils.js';
import { getMonsterData } from '../../npcs/monsterUtils.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { CROWN_REPEAT_SAVE_MARKER } from '../../automation/handlers/spells/crownOfMadnessHandler.js';

async function isTargetHumanoid(targetName, campaignName) {
    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures) return true;
    const creature = cs.creatures.find(c => c.name === targetName);
    if (!creature) return true;
    if (creature.type === 'player') return true;
    try {
        const monsterData = await getMonsterData(targetName, null);
        if (monsterData?.type) {
            return monsterData.type.toLowerCase() === 'humanoid';
        }
    } catch (error) { console.warn('[crownOfMadnessService] Monster type unavailable, defaulting to Humanoid:', error); }
    return true;
}

function madnessPopup(description) {
    return { type: 'popup', payload: { type: 'automation_info', name: 'Crown of Madness', description } };
}

// Explicit meta target, else the attacker's current target in initiative view.
async function resolveCrownTarget(playerStats, campaignName, metaCtx) {
    if (metaCtx?.targetName) return metaCtx.targetName;
    const cs = await getCombatContext(campaignName);
    if (cs?.creatures && cs.creatures.length > 0) {
        const attackerTarget = getTargetFromAttacker(cs, playerStats.name);
        if (attackerTarget) return attackerTarget.name;
    }
    console.error(`[crownOfMadnessService] No target selected for Crown of Madness by ${playerStats.name}. Caster has no target in initiative view.`);
    return null;
}

function resolveCrownSaveDc(metaCtx, playerStats) {
    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[crownOfMadnessService] resolveCrownSaveDc: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for crown of madness');
    }
    return spellSaveDc;
}

export async function triggerCrownOfMadness(spell, metaCtx, playerStats, campaignName, mapName) {
    const isCrownOfMadness = (spell.name || '').toLowerCase() === 'crown of madness';
    if (!isCrownOfMadness) return null;

    const targetName = await resolveCrownTarget(playerStats, campaignName, metaCtx);
    if (!targetName) {
        return madnessPopup('No target selected for Crown of Madness.');
    }

    const humanoid = await isTargetHumanoid(targetName, campaignName);
    if (!humanoid) {
        return madnessPopup(`No effect. ${targetName} is not a Humanoid.`);
    }

    const cs = await getCombatContext(campaignName);
    const targetInCombat = cs?.creatures?.some(c => c.name === targetName && c.name !== playerStats.name) ?? false;

    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[crownOfMadnessService] triggerCrownOfMadness: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for crown of madness');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

    const action = {
        name: 'Crown of Madness',
        automation: { type: 'crown_of_madness', saveDc: resolveCrownSaveDc(metaCtx, playerStats), targetName, advantage: targetInCombat },
        spell,
        spellSlotLevel: slotLevel,
    };

    try {
        return await executeHandler(action, playerStats, campaignName, mapName);
    } catch (e) {
        console.error('[crownOfMadnessService] Failed to execute Crown of Madness handler:', e);
        return madnessPopup('Failed to execute Crown of Madness.');
    }
}

// ── Crown of Madness turn-END repeat-save lane (S247 FACE 3 — owner ruling
// 2026-12-23 "all book written rules to be honestly implemented and accurate to
// those rules"). BOTH books grant the charmed target a repeat WIS save at the
// END OF EACH OF ITS TURNS that ENDS THE SPELL on a success: 2014 PHB "Also, the
// target can make a Wisdom saving throw at the end of each of its turns. On a
// success, the spell ends."; 2024 PHB "The target repeats the save at the end of
// each of its turns, ending the spell on itself on a success." Before this lane
// the RAW prose had ZERO engine engagement — the flat 10-round until:'combat'
// backstop clock was the only automatic ender and the repeat save was
// GM-adjudicated via the note/popup text (the #1271 record, now RETIRED).
//
// THE TEMPLATE (#756, the holdMonsterService.applyHoldTurnEnd /
// blindnessDeafnessService shape — owner ruling 2026-12-19 Q13 item 1): a
// dedicated turn-END consumer (registered in
// navigationHandlers.applyOutgoingTurnEndPasses at the handleNextCreature seam)
// adjudicates PER MARKER INSTANCE — NPC auto-rolls inline from
// csCreature.saveBonuses (the canonical 3-letter key read — the whole turn-END
// family precedent), PCs get a queued createSaveListener prompt awaited
// indefinitely (no clock — the no-game-timers law); the listener SUPPRESSES the
// generic outcome row — the lane stamps its OWN attributed save_result row (one
// roll, one row — savePrompt.js suppressOutcomeLog idiom). Success strips the
// charmed condition AND its meta wholesale (the marker dies with the condition).
// An incomplete marker is a producer data hole: REFUSED LOUDLY, never fabricated
// (no-fallbacks law).
//
// MARKER CARRIER + SELF-CONTAINMENT: crownOfMadnessHandler stamps
// activeConditionMeta.charmed.crownRepeatSave = { source, featureName, dc,
// ability } — ONLY when the charm actually lands (a save success never reaches
// the stamp). The marker is SELF-CONTAINED (dc + ability ride ON it, NOT on the
// meta top level): the charmed meta slot is SHARED with the charm lane
// (charmSpellUtils.applyCharmFailure writes {dc, ability} and its spread
// PRESERVES an existing marker), so a top-level dc read could mis-roll the CoM
// repeat at a LATER charm's DC — the marker's own dc is always THIS CoM cast's.
// The handler owns the constant (single source); this consumer imports it.
//
// NO ROUND LATCH (deliberate — the Hold lane's W-COND-OA #9a latch is NOT
// copied): the latch exists to dedupe a MANUAL badge-click retry against the RAW
// turn-end repeat (one repeat per turn). The CoM repeat has NO manual lane — the
// B6-4 badge gate (CharConditions/CreatureCard/ConditionEffectBadges
// dispatchGatedRepeatSaveClick) scans only the B/D 'repeatSave' +
// HOLD_REPEAT_SAVE_MARKER markers, never CROWN_REPEAT_SAVE_MARKER — so the RAW
// seam is the SOONEST (and only) repeat this turn; a latch would be dead code
// (no-fallbacks / dead-code law).
//
// DURATION/SEVERITY (the holdMonsterService precedent): the repeat save ties to
// the spell's EFFECT (success ends the spell on the target per both books), NOT
// to concentration itself — concentration is a separate parallel ender (the
// handler's addConcentration + concentrationService) and stays untouched here.
// The handler's flat {rounds:10, until:'combat'} clock stays armed as the
// authored-duration BACKSTOP. First seam wins.
//
// No game timers: the seam is event-driven (handleNextCreature); PC prompts wait
// indefinitely (turn-based, no-clock law). Zero damage rows; every ladder event
// logs (AGENTS.md logging).

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function capitalize(word) {
    const s = String(word || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
}

// The condition meta carries the crownRepeatSave lane marker => this condition
// is a CoM repeat-save instance. Case-insensitive condition lookup (the meta
// keys are lowercase by the stampConditionMeta convention; the bucket keys
// match).
function hasCrownRepeatSaveMarker(conditionMeta, conditionKey) {
    const meta = conditionMeta?.[lower(conditionKey)];
    return !!(meta && typeof meta === 'object' && meta[CROWN_REPEAT_SAVE_MARKER]);
}

// NPC auto-rolls inline; PCs get a queued save-listener prompt (the
// holdMonsterService.resolveHoldRepeatSave shape). The listener SUPPRESSES the
// generic outcome row — the lane stamps its OWN attributed save_result row below
// (one roll, one row). The arm-time ability_use row chronicles the seam firing
// while a PC prompt waits indefinitely (dismiss never resolves — the await
// parks, no clock).
async function resolveCrownRepeatSave({ csCreature, targetName, sourceName, saveDc, saveType, campaignName, featureName }) {
    if (csCreature?.type !== 'player') {
        // The canonical cs.saveBonuses shape is the six-key 3-letter-lowercase
        // object (getMonsterSaveBonuses / encounterToInitiative); the whole
        // turn-END repeat-save family reads the 3-letter key.
        const key = lower(saveType).substring(0, 3);
        const saveBonus = csCreature?.saveBonuses?.[key] ?? 0;
        const roll = Math.floor(Math.random() * 20) + 1;
        return { roll, saveBonus, success: (roll + saveBonus) >= saveDc };
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: String(saveType).toUpperCase().substring(0, 3),
        saveDc,
        dcSuccess: 'none',
        sourceName,
        condition: `${featureName} (repeat save)`,
        suppressOutcomeLog: true,
    });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: sourceName,
        abilityName: featureName,
        description: `${targetName} repeats its Wisdom save (DC ${saveDc}) at the end of its turn.`,
        promptId,
    }).catch((e) => { console.error('[crownOfMadnessService] Error logging repeat save:', e); });

    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Repeat-save success: strip the charmed condition AND its meta wholesale (the
// marker dies with the condition — the conditionSaveService.removeCondition
// dual-strip shape). The authored 1-minute backstop clock stays armed
// (maturity/sweep now finds no condition — an idempotent no-op). Concentration
// is NOT touched (multi-target-safe — the holdMonsterService precedent).
function endCrownRepeatSave({ targetName, conditionKey, sourceName, featureName, campaignName }) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== conditionKey);
    if (filtered.length !== conditions.length) {
        setRuntimeValue(targetName, 'activeConditions', filtered, campaignName);
    }
    const meta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    if (meta && typeof meta === 'object' && meta[conditionKey]) {
        const remaining = { ...meta };
        delete remaining[conditionKey];
        setRuntimeValue(targetName, 'activeConditionMeta', remaining, campaignName);
    }
    addEntry(campaignName, {
        type: 'condition',
        action: 'removed',
        characterName: targetName,
        condition: capitalize(conditionKey),
        reason: `${featureName} ends (repeat save succeeded)`,
        sourceName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[crownOfMadnessService] Error logging condition removal:', e); });
}

// Per-marker adjudication (the adjudicateHoldMarker shape): one marked
// condition's repeat save at the marker's OWN dc/ability — the loud
// incomplete-marker refusal, the resolve + attributed save_result row, and the
// success strip. Returns the results row, or null on refusal.
async function adjudicateCrownMarker({ targetName, conditionKey, metaEntry, campaignName, csCreature }) {
    const marker = metaEntry[CROWN_REPEAT_SAVE_MARKER] || {};
    const saveDc = marker.dc;
    const sourceName = marker.source;
    const featureName = marker.featureName;
    const saveType = marker.ability;
    if (saveDc == null || sourceName == null || !featureName || !saveType) {
        console.error(`[crownOfMadnessService] crownRepeatSave-marked "${conditionKey}" on ${targetName} carries an incomplete marker — refusing to adjudicate`, { metaEntry });
        return null;
    }

    const { roll, saveBonus, success } = await resolveCrownRepeatSave({ csCreature, targetName, sourceName, saveDc, saveType, campaignName, featureName });
    const total = roll + saveBonus;

    addEntry(campaignName, {
        type: 'save_result',
        characterName: sourceName,
        rollType: 'save-crown-of-madness-repeat',
        targetName,
        saveDc,
        saveType,
        success,
        roll,
        total,
        saveBonus,
        description: success
            ? `${targetName} succeeded on its repeat Wisdom save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — ${featureName} ends.`
            : `${targetName} failed its repeat Wisdom save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — remains Charmed (${featureName} lasts up to 1 minute — 10 rounds at 1 round = 6 seconds — and ends early if the caster loses concentration; a new combat or a rest ends it earlier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[crownOfMadnessService] Error logging repeat save result:', e); });

    if (success) {
        endCrownRepeatSave({ targetName, conditionKey, sourceName, featureName, campaignName });
    }
    // A fail keeps the condition + marker (the repeat is owed again next turn;
    // the finite clock advances only at round seams and its until:'combat'
    // marker drains it only at the combat seams).
    return { condition: conditionKey, source: sourceName, success, roll, total };
}

// Turn-END consumer (navigationHandlers.applyOutgoingTurnEndPasses seam —
// beside applyHoldTurnEnd). Adjudicates PER MARKER INSTANCE: every
// crownRepeatSave-marked condition the target still carries repeats its own save
// at its own dc. Runs harmlessly unseeded (null/absent store reads ⇒
// handled:false, zero writes) wherever the seam fires without a charmed target.
export async function applyCrownOfMadnessTurnEnd(campaignName, targetName) {
    if (!campaignName || !targetName) return { handled: false };
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditionList = Array.isArray(storedConditions) ? storedConditions : [];
    const meta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const metaIsObject = !!meta && typeof meta === 'object';
    const markedKeys = (metaIsObject ? Object.keys(meta) : [])
        .filter(key => hasCrownRepeatSaveMarker(meta, key))
        .filter(key => conditionList.some(c => lower(c) === key));
    if (!markedKeys.length) return { handled: false };

    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);
    const results = [];

    for (const conditionKey of markedKeys) {
        const result = await adjudicateCrownMarker({ targetName, conditionKey, metaEntry: meta[conditionKey], campaignName, csCreature });
        if (result) results.push(result);
    }

    if (!results.length) return { handled: false };
    return { handled: true, results };
}
