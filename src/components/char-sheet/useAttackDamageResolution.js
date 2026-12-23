import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
// #38 (owner-ordered W-BUILDS resume-wiring — the B4-8 FACET-1 deferred resume
// family): the tacticalMaster confirm lane's two service deps — the Topple CON
// save listener + the mastery-effect applier. The hook-lane twins
// (useCharActionsCleave.handleTacticalMasterConfirm / applyToppleMastery)
// import the same two; both are service leaves (CharActions.jsx:34/:51 already
// imports them alongside this seam's graph — cycle-safe).
import { createSaveListener } from '../../services/automation/common/savePrompt.js';
import { applyMasteryEffect } from '../../services/automation/handlers/combat/weaponMasteryHandler.js';
import { applyElementalStrikesSave } from '../../services/automation/handlers/combat/elementalStrikesHandler.js';
import { getEmpoweredEvocationFeatures, getEmpoweredEvocationIntModifier } from '../../services/rules/spells/postCastRiderService.js';
import { executeAttackRiderManeuver as executeAttackRiderManeuverService, applyManeuveringAllyGrant } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';
// W10(a) spend-on-confirm gate (owner ruling 2026-12-20 B4-4b — the B4-4
// shape extended to the host-opened Maneuvering Attack ally picker): the
// picker's confirm leg is the ONE spend leg — the open leg rolls the die and
// spends nothing. Direct import (not the barrel): the gate is an export of
// the executor file; the barrel re-export layer stays untouched (the
// useCharActionsModalHandlers.js idiom).
import { spendSuperiorityDieOnConfirm } from '../../services/automation/handlers/class-fighter-rogue/executeActionManeuvers.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { buildPipelineForAction } from '../../services/combat/steps/index.js';
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'
// #763 follow-on (2, owner ruling 2026-12-19 Q3 — Precision Attack): the
// mode-selected d20 face the popup displays and recomputes (a react-only
// leaf — static-safe). The persisted-record helper (follow-on 1) is a static
// import of its OWN useRuntimeState-only leaf (persistConvertedAttackHit.js —
// extracted from CharSheet.handlers.js, 2026-12-22 INEFFECTIVE_DYNAMIC_IMPORT
// cleanup): the #788 module-graph fence holds (CharSheet.handlers.js's heavy
// damage/heal graph stays out of this module's static graph — the partially-
// mocked *.test.js files never meet the registry through this lane) and the
// seam's former dynamic import — which never split a chunk anyway — is gone.
import { computeFinalRoll } from './DiceRollResult.computed.js';
import { persistConvertedAttackHit } from './persistConvertedAttackHit.js';
// B4-8 (owner ruling 2026-12-20 — standalone-pause-subclass-census): the
// synthesis-family pause continuations (divineFury / damageTypeChoice) compose
// the rolled bonus onto the base formula and land it through the seam's own
// proceedWithDamage — the standalone twin of the hook lane's pendingDamage
// handlers (useModalHandlers.js handleDivineFuryDamageType /
// handleGenericDamageTypeChoice / handleDamageTypeModifierChoice /
// handleEnhancedUnarmedChoice). Same imports the hook twin already carries from
// this directory (cycle-safe — useModalHandlers.js proves the graph).
import { rollExpression, rollExpressionDoubled } from '../../services/dice/diceRoller.js';
import { markCritDoubledGroups } from '../../services/combat/critFormulaStamp.js';
import { resolveDiceExpression } from '../../services/combat/automation/automationExpressions.js';
import { getCurrentCombatRound } from '../../services/encounters/combatData.js';

function pipelineCtxValue(pipelineCtx, pendingCtxOverrides, key) {
    return pipelineCtx?.[key] || pendingCtxOverrides?.[key] || null;
}

// fixpass#300 (#22): dynamic-heal token transport field for the minimalCtx
// builders (standalone + hook twins). Hoisted spread helper (the
// buildPopupData-cap precedent): keeps both builders under the complexity cap
// while shipping the ONE canonical token shape. null = byte-inert no-heal row.
function dynamicHealTokenField(overrides) {
    return { dynamicHealToken: overrides?.dynamicHealToken || null };
}

// Merge the freshly-built damage-phase ctx with pending overrides and the
// triggering pipeline ctx, preferring pipeline values then pending overrides.
function mergeDamagePipelineCtx(ctx, pendingCtxOverrides, pipelineCtx) {
    return {
        ...ctx,
        ...pendingCtxOverrides,
        autoDamageSecondaryFormula: pipelineCtxValue(pipelineCtx, pendingCtxOverrides, 'autoDamageSecondaryFormula'),
        autoDamageSecondaryName: pipelineCtxValue(pipelineCtx, pendingCtxOverrides, 'autoDamageSecondaryName'),
        autoDamageSecondaryDamageType: pipelineCtxValue(pipelineCtx, pendingCtxOverrides, 'autoDamageSecondaryDamageType'),
        // ?? not || on the saveDc leg ONLY (fixpass#655 FACE 3 — the THIRD
        // transport face in the file, the #647 family): an authored numeric
        // saveDc: 0 rides from EITHER merge leg (pipelineCtx, or the pending
        // overrides — buildNormalizedCtx passes it raw); the generic || helper
        // collapsed it (0 is falsy). The landed minimalCtx twins (fixpass#647)
        // carry the same ?? null shape; the sibling legs stay on the helper —
        // matching the twins' adjudicated per-field shapes (strings → || null).
        saveDc: pipelineCtx?.saveDc ?? pendingCtxOverrides?.saveDc ?? null,
        saveType: pipelineCtxValue(pipelineCtx, pendingCtxOverrides, 'saveType'),
        dcSuccess: pipelineCtxValue(pipelineCtx, pendingCtxOverrides, 'dcSuccess'),
        tavernBrawlerRerolls: pipelineCtxValue(pipelineCtx, null, 'tavernBrawlerRerolls'),
    };
}

// ============================================================================
// B4-8 (owner ruling 2026-12-20 — standalone-pause-subclass-census): the
// SYNTHESIS-family pause continuations. These two pause subclasses (divineFury /
// damageTypeChoice) do NOT resume the pipeline — the hook lane resolves them
// through the pendingDamage lane (useModalHandlers.js): the rolled bonus is
// composed onto the base formula and landed with proceedWithDamage, and the
// paused chain is abandoned (the bonus step already rolled; resuming would
// double-apply or skip it). The standalone seam carries the SAME continuation
// as wired faces on the modal payload (the #869 mechanic — the faces close the
// modal and land the damage through the seam's own proceedWithDamage closure),
// byte-mirroring the hook twins' latch stamps + composition. Reachability proof
// (B4-8 facet-1 trace): both pauses fire ONLY on the CharReactions opportunity-
// attack lane — automationBonuses/weaponHitBonuses/damageTypeModifiers run
// pre-proceedToDamage, so an unwired pause stranded the ENTIRE OA damage.
// ============================================================================

