import React, { useCallback, useRef } from 'react';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addExpiration } from '../../../../services/rules/effects/expirations.js';
import { rollD20 } from '../../../../services/dice/diceRoller.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { playerIsImmuneToCondition } from '../../../../services/combat/automation/automationService.js';
import utils from '../../../../services/ui/utils.js';
import { sendSavePrompt, sendSaveResult } from '../../../../services/combat/conditions/savePromptService.js';
import { logSaveDismissed } from '../../../../services/automation/common/savePrompt.js';
import { dismissedNoEffectResult } from './AreaEffectSaveFlow.utils.js';
import { normalizeSaveType } from '../../../../services/rules/combat/applyDamage.js';
import AreaEffectTargetModalBase from './AreaEffectTargetModalBase.jsx';
import { renderTargetList, logSaveEntry, persistAndNotify } from './AreaEffectTargetModalBase.utils.jsx';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';

// OWNER DURATION LAW (AGENTS.md, 1 round = 6 seconds): the pre-commit picker
// copy renders the payload's REAL clock, never a literal. Every producer of
// this modal (conditionHandler, saveAttackHandler.buildConditionModal,
// greaseAreaSaveHandler) threads durationRounds derived from the authored
// duration byte, so the phrase converts back at the same 6-second rate:
//   2 rounds — the canonical 'until_end_of_next_turn' conversion (conditionHandler
//     .resolveDurationRounds, pinned by conditionHandler-necroticShroud.test.js;
//     Necrotic Shroud, races.json "until the end of your next turn");
//   10 → for 1 minute, 100 → for 10 minutes, 600 → for 1 hour (≥1-minute rungs);
//   any other finite sub-minute count → for N rounds;
//   absent count (Nature's Wrath restrained — no authored duration byte, the
//     feature's own written text says "for 1 minute") keeps the 1-minute phrase.
// The old hardcoded "for 1 minute" misstated the Shroud lane 5× (bug
// setconditionmodal-picker-copy-hardcodes-1-minute).
function conditionDurationText(durationRounds) {
    if (durationRounds === 2) return 'until the end of your next turn';
    if (!Number.isFinite(durationRounds)) return 'for 1 minute';
    if (durationRounds % 600 === 0) {
        const hours = durationRounds / 600;
        return `for ${hours} hour${hours === 1 ? '' : 's'}`;
    }
    if (durationRounds % 10 === 0) {
        const minutes = durationRounds / 10;
        return `for ${minutes} minute${minutes === 1 ? '' : 's'}`;
    }
    return `for ${durationRounds} round${durationRounds === 1 ? '' : 's'}`;
}

