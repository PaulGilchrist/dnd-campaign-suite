import { executeHandler } from '../../automation/index.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { HOLD_REPEAT_SAVE_MARKER } from '../../automation/handlers/spells/holdMonsterHandler.js';

const HOLD_SPELL_NAMES = new Set(['hold monster', 'hold person']);

export async function triggerHoldMonster(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (!HOLD_SPELL_NAMES.has(spellName)) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc || 8 + (playerStats.proficiency || 2);
    const slotLevel = metaCtx?.slotLevel || spell.level || 5;

    const action = {
        name: spell.name,
        automation: {
            type: 'hold_monster',
            saveDc: spellSaveDc,
            saveType: 'WIS',
        },
        spell,
        spellSlotLevel: slotLevel,
        metaCtx,
    };

    try {
        const result = await executeHandler(action, playerStats, campaignName, mapName);
        return result;
    } catch (e) {
        console.error(`[holdMonsterService] Failed to execute ${spell.name} handler:`, e);
        return null;
    }
}

// ── Hold Monster/Hold Person turn-END repeat-save lane (owner ruling
// 2026-12-19 Q13 item 1 — APPROVE ALL, on the #756 Blindness/Deafness
// template). The spells' authored text grants the held target a repeat Wisdom
// save at the END OF EACH OF ITS TURNS — 2024/spells.json verbatim: "At the
// end of each of its turns, the target repeats the save, ending the spell on
// itself on a success" (2024 PHB); the 2014 PHB/SRD twin: "At the end of each
// of its turns, the target can make another Wisdom saving throw. On a success,
// the spell ends on the target." Before this lane the RAW prose had ZERO
// engine engagement: holdMonsterHandler stamped the paralyzed meta {dc,
// ability} for the manual retry, but NO turn-end consumer existed and no
// repeatSave descriptor was armed — the flat 10-round until:'combat' backstop
// clock was the only automatic ender.
//
// THE TEMPLATE (#756, blindnessDeafnessService.js): a dedicated turn-END
// consumer (registered in navigationHandlers.applyOutgoingTurnEndPasses at the
// handleNextCreature seam) adjudicates PER MARKER INSTANCE — NPC auto-rolls
// inline from csCreature.saveBonuses (the canonical 3-letter key read — the
// whole turn-END family precedent), PCs get a queued createSaveListener prompt
// awaited indefinitely (no clock —
// the no-game-timers law); the listener SUPPRESSES the generic outcome row —
// the lane stamps its OWN attributed save_result row (one roll, one row —
// savePrompt.js suppressOutcomeLog idiom). Success strips the condition AND
// its meta wholesale (the marker dies with the condition). An incomplete
// marker/clock is a producer data hole: REFUSED LOUDLY, never fabricated
// (no-fallbacks law).
//
// MARKER CARRIER: holdMonsterHandler stamps
// activeConditionMeta.paralyzed.holdRepeatSave = { source, featureName } —
// ONLY when the condition actually lands. The marker field is 'holdRepeatSave',
// NOT the B/D 'repeatSave': applyBlindnessDeafnessTurnEnd scans EVERY
// repeatSave-marked condition and its copy hardcodes Constitution — a Hold
// 'repeatSave' marker would double-adjudicate (two saves per turn) and
// mislabel the WIS save. The handler owns the constant (single source).
//
// DURATION/SEVERITY (owner ruling: "concentration-termed, lower severity"):
// the repeat save ties to the spell's EFFECT (success ends the spell on the
// target per both books), NOT to concentration itself — concentration is a
// separate parallel ender (the handler's addConcentration + concentrationService)
// and stays untouched here (a multi-target Hold ends on the success-rolling
// target only — clearing the caster's slot would be wrong for upcast casts).
// The handler's flat {rounds:10, until:'combat'} clock (clauseDurationClock
// 'Up to 1 minute' — 1 round = 6 seconds, combat-scoped per the duration law)
// stays armed as the authored-duration BACKSTOP. First seam wins.
//
// KNOWN EDGES (reported, not fixed here): (1) the manual badge-click retry is
// NOT gated for this lane — the click faces (CreatureCard.jsx ConditionBadgeRow
// / CharConditions.jsx) key on the B/D hasRepeatSaveMarker ('repeatSave'
// field); extending them to the holdRepeatSave marker needs face edits outside
// this ruling's fence. The RAW turn-end lane is enforced regardless; the
// manual retry stays an ungated app convenience (pre-#756 posture for this
// face). (2) Single meta slot per condition: two casters holding the same
// target last-write-wins the marker (pre-existing handler shape); the consumer
// adjudicates what the meta carries. (3) RESOLVED (fixpass#843): the 5e disk
// Hold Monster row now reads the PHB 2014 turn-end text VERBATIM — the old
// "At the end of each round" SRD-variant paraphrase was migrated out of
// public/data (spells.json:5734) in the same fix — and the engine implements
// the turn-end seam, so no data/engine divergence remains.
//
// No game timers: the seam is event-driven (handleNextCreature); PC prompts
// wait indefinitely (turn-based, no-clock law). Zero damage rows; every ladder
// event logs (AGENTS.md logging).

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function capitalize(word) {
    const s = String(word || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
}

// The condition meta carries the holdRepeatSave lane marker => this condition
// is a Hold repeat-save instance. Case-insensitive condition lookup (the meta
// keys are lowercase by the stampConditionMeta convention; the bucket keys
// match).
function hasHoldRepeatSaveMarker(conditionMeta, conditionKey) {
    const meta = conditionMeta?.[lower(conditionKey)];
    return !!(meta && typeof meta === 'object' && meta[HOLD_REPEAT_SAVE_MARKER]);
}

// NPC auto-rolls inline; PCs get a queued save-listener prompt
// (blindnessDeafnessService.resolveRepeatSave shape). The listener SUPPRESSES
// the generic outcome row — the lane stamps its OWN attributed save_result row
// below (one roll, one row). The arm-time ability_use row chronicles the seam
// firing while a PC prompt waits indefinitely (dismiss never resolves — the
// await parks, no clock).
async function resolveHoldRepeatSave({ csCreature, targetName, sourceName, saveDc, saveType, campaignName, featureName }) {
    if (csCreature?.type !== 'player') {
        // The canonical cs.saveBonuses shape is the six-key 3-letter-lowercase
        // object (getMonsterSaveBonuses / encounterToInitiative); the whole
        // turn-END repeat-save family reads the 3-letter key (B/D/paralyzing/
        // weakening/soul-tome/sleep precedence).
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
    }).catch((e) => { console.error('[holdMonsterService] Error logging repeat save:', e); });

    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Repeat-save success: strip the condition AND its meta wholesale (the marker
// dies with the condition — the conditionSaveService.removeCondition
// dual-strip shape). The authored 1-minute backstop clock stays armed
// (weakening-breath/B-D precedent: maturity/sweep now finds no condition — an
// idempotent no-op). Concentration is NOT touched (multi-target-safe).
function endHoldRepeatSave({ targetName, conditionKey, sourceName, featureName, campaignName }) {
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
    }).catch((e) => { console.error('[holdMonsterService] Error logging condition removal:', e); });
}

