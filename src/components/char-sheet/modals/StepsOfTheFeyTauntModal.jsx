import { useState, useEffect, useRef } from 'react';
import CreatureSelectionModal from './shared/CreatureSelectionModal.jsx';
import { createSaveListener, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { setTempHp } from '../../../services/automation/handlers/buffs/tempHpService.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { getCombatContext, getTargetFromAttacker } from '../../../services/rules/combat/damageUtils.js';
import { applyTeleportTokenMove } from '../../../services/combat/teleportService.js';
import { sanitizeHtml } from '../../../services/ui/sanitize.js';
import '../CharSheet.css';
import './StepsOfTheFeyTauntModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../services/combat/conditions/targetEffectsBucket.js'

function StepsOfTheFeyTauntModal({ mode, title, targets, action, playerStats, campaignName, saveDc, featureName, newCount, freeCastCountKey, unlimited, onClose }) {
    const [applied, setApplied] = useState(false);
    const [result, setResult] = useState(null);
    const [choice, setChoice] = useState(null);

    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom — B-sev-3
    // modal-local commit-face fleet, the filed ⚠ line test-maintain-backlog.md
    // :1373): ONE latch guards ALL SEVEN commit faces (applyBewitchingFreeCast,
    // applyRefreshingStep, applyDisappearingStep, handleSkip, handleFreeCastSkip,
    // handleTauntConfirm, handleDreadfulConfirm) — the #524 A8 /
    // CombatSuperiorityModal multi-leg shape. The trace proves ONE shared state
    // machine: every face awaits applyMistyStepTokenMove (all 7 — getCombatContext
    // + applyTeleportTokenMove; a same-tick double-press DOUBLE-TELEPORTS the
    // token and double-logs the move row), 4 of 7 also await decrementCount, and
    // all 7 end in setResult/setApplied. The taunt/dreadful picker exposes Confirm
    // AND Skip in the same tick, and the picker's own #520 latch guards only its
    // Confirm CTA — its Skip button and Escape lane call onSkip raw, and here
    // onSkip (handleSkip) IS a commit face — so per-face latches would not cover
    // the cross-press. State drives the commit faces' disabled + the committed
    // note (plus confirmDisabled on both pickers, the picker's existing prop for
    // in-flight hosts); the ref guards same-tick re-entry — the only guard in the
    // pre-re-render window. The confirm views' Cancel stays live: it is a pure
    // zero-write navigation (setChoice(null)), the picker's own zero-write-dismiss
    // law shape — every face it can navigate TO is ref-guarded + disabled.
    // The bewitching chooser's Decline face joins the same latch as a REJECT
    // face (filed ⚠ backlog line): it is NOT one of the seven commit faces and
    // NOT the zero-write Cancel class — it WRITES (a declined row + onClose).
    // Left live during an in-flight free-cast dispatch it unmounted the modal
    // while the applyMistyStepTokenMove chain's writes (getCombatContext +
    // applyTeleportTokenMove — two awaited round-trips) still landed, so a
    // "declined — no free Misty Step cast" row COEXISTED with the cast row
    // (contradictory records for one cast). Now ref-guarded + disabled on the
    // same latch (#522 CalmEmotions "dismiss face inert during dispatch"
    // precedent); the Cancel zero-write law is untouched.
    // Release assessment (#519 discipline — ALL SEVEN HOLD, WeaponKindMasteryModal
    // precedent): NOTHING in any awaited chain can reject — setRuntimeValue is a
    // sync mirror write returning undefined (the campaign branch returns a
    // .catch'd fetch promise), getCombatContext is lenient (null on transport
    // fault), applyTeleportTokenMove degrades every failure to {moved:false},
    // every addEntry/logSaveDismissed is inline-.catch'd, and waitForSaveResult
    // resolves on window events — and no face carries an error/retry face, so
    // there is nothing to release into: a resolved dispatch commits, the result
    // view replaces the chooser on settle (terminal), and the hosts unmount only
    // via onClose.
    const [dispatched, setDispatched] = useState(false);
    const dispatchedRef = useRef(false);

    // fix#145 family (ledger run2#257): every 'save-result' listener registered
    // by waitForSaveResult on the taunting/dreadful confirm lanes is tracked in
    // this listener ledger and drained on unmount. Pre-fix the anonymous handlers
    // self-removed ONLY when the matching event arrived — closing the modal (parent
    // setStepsOfTheFeyTauntModal(null), navigation, clobber by a newer modal)
    // while saves were pending left stale handlers live on window forever, where a
    // late save-result resolved the dead promise and ran setResult/setApplied and
    // side effects against unmounted state.
    const listenerLedgerRef = useRef([]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    useEffect(() => () => {
        // Entries are {type, handler} pairs (save-dismissed sweep family,
        // 2026-11-05): the ledger holds BOTH the save-result handler and its
        // save-dismissed companion, each removed under its own event type.
        listenerLedgerRef.current.forEach(({ type, handler }) =>
            window.removeEventListener(type, handler));
        listenerLedgerRef.current = [];
    }, []);

    const playerName = playerStats.name;
    // CLA-037: Bewitching Magic rides this modal with NO uses limit — unlimited
    // keeps every lane selectable and decrementCount a no-op (no freeCastCountKey).
    const isBewitching = mode === 'bewitchingMagic';
    const hasUses = unlimited === true || newCount > 0;

    const remainingText = unlimited === true ? 'unlimited — no uses limit' : `${newCount} remaining`;

    // L5-003 §8.1 teleport token-move seam, shared by EVERY committing leg
    // (mirrors tempTeleportHandler.applyPlainTeleport): with enforcement +
    // tokenMoving ON and the caster armed on a placed target token, Misty
    // Step's 30-ft destination resolves honestly via teleportService and the
    // move is broadcast to open maps. Enforcement off / gridless / no target
    // ⇒ moved:false and each leg keeps its pre-seam "(GM-positioned)" prose
    // byte-identical.
    const applyMistyStepTokenMove = async (stepName) => {
        const cs = await getCombatContext(campaignName);
        const anchor = getTargetFromAttacker(cs, playerName);
        const move = await applyTeleportTokenMove({
            campaignName,
            mapName: null,
            creatureName: playerName,
            anchorName: anchor?.name || null,
            maxFeet: 30,
        });
        if (move.moved) {
            addEntry(campaignName, {
                type: 'automation',
                characterName: playerName,
                automationType: 'teleport_token_move',
                name: stepName,
                description: `${stepName}: token relocated (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}) within 30 feet.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[stepsOfTheFey] Error logging token move:', e); });
        }
        return move;
    };

    const movedClause = (move) => `Token moved (${move.from.gridX},${move.from.gridY}) → (${move.to.gridX},${move.to.gridY}) — ${Math.round(move.distanceFeet)} ft.`;

    const mistyStepProse = (move) => move.moved
        ? `teleporting up to 30 feet to an unoccupied space they can see. ${movedClause(move)}`
        : 'teleporting up to 30 feet to an unoccupied space they can see (GM-positioned).';

    const logFreeCast = async (extraNote, stepName) => {
        const move = await applyMistyStepTokenMove(stepName || featureName);
        const logDescription = `${playerName} cast Misty Step for free via ${featureName} — no spell slot consumed — ${mistyStepProse(move)}`;
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: extraNote ? `${logDescription} ${extraNote}` : logDescription,
            freeCastsUnlimited: unlimited === true || undefined,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[bewitchingMagic] Error logging free cast:', e); });
        return move;
    };

    const applyBewitchingFreeCast = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const move = await logFreeCast('');
        setResult({ description: `${featureName}: Cast Misty Step without expending a spell slot (${remainingText}). Teleport up to 30 feet${move.moved ? ` — ${movedClause(move)}` : ' — GM positions the token.'}` });
        setApplied(true);
    };

    const declineBewitching = () => {
        // Latched (shared latch — REJECT face, not a commit face): an in-flight
        // committed dispatch owns the choice, so a declined row would COEXIST
        // with the cast row and the onClose unmount would orphan the mid-await
        // chain whose writes still land. The ref covers the same-tick
        // pre-re-render window in BOTH orders (commit-then-Decline stands down
        // here; Decline-then-commit latches so the commit face stands down);
        // the button's disabled={dispatched} covers the post-render latency
        // window (#522 CalmEmotions precedent).
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        addEntry(campaignName, {
            type: 'automation',
            characterName: playerName,
            abilityName: featureName,
            automationType: action?.automation?.type || 'bewitching_magic',
            automationDetail: 'bewitching_magic_declined',
            reason: 'player declined the free Misty Step',
            description: `${featureName} declined — no free Misty Step cast.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[bewitchingMagic] Error logging decline:', e); });
        onClose();
    };

    const options = [
        {
            key: 'refreshing',
            label: 'Refreshing Step',
            icon: 'fa-heart-pulse',
            description: 'Gain 1d10 Temporary Hit Points.',
        },
        {
            key: 'taunting',
            label: 'Taunting Step',
            icon: 'fa-wand-sparkles',
            description: 'Creatures within 5 ft must make a WIS save or have Disadvantage on attack rolls against creatures other than you.',
        },
        {
            key: 'disappearing',
            label: 'Disappearing Step',
            icon: 'fa-eye-slash',
            description: 'You have the Invisible condition until the start of your next turn.',
        },
        {
            key: 'dreadful',
            label: 'Dreadful Step',
            icon: 'fa-brain',
            description: 'Creatures within 5 ft must make a WIS save (DC ' + saveDc + ') or take 2d10 Psychic damage.',
        },
    ];

    const handleChoice = (selectedKey) => {
        setChoice(selectedKey);
    };

    const handleCancel = () => {
        setChoice(null);
    };

    // Text-vs-write honesty (pin pass #258): decrementCount is the sole writer of the
    // uses counter, so the '(N remaining)' display suffix is its RETURN value — lanes
    // append the suffix only when a decrement write actually landed. With a null
    // freeCastCountKey the lane resolves with NO count text (previously the result
    // claimed '(newCount-1) remaining' while writing nothing). Defensive branch only
    // today: both live producers always pass the key (stepsOfTheFeyHandler.js:69,
    // mistyEscapeHandler.js:59) — latent display fix, zero live behavior change.
    const decrementCount = async () => {
        if (freeCastCountKey) {
            const remaining = newCount - 1;
            await setRuntimeValue(playerName, freeCastCountKey, remaining, campaignName);
            return ` (${remaining} remaining)`;
        }
        return '';
    };

    const applyRefreshingStep = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const remainingSuffix = await decrementCount();
        const tempHpRoll = Math.floor(Math.random() * 10) + 1;
        setTempHp(playerName, tempHpRoll, campaignName);
        // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
        // digest #7; ruling 4.5 conversion — composite split): the grant rides
        // temp_hp with the family's canonical stamps; the ability_use row
        // below keeps the free-cast event (sibling row — no context lost).
        addEntry(campaignName, {
            type: 'temp_hp',
            targetName: playerName,
            amount: tempHpRoll,
            sourceName: featureName,
            description: `${playerName} gained ${tempHpRoll} Temporary Hit Points from ${featureName}'s Refreshing Step.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[stepsOfTheFey] Error logging refreshing step temp HP:', e); });
        const move = await applyMistyStepTokenMove('Refreshing Step');

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Refreshing Step',
            description: `${playerName} cast Misty Step for free via ${featureName} — no spell slot consumed — ${mistyStepProse(move)} Refreshing Step: ${playerName} gained ${tempHpRoll} Temporary Hit Points.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[stepsOfTheFey] Error logging refreshing step:', e); });

        const description = `${featureName}: Cast Misty Step without expending a spell slot${remainingSuffix}.<br/><br/><b>Refreshing Step:</b> Gained ${tempHpRoll} Temporary Hit Points.${move.moved ? ` ${movedClause(move)}` : ''}`;
        setResult({ description });
        setApplied(true);
    };

    const applyDisappearingStep = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const remainingSuffix = await decrementCount();
        const storedConditions = getRuntimeValue(playerName, 'activeConditions', campaignName) || [];
        const conditions = Array.isArray(storedConditions) ? storedConditions : [];
        if (!conditions.some(c => String(c).toLowerCase() === 'invisible')) {
            await setRuntimeValue(playerName, 'activeConditions', [...conditions, 'invisible'], campaignName);
        }

        addExpiration({ attackerName: playerName, targetName: playerName, effects: [
            { type: 'condition', condition: 'invisible' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

        const move = await applyMistyStepTokenMove('Disappearing Step');

        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Disappearing Step',
            description: `${playerName} cast Misty Step for free via ${featureName} — no spell slot consumed — ${mistyStepProse(move)} Disappearing Step: ${playerName} has the Invisible condition until the start of ${playerName}'s next turn.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[stepsOfTheFey] Error logging disappearing step:', e); });

        const description = `${featureName}: Cast Misty Step without expending a spell slot${remainingSuffix}.<br/><br/><b>Disappearing Step:</b> You have the Invisible condition until the start of your next turn.${move.moved ? ` ${movedClause(move)}` : ''}`;
        setResult({ description });
        setApplied(true);
    };

    const handleSkip = async () => {
        // CLA-037: every resolution logs — the taunting/dreadful chooser-skip
        // resolves the free cast exactly like handleFreeCastSkip, so it shares
        // its §8.1 token-move seam and its every-resolution-logs row. Pre-fix
        // this lane set the free-cast result prose only — no log row, no seam
        // call (a resolution the log never saw; the claimed teleport never
        // resolved through teleportService).
        // Label the feature actually being acted on: the skipped CHOICE
        // (handleSkip is only reachable from the taunting/dreadful choosers),
        // mirroring the hardcoded labels in handleTauntConfirm/handleDreadfulConfirm.
        // Latched (shared 7-face latch): this face is reachable from the
        // picker's UN-latched Skip button AND its Escape lane (the picker's
        // #520 latch guards only its Confirm CTA), and from a cross-press
        // against handleTauntConfirm/handleDreadfulConfirm in the same tick.
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const modeLabel = choice === 'dreadful' ? 'Dreadful Step' : 'Taunting Step';
        const move = await applyMistyStepTokenMove(featureName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${playerName} cast Misty Step for free via ${featureName} — no spell slot consumed — ${mistyStepProse(move)}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[stepsOfTheFey] Error logging chooser skip:', e); });
        const description = `${featureName}: Cast Misty Step without expending a spell slot (${newCount} remaining).<br/><br/><b>${modeLabel}:</b> No targets selected.${move.moved ? ` ${movedClause(move)}` : ''}`;
        setResult({ description });
        setApplied(true);
    };

    const handleFreeCastSkip = async () => {
        // CLA-037: every resolution logs — the plain free-cast lane previously set
        // result text only, violating the app-wide "every automation must log" rule.
        // Latched (shared 7-face latch; also guards the handleSkipChoice wrapper).
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const move = await applyMistyStepTokenMove(featureName);
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${playerName} cast Misty Step for free via ${featureName} — no spell slot consumed — ${mistyStepProse(move)}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[stepsOfTheFey] Error logging free cast:', e); });
        const description = `${featureName}: Cast Misty Step without expending a spell slot (${remainingText}).${move.moved ? ` ${movedClause(move)}` : ''}`;
        setResult({ description });
        setApplied(true);
    };

    const handleSkipChoice = () => {
        handleFreeCastSkip();
    };

    // Shared by BOTH save lanes (taunting + dreadful) — one registration site,
    // symmetric removal on both paths: arrival (self-remove + untrack, keeping the
    // existing one-shot semantics) and unmount (drain via listenerLedgerRef).
    // removeEventListener is idempotent, so the two paths can never double-fire an
    // error; splicing on arrival means the unmount drain only ever sees truly
    // pending handlers.
    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): the lane used
    // to await Promise.all(save-result) forever when the GM Dismissed an
    // un-rolled prompt (dismiss doctrine — a dismissed save never resolves as
    // a save-result). The companion resolve reports {dismissed:true} so the
    // lane treats the target as UNAFFECTED — a NEUTRAL outcome, NOT a failure
    // (no condition/damage on an un-rolled save).
    const waitForSaveResult = (targetName, promptId) => new Promise((resolve) => {
        const untrack = (type, handler) => {
            const index = listenerLedgerRef.current
                .findIndex(entry => entry.type === type && entry.handler === handler);
            if (index >= 0) listenerLedgerRef.current.splice(index, 1);
        };
        const handleSaveResult = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);
            resolve({ targetName, success: event.detail.success });
        };
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);
            resolve({ targetName, success: true, dismissed: true });
        };
        listenerLedgerRef.current.push(
            { type: 'save-result', handler: handleSaveResult },
            { type: 'save-dismissed', handler: handleSaveDismissed },
        );
        window.addEventListener('save-result', handleSaveResult);
        window.addEventListener('save-dismissed', handleSaveDismissed);
    });

    const handleTauntConfirm = async (selectedTargets) => {
        // Latched (shared 7-face latch): the picker's own #520 latch guards this
        // CTA against a same-face double-press, but NOT the cross-press — Skip/
        // Escape first (handleSkip) leaves the picker's latch untouched, and its
        // confirmDisabled face only lands post-render. The ref covers the
        // same-tick window.
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const remainingSuffix = await decrementCount();
        const move = await applyMistyStepTokenMove('Taunting Step');
        const promptIds = [];

        for (const target of selectedTargets) {
            const targetName = target.name || target;
            const { promptId } = createSaveListener(campaignName, {
                targetName,
                saveType: 'WIS',
                saveDc,
            });
            promptIds.push({ targetName, promptId });

            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: featureName,
                description: `${featureName} triggered — ${targetName} must make WIS save (DC ${saveDc}) or have Disadvantage on attack rolls against creatures other than ${playerName}.`,
                promptId,
            }).catch((e) => { console.error("[stepsOfTheFey] Error:", e); });
        }

        const saveResults = await Promise.all(
            promptIds.map(({ targetName, promptId }) => waitForSaveResult(targetName, promptId))
        );

        let failedCount = 0;
        let savedCount = 0;
        let dismissedCount = 0;

        for (const { targetName, success, dismissed } of saveResults) {
            if (dismissed) {
                // Neutral dismiss outcome: no effect applied, honest log row.
                dismissedCount++;
                await logSaveDismissed(campaignName, { casterName: playerName, abilityName: featureName, targetName, saveDc, saveType: 'WIS', logPrefix: '[stepsOfTheFey]' });
                continue;
            }
            if (success) {
                savedCount++;
                addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    rollType: `save-${action.automation.type}`,
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: true,
                    description: `${targetName} succeeded on WIS save from ${featureName}. No effect.`,
                }).catch((e) => { console.error("[stepsOfTheFey] Error:", e); });
            } else {
                failedCount++;

                const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
                const tauntingEffect = {
                    effect: 'taunting_step',
                    target: targetName,
                    source: playerName,
                    duration: 'until_start_of_next_turn',
                    timestamp: Date.now(),
                };
                const effects = [...storedEffects];
                const existingIndex = effects.findIndex(
                    te => te.effect === 'taunting_step' && te.target === targetName
                );
                if (existingIndex >= 0) {
                    effects[existingIndex] = tauntingEffect;
                } else {
                    effects.push(tauntingEffect);
                }
                await writeTargetEffectsBucket(effects, campaignName);

                addExpiration({ attackerName: playerName, targetName, effects: [
                    { type: 'remove_target_effect', effectKey: 'taunting_step', source: playerName, target: targetName }
                ], campaignName, rounds: undefined, expireOnCreatureName: playerName });

                addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    rollType: `save-${action.automation.type}`,
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: false,
                    description: `${targetName} failed WIS save. ${targetName} has Disadvantage on attack rolls against creatures other than ${playerName} until start of ${playerName}'s next turn.`,
                }).catch((e) => { console.error("[stepsOfTheFey] Error:", e); });

            }
        }

        const description = `${featureName}: Cast Misty Step without expending a spell slot${remainingSuffix}.<br/><br/><b>Taunting Step:</b> ${selectedTargets.length} creature(s) targeted. ${failedCount} failed save — Disadvantage on attack rolls vs others. ${savedCount} saved.${dismissedCount > 0 ? ` ${dismissedCount} dismissed — no effect.` : ''}${move.moved ? ` ${movedClause(move)}` : ''}`;
        setResult({ description });
        setApplied(true);
    };

    const handleDreadfulConfirm = async (selectedTargets) => {
        // Latched (shared 7-face latch) — same cross-press reasoning as
        // handleTauntConfirm.
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setDispatched(true);
        const remainingSuffix = await decrementCount();
        const move = await applyMistyStepTokenMove('Dreadful Step');
        const promptIds = [];
        const combatContext = await getCombatContext(campaignName);
        const characters = combatContext?.creatures || [];

        for (const target of selectedTargets) {
            const targetName = target.name || target;
            const { promptId } = createSaveListener(campaignName, {
                targetName,
                saveType: 'WIS',
                saveDc,
            });
            promptIds.push({ targetName, promptId });

            addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: featureName,
                description: `${featureName} triggered — ${targetName} must make WIS save (DC ${saveDc}) or take 2d10 Psychic damage.`,
                promptId,
            }).catch((e) => { console.error("[dreadfulStep] Error:", e); });
        }

        const saveResults = await Promise.all(
            promptIds.map(({ targetName, promptId }) => waitForSaveResult(targetName, promptId))
        );

        let failedCount = 0;
        let savedCount = 0;
        let dismissedCount = 0;
        let totalDamage = 0;

        for (const { targetName, success, dismissed } of saveResults) {
            if (dismissed) {
                // Neutral dismiss outcome: no damage, honest log row.
                dismissedCount++;
                await logSaveDismissed(campaignName, { casterName: playerName, abilityName: featureName, targetName, saveDc, saveType: 'WIS', logPrefix: '[dreadfulStep]' });
                continue;
            }
            if (success) {
                savedCount++;
                addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    rollType: `save-${action.automation.type}`,
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: true,
                    description: `${targetName} succeeded on WIS save from ${featureName}. No effect.`,
                }).catch((e) => { console.error("[dreadfulStep] Error:", e); });
            } else {
                failedCount++;
                const damageRoll = Math.floor(Math.random() * 10) + 1 + Math.floor(Math.random() * 10) + 1;
                totalDamage += damageRoll;

                if (combatContext?.creatures) {
                    applyDamageToTarget(combatContext, targetName, damageRoll, ['Psychic'], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
                }

                addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    rollType: `save-${action.automation.type}`,
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: false,
                    description: `${targetName} failed WIS save. ${targetName} takes ${damageRoll} Psychic damage.`,
                }).catch((e) => { console.error("[dreadfulStep] Error:", e); });

            }
        }

        const description = `${featureName}: Cast Misty Step without expending a spell slot${remainingSuffix}.<br/><br/><b>Dreadful Step:</b> ${selectedTargets.length} creature(s) targeted. ${failedCount} failed save — ${totalDamage} Psychic damage. ${savedCount} saved.${dismissedCount > 0 ? ` ${dismissedCount} dismissed — no effect.` : ''}${move.moved ? ` ${movedClause(move)}` : ''}`;
        setResult({ description });
        setApplied(true);
    };

    const renderBewitchingChoice = () => (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-wand-sparkles"></i> {title || featureName}
                </div>
                <div className="sp-body">
                    <p>Cast <b>Misty Step</b> without expending a spell slot?</p>
                    <p>Bewitching Magic has no uses limit — the free teleport is always available after a qualifying cast. Teleport up to 30 feet — GM positions the token.</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the cast face AND Decline are inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={applyBewitchingFreeCast} disabled={dispatched} data-testid="bewitching-free-cast-btn" type="button">
                        <i className="fa-solid fa-wand-sparkles"></i> Misty Step (free cast)
                    </button>
                    <button className="sp-dismiss-btn" onClick={declineBewitching} disabled={dispatched} type="button">Decline</button>
                </div>
            </div>
        </div>
    );

    const renderChoiceStep = () => (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className={`fa-solid fa-wand-sparkles`}></i> {title || featureName}
                </div>
                <div className="sp-body">
                    <p>Choose how you use <b>{title || featureName}</b>:</p>
                    <div className="fey-taunt-options">
                        {options.map(option => (
                            <div
                                key={option.key}
                                className={`fey-taunt-option${hasUses ? ' clickable' : ' disabled'}`}
                                data-testid={`step-option-${option.key}`}
                                onClick={hasUses ? () => handleChoice(option.key) : undefined}
                            >
                                <div className="fey-taunt-option-header">
                                    <i className={`fa-solid ${option.icon} fey-taunt-option-icon`}></i>
                                    <strong>{option.label}</strong>
                                </div>
                                <div className="fey-taunt-option-desc">{option.description}</div>
                            </div>
                        ))}
                        {!hasUses && (
                            <p className="fey-taunt-no-uses">
                                No uses remaining — finish a Long Rest to regain.
                            </p>
                        )}
                    </div>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the free-cast Skip is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-dismiss-btn" onClick={handleSkipChoice} disabled={dispatched} type="button">{mode === 'mistyEscape' || title === 'Bewitching Magic' ? 'Misty Step only (free cast)' : 'Skip'}</button>
                </div>
            </div>
        </div>
    );

    const renderDisappearingConfirm = () => (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-eye-slash"></i> {title || featureName}
                </div>
                <div className="sp-body">
                    <p>Use <b>Disappearing Step</b>?</p>
                    <p className="fey-taunt-confirm-detail">You gain the Invisible condition until the start of your next turn.</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the accept face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={applyDisappearingStep} disabled={dispatched}>
                        <i className="fa-solid fa-eye-slash"></i> Disappear
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                </div>
            </div>
        </div>
    );

    const renderRefreshingConfirm = () => (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-heart-pulse"></i> {title || featureName}
                </div>
                <div className="sp-body">
                    <p>Use <b>Refreshing Step</b>?</p>
                    <p className="fey-taunt-confirm-detail">You gain 1d10 Temporary Hit Points.</p>
                    {/* Family committed-note (generic face): the committed
                        dispatch is why the accept face is inert. */}
                    {dispatched && (
                        <p className="sp-note">
                            Effects are being applied — this choice is already committed.
                        </p>
                    )}
                </div>
                <div className="sp-actions">
                    <button className="sp-roll-btn" onClick={applyRefreshingStep} disabled={dispatched}>
                        <i className="fa-solid fa-heart-pulse"></i> Refresh
                    </button>
                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                </div>
            </div>
        </div>
    );

    const renderDreadfulConfirm = () => (
        <CreatureSelectionModal
            title={title || featureName}
            icon="fa-brain"
            targets={targets}
            description={`Creatures within 5 feet of the space you left or appear in must make a WIS save (DC ${saveDc}) or take 2d10 Psychic damage.`}
            note="Dreadful Step: Select creatures to target."
            confirmLabel="Dreadful"
            confirmIcon="fa-brain"
            // confirmDisabled (the picker's existing in-flight-host prop): after
            // a modal-level dispatch (e.g. the picker's own Skip → handleSkip)
            // the Confirm CTA goes inert post-render — the picker's internal
            // #520 latch only covers its own Confirm lane.
            confirmDisabled={dispatched}
            onConfirm={handleDreadfulConfirm}
            onSkip={handleSkip}
        />
    );

    const renderTauntConfirm = () => (
        <CreatureSelectionModal
            title={title || featureName}
            icon="fa-wand-sparkles"
            targets={targets}
            description="Creatures within 5 feet of the space you left must make a WIS save or have Disadvantage on attack rolls against creatures other than you."
            note="Taunting Step: Select creatures to taunt."
            confirmLabel="Taunt"
            confirmIcon="fa-wand-sparkles"
            // confirmDisabled — same in-flight-host face as renderDreadfulConfirm.
            confirmDisabled={dispatched}
            onConfirm={handleTauntConfirm}
            onSkip={handleSkip}
        />
    );

    if (applied && result) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-wand-sparkles"></i> {title || featureName}
                    </div>
                    {/* sanitizeHtml wrap (fixpass⚠#10 shape, fixpass#31 discovery — Wave B
                        SANITIZE bucket): result.description is a local template with
                        intentional <br/><br/><b> markup around the data-derived featureName
                        and modeLabel (steps :186/:213/:223/:380/:461). The allowlist
                        (sanitize.js:19) keeps br/b, strips hostile tags. Never return to a
                        raw dangerouslySetInnerHTML here (data-derived face). */}
                    <div className="sp-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(result.description) }}>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    if (choice === 'refreshing') {
        return renderRefreshingConfirm();
    }

    if (choice === 'taunting') {
        return renderTauntConfirm();
    }

    if (choice === 'disappearing') {
        return renderDisappearingConfirm();
    }

    if (choice === 'dreadful') {
        return renderDreadfulConfirm();
    }

    if (isBewitching) {
        return renderBewitchingChoice();
    }

    return renderChoiceStep();
}

export default StepsOfTheFeyTauntModal;
