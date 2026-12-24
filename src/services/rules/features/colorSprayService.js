// 5e Color Spray hit-point-pool face (S291 — owner ruling 2026-12-23 "all book
// written rules to be honestly implemented and accurate to those rules";
// Class C family-extension of S247's #1337 HP-pool wiring).
//
// The 2014 PHB p.222 Color Spray is a NO-SAVE hit-point-pool spell: "Roll 6d10;
// the total is how many hit points of creatures this spell can affect. Creatures
// in a 15-foot cone originating from you are affected in ascending order of
// their current hit points (ignoring unconscious creatures and creatures that
// can't see). Starting with the creature that has the lowest current hit
// points, each creature affected by this spell is blinded until the spell ends.
// Subtract each creature's hit points from the total before moving on to the
// creature with the next lowest hit points. A creature's hit points must be
// equal to or less than the remaining total for that creature to be affected."
// Higher levels: "roll an additional 2d10 for each slot level above 1st."
// #1264 stripped the 5e row's fabricated save block (a verbatim copy of the
// 2024 row) markers-only, leaving the book-true HP-pool model GM-adjudicated;
// this face implements it — the mirror of sleepService's 5e HP-pool face.
// The pure ascending-order/subtract resolution lives in hpPoolResolution.js
// (ONE copy, reused AS-IS — never forked); this face owns the Color-Spray-
// specific pool roll (6d10 + 2d10/slot), the book's OWN gates (unconscious +
// can't-see — contrast 5e Sleep's undead/charm gate, which has NO clause here)
// and the Blinded staging.
//
// TARGETING (the app's AoE doctrine): the book's "15-foot cone originating from
// you" geometry is table-adjudicated on the map (EVERY area spell here rides
// the list-selection picker — the S247 Sleep face is the precedent). The modal
// collects the creatures the table declares to be in the cone
// (metaCtx.selectedTargets); this face resolves the pool over THOSE candidates.
//
// BOOK VERIFY 2026-12-23 (S291): the 5e disk row (public/data/spells.json)
// matches the Open5e SRD (wotc-srd "5e Core Rules", phb 222) VERBATIM — 6d10
// pool, +2d10/slot, 15-foot cone, ascending current-HP order, both ignore
// gates, "blinded until the spell ends", duration "1 round", NO dc/automation
// (#1264's stripped face). NO data correction fired.
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { addExpiration } from '../effects/expirationQueue.js';
import { sweepClassForRounds } from '../effects/durationLadder.js';
import { rollDice } from '../../dice/diceRoller.js';
import { resolveHpPool } from './hpPoolResolution.js';

function lower(value) {
    return String(value ?? '').toLowerCase();
}

// The landed condition-write shape (sleepService.js:112-117 mirror): the
// target-scoped activeConditions store, same-name dedup (a re-cast resets the
// condition in place — never a duplicate row), server-first write (skipSync
// rides the caller's broadcast posture).
function applyCondition(targetName, condition, campaignName, skipSync) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== lower(condition));
    setRuntimeValue(targetName, 'activeConditions', [...filtered, condition], campaignName, skipSync);
}

// Assemble the 5e HP-pool candidates from the modal's selection — the book's
// gates (S291, 2014 PHB p.222): drop the caster, creatures not in combat,
// already-Unconscious creatures ("ignoring unconscious creatures") and
// creatures that can't see ("and creatures that can't see"). The landed
// in-app oracle for can't-see is the target's Blinded condition in the SAME
// target-scoped activeConditions store the unconscious gate reads (the 2024
// Color Spray save-face lane stages 'blinded' the same bare-condition way;
// the book names NO immunity clause for this spell — contrast 5e Sleep's
// undead/charm-immune gate, which has no Color Spray counterpart). Returns the
// { name, currentHp } candidates (the ascending resolution order is
// resolveHpPool's) + the ignored names (for the cast log). Extracted from
// resolveColorSprayHpPoolSpell to keep it under the complexity ceiling (the
// compulsionHandler BATCH-2 extraction idiom — the S247 Sleep-face shape).
function assembleColorSprayHpPoolCandidates({ cs, selected, casterName, campaignName }) {
    const candidates = [];
    const ignoredNames = [];
    for (const name of selected) {
        if (name === casterName) continue;
        const creature = cs.creatures.find(c => c.name === name);
        if (!creature) continue;
        const conditions = getRuntimeValue(name, 'activeConditions', campaignName) || [];
        const list = Array.isArray(conditions) ? conditions : [];
        if (list.some(c => lower(c) === 'unconscious') || list.some(c => lower(c) === 'blinded')) {
            ignoredNames.push(name);
            continue;
        }
        candidates.push({ name, currentHp: creature.currentHp });
    }
    return { candidates, ignoredNames };
}

// Stage ONE 5e HP-pool target — the Blinded condition (NO targetEffect row:
// the book's effect is "blinded until the spell ends" with NO wake ender and
// NO repeat save, so the condition + the finite clock ARE the whole effect —
// contrast 5e Sleep's sleep_staged te, whose carrier exists for the
// damage/shake wake machinery; the landed Color Spray staging model is the
// 2024 save-face lane's bare-condition + expiration-clock shape,
// saveOnlyHandler.js:152-156/:180).
// The owner-law clock: the disk duration "1 round" ⇒ rounds: 1 at 1 round = 6
// seconds, with the sweep marker DERIVED via sweepClassForRounds — class 1
// (sub-minute ⇒ undefined, NO marker): the entry matures at the round seam
// (processExpirationList: currentRound >= appliedRound + 1) and NO sweep seam
// drains it early. Never a wall-clock timer (the no-game-timers law).
function stageColorSprayHpPoolTarget(campaignName, casterName, targetName) {
    applyCondition(targetName, 'blinded', campaignName, false);

    const blindRounds = 1; // disk duration "1 round" ⇒ 1 round (1 round = 6 seconds)
    addExpiration({
        attackerName: casterName,
        targetName,
        effects: [{ type: 'condition', condition: 'blinded' }],
        campaignName,
        rounds: blindRounds,
        until: sweepClassForRounds(blindRounds),
    });
}

