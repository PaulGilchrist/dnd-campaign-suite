import { useEffect, useRef, useState } from 'react';
import { createSaveListener, logSaveDismissed } from '../../../services/automation/common/savePrompt.js';
import { addEntry } from '../../../services/ui/logService.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../../services/rules/combat/applyDamage.js';
import { getCombatSummary, getCurrentCombatRound } from '../../../services/encounters/combatData.js';
import { rollExpression } from '../../../services/dice/diceRoller.js';
import { addExpiration } from '../../../services/rules/effects/expirations.js';
import { useOverlayEntranceFocus } from '../../../hooks/ui/useOverlayEntranceFocus.js';
import { writeTargetEffectsBucket } from '../../../services/combat/conditions/targetEffectsBucket.js'

// fixpass#842 NaN-GATE TIER-2 FENCE B (ADJACENT lane — the #458 face-2
// floor's NaN face): the pact-spend decrement reads the slot bucket with a
// `?? playerStats.spellAbilities?.[slotKey] ?? 0` default (a character-data
// fallback chain — NOT provably finite from this expression), so the
// TWO-operand presence form applies (the celestialRevelationHandler fence-S
// precedent): a PRESENT non-finite stored bucket is refused ('abc' → NaN —
// the #458 Math.max(0, NaN−1) floor MISSES the NaN face and writes NaN,
// resetting the slot pool); an absent key keeps the rules-true data/0
// default. The finite floor (#458 face 2) stays inside the helper. Corrupt
// face: loud console.error naming the defect + null — the caller refuses
// BEFORE any write (the #458 face-5 refuse-before-the-spend idiom, the roll
// gate in handleConfirm is the in-file twin); NO refusal-log row (developer
// guard — a corrupt store is NOT an exhaustion face). Finiteness, not
// typeof. Returns the finite post-spend slot count otherwise.
function readPactSlotSpend(slotKey, playerName, storedSlots, dataSlots) {
    const currentSlots = Number(storedSlots ?? dataSlots ?? 0);
    if (storedSlots != null && !Number.isFinite(currentSlots)) {
        console.error(`[hurlThroughHell] Refusing pact slot spend — stored ${slotKey} is not a finite number:`, playerName, storedSlots);
        return null;
    }
    return Math.max(0, currentSlots - 1);
}

