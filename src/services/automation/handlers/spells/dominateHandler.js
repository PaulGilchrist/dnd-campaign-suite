import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

import { addExpiration } from '../../../rules/effects/expirations.js';
import { sendSaveResult } from '../../../combat/conditions/savePromptService.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { rollNpcSave } from './charmSpellUtils.js';
import { clauseCombatScopedDuration } from '../../../rules/effects/zoneDurationClock.js';
import { sweepClassEarlyEndCopy } from '../../../rules/effects/durationLadder.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock, SLOT/SPELL-
// AWARE). The handler is shared by Dominate Person/Beast/Monster and derives the
// clock off the DISK ROW OF THE SPELL ACTUALLY CAST, threaded at action.spell,
// UPGRADED BY THE ROW'S OWN authored upcast ladder at action.spellSlotLevel:
//   Person/Beast 5e 'Up to 1 minute' ⇒ {10,'combat'}; 2024 'Concentration, up to
//   1 minute' ⇒ same class. Monster 'Up to 1 hour' (both rulesets) ⇒ {600,'rest'}
//   (hour-scale: rests sweep it, an initiative roll never does).
// G5 (owner ruling W3=A 2026-11-30 — UPCAST ENRICHMENT): the 5e rows now author
// the established `upcast_at_slot_level` shape, byte-true to each row's own
// higher_level prose — Person {5:'1_minute',6:'10_minutes',7:'1_hour',8:'8_hours',
// 9:'8_hours'} (prose: 6th→10 min, 7th→1 hour, 8th+→8 hours); Beast {4..8:
// '1_minute', 9:'8_hours'} (prose: 9th→8 hours); Monster {8:'1_hour',9:'8_hours'}
// (prose: 9th→8 hours). The 2024 rows author NO upcast prose at all (quoted in
// the G5 report) — Data Authority: silence is not a license to invent a ladder,
// so 2024 casts ride the base byte at every slot. PICK THE HIGHEST AUTHORED
// RUNG ≤ slot level, parse via the canonical clauseCombatScopedDuration; base
// casts byte-behave exactly as the G2 legs ({10,'combat'} / Monster {600,
// 'rest'}). Unparseable/missing text is LOUD and arms NO clock (MA-1215 never-
// fabricate). DOCTRINE: BACKSTOP ONLY — CONCENTRATION remains the primary
// ender (clearPendingExpirations, concentrationService.js:289, untouched); the
// damage+repeat-save ender is untouched; whichever seam/clock hits first ends it.
function resolveAuthoredDuration(spell, slotLevel) {
    const ladder = spell?.upcast_at_slot_level;
    if (!ladder || typeof ladder !== 'object' || !Number.isFinite(slotLevel)) {
        return spell?.duration;
    }
    let bestRung = null;
    for (const key of Object.keys(ladder)) {
        const rung = Number(key);
        if (!Number.isInteger(rung)) {
            console.error(`[dominateHandler] Non-numeric upcast_at_slot_level key "${key}" on ${spell?.name} — rung ignored (no-guess)`);
            continue;
        }
        if (rung <= slotLevel && (bestRung === null || rung > bestRung)) bestRung = rung;
    }
    return bestRung === null ? spell?.duration : ladder[String(bestRung)];
}

function resolveDominateClock(authoredDuration) {
    const clock = clauseCombatScopedDuration(authoredDuration);
    if (!clock) {
        console.error(`[dominateHandler] Unparseable authored duration "${authoredDuration}" — no backstop clock armed (concentration/repeat-save enders remain)`);
    }
    return clock;
}

function dispatchSaveResult({ campaignName, promptId, targetName, saveType, saveDc, saveResult }) {
    sendSaveResult(campaignName, targetName, {
        promptId,
        success: saveResult.success,
        roll: saveResult.roll,
        total: saveResult.total,
        saveBonus: saveResult.bonus,
        rawRolls: saveResult.rawRolls,
    });

    window.dispatchEvent(new CustomEvent('save-result', {
        detail: {
            promptId,
            targetName,
            saveType,
            saveDc,
            success: saveResult.success,
            roll: saveResult.roll,
            total: saveResult.total,
            saveBonus: saveResult.bonus,
            rawRolls: saveResult.rawRolls,
        },
    }));
}