// divineFury — the hook twin is useModalHandlers.handleDivineFuryDamageType /
// handleDivineFurySkip (the latch is the canonical { round, activeCreature }
// record; skip burns nothing and lands the base formula). Producer:
// attackRollBonuses.js applyDivineFuryBonuses (Path of the Zealot lv3+).
function buildDivineFuryPayload(paused, { playerStats, campaignName, setModalState, proceedWithDamage }) {
    const { attack, formula, total, rolls, modifier, bonusExpr, bonusTotal, bonusRolls } = paused;
    const close = () => setModalState({ divineFuryChoice: null });
    return {
        ...paused._modalProps,
        onChoose: (chosenType) => {
            setRuntimeValue(playerStats.name, '_divineFuryUsedRound', { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
            close();
            proceedWithDamage({ attack, formula: `${formula} + ${bonusExpr} [${chosenType.toLowerCase()}]`, total: total + bonusTotal, rolls: [...rolls, ...bonusRolls], modifier });
        },
        onSkip: () => {
            close();
            proceedWithDamage({ attack, formula, total, rolls, modifier });
        },
    };
}

// damageTypeChoice — three producer faces, routed by the pause-snapshot key the
// hook lane's InlineChoiceModals branches on (pendingDamage._attackRider /
// ._damageTypeModifier / generic):
//   - unarmed rider (Unarmed Fighting feat): token-resolved + crit-doubled +
//     REPLACEMENT composition (W6(a)) — mirror handleEnhancedUnarmedChoice.
//   - damage-type modifier (Monk lv6 Empowered Strikes): bracket rewrite +
//     record latch — mirror handleDamageTypeModifierChoice.
//   - generic weapon-hit bonus (Blessed/Elemental Strikes): bonusExpr append +
//     canonical { round, activeCreature } record stamp (B5-1 convergence 2026-12-20 —
//     formerly bare) — mirror handleGenericDamageTypeChoice.
// Skip faces mirror the hook twins exactly (generic skip stamps nothing; the
// modifier + rider skips stamp the record latch).

// fixpass#1159 (S87 cleave/option-modal token family — #1148's 6a/6b ruling
// shape composed for this lane's option-label face; the step/hook twins are
// resolveUnarmedRiderOption in attackRollPostDamage.js and
// handleEnhancedUnarmedChoice in useModalHandlers.js — same gate, same legs).
// The retired `|| 'same_as_weapon'` tail FABRICATED the declaration token as
// the rider formula's type label whenever the option omitted damageType. A
// token is a DECLARATION, never a default. Census: the ONLY disk row reaching
// this lane (2024/feats.json 'Unarmed Fighting' → Enhanced Unarmed Strike)
// authors an EXPLICIT type on both options ('Bludgeoning'), so the absent face
// is corrupt-only and the DECLARED-token face is hand-built-runtime-only. When
// declared, the token resolves through #1148's TWO AUTHORED legs — the rider's
// OWN name as authored (the builder's `name: feature.name` stamp) else the
// attack row's OWN damageType, lowercased — and NEITHER leg authored (or
// absent/empty/non-string) is null = the caller's loud zero-contribution
// refusal (this lane's base() fall-through lands the original payload with the
// record latch UNTOUCHED — #1148 doctrine: re-armable). Explicit types ride
// VERBATIM (byte-identical to the old interpolation — the disk 'Bludgeoning'
// Title-case face is unchanged; no case normalization is added).
function unarmedOptionDamageLabel(opt, rider, attack) {
    const authored = opt.damageType;
    if (typeof authored !== 'string' || authored.trim() === '') return null;
    if (authored === 'same_as_weapon') {
        if (typeof rider?.name === 'string' && rider.name.trim() !== '') return rider.name;
        const attackType = attack?.damageType;
        return typeof attackType === 'string' && attackType.trim() !== '' ? attackType.toLowerCase() : null;
    }
    return authored;
}

function buildDamageTypeChoicePayload(paused, { playerStats, campaignName, setModalState, proceedWithDamage }) {
    const { attack, formula, total, rolls, modifier, bonusExpr, bonusTotal, bonusRolls, _weaponHitOnceKey, _damageTypeModifier, _attackRider, _elementalStrikes, isCrit } = paused;
    const close = () => setModalState({ damageTypeChoice: null });
    const recordStamp = (key) => setRuntimeValue(playerStats.name, key, { round: getCurrentCombatRound(campaignName), activeCreature: playerStats.name }, campaignName);
    const base = () => { close(); proceedWithDamage({ attack, formula, total, rolls, modifier }); };

    const onChoose = (chosen) => {
        if (_attackRider) {
            const chosenOption = _attackRider.options.find(o => o.name === chosen);
            if (chosenOption && chosenOption.effect === 'damage_bonus') {
                // fixpass#1159: validate-first label gate (#1148's ordering —
                // BEFORE the roll): an unresolvable type label refuses the rider's
                // contribution and falls through to base() (the expression-refusal
                // path below does the same) — the record latch stays UNTOUCHED
                // (#1148 doctrine: re-armable).
                const label = unarmedOptionDamageLabel(chosenOption, _attackRider, attack);
                if (label === null) {
                    console.error(`[standalonePause] unarmed rider option "${chosenOption.name}" carries no resolvable damage-type label (damageType absent/empty/non-string, or same_as_weapon with no rider name and no attack-row damageType) — zero contribution, latch untouched`);
                } else {
                    const resolved = resolveDiceExpression(chosenOption.damageExpression, playerStats);
                    const riderResult = isCrit ? rollExpressionDoubled(resolved) : rollExpression(resolved);
                    if (riderResult) {
                        const newFormula = `${isCrit ? markCritDoubledGroups(resolved) : resolved} [${label}]`;
                        recordStamp(`_${_attackRider.name.replace(/\s+/g, '_')}_usedRound`);
                        close();
                        proceedWithDamage({ attack, formula: newFormula, total: riderResult.total, rolls: [...riderResult.rolls], modifier });
                        return;
                    }
                    console.error(`[standalonePause] Unresolvable unarmed rider damage expression "${chosenOption.damageExpression}" (resolved: "${resolved}")`);
                }
            }
        } else if (_damageTypeModifier) {
            attack.damageType = chosen.toLowerCase();
            recordStamp(`_${_damageTypeModifier.name.replace(/\s+/g, '_')}_usedRound`);
            close();
            proceedWithDamage({ attack, formula: formula.replace(/\[[^\]]+\]/, `[${chosen.toLowerCase()}]`), total, rolls, modifier });
            return;
        } else if (_elementalStrikes) {
            // B3 (fixpass#1137) — Elemental Strikes (standalone twin of the hook lane's
            // handleElementalStrikesChoice): swap the type — NO once-per-turn latch (the
            // book grants the choice on EVERY Unarmed Strike hit) — land the typed damage,
            // then force the shared save-or-move leg.
            attack.damageType = chosen.toLowerCase();
            close();
            proceedWithDamage({ attack, formula: formula.replace(/\[[^\]]+\]/, `[${chosen.toLowerCase()}]`), total, rolls, modifier });
            applyElementalStrikesSave({
                targetName: _elementalStrikes.targetName,
                saveType: _elementalStrikes.saveType,
                saveDc: _elementalStrikes.saveDc,
                playerName: playerStats.name,
                featureName: _elementalStrikes.featureName,
                campaignName,
            }).catch((e) => { console.error('[standalonePause] elementalStrikesSave error:', e); });
            return;
        } else {
            if (_weaponHitOnceKey) {
                // B5-1 convergence (2026-12-20): the canonical { round, activeCreature }
                // record via the recordStamp helper the sibling faces above already use
                // (the hook twin useModalHandlers.handleGenericDamageTypeChoice converged
                // in the same change). The former BARE stamp resolved NaN against the
                // record-only reader (attackRollBonuses weaponHitBonusSpent) and FAILED
                // CLOSED — the weapon-hit bonus was refused for the rest of combat after
                // the first modal confirm.
                recordStamp(_weaponHitOnceKey);
            }
            close();
            proceedWithDamage({ attack, formula: `${formula} + ${bonusExpr} [${chosen.toLowerCase()}]`, total: total + bonusTotal, rolls: [...rolls, ...bonusRolls], modifier });
            return;
        }
        base();
    };

    const onSkip = () => {
        if (_attackRider) recordStamp(`_${_attackRider.name.replace(/\s+/g, '_')}_usedRound`);
        else if (_damageTypeModifier) recordStamp(`_${_damageTypeModifier.name.replace(/\s+/g, '_')}_usedRound`);
        base();
    };

    return { ...paused._modalProps, onChoose, onSkip };
}

// ============================================================================
// #38 (owner-ordered W-BUILDS resume-wiring — the B4-8 FACET-1 DEFERRED resume
// family): the tacticalMaster / shieldBash pause subclasses. Unlike the
// synthesis family above, these fire POST-proceedToDamage (the tacticalMaster
// step subscribes 'cleave:done', shieldBashRider subscribes 'damage:applied' —
// attackRollPostDamage.js), so the hit's damage has ALREADY landed at the
// pause — what an unwired pause strands is the DOWNSTREAM chain (the mastery
// rider / push-prone chooser never opens; toppleMastery + the post-bash steps
// never run). The hook-lane twins wire them as: CharActions
// PendingActionModalsHost (TacticalMasterModal onConfirm/onClose →
// handleTacticalMasterConfirm/handleTacticalMasterDismiss +
// resumeAttackPipeline) and CharActionModals (ShieldBashChoiceModal onClose →
// clear + refresh events + resumeAttackPipeline). The standalone seam carries
// the SAME wiring as wired faces on the modal payload (the #869 mechanic):
// the lane host spreads the config and the wired legs close the modal and
// resume the paused chain through the per-call resumeAttackPipeline.
//
// Reachability (the B4-8 facet-1 census + the #38 re-trace at current bytes):
// - tacticalMaster: the CharReactions weapon OA (buildOpportunityAttackRollOptions
//   forwards the weapon-row name) + the CharSpecialActions Riposte
//   (useCombatSuperiorityModal dispatchAttackRollResult — the roll name IS the
//   weapon-row name; lastAttack.attackName stamps that name). The step has no
//   OA gate and collectWeaponMastery matches the weapon-row name.
// - shieldBash: the CharSpells melee spell casts (isShieldBashAttackValid reads
//   lastAttack.weaponType — a non-ranged damageType resolves to 'melee' via
//   attackPostProcessing resolveWeaponType; no OA marker on this lane) + the
//   CharReactions Reactive-Spell face (noSavePath buildNoSaveAttackContext
//   stamps NO isOpportunityAttack — a Shield Master + shield casting a no-save
//   melee cantrip as a reaction reaches the step; the census assigned only
//   CharSpells, the #38 trace added this face and its ReactionModals host).
// ============================================================================

// tacticalMaster confirm lane — the mirror of useCharActionsCleave's
// handleTacticalMasterConfirm (the hook-lane confirm): same log copy, same
// ordering (the host closes the modal first), same lastAttack-target read,
// same WM-003 F3 result return (the modal's refusal-payload face). The ONE
// deliberate divergence: the pending payload arrives as an argument (the
// pause's _modalProps) instead of a campaign.tacticalMasterPending synced-key
// read — the standalone lane never writes that key, and reading it here would
// couple the CharActions host that subscribes the SAME key (a double-modal +
// wrong-pipeline-resume hazard: CharActions' resumeAttackPipeline drives its
// own resumeRef, never this pause's stash).
async function applyTacticalMasterChoice({ pending, chosenMastery, playerStats, campaignName }) {
    const oldMastery = pending.baseMastery;
    const attackName = pending.attackName;
    const targetName = pending.targetName;
    const featureName = pending.featureName || 'Tactical Master';
    const isReplaceMode = featureName === 'Tactical Master';
    if (!chosenMastery) return;
    if (targetName) {
        const description = isReplaceMode
            ? `${playerStats.name} used Tactical Master on ${attackName} against ${targetName} — changed mastery from ${oldMastery} to ${chosenMastery}`
            : `${playerStats.name} used ${featureName} on ${attackName} against ${targetName} — applied ${chosenMastery} mastery in addition to ${oldMastery || "the weapon's mastery"}`;
        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: featureName,
            description,
            targetName: targetName,
        }).catch((e) => { console.error("[standalonePause:tacticalMaster-log-error]", e); });
    }
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const actualTargetName = lastAttack?.targetName;
    if (!actualTargetName) return;
    if (chosenMastery === 'Topple') {
        await applyToppleConfirmSave({ playerStats, campaignName, attackName, actualTargetName });
        return null;
    }
    return await applyMasteryEffect(chosenMastery, playerStats, campaignName, actualTargetName);
}

// Topple confirm save-lane mirror — duplicates useCharActionsCleave's
// applyToppleMastery + applyToppleProne (the plan's ~35-line mirror). The
// step-lane auto-apply (attackRollPostDamage handleToppleFailure) never runs
// for a choice-grant Topple: the _tacticalMasterPending gate
// (attackRollPostDamage.js:1102) defers it to this modal's confirm lane — so
// a Push pick must not force a Topple save, and a Topple pick saves HERE.
async function applyToppleConfirmSave({ playerStats, campaignName, attackName, actualTargetName }) {
    const weaponAttack = playerStats.attacks?.find(a => a.name === attackName);
    const abilityName = weaponAttack?.abilityName || 'Strength';
    const ability = playerStats.abilities?.find(a => a.name === abilityName);
    const abilityMod = ability?.bonus || 0;
    const prof = playerStats.proficiency || 0;
    const saveDc = 8 + abilityMod + prof;
    const { promise } = createSaveListener(campaignName, {
        targetName: actualTargetName,
        saveType: 'CON',
        saveDc,
    });
    await addEntry(campaignName, {
        type: 'save_result',
        characterName: playerStats.name,
        targetName: actualTargetName,
        saveType: 'CON',
        saveDc,
        description: `Topple: ${actualTargetName} must make a DC ${saveDc} CON save (weapon ${abilityName}) or fall Prone.`,
        success: null,
    }).catch((e) => { console.error("[standalonePause:topple-log-error]", e); });
    const result = await promise;
    if (!result || result.success) return;
    // applyToppleProne twin — the direct activeConditions write (the hook-lane
    // shape; the step-lane addCondition twin is a different lane).
    const storedConditions = getRuntimeValue(actualTargetName, 'activeConditions') || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    if (!conditions.includes('prone')) {
        await setRuntimeValue(actualTargetName, 'activeConditions', [...conditions, 'prone'], campaignName);
    }
    await addEntry(campaignName, {
        type: 'save_result',
        characterName: playerStats.name,
        rollType: 'save-topple',
        targetName: actualTargetName,
        saveDc,
        saveType: 'CON',
        success: false,
        description: `${actualTargetName} failed CON save vs Topple. Gains Prone condition.`,
    }).catch((e) => { console.error("[standalonePause:topple-log-error]", e); });
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Topple',
        description: `${playerStats.name} used Topple on ${actualTargetName} — target failed CON save (DC ${saveDc}, weapon ${abilityName}), fell Prone.`,
        targetName: actualTargetName,
    }).catch((e) => { console.error("[standalonePause:topple-log-error]", e); });
}

