import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { sendSavePrompt } from '../../../../services/combat/conditions/savePromptService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { getCombatSummary } from '../../../../services/encounters/combatData.js';
import { storeSpellLastAttack, addTargetResult } from '../../../../services/automation/common/damageRollback.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, logSaveRefusedExternally } from '../../../../services/automation/common/savePrompt.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../../services/rules/effects/durationLadder.js';
import { prepareSpellCast, isFreeCastAuthorized } from '../../../../services/rules/spells/spellPreparationService.js';
import { normalizeSaveType } from '../../../../services/rules/combat/applyDamage.js';
import { isCharmedImmune } from '../../../../services/rules/features/charmImmunity.js';
import CreatureSelectionModal from './CreatureSelectionModal.jsx';
import Subscriber from '../../../common/Subscriber.jsx';
import { persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { logConditionApplied, logSaveResultEntry } from './saveResultLogging.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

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
    characters,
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
    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom):
    // the external-clear terminal face + the once-per-face synchronous gate.
    // This file has NO processing/results face of its own (its normal terminal
    // is the drain-to-close), so the terminal is a minimal sp-overlay face in
    // the app's modal vocabulary — Cancel-only (the zero-progress doctrine
    // gates Retry off). The ref mutation is synchronous, so two retire echoes
    // inside ONE flush raise the aggregate disclosure row EXACTLY ONCE (the
    // claimedPromptIdsRef same-flush doctrine). Never needs a reset: the face
    // is terminal and the ref dies with the component on close.
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);

    // Entrance focus + stranded-close restore for the TERMINAL face's
    // .sp-overlay root (backlog 2026-11-17 sp-overlay adoption — the
    // SaveAttackAoeModal terminal-face precedent, ready-gated per the hook's
    // ListenerHost lane, the InlineChoiceModals shape): the face mounts
    // INSIDE this component's render on the clearedExternally flip, so
    // `ready` holds the tier until the face exists — the effect then pulls
    // focus to the face's Cancel and the cleanup restores a stranded focus
    // on close. The ref rides the face's overlay root below.
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef, clearedExternally);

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

            // B2-4 charm-immunity-service-law (#34 — MIRRORS the registered
            // handler's gate, massSuggestionHandler.js: the 5e Mass Suggestion
            // text "Creatures that can't be charmed are immune to this effect"
            // is SERVICE-LAW — a charm-immune target in 5e context AUTOMATICALLY
            // SUCCEEDS (no save, no Charmed). The handler lane had the gate; this
            // modal resolves saves INLINE on the dominant player-cast path, so the
            // SAME oracle is consulted here — same check (isCharmedImmune, never a
            // reimplementation), same auto-success face (null-roll success ledger +
            // immune save_result row, zero condition writes, no prompt). #34(ii)
            // roster transport (the #1002 shape): the App roster now rides the
            // payload (modalSpells.handleMassSuggestion `characters` ← the cast
            // hub), so the oracle's PLAYER face (the character row's own rules +
            // immunities) is consultable alongside the monster face
            // (monsters.json); an unsupplied roster (null) leaves the monster
            // face as the enforced face, exactly as the handler path degrades.
            if (await isCharmedImmune(target, characters)) {
                await addTargetResult(campaignName, {
                    targetName,
                    saveResult: 'success',
                    roll: null,
                    total: null,
                    conditions: [],
                    appliedDamage: 0,
                });
                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: casterName,
                    targetName,
                    saveDc,
                    saveType,
                    success: true,
                    description: `${targetName} automatically succeeds on the save against ${action.name} (immune to being charmed).`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[MassSuggestionModal] Error logging save result:', e); });
                continue;
            }

            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = target.type !== 'player';
            const saveBonus = target.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;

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
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, applyCharmedToTarget, characters]);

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

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
    // admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
    // key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
    // SavePromptModal retires its queued prompt SILENTLY on that echo — no
    // save-result / save-dismissed reaches this producer, so the pending row
    // used to strand: the drain-to-close terminal never fired and the latched
    // picker dwelled forever with NO exit. Detection rides the ONE shared
    // campaign SSE connection (Subscriber; never a second EventSource). A
    // normal save can NEVER false-positive: the drain runs synchronously on
    // the window event BEFORE SavePromptModal's clearPrompt DELETE publishes
    // the cleared-key echo — the membership check misses a drained prompt (the
    // #816 falsifier, pinned per-face). Honest exit: refuse-drain (queue drain
    // + save_refused per-prompt log row) + the TERMINAL Cancel-only face (this
    // file has no results face of its own — the normal terminal is the
    // drain-to-close, so the face is a minimal sp-overlay in the app's modal
    // vocabulary). No condition applied.
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const orphaned = findPendingSavePromptByKeySuffix(pendingPrompts, keySuffix);
        if (!orphaned) return;

        console.error(`[MassSuggestionModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: playerStats.name, abilityName: action.name, targetName: orphaned.targetName, saveDc, saveType, logPrefix: '[MassSuggestionModal]' });

        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the terminal face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'save_refused',
                characterName: playerStats.name,
                abilityName: action.name,
                description: `${action.name} — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No condition was applied.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[MassSuggestionModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, playerStats.name, action.name, saveDc, saveType, pendingPrompts]);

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
            // Charter Class A (B5-13 no-fallback law — fixpass#1254 S207 batch 4,
            // the #1248 §8.3(b) candidate — the consumer-side twin of #1080's
            // producer guard in modalSpells.js): the retired `slotLevel || 6`
            // tail FABRICATED Mass Suggestion's base level onto a falsy
            // slotLevel prop, and the payload value PAID the slot at confirm
            // (consumeMassSuggestionSlot → prepareSpellCast). Producer census:
            // modalSpells.js handleMassSuggestion authors the slot level — its
            // #1080 guard refuses the both-null face, and the disk row authors
            // level 6 (2024/spells.json:8799) — so the remaining falsy face (a
            // 0/'' level row) is corrupt-only for a 6th-level spell.
            // Validate-first (a slot level is a positive integer), loud
            // console.error, honest refusal: NO slot spent, NO saves (the #1171
            // display-only valve does NOT apply — the slot is a game resource).
            if (!Number.isInteger(slotLevel) || slotLevel <= 0) {
                console.error(`[MassSuggestionModal] handleCreatureSelectionConfirm: refusing the cast — the chooser payload carries no valid slotLevel (${slotLevel}); corrupt payload. No slot spent, no saves.`);
                onClose();
                return;
            }
            // Class A #1171 (S91 F2 — the MassSuggestion sibling of the #1151/
            // #1156 casting_time family): the retired `castingTime || 'Action'`
            // tail FABRICATED the chooser payload's casting time onto the cast
            // log row. The producer (modalSpells.js handleMassSuggestion:77)
            // stamps castingTime from the cast row's disk casting_time, so a
            // healthy payload ALWAYS carries it — the tail only ever fired on
            // payload drift, never on a healthy cast (the #1151 bless
            // entanglement check PASSES: the upstream envelope stamps the field).
            // Validate-first: loud guard; the cast log row omits castingTime
            // (honest absence — LogSpellEntry renders an empty slot); the slot
            // spend + saves proceed (the log field is display-only, and refusing
            // the cast over a log display field would be disproportionate — the
            // #1151[b] bane valve). The producer's OWN `|| 'Action'` tail
            // (modalSpells.js:77) is the corrupt-row sibling — queued as a
            // follow-on (outside this fence).
            if (!castingTime) {
                console.error('[MassSuggestionModal] handleCreatureSelectionConfirm: the chooser payload carries no castingTime — the cast log row omits castingTime (honest absence; no fabricated "Action"). Slot spend and saves proceed.');
            }
            const paid = await consumeMassSuggestionSlot({
                playerStats,
                campaignName,
                spellName: action.name,
                slotLevel,
                castingTime: castingTime,
                saveDc,
            });
            if (!paid) {
                await addEntry(campaignName, {
                    type: 'automation',
                    automationType: 'mass_suggestion_refused',
                    reason: 'no_slot',
                    characterName: playerStats.name,
                    spellName: action.name,
                    description: `No level ${slotLevel} spell slot available — ${action.name} is not cast.`,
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

    // fixpass#871: the external-clear TERMINAL face — this file has no
    // processing/results face of its own (its normal terminal is the
    // drain-to-close), so the terminal is a minimal sp-overlay in the app's
    // modal vocabulary: honest note + Cancel-only (the zero-progress doctrine
    // gates Retry off). The latched picker never presents for a refused cast.
    if (clearedExternally) {
        return (
            <>
                <div className="sp-overlay" ref={overlayRef}>
                    <div className="sp-modal">
                        <div className="sp-header">
                            <i className="fa-dice-d20"></i> {action.name}
                        </div>
                        <div className="sp-body">
                            <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                                <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                            </p>
                        </div>
                        <div className="sp-actions">
                            <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                        </div>
                    </div>
                </div>
                <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
            </>
        );
    }

    return (
        <>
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
            {/* fixpass#871: the prompt-retire-echo detection lane — the picker
                dwells post-confirm while the queue drains, so the Subscriber
                stays mounted for the picker's whole life (orphan echoes drain
                one prompt each against the live queue). */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default MassSuggestionModal;
