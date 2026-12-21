import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

function getImprisonmentEffects() {
    return (getRuntimeValue('campaign', 'targetEffects') || []).filter(te => te.effect === 'imprisonment');
}

// isCreatureTrappedInImprisonment: DEAD EXPORT — REMOVED 2026-11-30 (owner
// ruling W7=A, trapped-check retirement sweep). Zero non-test callers
// repo-wide and unused inside this module (isImprisonmentBlocked below reads
// getImprisonmentEffects() directly; handle never called it). Last of the
// trapped-twin dead set (banishment/forcecage/maze/imprisonment); its test
// describes were retired at the #1927-era flag, the export follows here.

/**
 * True when an attack/effect between attacker and target must be blocked by
 * an Imprisonment barrier. Allowed only when both are imprisoned by the same caster.
 */
export function isImprisonmentBlocked(attackerName, targetName, _campaignName) {
    if (!attackerName || !targetName) return false;
    const imprisonmentEffects = getImprisonmentEffects();
    if (imprisonmentEffects.length === 0) return false;

    const attackerTrapped = imprisonmentEffects.some(te => te.target === attackerName);
    const targetTrapped = imprisonmentEffects.some(te => te.target === targetName);

    if (!attackerTrapped && !targetTrapped) return false;
    if (attackerTrapped && targetTrapped) {
        const attackerSources = imprisonmentEffects
            .filter(te => te.target === attackerName)
            .map(te => te.source);
        return !imprisonmentEffects.some(te => te.target === targetName && attackerSources.includes(te.source));
    }
    return true;
}

// CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape): the
// Heightened disadvantage transports to the NPC dice — rollSaveForCreature's
// 4th positional is the disadvantage — like every other spell's save lane.
// This lane has NO Restore Balance consume seam (it never consulted one —
// no advantage lane exists here either), so the flag is the raw cast-time
// flag on both the dice and the honest saveConfig.
function rollNpcImprisonmentSave(targetCreature, dc, saveDisadvantage) {
    return rollSaveForCreature(targetCreature, 'WIS', dc, saveDisadvantage, false);
}

async function applyImprisonmentEffect({ action, auto, casterName, targetName, dc, saveResult, campaignName }) {
    // Failed save: apply imprisonment target effect (badge)
    const prisonType = auto.options?.[0] || 'Slumber';

    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const otherEffects = targetEffects.filter(
        te => !(te.target === targetName && te.effect === 'imprisonment' && te.source === casterName)
    );
    writeTargetEffectsBucket([...otherEffects, {
        effect: 'imprisonment',
        target: targetName,
        source: casterName,
        prisonType,
        duration: 'Until dispelled',
    }], campaignName);

    await addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: saveResult.roll ?? 0,
        total: saveResult.total ?? 0,
        conditions: [],
        appliedDamage: 0,
    });

    // FACET 2 (owner ruling D2=B 2026-11-29, cockatrice doctrine): Imprisonment
    // is authored 'Until dispelled' on BOTH ruleset disk rows (5e/2024
    // spells.json — INDeterminate, ladder CLASS 5: cleared ONLY by a manual GM
    // action, at no sweep seam). Class 5 = NO QUEUE ENTRY BY CONSTRUCTION: the
    // former marker-less addExpiration here was inert residue — a pending-
    // expirations row that no seam could ever drain. DELETED.
    // GM-RELEASE PROOF (the ONLY ender): the application writes exactly ONE
    // piece of state — the te row `{effect:'imprisonment', target, source,
    // prisonType, duration:'Until dispelled'}` above (no conditions are applied
    // — the addTargetResult below is a bookkeeping record, not state). Its one
    // surviving consumer, isImprisonmentBlocked, reads ONLY that te
    // row, so the GM badge-✕ release (ConditionEffect
    // Badges.jsx :477-478 removeAction 'target_effect' → removeTargetEffect
    // strips the matching te) FULLY reverses the imprisonment. (The former
    // second consumer, isCreatureTrappedInImprisonment, was a dead export —
    // removed 2026-11-30 per owner ruling W7=A.)

    addEntry(campaignName, {
        type: 'save_result',
        characterName: casterName,
        rollType: 'save-imprisonment',
        targetName,
        saveDc: dc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against ${action.name} and is imprisoned (${prisonType}).`,
    }).catch((e) => { console.error("[imprisonment] Error:", e); });

    addEntry(campaignName, {
        type: 'condition',
        action: 'applied',
        characterName: targetName,
        condition: 'Imprisoned',
        reason: action.name,
        note: `${targetName} is imprisoned (${prisonType}) by ${action.name}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[imprisonment] Error:", e); });

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `${targetName} failed WIS save and is imprisoned (${prisonType}).`,
        },
    };
}

export async function handle(action, playerStats, campaignName, _mapName) {
    const auto = action.automation || {};
    const dc = buildSaveDc(auto, playerStats);

    const cs = await getCombatContext(campaignName);
    if (!cs?.creatures || cs.creatures.length === 0) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `No creatures in combat. ${action.name} has no effect.`,
            },
        };
    }

    const casterName = playerStats.name;

    // Resolve the caster's current combat target (no modal — single target)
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

    const targetCreature = cs.creatures.find(c => c.name === targetName);
    if (!targetCreature) {
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `Target "${targetName}" not found in combat. ${action.name} has no effect.`,
            },
        };
    }

    const isTargetNpc = targetCreature.type !== 'player';

    storeSpellLastAttack(campaignName, {
        casterName,
        spellName: action.name,
        saveType: 'WIS',
        saveDc: dc,
        attackScope: 'single',
    });

    // CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape): derive
    // the Heightened disadvantage ONCE — it rides BOTH legs: the NPC dice
    // (rollNpcImprisonmentSave → rollSaveForCreature's disadvantage positional)
    // and the honest saveConfig row (the prompt leg).
    const saveDisadvantage = !!action.metaCtx?.metamagicHeighten;

    const saveConfig = {
        targetName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        disadvantage: saveDisadvantage,
    };

    // NPC target auto-resolves at cast time (Blindness/Deafness isNpc law):
    // a save this handler rolls itself never arms a prompt. #907: the
    // Heightened disadvantage rides the dice (CLA-219 transport).
    const npcSave = isTargetNpc ? rollNpcImprisonmentSave(targetCreature, dc, saveDisadvantage) : null;

    const { promptId, promise } = isTargetNpc
        ? createAutoResolvedSave(campaignName, saveConfig, npcSave)
        : createSaveListener(campaignName, saveConfig);

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: action.name,
        description: `${casterName} casts ${action.name} on ${targetName}! ${targetName} must make a WIS save (DC ${dc}) or be imprisoned.`,
        promptId,
    }).catch((e) => { console.error("[imprisonment] Error:", e); });

    const saveResult = await promise;

    if (saveResult.success) {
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
            rollType: 'save-imprisonment',
            targetName,
            saveDc: dc,
            saveType: 'WIS',
            success: true,
            description: `${targetName} succeeded on WIS save against ${action.name}.`,
        }).catch((e) => { console.error("[imprisonment] Error:", e); });

        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${targetName} succeeded on WIS save against ${action.name}.`,
            },
        };
    }

    // Failed save: apply imprisonment target effect (badge)
    return applyImprisonmentEffect({ action, auto, casterName, targetName, dc, saveResult, campaignName });
}