// tacticalMaster — the hook twin is CharActions PendingActionModalsHost
// (:204-217): onConfirm = confirm + resume (the result returns for the modal's
// refusal face); onClose = dismiss + resume. The modal component owns the
// committed latch + the applied face; the host only wires close + resume.
function buildTacticalMasterPayload(paused, { playerStats, campaignName, setModalState, resumeAttackPipeline }) {
    const close = () => setModalState({ tacticalMasterPending: null });
    return {
        ...paused._modalProps,
        playerStats,
        campaignName,
        onConfirm: async (chosenMastery) => {
            close();
            const result = await applyTacticalMasterChoice({ pending: paused._modalProps, chosenMastery, playerStats, campaignName });
            await resumeAttackPipeline();
            return result;
        },
        onClose: async () => {
            close();
            await resumeAttackPipeline();
        },
    };
}

// shieldBash — the hook twin is CharActionModals (:207-212): onClose = clear +
// the two refresh events + resumeAttackPipeline. The STR save already resolved
// UPSTREAM inside the step (shieldBash.js races the prompt against the
// save-dismissed event) — the modal is the Push/Prone/Skip chooser, and its
// own applyShieldBashEffect dispatch writes the effect rows (the modal
// component owns that leg; the host only wires close + resume).
function buildShieldBashPayload(paused, { setModalState, resumeAttackPipeline }) {
    const close = () => setModalState({ shieldBashModal: null });
    return {
        ...paused._modalProps,
        onClose: () => {
            close();
            window.dispatchEvent(new CustomEvent('target-effects-updated'));
            window.dispatchEvent(new CustomEvent('combat-summary-updated'));
            return resumeAttackPipeline();
        },
    };
}

/**
 * Standalone resolveAttackDamage for use outside React hooks (the CharSpells /
 * CharReactions / CharSpecialActions autoDamageRoll lanes).
 *
 * #819 follow-on (owner ruling 2026-12-19 BATCH 4 — standalone-lane cantrip
 * picker): this seam now HOSTS the cantrip temp-HP picker pause with the hook
 * lane's #819 shape exactly — a per-call resumeRef seeded with the pipeline
 * stash, ctx.resumeAttackPipeline gated by the SAME resume allow-list
 * (isApprovedResumePause), and the modal setters forwarding to the lane's
 * setModalState. The cantripBonuses picker's wired faces
 * (onTargetSelected/onSkip/onDismiss → ctx.setSecondaryTargetModal(null) +
 * ctx.resumeAttackPipeline()) then close the picker and land the paused
 * cantrip damage through the lane's real modal host (the CharReactions
 * secondaryTargetModal seam). The pre-fix shape — the ignored setModalState
 * dep + the throwaway `{ current: null }` resumeRef — stranded the pause: no
 * picker rendered and proceedWithDamage never ran. Reachability trace
 * (2026-12-19): the pause is reachable ONLY from the CharReactions
 * Reactive-Spell lane (War Caster + lv14 Twilight Cleric Blessed Strikes);
 * CharSpells/CharSpecialActions keep passing a no-op setter because no
 * cantrip attack can reach their pipelines (proof in the backlog item).
 */
export async function resolveAttackDamageStandalone(attack, ctxOverrides, { playerStats, campaignName, setPopupHtml, rollDamage, setModalState }) {
    // #819-shape resume seam (the hook twin: resolveAttackDamage's stash seed +
    // resumeAttackPipeline + applyPauseState's secondaryTarget branch), extended
    // by B4-8 (owner ruling 2026-12-20 — standalone-pause-subclass-census): the
    // routing now carries the SYNTHESIS-family pauses (divineFury /
    // damageTypeChoice) alongside the cantrip picker. #38 (owner-ordered
    // W-BUILDS resume-wiring) completed the family: the RESUME-family pauses
    // (tacticalMaster / shieldBash) now route with the same wired-face mechanic
    // — the B4-8 deferred build (the Topple confirm-lane mirror + the lane
    // hosts) landed in this change, so nothing strands post-damage.
    const resumeRef = { current: null };
    const routePauseState = () => {
        const paused = resumeRef.current;
        if (!paused?._pausedStep) return;
        if (paused._modalType === 'secondaryTarget') {
            setModalState({ secondaryTargetModal: paused._modalProps });
        } else if (paused._modalType === 'divineFury') {
            setModalState({ divineFuryChoice: buildDivineFuryPayload(paused, { playerStats, campaignName, setModalState, proceedWithDamage }) });
        } else if (paused._modalType === 'damageTypeChoice') {
            setModalState({ damageTypeChoice: buildDamageTypeChoicePayload(paused, { playerStats, campaignName, setModalState, proceedWithDamage }) });
        } else if (paused._modalType === 'tacticalMaster') {
            // #38 — the RESUME family: the wired onConfirm/onClose legs close
            // the modal and resume the paused chain (the hook twins: CharActions
            // PendingActionModalsHost + CharActionModals shieldBash).
            setModalState({ tacticalMasterPending: buildTacticalMasterPayload(paused, { playerStats, campaignName, setModalState, resumeAttackPipeline }) });
        } else if (paused._modalType === 'shieldBash') {
            setModalState({ shieldBashModal: buildShieldBashPayload(paused, { setModalState, resumeAttackPipeline }) });
        }
    };
    const resumeAttackPipeline = async () => {
        if (!isApprovedResumePause(resumeRef.current?._pausedStep, resumeRef.current?._modalType)) return;
        const stash = resumeRef.current?.pipelineStash;
        if (!stash) return;
        await stash.pipeline.resume(stash.ctx, resumeRef);
        routePauseState();
    };

    const proceedWithDamage = ({ attack, formula, total, rolls, modifier }) => {
        const o = ctxOverrides;
        const minimalCtx = {
            attackName: attack.name,
            damageType: attack.damageType,
            targetName: o.targetName || null,
            attackerName: o.attackerName || attack.name,
            isAutoCrit: o.isCrit || false,
            doubledRolls: o.doubledRolls || null,
            playerStats: o.playerStats || null,
            autoDamageSecondaryFormula: o.autoDamageSecondaryFormula || null,
            autoDamageSecondaryName: o.autoDamageSecondaryName || null,
            autoDamageSecondaryDamageType: o.autoDamageSecondaryDamageType || null,
            // ?? not ||: an authored numeric saveDc: 0 rides the autoDamage
            // transport (buildNormalizedCtx passes it raw) into the minimalCtx —
            // || collapsed it to null, erasing the 0≠null distinction the
            // lastAttack consumers read with != null (#495/#629 idiom). null
            // stays the honest no-save value. Hook twin :515.
            saveDc: o.saveDc ?? null,
            saveType: o.saveType || null,
            dcSuccess: o.dcSuccess || null,
            metamagicTwinTarget: o.metamagicTwinTarget || null,
            metamagicHeighten: o.metamagicHeighten || false,
            // FT-101: OA marker must reach the plain-damage seam — the
            // handlePlainDamage Sentinel (Halt) gate reads context.isOpportunityAttack.
            isOpportunityAttack: o.isOpportunityAttack || false,
            // fixpass#300 (#22): dynamic-heal token must reach the
            // plain-damage seam too (the standalone lane's whitelist twin).
            ...dynamicHealTokenField(o),
        };
        rollDamage({ name: attack.name, formula: formula, total: total, rolls: rolls, modifier: modifier, context: minimalCtx });
    };

    const ctx = {
        attack,
        playerStats,
        campaignName,
        mapName: null,
        popupHtml: null,
        hit: ctxOverrides.hit ?? true,
        isCrit: ctxOverrides.isCrit ?? false,
        isNatural20: ctxOverrides.isNatural20 ?? false,
        targetName: ctxOverrides.targetName ?? null,
        isBonusActionAttack: ctxOverrides.isBonusActionAttack ?? false,
        formula: null,
        total: 0,
        rolls: [],
        modifier: 0,
        sneakDice: 0,
        effectiveSneakDice: 0,
        isMeleeOrUnarmed: false,
        buildCtxResult: null,
        autoFormulaOverride: null,
        overchannelActive: ctxOverrides.overchannelActive ?? false,
        overchannelUseCount: ctxOverrides.overchannelUseCount ?? 0,
        overchannelSpellLevel: ctxOverrides.overchannelSpellLevel ?? 1,
        autoDamageSaveDc: null,
        empoweredEvocationModifier: ctxOverrides.empoweredEvocationModifier ?? 0,
        setPopupHtml,
        setDamageTypeChoice: (v) => setModalState({ damageTypeChoice: v }),
        setDivineFuryChoice: (v) => setModalState({ divineFuryChoice: v }),
        setAttackRiderModal: (v) => setModalState({ attackRiderModal: v }),
        setAttackRiderManeuverPrompt: (v) => setModalState({ attackRiderManeuverPrompt: v }),
        setSweepingAttackTargetModal: (v) => setModalState({ sweepingAttackTargetModal: v }),
        setSecondaryTargetModal: (v) => setModalState({ secondaryTargetModal: v }),
        // The picker channel rides the pipeline ctx (the hook twin :780): the
        // cantripBonuses wired faces resume the paused chain from inside.
        resumeAttackPipeline,
        buildCtx: null,
        buildCtxSync: null,
        proceedWithDamage,
        rollDamage,
        ...ctxOverrides,
    };

    const pipeline = buildPipelineForAction(attack, playerStats);
    // Stash armed BEFORE the run (the hook twin :793) — the resume closure and
    // the pause routing both read it back off the per-call ref.
    resumeRef.current = { pipelineStash: { pipeline, ctx } };
    await pipeline.run('housekeeping:do', ctx, resumeRef);
    routePauseState();
}

/**
 * Normalize an autoDamage object (from dice roll popup) into an attack-like object
 * + context overrides for the pipeline.
 *
 * @param {object} autoDamage - The autoDamage object from the dice roll popup
 * @param {boolean} isCrit - Whether the attack was a critical hit
 * @param {object} playerStats - The acting character's computed stats
 * @returns {{ attack: object, ctx: object }}
 */
