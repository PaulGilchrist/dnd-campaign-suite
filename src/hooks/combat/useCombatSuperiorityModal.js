import { useState, useCallback, useEffect, useRef } from 'react';
import { executeHandler } from '../../services/automation/index.js';
import { setRuntimeValue, getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import { executeManeuver, onCombatSuperioritySelected } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';
import { foldConditionAttackMode } from '../../services/automation/contextBuilder-sync.js';

const CHOICE_MODAL_EVENTS = {
    baitAndSwitchChoice: 'bait-and-switch-modal-show',
    commanderStrikeChoice: 'commander-strike-modal-show',
    rallyChoice: 'rally-choice-modal-show',
    sweepingAttackTarget: 'sweeping-attack-modal-show',
};

const SINGLE_USE_CHOICE_MODALS = ['baitAndSwitchChoice', 'commanderStrikeChoice', 'rallyChoice', 'sweepingAttackTarget'];
const MULTI_USE_CHOICE_MODALS = ['rallyChoice', 'sweepingAttackTarget'];

async function logResultEntries(campaignName, result) {
    if (!result?.logEntries) return;
    for (const entry of result.logEntries) {
        await addEntry(campaignName, entry).catch((e) => { console.error("[useCombatSuperiorityModal:log-error]", e); });
    }
}

function dispatchChoiceModal(result, allowedModalNames) {
    if (result?.type !== 'modal') return false;
    const eventName = allowedModalNames.includes(result.modalName) ? CHOICE_MODAL_EVENTS[result.modalName] : undefined;
    if (!eventName) return false;
    window.dispatchEvent(new CustomEvent(eventName, { detail: result.payload }));
    return true;
}

function buildResultPopupHtml(payload) {
    return typeof payload === 'string'
        ? payload
        : `<b><i class="fa-solid fa-bolt"></i> ${payload.name || 'Combat Superiority'}</b><br/>${payload.description || ''}<br/><span class="dice-roll-hint">click to dismiss</span>`;
}

function showResultPopup(payload, showPopup) {
    showPopup(buildResultPopupHtml(payload));
}

// No-fallback law (charter Class A) — the #1045-family row validator (the
// bonusActionAttackHandler.js house idiom, hoisted for the complexity budget):
// a valid attack row's damageType must be a present, non-blank string; a
// corrupt/absent face refuses, never fabricates a default.
function hasAuthoredDamageType(attack) {
    return typeof attack?.damageType === 'string' && attack.damageType.trim() !== '';
}

function dispatchAttackRollResult(result, rollAttack, conditionAttackMode, extraOptions) {
    if (result?.type !== 'attack_roll' || !rollAttack) return;
    const { attack, targetName } = result.payload;
    // No-fallback law (charter Class A — the #1045/#1098 attack-lane family,
    // the dispatch-seam twin of bonusActionAttackHandler's weapon-row guard):
    // every maneuver payload attack derives from a sheet attack row (the
    // equipment.json census 2026-12-22: every weapon declares damage_type;
    // unarmed rows stamp 'Bludgeoning' in both rulesets), so a typeless
    // payload attack is corrupt-only. The retired `|| 'Slashing'` tail
    // fabricated a type into the roll options (campaign lastAttack stamp +
    // damage resolution + log/popup). Refuse LOUDLY before the roll — zero
    // fabricated writes.
    if (!hasAuthoredDamageType(attack)) {
        console.error('[useCombatSuperiorityModal] Refusing attack-roll dispatch — the maneuver payload attack carries no damageType (never fabricate):', attack);
        return;
    }
    const superiorityDieValue = result.context?.superiorityDieValue || 0;
    const totalHitBonus = attack.hitBonus + superiorityDieValue;
    const baseFormula = result.context?.baseDamageFormula || attack.damageFormula;
    const combinedFormula = superiorityDieValue > 0 && baseFormula ? `${baseFormula} + ${superiorityDieValue} [Superiority]` : (baseFormula || null);
    // W-COND-OA #30 sibling (owner ruling 2026-12-20 — #884's CharReactions
    // OA-roll fold, #891's automation-lane fold): the attacker-own-condition
    // face FOLDS on the Riposte superiority-die roll lane too
    // (foldConditionAttackMode — a blinded attacker's Riposte rolls at
    // disadvantage, RAW: conditions apply to ALL attack rolls, including OAs).
    // The pre-fix `forcedMode: undefined` pin skipped it.
    rollAttack(attack.name, totalHitBonus, {
        targetName,
        forcedMode: foldConditionAttackMode(conditionAttackMode),
        isOpportunityAttack: true,
        autoDamageFormula: combinedFormula,
        autoDamageName: `${attack.name} (Riposte)`,
        damageType: attack.damageType,
        autoDamageRollResult: null,
        superiorityDieValue,
        ...extraOptions,
    });
}

async function rollPrecisionAttackDamage(playerStats, campaignName, rollDamage) {
    const la = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!la?.damageFormula) return;
    // No-fallback law (charter Class A — the #1045/#1098 attack-lane family,
    // the saveProcessing applySaveOutcome damage-branch twin): a lastAttack
    // record carrying a damage formula but no damageType is corrupt — every
    // production writer stamps the pair together (census 2026-12-22: the
    // attack pipeline stamps damageType + autoDamageFormula from the same
    // context; the spell-save/NPC-save/aoe writers stamp `damageType ||
    // null` beside `damageFormula || null`, and every disk row that authors
    // damage authors its type). The retired `|| 'Slashing'` tail fabricated a
    // type into the damage-roll context (resistance resolution + log/popup).
    // Decline the auto roll LOUDLY — the lane's own die-economy bail shape
    // above (the missing-formula bail). Zero fabricated writes.
    if (!hasAuthoredDamageType(la)) {
        console.error('[useCombatSuperiorityModal] Refusing Precision Attack auto damage — lastAttack carries a damageFormula with no damageType (never fabricate):', la.attackName || la.damageName);
        return;
    }
    const damageResult = rollExpression(la.damageFormula);
    if (!damageResult) return;
    rollDamage({
        name: la.damageName || la.attackName,
        formula: la.damageFormula,
        total: damageResult.total,
        rolls: damageResult.rolls,
        modifier: damageResult.modifier,
        context: {
            damageType: la.damageType,
            targetName: la.targetName,
            attackerName: playerStats.name,
        },
    });
}