function HurlThroughHellModal({ action, playerStats, campaignName, targetName, saveType, saveDc, damageType, damageExpression, damageTotal, _dieRoll, currentUses, maxUses, pactSlotLevel, pactSlotsAvailable, pactMagicRecharge, onClose }) {
    const [step, setStep] = useState('info'); // 'info' | 'result'
    const [result, setResult] = useState(null);
    // fixpass#458 face 4 (StepsOfTheFeyTauntModal fix#145 ledger idiom — the
    // #456/#449 twin shape): the save listeners arm inside handleConfirm and
    // self-remove only at resolution. An unmount with the prompt pending
    // (campaign switch / sheet leave / clobber by a newer modal — post-confirm
    // the modal renders null but the parent state stays set, so there is no
    // user-driven close at that stage) left them live on window, where a late
    // save-result ran log rows + store writes from a dead closure. The ledger
    // + unmount drain close that lane; removeEventListener is idempotent, so
    // arrival and drain can never double-fire.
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
    const featureName = action.name || 'Hurl Through Hell';
    const hasUse = currentUses < maxUses;
    const needsPactSlot = pactMagicRecharge && !hasUse && pactSlotLevel > 0 && pactSlotsAvailable;

    const handleCancel = () => {
        onClose();
    };

    const handleConfirm = async () => {
        // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
        // fixpass#551 B4-FAMILY SELF-APPLY FLEET): handleConfirm awaits a
        // service chain (setRuntimeValue ×2 + createSaveListener + the awaited
        // trigger addEntry). The CLA-175 round-keyed stamp + setStep('result')
        // make the VALUE writes near-idempotent same-tick, but a double-press
        // still re-fires the chain: a SECOND createSaveListener arms a second
        // save prompt + a duplicate ability_use trigger row, and the save lane
        // then double-resolves (double incapacitation write + double damage +
        // double rows downstream). The ref is the only guard in the window.
        // REF-ONLY latch (the #548 WildCompanion shape — no dispatched state):
        // setStep('result') batches the info face away BEFORE the first await,
        // so the modal renders null through the whole save wait — NO committed
        // face survives to drive, and a state face would be dead code.
        // Latch placement: the fail-closed roll gate below stays BEFORE the
        // stamp — a refused activation (null roll) commits nothing and keeps
        // the info face re-armable (#510-#512: a refusal never wedges behind a
        // committed face). Release assessment (#519): the chain cannot reject
        // (sync setRuntimeValue mirror + every addEntry leg carries its own
        // .catch) and no retry face exists → HOLDS.
        if (dispatchedRef.current) return;

        // Fail-closed (no-fallback constitution, fixpass#458 face 5): the
        // damage roll runs BEFORE any spend — a null roll (corrupt/unresolvable
        // damageExpression) refuses the activation with a loud console and
        // leaves the info screen intact (nothing spent, Cancel works); a
        // legitimate total-0 proceeds honestly. The old `?.total || damageTotal`
        // conflated a missing roll with a legitimate zero into ONE silent prop
        // fallback (the DivineSparkModal #449 refuse-before-the-spend idiom).
        const actualDieRoll = rollExpression(damageExpression);
        if (!actualDieRoll) {
            console.error('[hurlThroughHell] rollExpression could not resolve the damage expression — activation refused:', damageExpression);
            return;
        }
        const actualDamageTotal = actualDieRoll.total;

        // fixpass#842 FENCE B (ADJACENT lane) — pact-slot pre-validation
        // BEFORE any write (the #458 face-5 refuse-before-the-spend idiom —
        // the roll gate above is the in-file twin): a corrupt slot cell
        // ('abc' → NaN) used to sail past the #458 Math.max(0, NaN−1) floor
        // (which misses the NaN face) and write NaN into the slot — resetting
        // the pool. The corrupt face refuses HERE: info screen intact, nothing
        // spent, Cancel works; the loud console.error already fired inside
        // readPactSlotSpend. The read runs only on the needsPactSlot face
        // (the same condition as the spend branch — needsPactSlot implies
        // !hasUse), so the hasUse and no-pact arms never touch the bucket.
        const slotKey = `spell_slots_level_${pactSlotLevel}`;
        let pactSlotSpend = null;
        if (needsPactSlot) {
            const storedSlots = getRuntimeValue(playerName, slotKey, campaignName);
            pactSlotSpend = readPactSlotSpend(slotKey, playerName, storedSlots, playerStats.spellAbilities?.[slotKey]);
            if (pactSlotSpend === null) return;
        }

        dispatchedRef.current = true;
        setStep('result');

        // CLA-175: round-keyed once-per-turn latch (CLA-109/CLA-273 pattern) —
        // B5-1 convergence (2026-12-20): the canonical { round, activeCreature }
        // record (activeCreature = the HOLDER, FT-082 / markOncePerTurn twin) so
        // later rounds self-re-arm off stored.round; the never-written
        // 'currentTurn'/'unknown' sentinel falsified every turn.
        const currentRound = getCurrentCombatRound(campaignName);
        await setRuntimeValue(playerName, 'hurlThroughHellTurnUsed', { round: currentRound, activeCreature: playerName }, campaignName);

        if (hasUse) {
            await setRuntimeValue(playerName, 'hurlThroughHellUses', currentUses + 1, campaignName);
        } else if (needsPactSlot) {
            // Spend amount pre-validated + floored by readPactSlotSpend (#842
            // adjacent lane; the #458 face-2 floor lives in the helper — the
            // gate (hasPactSlotAvailable, pactMagicUtils.js) and the read
            // share one expression, and the TOCTOU window between them is the
            // recorded residual, backlog :1929 item 5). Finite by contract.
            await setRuntimeValue(playerName, slotKey, pactSlotSpend, campaignName);
            // The slot PAYS for this activation (fixpass#324; #322/PP92 twin):
            // this arm fires only at an exhausted counter (hasUse is false) and
            // never writes hurlThroughHellUses — only the hasUse arm does — so
            // no use is ever restored and the former "restore a use" claim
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
            }).catch((e) => { console.error("[hurlThroughHell] Error:", e); });
        }

        // Create save listener
        const { promptId } = createSaveListener(campaignName, {
            targetName,
            attackerName: playerName,
            saveType,
            saveDc,
        });

        await addEntry(campaignName, {
            type: 'ability_use',
            characterName: playerName,
            abilityName: featureName,
            description: `${featureName} triggered — ${targetName} must make ${saveType} save (DC ${saveDc}) or be hurled through the lower planes.`,
            targetName,
            promptId,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[hurlThroughHell] Error:", e); });

        const hurlDamageNonFiend = async ({ combatSummary, saveRoll, saveTotal }) => {
            const characters = (combatSummary?.creatures || []).filter(c => c.type === 'player');
            // #396 single guard at the gap (fixpass#458 face 6): the handler
            // only opens this modal with combat present + a target (its
            // gateHurlTrigger refuses without); the absence path is a board
            // clear during the indefinite save wait. The engine's own null
            // guard (applyDamage.js:1287) makes the call contract-safe but
            // SILENT on that path — refuse loudly per the landed family and
            // never call the engine with a null board. The caller claims
            // (rows/popup) persist per the landed canon; claim-suppression is
            // the separately-filed #396 follow-on 1 lane-canon question
            // (backlog :2486) — not this guard's job.
            let dmgResult = null;
            if (combatSummary) {
                // AWAITED (fixpass#458 follow-on 1 — the missing-await race):
                // applyDamageToTarget is async (applyDamage.js:1286). Un-awaited,
                // dmgResult was a Promise — finalDamage never populated in prod
                // and the rows/popup logged before the HP write completed. The
                // await makes the popup reflect true post-resistance damage.
                dmgResult = await applyDamageToTarget(combatSummary, targetName, actualDamageTotal, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });
                if (dmgResult == null) {
                    // No-fallback constitution (#460 follow-on 2): the engine
                    // REFUSED (target not on the board applyDamage.js:1290,
                    // HP-leg refusal :1324, unusable raw :1288) — NO damage
                    // was applied. Loud here; the popup below makes no damage
                    // claim (the old `?? rolledTotal` asserted one anyway).
                    console.error('[hurlThroughHell] Engine applied no damage to', targetName, '— the popup omits the damage claim');
                }
            } else {
                console.error('[hurlThroughHell] No combat summary at save resolution — damage not applied to', targetName);
            }
            // The honest applied-damage value — the fleet consumption contract
            // (damageHandlerUtils.resolveAppliedDamage, both damage-handler
            // call sites): an INTERCEPTED result (applyDamage.js:852 — a
            // zero-HP interceptor short-circuited the kill; the engine returns
            // it verbatim) carries the applied damage under damageDealt, and
            // its interceptor-row finalDamage: 0 (Relentless Endurance, Undying
            // Sentinel, Death Ward, Boon of Recovery) or ABSENT key (Relentless
            // Rage's awaitingSave shape) is the DEATH-SAVE framing, not the
            // damage lane's number — the old `finalDamage ?? rolledTotal`
            // showed 0 on the sync intercepts and the ROLLED total on the
            // Relentless-Rage/null legs, claiming damage the engine never
            // applied. Null result (or absent board): no damage was applied,
            // so the popup makes no damage claim.
            const appliedDamage = dmgResult
                ? (dmgResult.intercepted ? dmgResult.damageDealt : dmgResult.finalDamage)
                : null;

            await addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName,
                saveDc,
                saveType,
                success: false,
                saveRoll,
                saveTotal,
                description: `${targetName} failed ${saveType} save (rolled ${saveRoll} + ${saveTotal - saveRoll} = ${saveTotal} vs DC ${saveDc}) — hurled through the lower planes.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[hurlThroughHell] Error:", e); });

            await addEntry(campaignName, {
                type: 'roll',
                characterName: playerName,
                rollType: 'damage',
                name: `${featureName} Damage`,
                targetName,
                damageType: damageType,
                formula: damageExpression,
                rolls: actualDieRoll.rolls,
                // fixpass#458 face 7 (#414 log-honesty, the warMagicSpellHandler
                // fleet idiom): the roll row's total is the ROLLED total — it
                // must agree with the rolls/formula this row logs. The old
                // `actualDamage` (finalDamage ?? rolled) contradicted the row's
                // own rolls under a resolved finalDamage. The engine call above
                // is now AWAITED (fixpass#458 follow-on 1 — the missing-await
                // race that kept finalDamage unpopulated in prod), so the
                // resolved finalDamage reaches only the popup: the honest split
                // is roll-row=roll, popup=final. The description follows the
                // rolled value so the row is internally coherent.
                total: actualDamageTotal,
                description: `${targetName} takes ${actualDamageTotal} ${damageType} damage from ${featureName}.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[hurlThroughHell] Error:", e); });

            // The no-claim leg (engine null / absent board): the roll row above
            // still logs the roll that happened, and the popup states the hurl
            // only — never a damage number the engine never applied. Popup
            // SUPPRESSION is the separately-filed #396 claim question (backlog
            // :2486, the face-6 canon); this copy fix is not suppression.
            window.dispatchEvent(new CustomEvent('damage-popup', {
                detail: {
                    targetName,
                    sourceName: playerName,
                    spellName: featureName,
                    popupText: appliedDamage != null
                        ? `${targetName} failed ${saveType} save — hurled through the lower planes and takes ${appliedDamage} ${damageType} damage.`
                        : `${targetName} failed ${saveType} save — hurled through the lower planes.`,
                    damageType,
                    rolls: actualDieRoll.rolls,
                    formula: damageExpression,
                },
            }));
        };

        const hurlDamageFiend = async ({ saveRoll, saveTotal }) => {
            await addEntry(campaignName, {
                type: 'save_result',
                characterName: playerName,
                targetName,
                saveDc,
                saveType,
                success: false,
                saveRoll,
                saveTotal,
                description: `${targetName} (Fiend) failed ${saveType} save (rolled ${saveRoll} + ${saveTotal - saveRoll} = ${saveTotal} vs DC ${saveDc}) — hurled through the lower planes but takes no ${damageType} damage.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[hurlThroughHell] Error:", e); });

            window.dispatchEvent(new CustomEvent('damage-popup', {
                detail: {
                    targetName,
                    sourceName: playerName,
                    spellName: featureName,
                    popupText: `${targetName} (Fiend) failed ${saveType} save — hurled through the lower planes but takes no ${damageType} damage.`,
                    damageType,
                },
            }));
        };

        const applyIncapacitation = () => {
            const storedConds = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
            const newConds = Array.isArray(storedConds) ? [...storedConds, 'incapacitated'] : ['incapacitated'];
            setRuntimeValue(targetName, 'activeConditions', newConds, campaignName);

            const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
            const newEffects = [...storedEffects, {
                target: targetName,
                source: featureName,
                effect: 'incapacitated',
                condition: 'incapacitated',
                duration: 'until_end_of_next_turn',
                saveType,
                saveDc,
                teleport: true,
                returnToSpace: true,
            }];
            writeTargetEffectsBucket(newEffects, campaignName);

            // Incapacitated + the return-to-space teleport resolve at the
            // end of the caster's next turn (2 rounds, codebase convention)
            addExpiration({ attackerName: playerName, targetName, effects: [
                { type: 'hurl_through_hell_return', target: targetName, source: featureName },
            ], campaignName, rounds: 2 });
        };

        // fixpass#458 face 4: track both handlers in the ledger so the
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

            const saveRoll = event.detail.roll;
            const saveTotal = event.detail.total;
            const saveSuccess = event.detail.success;

            if (!saveSuccess) {
                applyIncapacitation();

                const combatSummary = getCombatSummary(campaignName);
                const targetCreature = combatSummary?.creatures?.find(c => c.name === targetName);
                const isFiend = targetCreature?.monsterType === 'fiend';

                const ctx = { combatSummary, saveRoll, saveTotal };
                if (!isFiend) {
                    await hurlDamageNonFiend(ctx);
                } else {
                    await hurlDamageFiend(ctx);
                }
            } else {
                await addEntry(campaignName, {
                    type: 'save_result',
                    characterName: playerName,
                    targetName,
                    saveDc,
                    saveType,
                    success: true,
                    saveRoll,
                    saveTotal,
                    description: `${targetName} succeeded on ${saveType} save (rolled ${saveRoll} + ${saveTotal - saveRoll} = ${saveTotal} vs DC ${saveDc}) — not hurled through the lower planes.`,
                    timestamp: Date.now(),
                }).catch((e) => { console.error("[hurlThroughHell] Error:", e); });

                window.dispatchEvent(new CustomEvent('damage-popup', {
                    detail: {
                        targetName,
                        sourceName: playerName,
                        spellName: featureName,
                        popupText: `${targetName} succeeded on ${saveType} save — resists the effect and is not hurled through the lower planes.`,
                        damageType,
                    },
                }));
            }

            window.removeEventListener('save-result', handleSaveResult);
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);
            setResult({ saveSuccess });
        };

        // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): the GM's
        // un-rolled Dismiss never dispatches save-result, so this modal parked
        // at result===null forever (renders nothing — the cast silently never
        // resolved). All Hurl effects apply only on a FAILED save, so the
        // neutral outcome is a clean no-op: detach BOTH listeners, log the
        // abandonment, and show the dismissed result view with a working Done.
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);
            logSaveDismissed(campaignName, { casterName: playerName, abilityName: featureName, targetName, saveDc, saveType, logPrefix: '[hurlThroughHell]' });
            setResult({ saveSuccess: true, dismissed: true });
        };

        listenerLedgerRef.current.push(
            { type: 'save-result', handler: handleSaveResult },
            { type: 'save-dismissed', handler: handleSaveDismissed },
        );
        window.addEventListener('save-result', handleSaveResult);
        window.addEventListener('save-dismissed', handleSaveDismissed);
    };

    // Info screen — shows error message when can't use
    if (step === 'info') {
        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-dragon"></i> {featureName}
                    </div>
                    <div className="sp-body">
                        <p>Target: <b>{targetName}</b></p>
                        <p><b>Disappearance:</b> {targetName} disappears and hurtles through a nightmare landscape.</p>
                        <p><b>Save:</b> {targetName} must make a <b>{saveType}</b> saving throw (DC {saveDc}).</p>
                        <p><b>On a Failed Save:</b> {targetName} takes <b>{damageTotal} {damageType} damage</b> (if not a Fiend) and has the <b>Incapacitated</b> condition until the end of your next turn.</p>
                        <p><b>Return:</b> At the end of your next turn, {targetName} returns to the space it previously occupied, or the nearest unoccupied space.</p>
                        {hasUse ? (
                            <>
                                <p className="sp-note">Uses available: {maxUses - currentUses} / {maxUses} (Long Rest).</p>
                                <div className="sp-actions">
                                    <button className="sp-roll-btn" onClick={handleConfirm} type="button">
                                        <i className="fa-solid fa-dragon"></i> Hurl Through Hell
                                    </button>
                                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                                </div>
                            </>
                        ) : needsPactSlot ? (
                            <>
                                <p className="sp-note">Cost: Expend a Pact Magic spell slot (level {pactSlotLevel}) to use {featureName}.</p>
                                <div className="sp-actions">
                                    <button className="sp-roll-btn" onClick={handleConfirm} type="button">
                                        <i className="fa-solid fa-dragon"></i> Hurl Through Hell
                                    </button>
                                    <button className="sp-dismiss-btn" onClick={handleCancel} type="button">Cancel</button>
                                </div>
                            </>
                        ) : (
                            <>
                                <p className="sp-note sp-note-danger">
                                    {pactMagicRecharge
                                        ? `No uses remaining. Recharges on a Long Rest, or expend a Pact Magic spell slot to use ${featureName}. No Pact Magic slots available.`
                                        : 'No uses remaining. Recharges on a Long Rest.'}
                                </p>
                                <div className="sp-actions">
                                    <button className="sp-roll-btn" onClick={onClose} type="button">Done</button>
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
            description = `${targetName}'s save was dismissed — not hurled through the lower planes.`;
        } else if (!saveSuccess) {
            description = `${targetName} failed ${saveType} save — hurled through the lower planes.`;
        } else {
            description = `${targetName} succeeded on ${saveType} save — resists the effect and is not hurled through the lower planes.`;
        }

        return (
            <div className="sp-overlay" ref={overlayRef}>
                <div className="sp-modal">
                    <div className="sp-header">
                        <i className="fa-solid fa-dragon"></i> {featureName}
                    </div>
                    {/* JSX text render — description carries no markup; the info
                        screen's escape pattern (:246-252) is the anchor. Never
                        dangerouslySetInnerHTML: targetName/saveType are
                        GM-authored-data face (#1957). */}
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

export default HurlThroughHellModal;