// SP-112: carry spell-attack tokens (school / attackType) through to the pipeline
// attack so weapon-only damage_bonus riders (Divine Strike family) can discriminate
// spells. weaponType stays registry-authoritative (never flipped to spell here).
function buildNormalizedAttack(autoDamage, isUnarmed, weaponAttack) {
  return {
    name: autoDamage.name,
    damage: autoDamage.formula,
    damageType: autoDamage.damageType,
    weaponType: isUnarmed ? 'unarmed' : (weaponAttack?.weaponType || 'weapon'),
    attackType: autoDamage.attackType || weaponAttack?.attackType,
    school: autoDamage.autoDamageSchool || weaponAttack?.school,
    properties: weaponAttack?.properties || [],
    type: autoDamage.attackType || weaponAttack?.type,
    isHordeBreaker: weaponAttack?.isHordeBreaker || false,
  };
}

// Compute Empowered Evocation modifier.
// fix#121 mirror (spell lane damageCalculation.js:105 `empEvocIntMod !== 0`): the RAW
// law (2024/classes.json:13502 / 5e/classes.json:13454 — "add your Intelligence modifier
// to one damage roll of that spell") ADDS the SIGNED modifier; negatives subtract per
// d20 convention. The old `empEvocIntMod > 0` gate floored negative INT to +0 here,
// silently buffing weak-caster damage in this attack-resolution lane (INT 8 → +0, -1).
// The selector getEmpoweredEvocationIntModifier (postCastRiderService.js:251-254)
// returns intAbility?.bonus verbatim — signed. Damage-floor law lives downstream and
// untouched: diceRoller.js:121 sums signed modifier into the total, and applyDamage.js
// :990-999 isUsableRawDamage (fix#143) refuses a negative TOTAL (RAW: damage >= 0) —
// intermediate terms stay signed, only the applied total floors at refusal.
// NO absent-passives guard here (deliberate — fixpass#91 follow-on census, 2026-12-14):
// the #68 face (playerStats WITHOUT automation.passives → getEmpoweredEvocationFeatures
// throws 'Expected array, got undefined', postCastRiderService.js:241-249) is UNREACHABLE
// from this lane: every production caller of normalizeAutoDamage (CharActions.jsx:288,
// CharReactions.jsx:488, CharSpecialActions.jsx:732, CharSpells.jsx:144) receives
// playerStats from CharSheet.jsx:336's rulesFactory.getPlayerStats state, where the
// shared trunk (rules.js:486, both rulesets) unconditionally rebuilds automation via
// collectAutomationFromFeatures — which seeds `passives: []` on every return path
// (automationCollector.js:106-118) — and the factory gate (rulesFactory.js:108-111,
// pinned by rulesFactory.test.js T10) throws 'Expected passives to be an array' before
// stats without the array can escape (CharSheet catches, :347-358, and renders the
// degraded card — the four consumers never render for such a character). The
// `playerStats ?` guard below covers the NULL face only. Same adjudication shape as
// attackPostProcessing.js:455-459: guarantee proven upstream, a local guard is dead code.
function resolveEmpoweredEvocationModifier(autoDamage, playerStats) {
  const hasEmpoweredEvoc = playerStats ? getEmpoweredEvocationFeatures(playerStats).length > 0 : false;
  const empEvocIntMod = (hasEmpoweredEvoc && playerStats) ? getEmpoweredEvocationIntModifier(playerStats) : 0;
  const spellSchool = (autoDamage.autoDamageSchool || '').toLowerCase();
  const shouldApplyEmpoweredEvoc = hasEmpoweredEvoc && spellSchool === 'evocation' && empEvocIntMod !== 0;
  return shouldApplyEmpoweredEvoc ? empEvocIntMod : 0;
}

function buildNormalizedCtx(autoDamage, isCrit, empoweredEvocationModifier) {
  const isCritRoll = isCrit || autoDamage.isAutoCrit || false;
  return {
    attackName: autoDamage.name,
    hit: true,
    isCrit: isCritRoll,
    isAutoCrit: isCritRoll,
    isNatural20: isCrit || false,
    targetName: autoDamage.targetName || null,
    isBonusActionAttack: false,
    overchannelActive: autoDamage.overchannelActive || false,
    overchannelUseCount: autoDamage.overchannelUseCount || 0,
    overchannelSpellLevel: autoDamage.overchannelSpellLevel || 1,
    sneakDice: autoDamage.sneakAttackDice || 0,
    saveDc: autoDamage.saveDc,
    saveType: autoDamage.saveType,
    dcSuccess: autoDamage.dcSuccess,
    autoDamageSource: true,
    empoweredEvocationModifier,
    autoDamageSecondaryFormula: autoDamage.secondaryFormula,
    autoDamageSecondaryName: autoDamage.secondaryName,
    autoDamageSecondaryDamageType: autoDamage.secondaryDamageType,
    attackerName: autoDamage.attackerName,
    isCantrip: autoDamage.isCantrip || false,
    metamagicHeighten: autoDamage.metamagicHeighten || false,
    metamagicTwinTarget: autoDamage.metamagicTwinTarget || null,
    autoDamageSchool: autoDamage.autoDamageSchool || '',
    d20Roll: autoDamage.d20Roll,
    isOpportunityAttack: autoDamage.isOpportunityAttack || false,
    // fixpass#300 (#22): dynamic-heal token passthrough (Vampiric Touch
    // 'half_damage') — the post-damage chokepoint (handlePlainDamage) reads
    // it off the pipeline ctx. Bare passthrough: undefined on every non-heal
    // row (byte-inert; toEqual pins drop undefined keys).
    dynamicHealToken: autoDamage.dynamicHealToken,
  };
}

export function normalizeAutoDamage(autoDamage, isCrit, playerStats) {
  const isUnarmed = autoDamage.name?.includes('Unarmed Strike');
  const weaponAttack = playerStats?.attacks?.find(a => a.name === autoDamage.name);
  const attack = buildNormalizedAttack(autoDamage, isUnarmed, weaponAttack);
  const empoweredEvocationModifier = resolveEmpoweredEvocationModifier(autoDamage, playerStats);
  const ctx = buildNormalizedCtx(autoDamage, isCrit, empoweredEvocationModifier);
    return { attack, ctx };
}

// MN-014 + PP103 (owner ruling 2026-12-17 — REVIVE): the conversion die is
// ONLY the die the executor already rolled + expended — the PP102 die-state
// gate (the applyRiderDieBonusToFormula conjunction idiom: fired popup result,
// not refused, finite die > 0; PP101 census — every fired result stamps a
// finite die ≥ 1, no production false positives). The retired fallback chain
// (rollExpression(dieExpr) → evaluateAutoExpression) was the PP103 fabrication:
// with the registry token 'superiority_die' (2024/maneuvers.json) the roll leg
// is null and evaluateAutoExpression resolves the TOKEN TO THE DIE SIZE
// (automationExpressions.js — superiorityDie), so an unevaluated d8 face (8)
// rode the miss-conversion total + a bogus 'Precision Attack: Added N' ledger
// entry — with AC 24 the fabricated face could flip a standing MISS into a HIT
// and resume the pipeline at zero dice. No future-row defense either: the GATE
// is the contract (the #341 law) — a result without a fired die is refused
// loudly by the caller, never re-rolled.
function precisionMissDieValue(result) {
    if (!(result?.type === 'popup' && !result.refused && Number.isFinite(result.dieValue) && result.dieValue > 0)) return null;
    return Number(result.dieValue);
}

// fixpass#25 face 3 (tri-state copy): no HIT/MISS claim when AC is unknown —
// the honest not-recomputed tail (reactionBonusHandler.js:159 token, the
// attackOutcomeTail shape) replaces the verdict sentence.
function precisionVerdictCopy(newHit) {
    if (newHit === null) return 'The attack outcome could not be recomputed (AC unknown).';
    return newHit ? 'The attack now hits!' : 'The attack still misses.';
}

// #33b (dice-not-AC family — the PP39 `targetAc || 10` fabrication's dice twin):
// the popup-dice gate. `rolls?.[0] ?? 0` / `bonus || 0` FABRICATED a d20 of 0 /
// bonus of 0 on a dice-less popup, then compared the fabricated total against the
// AC — a KNOWN-AC popup claimed a fake verdict (and a possible pipeline RESUME
// into damage), and the ledger printed the invented "(0 + 0 + N)" arithmetic.
// Unreachable from the real popup producers (buildPopupData always stamps numeric
// rolls/bonus), so the no-fallback ending is the loud refusal — null IS the
// refusal signal (the caller logs + preserves the standing outcome). The fix#167
// in-file Number.isFinite idiom.
// #763 follow-on (2, owner ruling 2026-12-19 Q3): the base die is the
// MODE-SELECTED face — the DiceRollResult.computed.js face the popup displays
// and recomputes (computeFinalRoll: advantage → higher, disadvantage → lower,
// normal → first) — not rolls[0]. Under advantage/disadvantage the producer
// stamps BOTH raw dice (buildPopupData — rolls: [r1, r2]) and rolls[0] can be
// the discarded one, so the conversion's arithmetic ("(d20 + bonus + N)")
// could diverge from the popup's own verdict. The #33b gate stays honest and
// keys on the raw die(s) the mode reads — computeFinalRoll's `|| 0` would
// otherwise launder a missing die into a finite fabricated 0 that passes the
// finiteness check. The Lucky-reroll shape stamps a single die
// (buildPopupData — luckyRerolled), which IS the selected face in any mode
// — the #827 template law (CharSheet.handlers.js resolvePopupLogFace):
// normalized to 'normal' so the rerolled face never rides a two-die min/max
// (under disadvantage computeFinalRoll's `|| 0` would fabricate a 0 for the
// absent second die — reachable: the halfling roll_equals_1 auto-reroll
// fires while forcedMode stays 'disadvantage'). The raw-finiteness gate
// below stays load-bearing: it refuses, never launders.
function resolvePopupDiceOrigins(popupHtml) {
    const safeRolls = Array.isArray(popupHtml.rolls) ? popupHtml.rolls : [];
    const mode = popupHtml.luckyRerolled ? 'normal' : (popupHtml.forcedMode || 'normal');
    const twoDieMode = mode === 'advantage' || mode === 'disadvantage';
    const readDice = twoDieMode ? [safeRolls[0], safeRolls[1]] : [safeRolls[0]];
    const origBonus = popupHtml.bonus;
    if (!(readDice.every(Number.isFinite) && Number.isFinite(origBonus))) return null;
    const origD20 = computeFinalRoll(mode, safeRolls);
    return { origD20, origBonus };
}

// PP103/#33b: the loud-refusal ending shared by both refusal faces — the die,
// where it was already spent, is spent (the MN-014 flush owns the spend trail),
// the standing miss is preserved, and nothing fabricated reaches the popup, the
// stash, the ledger, or the pipeline.
function precisionRefusalResult({ currentFormula, currentTotal, currentRolls, popupHtml, description }) {
    return {
        formula: currentFormula,
        total: currentTotal,
        rolls: currentRolls,
        isMissResult: true,
        hit: popupHtml.hit,
        description,
    };
}

