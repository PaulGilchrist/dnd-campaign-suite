import { buildSaveDc, createSaveListener, createAutoResolvedSave } from '../../common/savePrompt.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { getRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { storeSpellLastAttack, addTargetResult } from '../../common/damageRollback.js';
import { rollSaveForCreature } from '../../../rules/combat/applyDamage.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { consumeArmedRestoreBalance } from '../../../combat/restoreBalanceState.js';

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

// Restore Balance (CLA-295, owner ruling 6.1 2026-12-21 — #911 observation;
// mirrors fixpass#907's landed compulsionHandler shape): NPC targets
// auto-resolve at cast time — this lane rolls the d20 itself
// (rollNpcImprisonmentSave), so an armed holder within 60 ft who can see the
// roller cancels the save's Advantage/Disadvantage to a single normal d20,
// mirroring the #777 save lanes and the #907/B4-2 dominate/crown twins. The
// consult gates on EITHER flag the roll actually carries and consumption
// clears BOTH (all-or-nothing — no partial effects; either flag means the
// roll IS affected). A plain save is never consulted (the reaction stays
// armed). The PLAYER branch routes through the extended SavePromptModal,
// which carries its own consume — never consulted here. The consume owns
// the campaign-log row (restoreBalanceState.js addEntry); this lane stamps
// NO second row. Hoisted sibling to keep handle under the complexity
// ceiling (the compulsionHandler BATCH-2 extraction idiom — same shape).
async function maybeCancelSaveForcedMode({ isNpcTarget, campaignName, combatSummary, rollerName, rollName, saveAdvantage, saveDisadvantage }) {
    if (!isNpcTarget || (!saveAdvantage && !saveDisadvantage)) return { saveAdvantage, saveDisadvantage };
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, rollName, 'save');
    return cancelledBy ? { saveAdvantage: false, saveDisadvantage: false } : { saveAdvantage, saveDisadvantage };
}

// CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape) + owner
// ruling 6.1 (2026-12-21, #911 observation): the CAST-TIME mode flags,
// derived ONCE — the Heightened disadvantage plus the spell's own advantage
// lane (no producer stamps advantage on this spell; the derivation mirrors
// the #907 twins so the consult gate sees the same two-flag shape). Hoisted
// sibling to keep handle under the complexity ceiling (the compulsionHandler
// BATCH-2 extraction idiom — same shape).
function deriveCastSaveModeFlags(action, auto) {
    return {
        saveAdvantage: auto.advantage || false,
        saveDisadvantage: !!action.metaCtx?.metamagicHeighten,
    };
}

// CLA-219 (#23 Heightened forwarding, fixpass#907's landed shape): BOTH
// effective flags ride the NPC dice — rollSaveForCreature's 4th positional
// is the disadvantage, the 5th the advantage — like every other spell's
// save lane. Ruling 6.1 (#959): the flags are the EFFECTIVE ones (post-
// Restore-Balance consult), never the raw cast-time pair.
function rollNpcImprisonmentSave(targetCreature, dc, saveAdvantage, saveDisadvantage) {
    return rollSaveForCreature(targetCreature, 'WIS', dc, saveDisadvantage, saveAdvantage);
}

// No-fallback law (B5-13 / charter Class A — fixpass#1205 S133): the prison
// type is the spell's AUTHORED mode. Census (both editions): the 2024 disk row
// authors automation.options ['Burial', 'Chaining', 'Hedged Prison',
// 'Minimus Containment', 'Slumber'] and the sole producer
// (imprisonmentService.js) hard-codes the SAME list — options[0] 'Burial' IS
// the stamped face; Slumber is only the 5th of 5 options, never the authored
// default. The retired `|| 'Slumber'` tail FABRICATED Slumber into the te row,
// both log rows and the popup whenever the envelope lost its options. Returns
// the authored options[0] or NULL (the caller refuses loudly — never a
// default). Hoisted sibling to keep handle under the complexity ceiling (the
// compulsionHandler BATCH-2 extraction idiom — same shape as the three above).
function resolveAuthoredPrisonType(auto) {
    const prisonType = Array.isArray(auto.options) ? auto.options[0] : undefined;
    if (typeof prisonType !== 'string' || prisonType.trim() === '') return null;
    return prisonType;
}

async function applyImprisonmentEffect({ action, casterName, targetName, dc, saveResult, campaignName, prisonType }) {
    // Failed save: apply imprisonment target effect (badge). prisonType: the
    // validate-first-proven AUTHORED face from handle()'s guard (fixpass#1205
    // S133 — the `|| 'Slumber'` fabrication tail is retired; the face is
    // derived ONCE at the top of handle() and threaded in, single source).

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

    // Validate-first refusal (fixpass#1205 S133 — the hoisted sibling's
    // comment carries the census): an envelope with no authored prison type
    // refuses LOUDLY before any work — console.error + full-string popup,
    // ZERO writes/logs/saves, BEFORE the save prompt (the
    // openHandTechniqueHandler #1166 S100[e] shape).
    const prisonType = resolveAuthoredPrisonType(auto);
    if (prisonType === null) {
        console.error('[imprisonment] Refusing — automation options carry no authored prison type (never fabricate):', auto.options);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: `${action.name} refused: the automation options carry no authored prison type. Nothing applied.`,
            },
        };
    }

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

    // CLA-219 + ruling 6.1: derive the CAST-TIME mode flags ONCE via the
    // hoisted helper (the compulsionHandler BATCH-2 extraction idiom); they
    // feed the Restore Balance consult below — the EFFECTIVE flags ride BOTH
    // legs: the NPC dice (rollNpcImprisonmentSave → rollSaveForCreature's
    // advantage/disadvantage positionals) and the honest saveConfig row
    // (the prompt leg).
    const { saveAdvantage: castSaveAdvantage, saveDisadvantage: castSaveDisadvantage } = deriveCastSaveModeFlags(action, auto);

    // Restore Balance (CLA-295, owner ruling 6.1): the armed flag is consumed
    // here — saving throws ARE d20 rolls, so the reaction answers them like
    // the attack lane. The consult gates on EITHER flag the roll actually
    // carries and consumption clears BOTH (all-or-nothing — the #777/charm-
    // lane doctrine). A plain save is never consulted (the reaction stays
    // armed); the PLAYER branch routes through the extended SavePromptModal,
    // which carries its own consume — never consulted here.
    const { saveAdvantage, saveDisadvantage } = await maybeCancelSaveForcedMode({
        isNpcTarget: isTargetNpc,
        campaignName,
        combatSummary: cs,
        rollerName: targetName,
        rollName: action.name,
        saveAdvantage: castSaveAdvantage,
        saveDisadvantage: castSaveDisadvantage,
    });

    const saveConfig = {
        targetName,
        saveType: 'WIS',
        saveDc: dc,
        dcSuccess: 'none',
        advantage: saveAdvantage,
        disadvantage: saveDisadvantage,
    };

    // NPC target auto-resolves at cast time (Blindness/Deafness isNpc law):
    // a save this handler rolls itself never arms a prompt. #907: BOTH
    // effective flags ride the dice (CLA-219 transport).
    const npcSave = isTargetNpc ? rollNpcImprisonmentSave(targetCreature, dc, saveAdvantage, saveDisadvantage) : null;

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
    return applyImprisonmentEffect({ action, casterName, targetName, dc, saveResult, campaignName, prisonType });
}
