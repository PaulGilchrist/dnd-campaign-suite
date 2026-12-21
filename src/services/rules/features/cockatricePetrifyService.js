import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../ui/logService.js';
import { getCombatSummary } from '../../encounters/combatData.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'

// MA-0501: Cockatrice Petrifying Bite. A composite attack+save row — the
// 1d4+1 Piercing damage rides the ATTACK HIT (dc_success:"full" so a
// successful rider save still pays full damage, MA-0367 mode); the CON save
// (DC 11) gates only the petrify ladder. First failed save → Restrained +
// staged te; the target repeats the save at the end of its next turn while
// Restrained (success ends it); a SECOND failure — repeat save OR a fresh
// bite on an already-Restrained target — Petrifies. OWNER PETRIFICATION
// RULING (2026-11-29, lane B; AGENTS.md Data Authority + INDETERMINATE
// DURATIONS clause): textbook petrification is "until cured" — the app's
// invented petrified_hours:24 CONTRADICTED the books, so the disk rows
// migrated to the canonical { indefinite: true } shape and the victim is
// CLASS 5 (AGENTS.md Duration policy): NO expiration clock, NO sweep marker.
// The queue drains it at NO seam — the Petrified condition survives a new
// initiative roll, a short rest, AND a long rest, and is cleared ONLY by a
// manual GM action (the GM badge/condition remove-effect lanes; a future
// stone-to-flesh cure lane rides the same seam). `rounds: Infinity` clocks
// and the until:'combat' / 'longRest' markers are both RETIRED here — an
// escalation that arms nothing IS the class-5 shape (expirationQueue.js
// SWEEP_CLASS_SEAMS: unmarked entries drain nowhere by construction). The
// Restrained-stage save ladder is untouched: repeat saves still adjudicate
// at turn-END seams exactly as before.
//
// paralyzingBreathService (MA-0248) / beholderEyeRayService petrification
// ladder (MA-0374) shapes — own registered te key so the Silver Dragon and
// Beholder ladders stay inert. Never prose-parsed: arms ONLY on the
// authored structured staged_petrify key.

export const PETRIFYING_BITE_STAGED_TE = 'petrifying_bite_staged';

function lower(value) {
    return String(value ?? '').toLowerCase();
}

function targetOf(te) {
    return Array.isArray(te?.target) ? te.target[0] : te?.target;
}

function findStagedEffect(targetName, campaignName) {
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    return effects.find(te => te.effect === PETRIFYING_BITE_STAGED_TE && targetOf(te) === targetName) || null;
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

function stageEffect(targetName, casterName, saveDc, options) {
    return {
        target: targetName,
        effect: PETRIFYING_BITE_STAGED_TE,
        source: casterName,
        condition: 'restrained',
        stage: 'restrained',
        dc: saveDc,
        saveType: String(options.saveType || 'CON').toUpperCase(),
        duration: 'ladder_until_second_failure',
        label: options.label || 'Petrifying Bite',
        // Class-5 verdict byte (lane B ruling 2026-11-29): the second failure
        // petrifies INDEFINITELY ("until cured") — no hours byte exists.
        indefinite: true,
    };
}

// Second failure: Restrained → Petrified INDEFINITELY ("until cured", the
// textbook duration; lane B ruling 2026-11-29). NO expiration queue entry is
// armed — no clock, no sweep marker (class 5: drained by NO seam, cleared
// only by a manual GM action or a future cure lane). te retired so no further
// repeat saves fire.
// ATOMIC Restrained→Petrified swap (MA-0904): one authoritative
// activeConditions write instead of the MA-0501 remove→apply pair — two
// fire-and-forget setRuntimeValue POSTs to the same key can reach the
// server OUT OF ORDER (live E2E: the stale "[]" landed after
// "[petrified]" and wiped the condition). Same final state, one POST.
function swapRestrainedForPetrified(targetName, campaignName, skipSync) {
    const stored = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => lower(c) !== 'restrained');
    setRuntimeValue(targetName, 'activeConditions', [...filtered, 'petrified'], campaignName, skipSync);
}

function escalateToPetrified({ effects, idx, targetName, casterName, campaignName, skipSync, label }) {
    if (idx >= 0) effects.splice(idx, 1);
    writeTargetEffectsBucket(effects, campaignName, skipSync);
    swapRestrainedForPetrified(targetName, campaignName, skipSync);
    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Petrified',
        reason: `${label} (second failed save)`,
        sourceName: casterName,
        note: 'Second failure — Petrified instead of Restrained. The petrification persists until cured (GM-enforced): no initiative roll, short rest, or long rest ends it — only a manual GM removal (or a stone-to-flesh cure) frees the target.',
    }).catch((e) => { console.error('[cockatricePetrifyService] Error logging petrified condition:', e); });
}