async function handlePrecisionAttackMiss({ popupHtml, result, campaignName, currentFormula, currentTotal, currentRolls, playerStats, resumeRef, setModalState, setPopupHtml, resumeAttackPipeline }) {
    // MN-014: the executor already rolled + expended the die — flush its
    // spend log ("Rolled dN for X (Relentless) / Expend 1 Superiority Die")
    // so the miss conversion leaves a full ledger trail.
    await flushRiderManeuverLogEntries(result, campaignName);
    // PP103/PP102: the die-state gate BEFORE any arithmetic — a result without
    // a fired die (the not-found / no-dice / size-gate refusals, or a future
    // producer change) refuses the conversion loudly; the standing miss is
    // preserved and nothing fabricated reaches the popup, the stash, the
    // ledger, or the pipeline (the #33b no-dice refusal below is the popup-dice
    // twin of this gate).
    const dieValue = precisionMissDieValue(result);
    if (dieValue == null) {
        console.error(`[precisionAttackMiss] executor result carries no expended superiority die (type: ${result?.type}, dieValue: ${JSON.stringify(result?.dieValue)}) — conversion refused, standing outcome preserved`);
        setModalState({ attackRiderManeuverPrompt: null });
        return precisionRefusalResult({ currentFormula, currentTotal, currentRolls, popupHtml, description: 'Precision Attack: the maneuver result carries no expended superiority die — no conversion was computed; the standing outcome is preserved.' });
    }
    // #33b: the popup-dice gate — see resolvePopupDiceOrigins.
    const diceOrigins = resolvePopupDiceOrigins(popupHtml);
    if (diceOrigins == null) {
        console.error(`[precisionAttackMiss] miss popup carries no numeric d20/bonus (rolls: ${JSON.stringify(popupHtml.rolls)}, bonus: ${JSON.stringify(popupHtml.bonus)}) — conversion refused, standing outcome preserved`);
        setModalState({ attackRiderManeuverPrompt: null });
        return precisionRefusalResult({ currentFormula, currentTotal, currentRolls, popupHtml, description: 'Precision Attack: the attack roll carries no d20/bonus — no conversion was computed; the standing outcome is preserved.' });
    }
    const { origD20, origBonus } = diceOrigins;
    const origTotal = origD20 + origBonus;
    const newTotal = origTotal + dieValue;
    // fixpass#25 Cat-1 twin (null-AC coerces-to-miss): tri-state discipline, the
    // reactionBonusHandler.js:168 idiom — unknown AC yields NO hit/miss verdict.
    // `newTotal >= undefined` would coerce to a fabricated miss, and a fallback AC
    // would fabricate a verdict against an invented number. null preserves the
    // standing outcome (this lane only ever runs on a miss popup).
    // PP103: the conversion adjudicates against the popup's AUTHORITATIVE AC —
    // effectiveAc (the resolver's adjudicated AC: targetAc + cover/shield/parry/
    // warding/bait/slow, hitResolution.js computeEffectiveAc) with the targetAc
    // fallback — the same law DiceRollResult.computed.js computeComputedHit
    // applies, so the conversion verdict and the popup's recomputed verdict can
    // never disagree (the CLA-320 agreement law). The retired raw-targetAc read
    // let the die "beat" the circumstance AC the attack had to clear.
    const targetAC = popupHtml.effectiveAc ?? popupHtml.targetAc;
    const newHit = targetAC != null ? (newTotal >= targetAC) : null;
    const isNatural20 = origD20 === 20;
    const wasCrit = popupHtml.isCrit;

    const updatedPopup = {
        ...popupHtml,
        total: newTotal,
        // null newHit = AC unknown → outcome not recomputed; the standing verdict
        // is preserved, never downgraded (fixpass#25 face 2).
        hit: newHit ?? popupHtml.hit,
        isCrit: isNatural20 || wasCrit,
        isNatural20: isNatural20,
        superiorityDieAdded: dieValue,
        originalTotal: origTotal,
        originalD20: origD20,
    };

    const dieDesc = `Precision Attack: Added ${dieValue} to the attack roll (${origD20} + ${origBonus} + ${dieValue} = ${newTotal}). ${precisionVerdictCopy(newHit)}`;

    const stash = resumeRef.current?.pipelineStash;
    if (stash?.ctx) {
        // Stash keeps its standing verdict on the null face — the skip lane's
        // `hit !== false` gate must never read null as resume-eligible.
        stash.ctx.hit = newHit ?? stash.ctx.hit;
        stash.ctx.popupHtml = updatedPopup;
    }

    setModalState({ attackRiderManeuverPrompt: null });
    setPopupHtml(updatedPopup);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        name: 'Precision Attack',
        description: dieDesc,
    }).catch((e) => { console.error('[precisionAttackMiss:log-error]', e); });

    if (newHit) {
        await resumeAttackPipeline();
    }

    return {
        formula: currentFormula,
        total: currentTotal,
        rolls: currentRolls,
        isMissResult: true,
        hit: newHit ?? popupHtml.hit,
        description: dieDesc,
    };
}

// #788 follow-on (owner ruling 2026-12-19 :1104 — EXTEND Q3 fix 1): the
// hook-lane twin of resolveMissManeuverStandalone — the precision branch's
// conversion + record-rewrite + resume legs, extracted to keep the dispatch
// function under the complexity ceiling. The roll-time persistence stamped
// hit:false before the conversion existed and the resumed damage chain NEVER
// re-stamps lastAttack — and its hit-condition gates READ the record DURING
// the resume (the cunningStrike sneak-dice gate + the charger gate,
// attackRollRiders.js:93/:128), so a converted hit resumed on the stale
// record had its sneak dice/rider offer denied (the Stunning Strike gate —
// useCharActionsAutomation.js:66 — denies at commit the same way). ORDERING
// is the hook-lane delta: handlePrecisionAttackMiss resumes the pipeline
// itself on a flip, so the resume is DEFERRED here (the inert no-op stands
// in — the standalone lane's own inert-resume shape; the stash flip still
// lands inside the conversion) and the branch resumes explicitly AFTER the
// rewrite, under the SAME conversion.hit === true gate: only a FLIPPED
// conversion rewrites the records — a failed conversion or a loud refusal
// keeps the standing miss, its honest hit:false record, and the stashed
// pipeline exactly as today. The helper re-reads the records itself (attacker
// + hit===false guards) and takes the ORIGINAL miss popup — its own
// hit===false entry guard is what qualifies the lane. persistConvertedAttackHit
// is a STATIC import of the useRuntimeState-only leaf (see the import block).
async function resolveHookLanePrecisionConversion({ popupHtmlData, result, campaignName, currentFormula, currentTotal, currentRolls, playerStats, resumeRef, setModalState, setPopupHtml, resumeAttackPipeline }) {
    const conversion = await handlePrecisionAttackMiss({
        popupHtml: popupHtmlData, result, campaignName,
        currentFormula, currentTotal, currentRolls,
        playerStats, resumeRef, setModalState, setPopupHtml,
        resumeAttackPipeline: async () => {},
    });
    if (conversion?.hit === true) {
        persistConvertedAttackHit(playerStats.name, campaignName, popupHtmlData, 'Precision Attack');
        await resumeAttackPipeline();
    }
    return conversion;
}

// PP103 (owner ruling 2026-12-17 — REVIVE): the popup-inline miss-maneuver
// adjudication seam — the standalone twin of the hook lane's precision branch,
// for the miss POPUP itself (the ruling's (b) shape: the popup-inline offer —
// NO pipeline ever runs on a miss; the miss stays a miss). The offer button
// (DiceRollResult FeatureTriggerButtons) commits through AttackResultPopup's
// handleMissManeuver: the executor rolls + expends the superiority die through
// the real lane, the conversion adjudicates on the popup's own dice, and the
// popup updates in place. A standing miss stays a miss; a converted hit (honest
// arithmetic — real expended die + original total vs the popup's authoritative
// AC) flips the popup to HIT, where the EXISTING Done-commit lane applies
// damage — the app's established miss→hit conversion precedent (Stroke of Luck /
// Boon of Combat Prowess: CharSheet.handlers.js persistConvertedAttackHit
// "apply damage AS A HIT"). Guards run BEFORE the executor so a refused face
// never expends a die: the step's own miss idiom (attackRollRiders.js:34 —
// hit===false && isCrit!==true) + the isAutoMiss exclusion (an auto-miss face
// has NO adjudicated attack roll — out of range / full cover — so an AC
// comparison there would fabricate a verdict) + the attack_roll_bonus effect
// gate (the only miss effect this lane adjudicates; the offer seam filters to
// the same set, so the refusal is defense-in-depth, never a silent eat).
export async function resolveMissManeuverStandalone({ maneuver, popupHtml, playerStats, campaignName, setPopupHtml }) {
    if (!(popupHtml?.hit === false && popupHtml?.isCrit !== true && popupHtml?.isAutoMiss !== true)) return null;
    if (maneuver?.effect !== 'attack_roll_bonus') {
        console.error(`[missManeuverStandalone] no inline conversion adjudication for effect '${maneuver?.effect ?? 'unknown'}' — nothing expended, standing outcome preserved`);
        return null;
    }
    const attackInfo = { targetName: popupHtml.targetName || null, hit: false };
    const action = buildCombatSuperiorityAction(playerStats);
    const result = await executeAttackRiderManeuverService(action, playerStats, campaignName, maneuver.name, attackInfo);
    // The popup-inline lane has no paused pipeline: the stash/resume legs of
    // handlePrecisionAttackMiss stay inert (null resumeRef, no-op setters) —
    // the conversion lands on the popup + ledger only; a flipped popup commits
    // damage through its own Done button.
    const conversion = await handlePrecisionAttackMiss({
        popupHtml, result, campaignName,
        currentFormula: null, currentTotal: 0, currentRolls: [],
        playerStats,
        resumeRef: { current: null },
        setModalState: () => {},
        setPopupHtml,
        resumeAttackPipeline: async () => {},
    });
    // #763 follow-on (1, owner ruling 2026-12-19 Q3): a converted hit must
    // also fix the stale hit:false last-attack records the roll-time
    // persistence stamped before the popup existed — otherwise the "after you
    // hit" riders (Stunning Strike gate, cunningStrike sneak dice) deny a
    // legitimate converted hit. The landed Stroke of Luck / Boon of Combat
    // Prowess call shape (CharSheet.handlers.js persistConvertedAttackHit sites). Gate on the honest
    // arithmetic: only a FLIPPED popup (conversion.hit === true) is a
    // converted hit — a failed conversion or a loud refusal keeps the standing
    // miss and its honest record. The helper re-reads the records itself
    // (attacker + hit===false guards) and takes the ORIGINAL miss popup — its
    // own hit===false entry guard is what qualifies the lane.
    // (Static leaf import — see the import block.)
    if (conversion?.hit === true) {
        persistConvertedAttackHit(playerStats.name, campaignName, popupHtml, 'Precision Attack');
    }
    return conversion;
}