/**
 * Resolve a 5e Color Spray cast through the hit-point-pool model (S291 —
 * Class C family-extension of S247's #1337). Called by the ColorSprayModal on
 * confirm (handleColorSpray's no-dc face routes the cast; the 2024 save face
 * keeps its landed save-path lane — saveOnlyHandler). Rolls the 6d10 pool
 * (+2d10 per slot above 1st), resolves it over the selected candidates in
 * ascending current-HP order (resolveHpPool — the shared pure core, reused
 * AS-IS), and stages each affected creature Blinded (stageColorSprayHpPoolTarget).
 * Returns the cast popup.
 */
export async function resolveColorSprayHpPoolSpell({ spell, metaCtx, playerStats, campaignName }) {
    const casterName = playerStats.name;
    const spellName = spell?.name || 'Color Spray';

    const cs = getCombatSummary(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return colorSprayHpPoolPopup(spellName, 'No creatures in combat. Color Spray has no effect.');
    }

    // Paid slot level (the CLA-312 face — SpellDetailPopup threads upcastLevel on
    // the cast envelope; a base cast carries the row's level). Loud refusal when
    // neither face is present (no-fallbacks law — never fabricate a slot level).
    const paidLevel = metaCtx?.slotLevel ?? spell?.upcastLevel ?? spell?.level;
    if (paidLevel == null) {
        console.error('[colorSprayService] resolveColorSprayHpPoolSpell: slot level is missing (metaCtx.slotLevel, spell.upcastLevel and spell.level)');
        throw new Error('slot level is required for Color Spray (5e HP-pool)');
    }

    // The 5e Color Spray pool: 6d10, +2d10 per slot level above 1st (PHB p.222
    // + the row's higher_level "roll an additional 2d10 for each slot level
    // above 1st"). diceRoller is the canonical dice lane (global seeding + the
    // GM overlay see it).
    const poolDice = 6 + 2 * (paidLevel - 1);
    const { total: poolTotal, rolls: poolRolls } = rollDice(poolDice, 10);

    // The selected candidates (the modal's list selection — the table declares the
    // creatures in the 15-foot cone). The book's gates (caster / unconscious /
    // can't-see) live in assembleColorSprayHpPoolCandidates (extracted to keep
    // this function under the complexity ceiling — the S247 Sleep-face idiom).
    const selected = Array.isArray(metaCtx?.selectedTargets) ? metaCtx.selectedTargets : [];
    const { candidates, ignoredNames } = assembleColorSprayHpPoolCandidates({ cs, selected, casterName, campaignName });

    const { affected } = resolveHpPool({ candidates, poolTotal });

    stageColorSprayHpPoolAffected({ campaignName, casterName, affected, spellName });
    logColorSprayHpPoolCast({ campaignName, casterName, spellName, poolTotal, poolDice, poolRolls, affected, ignoredNames });

    return colorSprayHpPoolPopup(spellName, colorSprayHpPoolResolutionDescription({ spellName, poolTotal, affected, ignoredNames }));
}

// The cast popup shape (shared by the no-combat + resolution faces).
function colorSprayHpPoolPopup(name, description) {
    return { type: 'popup', payload: { type: 'automation_info', name, description } };
}

// The resolution popup copy: the pool total + the affected list + the ignored
// count. Extracted from resolveColorSprayHpPoolSpell to keep it under the
// complexity ceiling (the compulsionHandler BATCH-2 extraction idiom).
function colorSprayHpPoolResolutionDescription({ spellName, poolTotal, affected, ignoredNames }) {
    const affectedList = affected.length ? ` (${affected.join(', ')})` : '';
    const ignoredNote = ignoredNames.length ? `, ${ignoredNames.length} ignored (unconscious / can't see)` : '';
    return `${spellName} (HP pool ${poolTotal}): ${affected.length} Blinded${affectedList}${ignoredNote}.`;
}

// Stage every affected creature Blinded + log its condition row. Extracted from
// resolveColorSprayHpPoolSpell to keep it under the complexity ceiling (the
// compulsionHandler BATCH-2 extraction idiom).
function stageColorSprayHpPoolAffected({ campaignName, casterName, affected, spellName }) {
    for (const name of affected) {
        stageColorSprayHpPoolTarget(campaignName, casterName, name);
        addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: name,
            condition: 'Blinded',
            reason: `${spellName} spell`,
            sourceName: casterName,
            note: `${name} is Blinded until the spell ends (the spell's duration is 1 round).`,
        }).catch((e) => { console.error('[colorSprayService] Error logging HP-pool blinded:', e); });
    }
}

// The cast row: the pool roll + the resolution summary (one roll, logged — the
// diceRoller roll is visible to global seeding + the GM overlay). Extracted
// from resolveColorSprayHpPoolSpell to keep it under the complexity ceiling.
function logColorSprayHpPoolCast({ campaignName, casterName, spellName, poolTotal, poolDice, poolRolls, affected, ignoredNames }) {
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: spellName,
        description: `${casterName} casts ${spellName}! HP pool ${poolTotal} (${poolDice}d10: ${poolRolls.join(', ')}). ${affected.length} creature(s) are Blinded${affected.length ? ` (${affected.join(', ')})` : ''}${ignoredNames.length ? `; ${ignoredNames.length} ignored (unconscious / can't see)` : ''}.`,
    }).catch((e) => { console.error('[colorSprayService] Error logging HP-pool cast:', e); });
}
