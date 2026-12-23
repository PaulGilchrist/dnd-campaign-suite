import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { rollExpression } from '../../../../services/dice/diceRoller.js';
import { infoPopup } from '../../common/infoPopup.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { findMostRecentRollAcrossCreatures } from '../../common/damageRollback.js';

function getPortentDice(playerName, campaignName) {
    const stored = getRuntimeValue(playerName, 'portentDice', campaignName);
    if (!stored) return [];
    try {
        const parsed = typeof stored === 'string' ? JSON.parse(stored) : stored;
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function setPortentDice(playerName, dice, campaignName) {
    setRuntimeValue(playerName, 'portentDice', JSON.stringify(dice), campaignName);
}

function buildPortentDescription({ newDie, bonus, label, replacedValue, targetName, outcomeNote }) {
    const originalTotal = replacedValue + bonus;
    const newTotal = newDie + bonus;

    let description = `Target: ${targetName}<br/>`;
    description += `${label}: Original d20(${replacedValue}) + ${bonus} = ${originalTotal}`;
    description += ` → Portent d20(${newDie}) + ${bonus} = <strong>${newTotal}</strong>`;
    if (outcomeNote) {
        description += `<br/><i>${outcomeNote}</i>`;
    }

    return description;
}

function getEventLabel(eventData, eventType) {
    if (eventType === 'attack') {
        const acLabel = eventData.targetName || 'unknown';
        return `Attack vs ${acLabel}`;
    }
    if (eventType === 'ability') {
        return eventData.checkName || 'Ability check';
    }
    return eventData.saveType ? eventData.saveType.toUpperCase() : 'Save';
}

function computeHitOutcome(eventData, chosenDie, bonus) {
    const targetAc = eventData.targetAc;
    if (targetAc == null) return null;
    const newHit = (chosenDie + bonus) >= targetAc;
    if (eventData.hit && !newHit) return 'The attack now misses!';
    if (!eventData.hit && newHit) return 'The attack now hits!';
    if (eventData.hit && newHit) return 'The attack still hits.';
    return 'The attack still misses.';
}

async function findMostRecentEvent(campaignName) {
    const result = await findMostRecentRollAcrossCreatures(campaignName);
    if (!result) return null;

    const lastAttack = result.eventData;

    return {
        creatureName: result.creatureName,
        eventType: result.eventType,
        eventData: lastAttack,
        context: {
            damageFormula: lastAttack?.damageFormula || null,
            damageType: lastAttack?.damageType || null,
            // ?? not || (fixpass#655 FACE 2 — the #495/#629/#647 family): the
            // save lane stamps an authored numeric saveDc: 0 (saveProcessing.js
            // rides it raw onto the save-lane lastAttack; the saveDc cluster
            // contract passes declared numbers through), and || re-collapsed it
            // to null — erasing the 0≠null distinction the portent save branch
            // reads through its == null gate. null stays the honest no-save
            // value. Consumer leg: computeSaveOutcomeNote.
            saveDc: lastAttack?.saveDc ?? null,
            oldSuccess: lastAttack?.rollType === 'save' ? (lastAttack?.saveResult === 'success') : null,
            oldHit: lastAttack?.hit ?? null,
        },
    };
}

async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation;
    const playerName = playerStats.name;

    const portentDice = getPortentDice(playerName, campaignName);
    if (portentDice.length === 0) {
        return infoPopup(action.name, `${action.name}: No foretelling rolls remaining. Replenished on a Long Rest.`, auto);
    }

    const usedThisTurn = getRuntimeValue(playerName, 'portentUsedThisTurn', campaignName);
    if (usedThisTurn) {
        return infoPopup(action.name, `${action.name} can only be used once per turn.`, auto);
    }

    const result = await findMostRecentEvent(campaignName);
    if (!result) {
        return infoPopup(action.name, `No recent D20 test found. Portent can only be used on a recent attack roll, ability check, or saving throw.`, auto);
    }

    const diceOptions = [...portentDice].sort((a, b) => b - a);

    return {
        type: 'modal',
        modalName: 'portentDiceChoice',
        payload: {
            action,
            playerStats,
            campaignName,
            targetName: result.creatureName,
            eventType: result.eventType,
            eventData: result.eventData,
            context: result.context,
            diceOptions,
        },
    };
}

function consumePortentDie(playerName, chosenDie, campaignName) {
    const portentDice = getPortentDice(playerName, campaignName);
    const dieIndex = portentDice.indexOf(chosenDie);
    let remainingDice;
    if (dieIndex !== -1) {
        remainingDice = [...portentDice];
        remainingDice.splice(dieIndex, 1);
    } else {
        const sortedDice = [...portentDice].sort((a, b) => b - a);
        remainingDice = sortedDice.slice(1);
    }
    setPortentDice(playerName, remainingDice, campaignName);
    return remainingDice;
}

async function undoHitDamage(eventData, targetName, campaignName, outcomeNote) {
    // fixpass#655 FACE 1 (the #628 family law + #637's precedent — the identical
    // ||-face at reactionDamageHandler:1054): the undo restores what the engine
    // ACTUALLY APPLIED — the honest stamp every attack-lane producer carries
    // (storeDamageLastAttack's `actualDamage: appliedDamage ?? 0`,
    // handlePlainDamage.js:566-580) and the undo module's own contract heals
    // (damageRollback.js:23/:314, actualDamage-first). The old
    // `primaryDamage || rawDamage || 0` read the PRE-APPLICATION total: on a
    // resisted hit it healed more than the target lost, and on a refused/immune
    // hit (raw > 0, applied 0) it fabricated a heal plus the false "Undid N
    // damage" claim. Absent reads as honest 0 → no undo (nothing was applied).
    const appliedDamage = eventData.actualDamage ?? 0;
    if (!(appliedDamage > 0 && eventData.targetName && eventData.attackerName === targetName)) {
        return outcomeNote;
    }
    const currentHp = getRuntimeValue(eventData.targetName, 'currentHitPoints', campaignName);
    if (currentHp == null) return outcomeNote;
    const maxHp = getRuntimeValue(eventData.targetName, 'maxHitPoints', campaignName);
    const healedHp = Math.min(currentHp + appliedDamage, maxHp != null ? maxHp : 99999);
    setRuntimeValue(eventData.targetName, 'currentHitPoints', healedHp, campaignName);
    return `${outcomeNote} Undid ${appliedDamage} damage.`;
}

function computeSaveOutcomeNote(context, chosenDie, bonus) {
    // ?? not || — the consumer leg of findMostRecentEvent's saveDc transport
    // (fixpass#655 FACE 2): the authored 0 must survive INTO the == null gate;
    // the old || re-collapsed it one hop downstream, leaving the transport fix
    // behavior-inert end-to-end (a DC-0 save flip claimed no outcome note).
    const saveDc = context?.saveDc ?? null;
    if (saveDc == null || context?.oldSuccess == null) return null;
    const newSuccess = chosenDie + bonus >= saveDc;
    if (context.oldSuccess && !newSuccess) return 'The save now fails!';
    if (!context.oldSuccess && newSuccess) return 'The save now succeeds!';
    return null;
}

async function applyPortentChoice({ action, playerStats, campaignName, targetName, eventType, eventData, context, chosenDie }) {
    const playerName = playerStats.name;

    const remainingDice = consumePortentDie(playerName, chosenDie, campaignName);

    const { d20: originalD20, bonus } = eventData;
    const label = getEventLabel(eventData, eventType);
    let outcomeNote = null;
    let damageRolled = null;

    if (eventType === 'attack') {
        const targetAc = eventData.targetAc;
        const newHit = targetAc != null ? (chosenDie + bonus >= targetAc) : eventData.hit;
        outcomeNote = computeHitOutcome(eventData, chosenDie, bonus);

        // Update lastAttack with the replaced d20
        const existing = await getRuntimeValue('campaign', 'lastAttack', campaignName);
        if (existing) {
            await setRuntimeValue('campaign', 'lastAttack', {
                ...existing,
                d20: chosenDie,
                hit: newHit,
                portentUsed: true,
                portentOriginalD20: originalD20,
                timestamp: Date.now(),
            }, campaignName);
        }

        // Miss→hit: trigger damage
        if (!eventData.hit && newHit) {
            damageRolled = await applyMissToHitDamage(context, eventData, campaignName, playerName, playerStats);
        }

        // Hit→miss: undo damage using lastAttack's rawDamage
        if (eventData.hit && !newHit) {
            outcomeNote = await undoHitDamage(eventData, targetName, campaignName, outcomeNote);
        }
    } else if (eventType === 'ability') {
        // Portent on ability check — no runtime key update needed, lastAttack is the source of truth
    } else {
        const saveNote = computeSaveOutcomeNote(context, chosenDie, bonus);
        if (saveNote) outcomeNote = saveNote;
    }

    setRuntimeValue(playerName, 'portentUsedThisTurn', true, campaignName);

    let logDesc = `${playerName} used ${action.name} on ${targetName}: replaced d20 with ${chosenDie}. Dice remaining: ${remainingDice.length}.`;
    if (damageRolled != null) logDesc += ` Damage rolled: ${damageRolled}.`;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: logDesc,
        portentDie: chosenDie,
        targetName,
        diceRemaining: remainingDice.length,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[portent] Error:", e); });

    const description = buildPortentDescription({ eventType, newDie: chosenDie, bonus, label, replacedValue: originalD20, targetName, outcomeNote });
    return infoPopup(action.name, description, action.automation);
}

// fixpass#1147 (S82 — the #1142 face [a] outcome-faithful #661 shape, Class C
// twin of reactionBonusHandler's landed restoreTypelessReversalStamp): after
// a TYPELESS apply the engine stamps the campaign lastAttack record VERBATIM
// (buildLastAttackUpdate, applyDamage.js:218) — the bare [null] single-entry
// apply array would persist as damageTypes: [null], a shape #658 forbids
// ("honest, never [null]") that the Thought Shield reader crashes on
// (reactionDamageHandler.js:1309). The typeless face therefore restores the
// honest [] record after the apply (the #661 AOE-summary overwrite shape);
// typed faces get zero extra calls — byte-identical.
async function restoreTypelessPortentStamp(campaignName, targetName) {
    const record = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (record) {
        await setRuntimeValue('campaign', 'lastAttack', { ...record, damageTypes: [] }, campaignName);
    } else {
        console.error('[portent] Typeless apply record read-back missing — the lastAttack damageTypes stamp could not be restored to honest []:', targetName);
    }
}

async function applyMissToHitDamage(context, eventData, campaignName, playerName, playerStats) {
    const damageFormula = context?.damageFormula || null;
    if (!damageFormula) return null;
    const dmgResult = rollExpression(damageFormula);
    if (!(dmgResult && dmgResult.total > 0)) return null;
    const cs = await getCombatContext(campaignName);
    const characters = [playerStats];
    try {
        // fixpass#630 (census :1163): ASYNC engine (applyDamage.js:1286) — un-awaited,
        // `if (appliedDmg)` saw a truthy Promise (dead gate: damage claimed even on
        // refusal) and the catch below could never catch a rejection. Awaited, the
        // gate distinguishes refusal (null → no damage claim) and the catch is live.
        // fixpass#1147 (S82 — the #658/#661 honest-absence idiom): the
        // `[context?.damageType || 'unknown']` fabrication is RETIRED. A real type
        // rides byte-identically; an ABSENT type rides as the bare single-entry
        // array, which the engine's classifyDamageTypeDetails skips
        // (applyDamage.js:66) — nothing resists "nothing", mechanically identical
        // to the old fabricated 'unknown'. NEVER pass the filter(Boolean) empty
        // list through this seam: the engine THROWS on an empty damageTypes
        // (computeDamageAfterResistancesWithDetails, applyDamage.js:82). The
        // typeless face restores the honest [] record after the apply (the #661
        // overwrite shape — see restoreTypelessPortentStamp).
        const appliedDmg = await applyDamageToTarget(cs, eventData.targetName, dmgResult.total, [context?.damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
        if (appliedDmg) {
            if (!context?.damageType) {
                await restoreTypelessPortentStamp(campaignName, eventData.targetName);
            }
            return dmgResult.total;
        }
    } catch (e) {
        console.error('[portent] applyDamageToTarget failed:', e);
    }
    return null;
}

export { handle, applyPortentChoice };