async function openManeuveringAllyModal({ result, popupHtmlData, attackInfo, playerStats, campaignName, setModalState, setPopupHtml }) {
    const grantTargetName = popupHtmlData?.targetName || attackInfo.targetName || null;
    const cs = await getCombatContext(campaignName);
    const allies = (cs?.creatures || [])
        .filter(c => c.name !== playerStats.name && c.type === 'player')
        .map(c => ({ name: c.name, currentHp: c.currentHp, maxHp: c.maxHp, type: c.type }));
    if (allies.length > 0) {
        setModalState({ secondaryTargetModal: {
            // fixpass#330: the title honors the maneuver's own name — the picker was
            // the last stock-name surface in the flow (PP97/PP99 landed the
            // grant-confirm + log lanes), via the same unguarded payload-name
            // idiom as the grant call below.
            title: `${result.payload.name} — Choose Ally`,
            icon: 'fa-person-walking',
            targets: allies,
            confirmLabel: 'Grant Movement',
            confirmIcon: 'fa-person-walking',
            description: `Choose a willing creature within 30 feet who can see or hear you. That creature can use its Reaction to move up to half its Speed without provoking Opportunity Attacks from ${grantTargetName || 'the target'}.`,
            onTargetSelected: async (allyName) => {
                setModalState({ secondaryTargetModal: null });
                // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4b — the
                // B4-4 shape extended to this host-opened ally picker): the
                // open leg rolled the die (the popup displays the face) but
                // spent NOTHING; this confirm is the ONE spend leg. The spend
                // intent rides the executor result's expendedDie (transported,
                // never re-derived — the CLA-286 free-face law: the round may
                // have wrapped while the picker was open, and a confirm-time
                // latch re-read could reopen the free face for a die already
                // paid). The gate re-reads the pool fresh — a picker-dwell
                // drain refuses honestly with ZERO spend and the grant does
                // NOT apply. Cancel (onSkip) is a pure unmount: the rolled die
                // is discarded with zero spend.
                const spend = await spendSuperiorityDieOnConfirm(playerStats, campaignName, result.expendedDie, result.payload.name);
                if (!spend.ok) {
                    setPopupHtml(spend.popup.payload);
                    return;
                }
                const grant = await applyManeuveringAllyGrant(allyName, playerStats.name, grantTargetName, campaignName, result.payload.name);
                // fixpass#329: the title carries the maneuver's own name — the description lane has honored it since PP97.
                setPopupHtml({ type: 'automation_info', name: result.payload.name, description: grant.description });
            },
            onSkip: () => {
                setModalState({ secondaryTargetModal: null });
                setPopupHtml({ ...result.payload, description: `${result.payload.description || ''} No ally received the movement grant.` });
            },
        } });
    } else {
        setPopupHtml({ ...result.payload, description: `${result.payload.description || ''} No willing allies are within range to receive the movement grant.` });
    }
}

// fixpass#1159 (S87 cleave/option-modal token family — #1154's S86 resolver
// shape composed VERBATIM for this lane's die-fold label face). The retired
// `|| 'same_as_weapon'` tail FABRICATED the declaration token as the folded
// maneuver die's formula label whenever the attack row lacked a damageType. A
// token is a DECLARATION, never a default. This fold belongs to the SAME
// attackRiderDieValue sticky family #1154 ruled on: the fold wrapper
// (handleSuperiorityBonuses SUPERIORITY_BONUS_SOURCES) treats it as a
// CONTEXT-TYPE source with NO authored legs — the die sources carry no name
// stamp, and the maneuver-name label system belongs to the labelKey sources
// (MN-003 commander's-die), not to this die. Census: attack rows derive
// damage_type from equipment.json (#1123 census — typeless zero), so the
// absent face is corrupt-only and the declared-token face is
// hand-built-runtime-only; BOTH unresolvable faces refuse. Explicit types ride
// VERBATIM (byte-identical to the old interpolation — no case normalization
// is added; production Title-case equipment types must not change). null =
// the caller's loud zero-contribution refusal: zero formula bytes, zero
// total/rolls mutation, ZERO setRuntimeValue writes — the sticky stays
// untouched/re-armable (#1148 latch/uses-untouched doctrine).
function riderDieFoldLabel(authored) {
    if (typeof authored !== 'string' || authored.trim() === '') return null;
    if (authored === 'same_as_weapon') return null;
    return authored;
}

// MN-015: a size-gate refusal must NOT ride the maneuver die onto damage.
// fixpass#332: the other two refusal faces (not-found, no-dice) carry NEITHER
// the MN-015 `refused` marker NOR a dieValue — all three refusal producers
// return BEFORE rollManeuverDie — so the type+!refused+damageBonus gate let
// them through and the value chain (Number(undefined) →
// rollExpression('superiority_die') → null → evaluateAutoExpression) wrote
// the UNEVALUATED die face onto damage with zero dice spent. A fired result
// always stamps a finite dieValue (PP101 census), so the die-state
// conjunction — the picker-gate sibling idiom in dispatchRiderManeuverPopup
// below — admits only fired folds.
async function applyRiderDieBonusToFormula({ result, maneuver, attack, playerStats, campaignName, updatedFormula, updatedTotal, updatedRolls }) {
    if (!(result?.type === 'popup' && !result.refused && maneuver?.damageBonus && Number.isFinite(result.dieValue))) {
        return { updatedFormula, updatedTotal, updatedRolls };
    }
    // fixpass#341 (adjudicates #332's deferral — dead-fallback removal): the
    // PP102 gate above admits only a FINITE dieValue, and the producer
    // invariant — every fired result stamps a finite die ≥1 (rollManeuverDie's
    // roll totals ≥1 with a face fallback ≥1; all three refusals return before
    // the roll carrying no dieValue) — makes Number(result.dieValue)
    // short-circuit, so the old rollExpression/evaluateAutoExpression legs
    // were unreachable. They were no future-row defense either: the GATE is
    // the contract — a future producer change stamping a non-finite die is
    // refused above before any expression runs — and a hypothetical 0 stamp
    // would have the fallback FABRICATE a fresh unspent roll (the #332
    // fabrication family), where the dieValue > 0 guard below honestly folds
    // nothing.
    const dieValue = Number(result.dieValue);
    if (dieValue > 0) {
        // fixpass#1159: validate-first label gate (#1148/#1154 ordering —
        // BEFORE the sticky write): an unresolvable type label refuses the WHOLE
        // die carry — no stamp (the sticky stays untouched/re-armable), no
        // formula bytes, no total/rolls mutation.
        const label = riderDieFoldLabel(attack.damageType);
        if (label === null) {
            console.error(`[useAttackDamageResolution] maneuver die cannot fold — attack row carries no resolvable damage-type label (damageType absent/empty, or the same_as_weapon token which this lane has no authored legs to resolve): zero contribution, sticky untouched`);
            return { updatedFormula, updatedTotal, updatedRolls };
        }
        await setRuntimeValue(playerStats.name, 'attackRiderDieValue', dieValue, campaignName);
        if (updatedFormula != null) {
            updatedFormula += ` + ${dieValue} [${label}]`;
            updatedTotal += dieValue;
            updatedRolls = [...updatedRolls, dieValue];
        }
    }
    return { updatedFormula, updatedTotal, updatedRolls };
}

async function flushRiderManeuverLogEntries(result, campaignName) {
    if (!result?.logEntries?.length) return;
    for (const entry of result.logEntries) {
        await addEntry(campaignName, entry).catch((e) => { console.error('[attackRiderManeuver:log-error]', e); });
    }
}

// fixpass#331: the ally picker is the FIRED maneuver's grant lane. The
// executor stamps dieValue only AFTER rollManeuverDie (a fired result always
// carries a finite die — getSuperiorityDieSize always resolves), and the
// size-gate refusal carries the MN-015 `refused: true` marker (the same
// idiom as the die-fold gate in applyRiderDieBonusToFormula). All three
// refusal producers return BEFORE the die roll — not-found, no-dice,
// size-gate — so none stamps a die; the old type+effect-only gate routed a
// NO-DICE refusal (two maneuver riders on one attack: the first spends the
// last die) into openManeuveringAllyModal, offering "Choose a willing
// creature…" for a maneuver that never fired, where a confirm wrote a FREE
// grant (applyManeuveringAllyGrant) + a bogus ledger entry. Refusals now
// fall through to the plain-popup branch — the refusal payload is the
// terminal face, and base damage resumes unchanged.
async function dispatchRiderManeuverPopup({ result, maneuver, popupHtmlData, attackInfo, playerStats, campaignName, setModalState, setPopupHtml }) {
    if (result?.type === 'popup' && !result.refused && maneuver?.effect === 'ally_movement' && Number.isFinite(result.dieValue)) {
        await openManeuveringAllyModal({ result, popupHtmlData, attackInfo, playerStats, campaignName, setModalState, setPopupHtml });
    } else if (result?.type === 'popup') {
        setPopupHtml(result.payload);
    }
}

async function applyRiderManeuverPostResolution({ result, maneuver, attack, popupHtmlData, attackInfo, playerStats, campaignName, setModalState, setPopupHtml, updatedFormula, updatedTotal, updatedRolls, resumeAttackPipeline }) {
    if (result?.type === 'modal' && result.modalName === 'attackRiderOptions') {
        setModalState({ attackRiderOptionsModal: result.payload });
        return { formula: updatedFormula, total: updatedTotal, rolls: updatedRolls, pendingOptions: true };
    }

    ({ updatedFormula, updatedTotal, updatedRolls } = await applyRiderDieBonusToFormula({ result, maneuver, attack, playerStats, campaignName, updatedFormula, updatedTotal, updatedRolls }));

    setModalState({ attackRiderManeuverPrompt: null });
    await flushRiderManeuverLogEntries(result, campaignName);
    await dispatchRiderManeuverPopup({ result, maneuver, popupHtmlData, attackInfo, playerStats, campaignName, setModalState, setPopupHtml });
    if (result?.type === 'modal' && result.modalName === 'sweepingAttackTarget') {
        setModalState({ sweepingAttackTargetModal: result.payload });
        await resumeAttackPipeline();
        return { formula: updatedFormula, total: updatedTotal, rolls: updatedRolls, chooserOpened: true };
    }

    await resumeAttackPipeline();

    return { formula: updatedFormula, total: updatedTotal, rolls: updatedRolls };
}