function buildPrecisionRolls(lastAttackRoll, dieValue) {
    const origBonus = lastAttackRoll.bonus || 0;
    const newTotal = lastAttackRoll.d20 + origBonus + dieValue;
    const newHit = newTotal >= lastAttackRoll.targetAc;
    const wasCrit = lastAttackRoll.isCrit || lastAttackRoll.d20 === 20;
    return { origBonus, newTotal, newHit, wasCrit };
}

// Precision Attack: add the superiority die to the last attack roll, re-resolve hit/miss,
// and trigger damage when the amended roll now hits. Returns true when handled.
async function handlePrecisionAttack({ result, playerStats, campaignName, rollAttack, rollDamage, showPopup }) {
    if (!(result?.effect === 'attack_roll_bonus' && result?.dieValue && rollAttack)) return false;
    const lastAttackRoll = await getRuntimeValue(playerStats.name, 'lastAttackRoll', campaignName);
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    // d20/targetAc legs keep an unknown AC away from the raw >= in
    // buildPrecisionRolls (PP39). damageFormula is NOT a pre-resolve leg —
    // executeManeuver already spent the die before this handler runs, and
    // rollPrecisionAttackDamage declines the auto roll itself when the
    // formula is missing (#33 die-economy bail).
    if (!(lastAttackRoll?.d20 != null && lastAttackRoll?.targetAc != null)) return false;

    const dieValue = result.dieValue;
    const { origBonus, newTotal, newHit, wasCrit } = buildPrecisionRolls(lastAttackRoll, dieValue);

    await setRuntimeValue(playerStats.name, 'lastAttackRoll', {
        ...lastAttackRoll,
        bonus: origBonus + dieValue,
        total: newTotal,
        hit: newHit,
        isCrit: wasCrit,
    }, campaignName);
    await setRuntimeValue('campaign', 'lastAttack', { ...lastAttack, total: newTotal, hit: newHit, isCrit: wasCrit }, campaignName);

    const desc = `Precision Attack: Added ${dieValue} to the attack roll (${lastAttackRoll.d20} + ${origBonus} + ${dieValue} = ${newTotal}). ${newHit ? 'The attack now hits!' : 'The attack still misses.'}`;

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Precision Attack',
        description: desc,
    }).catch((e) => { console.error("[useCombatSuperiorityModal:log-error]", e); });

    if (newHit && rollDamage) {
        await rollPrecisionAttackDamage(playerStats, campaignName, rollDamage);
        setRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', null, campaignName);
        return true;
    }
    showPopup({ type: 'automation_info', name: 'Precision Attack', description: desc });
    return true;
}

