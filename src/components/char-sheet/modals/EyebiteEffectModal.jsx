import React, { useState, useCallback, useEffect, useRef } from 'react';
import SecondaryTargetModal from './shared/SecondaryTargetModal.jsx';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { rollD20 } from '../../../services/dice/diceRoller.js';
import { playerIsImmuneToCondition } from '../../../services/combat/automation/automationService.js';
import { getAuraConditionImmunities, auraCoversCondition, logAuraConditionImmunity } from '../../../services/combat/auras/auraConditionImmunity.js';
import { sendSavePrompt, sendSaveResult } from '../../../services/combat/conditions/savePromptService.js';
import { logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { storeSpellLastAttack, addTargetResult } from '../../../services/automation/common/damageRollback.js';
import utils from '../../../services/ui/utils.js';
import './EyebiteEffectModal.css';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../services/combat/conditions/targetEffectsBucket.js'

const EFFECT_OPTIONS = [
    { key: 'asleep', label: 'Asleep', condition: 'unconscious', description: 'The target has the Unconscious condition. It wakes up if it takes any damage or if another creature takes an action to shake it awake.' },
    { key: 'panicked', label: 'Panicked', condition: 'frightened', description: 'The target has the Frightened condition. On each of its turns, the Frightened target must take the Dash action and move away from you by the safest and shortest route available.' },
    { key: 'sickened', label: 'Sickened', condition: 'poisoned', description: 'The target has the Poisoned condition.' },
];

// OWNER DURATION LAW (fix#36 SetConditionModal additive-thread idiom): the
// handler's resolved clock bytes (authored '1_minute' ⇒ FINITE 10 rounds at
// 1 round = 6 seconds + the until:'combat' sweep marker) ride the entry — the
// until key rides ONLY when a marker was threaded, and the RETIRED rounds-less
// Infinity sentinel shape is gone. One builder for both emission lanes (NPC
// instant-resolve and player save-result).
function buildConditionExpiration({ attackerName, targetName, condition, campaignName, durationRounds, expirationUntil }) {
    const expiration = {
        attackerName, targetName,
        effects: [{ type: condition, condition }],
        campaignName,
        rounds: durationRounds,
    };
    if (expirationUntil) expiration.until = expirationUntil;
    return expiration;
}

// fixpass#507 face 2 (ShieldBashChoiceModal catch-release idiom): the failed-
// save arm extracted whole (ESLint complexity cap) around the GUARDED aura
// lookup — a rejection used to escape handleSaveResult unhandled at the
// fire-and-forget listener call site AND strand the resolution mid-branch.
// Returns false ONLY on aura-lookup rejection: the one honest unlatch — the
// caller releases the claim, the prompt stays pending, a re-dispatch is
// retryable, never wedged (#488R reject law). Never fail-open: applying the
// condition on a lookup that could not complete would fabricate the immunity
// answer the aura channel exists to give.
async function resolveFailedPlayerSave({ campaignName, attackerName, featureName, saveDc, durationRounds, expirationUntil, targetName, effect, conditionLabel, detail, characters, setPopup }) {
    // CLA-019: aura-covered conditions are suppressed on a failed save
    // (save still fails, condition never lands; suppression is logged).
    let auraImmunities;
    try {
        auraImmunities = await getAuraConditionImmunities({ targetName, characters });
    } catch (e) {
        console.error('[EyebiteEffectModal] Aura immunity lookup failed — resolution aborted; the prompt stays pending for re-dispatch:', e);
        return false;
    }
    const auraCovered = auraCoversCondition(auraImmunities, effect.condition);
    if (auraCovered) {
        logAuraConditionImmunity({ campaignName, targetName, conditionKey: effect.condition, auraImmunities, sourceAbility: featureName });
    } else {
        const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
        const filtered = conditions.filter(c => String(c).toLowerCase() !== effect.condition);
        setRuntimeValue(targetName, 'activeConditions', [...filtered, effect.condition], campaignName);

        // OWNER DURATION LAW: same threaded clock bytes as the instant-
        // resolve NPC lane — FINITE authored count + until:'combat'
        // marker; never the RETIRED rounds-less Infinity sentinel.
        addExpiration(buildConditionExpiration({ attackerName, targetName, condition: effect.condition, campaignName, durationRounds, expirationUntil }));

        const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const effectKey = `eyebite_${effect.key}`;
        const newTargetEffects = [...targetEffects, {
            target: targetName,
            effect: effectKey,
            source: attackerName,
            condition: effect.condition,
            duration: 'concentration',
        }];
        writeTargetEffectsBucket(newTargetEffects, campaignName);
    }

    addTargetResult(campaignName, {
        targetName,
        saveResult: 'failure',
        roll: detail.roll ?? 0,
        total: detail.total ?? 0,
        conditions: auraCovered ? [] : [effect.condition],
        appliedDamage: 0,
    });

    await addEntry(campaignName, {
        type: 'save_result',
        characterName: attackerName,
        rollType: 'save-eyebite',
        targetName,
        saveDc,
        saveType: 'WIS',
        success: false,
        description: `${targetName} failed WIS save against Eyebite (${effect.label}).`,
    }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

    if (!auraCovered) {
        await addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: targetName,
            condition: conditionLabel,
            reason: 'Eyebite spell',
            note: `${targetName} gains the ${conditionLabel} condition from Eyebite.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });
    }

    setPopup({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description: auraCovered
                ? `${targetName} failed on WIS save against ${featureName}. Immune to ${conditionLabel} (aura) — unaffected.`
                : `${targetName} failed on WIS save against ${featureName}. ${targetName} gains the ${conditionLabel} condition.`,
        },
    });
    return true;
}

function EyebiteEffectModal({ combatSummary, attackerName, saveDc, campaignName, onClose, characters, featureName = 'Eyebite', rangeFeet = 60, durationRounds, expirationUntil = null }) {
    const [selectedEffect, setSelectedEffect] = useState(null);
    const [pendingPrompts, setPendingPrompts] = useState([]);
    const [popup, setPopup] = useState(null);

    // fixpass#507 face 1 (fleet claim idiom — ConcentrationPromptModal's
    // rollingPromptIdsRef in-flight Set, committed synchronously BEFORE the
    // first await): a claimed promptId is RESOLVING or RESOLVED. The pending
    // prompt used to leave the queue only at the async tail, so two
    // save-results for one promptId inside a single flush BOTH passed the
    // stale pendingPrompts closure check and double-resolved (duplicated
    // rows/target-results; targetEffects stacked an exact duplicate). The
    // claim is released ONLY on the fail-arm aura-lookup rejection — the one
    // honest unlatch: the prompt stays pending and a re-dispatch is retryable,
    // never wedged (#488R/#492 reject law). A hung lookup keeps the claim:
    // at most ONE in-flight resolution per prompt, adjudication waits
    // indefinitely (no timers).
    const claimedPromptIdsRef = useRef(new Set());

    // fix#229 sweep: removed no-op unmount effect (local useState reset after
    // unmount is a React no-op; no subscription inside).

    const handleSelectEffect = useCallback((effect) => {
        setSelectedEffect(effect);
    }, []);

    const resolveSave = useCallback(async (targetName, effect, isNpc, saveBonus) => {
        // OWNER DURATION LAW loud guard (fix#24/26 idiom, producer-contract
        // mirror): the handler always threads a FINITE authored clock byte —
        // a missing one here is a producer data hole, refused LOUD before ANY
        // state write on either lane (this covers the NPC instant-resolve and
        // the player save-prompt lanes, both of which flow through here).
        if (!Number.isFinite(durationRounds)) {
            console.error('[EyebiteEffectModal] Eyebite lane without a finite authored clock byte — refusing to fabricate one; got', durationRounds);
            throw new Error('EyebiteEffectModal: durationRounds payload missing — refusing to arm a fabricated clock');
        }
        storeSpellLastAttack(campaignName, {
            casterName: attackerName,
            spellName: featureName,
            saveType: 'WIS',
            saveDc,
            attackScope: 'single',
        });

        const effectLabel = effect.label;
        const conditionLabel = effect.condition.charAt(0).toUpperCase() + effect.condition.slice(1);

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: attackerName,
            abilityName: featureName,
            description: `${attackerName} casts Eyebite (${effectLabel})! ${targetName} must make a WIS save (DC ${saveDc}) or gain the ${conditionLabel} condition.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

        if (isNpc) {
            const saveRoll = rollD20();
            const saveTotal = saveRoll + saveBonus;
            const success = saveTotal >= saveDc;

            sendSaveResult(campaignName, targetName, {
                promptId: utils.guid(),
                success,
                roll: saveRoll,
                total: saveTotal,
                saveBonus,
                rawRolls: [saveRoll, saveRoll],
            });

            if (!success) {
                const conditions = getRuntimeValue(targetName, 'activeConditions') || [];
                const filtered = conditions.filter(c => String(c).toLowerCase() !== effect.condition);
                setRuntimeValue(targetName, 'activeConditions', [...filtered, effect.condition], campaignName);

                // OWNER DURATION LAW: threaded FINITE authored count +
                // until:'combat' marker via the shared builder.
                addExpiration(buildConditionExpiration({ attackerName, targetName, condition: effect.condition, campaignName, durationRounds, expirationUntil }));

                const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
                const effectKey = `eyebite_${effect.key}`;
                const newTargetEffects = [...targetEffects, {
                    target: targetName,
                    effect: effectKey,
                    source: attackerName,
                    condition: effect.condition,
                    duration: 'concentration',
                }];
                writeTargetEffectsBucket(newTargetEffects, campaignName);

                addTargetResult(campaignName, {
                    targetName,
                    saveResult: 'failure',
                    roll: saveRoll,
                    total: saveTotal,
                    conditions: [effect.condition],
                    appliedDamage: 0,
                });

                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: attackerName,
                    rollType: 'save-eyebite',
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: false,
                    description: `${targetName} failed WIS save against Eyebite (${effectLabel}).`,
                }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

                await addEntry(campaignName, {
                    type: 'condition',
                    action: 'applied',
                    characterName: targetName,
                    condition: conditionLabel,
                    reason: 'Eyebite spell',
                    note: `${targetName} gains the ${conditionLabel} condition from Eyebite.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

                setPopup({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: featureName,
                        description: `${targetName} failed on WIS save against ${featureName}. ${targetName} gains the ${conditionLabel} condition.`,
                    },
                });
            } else {
                addTargetResult(campaignName, {
                    targetName,
                    saveResult: 'success',
                    roll: saveRoll,
                    total: saveTotal,
                    conditions: [],
                    appliedDamage: 0,
                });

                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: attackerName,
                    rollType: 'save-eyebite',
                    targetName,
                    saveDc,
                    saveType: 'WIS',
                    success: true,
                    description: `${targetName} succeeded on WIS save against Eyebite (${effectLabel}).`,
                }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

                setPopup({
                    type: 'popup',
                    payload: {
                        type: 'automation_info',
                        name: featureName,
                        description: `${targetName} succeeded on WIS save against ${featureName}. Unaffected.`,
                    },
                });
            }
        } else {
            const promptId = utils.guid();
            sendSavePrompt(campaignName, {
                promptId,
                targetName,
                saveType: 'WIS',
                saveDc,
                sourceName: attackerName,
            });

            setPendingPrompts(prev => [...prev, { promptId, targetName, effect }]);

            // fixpass#507 face 3: PENDING is not FAILED — success: null (never
            // the answered-fail's false) + the timestamp make this cast-time row
            // distinguishable in the log from the save_result row resolution
            // appends when the player answers.
            await addEntry(campaignName, {
                type: 'save_result',
                characterName: attackerName,
                rollType: 'save-eyebite',
                targetName,
                saveDc,
                saveType: 'WIS',
                success: null,
                description: `${targetName} must make a WIS save (DC ${saveDc}) against Eyebite (${effectLabel})...`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });
        }
    }, [attackerName, campaignName, saveDc, featureName, durationRounds, expirationUntil]);

    const handleTargetSelected = useCallback(async (targetName) => {
        const effect = selectedEffect;
        if (!effect) return;

        const targetCreature = combatSummary?.creatures?.find(c => c.name === targetName);
        const isNpc = !targetCreature || targetCreature.type === 'npc';

        const targetCharacter = characters?.find(c => utils.getName(c.name) === targetName);
        const targetStats = targetCharacter?.computedStats || targetCharacter || targetCreature;

        // CLA-019: aura-granted condition immunities (Aura of Courage) ride the gate.
        // #519 verdict (2026-12-17 — #507 follow-on "cast-gate residual": NO catch here,
        // by evidence): this lookup cannot reject at current bytes — getAuraConditionImmunities
        // answers missing/non-array/empty characters with a lenient inert result (no await),
        // and its delegate chain defends every await leg internally: computeAuraComboEffects'
        // only async leg is isWithinRange, whose own try/catch returns true on any map-load
        // failure, while getAllyList/getRuntimeValue/hasCannotActCondition are pure lazy-Map
        // reads that never throw. A catch leg here would be invented dead code (#519
        // discipline), and the fail-arm catch-release idiom does not fit this face: no claim
        // exists at the cast gate (claimedPromptIdsRef is save-result-lane state), and a
        // hypothetical rejection is already contained one layer up — SecondaryTargetModal's
        // fireCommit releases the committed latch, logs loud, and keeps the picker open with
        // the selection retained (#550/#510/#512 never-wedge law): the cast simply does NOT
        // proceed — zero state writes, never fail-open. The fail arm needed its guard because
        // ITS call site is a never-catching window-event listener with a claim to wedge; this
        // face already has containment.
        const auraImmunities = await getAuraConditionImmunities({ targetName, characters });
        if (targetStats && playerIsImmuneToCondition({
            conditionKey: effect.condition,
            playerStats: targetStats,
            getRuntimeValue,
            campaignName,
            auraImmunities: auraImmunities.immunities,
        })) {
            if (auraCoversCondition(auraImmunities, effect.condition)) {
                logAuraConditionImmunity({ campaignName, targetName, conditionKey: effect.condition, auraImmunities, sourceAbility: featureName });
            }
            storeSpellLastAttack(campaignName, {
                casterName: attackerName,
                spellName: featureName,
                saveType: 'WIS',
                saveDc,
                attackScope: 'single',
            });

            const conditionLabel = effect.condition.charAt(0).toUpperCase() + effect.condition.slice(1);

            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: attackerName,
                abilityName: featureName,
                description: `${attackerName} casts Eyebite (${effect.label})! ${targetName} must make a WIS save (DC ${saveDc}) or gain the ${conditionLabel} condition.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

            await addEntry(campaignName, {
                type: 'save_result',
                characterName: attackerName,
                rollType: 'save-eyebite',
                targetName,
                saveDc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} is immune to ${effect.condition} and automatically succeeds on the save against Eyebite (${effect.label}).`,
            }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

            addTargetResult(campaignName, {
                targetName,
                saveResult: 'immune',
                roll: 0,
                total: 0,
                conditions: [],
                appliedDamage: 0,
            });

            setPopup({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: featureName,
                    description: `${targetName} is immune to ${effect.condition} and automatically succeeds on WIS save against ${featureName}. Unaffected.`,
                },
            });

            onClose();
            return;
        }

        const saveBonus = targetCreature?.saveBonuses?.wis ?? 0;
        await resolveSave(targetName, effect, isNpc, saveBonus);
    }, [selectedEffect, combatSummary, characters, attackerName, campaignName, saveDc, featureName, resolveSave, onClose]);

    const handleSkip = useCallback(() => {
        onClose();
    }, [onClose]);

    const handleSaveResult = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pendingIndex = pendingPrompts.findIndex(p => p.promptId === detail.promptId);
        if (pendingIndex === -1) return;

        const pendingTarget = pendingPrompts[pendingIndex];
        const targetName = pendingTarget.targetName;
        const effect = pendingTarget.effect;
        const success = detail.success;

        // fixpass#507 face 1: claim the prompt BEFORE any await — a second
        // save-result for this promptId inside the same flush hits this guard
        // and dies, so resolution happens exactly ONCE (the tail drain alone
        // cannot stop a same-flush duplicate: both handlers share the stale
        // pendingPrompts closure until React re-renders).
        if (claimedPromptIdsRef.current.has(detail.promptId)) return;
        claimedPromptIdsRef.current.add(detail.promptId);

        storeSpellLastAttack(campaignName, {
            casterName: attackerName,
            spellName: featureName,
            saveType: 'WIS',
            saveDc,
            attackScope: 'single',
        });

        const conditionLabel = effect.condition.charAt(0).toUpperCase() + effect.condition.slice(1);

        if (!success) {
            // fixpass#507 face 2: the failed-save arm lives in
            // resolveFailedPlayerSave (module-level, ShieldBashChoiceModal
            // catch-release idiom) — the guarded aura lookup fails LOUD there
            // and the claim is released HERE: the prompt stays pending, a
            // re-dispatch is retryable, never wedged (#488R reject law).
            const resolved = await resolveFailedPlayerSave({ campaignName, attackerName, featureName, saveDc, durationRounds, expirationUntil, targetName, effect, conditionLabel, detail, characters, setPopup });
            if (!resolved) {
                claimedPromptIdsRef.current.delete(detail.promptId);
                return;
            }
        } else {
            addTargetResult(campaignName, {
                targetName,
                saveResult: 'success',
                roll: detail.roll ?? 0,
                total: detail.total ?? 0,
                conditions: [],
                appliedDamage: 0,
            });

            await addEntry(campaignName, {
                type: 'save_result',
                characterName: attackerName,
                rollType: 'save-eyebite',
                targetName,
                saveDc,
                saveType: 'WIS',
                success: true,
                description: `${targetName} succeeded on WIS save against Eyebite (${effect.label}).`,
            }).catch((e) => { console.error("[eyebiteEffectModal:log-error]", e); });

            setPopup({
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: featureName,
                    description: `${targetName} succeeded on WIS save against ${featureName}. Unaffected.`,
                },
            });
        }

        setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [pendingPrompts, attackerName, campaignName, saveDc, featureName, characters, durationRounds, expirationUntil]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05, playbook §66):
    // the GM's un-rolled Dismiss never dispatches save-result, so a dismissed
    // prompt used to strand the pending row and the spell silently resolved
    // nothing. Drain it with a save_dismissed log row and show the Done popup
    // — the target is simply unaffected (no condition applied).
    const handleSaveDismissed = useCallback(async (event) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pending = pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        await logSaveDismissed(campaignName, {
            casterName: attackerName,
            abilityName: featureName,
            targetName: pending.targetName,
            saveDc,
            saveType: 'WIS',
            logPrefix: '[eyebiteEffectModal]',
        });

        setPopup({
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${pending.targetName}'s save was dismissed — ${pending.targetName} is unaffected.`,
            },
        });

        setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [pendingPrompts, attackerName, campaignName, saveDc, featureName]);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = React.useRef(null);
    useOverlayEntranceFocus(overlayRef);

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

    if (popup) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-eye"></i> {featureName}
                    </div>
                    <div className="sp-body">
                        {/* JSX text render — all six popup builds above are PLAIN
                            prose (targetName/attackerName/featureName/conditionLabel
                            interpolations); zero intentional markup. The stage-two
                            `<strong>` description feeds SecondaryTargetModal's
                            sanitized lane (Wave A), NOT this popup sink. Never
                            dangerouslySetInnerHTML: targetName/attackerName are
                            GM-authored-data (injection-audit Wave C #18,
                            PLAIN-ESCAPE class — HurlThroughHell/Clairvoyant
                            precedent shape). */}
                        <p>{popup.payload.description}</p>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose} type="button">
                            <i className="fa-solid fa-check"></i> Done
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (!selectedEffect) {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-eye"></i> {featureName}
                    </div>
                    <div className="sp-body">
                        <p>Choose an effect for the target:</p>
                        <div className="eyebite-effects-list">
                            {EFFECT_OPTIONS.map(effect => (
                                <button
                                    key={effect.key}
                                    className={`eyebite-effect-btn ${selectedEffect?.key === effect.key ? 'eyebite-effect-selected' : ''}`}
                                    onClick={() => handleSelectEffect(effect)}
                                    type="button"
                                >
                                    <strong>{effect.label}</strong>
                                    <span className="eyebite-effect-desc">
                                        {effect.description}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="sp-actions">
                        <button className="sp-dismiss-btn" onClick={onClose} type="button">
                            Cancel
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const effectLabel = selectedEffect.label;
    const targets = (combatSummary?.creatures || [])
        .filter(c => c.name !== attackerName)
        .map(c => ({ name: c.name, type: c.type }));

    const description = `Choose a creature within <strong>${rangeFeet} feet</strong>. It must make a WIS save (DC ${saveDc}) or be affected by Eyebite (${effectLabel}).`;

    return (
        <SecondaryTargetModal
            title={featureName}
            targets={targets}
            onTargetSelected={handleTargetSelected}
            onSkip={handleSkip}
            description={description}
            confirmLabel={`Cast ${featureName}`}
            confirmIcon="fa-solid fa-eye"
        />
    );
}

export default EyebiteEffectModal;
