import { useEffect, useRef, useState } from 'react';
import { rollExpression, rollExpressionMaximized } from '../../../../services/dice/diceRoller.js';
import { hasHealingMaximization } from '../../../../services/combat/automation/automationService.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { logHealingToSSE } from '../../../../services/automation/common/healingRoll.js';
import { createSaveListener } from '../../../../services/automation/common/savePrompt.js';
import { getCoronaSaveDisadvantage } from '../../../../services/combat/auras/coronaAuraUtils.js';
import { applyHealingToTarget } from '../../../../services/rules/combat/applyHealing.js';
import { applyDamageToTarget } from '../../../../services/rules/combat/applyDamage.js';
import { getCombatContext } from '../../../../services/rules/combat/damageUtils.js';
import { isWithinRange } from '../../../../services/rules/combat/rangeCheck.js';
import { useOverlayEntranceFocus } from '../../../../hooks/ui/useOverlayEntranceFocus.js';

// Validate-first guard (charter Class A no-fallback law — the PB-tail
// class-feature-DC family; canonical resolvers resolvePoisonSaveDc /
// resolveEnergyRedirectionSaveDc / resolveToppleSaveDc): the retired
// `?? 2` PB tail FABRICATED a specific wrong proficiency (PB derives from
// level, +2..+6 — 2 is only the lv1-4 face) whenever the sheet cached no
// spellAbilities.saveDc, and the wisModifier PROP is laundered upstream
// (divineSparkHandler's `wis?.bonus || 0` — a missing/corrupt Wisdom row
// coerces to a finite 0 indistinguishable from a rules-true +0). The DC is
// LIVE: handleHarm arms the target's RESOLVING save prompt with it (a failed
// save applies the rolled damage). DIRECT-ROW inspection of the Wisdom row
// is the standing local solution (a missing row coerces Number(undefined) →
// NaN, a corrupt bonus is non-finite). FAILS CLOSED: loud console.error +
// null — handleHarm refuses BEFORE the save prompt arms and the charge spend
// (zero writes). NO refusal-log row (a corrupt row is NOT a feature-refusal
// row — refusalLog.js W13-A data-hole-guard law, console-only). Finiteness
// for the WIS mod (0/negative are rules-true); the +2..+6 integer census
// for PB. The CLA-092 primary face (the cached builder DC) wins when present.
function resolveSparkSaveDc(playerStats) {
    if (playerStats?.spellAbilities?.saveDc != null) return playerStats.spellAbilities.saveDc;
    const wisRow = playerStats?.abilities?.find(a => a.name === 'Wisdom');
    const wisBonus = Number(wisRow?.bonus);
    const prof = Number(playerStats?.proficiency);
    if (!Number.isFinite(wisBonus) || !(Number.isInteger(prof) && prof > 0)) {
        console.error('[DivineSparkModal] Refusing Divine Spark save DC — Wisdom bonus or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', playerStats?.name, { wisdomBonus: wisRow?.bonus, proficiency: playerStats?.proficiency });
        return null;
    }
    return 8 + wisBonus + prof;
}

async function applyHarmDamage({ campaignName, attackerName, targetName, damageAmount, damageType }) {
    const cs = await getCombatContext(campaignName);
    const characters = cs?.creatures?.filter(c => c.type === 'player') || [];
    const applyResult = await applyDamageToTarget(cs, targetName, damageAmount, [damageType], { campaignName, characters, ignoreResistance: false, attackerName });
    if (!applyResult) {
        console.error('[DivineSparkModal] applyDamageToTarget returned null for', targetName);
        return 0;
    }
    return applyResult.finalDamage ?? 0;
}

