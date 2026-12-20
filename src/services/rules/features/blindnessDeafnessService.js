// Blindness/Deafness turn-END repeat-save ladder (owner ruling 2026-12-18 —
// supersedes the backlog :511/:518 "LANE GAP … OUT OF SCOPE, for a future
// cycle" marker). The spell's authored text (both disk rulesets: '1 minute',
// concentration FALSE) says "At the end of each of its turns, the target
// repeats the save, ending the spell on itself on a success" — but the cast
// lane (BlindnessDeafnessModal) applied ONLY the flat 10-round
// until:'combat' clock, and the manual badge-click retry
// (createRollConditionSaveHandler) was ungated: any time, repeatedly, where
// RAW gates the repeat to turn-end.
//
// THE RULING (gated file :175, verbatim law): (1) AUTOMATIC end-of-turn
// repeat save via the paralyzingBreath turn-END ladder precedent
// (resolveRepeatSave :200-225 — NPC auto-inline, PC queued prompt; consumer
// registered in navigationHandlers.applyOutgoingTurnEndPasses beside
// applySleepTurnEnd/applyWeakeningBreathTurnEnd, fired at the
// handleNextCreature seam); (2) GATE the manual click to turn-end per RAW.
//
// CLOCK DECISION (trace, within the ruling's mandate): the dedicated consumer
// KEEPS the modal's finite 10-round until:'combat' clock as a BACKSTOP
// (paralyzing-breath ladder+clock precedent; weakening-breath is the same
// 1-minute + turn-end-repeat structure). The flat clock is no longer the
// ONLY ender — the turn-end repeat save is the primary RAW terminator and
// the clock carries the authored 1-minute duration cap (owner duration law:
// 1 minute = 10 rounds at 1 round = 6 seconds, until:'combat'; maturity OR
// sweep, whichever seam hits first). The generic repeatSaveService route was
// NOT taken: it consumes a te.repeatSave descriptor and the registry-first
// law (targetEffectDefinitions.js) has no B/D te key — adding one needs a
// registry edit outside this ruling's fence.
//
// MARKER CARRIER: the consumer keys on an explicit lane marker the cast lane
// stamps into the condition meta — activeConditionMeta[<cond>].repeatSave =
// { source, featureName } — because (a) the condition-commit stamper
// (conditionSaveService.stampConditionMeta) carries only {dc, ability}, and
// (b) keying on the condition key + meta SHAPE would collide with other
// blinded/deafened sources (lair_sand_cloud stamps blinded meta per its
// registry row). The meta merge-write mirrors the established producer
// pattern (saveProcessing source/level stamps, grappler.js).
//
// MANUAL GATE MECHANISM (trace decision): a click face cannot observe the
// literal turn-end seam (engine-driven via handleNextCreature), so the gate
// is the strictest available approximation: the badge is clickable only while
// the creature is the ACTIVE combatant (its own turn — the turn whose end is
// approaching), and the once-per-turn RAW cadence is enforced by a round
// latch (_bdRepeatSave_<cond>_usedRound, the self-disarming
// `_Counterspell_usedRound` idiom) shared with the consumer: a manual
// resolution this round makes the turn-end consumer skip that marker (one
// repeat per turn regardless of which lane fires). The existing
// createRollConditionSaveHandler → conditionSaveService lane is UNTOUCHED —
// the gate lives at the click faces; conditionSaveService needed no touch.
//
// KNOWN EDGES (reported, not fixed here): (1) the durable replayed-save lane
// (savePromptConsequence.applyReplayedSaveConsequence — reload mid-stack)
// applies the condition WITHOUT the marker (its consequence contract is
// fixed-field), so a replayed-resolved target gets no automatic repeat — the
// pre-fix posture, no regression. (2) A stale marker can outlive a condition
// removed by the modal's initiative-rolled listener (which strips
// activeConditions but not meta); a later non-B/D blinded re-application
// could surface it. The removal lanes that strip meta wholesale
// (conditionSaveService.removeCondition, clearExpirationEffects) stay clean.
//
// No game timers: the seam is event-driven (handleNextCreature); PC prompts
// wait indefinitely (turn-based, no-clock law). Zero damage rows; every
// ladder event logs (AGENTS.md logging).
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary, getCurrentCombatRound } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';