async function recordDominateSuccess({ campaignName, casterName, spellName, targetName, dc, saveResult }) {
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
        rollType: `save-${spellName.toLowerCase().replace(/\s+/g, '-')}`,
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: true,
        description: `${targetName} succeeded on WIS save against ${spellName}.`,
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: spellName,
            description: `${targetName} succeeded on WIS save (DC ${dc}) against ${spellName}. Roll: ${saveResult.roll ?? 0} + ${saveResult.bonus ?? 0} = ${saveResult.total ?? 0}.`,
        },
    };
}

async function applyDominateCharm({ campaignName, casterName, spellName, targetName, dc, saveResult, clock }) {
    // Failed save: apply Charmed condition
    const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed'], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: ['charmed'],
        appliedDamage: 0,
    });

    // G2 D1=B backstop clock (spell-row-derived, see resolveDominateClock doc):
    // Person/Beast ⇒ {10,'combat'}, Monster ⇒ {600,'rest'}; concentration stays
    // the primary ender — whichever seam/clock hits first.
    addExpiration({ attackerName: casterName, targetName, effects: [
        { type: 'dominated', condition: 'charmed' },
    ], campaignName, rounds: clock?.rounds, until: clock?.until });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Charmed',
        reason: `${spellName} spell`,
        note: `${targetName} is Charmed by ${casterName} and regards them as a friendly acquaintance. You have a telepathic link with the target as long as you are on the same plane of existence. You can use this link to issue commands to the target (no action required). The spell ends if ${casterName} or allies deal damage to the target, or when the target takes damage and succeeds on a WIS save.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: `save-${spellName.toLowerCase().replace(/\s+/g, '-')}`,
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against ${spellName} and is Charmed.`,
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    // Sweep-claim copy is CLASS-TRUE (sweepClassEarlyEndCopy, lane C):
    // Person/Beast ('combat' rung) names the initiative-roll seam, Monster
    // ('rest' rung) never claims an initiative roll.
    const earlyEnd = clock ? sweepClassEarlyEndCopy(clock.until) : null;
    const earlyEndCopy = earlyEnd ? ` ${earlyEnd[0].toUpperCase()}${earlyEnd.slice(1)}.` : '';
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: spellName,
            description: `${targetName} failed WIS save (DC ${dc}) against ${spellName}. Roll: ${saveResult.roll ?? 0} + ${saveResult.bonus ?? 0} = ${saveResult.total ?? 0} — ${targetName} is Charmed by ${casterName}. You have a telepathic link with the target and can issue commands to it (no action required). The spell ends if concentration is lost.${earlyEndCopy}`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);
    const saveAdvantage = auto.advantage || false;

    const casterName = playerStats.name;
    const spellName = action.name;

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName,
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
                name: spellName,
                description: 'No target selected. Dominate has no effect.',
            },
        };
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: casterName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        advantage: saveAdvantage,
        disadvantage: !!action.metaCtx?.metamagicHeighten,
        condition: 'charmed',
    });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: spellName,
        description: `${casterName} casts ${spellName} on ${targetName}! ${targetName} must make a WIS save (DC ${dc})${saveAdvantage ? ' with Advantage' : ''} or become Charmed.`,
        promptId,
    }).catch((e) => { console.error(`[${spellName}] Error:`, e); });

    if (targetInfo?.target?.type === 'npc') {
        const creature = targetInfo.cs?.creatures?.find(c => c.name === targetName);
        dispatchSaveResult({
    campaignName,
    promptId,
    targetName,
    saveType: 'WIS',
    saveDc: dc,
    saveResult: rollNpcSave(creature, dc, saveAdvantage),
});
    }

    const saveResult = await promise;

    if (saveResult.success) {
        return recordDominateSuccess({ campaignName, casterName, spellName, targetName, dc, saveResult });
    }

    return applyDominateCharm({ campaignName, casterName, spellName, targetName, dc, saveResult, clock: resolveDominateClock(resolveAuthoredDuration(action.spell, action.spellSlotLevel)) });
}