function buildRiderAttackInfo(attack, popupHtmlData) {
    return {
        weaponType: attack.weaponType,
        isUnarmedStrike: attack.weaponType === 'unarmed',
        targetName: popupHtmlData?.targetName || null,
    };
}

function buildCombatSuperiorityAction(playerStats) {
    const superiorityInfo = [...(playerStats?.automation?.specialActions || []), ...(playerStats?.automation?.actions || [])]
        .find(a => a.type === 'combat_superiority');
    return {
        automation: {
            type: 'combat_superiority',
            saveDc: superiorityInfo?.saveDc ?? 'ability',
            saveAbility: superiorityInfo?.saveAbility || ['STR', 'DEX'],
        },
    };
}

// FT-074/CLA-326: rider-modal pauses must carry their _modalType
// through the resume allow-list or the chain downstream of the pause strands.
// Approved: stalkersFlurry chooser (CLA-326, featureRiders pause) and
// the shieldBash chooser — which since bug-sheet-attack-shield-bash-
// rider-drops-weapon-damage pauses on its own post-damage seam
// 'shieldBashRider' (the triggering hit's weapon damage has already
// landed at that point; resuming only completes rider bookkeeping).
// W4 (artifact-678 rank 86): the cantrip temp-HP picker (cantripBonuses
// rides the featureRiders loop) pauses at 'secondaryTarget' — approved
// so the picker's wired faces (cantripBonuses.js) resume the chain and
// the cantrip's damage lands. cantripBonuses is the ONLY producer of
// this pause shape (the sole `type: 'secondaryTarget'` modal return in
// steps/), so the approval is scoped to it. Module-level: the hook's
// resume lane stays under the complexity ratchet.
function isApprovedResumePause(pausedStep, pausedModalType) {
  if (pausedStep === 'cunningStrike' || pausedStep === 'charger' || pausedStep === 'attackRiderManeuvers' || pausedStep === 'tacticalMaster') return true;
  if (pausedStep === 'featureRiders' && (pausedModalType === 'stalkersFlurry' || pausedModalType === 'secondaryTarget')) return true;
  return pausedStep === 'shieldBashRider' && pausedModalType === 'shieldBash';
}

// Lane-level in-flight latch for the attack-rider option select
// (fixpass#579 — the #576 audit-dup census's ONE dispatchable residual, the
// NEW class "unguarded unmount-first non-idempotent append"). The #520-M5
// carrier idiom (useCharActionsModalHandlers.js clockworkRepairInFlight,
// itself the #568 openHandFromFlurryInFlight idiom): this hook is invoked as
// a PLAIN function in its test files, so the carrier cannot be a ref; the
// lane's state object IS the per-lane-instance key — a re-render during the
// await still reads the SAME object, so every generation of the option
// button sees the claim; the next attack's maneuver chooser builds a FRESH
// modalPayload, free by construction — a plain boolean ref would WEDGE that
// second deliberate lane (#570's documented lesson). Entries are deleted on
// settle (the handler's finally), so the set never accumulates (#510-#512
// honest-unlatch law). HOLDS — no catch-release leg (#519 per-member
// assessment + #528): setRuntimeValue CAN reject (fetch), but the host
// unmounts the chooser BEFORE the dispatch and never re-renders it — a reject
// settles only after this instance is gone, so no observable settle exists to
// release against; the finally delete is hygiene, never a retry face.
const attackRiderOptionInFlight = new WeakSet();