// The lane marker field the cast lane stamps (BlindnessDeafnessModal) and
// every reader keys on — single source for the marker contract.
export const BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER = 'repeatSave';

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
// W11(a) batch-2 convergence: the record shape is the canonical one.
function repeatSaveLatchKey(conditionKey) {
    return `_bdRepeatSave_${conditionKey}_usedRound`;
}

// fixpass#849 census F4 — ROUND-LATCH FAMILY FIX WAVE BATCH C: the canonical
// { round, activeCreature } latch read (null leg = provably finite 0; a
// non-record face or corrupt .round resolves non-finite). File-local reader:
// SHARED by the turn-END consumer and the manual-click gate below — semantics
// identical to the inline fleet shape (Batch A/B precedent).
function readLatchRound(storedLatch) {
    return Number(storedLatch == null ? 0 : storedLatch.round);
}

// The condition meta carries the lane marker => this condition is a B/D
// repeat-save instance. The click faces render-gate on this; the consumer
// adjudicates on it. Condition-key lookup is case-insensitive (the meta keys
// are lowercase by the stampConditionMeta convention; the bucket keys match).
export function hasRepeatSaveMarker(conditionMeta, conditionKey) {
    const meta = conditionMeta?.[lower(conditionKey)];
    return !!(meta && typeof meta === 'object' && meta[BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]);
}

// NPC auto-rolls inline; PCs get a queued save-listener prompt
// (paralyzingBreathService.resolveRepeatSave shape). The listener SUPPRESSES
// the generic outcome row — the lane stamps its OWN attributed save_result
// row below (the turn-END repeat-save family idiom documented at
// savePrompt.js suppressOutcomeLog: one roll, one row). The arm-time
// ability_use row chronicles the seam firing while a PC prompt waits
// indefinitely (dismiss never resolves — the await parks, no clock).
async function resolveRepeatSave({ csCreature, targetName, sourceName, saveDc, saveType, campaignName, featureName }) {
    if (csCreature?.type !== 'player') {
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
        description: `${targetName} repeats its Constitution save (DC ${saveDc}) at the end of its turn.`,
        promptId,
    }).catch((e) => { console.error('[blindnessDeafnessService] Error logging repeat save:', e); });

    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Repeat-save success: strip the condition AND its meta wholesale (the marker
// dies with the condition — conditionSaveService.removeCondition's dual-strip
// shape). The authored 1-minute clock stays armed (weakening-breath precedent:
// maturity/sweep now finds no condition — an idempotent no-op).
function endRepeatSave({ targetName, conditionKey, sourceName, featureName, campaignName }) {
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
    }).catch((e) => { console.error('[blindnessDeafnessService] Error logging condition removal:', e); });
}

