import { useEffect, useRef, useState } from 'react';
import { createSaveListener, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { KEY as EXPIRATION_KEY } from '../../../services/rules/effects/expirations.js';
import { sweepClassForRounds } from '../../../services/rules/effects/durationLadder.js';
import { getCurrentCombatRound } from '../../../services/encounters/combatData.js';
import { getRuntimeValue, setRuntimeObject } from '../../../hooks/runtime/useRuntimeState.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../services/combat/conditions/targetEffectsBucket.js'

// fixpass#859 cross-fence finding B5-12 — FENCE-B TWIN GUARD, mirroring
// HurlThroughHellModal's readPactSlotSpend (fixpass#842 NaN-GATE TIER-2) in
// semantics: the pact-spend decrement reads the slot bucket with a
// `?? playerStats.spellAbilities?.[slotKey] ?? 0` default (a character-data
// fallback chain — NOT provably finite from this expression), so the
// TWO-operand presence form applies (the celestialRevelationHandler fence-S
// precedent): a PRESENT non-finite stored bucket is refused ('abc' → NaN —
// the Math.max(0, NaN−1) floor MISSES the NaN face and writes NaN, resetting
// the slot pool); an absent key keeps the rules-true data/0 default. The
// finite floor (#458 face 2) stays inside the helper. Corrupt face: loud
// console.error naming the defect + null — the caller refuses BEFORE any
// write (the #458 face-5 refuse-before-the-spend idiom); NO refusal-log row
// (developer guard — a corrupt store is NOT an exhaustion face). Finiteness,
// not typeof. Returns the finite post-spend slot count otherwise.
function readPactSlotSpend(slotKey, playerName, storedSlots, dataSlots) {
    const currentSlots = Number(storedSlots ?? dataSlots ?? 0);
    if (storedSlots != null && !Number.isFinite(currentSlots)) {
        console.error(`[clairvoyantCombatant] Refusing pact slot spend — stored ${slotKey} is not a finite number:`, playerName, storedSlots);
        return null;
    }
    return Math.max(0, currentSlots - 1);
}

function ClairvoyantCombatantModal({ action, playerStats, campaignName, targetName, saveType, saveDc, currentUses, maxUses, pactSlotLevel, pactSlotsAvailable, pactMagicRecharge, onClose }) {
    const [step, setStep] = useState('info'); // 'info' | 'result'
    const [result, setResult] = useState(null);
    // Listener ledger (StepsOfTheFeyTauntModal fix#145 family idiom,
    // fixpass#456 defect 4): the save listeners self-remove on arrival, but
    // unmounting with the prompt still pending left them live on window —
    // a late save-result/save-dismissed then wrote the log + store from an
    // unmounted closure (the CLA-053 stale-restore class above). The ledger
    // tracks armed {type, handler} pairs; the unmount drain removes
    // everything still armed. removeEventListener is idempotent, so arrival
    // self-removal and the drain never conflict; splicing on arrival keeps
    // the drain to truly pending handlers only. The armed 10-round 'combat'
    // clock (below) is the documented grant ender if the drain leaves a
    // prompt unresolved.
    const listenerLedgerRef = useRef([]);
    useEffect(() => () => {
        listenerLedgerRef.current.forEach(({ type, handler }) =>
            window.removeEventListener(type, handler));
        listenerLedgerRef.current = [];
    }, []);
    // fixpass#551 B4-FAMILY SELF-APPLY FLEET committed latch — ref-only shape
    // (see handleConfirm's comment: the info face batches away at setStep, so
    // no state face survives to drive).
    const dispatchedRef = useRef(false);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const playerName = playerStats.name;
    // Single source for the capability name (fix#164 interpolate-single-source,
    // COMPLETED fixpass#675 — #484/#625/#636/#654 naming law): the header, the
    // two roll buttons, the ability_use/save_result log rows, and the
    // result-body descriptions all read this one value, so a custom (renamed)
    // feature never logs or shows a name the action never claimed. The producer
    // agrees — clairvoyantCombatantHandler.js:17 derives the same
    // `action.name || 'Clairvoyant Combatant'` and passes `action` through, so a
    // custom name genuinely reaches this modal.
    const featureName = action.name || 'Clairvoyant Combatant';
    const hasUse = currentUses < maxUses;
    const needsPactSlot = pactMagicRecharge && !hasUse && pactSlotLevel > 0 && pactSlotsAvailable;

    const handleCancel = () => {
        onClose();
    };

    const handleConfirm = async () => {
        // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
        // fixpass#551 B4-FAMILY SELF-APPLY FLEET): handleConfirm awaits a
        // service chain (the pact-arm addEntry + writeTargetEffectsBucket +
        // the trigger addEntry). The CLA-053 merged write is near-idempotent
        // on the VALUE axis (same playerUpdates from the same closure), but a
        // same-tick double-press still re-fires the chain: a duplicate te-row
        // append (click 1's sync bucket write lands before click 2's store
        // read), a SECOND createSaveListener arming a second save prompt, and
        // a duplicate ability_use trigger row — the save lane then
        // double-resolves (double save_result row + double
        // clearClairvoyantGrant/grant persistence). The ref is the only guard
        // in the window. REF-ONLY latch (the #548 WildCompanion shape — no
        // dispatched state): setStep('result') batches the info face away
        // BEFORE the first await, so the modal renders null through the whole
        // save wait — NO committed face survives to drive. Release assessment
        // (#519): the chain cannot reject (the awaited addEntry legs carry
        // their own .catch; writeTargetEffectsBucket/setRuntimeObject are sync
        // mirror writes) and no retry face exists → HOLDS.
        if (dispatchedRef.current) return;

        // fixpass#859 cross-fence finding B5-12 — FENCE-B TWIN of
        // HurlThroughHellModal's pact-slot gate: pre-validation BEFORE any
        // write AND before the committed latch below (the #458 face-5
        // refuse-before-the-spend idiom): a corrupt slot cell ('abc' → NaN)
        // used to sail into playerUpdates[slotKey] = NaN−1 — riding the
        // CLA-053 merged write into the slot pool and resetting it. The
        // corrupt face refuses HERE: info screen intact, nothing spent,
        // Cancel works (the fixpass#456 defect-3 trapped-user law — a refusal
        // must not blank the modal), the latch stays unstamped; the loud
        // console.error already fired inside readPactSlotSpend. The read runs
        // only on the needsPactSlot face (the same condition as the spend
        // branch — needsPactSlot implies !hasUse), so the hasUse and no-pact
        // arms never touch the bucket.
        const slotKey = `spell_slots_level_${pactSlotLevel}`;
        let pactSlotSpend = null;
        if (needsPactSlot) {
            const storedSlots = getRuntimeValue(playerName, slotKey, campaignName);
            pactSlotSpend = readPactSlotSpend(slotKey, playerName, storedSlots, playerStats.spellAbilities?.[slotKey]);
            if (pactSlotSpend === null) return;
        }

        dispatchedRef.current = true;

        setStep('result');

        // CLA-053: ALL player-store mutations ride ONE merged
        // setRuntimeObject — per-key setRuntimeValue fires a separate
        // full-store replace POST per call and the /<CharName> replace-route
        // can reorder network-side, resurrecting stale keys (§39: a mid-branch
        // snapshot landing last restored a save-success buff here live).
        const playerUpdates = {};

        // Spend a use or expend Pact Magic slot
        if (hasUse) {
            playerUpdates.clairvoyantCombatantUses = currentUses + 1;
        } else if (needsPactSlot) {
            // Spend amount pre-validated + floored by readPactSlotSpend at the
            // gate above (B5-12 fence-B twin — finite by contract): the NaN
            // face can no longer ride this CLA-053 merged write into the pool.
            playerUpdates[slotKey] = pactSlotSpend;
            // The slot PAYS for this activation (fixpass#324; #322/PP92 twin):
            // this arm fires only at an exhausted counter (hasUse is false) and
            // the merged write carries the slot key but NOT
            // clairvoyantCombatantUses — only the hasUse arm sets that — so no
            // use is ever restored and the former "restore a use" claim
            // described a counter movement that never occurs. Copy follows the
            // healingHandler "expended … to use" spend idiom; the honest
            // "restore" twins (beguilingDefenses/illusorySelf handlers) WRITE
            // the uses key in the same arm — this one does not. Log-copy
            // honesty only; the uses-economy shape is untouched.
            await addEntry(campaignName, {
                type: 'ability_use',
                characterName: playerName,
                abilityName: featureName,
                description: `${playerName} expended a Pact Magic spell slot (level ${pactSlotLevel}) to use ${featureName}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[clairvoyantCombatant] Error:", e); });
        }

        // Set the combat advantage/disadvantage effects via targetEffects
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        const newEffect = {
            target: targetName,
            source: featureName,
            effect: 'clairvoyant_combatant',
            duration: '1_minute',
            saveType,
            saveDc,
            attackerAdvantage: true,
            defenderDisadvantage: true,
        };
        const updatedEffects = [...storedEffects, newEffect];
        await writeTargetEffectsBucket(updatedEffects, campaignName);

        // CLA-053: ONE merged 1-minute expiry clock (rounds = minutes×10 = 10,
        // playbook §5; anchor dropped — same-round anchor expiry never fires, §38)
        // covering te + activeBuffs + bond-target key in a single queue entry
        // (expirationQueue addExpiration byte-shape, folded into the merged write).
        const storedQueue = getRuntimeValue(playerName, EXPIRATION_KEY, campaignName);
        playerUpdates[EXPIRATION_KEY] = [
            ...(Array.isArray(storedQueue) ? storedQueue : []),
            {
                target: playerName,
                effects: [
                    { type: 'remove_target_effect', effectKey: 'clairvoyant_combatant', source: featureName, target: targetName },
                    { type: 'remove_active_buff', buffName: featureName },
                    { type: 'clear_runtime_value', creatureName: playerName, key: 'clairvoyantCombatantTarget' },
                ],
                appliedRound: getCurrentCombatRound(campaignName),
                expiryRounds: 10,
                expireOnCreatureName: null,
                // OWNER RULING D5 (2026-11-29): the CLA-053 merged-write
                // contract keeps this entry hand-built (addExpiration would
                // fire its own separate store write, re-opening the
                // network-reorder hole CLA-053 closed) — the sweep-class
                // marker therefore rides INLINE, still DERIVED off the same
                // 10-round count via the PURE durationLadder leaf (P-leaf:
                // components never import the queue's engine graph):
                // sweepClassForRounds(10) ⇒ 'combat' — drains at a new
                // initiative roll or any rest, at worst alongside the 10-
                // round maturity; the save-success/dismiss cancel stays the
                // primary user-facing ender.
                until: sweepClassForRounds(10),
            },
        ];

        // Store the active target for contextBuilder + activeBuffs for badges
        playerUpdates.clairvoyantCombatantTarget = targetName;
        const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
        const activeBuffs = Array.isArray(storedBuffs) ? storedBuffs : [];
        playerUpdates.activeBuffs = [...activeBuffs, {
            name: featureName,
            effect: 'clairvoyant_combatant',
            duration: '1_minute',
            target: targetName,
        }];
        setRuntimeObject(playerName, playerUpdates, campaignName);

        // Create save listener
        const { promptId } = createSaveListener(campaignName, {
            targetName,
            saveType,
            saveDc,
        });

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${featureName} triggered against ${targetName} (via Awakened Mind) — ${targetName} must make ${saveType} save (DC ${saveDc}) or suffer combat disadvantage.`,
            targetName,
            promptId,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[clairvoyantCombatant] Error:", e); });

        // Success/neutral cleanup: strip the pre-granted advantage/disadvantage
        // effects, cancel the armed clock, and clear the active target + badge.
        // Shared by the save-success branch and the save-dismissed refuse path.
        const clearClairvoyantGrant = async () => {
            const filteredEffects = (getRuntimeValue('campaign', 'targetEffects', campaignName) || []).filter(
                e => !(e.target === targetName && e.source === featureName && e.effect === 'clairvoyant_combatant')
            );
            await writeTargetEffectsBucket(filteredEffects, campaignName);

            // Cancel the armed clock (endSelfBuffOnTrigger shape) — an un-cancelled
            // clock would strip a later pact-magic-refire grant's buff early.
            // G3c (lane G10, owner ruling 2026-11-30): the filter must honor the
            // removal-effect's OWN target — a cla clock armed against a different
            // target (same en.target + featureName source) survives, matching the
            // te filter and the buff filter above/below, which both key on
            // target. Closes the expiration-lane header flag.
            const queue = getRuntimeValue(playerName, EXPIRATION_KEY, campaignName);
            const keptQueue = Array.isArray(queue)
                ? queue.filter(en => !(en.target === playerName && Array.isArray(en.effects)
                    && en.effects.some(ef => ef.type === 'remove_target_effect' && ef.effectKey === 'clairvoyant_combatant' && ef.source === featureName && ef.target === targetName)))
                : queue;

            // Clear the active target + remove from activeBuffs
            const storedBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName);
            const buffs = Array.isArray(storedBuffs) ? storedBuffs : [];
            const filteredBuffs = buffs.filter(b => !(b.effect === 'clairvoyant_combatant' && b.target === targetName));

            setRuntimeObject(playerName, {
                clairvoyantCombatantTarget: null,
                activeBuffs: filteredBuffs,
                ...(Array.isArray(queue) ? { [EXPIRATION_KEY]: keptQueue } : {}),
            }, campaignName);
        };

        // fixpass#456 defect 4: track both handlers in the ledger so the
        // unmount drain can remove them if the modal dies with the prompt
        // still pending; splice on arrival keeps the drain to truly pending
        // handlers (StepsOfTheFeyTauntModal fix#145 family idiom).
        const untrack = (type, handler) => {
            const index = listenerLedgerRef.current
                .findIndex((entry) => entry.type === type && entry.handler === handler);
            if (index >= 0) listenerLedgerRef.current.splice(index, 1);
        };

        const handleSaveResult = async (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);

            const saveRoll = event.detail.roll;
            const saveTotal = event.detail.total;
            const saveSuccess = event.detail.success;

            if (!saveSuccess) {
                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    targetName,
                    saveDc,
                    saveType,
                    success: false,
                    saveRoll,
                    saveTotal,
                    description: `${targetName} failed ${saveType} save (rolled ${saveRoll} + ${saveTotal - saveRoll} = ${saveTotal} vs DC ${saveDc}) — ${featureName} active. ${targetName} has Disadvantage on attacks against you, you have Advantage on attacks against ${targetName}.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[clairvoyantCombatant] Error:", e); });
            } else {
                // Target succeeded — remove the pre-granted effects.
                await clearClairvoyantGrant();

                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    targetName,
                    saveDc,
                    saveType,
                    success: true,
                    saveRoll,
                    saveTotal,
                    description: `${targetName} succeeded on ${saveType} save (rolled ${saveRoll} + ${saveTotal - saveRoll} = ${saveTotal} vs DC ${saveDc}) — ${featureName} has no effect.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[clairvoyantCombatant] Error:", e); });
            }

            setResult({ saveSuccess });
        };

        // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): an
        // un-rolled GM Dismiss never dispatches save-result, so this modal
        // used to park at result===null (renders nothing — the cast silently
        // never resolves with its grant left applied). Detach BOTH listeners,
        // revoke the pre-grant, log the abandonment, and show the neutral
        // result view with a working Done.
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);
            logSaveDismissed(campaignName, { casterName: playerName, abilityName: featureName, targetName, saveDc, saveType, logPrefix: '[clairvoyantCombatant]' });
            clearClairvoyantGrant().catch((e) => { console.error("[clairvoyantCombatant] Error revoking grant on dismissed save:", e); });
            setResult({ saveSuccess: true, dismissed: true });
        };

        listenerLedgerRef.current.push({ type: 'save-result', handler: handleSaveResult });
        window.addEventListener('save-result', handleSaveResult);
        listenerLedgerRef.current.push({ type: 'save-dismissed', handler: handleSaveDismissed });
        window.addEventListener('save-dismissed', handleSaveDismissed);
    };

    // Info screen — shows error message when can't use
    if (step === 'info') {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-eye"></i> {featureName}
                    </div>
                    <div className="sp-body">
                        <p>Target: <b>{targetName}</b> (via Awakened Mind)</p>
                        <p><b>Save:</b> {targetName} must make a <b>{saveType}</b> saving throw (DC {saveDc}).</p>
                        <p><b>On a Failed Save:</b> {targetName} has <b>Disadvantage on attack rolls against you</b>, and <b>you have Advantage on attack rolls against {targetName}</b> for the duration.</p>
                        {hasUse ? (
                            <>
                                <p className="sp-note">Uses available: {maxUses - currentUses} / {maxUses} (Short or Long Rest).</p>
                                <div className="sp-actions">
                                    <button className="sp-roll-btn" onClick={handleConfirm} type="button">
                                        <i className="fa-solid fa-eye"></i> {featureName}
                                    </button>
                                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                                </div>
                            </>
                        ) : needsPactSlot ? (
                            <>
                                <p className="sp-note">Cost: Expend a Pact Magic spell slot (level {pactSlotLevel}) to use {featureName}.</p>
                                <div className="sp-actions">
                                    <button className="sp-roll-btn" onClick={handleConfirm} type="button">
                                        <i className="fa-solid fa-eye"></i> {featureName}
                                    </button>
                                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="sp-note sp-note-danger">
                                    {pactMagicRecharge
                                        ? `No uses remaining. Recharges on a Short or Long Rest, or expend a Pact Magic spell slot to use ${featureName}. No Pact Magic slots available.`
                                        : 'No uses remaining. Recharges on a Short or Long Rest.'}
                                </p>
                                {/* fixpass#456 defect 3 (trapped-user fix, run2#1951
                                    :238-244): the exhausted branch rendered an action
                                    set of ZERO — no roll affordance AND no close path
                                    (the modal has no X/backdrop close). The base lane's
                                    pre-staged pin directed this shape: the file's own
                                    dismiss idiom, Cancel → onClose. */}
                                <div className="sp-actions">
                                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // Result screen — shown after save resolves
    if (step === 'result' && result) {
        const { saveSuccess } = result;
        let description = '';

        if (result.dismissed) {
            description = `${targetName}'s save was dismissed — ${featureName} has no effect.`;
        } else if (!saveSuccess) {
            description = `${targetName} failed ${saveType} save — ${featureName} active. ${targetName} has Disadvantage on attacks against you, you have Advantage on attacks against ${targetName}.`;
        } else {
            description = `${targetName} succeeded on ${saveType} save — ${featureName} has no effect.`;
        }

        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-eye"></i> {featureName}
                    </div>
                    {/* JSX text render — description carries no markup; the info
                        screen's escape pattern (:234-236) is the anchor. Never
                        dangerouslySetInnerHTML: targetName/saveType are
                        GM-authored-data face (fixpass#31 injection-audit twin of #1957). */}
                    <div className="sp-body">{description}</div>
                    <div className="sp-actions">
                        <button className="sp-roll-btn" onClick={onClose}>Done</button>
                    </div>
                </div>
            </div>
        );
    }

    return null;
}

export default ClairvoyantCombatantModal;