export default function useAttackDamageResolution({
    playerStats, campaignName, mapName,
    popupHtml, setPopupHtml, rollDamage, buildCtx, buildCtxSync,
    setModalState, _modalState,
    setPendingDamage,
    setTacticalMasterModal,
    resumeRef = { current: null },
}) {
    let pendingCtxOverrides = {};

    const proceedWithDamage = ({ attack, formula, total, rolls, modifier, critLabels, pipelineCtx }) => {
        if (buildCtxSync) {
            // WM-008: damage-phase ctx rebuild must NOT consume one-shot attack te.
            (mapName ? buildCtx(attack, { consumeAttackTe: false }) : buildCtxSync(attack, { consumeAttackTe: false })).then(ctx => {
                const merged = mergeDamagePipelineCtx(ctx, pendingCtxOverrides, pipelineCtx);
                rollDamage({ name: attack.name, formula: formula, total: total, rolls: rolls, modifier: modifier, context: { ...merged, ...critLabels } });
            }).catch((e) => { console.error("[useAttackDamageResolution] Error:", e); });
        } else {
            const o = pendingCtxOverrides;
            const minimalCtx = {
                damageType: attack.damageType,
                targetName: o.targetName || null,
                attackerName: attack.name,
                critLabels: critLabels || null,
                autoDamageSecondaryFormula: o.autoDamageSecondaryFormula || null,
                autoDamageSecondaryName: o.autoDamageSecondaryName || null,
                autoDamageSecondaryDamageType: o.autoDamageSecondaryDamageType || null,
                // ?? not ||: authored saveDc: 0 rides the minimalCtx — the
                // standalone twin carries the full rationale (#495/#629 idiom).
                saveDc: o.saveDc ?? null,
                saveType: o.saveType || null,
                dcSuccess: o.dcSuccess || null,
                tavernBrawlerRerolls: pipelineCtx?.tavernBrawlerRerolls || null,
                // FT-101 parity (standalone twin :57): OA marker must reach the plain-damage
                // seam — the handlePlainDamage Sentinel (Halt) gate reads context.isOpportunityAttack.
                isOpportunityAttack: o.isOpportunityAttack || false,
                // fixpass#300 (#22): dynamic-heal token must reach the
                // plain-damage seam too (the standalone lane's whitelist twin).
                ...dynamicHealTokenField(o),
            };
            rollDamage({ name: attack.name, formula: formula, total: total, rolls: rolls, modifier: modifier, context: minimalCtx });
        }
    };

    /**
     * Run the attack damage pipeline. For manual damage clicks, context comes from popupHtml.
     * For auto-damage (after an attack roll), pass ctxOverrides from normalizeAutoDamage().
     */
    const resolveDamageContextFlags = (ctxOverrides, popupHtmlData, attackData) => {
        const ph = popupHtmlData || {};
        return {
            hit: ctxOverrides.hit ?? (ph.hit === true || ph.isCrit === true),
            isCrit: ctxOverrides.isCrit ?? (ph.isCrit === true),
            isNatural20: ctxOverrides.isNatural20 ?? (ph.isNatural20 === true),
            targetName: ctxOverrides.targetName ?? (ph.targetName || null),
            isBonusActionAttack: ctxOverrides.isBonusActionAttack ?? (attackData?.type === 'Bonus Action'),
            overchannelActive: ctxOverrides.overchannelActive ?? false,
            overchannelUseCount: ctxOverrides.overchannelUseCount ?? 0,
            overchannelSpellLevel: ctxOverrides.overchannelSpellLevel ?? 1,
            empoweredEvocationModifier: ctxOverrides.empoweredEvocationModifier ?? 0,
        };
    };

    const resolveAttackDamage = async (attack, ctxOverrides = {}) => {
        pendingCtxOverrides = ctxOverrides;
        const ctx = {
            attack,
            playerStats,
            campaignName,
            mapName,
            popupHtml,
            ...resolveDamageContextFlags(ctxOverrides, popupHtml, attack),
            formula: null,
            total: 0,
            rolls: [],
            modifier: 0,
            sneakDice: 0,
            effectiveSneakDice: 0,
            isMeleeOrUnarmed: false,
            buildCtxResult: null,
            autoFormulaOverride: null,
            autoDamageSaveDc: null,
            setPopupHtml,
            setDamageTypeChoice: (v) => setModalState({ damageTypeChoice: v }),
            setDivineFuryChoice: (v) => setModalState({ divineFuryChoice: v }),
            setAttackRiderModal: (v) => setModalState({ attackRiderModal: v }),
            setAttackRiderManeuverPrompt: (v) => setModalState({ attackRiderManeuverPrompt: v }),
            setSweepingAttackTargetModal: (v) => setModalState({ sweepingAttackTargetModal: v }),
            setSecondaryTargetModal: (v) => setModalState({ secondaryTargetModal: v }),
            // W4 (artifact-678 rank 86): the cantrip temp-HP picker
            // (cantripBonuses.js grantCantripTempHp) commits from inside its
            // own modal callbacks and resumes the paused pipeline from there —
            // the ctx is the step→hook channel (superiorHuntersPrey rides the
            // same seam for its own picker). Optional-chained by the callers,
            // so lanes that build no resume seam degrade to the pre-W4 shape.
            resumeAttackPipeline,
            setModalState,
            buildCtx,
            buildCtxSync,
            proceedWithDamage,
            rollDamage,
            ...ctxOverrides,
        };

        // Add resolveAttackDamage to context for nested attacks (e.g., Stalker's Flurry)
        ctx.resolveAttackDamage = resolveAttackDamage;

        const pipeline = buildPipelineForAction(attack, playerStats);
        resumeRef.current = { pipelineStash: { pipeline, ctx } };
        await pipeline.run('housekeeping:do', ctx, resumeRef);
        if (resumeRef.current?._pausedStep) {
            applyPauseState(resumeRef.current);
        }
    };

    const applyPauseState = (paused) => {
            if (paused._modalType === 'cunningStrike') {
                // Modal already opened by the step via setAttackRiderModal.
                // Pipeline + ctx stay stashed until the modal closes and
                // resumeAttackPipeline() continues from 'cunning:checked'.
            } else if (paused._modalType === 'damageTypeChoice') {
                setModalState({ damageTypeChoice: paused._modalProps });
                setPendingDamage({
                    attack: paused.attack,
                    formula: paused.formula,
                    total: paused.total,
                    rolls: paused.rolls,
                    modifier: paused.modifier,
                    bonusExpr: paused.bonusExpr,
                    bonusTotal: paused.bonusTotal,
                    bonusRolls: paused.bonusRolls,
                    oncePerTurnKey: paused._weaponHitOnceKey,
                    _damageTypeModifier: paused._damageTypeModifier,
                    // fixpass#391: the unarmed rider pause carries its rider row
                    // here (the step's data return) — pendingDamage._attackRider
                    // is the routing key InlineChoiceModals branches on. Key
                    // present on EVERY damageTypeChoice pause (undefined on the
                    // bonus-dice / damage-type-modifier pauses, per the
                    // pausedStates stashed-undefined-vs-key-absent discipline).
                    _attackRider: paused._attackRider,
                    // Owner ruling 2026-12-19 [10]: the rider pause also carries
                    // the attack's crit flag (the pipeline snapshot stamps it on
                    // every pause) so handleEnhancedUnarmedChoice crit-doubles
                    // the rider die like the step lane does. Stashed on every
                    // damageTypeChoice pause (stashed-undefined discipline —
                    // only the rider modal consumes it).
                    isCrit: paused.isCrit,
                    // B3 (fixpass#1137): the Elemental Strikes pause carries its
                    // `_elementalStrikes` token (feature name + the row's save contract
                    // + the hit target) so handleElementalStrikesChoice can swap the
                    // type and force the shared save-or-move leg. Stashed on every
                    // damageTypeChoice pause (stashed-undefined discipline — only the
                    // EA modal consumes it).
                    _elementalStrikes: paused._elementalStrikes,
                });
            } else if (paused._modalType === 'divineFury') {
                setModalState({ divineFuryChoice: paused._modalProps });
                setPendingDamage({
                    attack: paused.attack,
                    formula: paused.formula,
                    total: paused.total,
                    rolls: paused.rolls,
                    modifier: paused.modifier,
                    bonusExpr: paused.bonusExpr,
                    bonusTotal: paused.bonusTotal,
                    bonusRolls: paused.bonusRolls,
                });
            } else if (paused._modalType === 'secondaryTarget') {
                setModalState({ secondaryTargetModal: paused._modalProps });
            } else if (paused._modalType === 'tacticalMaster') {
                // Route through the synced setter so the local mirror updates and
                // TacticalMasterModal renders, while still persisting the same
                // campaign.tacticalMasterPending key handleTacticalMasterConfirm reads.
                setTacticalMasterModal?.(paused._modalProps);
            } else if (paused._modalType === 'shieldBash') {
                setModalState({ shieldBashModal: paused._modalProps });
            }
    };

    /**
     * Resume a paused attack damage pipeline after a modal has resolved.
     * Continues from the event emitted by the paused step, so downstream
     * steps (sneak attack, damage application, etc.) execute normally.
     */
    const resumeAttackPipeline = async () => {
        if (!isApprovedResumePause(resumeRef.current?._pausedStep, resumeRef.current?._modalType)) return;
        const stash = resumeRef.current?.pipelineStash;
        if (!stash) return;
        await stash.pipeline.resume(stash.ctx, resumeRef);
        if (!resumeRef.current?._pausedStep) return;
        applyPauseState(resumeRef.current);
    };

    const handleAttackRiderManeuverUse = async (maneuver, attack, popupHtmlData, current = {}) => {
        const currentFormula = current.formula ?? null;
        const currentTotal = current.total ?? 0;
        const currentRolls = current.rolls ?? [];
        const maneuverName = maneuver?.name || maneuver;
        const attackInfo = buildRiderAttackInfo(attack, popupHtmlData);
        // MN-015: forward the Combat Superiority feature's save DC spec
        // (classes.json automation saveDc:'ability', saveAbility:['STR','DEX'])
        // so buildSaveDc resolves 8 + STR/DEX mod + PB instead of the DC-10 fallback.
        const action = buildCombatSuperiorityAction(playerStats);
        const result = await executeAttackRiderManeuverService(action, playerStats, campaignName, maneuverName, attackInfo);

        let updatedFormula = currentFormula;
        let updatedTotal = currentTotal;
        let updatedRolls = [...currentRolls];

        // run2#307 fix: the precision-miss gate AND the die-math source is popupHtmlData —
        // THIS action's popup payload. Provenance: AttackRiderManeuverPrompt invokes
        // onUse(maneuver, attack, popupHtml) where its popupHtml prop is
        // modalState.attackRiderManeuverPrompt.popupHtml, set by attackRollRiders.js :29/:42
        // verbatim from the pausing attack's ctx.popupHtml. PP103 correction (owner
        // ruling 2026-12-17 — REVIVE): this comment's old tail claimed the popup carries
        // `isMiss` — FALSE: NO producer ever stamped it (git pickaxe — the popup carries
        // rolls/bonus/targetAc/isCrit/hit/isAutoMiss; the only isMiss write rides the
        // PROMPT payload, consumed by prompt text only). The `popupHtmlData?.isMiss`
        // gate was therefore unsatisfiable and the precision lane doubly dead (Leg A:
        // the pipeline never runs on a miss popup). The ruling's re-gate replaces it
        // with the step's own miss idiom (attackRollRiders.js:34 — hit===false &&
        // isCrit!==true), plus the isAutoMiss exclusion the trace demands: an auto-miss
        // face has NO adjudicated attack roll (out of range / full cover — "auto-miss
        // (no d20 rolled)"), so an AC comparison there fabricates a verdict (and, in
        // this pipeline twin, out-of-range damage via the resume leg). The popupHtml
        // hook prop (useDiceRollPopup global UI state) remains the WRONG carrier: it is
        // null whenever no popup is currently open — the old `&& popupHtml` conjunct
        // silently routed a precision miss into the hit post-resolution path there (die
        // spent by the executor, no conversion, no Precision Attack ledger entry) — and
        // it can go stale (a different popup opened after the pause), converting the
        // wrong dice. Misses with non-precision maneuvers fall through to
        // post-resolution too: prompt closes, pipeline resumes, ctx.hit stays false so
        // damage lands safely.
        if (popupHtmlData?.hit === false && popupHtmlData?.isCrit !== true && popupHtmlData?.isAutoMiss !== true && maneuver && maneuver.effect === 'attack_roll_bonus') {
            return await resolveHookLanePrecisionConversion({ popupHtmlData, result, campaignName, currentFormula: updatedFormula, currentTotal: updatedTotal, currentRolls: updatedRolls, playerStats, resumeRef, setModalState, setPopupHtml, resumeAttackPipeline });
        }
        return await applyRiderManeuverPostResolution({ result, maneuver, attack, popupHtmlData, attackInfo, playerStats, campaignName, setModalState, setPopupHtml, updatedFormula, updatedTotal, updatedRolls, resumeAttackPipeline });
    };

    const handleAttackRiderManeuverSkip = () => {
        setModalState({ attackRiderManeuverPrompt: null });
        const stash = resumeRef.current?.pipelineStash;
        if (resumeRef.current?._pausedStep === 'attackRiderManeuvers' && stash?.ctx?.hit !== false) {
            resumeAttackPipeline();
        }
    };

    const handleAttackRiderOptionSelect = async (optionName, modalPayload) => {
        const { maneuver, targetName, description } = modalPayload;
        // Validate-before-mutate (house order — cf. resumeAttackPipeline :511-514,
        // guards first, mutations last): resolving the option throws on a
        // maneuver-less payload BEFORE the modal close + brutal-strike latch,
        // so an invalid payload can never strand _brutalStrikeActive stuck true.
        const option = maneuver.automation.options.find(o => o.name === optionName);

        // fixpass#579: in-flight claim for this chooser lane (the carrier is
        // documented at the module WeakSet above). The body is UNMOUNT-FIRST
        // (setModalState clears the lane BEFORE the flag awaits + the
        // writeTargetEffectsBucket APPENDS) and the inline option button
        // (InlineChoiceModals.jsx:133) carries NO modal-side latch — a
        // same-tick double dispatch re-enters against the stale closure and
        // DOUBLE-APPENDS the targetEffects row (the #576 census's NEW class:
        // a push is NOT idempotent, unlike the #570 lane's buff-merge commit).
        // The claim is set synchronously AFTER the validate-before-mutate
        // (house order stays FIRST — an invalid payload never claims a lane)
        // and BEFORE the first await: the only guard in that window. The
        // finally releases on settle OR throw (#510-#512 hygiene).
        if (attackRiderOptionInFlight.has(modalPayload)) return;
        attackRiderOptionInFlight.add(modalPayload);
        try {
            setModalState({ attackRiderOptionsModal: null });

            // Set brutal strike flags for damage step processing
            await setRuntimeValue(playerStats.name, '_brutalStrikeActive', true, campaignName);
            await setRuntimeValue(playerStats.name, '_brutalStrikeEffects', [optionName], campaignName);

            // Apply immediate effects (push, speed reduction, etc.)
            // fix#167 single-source (cf. fix#158 class; pipeline-lane idiom in
            // contextBuilder-sync.js via combat/brutalStrikeGrants.js
            // buildBrutalStrikeGrantEntry, which logs te.value):
            // the applied distance is computed ONCE and feeds BOTH the stored
            // targetEffect and the log sentence. Previously the speed-reduction log
            // hardcoded "15 feet" while te.value stored option.value, so any
            // data-driven variant carrying a different distance (feats.json
            // Hamstring value:10, upcasts, homebrew) misreported the campaign
            // audit trail. No parseable number -> loud console.error + general
            // wording (no fabricated distance).
            let logDescription = description;
            if (option) {
                if (option.effect === 'push_15ft' && targetName) {
                    // Routing stays exact-match 'push_15ft'; the distance parses
                    // from the effect key itself so write and log share one number.
                    const pushFeet = Number(String(option.effect).match(/(\d+)/)?.[1]) || 15;
                    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
                    const newEffect = {
                        target: targetName,
                        source: playerStats.name,
                        option: optionName,
                        effect: 'push',
                        value: pushFeet,
                        duration: 'instant',
                    };
                    writeTargetEffectsBucket([...storedEffects, newEffect], campaignName);
                    logDescription += ` ${targetName} pushed ${pushFeet} feet.`;
                } else if (option.effect === 'speed_reduction' && targetName) {
                    // '15_ft_until_start_of_next_turn' stays the rules-defined
                    // default (Hamstring Blow, 2024/classes.json Barbarian rows).
                    const appliedValue = option.value || '15_ft_until_start_of_next_turn';
                    const appliedFeet = Number(String(appliedValue).match(/(\d+)/)?.[1]);
                    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
                    const newEffect = {
                        target: targetName,
                        source: playerStats.name,
                        option: optionName,
                        effect: 'speed_reduction',
                        value: appliedValue,
                        duration: 'until_start_of_next_turn',
                    };
                    writeTargetEffectsBucket([...storedEffects, newEffect], campaignName);
                    if (Number.isFinite(appliedFeet)) {
                        logDescription += ` ${targetName}'s speed reduced by ${appliedFeet} feet.`;
                    } else {
                        console.error(`[attackRiderOptions] speed_reduction option "${optionName}" carries no numeric distance (value: ${JSON.stringify(appliedValue)}) — logging general wording`);
                        logDescription += ` ${targetName}'s speed reduced.`;
                    }
                }
            }

            setPopupHtml({ type: 'automation_info', name: maneuver.name, description: `${logDescription} Selected: ${optionName}.` });
        } finally {
            attackRiderOptionInFlight.delete(modalPayload);
        }
    };

    return { resolveAttackDamage, resumeAttackPipeline, proceedWithDamage, handleAttackRiderManeuverUse, handleAttackRiderManeuverSkip, handleAttackRiderOptionSelect };
}
