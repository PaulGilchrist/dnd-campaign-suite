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

// Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2): NPC targets
// auto-resolve at cast time — this lane rolls the d20 itself
// (rollNpcCompulsionSave), so an armed holder within 60 ft who can see the
// roller cancels the save's Advantage to a single normal d20, mirroring the
// #777 save lanes (useLoggedDiceRollSaves.js maybeCancelSaveForcedMode). The
// PLAYER branch routes through the extended SavePromptModal, which carries its
// own consume — never consulted here. The NPC auto-roll consumes saveAdvantage
// ALONE (the pinned Heightened asymmetry: the NPC dice never carry
// disadvantage — the saveConfig disadvantage flag rides the PLAYER prompt
// only), so the consult gates on the ONE flag the roll actually carries: a
// Heightened-only NPC save is a plain d20 and NEVER spends the reaction.
// All-or-nothing: the flag clears on consumption. A plain save is never
// consulted (the reaction stays armed). The consume owns the campaign-log row
// (restoreBalanceState.js addEntry); this lane stamps NO second row.
async function maybeCancelSaveForcedMode({ isNpcTarget, campaignName, combatSummary, rollerName, rollName, saveAdvantage }) {
    if (!isNpcTarget || !saveAdvantage) return saveAdvantage;
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, rollName, 'save');
    return cancelledBy ? false : saveAdvantage;
}

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock): Compulsion
// authored 'Up to 1 minute' (disk 5e spells.json, concentration:true) / 2024
// 'Concentration, up to 1 minute' ⇒ canonical parser ×10 ⇒ {rounds:10,
// until:'combat'}. BACKSTOP ONLY — CONCENTRATION remains the primary ender
// (clearPendingExpirations, concentrationService.js:289, untouched); whichever
// seam/clock hits first ends it. Shared recipe with compulsionService.js.
const CONCENTRATION_BACKSTOP_AUTHORED_DURATION = 'Up to 1 minute'; // disk-authored duration — PARSED AT CAST TIME via clauseDurationClock (lazy: import-time parses break lanes whose tests mock expirationQueue)

function rollNpcCompulsionSave(targetInfo, targetName, dc, saveAdvantage) {
    const cs = targetInfo.cs;
    const creature = cs?.creatures?.find(c => c.name === targetName);
    if (creature) return rollSaveForCreature(creature, 'WIS', dc, false, saveAdvantage);
    const r1 = rollD20();
    const r2 = rollD20();
    const roll = saveAdvantage ? Math.max(r1, r2) : r1;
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
    let saveAdvantage = auto.advantage || false;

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

    // Restore Balance (CLA-295, BATCH-2): the armed flag is consumed here too —
    // saves are d20 rolls, so the reaction answers them like the attack lane.
    const isNpcTarget = targetInfo?.target?.type === 'npc';
    saveAdvantage = await maybeCancelSaveForcedMode({
        isNpcTarget,
        campaignName,
        combatSummary: targetInfo.cs,
        rollerName: targetName,
        rollName: action.name,
        saveAdvantage,
    });

    const saveConfig = {
        targetName,
        attackerName: casterName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        advantage: saveAdvantage,
        disadvantage: !!action.metaCtx?.metamagicHeighten,
        condition: 'charmed',
    };

    // NPC target auto-resolves at cast time (Blindness/Deafness isNpc law):
    // a save this handler rolls itself never arms a prompt.
    const npcSave = isNpcTarget ? rollNpcCompulsionSave(targetInfo, targetName, dc, saveAdvantage) : null;

    const { promptId, promise } = isNpcTarget
        ? createAutoResolvedSave(campaignName, saveConfig, npcSave)
        : createSaveListener(campaignName, saveConfig);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} must make a WIS save (DC ${dc})${saveAdvantage ? ' with Advantage' : ''} or become Charmed.`,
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