// Per-marker adjudication (extracted from the turn-END consumer to keep its
// complexity bounded): one marked condition's repeat save at its own dc — the
// loud incomplete-marker refusal, the resolve + attributed save_result row,
// and the success strip. Returns the results row, or null on refusal.
async function adjudicateHoldMarker({ targetName, conditionKey, metaEntry, campaignName, csCreature }) {
    const marker = metaEntry[HOLD_REPEAT_SAVE_MARKER] || {};
    const saveDc = metaEntry.dc;
    const sourceName = marker.source;
    const featureName = marker.featureName;
    if (saveDc == null || sourceName == null || !featureName) {
        console.error(`[holdMonsterService] holdRepeatSave-marked "${conditionKey}" on ${targetName} carries an incomplete marker/clock — refusing to adjudicate`, { metaEntry });
        return null;
    }

    const saveType = metaEntry.ability;
    const { roll, saveBonus, success } = await resolveHoldRepeatSave({ csCreature, targetName, sourceName, saveDc, saveType, campaignName, featureName });
    const total = roll + saveBonus;

    addEntry(campaignName, {
        type: 'save_result',
        characterName: sourceName,
        rollType: 'save-hold-repeat',
        targetName,
        saveDc,
        saveType,
        success,
        roll,
        total,
        saveBonus,
        description: success
            ? `${targetName} succeeded on its repeat Wisdom save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — ${featureName} ends.`
            : `${targetName} failed its repeat Wisdom save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — remains Paralyzed (${featureName} lasts up to 1 minute — 10 rounds at 1 round = 6 seconds — and ends early if the caster loses concentration; a new combat or a rest ends it earlier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[holdMonsterService] Error logging repeat save result:', e); });

    if (success) {
        endHoldRepeatSave({ targetName, conditionKey, sourceName, featureName, campaignName });
    }
    // A fail keeps the condition + marker (the repeat is owed again next
    // turn; the finite clock advances only at round seams and its
    // until:'combat' marker drains it only at the combat seams).
    return { condition: conditionKey, source: sourceName, success, roll, total };
}

// Turn-END consumer (navigationHandlers.applyOutgoingTurnEndPasses seam —
// beside applyBlindnessDeafnessTurnEnd). Adjudicates PER MARKER INSTANCE:
// every holdRepeatSave-marked condition the target still carries repeats its
// own save at its own dc. Runs harmlessly unseeded (null/absent store reads
// ⇒ handled:false, zero writes) wherever the seam fires without a held
// target.
export async function applyHoldTurnEnd(campaignName, targetName) {
    if (!campaignName || !targetName) return { handled: false };
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditionList = Array.isArray(storedConditions) ? storedConditions : [];
    const meta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const metaIsObject = !!meta && typeof meta === 'object';
    const markedKeys = (metaIsObject ? Object.keys(meta) : [])
        .filter(key => hasHoldRepeatSaveMarker(meta, key))
        .filter(key => conditionList.some(c => lower(c) === key));
    if (!markedKeys.length) return { handled: false };

    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);
    const results = [];

    for (const conditionKey of markedKeys) {
        const result = await adjudicateHoldMarker({ targetName, conditionKey, metaEntry: meta[conditionKey], campaignName, csCreature });
        if (result) results.push(result);
    }

    if (!results.length) return { handled: false };
    return { handled: true, results };
}