function DivineSparkResultView({ result, targetName }) {
    if (!result) return null;
    if (result.type === 'heal') {
        return (
            <>
                <p><strong>{targetName}</strong> healed for <strong>{result.total}</strong> HP.</p>
                <p className="sp-note">Roll: {result.formula} = {result.total}{result.maximized ? ' (Maximized)' : ''}</p>
                <p className="sp-note">Current HP: {result.newHp} / {result.maxHp} (healed {result.actualHeal})</p>
            </>
        );
    }
    if (result.type === 'refused') {
        return <p className="sp-note">{result.reason}</p>;
    }
    if (result.type === 'harm') {
        return (
            <>
                <p><strong>{targetName}</strong> — {result.saveType} save (DC {result.saveDc}): {result.saveSuccess ? 'Success' : 'Failed'}</p>
                {result.saveSuccess ? (
                    <p className="sp-note">Target saved and takes no damage.</p>
                ) : (
                    <p><strong>{targetName}</strong> takes <strong>{result.finalDamage}</strong> {result.damageType} damage.</p>
                )}
                <p className="sp-note">Damage roll: {result.formula} = {result.total}{result.maximized ? ' (Maximized)' : ''}</p>
            </>
        );
    }
    return null;
}

function DivineSparkModal({ featureName, attackerName, targetName, campaignName, healExpression, damageExpression, damageTypes, saveType, channelDivinityCharges, playerStats, onClose }) {
    const [mode, setMode] = useState(null);
    const [damageType, setDamageType] = useState(damageTypes[0] || 'Radiant');
    const [rolling, setRolling] = useState(false);
    const [result, setResult] = useState(null);
    // Pay-at-CONFIRM (2026-11-05, playbook §166 SetConditionModal pattern): the
    // Channel Divinity charge + ability_use spend log used to happen at
    // row-click in divineSparkHandler — Cancel and out-of-range refusals kept
    // the paid charge (§9 leak family). Both now move atomically to the branch
    // confirm, after its gates pass; the ref guard pins exactly ONE spend per
    // modal session even if a branch aborts and a second branch is clicked.
    const chargeSpentRef = useRef(false);
    // Committed latch (ShieldBashChoiceModal fixpass#481 family idiom —
    // fixpass#SUB-BATCH-C B4-FAMILY SELF-APPLY FLEET): BOTH chooser faces
    // (handleHeal / handleHarm) dispatch INLINE through the first await
    // (isWithinRange), so a same-tick double-press — same button OR the other
    // branch — re-fires the whole lane over the await window: the heal leg
    // double-heals + double-logs; the harm leg arms a SECOND save prompt (two
    // GM adjudications, double damage downstream). The ref is the only guard in
    // the window. REF-ONLY latch (the #551 HurlThroughHell / #548
    // WildCompanion shape — no dispatched state): setMode + setRolling batch
    // the chooser face away at stamp time, so the "Rolling…" face replaces it
    // for the whole pending window and NO committed face survives to drive —
    // a state face would be dead code. Latch placement: the fail-closed roll
    // gate (#449 defect 6) sits AFTER the range await, so a null roll
    // (unresolvable expression) returns the chooser RE-ARMABLE — the release
    // leg resets the ref on both abort branches (#510-#512: a refusal never
    // wedges behind a committed face; the abort-then-confirm charge pin
    // depends on it). Release assessment (#519): the dispatch chain cannot
    // reject (isWithinRange / getCombatContext / getCoronaSaveDisadvantage all
    // catch internally — the #449 DESIGN-EXACT trace) and every post-stamp
    // face is terminal (refusal / heal / harm result views + Done) → HOLDS.
    // The save-lane applyHarmDamage await is event-driven (promptId-gated,
    // self-removing, one per armed prompt) — downstream of this latch, never a
    // double-press face.
    const dispatchedRef = useRef(false);
    // Header freeze fix (2026-11-06): the ref guards the double-spend but never
    // re-renders — on the harm lane spendCharge is the last statement (no setState
    // follows until the save resolves), so the header kept showing the open-time
    // count. The parallel state flag re-renders it immediately to match the
    // spend row's "N remaining" tail through the Rolling/result/dismissed views.
    const [chargeSpent, setChargeSpent] = useState(false);
    // Listener ledger (StepsOfTheFeyTauntModal fix#145 family idiom,
    // fixpass#449 defect 4): the harm lane's window listeners self-remove on
    // arrival, but unmounting with a prompt still pending left them live on
    // window forever — a late save-result/save-dismissed then ran the
    // damage/refusal chain against unmounted state. The ledger tracks armed
    // {type, handler} pairs; the unmount drain removes everything still
    // armed. removeEventListener is idempotent, so arrival self-removal and
    // the drain never conflict; splicing on arrival keeps the drain to truly
    // pending handlers only.
    const listenerLedgerRef = useRef([]);
    useEffect(() => () => {
        listenerLedgerRef.current.forEach(({ type, handler }) =>
            window.removeEventListener(type, handler));
        listenerLedgerRef.current = [];
    }, []);
    // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
    const overlayRef = useRef(null);
    useOverlayEntranceFocus(overlayRef);

    const spendCharge = (description) => {
        if (chargeSpentRef.current) return;
        chargeSpentRef.current = true;
        setChargeSpent(true);
        if (typeof channelDivinityCharges === 'number') {
            // Mirrors SetConditionModal.handleApplyOverride: decrement written
            // straight to the runtime store (absent key → initialized to
            // pool-max − 1, since the payload carries max when stored is null).
            setRuntimeValue(attackerName, 'channelDivinityCharges', channelDivinityCharges - 1, campaignName);
        }
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: attackerName,
            abilityName: featureName,
            description,
        }).catch((e) => { console.error("[divineSparkModal:log-error]", e); });
    };

    // Spend-row copy mirrors SetConditionModal: branch detail + honest
    // remaining-charge tail.
    const chargeDescription = (branch, detail) => {
        const base = `${featureName} (${branch}) — targeting ${targetName}, ${detail}.`;
        return typeof channelDivinityCharges === 'number'
            ? `${base} Channel Divinity: ${channelDivinityCharges - 1} remaining.`
            : base;
    };

    const refuse = (reason) => {
        addEntry(campaignName, {
            type: 'automation',
            characterName: attackerName,
            abilityName: featureName,
            automationType: 'divine_spark',
            automationDetail: 'divine_spark_refused',
            reason,
            description: `${featureName} refused — ${reason}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[divineSparkModal:refusal-log-error]', e); });
        setResult({ type: 'refused', reason });
        setRolling(false);
    };

    const handleHeal = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setRolling(true);
        setMode('heal');

        // Fail-closed (fixpass#449 defect 6): the 30 ft range gate runs BEFORE
        // the roll — a refused cast consumes no dice (refuse before the spend).
        if (!await isWithinRange(attackerName, targetName, 30)) {
            refuse(`${targetName} is out of range for ${featureName} (30 ft).`);
            return;
        }

        const maximize = hasHealingMaximization(playerStats);
        const rollResult = maximize ? rollExpressionMaximized(healExpression) : rollExpression(healExpression);
        if (!rollResult) {
            // Roll-gate release (#510-#512): nothing committed — the chooser
            // returns RE-ARMABLE (the abort-then-confirm charge lane depends
            // on the other branch staying live).
            dispatchedRef.current = false;
            setMode(null);
            setRolling(false);
            return;
        }

        const healAmount = rollResult.total;

        // CLA-092: canonical heal choke point (modifyHitPoints) — resolves the
        // TARGET's max HP (runtime hitPoints for PCs, combatSummary maxHp for
        // monsters) and clamps; the fake-playerStats lane wrote NaN.
        const cs = await getCombatContext(campaignName);
        const healResultObj = applyHealingToTarget(cs, targetName, healAmount, campaignName);
        if (!healResultObj) {
            console.error('[DivineSparkModal] applyHealingToTarget returned null for', targetName);
            refuse(`${targetName} was not found in combat — no healing applied.`);
            return;
        }

        const { newHp, maxHp, actualHeal } = healResultObj;

        logHealingToSSE(campaignName, {
            targetName,
            sourceName: featureName,
            actualHeal,
            newHp,
            maxHp,
        });

        spendCharge(chargeDescription('Heal', `healed ${actualHeal} HP`));

        setResult({
            type: 'heal',
            formula: healExpression,
            rolls: rollResult.rolls,
            total: healAmount,
            // fixpass#449 defect 2: carry the maximize flag so the result
            // view's "(Maximized)" suffix renders on a maximized heal.
            maximized: maximize,
            targetName,
            actualHeal,
            newHp,
            maxHp,
        });
        setRolling(false);
    };

    const handleHarm = async () => {
        if (dispatchedRef.current) return;
        dispatchedRef.current = true;
        setRolling(true);
        setMode('harm');

        // Fail-closed (fixpass#449 defect 6): the 30 ft range gate runs BEFORE
        // the roll — a refused cast consumes no dice (refuse before the spend).
        if (!await isWithinRange(attackerName, targetName, 30)) {
            refuse(`${targetName} is out of range for ${featureName} (30 ft).`);
            return;
        }

        // W11(a) ruling (2026-12-18, test-maintain-gated.md Wave 11): the
        // Maximized meta-magic lane wires into the DAMAGE roll — the identical
        // pattern as the heal lane above and the handOfUltimateMercyHandler
        // sibling (the rules allow maximizing damage rolls; #449 landed only
        // the heal-suffix face).
        const maximize = hasHealingMaximization(playerStats);
        const rollResult = maximize ? rollExpressionMaximized(damageExpression) : rollExpression(damageExpression);
        if (!rollResult) {
            // Roll-gate release (#510-#512): nothing committed — the chooser
            // returns RE-ARMABLE (the abort-then-confirm charge lane depends
            // on the other branch staying live).
            dispatchedRef.current = false;
            setMode(null);
            setRolling(false);
            return;
        }

        const damageAmount = rollResult.total;
        // Corrupt-row refusal (the resolver console.errors — W13-A console-only,
        // NO refusal-log row): BEFORE the save prompt arms and the charge spend
        // — zero writes, no fabricated DC reaches the target's save verdict.
        const saveDc = resolveSparkSaveDc(playerStats);
        if (saveDc === null) {
            setResult({ type: 'refused', reason: `${featureName} could not be used — the Wisdom modifier or proficiency bonus is invalid. Nothing was spent.` });
            setRolling(false);
            return;
        }

        // CLA-063: Corona of Light — enemies in the bright light have
        // Disadvantage on saves vs Fire/Radiant; the prompt payload flag is
        // the machine-truth channel consumed by SavePromptModal getSaveDisadvantage.
        // 2026-11-04 range fix: awaited async lane — handleHarm is already
        // async (30 ft gate above), so the util measures the 60 ft aura when
        // both tokens are positioned on the active map, gridless-lenient otherwise.
        const coronaSaveDisadvantage = (await getCoronaSaveDisadvantage({
            targetName,
            damageType,
            campaignName,
        })).disadvantage || false;

        // CLA-092: damage transport on the prompt payload — createSaveListener
        // stamps damageFormula/damageType/rawDamage onto its save_result log.
        const { promptId } = createSaveListener(campaignName, {
            targetName,
            attackerName,
            saveType,
            saveDc,
            disadvantage: coronaSaveDisadvantage,
            sourceName: featureName,
            damageFormula: `${damageExpression} ${damageType}`,
            damageType,
            rawDamage: damageAmount,
        });

        // fixpass#449 defect 4: track both handlers in the ledger so the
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

            const success = event.detail.success;

            // CLA-092: failed save applies the rolled damage through the
            // canonical damage resolver (typed, resistances, hp_change log).
            const finalDamage = success ? 0 : await applyHarmDamage({ campaignName, attackerName, targetName, damageAmount, damageType });

            addEntry(campaignName, {
                type: 'roll',
                name: featureName,
                characterName: attackerName,
                rollType: 'save-damage',
                targetName,
                saveDc,
                saveType,
                saveResult: success ? 'success' : 'failure',
                total: event.detail.total ?? 0,
                rolls: [event.detail.roll ?? 0],
                bonus: event.detail.saveBonus ?? 0,
                formula: `1d20${event.detail.saveBonus !== 0 ? '+' + event.detail.saveBonus : ''}`,
                damageFormula: `${damageExpression} ${damageType}`,
                damageType,
                rawDamage: damageAmount,
                finalDamage,
                timestamp: Date.now(),
            }).catch((e) => { console.error("[DivineSparkModal] Error:", e); });

            setResult({
                type: 'harm',
                formula: damageExpression + ' ' + damageType,
                rolls: rollResult.rolls,
                total: damageAmount,
                finalDamage,
                targetName,
                damageType: damageType || 'Radiant',
                saveSuccess: success,
                saveDc,
                saveType,
                // W11(a): carry the maximize flag so the result view's
                // "(Maximized)" suffix renders on a maximized damage roll —
                // the harm twin of the heal lane's fixpass#449 defect-2 face.
                maximized: maximize,
            });
            setRolling(false);
        };

        listenerLedgerRef.current.push({ type: 'save-result', handler: handleSaveResult });
        window.addEventListener('save-result', handleSaveResult);

        // Dismiss-softlock fix (2026-11-05): a GM Dismiss on the un-rolled
        // prompt never dispatches save-result (dismiss doctrine — a dismissed
        // save never resolves), so this modal used to park at "Rolling…"
        // with zero buttons forever. The prompt queue broadcasts the
        // abandonment as `save-dismissed`; refuse() logs the
        // divine_spark_refused row and renders the result view with a
        // working Done.
        const handleSaveDismissed = (event) => {
            if (event.detail.promptId !== promptId) return;
            window.removeEventListener('save-dismissed', handleSaveDismissed);
            window.removeEventListener('save-result', handleSaveResult);
            untrack('save-result', handleSaveResult);
            untrack('save-dismissed', handleSaveDismissed);
            refuse('save was dismissed — no damage dealt');
        };
        listenerLedgerRef.current.push({ type: 'save-dismissed', handler: handleSaveDismissed });
        window.addEventListener('save-dismissed', handleSaveDismissed);

        // Pay-at-CONFIRM (replaces the old row-click spend + activation log):
        // every harm gate passed and the prompt is armed — write exactly one
        // charge decrement and its matching ability_use row together. A later
        // Dismiss keeps the charge spent (doctrine, playbook §5/§9).
        spendCharge(chargeDescription('Harm', `${damageType} damage, ${saveType} save DC ${saveDc}`));
    };

    // Single derived readout: what the header shows equals the spend row's
    // "Channel Divinity: N−1 remaining." tail from the moment of spend.
    const displayedCharges = typeof channelDivinityCharges === 'number'
        ? channelDivinityCharges - (chargeSpent ? 1 : 0)
        : null;

    return (
        <div className="sp-overlay" ref={overlayRef}>
            <div className="sp-modal">
                <div className="sp-header">
                    <i className="fa-solid fa-star-of-life"></i> {featureName}
                    {displayedCharges !== null && (
                        <span className="sp-resource-info">
                            {displayedCharges} charge{displayedCharges === 1 ? '' : 's'} remaining
                        </span>
                    )}
                </div>
                <div className="sp-body">
                    {!mode && !rolling && !result && (
                        <>
                            <p>Channel divine energy at <strong>{targetName}</strong>.</p>
                            <div className="sp-actions" style={{ flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                                <button className="sp-roll-btn" onClick={handleHeal} type="button">
                                    <i className="fa-solid fa-heart"></i> Heal ({healExpression})
                                </button>
                                {damageTypes.length > 1 && (
                                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '8px' }}>
                                        {damageTypes.map(dt => (
                                            <label key={dt} style={{ cursor: 'pointer', padding: '4px 8px', border: damageType === dt ? '2px solid #e8b84b' : '1px solid #555', borderRadius: '4px' }}>
                                                <input
                                                    type="radio"
                                                    name="damageType"
                                                    value={dt}
                                                    checked={damageType === dt}
                                                    onChange={() => setDamageType(dt)}
                                                    style={{ marginRight: '4px' }}
                                                />
                                                {dt}
                                            </label>
                                        ))}
                                    </div>
                                )}
                                <button className="sp-roll-btn" onClick={handleHarm} type="button" style={{ marginTop: '8px' }}>
                                    <i className="fa-solid fa-bolt"></i> Harm ({damageExpression} {damageType || damageTypes[0]}, {saveType} save)
                                </button>
                            </div>
                        </>
                    )}

                    {rolling && (
                        <p><i className="fa-solid fa-spinner fa-spin"></i> Rolling...</p>
                    )}

                    <DivineSparkResultView result={result} targetName={targetName} />
                </div>
                <div className="sp-actions">
                    {result ? (
                        <button className="sp-roll-btn" onClick={onClose} type="button">Done</button>
                    ) : !rolling && !mode ? (
                        <button className="sp-dismiss-btn" onClick={onClose} type="button">Cancel</button>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

export default DivineSparkModal;
