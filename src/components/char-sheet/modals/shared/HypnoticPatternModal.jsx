import React, { useState, useCallback, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { logConditionApplied, logSaveResultEntry } from './saveResultLogging.js';
import {
    useCarefulSpellSelection,
    usePendingPromptsCleanup,
    useSaveResultListener,
    useCarefulEligibleTargets,
    mapCreatureTargets,
    rollNpcSave,
    buildCarefulPlayerSaveResult,
    issuePlayerSavePrompt,
    logAbilityUseSelection,
    resolveAllSavesPreamble,
    resolveNpcCarefulSave,
    logCarefulSpellProtectedSave,
    resolveNpcSaveSuccess,
    resolveNpcSaveFailure,
    dropPendingPrompt,
    useSaveDismissedListener,
} from './AreaEffectSaveFlow.utils.js';
import { logSaveDismissed } from '../../../../services/automation/common/savePrompt.js';
import { sweepClassForRounds } from '../../../../services/rules/effects/durationLadder.js';

// G2 fix (owner ruling 2026-11-29 D1=B — fix#32-Hex BACKSTOP clock). Component
// lane uses the PURE durationLadder leaf (never drags the queue engine graph).
// Hypnotic Pattern authored 'Up to 1 minute' (disk 5e) / 'Concentration, up to
// 1 minute' (2024) ⇒ 10 rounds ×(1 round=6 s), class DERIVED via
// sweepClassForRounds(10)='combat'. BACKSTOP ONLY: CONCENTRATION remains the
// primary ender (concentrationService.js:289 clearPendingExpirations,
// untouched); whichever seam/clock hits first ends it. Mirrors the modal-lane
// recipe in SilenceModal.jsx.
const concentrationBackstopClock = { rounds: 10, until: sweepClassForRounds(10) };

function HypnoticPatternModal({
    action,
    playerStats,
    campaignName,
    saveType,
    saveDc,
    activeOverlay,
    metamagicCareful,
    metamagicHeighten,
    onClose,
}) {
    const [pendingPrompts, setPendingPrompts] = useState([]);
    usePendingPromptsCleanup(setPendingPrompts);

    // SP-069: CLA-101 re-entry latch — the spell slot is paid once upstream by
    // gateMetamagic → prepareSpellCast; a repeated confirm click here must never
    // re-run the save lane (sp-roll-btn stayed clickable while PC prompts pended).
    const confirmStartedRef = useRef(false);

    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). This listener closes over the render-snapshot pendingPrompts, so
    // two save-results for one promptId inside ONE flush would both pass the
    // findIndex below and double-resolve (duplicate condition application +
    // duplicate target results + duplicate log pairs).
    const claimedPromptIdsRef = useRef(new Set());

    const [heightenTarget, setHeightenTarget] = useState(null);

    const { isCarefulSpell, isCarefulAlly } = useCarefulSpellSelection(metamagicCareful, playerStats.name);

    const applyHypnoticConditionsToTarget = useCallback((targetName, campaignName) => {
        const storedConditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const filtered = conditions.filter(c =>
            String(c).toLowerCase() !== 'charmed' &&
            String(c).toLowerCase() !== 'incapacitated' &&
            String(c).toLowerCase() !== 'speed_zero'
        );
        setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed', 'incapacitated', 'speed_zero'], campaignName);
    }, []);

    const resolveAllSaves = useCallback(async (selectedNames) => {
        const casterName = playerStats.name;
        const combatSummary = getCombatSummary(campaignName);

        const state = resolveAllSavesPreamble(campaignName, { casterName, spellName: action.name, saveType, saveDc, combatSummary });
        if (!state) return { prompts: [] };
        const { prompts } = state;

        for (const targetName of selectedNames) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            if (!target) continue;

            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';

            if (isNpc) {
                const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);
                const save = rollNpcSave(target, saveType, saveDc, heightenTarget === targetName);

                if (carefulSpellProtected) {
                    await resolveNpcCarefulSave(campaignName, { casterName, targetName, saveDc, saveType, roll: save.saveRoll, total: save.saveTotal, saveBonus: save.saveBonus, logPrefix: '[HypnoticPatternModal]' });
                } else if (!save.success) {
                    await resolveNpcSaveFailure(campaignName, {
                        casterName,
                        targetName,
                        saveDc,
                        saveType,
                        roll: save.saveRoll,
                        total: save.saveTotal,
                        saveBonus: save.saveBonus,
                        logPrefix: '[HypnoticPatternModal]',
                        applyConditions: (targetName, campaignName) => {
                            applyHypnoticConditionsToTarget(targetName, campaignName);
                            addExpiration({ attackerName: casterName, targetName, effects: [
                                { type: 'charmed', condition: 'charmed' },
                                { type: 'condition', condition: 'incapacitated' },
                                { type: 'speed_zero', condition: 'speed_zero' },
                            ], campaignName, rounds: concentrationBackstopClock.rounds, until: concentrationBackstopClock.until });
                        },
                        conditionNames: ['Charmed', 'Incapacitated', 'Speed 0'],
                        failSummary: {
                            condition: 'Charmed, Incapacitated, Speed 0',
                            reason: 'Hypnotic Pattern spell',
                            note: `${targetName} is Charmed, Incapacitated, and has Speed 0. The spell ends if the creature takes damage or someone uses an action to shake it free.`,
                        },
                        conditions: ['charmed', 'incapacitated', 'speed_zero'],
                    });
                } else {
                    await resolveNpcSaveSuccess(campaignName, { casterName, targetName, saveDc, saveType, roll: save.saveRoll, total: save.saveTotal, saveBonus: save.saveBonus, logPrefix: '[HypnoticPatternModal]' });
                }
            } else {
                const carefulSpellProtected = isCarefulSpell && isCarefulAlly(targetName);

                if (carefulSpellProtected) {
                    // Careful Spell auto-success for a player must leave the same audit
                    // trail as the NPC careful leg (resolveNpcCarefulSave): a save_result
                    // log entry plus an addTargetResult stamp. No roll occurs; buildCareful-
                    // PlayerSaveResult carries roll:null, coalesced to 0 here (the numeric
                    // convention this file already uses), with the careful-protection suffix
                    // as the honest auto-success marker.
                    const result = buildCarefulPlayerSaveResult(targetName);
                    await logCarefulSpellProtectedSave(campaignName, { casterName, targetName, saveDc, saveType, roll: result.roll ?? 0, total: result.total, saveBonus: result.saveBonus, logPrefix: '[HypnoticPatternModal]' });
                    addTargetResult(campaignName, {
                        targetName,
                        saveResult: 'success',
                        roll: result.roll ?? 0,
                        total: result.total,
                        conditions: [],
                        appliedDamage: 0,
                    });
                } else {
                    prompts.push(issuePlayerSavePrompt(campaignName, { targetName, saveType, saveDc, casterName }));
                }
            }
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        return { prompts };
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, isCarefulSpell, isCarefulAlly, heightenTarget, applyHypnoticConditionsToTarget]);

    const handleSaveResult = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
        if (pendingIndex === -1) return;

        // Claim SYNCHRONOUSLY before the first await — the same-flush duplicate
        // dies here, so resolution happens exactly ONCE (the tail drain alone
        // cannot stop it: both handlers share the stale pendingPrompts closure
        // until React re-renders). No release path: this handler has no
        // abort-and-keep-pending branch — every outcome drains the prompt.
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);

        const targetName = pendingPrompts[pendingIndex].targetName;
        const success = detail.success;
        const casterName = playerStats.name;

        if (!success) {
            applyHypnoticConditionsToTarget(targetName, campaignName);
            addExpiration({ attackerName: casterName, targetName, effects: [
                { type: 'charmed', condition: 'charmed' },
                { type: 'condition', condition: 'incapacitated' },
                { type: 'speed_zero', condition: 'speed_zero' },
            ], campaignName, rounds: concentrationBackstopClock.rounds, until: concentrationBackstopClock.until });

            await logConditionApplied(campaignName, {
                targetName,
                condition: 'Charmed, Incapacitated, Speed 0',
                reason: 'Hypnotic Pattern spell',
                note: `${targetName} is Charmed, Incapacitated, and has Speed 0. The spell ends if the creature takes damage or someone uses an action to shake it free.`,
                logPrefix: '[HypnoticPatternModal]',
            });

            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: false, detail, logPrefix: '[HypnoticPatternModal]' });

            addTargetResult(campaignName, {
                targetName,
                saveResult: 'failure',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: ['charmed', 'incapacitated', 'speed_zero'],
                appliedDamage: 0,
            });
        } else {
            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: true, detail, logPrefix: '[HypnoticPatternModal]' });

            addTargetResult(campaignName, {
                targetName,
                saveResult: 'success',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        dropPendingPrompt(setPendingPrompts, detail.promptId, onClose);
    }, [campaignName, saveDc, saveType, pendingPrompts, applyHypnoticConditionsToTarget, playerStats.name, onClose]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain the
    // un-rolled Dismiss with a save_dismissed log row via the same
    // drain-to-close path as a resolved save; a dismissed target is simply
    // unaffected (no condition applied).
    const handleSaveDismissed = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        await logSaveDismissed(campaignName, {
            casterName: playerStats.name,
            abilityName: action.name,
            targetName: pending.targetName,
            saveDc,
            saveType,
            logPrefix: '[HypnoticPatternModal]',
        });

        dropPendingPrompt(setPendingPrompts, detail.promptId, onClose);
    }, [campaignName, saveDc, saveType, pendingPrompts, action.name, playerStats.name, onClose]);

    useSaveResultListener(pendingPrompts, handleSaveResult);
    useSaveDismissedListener(pendingPrompts, handleSaveDismissed);

    const combatSummary = getCombatSummary(campaignName);
    const isOverlayTargeted = playerStats.targetName?.startsWith('overlay-');

    const eligibleTargets = useCarefulEligibleTargets(combatSummary, isCarefulSpell, isCarefulAlly);

    const getCreatureTargets = () => {
        return mapCreatureTargets(eligibleTargets);
    };

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        if (confirmStartedRef.current) return;
        confirmStartedRef.current = true;

        await logAbilityUseSelection(campaignName, { casterName: playerStats.name, abilityName: action.name, targetCount: selectedNames.length, saveDc, saveType, logPrefix: '[HypnoticPatternModal]' });

        const { prompts } = await resolveAllSaves(selectedNames);
        setPendingPrompts(prompts);
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, resolveAllSaves]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    if (isOverlayTargeted && activeOverlay) {
        return (
            <React.Fragment>
                {/* Overlay targeting not implemented for Hypnotic Pattern - fall back to CreatureSelectionModal */}
            </React.Fragment>
        );
    }

    return (
        <CreatureSelectionModal
            title={action.name}
            icon="fa-eye"
            targets={getCreatureTargets()}
            description={`Select creatures in the 30-foot Cube. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
            note={`On a failed save, target becomes <strong>Charmed</strong>, <strong>Incapacitated</strong>, and has <strong>Speed 0</strong>. The spell ends if the creature takes damage or someone uses an action to shake it free.${metamagicHeighten ? ' Heightened Spell: one target will have disadvantage.' : ''}`}
            confirmLabel={action.name}
            confirmIcon="fa-eye"
            onConfirm={handleCreatureSelectionConfirm}
            onSkip={handleCreatureSelectionSkip}
            metamagicHeighten={metamagicHeighten}
            heightenTarget={heightenTarget}
            setHeightenTarget={setHeightenTarget}
            // Overlay auto-select (mirrors the working single-target
            // CreatureTargetPopups.jsx:25-27 lane): the picker's effect resolves the
            // attacker's armed `overlay-<id>` cs target itself via
            // getCurrentOverlayTarget and pre-selects creatures inside it.
            campaignName={campaignName}
            attackerName={playerStats.name}
        />
    );
}

export default HypnoticPatternModal;