function SetConditionModal({ combatSummary, attackerName, attackerPos, saveDc, campaignName, mapData, monsters, channelDivinityCharges, onClose, characters, featureName = 'Abjure Foes', conditionName = 'frightened', additionalCondition = null, saveType = 'WIS', rangeFeet = 60, durationRounds, expirationUntil = null, shape, attackerGridX, attackerGridY, includeCaster = false, maxTargets = Infinity }) {
    // Application outcome is reported so callers keep the log ledger honest:
    // 'applied' only when the condition truly lands (addCondition returns
    // { suppressed } per conditionSaveService — "skip their own 'applied' log
    // when suppressed", conditionSaveService.js:127-128).
    const applyConditionToCreature = useCallback((targetName, saveDcValue, condName, ctx) => {
        const creature = ctx.combatSummary.creatures.find(c => c.name === targetName);
        if (!creature) {
            console.error(`[SetConditionModal] Cannot apply ${condName}: ${targetName} not found in combatSummary`);
            return 'missing';
        }

        const condKey = condName.toLowerCase();

        const targetCharacter = characters?.find(c => utils.getName(c.name) === targetName);
        const targetStats = targetCharacter?.computedStats || targetCharacter;
        if (targetStats && playerIsImmuneToCondition({
            conditionKey: condKey,
            playerStats: targetStats,
            getRuntimeValue,
            campaignName,
        })) {
            return 'immune';
        }

        const conditionDef = { key: condKey, label: condName.charAt(0).toUpperCase() + condName.slice(1) };
        const result = addCondition({ combatSummary: ctx.combatSummary, creatureName: targetName, conditionDef, dc: saveDcValue, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats: targetStats });
        return result?.suppressed === true ? 'immune' : 'applied';
    }, [campaignName, characters, saveType]);

    // Returns { applied, immune } so both save legs gate their logs on the REAL
    // outcome; the expiration clock is only registered for conditions that land.
    const addConditionToCreature = useCallback((targetName, saveDcValue, ctx) => {
        const names = [conditionName, ...(additionalCondition ? [additionalCondition] : [])];
        const applied = [];
        const immune = [];
        names.forEach(name => {
            const outcome = applyConditionToCreature(targetName, saveDcValue, name, ctx);
            if (outcome === 'applied') applied.push(name);
            else if (outcome === 'immune') immune.push(name);
        });

        if (applied.length > 0) {
            // OWNER DURATION LAW (AGENTS.md, restated 2026-11-29): a producer
            // whose authored duration is ≥1 minute (conditionHandler's
            // Turn Undead/Abjure Foes '1_minute'→10 recipe, grease's zone
            // Prone twin, and since lane G4 the saveAttackHandler condition-
            // modal thread — 5e Grease '1 minute' arms {10,'combat'} rather
            // than the retired 0-sentinel's same-round maturity) threads
            // expirationUntil:'combat' so this entry carries the sweep marker
            // (expirationQueue.js:7-22) — maturity OR sweep, whichever seam
            // hits first. Producers that pass no expirationUntil (celestial
            // Revelation, sub-minute 'N_rounds', indefinite 'until_*_turn'
            // prose) keep their exact plain-finite call bytes: the key rides
            // ONLY when a marker was threaded (same addExpiration-side
            // discipline).
            const expiration = { attackerName, targetName, effects: applied.map(name => ({ type: name.toLowerCase(), condition: name.toLowerCase() })), campaignName, rounds: durationRounds };
            if (expirationUntil) expiration.until = expirationUntil;
            addExpiration(expiration);
        }
        return { applied, immune };
    }, [attackerName, campaignName, conditionName, additionalCondition, durationRounds, expirationUntil, applyConditionToCreature]);

    const logCondition = useCallback((targetName, saveDcValue, landedConditions) => {
        const conditions = landedConditions.map(name => name.charAt(0).toUpperCase() + name.slice(1));
        addEntry(campaignName, {
            type: 'condition',
            action: 'applied',
            characterName: targetName,
            condition: conditions.join(' & '),
            dc: saveDcValue,
            ability: saveType,
            sourceName: attackerName,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SetConditionModal] Error:', e); });
    }, [campaignName, attackerName, saveType]);

    // Honest immunity advisory for a failed save whose condition never lands.
    // Shape: saveProcessing.js:801-809 (automation + <name>_immune_advisory +
    // abilityName + sourceName); wording: charmSpellUtils.js:98 ("... failed
    // ... save against ... but is immune to ... — condition not applied."),
    // same "condition not applied" tail as auraConditionImmunity.js:44.
    const logImmunity = useCallback((targetName, immuneConditions) => {
        const labels = immuneConditions.map(name => name.charAt(0).toUpperCase() + name.slice(1)).join(' & ');
        addEntry(campaignName, {
            type: 'automation',
            automationType: 'condition_immune_advisory',
            characterName: targetName,
            sourceName: attackerName,
            abilityName: featureName,
            description: `${targetName} failed ${saveType} save against ${featureName} but is immune to ${labels} — condition not applied.`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[SetConditionModal] Error:', e); });
    }, [campaignName, attackerName, featureName, saveType]);

    const handleApplyOverride = useCallback((ctx) => {
        if (ctx.selected.size === 0) return;
        ctx.setProcessing(true);

        if (channelDivinityCharges != null && channelDivinityCharges > 0) {
            setRuntimeValue(attackerName, 'channelDivinityCharges', channelDivinityCharges - 1, campaignName);
            addEntry(campaignName, {
                type: 'ability_use',
                characterName: attackerName,
                abilityName: featureName,
                description: `${attackerName} spent 1 Channel Divinity charge to use ${featureName} — Channel Divinity: ${channelDivinityCharges - 1} remaining.`,
                timestamp: Date.now(),
            }).catch((e) => { console.error('[SetConditionModal] Channel Divinity spend log error:', e); });
        }

        const npcResults = [];
        const playerPrompts = [];

        ctx.selected.forEach(targetName => {
            const target = ctx.combatSummary.creatures.find(c => c.name === targetName);
            const isPlayer = target && target.type === 'player';

            if (!isPlayer) {
                const saveBonus = target?.saveBonuses?.[normalizeSaveType(saveType).toLowerCase()] ?? 0;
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

                let outcomes = null;
                if (!success) {
                    outcomes = addConditionToCreature(targetName, saveDc, ctx);
                }

                npcResults.push({ targetName, success, roll: roll1, total, saveBonus, outcomes });

                logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType, success, total, rolls: [roll1], bonus: saveBonus });
            } else {
                const promptId = utils.guid();
                sendSavePrompt(campaignName, {
                    promptId,
                    targetName,
                    saveType,
                    saveDc,
                    sourceName: attackerName,
                    condition: conditionName,
                });
                playerPrompts.push({ promptId, targetName });
            }
        });

        persistAndNotify(ctx.combatSummary, campaignName);

        npcResults.filter(r => !r.success && r.outcomes).forEach(r => {
            if (r.outcomes.applied.length > 0) logCondition(r.targetName, saveDc, r.outcomes.applied);
            if (r.outcomes.immune.length > 0) logImmunity(r.targetName, r.outcomes.immune);
        });

        ctx.setResults(npcResults);
        ctx.setPendingPrompts(playerPrompts);
    }, [campaignName, attackerName, saveDc, saveType, featureName, addConditionToCreature, logCondition, logImmunity, channelDivinityCharges, conditionName]);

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

        if (!success) {
            const outcomes = addConditionToCreature(targetName, saveDc, ctx);
            if (outcomes.applied.length > 0) logCondition(targetName, saveDc, outcomes.applied);
            if (outcomes.immune.length > 0) logImmunity(targetName, outcomes.immune);
        }

        const playerSaveBonus = detail.saveBonus ?? 0;
        logSaveEntry({ campaignName, featureName, attackerName, targetName, saveDc, saveType, success, total: detail.total ?? 0, rolls: [detail.roll ?? 0], bonus: playerSaveBonus });

        persistAndNotify(ctx.combatSummary, campaignName);

        ctx.setResults(prev => [...prev, { targetName, success, roll: detail.roll ?? 0, total: detail.total ?? 0, saveBonus: detail.saveBonus ?? 0 }]);
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [campaignName, attackerName, saveDc, featureName, saveType, addConditionToCreature, logCondition, logImmunity]);

    // Dismiss hygiene (save-dismissed sweep family, 2026-11-05): drain the
    // queue's un-rolled Dismiss with a neutral "dismissed — unaffected" row +
    // save_dismissed log row (no condition applied) so the base's all-resolved
    // gate fires and Done appears — instead of the buttonless freeze.
    const handleSaveDismissedOverride = useCallback((event, ctx) => {
        const detail = event.detail;
        if (!detail || !detail.promptId) return;

        const pending = ctx.pendingPrompts.find(p => p.promptId === detail.promptId);
        if (!pending) return;

        logSaveDismissed(campaignName, { casterName: attackerName, abilityName: featureName, targetName: pending.targetName, saveDc, saveType, logPrefix: '[SetConditionModal]' });

        ctx.setResults(prev => [...prev, dismissedNoEffectResult(pending.targetName)]);
        ctx.setPendingPrompts(prev => prev.filter(p => p.promptId !== detail.promptId));
    }, [campaignName, attackerName, saveDc, featureName, saveType]);

    const conditionLabel = conditionName.charAt(0).toUpperCase() + conditionName.slice(1)
        + (additionalCondition ? ' & ' + additionalCondition.charAt(0).toUpperCase() + additionalCondition.slice(1) : '');

    const onAllResolved = useCallback((payload) => {
        if (featureName.toLowerCase().includes('turn undead')) {
            const failedTargets = payload.results.filter(res => !res.success).map(res => res.targetName);
            if (failedTargets.length > 0) {
                window.dispatchEvent(new CustomEvent('turn-undead-result', {
                    detail: {
                        failedTargets,
                        attackerName,
                        saveDc,
                        saveType,
                        campaignName,
                    },
                }));
            }
        }
    }, [featureName, attackerName, saveDc, saveType, campaignName]);

    const isTurnUndead = featureName.toLowerCase().includes('turn undead');

    const renderBody = (ctx) => {
        if (!ctx.processing) {
            return (
                <>
                    {isTurnUndead && ctx.eligibleTargets.length === 0 && (
                        <p>No undead creatures found within range.</p>
                    )}
                    {!(isTurnUndead && ctx.eligibleTargets.length === 0) && (
                        <p>Select creatures within {rangeFeet} feet. Each must make a <strong>{saveType}</strong> saving throw (DC {saveDc}) or become <strong>{conditionLabel}</strong> {conditionDurationText(durationRounds)}.</p>
                    )}
                    <p className="sp-note">Targets selected: {ctx.selected.size}/{ctx.eligibleTargets.length}{Number.isFinite(maxTargets) ? ` (max ${maxTargets})` : ' (all undead in range)'}</p>
                    {renderTargetList({ eligibleTargets: ctx.eligibleTargets, selected: ctx.selected, toggleTarget: ctx.toggleTarget, maxTargets })}
                </>
            );
        }

        return (
            <>
                <p>Resolving {saveType} saving throws (DC {saveDc})...</p>
                <div className="abjure-results-list">
                    {ctx.results.map(r => (
                        <div key={r.targetName} className={`abjure-result ${r.success ? 'abjure-result-success' : 'abjure-result-fail'}`}>
                            <strong>{r.targetName}</strong>: {r.dismissed ? 'Save dismissed — unaffected' : r.success ? 'Saved — unaffected' : `Failed — ${conditionLabel}!`}{!r.dismissed && typeof r.roll === 'number' && <> (Roll: {r.roll}{r.saveBonus !== 0 ? ' +' + r.saveBonus : ''} = {r.total})</>}
                        </div>
                    ))}
                    {ctx.pendingPrompts.map(p => (
                        <div key={p.promptId} className="abjure-result abjure-result-pending">
                            <strong>{p.targetName}</strong>: <em>Waiting for save roll...</em>
                        </div>
                    ))}
                </div>
                {ctx.allResolved && (
                    <p className="sp-note" style={{ marginTop: '8px' }}>All targets resolved.</p>
                )}
            </>
        );
    };

    const renderActions = (ctx) => {
        if (!ctx.processing) {
            return (
                <>
                    <button className="sp-roll-btn" onClick={ctx.handleApply} disabled={ctx.selected.size === 0 || (isTurnUndead && ctx.eligibleTargets.length === 0)} type="button">
                        <i className="fa-solid fa-dice-d20"></i> {featureName} ({ctx.selected.size} target{ctx.selected.size !== 1 ? 's' : ''})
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

    return (
        <AreaEffectTargetModalBase
            combatSummary={combatSummary}
            attackerName={attackerName}
            attackerPos={attackerPos}
            saveDc={saveDc}
            campaignName={campaignName}
            mapData={mapData}
            monsters={monsters}
            featureName={featureName}
            saveType={saveType}
            rangeFeet={rangeFeet}
            onClose={onClose}
            characters={characters}
            icon="fa-solid fa-dice-d20"
            handleApplyOverride={handleApplyOverride}
            handleSaveResultOverride={handleSaveResultOverride}
            handleSaveDismissedOverride={handleSaveDismissedOverride}
            onAllResolved={onAllResolved}
            renderBody={renderBody}
            renderActions={renderActions}
            turnUndead={isTurnUndead}
            shape={shape}
            attackerGridX={attackerGridX}
            attackerGridY={attackerGridY}
            includeCaster={includeCaster}
            maxTargets={maxTargets}
        />
    );
}

export default SetConditionModal;
