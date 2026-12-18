import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { logSaveDismissed } from '../../../../services/automation/common/savePrompt.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../../services/rules/effects/durationLadder.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../../../services/rules/spells/spellPreparationService.js';
import { normalizeSaveType } from '../../../../services/rules/combat/applyDamage.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { logConditionApplied, logSaveResultEntry } from './saveResultLogging.js';

// LANE G1 (owner ruling D4=A 2026-11-29): Mass Suggestion is authored
// '24 hours', concentration FALSE on BOTH disk rulesets (spells.json /
// 2024/spells.json) ⇒ day-scale ladder class: FINITE 14,400-round count at
// 1 round = 6 seconds + the class DERIVED via sweepClassForRounds
// (14400 ⇒ 'longRest': ONLY a long rest sweeps it early — an initiative
// roll or short rest never does — or the count matures, whichever seam hits
// first; AGENTS.md law names Mass Suggestion as longRest class). The
// pre-fix ghost calls (no rounds/no until) were immortal un-sweepable holds.
// Primary enders stay: "The spell ends if you or your allies deal damage to
// the target" rides the generic damage→charm lane.
const MASS_SUGGESTION_ROUNDS = 14400;

// SP-079 (§CLA-208 pay-at-open family): the lv6 spell slot is spent at chooser
// CONFIRM, not at row-click/open. The open lane (handleNonSorcererCast) forwards
// deferSlotPayment:true WITHOUT calling prepareSpellCast; a Skip/cancel therefore
// spends nothing and emits no phantom cast log. This mirrors the confirmed
// consumeBarkskinSlot / handleShapechangeConfirm pay-at-confirm template.
async function consumeMassSuggestionSlot({ playerStats, campaignName, spellName, slotLevel, castingTime, saveDc }) {
    const freeCastAuthorized = isFreeCastAuthorized(playerStats.name, spellName, slotLevel, playerStats, campaignName);
    const slotResult = await prepareSpellCast({ name: spellName, level: slotLevel }, {}, {
        playerName: playerStats.name,
        playerStats,
        campaignName,
        isUpcast: false,
        freeCastAuthorized,
    });
    if (!slotResult?.slotConsumed && !slotResult?.freeCastUsed) return false;
    await addEntry(campaignName, {
        type: 'spell',
        characterName: playerStats.name,
        targetName: null,
        spellName,
        spellLevel: slotLevel,
        castingTime,
        damageType: null,
        damageFormula: null,
        saveDC: saveDc,
        concentration: false,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[MassSuggestionModal] Error logging spell cast:', e); });
    return true;
}

function MassSuggestionModal({
    action,
    playerStats,
    campaignName,
    saveType,
    saveDc,
    deferSlotPayment,
    slotLevel,
    castingTime,
    onClose,
}) {
    const [pendingPrompts, setPendingPrompts] = useState([]);
    // SP-079: re-entry latch — a completed confirm pays once; a repeated click must not re-spend.
    const confirmStartedRef = useRef(false);
    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). This listener closes over the render-snapshot pendingPrompts, so
    // two save-results for one promptId inside ONE flush would both pass the
    // findIndex below and double-resolve (duplicate charmed application +
    // duplicate target results + duplicate log pairs).
    const claimedPromptIdsRef = useRef(new Set());

    // fix#229 sweep: removed no-op unmount effect (setState on local useState
    // after unmount is a React no-op; this effect set up no subscription).

    const applyCharmedToTarget = useCallback((targetName, campaignName) => {
        const storedConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
        setRuntimeValue(targetName, 'activeConditions', [...filtered, 'charmed'], campaignName);
    }, []);

    const resolveAllSaves = useCallback(async (selectedNames) => {
        const combatSummary = getCombatSummary(campaignName);
        if (!combatSummary) return { prompts: [] };

        const prompts = [];
        const casterName = playerStats.name;

        storeSpellLastAttack(campaignName, {
            casterName,
            spellName: action.name,
            saveType,
            saveDc,
            attackScope: 'aoe',
        });

        for (const targetName of selectedNames) {
            const target = combatSummary.creatures.find(c => c.name === targetName);
            if (!target) continue;

            const isNpc = target.type === 'npc';
            const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;

            if (isNpc) {
                const saveRoll = Math.floor(Math.random() * 20) + 1;
                const saveTotal = saveRoll + saveBonus;
                const success = saveTotal >= saveDc;

                if (!success) {
                    applyCharmedToTarget(targetName, campaignName);
                    addExpiration({ attackerName: casterName, targetName, effects: [
                        { type: 'charmed', condition: 'charmed' },
                    ], campaignName, rounds: MASS_SUGGESTION_ROUNDS, until: sweepClassForRounds(MASS_SUGGESTION_ROUNDS) });

                    await addEntry(campaignName, {
                        type: 'condition',
                        action: 'applied',
                        characterName: targetName,
                        condition: 'Charmed',
                        dc: saveDc,
                        ability: saveType,
                        sourceName: casterName,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[MassSuggestionModal] Error logging condition:', e); });

                    await addEntry(campaignName, {
                        type: 'save_result',
                        characterName: casterName,
                        targetName,
                        saveDc,
                        saveType,
                        success: false,
                        roll: saveRoll,
                        total: saveTotal,
                        saveBonus,
                        description: `${targetName} failed ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal})`,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[MassSuggestionModal] Error logging save result:', e); });

                    await addEntry(campaignName, {
                        type: 'condition',
                        action: 'applied',
                        characterName: targetName,
                        condition: 'Charmed',
                        reason: 'Mass Suggestion spell',
                        note: `${targetName} is Charmed by Mass Suggestion and pursues the suggested course of activity. The spell ends if ${casterName} or allies deal damage to the target.`,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[MassSuggestionModal] Error logging condition:', e); });

                    addTargetResult(campaignName, {
                        targetName,
                        saveResult: 'failure',
                        roll: saveRoll,
                        total: saveTotal,
                        conditions: ['charmed'],
                        appliedDamage: 0,
                    });
                } else {
                    await addEntry(campaignName, {
                        type: 'save_result',
                        characterName: casterName,
                        targetName,
                        saveDc,
                        saveType,
                        success: true,
                        roll: saveRoll,
                        total: saveTotal,
                        saveBonus,
                        description: `${targetName} succeeded on ${saveType} save (DC ${saveDc}, rolled ${saveRoll} + ${saveBonus} = ${saveTotal})`,
                        timestamp: Date.now(),
                    }).catch((e) => { console.error('[MassSuggestionModal] Error logging save result:', e); });

                    addTargetResult(campaignName, {
                        targetName,
                        saveResult: 'success',
                        roll: saveRoll,
                        total: saveTotal,
                        conditions: [],
                        appliedDamage: 0,
                    });
                }
            } else {
                const promptId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

                sendSavePrompt(campaignName, {
                    promptId,
                    targetName,
                    saveType: saveType,
                    saveDc: saveDc,
                    sourceName: casterName,
                });

                // Symmetric read/write vocabulary (fix #198): pass campaignName on both sides.
                // Harmless today — useRuntimeState.js:63 `getRuntimeValue(characterKey, propertyName)`
                // is arity-2 and silently discards a 3rd arg, while :78 `setRuntimeValue(characterKey,
                // propertyName, value, campaignName)` is arity-3. Forward-compatible with the deferred
                // campaign-scoped store (#1520) so this pair never splits tiers.
                const existingPrompts = Array.from(getRuntimeValue('campaign', 'pendingSaveListenerPrompts', campaignName) || []);
                existingPrompts.push(promptId);
                setRuntimeValue('campaign', 'pendingSaveListenerPrompts', existingPrompts, campaignName);

                prompts.push({ promptId, targetName });
            }
        }

        persistAndNotify(getCombatSummary(campaignName), campaignName);

        return { prompts };
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, applyCharmedToTarget]);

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
            applyCharmedToTarget(targetName, campaignName);
            addExpiration({ attackerName: casterName, targetName, effects: [
                { type: 'charmed', condition: 'charmed' },
            ], campaignName, rounds: MASS_SUGGESTION_ROUNDS, until: sweepClassForRounds(MASS_SUGGESTION_ROUNDS) });

            await logConditionApplied(campaignName, {
                targetName,
                condition: 'Charmed',
                reason: 'Mass Suggestion spell',
                note: `${targetName} is Charmed by Mass Suggestion and pursues the suggested course of activity. The spell ends if ${casterName} or allies deal damage to the target.`,
                logPrefix: '[MassSuggestionModal]',
            });

            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: false, detail, logPrefix: '[MassSuggestionModal]' });

            addTargetResult(campaignName, {
                targetName,
                saveResult: 'failure',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: ['charmed'],
                appliedDamage: 0,
            });
        } else {
            await logSaveResultEntry(campaignName, { casterName, targetName, saveDc, saveType, success: true, detail, logPrefix: '[MassSuggestionModal]' });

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

        setPendingPrompts(prev => {
            const updated = prev.filter(p => p.promptId !== detail.promptId);
            if (updated.length === 0) {
                setTimeout(() => onClose(), 500);
            }
            return updated;
        });
    }, [campaignName, saveDc, saveType, pendingPrompts, applyCharmedToTarget, playerStats.name, onClose]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): an un-rolled
    // GM Dismiss never dispatches save-result, so the dismissed row used to sit
    // in pendingPrompts forever and the modal never drained to close. Drain it
    // with a save_dismissed log row and the same drain-to-close timing as the
    // resolve path; a dismissed target is simply NOT charmed (neutral outcome).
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
            logPrefix: '[MassSuggestionModal]',
        });

        setPendingPrompts(prev => {
            const updated = prev.filter(p => p.promptId !== detail.promptId);
            if (updated.length === 0) {
                setTimeout(() => onClose(), 500);
            }
            return updated;
        });
    }, [campaignName, saveDc, saveType, pendingPrompts, action.name, playerStats.name, onClose]);

    useEffect(() => {
        if (pendingPrompts.length === 0) return;
        const handleSaveEvent = (event) => {
            handleSaveResult(event);
        };
        const handleDismissedEvent = (event) => {
            handleSaveDismissed(event);
        };
        window.addEventListener('save-result', handleSaveEvent);
        window.addEventListener('save-dismissed', handleDismissedEvent);
        return () => {
            window.removeEventListener('save-result', handleSaveEvent);
            window.removeEventListener('save-dismissed', handleDismissedEvent);
        };
    }, [pendingPrompts.length, handleSaveResult, handleSaveDismissed]);

    const combatSummary = getCombatSummary(campaignName);

    const eligibleTargets = useMemo(() => {
        if (!combatSummary?.creatures) return [];
        return combatSummary.creatures;
    }, [combatSummary]);

    const getCreatureTargets = () => {
        return eligibleTargets.map(c => ({
            name: c.name,
            type: c.type,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
        }));
    };

    const handleCreatureSelectionConfirm = useCallback(async (selectedNames) => {
        if (confirmStartedRef.current) return;
        confirmStartedRef.current = true;

        // SP-079: pay-at-confirm. The open lane deferred the lv6 slot spend + cast log
        // here so a Skip/cancel spends nothing. One completed confirm = one slot + one
        // spell log; saves/stamps below are unchanged.
        if (deferSlotPayment) {
            const paid = await consumeMassSuggestionSlot({
                playerStats,
                campaignName,
                spellName: action.name,
                slotLevel: slotLevel || 6,
                castingTime: castingTime || 'Action',
                saveDc,
            });
            if (!paid) {
                await addEntry(campaignName, {
                    type: 'automation',
                    automationType: 'mass_suggestion_refused',
                    reason: 'no_slot',
                    characterName: playerStats.name,
                    spellName: action.name,
                    description: `No level ${slotLevel || 6} spell slot available — ${action.name} is not cast.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[MassSuggestionModal] Error logging refusal:', e); });
                onClose();
                return;
            }
        }

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: action.name,
            description: `${action.name}: Selecting ${selectedNames.length} target(s) for save (DC ${saveDc} ${saveType})`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[MassSuggestionModal] Error logging feature use:', e); });

        const { prompts } = await resolveAllSaves(selectedNames);
        setPendingPrompts(prompts);
    }, [campaignName, playerStats, action.name, saveDc, saveType, resolveAllSaves, deferSlotPayment, slotLevel, castingTime, onClose]);

    const handleCreatureSelectionSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    return (
        <CreatureSelectionModal
            title={action.name}
            icon="fa-dice-d20"
            targets={getCreatureTargets()}
            description={`Select creatures within range. Each must make a <strong>${saveType}</strong> saving throw (DC ${saveDc}).`}
            note={`On a failed save, target becomes <strong>Charmed</strong> and pursues the suggested course of activity. The spell ends if you or your allies deal damage to the target. Maximum 12 targets.`}
            confirmLabel={action.name}
            confirmIcon="fa-dice-d20"
            onConfirm={handleCreatureSelectionConfirm}
            onSkip={handleCreatureSelectionSkip}
            maxTargets={12}
        />
    );
}

export default MassSuggestionModal;
