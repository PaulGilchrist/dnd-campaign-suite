import React, { useState, useCallback, useEffect, useRef } from 'react';
import './BlindnessDeafnessModal.css';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { rollD20 } from '../../../services/dice/diceRoller.js';
import utils from '../../../services/ui/utils.js';
import { sendSavePrompt, sendSaveResult } from '../../../services/combat/conditions/savePromptService.js';
import { logSaveDismissed, parseRetiredSavePromptEcho, findPendingSavePromptByKeySuffix, refusedNoEffectResult, logSaveRefusedExternally } from '../../../services/automation/common/savePrompt.js';
import { buildConditionConsequence, applyConditionConsequence } from '../../../services/automation/common/savePromptConsequence.js';
import { dismissedNoEffectResult } from './shared/AreaEffectSaveFlow.utils.js';
import Subscriber from '../../common/Subscriber.jsx';
import { getEffectOptions } from '../../../services/automation/handlers/spells/blindnessDeafnessHandler.js';
import { BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER } from '../../../services/rules/features/blindnessDeafnessService.js';
import AreaEffectTargetModalBase from './shared/AreaEffectTargetModalBase.jsx';
import { renderTargetList, logSaveEntry, persistAndNotify } from './shared/AreaEffectTargetModalBase.utils.jsx';
import { addEntry } from '../../../services/ui/logService.js';

// Lane G1 (owner ruling D4=A 2026-11-29): BOTH disk rulesets author
// Blindness/Deafness '1 minute', concentration FALSE (spells.json) — no
// concentration machinery lives here, so the expiration clock is the authored
// DURATION BACKSTOP (owner ruling 2026-12-18): FINITE 10 rounds at
// 1 round = 6 seconds, class DERIVED via sweepClassForRounds inside the
// shared apply (10 ⇒ 'combat': a new initiative roll, short rest, or long
// rest drain it early, whichever seam hits first). The PRIMARY RAW ender is
// the turn-END repeat save — blindnessDeafnessService, registered at
// navigationHandlers.applyOutgoingTurnEndPasses: at the end of each of its
// turns the target repeats the CON save, ending the spell on itself on a
// success (the flat clock is no longer the ONLY mechanism). The pre-fix
// ghost call carried no rounds — an immortal hold. The modal's own
// 'initiative-rolled' listener stays the in-modal primary clear for the
// caster's next combat, and the GM manual-remove lane stays available; the
// clock backstops both. The badge-click retry is gated to the holder's own
// turn by the same ruling (dispatchGatedRepeatSaveClick).
const EXPIRY_ROUNDS = 10;

