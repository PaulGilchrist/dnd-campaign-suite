import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { rollD20 } from '../../../dice/diceRoller.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { clauseDurationClock } from '../../../rules/effects/zoneDurationClock.js';
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

// Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2; #23 Heightened
// forwarding, owner ruling 2026-12-20 SESSION 29 — fixpass#907's landed shape):
// NPC targets auto-resolve at cast time — this lane rolls the d20 itself
// (rollNpcCompulsionSave), so an armed holder within 60 ft who can see the
// roller cancels the save's Advantage/Disadvantage to a single normal d20,
// mirroring the #777 save lanes (useLoggedDiceRollSaves.js
// maybeCancelSaveForcedMode) and #907's dominate/crown twins. #907 DELIBERATELY
// FLIPPED the pinned Heightened asymmetry that used to stand here: the NPC dice
// now carry the Heightened disadvantage (the metaCtx.metamagicHeighten
// chokepoint fold — CLA-219: "every save lane honours the disadvantage"), so
// the consult gates on EITHER flag the roll actually carries and consumption
// clears BOTH (all-or-nothing — no partial effects; either flag means the roll
// IS affected). The PLAYER branch routes through the extended SavePromptModal,
// which carries its own consume — never consulted here. A plain save is never
// consulted (the reaction stays armed). The consume owns the campaign-log row
// (restoreBalanceState.js addEntry); this lane stamps NO second row.
async function maybeCancelSaveForcedMode({ isNpcTarget, campaignName, combatSummary, rollerName, rollName, saveAdvantage, saveDisadvantage }) {
    if (!isNpcTarget || (!saveAdvantage && !saveDisadvantage)) return { saveAdvantage, saveDisadvantage };
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, rollName, 'save');
    return cancelledBy ? { saveAdvantage: false, saveDisadvantage: false } : { saveAdvantage, saveDisadvantage };
}

// #907: the cast-line mode tail (the charm-lane idiom, charmSpellUtils.js
// charmOneTarget's dual tail) — the Heightened disadvantage now rides
// the cast line like every other spell's save lane ("one honest mode across
// the lane").
function describeSaveMode({ saveAdvantage, saveDisadvantage }) {
    return `${saveAdvantage ? ' with Advantage' : ''}${saveDisadvantage ? ' with Disadvantage' : ''}`;
}

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Compulsion
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' ⇒ canonical parser ×10 ⇒ {rounds:10,
// until:'combat'}. BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); whichever
// seam/clock hits first ends it. Shared recipe with compulsionService.js.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

// #907 shape (CLA-219 transport): BOTH flags ride the NPC dice —
// rollSaveForCreature's 4th positional is the disadvantage (the Heightened
// flag), the 5th the advantage. The no-creature fallback mirrors
// charmSpellUtils.rollNpcSave's mode resolution exactly (disadvantage keeps
// LOW, advantage keeps HIGH, plain keeps r1 — the #858 pure-helper shape).
function rollNpcCompulsionSave(targetInfo, targetName, dc, saveAdvantage, saveDisadvantage) {
    const cs = targetInfo.cs;
    const creature = cs?.creatures?.find(c => c.name === targetName);
    if (creature) return rollSaveForCreature(creature, 'WIS', dc, saveDisadvantage, saveAdvantage);
    const r1 = rollD20();
    const r2 = rollD20();
    const roll = saveDisadvantage ? Math.min(r1, r2) : saveAdvantage ? Math.max(r1, r2) : r1;
    const total = roll;
    const success = total >= dc;
    return { roll, total, bonus: 0, success, rawRolls: [r1, r2] };
}

async function applyCompulsionCharm(targetName, campaignName) {
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed'], campaignName);
}

async function applyCompulsionSaveSuccess({ campaignName, casterName, actionName, targetName, dc, saveResult }) {
    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'success',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });
    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-compulsion',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against ${actionName}.`,
    }).catch((e) => { console.error("[compulsion] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: actionName,
            description: `${targetName} succeeded on WIS save against ${actionName}.`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const casterName = playerStats.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    const targetInfo = await resolveTarget(campaignName, casterName);
    const targetName = targetInfo?.target?.name;

    if (!targetName) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No target selected. ${action.name} has no effect.`,
            },
        };
    }

    // Restore Balance (CLA-295, BATCH-2; #23 Heightened forwarding): the armed
    // flag is consumed here too — saves are d20 rolls, so the reaction
    // answers them like the attack lane. #907: the roll now carries BOTH
    // flags (the Heightened disadvantage transports to the NPC dice like
    // every other spell — CLA-219), so the consult gates on EITHER flag and
    // consumption clears BOTH (all-or-nothing — the #777/charm-lane doctrine).
    const isNpcTarget = targetInfo?.target?.type === 'npc';
    const { saveAdvantage, saveDisadvantage } = await maybeCancelSaveForcedMode({
        isNpcTarget,
        campaignName,
        combatSummary: targetInfo.cs,
        rollerName: targetName,
        rollName: action.name,
        saveAdvantage: auto.advantage || false,
        saveDisadvantage: !!action.metaCtx?.metamagicHeighten,
    });

    const saveConfig = {
        targetName,
        attackerName: casterName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        advantage: saveAdvantage,
        disadvantage: saveDisadvantage,
        condition: 'charmed',
    };

    // NPC target auto-resolves at cast time (Blindness/Deafness isNpc law):
    // a save this handler rolls itself never arms a prompt. #907: BOTH flags
    // ride the dice (rollNpcCompulsionSave → rollSaveForCreature's
    // disadvantage positional — CLA-219 transport).
    const npcSave = isNpcTarget ? rollNpcCompulsionSave(targetInfo, targetName, dc, saveAdvantage, saveDisadvantage) : null;

    const { promptId, promise } = isNpcTarget
        ? createAutoResolvedSave(campaignName, saveConfig, npcSave)
        : createSaveListener(campaignName, saveConfig);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} must make a WIS save (DC ${dc})${describeSaveMode({ saveAdvantage, saveDisadvantage })} or become Charmed.`,
        promptId,
    }).catch((e) => { console.error("[compulsion] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
        return await applyCompulsionSaveSuccess({ campaignName, casterName, actionName: action.name, targetName, dc, saveResult });
    }

    await applyCompulsionCharm(targetName, campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed'],
        appliedDamage: 0,
    });

    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'charmed', condition: 'charmed' },
    ], campaignName, ...clauseDurationClock(CONCENTRATION_BACKSTOP_AUTHORED_DURATION) });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: 'Compulsion spell',
        note: `${targetName} is Charmed by ${casterName}. As a bonus action on each of its turns, ${targetName} must use its movement to travel to the nearest space that is furthest away from ${casterName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[compulsion] Error:", e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-compulsion',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against ${action.name} and is Charmed.`,
    }).catch((e) => { console.error("[compulsion] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} failed WIS save and is Charmed by ${action.name}. As a bonus action on each of its turns, ${targetName} must use its movement to travel to the nearest space that is furthest away from ${casterName}.`,
        },
    };
}
