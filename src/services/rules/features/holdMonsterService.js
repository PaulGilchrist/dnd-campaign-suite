import { executeHandler } from '../../automation/index.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { HOLD_REPEAT_SAVE_MARKER } from '../../automation/handlers/spells/holdMonsterHandler.js';

const HOLD_SPELL_NAMES = new Set(['hold monster', 'hold person']);

export async function triggerHoldMonster(spell, metaCtx, playerStats, campaignName, mapName) {
    const spellName = (spell.name || '').toLowerCase();
    if (!HOLD_SPELL_NAMES.has(spellName)) return null;

    const spellSaveDc = metaCtx?.spellSaveDc || playerStats.spellAbilities?.saveDc;
    // Class A (gated item 2 — spell-save-DC formula family): the retired
    // `|| 8 + (proficiency || 2)` tail FABRICATED a DC on a corrupt row (the
    // builder caches spellAbilities.saveDc for EVERY spellcaster — absence is
    // corrupt-only) — validate-first, loud refusal, never a fabricated DC.
    if (!spellSaveDc) {
        console.error('[holdMonsterService] triggerHoldMonster: spell save DC is missing (metaCtx.spellSaveDc and spellAbilities.saveDc) — refusing to fabricate a DC (corrupt character row):', playerStats.name);
        throw new Error('spell save DC is required for hold monster');
    }
    if (metaCtx?.slotLevel == null && spell.level == null) {
        console.error('[holdMonsterService] triggerHoldMonster: slot level is missing (metaCtx.slotLevel and spell.level)');
        throw new Error('slot level is required for hold monster');
    }
    const slotLevel = metaCtx?.slotLevel || spell.level;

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
        // #1002: metaCtx.characters — the caller's roster (App computedCharacters),
        // transported like the stinking-cloud/charm-person lane and forwarded as the
        // handler's 5th arg — the cast-time immunity gate (paralyzed consult).
        // Undefined when the cast flow supplies no roster; the oracle then enforces
        // the monster face (monsters.json) only.
        const result = await executeHandler(action, playerStats, campaignName, mapName, metaCtx?.characters);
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
// KNOWN EDGES (reported, not fixed here): (1) RESOLVED in two follow-ons —
// the manual badge-click retry IS gated now: B6-4 extended the click faces
// (CreatureCard.jsx ConditionBadgeRow / CharConditions.jsx) to the
// holdRepeatSave marker via dispatchGatedRepeatSaveClick (active-turn gate +
// once-per-turn round latch + honest refusal row), and W-COND-OA #9a (owner
// ruling 2026-12-20 — "book wins strictly") taught THIS RAW lane to honor the
// SAME shared latch (adjudicateHoldMarker's skip leg) — one repeat per turn
// regardless of which lane fires. (2) Single meta slot per condition: two
// casters holding the same target last-write-wins the marker (pre-existing
// handler shape); the consumer adjudicates what the meta carries. (3) RESOLVED
// (fixpass#843): the 5e disk Hold Monster row now reads the PHB 2014 turn-end
// text VERBATIM — the old "At the end of each round" SRD-variant paraphrase was
// migrated out of public/data (spells.json:5734) in the same fix — and the
// engine implements the turn-end seam, so no data/engine divergence remains.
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

// Per-condition round latch on the TARGET bucket (the `_Counterspell_usedRound`
// self-disarming idiom: the latch IS the { round, activeCreature } record it was
// consumed in, so a new round re-opens the cadence with zero cleanup pass).
// W-COND-OA #9a (owner ruling 2026-12-20 — "book wins strictly"; the read-only-
// lane protection LIFTED for this): the Hold RAW turn-end lane HONORS the latch
// the B6-4 manual-click gate stamps — the key format is SHARED with
// dispatchGatedRepeatSaveClick (blindnessDeafnessService.repeatSaveLatchKey,
// the B/D template this lane's #793 copy follows): a manual retry this round
// makes the turn-end seam skip that marker, and the RAW lane's adjudication is
// what the manual gate's latch read skips against — ONE repeat per turn
// regardless of which lane fires. File-local mirror (the B/D service keeps the
// same reader file-local; the key contract's single source stays there).
function repeatSaveLatchKey(conditionKey) {
    return `_bdRepeatSave_${conditionKey}_usedRound`;
}

// Canonical { round, activeCreature } latch read (fixpass#849 census F4 Batch C
// shape — the null leg is provably finite 0; a non-record face or corrupt
// .round resolves non-finite). File-local twin of the B/D service's reader.
function readLatchRound(storedLatch) {
    return Number(storedLatch == null ? 0 : storedLatch.round);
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
// loud incomplete-marker refusal, the round-latch skip (the manual click
// already resolved this repeat this turn — the seam stays silent, the manual
// lane logged its own row; W-COND-OA #9a, the B/D leg mirrored EXACTLY), the
// resolve + attributed save_result row, and the success strip. Returns the
// results row, or null on refusal/skip.
async function adjudicateHoldMarker({ targetName, conditionKey, metaEntry, campaignName, csCreature, currentRound }) {
    const marker = metaEntry[HOLD_REPEAT_SAVE_MARKER] || {};
    const saveDc = metaEntry.dc;
    const sourceName = marker.source;
    const featureName = marker.featureName;
    if (saveDc == null || sourceName == null || !featureName) {
        console.error(`[holdMonsterService] holdRepeatSave-marked "${conditionKey}" on ${targetName} carries an incomplete marker/clock — refusing to adjudicate`, { metaEntry });
        return null;
    }

    // W-COND-OA #9a (owner ruling 2026-12-20 — "book wins strictly"): the
    // B6-4 manual-click gate may have already resolved this repeat this round
    // (dispatchGatedRepeatSaveClick stamps the SHARED latch) — the pre-#9a RAW
    // lane carried no latch, so a failed mid-turn manual retry AND the turn-end
    // RAW repeat could BOTH fire in one turn (RAW grants one repeat at the end
    // of each of its turns). Validate-first fail-closed guard (fixpass#849
    // census F4 Batch C, the B/D adjudicateMarkedCondition mirror): a corrupt
    // stored latch resolves non-finite and a `?.round === currentRound` read
    // FAILS OPEN — the seam would RE-ADJUDICATE a save already resolved. FAIL
    // CLOSED: loud console.error + this lane's skip face, ZERO writes, no row,
    // corrupt face never repaired. Finiteness, not typeof.
    const latchKey = repeatSaveLatchKey(conditionKey);
    const storedLatch = getRuntimeValue(targetName, latchKey, campaignName);
    const latchRound = readLatchRound(storedLatch);
    if (!Number.isFinite(latchRound)) {
        console.error('[holdMonsterService] Refusing repeat-save adjudication — stored round latch is not a finite number:', targetName, latchKey);
        return null;
    }
    if (latchRound === currentRound) {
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
    const currentRound = getCurrentCombatRound(campaignName);
    const results = [];

    for (const conditionKey of markedKeys) {
        const result = await adjudicateHoldMarker({ targetName, conditionKey, metaEntry: meta[conditionKey], campaignName, csCreature, currentRound });
        if (result) results.push(result);
    }

    if (!results.length) return { handled: false };
    return { handled: true, results };
}