// Per-marker adjudication (extracted from the turn-END consumer to keep its
// complexity bounded): one marked condition's repeat save at its own dc —
// the loud incomplete-marker refusal, the round-latch skip (the manual click
// already resolved this repeat this turn — the seam stays silent, the manual
// lane logged its own row), the resolve + attributed save_result row, and the
// success strip. Returns the results row, or null when the marker was skipped.
async function adjudicateMarkedCondition({ targetName, conditionKey, metaEntry, campaignName, csCreature, currentRound }) {
    const marker = metaEntry[BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER] || {};
    const saveDc = metaEntry.dc;
    const sourceName = marker.source;
    const featureName = marker.featureName;
    if (saveDc == null || sourceName == null || !featureName) {
        console.error(`[blindnessDeafnessService] repeatSave-marked "${conditionKey}" on ${targetName} carries an incomplete marker/clock — refusing to adjudicate`, { metaEntry });
        return null;
    }

    // W11(a) single-shape read (batch-2 convergence): the latch is the
    // { round, activeCreature } record. The #845 preservation note that lived
    // here — an absent OR corrupt store read undefined, never matching
    // currentRound, so the cadence stayed open (the pre-convergence gate's
    // fail-open leg, preserved under #845's shape-only scope) — is RETIRED
    // same-change: the fixpass#849 census F4 wave now GUARDS this leg, so
    // only a genuinely absent latch (the provably finite 0 null-leg) keeps
    // the cadence open.
    const latchKey = repeatSaveLatchKey(conditionKey);
    const storedLatch = getRuntimeValue(targetName, latchKey, campaignName);
    const latchRound = readLatchRound(storedLatch);
    // Validate-first guard (fixpass#849 census F4 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH C, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round, and the
    // old `?.round === currentRound` FAILED OPEN — the turn-end seam
    // RE-ADJUDICATED a save the manual click had already resolved (an extra
    // save — a DECISION leak, not a NaN write — the click gate stamps a
    // finite record). FAIL CLOSED: loud console.error + this lane's skip
    // face (return null — the marker is skipped this seam), ZERO writes, no
    // log row (a corrupt store is NOT an already-resolved row), corrupt face
    // never repaired. Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
        console.error('[blindnessDeafnessService] Refusing repeat-save adjudication — stored round latch is not a finite number:', targetName, latchKey);
        return null;
    }
    if (latchRound === currentRound) {
        return null;
    }

    const saveType = metaEntry.ability;
    const { roll, saveBonus, success } = await resolveRepeatSave({ csCreature, targetName, sourceName, saveDc, saveType, campaignName, featureName });
    const total = roll + saveBonus;

    addEntry(campaignName, {
        type: 'save_result',
        characterName: sourceName,
        rollType: 'save-blindness-deafness-repeat',
        targetName,
        saveDc,
        saveType,
        success,
        roll,
        total,
        saveBonus,
        description: success
            ? `${targetName} succeeded on its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — ${featureName} ends.`
            : `${targetName} failed its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — remains ${capitalize(conditionKey)} (the spell lasts 1 minute — 10 rounds at 1 round = 6 seconds; a new combat or a rest ends it earlier).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[blindnessDeafnessService] Error logging repeat save result:', e); });

    if (success) {
        endRepeatSave({ targetName, conditionKey, sourceName, featureName, campaignName });
    }
    // A fail keeps the condition + marker (the repeat is owed again next
    // turn; the finite clock advances only at round seams and its
    // until:'combat' marker drains it only at the combat seams).
    return { condition: conditionKey, source: sourceName, success, roll, total };
}

// Turn-END consumer (navigationHandlers.applyOutgoingTurnEndPasses seam —
// beside applyParalyzingBreathTurnEnd). Adjudicates PER MARKER INSTANCE: every
// repeatSave-marked condition the target still carries repeats its own save at
// its own dc (a target under two casts — blinded AND deafened — gets two
// sequential resolutions, the paralyzing-breath two-dragons shape). An
// incomplete marker/clock is a producer data hole: REFUSED LOUDLY, never
// fabricated (no-fallbacks law).
export async function applyBlindnessDeafnessTurnEnd(campaignName, targetName) {
    if (!campaignName || !targetName) return { handled: false };
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditionList = Array.isArray(storedConditions) ? storedConditions : [];
    const meta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
    const metaIsObject = !!meta && typeof meta === 'object';
    const markedKeys = (metaIsObject ? Object.keys(meta) : [])
        .filter(key => hasRepeatSaveMarker(meta, key))
        .filter(key => conditionList.some(c => lower(c) === key));
    if (!markedKeys.length) return { handled: false };

    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);
    const currentRound = getCurrentCombatRound(campaignName);
    const results = [];

    for (const conditionKey of markedKeys) {
        const result = await adjudicateMarkedCondition({ targetName, conditionKey, metaEntry: meta[conditionKey], campaignName, csCreature, currentRound });
        if (result) results.push(result);
    }

    if (!results.length) return { handled: false };
    return { handled: true, results };
}

// Manual-click gate (owner ruling 2026-12-18 leg 2): the B/D repeat save is a
// RAW TURN-END adjudication — the ungated badge click (any time, repeatedly)
// is refused outside the creature's own active turn, and the once-per-turn
// cadence is enforced by the round latch the turn-end consumer also reads.
// Refusals log one honest automation row (the initiative_rewind_refused
// family) and write zero game state. Returns true when the dispatch ran.
export function dispatchGatedRepeatSaveClick({ creatureName, conditionKey, campaignName, featureName, dispatch }) {
    // Validate-first guard (AUTO-WAVE C10 — refusal-row honesty, B6-4
    // follow-on #1): the refusal row must name the feature ACTUALLY being
    // refused — the caller DERIVES featureName from the marker that gated the
    // click (B/D 'repeatSave' or Hold 'holdRepeatSave'; both stamp
    // { source, featureName }). An incomplete marker (no featureName) is a
    // producer data hole: the row cannot honestly name a feature, so refuse
    // LOUDLY — zero writes, no row, no dispatch, never a fabricated name
    // (no-fallbacks law, charter Class A), the same fail-closed face as the
    // corrupt-latch guard below.
    if (typeof featureName !== 'string' || !featureName.trim()) {
        console.error('[blindnessDeafnessService] Refusing repeat-save click — no feature name supplied to name the refusal row (incomplete marker?):', creatureName, conditionKey);
        return false;
    }
    const isActive = getCombatSummary(campaignName)?.activeCreatureName === creatureName;
    const latchKey = repeatSaveLatchKey(conditionKey);
    const currentRound = getCurrentCombatRound(campaignName);
    let refusal = null;
    if (!isActive) {
        refusal = `the repeat save belongs to ${creatureName}'s own turn — the badge is only clickable while that creature is the active combatant`;
    } else {
        const storedLatch = getRuntimeValue(creatureName, latchKey, campaignName);
        const latchRound = readLatchRound(storedLatch);
        // Validate-first guard (fixpass#849 census F4 — ROUND-LATCH FAMILY FIX
        // WAVE BATCH C, the damageReductionHandler:165-182 #361 fail-open
        // LATCH mirror): a corrupt stored latch resolves to a non-finite
        // round, and the old `?.round === currentRound` FAILED OPEN — the
        // click was ADMITTED, dispatch() ran, and the repeat save
        // re-adjudicated (an extra save — a DECISION leak, not a NaN write —
        // the spend below stamps a finite record). FAIL CLOSED: loud
        // console.error + this lane's return-false refusal face (the click is
        // refused), ZERO writes — NO latch stamp, the corrupt face is never
        // repaired — and NO repeat_save_click_refused row (a corrupt store is
        // NOT an already-repeated row; the row stays the two honest
        // refusals' face). Finiteness, not typeof.
        if (!Number.isFinite(latchRound)) {
            console.error('[blindnessDeafnessService] Refusing repeat-save click — stored round latch is not a finite number:', creatureName, latchKey);
            return false;
        }
        if (latchRound === currentRound) {
            refusal = `${creatureName} already repeated this save this turn (round ${currentRound}) — RAW grants one repeat at the end of each of its turns`;
        }
    }
    if (refusal) {
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'repeat_save_click_refused',
            characterName: creatureName,
            description: `${featureName} repeat-save click refused — ${refusal}.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[blindnessDeafnessService] Error logging click refusal:', e); });
        return false;
    }
    // W11(a) batch-2 convergence: the spend writes the canonical { round,
    // activeCreature } record (direct record idiom — the gate is SYNC and the
    // lane already holds the round; markOncePerTurn's async playerStats shape
    // doesn't fit). activeCreature is the HOLDER — the target creature owing
    // the repeat, never the caster (FT-082: the holder's own name).
    setRuntimeValue(creatureName, latchKey, { round: currentRound, activeCreature: creatureName }, campaignName);
    dispatch();
    return true;
}