// W-COND-OA #30 sibling threading: the sheet's net condition attack mode rides
// the options bag next to onPopupHtml (max-params law — new flags ride ONE
// object param, the SaveAttackAoeModal.jsx:1375 idiom; the first four
// positional args stay stable, and 2-arg calls survive via the default).
export function useCombatSuperiorityModal(playerStats, campaignName, rollAttack, rollDamage, { onPopupHtml, conditionAttackMode } = {}) {
    const [combatSuperiorityModal, setCombatSuperiorityModal] = useState(null);
    const popupHtmlRef = useRef(null);

    const showPopup = useCallback((html) => {
        if (onPopupHtml) {
            onPopupHtml(html);
        }
    }, [onPopupHtml]);

    const handleCombatSuperiorityConfirm = useCallback(async (selectedManeuverNames, singleUseManeuverName) => {
        if (!combatSuperiorityModal) return;
        const modalAction = combatSuperiorityModal.action;
        setCombatSuperiorityModal(null);

        if (singleUseManeuverName) {
            const result = await executeManeuver(modalAction, playerStats, campaignName, singleUseManeuverName);
            await logResultEntries(campaignName, result);
            if (dispatchChoiceModal(result, SINGLE_USE_CHOICE_MODALS)) return;
            if (await handlePrecisionAttack({ result, playerStats, campaignName, rollAttack, rollDamage, showPopup })) return;
            if (result?.type === 'popup') showResultPopup(result.payload, showPopup);
            dispatchAttackRollResult(result, rollAttack, conditionAttackMode, { ripostePopup: result.popup });
            return;
        }

        const result = await onCombatSuperioritySelected(modalAction, playerStats, campaignName, selectedManeuverNames, singleUseManeuverName);
        await logResultEntries(campaignName, result);
        if (dispatchChoiceModal(result, MULTI_USE_CHOICE_MODALS)) return;
        if (result?.type === 'popup') showResultPopup(result.payload, showPopup);
        if (result?.popup) showResultPopup(result.popup, showPopup);
        dispatchAttackRollResult(result, rollAttack, conditionAttackMode, {});
    }, [combatSuperiorityModal, playerStats, campaignName, rollAttack, rollDamage, showPopup, conditionAttackMode]);

    const handleCombatSuperiorityReopenSelection = useCallback(async () => {
        if (!combatSuperiorityModal || !combatSuperiorityModal.action) return;
        const reOpenAction = {
            ...combatSuperiorityModal.action,
            automation: {
                ...combatSuperiorityModal.action.automation,
                forceSelectionMode: true,
            },
        };
        const result = await executeHandler(reOpenAction, playerStats, campaignName, null);
        if (result && result.type === 'modal' && result.modalName === 'combatSuperiority') {
            setCombatSuperiorityModal(result.payload);
        }
    }, [combatSuperiorityModal, playerStats, campaignName]);

    useEffect(() => {
        const parent = document.querySelector('.char-actions');
        if (!parent) return;
        if (typeof globalThis.MutationObserver === 'undefined') return;
        const observer = new globalThis.MutationObserver(() => {
            const popup = parent.querySelector('[class*="popup"]') || parent.querySelector('.popup');
            popupHtmlRef.current = !!popup;
        });
        observer.observe(parent, { childList: true, subtree: true });
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        let handledPending = false;
        const checkAndHandlePending = () => {
            if (combatSuperiorityModal) return;
            const pending = getRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', campaignName);
            if (!pending || (!pending.attackContext && !pending.skillContext)) {
                return;
            }
            if (handledPending) return;
            handledPending = true;

            const promptType = pending.rollType;
            let handlerType;
            if (promptType === 'attack') {
                handlerType = 'combat_superiority_attack_rider';
            } else if (promptType === 'skill_check') {
                handlerType = 'combat_superiority_prompt_skill_check';
            } else {
                return;
            }

            const handlerAction = {
                automation: { type: handlerType },
                name: 'Combat Superiority',
            };

            const checkPopupVisible = () => {
                if (popupHtmlRef.current) {
                    setTimeout(checkPopupVisible, 200);
                    return;
                }
                executeHandler(handlerAction, playerStats, campaignName, null).then(result => {
                    if (result && result.type === 'modal' && result.modalName === 'combatSuperiority') {
                        setCombatSuperiorityModal(result.payload);
                        setRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', null, campaignName);
                    }
                }).catch(e => {
                    console.error('[useCombatSuperiorityModal] Error checking pending prompt:', e);
                    setRuntimeValue(playerStats.name, 'pendingCombatSuperiorityPrompt', null, campaignName);
                });
            };

            checkPopupVisible();
        };

        const intervalId = setInterval(checkAndHandlePending, 500);
        return () => clearInterval(intervalId);
    }, [combatSuperiorityModal, playerStats, campaignName]);

    return {
        combatSuperiorityModal,
        setCombatSuperiorityModal,
        handleCombatSuperiorityConfirm,
        handleCombatSuperiorityReopenSelection,
    };
}