// Payload props contract: blindnessDeafnessHandler is the SOLE producer and
// always ships the slot-derived maxTargets cap (level 2 → 1, +1 per slot
// level above 2) — no prop default: a mount without maxTargets would mean a
// payload the ladder lane never emits.
function BlindnessDeafnessModal({ combatSummary, attackerName, attackerPos, saveDc, campaignName, mapData, onClose, characters, featureName = 'Blindness/Deafness', rangeFeet = 120, maxTargets }) {
    const [selectedEffect, setSelectedEffect] = useState(null);
    const [affectedTargets, setAffectedTargets] = useState([]);
    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit idiom):
    // the external-clear terminal face + the once-per-face synchronous gate +
    // the live-queue mirror (the base's own ctxRef idiom). See the detector
    // comment below for the full stranding/falsifier law.
    const [clearedExternally, setClearedExternally] = useState(false);
    const clearedExternallyRaisedRef = useRef(false);
    const laneCtxRef = useRef(null);

    const effectOptions = getEffectOptions();

    // Single-source condition commit shared with the durable replayed-save
    // apply side (savePromptConsequence.js) — a reload-resolved prompt lands
    // byte-identical consequences to this mounted lane. setAffectedTargets
    // stays modal-local (it feeds the initiative-rolled nullifier below).
    const addConditionToCreature = useCallback((targetName, saveDcValue, effect, ctx) => {
        applyConditionConsequence(campaignName, {
            consequence: buildConditionConsequence({
                featureName,
                effect,
                dc: saveDcValue,
                ability: 'CON',
                attackerName,
                expiryRounds: EXPIRY_ROUNDS,
            }),
            conditionDef: effect,
            targetName,
            characters,
            combatSummary: ctx.combatSummary,
        });

        // B/D repeat-save marker (owner ruling 2026-12-18): the turn-end
        // consumer (blindnessDeafnessService) + the gated badge-click lane key
        // on this marker — the condition-commit stamper
        // (conditionSaveService.stampConditionMeta) carries only {dc, ability},
        // so the lane marker + provenance rides a merge write beside it (the
        // saveProcessing/grappler meta-merge pattern). Stamped ONLY when the
        // condition actually landed — an immunity/aura suppression leaves no
        // condition, and a marker without one would be fabricated state (the
        // consumer keys on bucket presence, so it stays inert either way).
        const applied = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
        const landed = Array.isArray(applied)
            && applied.some(c => String(c).toLowerCase() === String(effect.condition).toLowerCase());
        if (landed) {
            const meta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
            setRuntimeValue(targetName, 'activeConditionMeta', {
                ...meta,
                [effect.condition]: {
                    ...(meta[effect.condition] || {}),
                    [BLINDNESS_DEAFNESS_REPEAT_SAVE_MARKER]: { source: attackerName, featureName },
                },
            }, campaignName);
        }

        setAffectedTargets(prev => [...prev, { targetName, condition: effect.condition }]);
    }, [attackerName, campaignName, characters, featureName]);

    const handleSelectEffect = useCallback((effect) => {
        setSelectedEffect(effect);
    }, []);

    // Every selected target enters resolution (bug-blindnessdeafness-multi-
    // select-drops-targets-and-freezes-stacker): the old read of
    // `selected.values().next().value` resolved exactly ONE target, silently
    // discarding the rest AND never satisfying the base's allResolved gate
    // (results.length >= selected.size) — a buttonless overlay freeze. Loop
    // ctx.selected like the sibling SetConditionModal.handleApplyOverride,
    // enqueueing one auto-resolved NPC result / one player save prompt per
    // target so results+pending always converge on the selected count.
    const handleApplyOverride = useCallback((ctx) => {
        const effect = ctx.selectedEffect;
        if (!effect || ctx.selected.size === 0) return;
        ctx.setProcessing(true);

        const npcResults = [];
        const playerPrompts = [];

        ctx.selected.forEach(targetName => {
            const target = ctx.combatSummary.creatures.find(c => c.name === targetName);
            // fixpass#728 fleet canon (B4-1 ruling 2026-12-20): ONLY an exact
            // 'player' type takes the player-prompt branch — 'monster'-typed and
            // type-less targets auto-roll on the monster branch (the former
            // `type === 'npc'` allowlist misrouted both into the PLAYER prompt).
            const isNpc = !target || target.type !== 'player';

            if (isNpc) {
                const saveBonus = target?.saveBonuses?.con ?? 0;
                const roll1 = rollD20();
                const total = roll1 + saveBonus;
                const success = total >= saveDc;

                sendSaveResult(campaignName, targetName, {
                    promptId: utils.guid(),
                    success,
                    roll: roll1,
                    total,
                    saveBonus,
                    rawRolls: [roll1, roll1],
                });

                if (!success) {
                    addConditionToCreature(targetName, saveDc, effect, ctx);
                }

                npcResults.push({ targetName, success, roll: roll1, total, saveBonus });

                logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType: 'CON', success, total, rolls: [roll1], bonus: saveBonus });
            } else {
                const promptId = utils.guid();
                sendSavePrompt(campaignName, {
                    promptId,
                    targetName,
                    saveType: 'CON',
                    saveDc,
                    sourceName: attackerName,
                    // Durable outcome contract (bug-replayed-save-prompt-
                    // resolves-with-zero-consequences): rides the arrival key
                    // through a reload so the SavePromptModal resolve seam can
                    // land the condition/clock/rows via the shared apply even
                    // when this stacker has unmounted. The mounted lane stays
                    // the live consumer (base registers the promptIds in the
                    // live-listener registry) and is never double-applied.
                    consequence: buildConditionConsequence({
                        featureName,
                        effect,
                        dc: saveDc,
                        ability: 'CON',
                        attackerName,
                        expiryRounds: EXPIRY_ROUNDS,
                    }),
                });

                // No log row at arm time (bug-setconditionmodal-saves-logged-as-
                // caster-damage-rolls): the old placeholder stamped "total 0,
                // saveResult failure, formula 1d20 (waiting)" BEFORE the player
                // had rolled — a premature false verdict under either label.
                // Adjudication waits indefinitely; the honest save row lands at
                // the resolve seam below, matching SetConditionModal's arm-quiet
                // behavior.
                playerPrompts.push({ promptId, targetName });
            }
        });

        persistAndNotify(ctx.combatSummary, campaignName);

        ctx.setResults(npcResults);
        ctx.setPendingPrompts(playerPrompts);
    }, [campaignName, attackerName, saveDc, featureName, addConditionToCreature]);

    // fixpass#515 FACE-1: claimed-promptId ledger (fixpass#507 EyebiteEffectModal
    // idiom). The base forwards the render-snapshot ctx, so two save-results for
    // one promptId inside ONE flush would both pass the findIndex below and
    // double-resolve (duplicate result rows + double condition application).
    const claimedPromptIdsRef = useRef(new Set());

    const handleSaveResultOverride = useCallback((event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingIndex = ctx.pendingPrompts.findIndex(p => p.promptId === detail.promptId);
        if (pendingIndex === -1) return;

        // Claim SYNCHRONOUSLY before any side effect — the same-flush duplicate
        // dies here, so resolution happens exactly ONCE (the tail drain alone
        // cannot stop it: both handlers share the stale pendingPrompts closure
        // until React re-renders). No release path: this handler has no
        // abort-and-keep-pending branch — every outcome drains the prompt.
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);

        const pendingTarget = ctx.pendingPrompts[pendingIndex];
        const targetName = pendingTarget.targetName;
        const success = detail.success;

        if (!success && selectedEffect) {
            addConditionToCreature(targetName, saveDc, selectedEffect, ctx);
        }

        logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType: 'CON', success, total: detail.total ?? 0, rolls: [detail.roll ?? 0], bonus: detail.saveBonus ?? 0 });

        persistAndNotify(ctx.combatSummary, campaignName);

        ctx.setResults(prev => [...prev, { targetName, success, roll: detail.roll ?? 0, total: detail.total ?? 0, saveBonus: detail.saveBonus ?? 0 }]);
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [campaignName, attackerName, saveDc, featureName, addConditionToCreature, selectedEffect]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): the base
    // forwards the queue's un-rolled Dismiss broadcast here while processing;
    // drain the pending row with an honest neutral "dismissed — unaffected"
    // entry (no condition applied) + a save_dismissed log row, so the base's
    // all-resolved gate fires and the Done button appears instead of the
    // buttonless "Resolving CON saving throws…" freeze.
    const handleSaveDismissedOverride = useCallback((event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pending = ctx.pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        logSaveDismissed(campaignName, { casterName: attackerName, abilityName: featureName, targetName: pending.targetName, saveDc, saveType: 'CON', logPrefix: '[BlindnessDeafnessModal]' });

        ctx.setResults(prev => [...prev, dismissedNoEffectResult(pending.targetName)]);
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [campaignName, attackerName, saveDc, featureName]);

    // fixpass#871 (:1127 BATCH-4 fleet — #816 retire-echo honest-exit): the
    // admin-clear / campaign-DELETE lanes null-echo every live savePrompt-*
    // key before the wipe (campaigns-admin.js publishPromptRetireEchoes) and
    // SavePromptModal retires its queued prompt SILENTLY on that echo — no
    // save-result / save-dismissed reaches this producer, so the pending row
    // used to strand the "Waiting for save roll..." face and the base's
    // all-resolved gate forever (the buttonless freeze). Detection rides the
    // ONE shared campaign SSE connection (Subscriber; never a second
    // EventSource). A normal save can NEVER false-positive: the drain runs
    // synchronously on the window event BEFORE SavePromptModal's clearPrompt
    // DELETE publishes the cleared-key echo, and laneCtxRef mirrors the
    // base's re-rendered LIVE queue — the membership check misses a drained
    // prompt (the #816 falsifier, pinned per-face). Honest exit: refuse-drain
    // through this file's own row vocabulary (refusal row + save_refused log
    // row + queue drain) + the TERMINAL Cancel-only face (renderActions gates
    // Done off; no condition applied).
    const handlePromptRetireEcho = useCallback((event) => {
        const keySuffix = parseRetiredSavePromptEcho(event, campaignName);
        if (!keySuffix) return;
        const ctx = laneCtxRef.current;
        const orphaned = findPendingSavePromptByKeySuffix(ctx?.pendingPrompts, keySuffix);
        if (!orphaned) return;

        console.error(`[BlindnessDeafnessModal] External clear detected — the save prompt for ${orphaned.targetName} can no longer be answered; refusing the stranded prompt.`);
        ctx.setResults(prev => (prev.some(r => r.targetName === orphaned.targetName) ? prev : [...prev, refusedNoEffectResult(orphaned.targetName)]));
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== orphaned.promptId));
        logSaveRefusedExternally(campaignName, { casterName: attackerName, abilityName: featureName, targetName: orphaned.targetName, saveDc, saveType: 'CON', logPrefix: '[BlindnessDeafnessModal]' });

        if (!clearedExternallyRaisedRef.current) {
            clearedExternallyRaisedRef.current = true;
            // The face's durable record (the terminal face renders no summary —
            // face-3 discipline): the external cause + the terminal posture.
            addEntry(campaignName, {
                type: 'automation',
                automationType: 'save_refused',
                characterName: attackerName,
                abilityName: featureName,
                description: `${featureName} — the campaign was cleared or deleted externally while a save prompt was in flight. The outstanding prompt(s) were refused with no effect. No condition was applied.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[BlindnessDeafnessModal] Error logging external-clear refusal:', e); });
            setClearedExternally(true);
        }
    }, [campaignName, attackerName, featureName, saveDc]);

    const effectLabel = selectedEffect ? selectedEffect.label : '';

    useEffect(() => {
        const handleInitiativeRolled = (e) => {
            if (!e.detail || !e.detail.characterName) return;
            const rollingName = utils.getName(e.detail.characterName);
            const casterName = utils.getName(attackerName);
            if (rollingName !== casterName) return;

            const conditionsToRemove = [];

            affectedTargets.forEach(({ targetName: tName, condition }) => {
                const storedConditions = getRuntimeValue(tName, 'activeConditions') || [];
                const filtered = storedConditions.filter(c => String(c).toLowerCase() !== condition);
                setRuntimeValue(tName, 'activeConditions', filtered, campaignName);

                conditionsToRemove.push(condition);
            });

            if (conditionsToRemove.length > 0) {
                addEntry(campaignName, {
                    type: 'condition',
                    action: 'removed',
                    characterName: attackerName,
                    condition: conditionsToRemove.join(' & '),
                    reason: 'Initiative rolled - new combat',
                    sourceName: attackerName,
                    timestamp: Date.now(),
                }).catch((e) => { console.error('[BlindnessDeafness] Initiative clear error:', e); });
            }

            setAffectedTargets([]);
        };

        window.addEventListener('initiative-rolled', handleInitiativeRolled);
        return () => {
            window.removeEventListener('initiative-rolled', handleInitiativeRolled);
        };
    }, [attackerName, campaignName, affectedTargets]);

    const renderBody = (ctx) => {
        // fixpass#871: mirror the base's fresh ctx during render (the base's
        // own ctxRef idiom) — the retire-echo detector reads the LIVE queue
        // from here, never a stale closure.
        laneCtxRef.current = ctx;
        if (!ctx.selectedEffect) {
            return (
                <>
                    <p>Choose an effect for the target:</p>
                    <div className="blindness-deafness-effects-list">
                        {effectOptions.map(effect => (
                            <button
                                key={effect.key}
                                className="blindness-deafness-effect-btn"
                                onClick={() => handleSelectEffect(effect)}
                                type="button"
                            >
                                <strong>{effect.label}</strong>
                                <span className="blindness-deafness-effect-desc">
                                    {effect.key === 'blinded' && 'Target is blinded'}
                                    {effect.key === 'deafened' && 'Target is deafened'}
                                </span>
                            </button>
                        ))}
                    </div>
                </>
            );
        }

        if (!ctx.processing) {
            return (
                <>
                    <p>Effect: <strong>{effectLabel}</strong>. Select a creature within {rangeFeet} feet. It must make a <strong>CON</strong> saving throw (DC {saveDc}) or be affected.</p>
                    <p className="sp-note">Targets selected: {ctx.selected.size}/{ctx.eligibleTargets.length}{Number.isFinite(maxTargets) ? ` (max ${maxTargets})` : ''}</p>
                    {renderTargetList({ eligibleTargets: ctx.eligibleTargets, selected: ctx.selected, toggleTarget: ctx.toggleTarget, maxTargets })}
                </>
            );
        }

        return (
            <>
                {clearedExternally && (
                    <p className="sp-note sp-note-danger" role="alert" data-testid="external-clear-refusal">
                        <i className="fa-solid fa-triangle-exclamation"></i> The campaign state was cleared or deleted externally while a save was in flight. The prompt(s) that could no longer be answered were refused with no effect.
                    </p>
                )}
                <p>Resolving CON saving throws (DC {saveDc}) for <strong>{effectLabel}</strong>...</p>
                <div className="abjure-results-list">
                    {ctx.results.map(r => (
                        <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                            <strong>{r.targetName}</strong>: {r.refused ? 'Save refused — no effect' : r.dismissed ? 'Save dismissed — unaffected' : r.success ? 'Saved — unaffected' : `Failed — ${effectLabel}!`}{!r.dismissed && !r.refused && typeof r.roll === 'number' && <> (Roll: {r.roll}{r.saveBonus !== 0 ? ' +' + r.saveBonus : ''} = {r.total})</>}
                        </div>
                    ))}
                    {ctx.pendingPrompts.map(p => (
                        <div key={p.promptId} className="abjure-result abjure-result-pending">
                            <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
                        </div>
                    ))}
                </div>
                {ctx.allResolved && !clearedExternally && (
                    <p className="sp-note blindness-deafness-resolved-note">All targets resolved.</p>
                )}
            </>
        );
    };

    const renderActions = (ctx) => {
        // fixpass#871: the external-clear face is TERMINAL Cancel-only — the
        // landed zero-progress doctrine gates Retry off, and the Done path
        // (allResolved) never presents for a refused cast.
        if (clearedExternally) {
            return (
                <button className="sp-dismiss-btn" onClick={onClose} type="button">
                    Cancel
                </button>
            );
        }
        if (!ctx.processing) {
            if (!ctx.selectedEffect) {
                return (
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">
                        Cancel
                    </button>
                );
            }
            return (
                <>
                    <button className="sp-roll-btn" onClick={ctx.handleApply} disabled={ctx.selected.size === 0} type="button">
                        <i className="fa-solid fa-dice-d20"></i> {featureName} ({ctx.selected.size} target{ctx.selected.size !== 1 ? 's' : ''})
                    </button>
                    <button className="sp-dismiss-btn" onClick={() => setSelectedEffect(null)} type="button">
                        Back
                    </button>
                    <button className="sp-dismiss-btn" onClick={onClose} type="button">
                        Cancel
                    </button>
                </>
            );
        }

        if (ctx.allResolved) {
            return (
                <button className="sp-roll-btn" onClick={onClose} type="button">
                    Done
                </button>
            );
        }

        return null;
    };

    const extraState = { selectedEffect, setSelectedEffect };

    return (
        <>
            <AreaEffectTargetModalBase
                combatSummary={combatSummary}
                attackerName={attackerName}
                attackerPos={attackerPos}
                saveDc={saveDc}
                campaignName={campaignName}
                mapData={mapData}
                featureName={featureName}
                saveType="CON"
                rangeFeet={rangeFeet}
                onClose={onClose}
                characters={characters}
                icon="fa-solid fa-eye"
                maxTargets={maxTargets}
                handleApplyOverride={handleApplyOverride}
                handleSaveResultOverride={handleSaveResultOverride}
                handleSaveDismissedOverride={handleSaveDismissedOverride}
                extraState={extraState}
                renderBody={renderBody}
                renderActions={renderActions}
            />
            {/* fixpass#871: the prompt-retire-echo detection lane rides the ONE
                shared campaign SSE connection (sseClient multiplexes) and stays
                mounted for the modal's whole life — subsequent orphan echoes
                drain one prompt each against the live queue while the terminal
                face stands. */}
            <Subscriber campaignName={campaignName} handleEvent={handlePromptRetireEcho} />
        </>
    );
}

export default BlindnessDeafnessModal;