// Failed rider-save grant (NPC inline seam handleNpcSaveDamage + PC prompt
// seam saveProcessing both route here). No staged te → first failure:
// Restrained + ladder armed. Already Restrained-staged → second failure:
// Petrified indefinitely (class 5 — until cured, GM-enforced). Byte-inert
// unless context.stagedPetrify authored.
export async function stagePetrifyingBiteTargets({ campaignName, casterName, targetNames, saveDc, options = {}, skipSync = false }) {
    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const label = options.label || 'Petrifying Bite';
    const staged = [];

    for (const targetName of targetNames) {
        const idx = effects.findIndex(te => te.effect === PETRIFYING_BITE_STAGED_TE && targetOf(te) === targetName);
        const alreadyPetrified = (getRuntimeValue(targetName, 'activeConditions', campaignName) || []).some(c => lower(c) === 'petrified');
        if (alreadyPetrified) continue;
        if (idx >= 0) {
            escalateToPetrified({ effects, idx, targetName, casterName, campaignName, skipSync, label });
            staged.push(targetName);
            continue;
        }
        applyCondition(targetName, 'restrained', campaignName, skipSync);
        effects.push(stageEffect(targetName, casterName, saveDc, options));
        staged.push(targetName);
        addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: targetName,
            condition: 'Restrained',
            reason: `${label} (failed save)`,
            sourceName: casterName,
            note: 'First failure — Restrained; repeats the CON save at the end of its next turn, ending the effect on itself on a success; a second failure Petrifies it — the petrification persists until cured (GM-enforced).',
        }).catch((e) => { console.error('[cockatricePetrifyService] Error logging restrained condition:', e); });
    }

    writeTargetEffectsBucket(effects, campaignName, skipSync);
    return staged;
}

// Player repeats via queued save prompt; NPCs auto-roll inline
// (paralyzingBreathService.resolveRepeatSave shape).
async function resolveRepeatSave({ csCreature, targetName, casterName, saveDc, campaignName, label }) {
    if (csCreature?.type !== 'player') {
        const saveBonus = csCreature?.saveBonuses?.con ?? 0;
        const roll = Math.floor(Math.random() * 20) + 1;
        return { roll, saveBonus, success: (roll + saveBonus) >= saveDc };
    }

    const { promptId, promise } = createSaveListener(campaignName, {
        targetName,
        saveType: 'CON',
        saveDc,
        dcSuccess: 'none',
        sourceName: casterName,
        condition: `${label} (repeat save)`,
    });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: label,
        description: `${targetName} repeats its Constitution save (DC ${saveDc}) at the end of its turn.`,
        promptId,
    }).catch((e) => { console.error('[cockatricePetrifyService] Error logging repeat save:', e); });

    const saveResult = await promise;
    return { roll: saveResult.roll ?? 0, saveBonus: saveResult.saveBonus ?? 0, success: saveResult.success };
}

// Turn-END consumer (navigationHandlers.applyOutgoingTurnEndPasses seam —
// beside applyParalyzingBreathTurnEnd). Only the Restrained stage repeats the
// save ("repeats the save at the end of its next turn if it is still
// Restrained"); success sheds Restrained + retires the ladder, a failure is
// the second failure → Petrified indefinitely (class 5 — the textbook
// "until cured": NO clock armed, NO sweep marker; no initiative roll, short
// rest, or long rest ends it — manual GM removal only; the ladder itself
// still adjudicates only at turn seams, never wall-clock). Petrified stage
// never repeats.
export async function applyPetrifyingBiteTurnEnd(campaignName, targetName, options = {}) {
    const stagedEffect = findStagedEffect(targetName, campaignName);
    if (!stagedEffect || stagedEffect.stage !== 'restrained') {
        return { handled: false };
    }

    const skipSync = options.skipSync === true;
    // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 11` was a
    // FABRICATION on this MULTI-monster lane — the staged_petrify rows author
    // per-monster statblock DCs (Cockatrice 11 / Cockatrice Regent 14 / Gorgon
    // 15); the suite's own MA-0904 pin states dc/label/source are CARRIED BY
    // THE TE, never hardcoded to the Cockatrice defaults. A dc-less te is a
    // data hole: REFUSE the repeat save, zero writes, loud log — the GM must
    // stamp the te's dc.
    const saveDc = stagedEffect.dc;
    if (saveDc == null) {
        console.error(`[cockatricePetrifyService] ${PETRIFYING_BITE_STAGED_TE} te on ${targetName} carries NO dc — refusing its repeat save: no fabricated save DC (the retired ?? 11 was wrong for the Cockatrice Regent's 14 and the Gorgon's 15; the GM must stamp the te's dc)`);
        return { handled: false };
    }
    const casterName = stagedEffect.source;
    const label = stagedEffect.label || 'Petrifying Bite';
    const cs = getCombatSummary(campaignName);
    const csCreature = cs?.creatures?.find(c => c.name === targetName);

    const { roll, saveBonus, success } = await resolveRepeatSave({ csCreature, targetName, casterName, saveDc, campaignName, label });
    const total = roll + saveBonus;

    const effects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const idx = effects.findIndex(te => te.effect === PETRIFYING_BITE_STAGED_TE && targetOf(te) === targetName);

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-petrifying-repeat',
        targetName,
        saveDc,
        saveType: 'CON',
        success,
        roll,
        total,
        saveBonus,
        description: success
            ? `${targetName} succeeded on its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — ${label} ends.`
            : `${targetName} failed its repeat Constitution save (DC ${saveDc}, rolled ${roll} + ${saveBonus} = ${total}) — becomes Petrified (persists until cured, GM-enforced).`,
    }).catch((e) => { console.error('[cockatricePetrifyService] Error logging repeat save result:', e); });

    if (success) {
        if (idx >= 0) effects.splice(idx, 1);
        writeTargetEffectsBucket(effects, campaignName, skipSync);
        removeCondition(targetName, 'restrained', campaignName, skipSync);
        addEntry(campaignName, {
            type: 'condition',
            action: 'removed',
            characterName: targetName,
            condition: 'Restrained',
            reason: `${label} ends (repeat save succeeded)`,
            sourceName: casterName,
        }).catch((e) => { console.error('[cockatricePetrifyService] Error logging condition removal:', e); });
        return { handled: true, success: true, roll, total };
    }

    escalateToPetrified({ effects, idx, targetName, casterName, campaignName, skipSync, label });
    return { handled: true, success: false, roll, total };
}
