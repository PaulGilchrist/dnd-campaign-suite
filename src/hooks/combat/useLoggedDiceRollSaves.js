import { loadCombatSummary } from '../../services/encounters/combatData.js';
import {
    computeDamageAfterEvasion,
    rollSaveForCreature,
    applyDamageToTarget,
    normalizeSaveType,
} from '../../services/rules/combat/applyDamage.js';
import { sendSaveResult } from '../../services/combat/conditions/savePromptService.js';
import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import storage from '../../services/ui/storage.js';
import { MELEE_REACH_FEET } from '../../services/combat/baseCombatActions.js';
import { hasIgnoreResistance, evaluateAutoExpression } from '../../services/combat/automation/automationService.js';
import utils from '../../services/ui/utils.js';
import { isCircleOfPowerActive } from '../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { abilitySaveDisadvantageActive } from '../../services/combat/conditions/targetEffectDefinitions.js';
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';

function consumeSaveDisadvantage(targetEffects, pending, campaignName, saveType) {
    let disadvantage = pending.metamagicHeighten || false;
    const idx = targetEffects.findIndex(te => te.target === pending.targetName && te.effect === 'disadvantage_on_next_save');
    if (idx !== -1) {
        disadvantage = true;
        targetEffects.splice(idx, 1);
        writeTargetEffectsBucket([...targetEffects], campaignName);
    }
    // MA-1352: ability-scoped ability_save_disadvantage te (Psychic Gray Ooze
    // Pseudopod) — scoped to the pending save type, NOT consumed (anchor clock).
    if (abilitySaveDisadvantageActive(targetEffects, pending.targetName, pending.saveType || saveType)) disadvantage = true;
    return disadvantage;
}

// Restore Balance (CLA-295, owner ruling 2026-12-19 Q2): saving throws ARE d20
// rolls — an armed holder within 60 ft who can see the roller cancels this save's
// Advantage/Disadvantage to a single normal d20, mirroring the attack lane's
// maybeCancelForcedMode seam (useLoggedDiceRollAttack.js). All-or-nothing: one
// consumption per armed reaction; the WHOLE save roll forces to normal (both
// flags cleared — no partial effects). rollSaveForCreature keeps the LOWER die
// when both flags are set, so either flag means the roll IS affected; a normal
// save is never consulted (the reaction stays armed). The consume owns the
// campaign-log row (restoreBalanceState.js addEntry — same log shape as the
// attack lane).
async function maybeCancelSaveForcedMode({ disadvantage, saveAdvantage, pending, combatSummary, campaignName }) {
    if (!disadvantage && !saveAdvantage) return { disadvantage, saveAdvantage };
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, pending.targetName, pending.name, 'save');
    return cancelledBy ? { disadvantage: false, saveAdvantage: false } : { disadvantage, saveAdvantage };
}

// Bane/Blade Ward: apply -1d4 penalty to saving throws
function rollBaneSavePenalty(targetEffects, pending) {
    const baneEffectsForSave = targetEffects.filter(te => te.target === pending.targetName && te.effect === 'bane_penalty');
    if (baneEffectsForSave.length === 0) return { penalty: 0, roll: null, displayLabel: 'Bane' };
    const r = rollExpression('1d4');
    if (!r) return { penalty: 0, roll: null, displayLabel: 'Bane' };
    return { penalty: -r.total, roll: r.total, displayLabel: baneEffectsForSave[0].displayLabel || 'Bane' };
}

// Bane/Blade Ward on attacker: grant +1d4 to the target's save when the attacker is cursed
function rollBaneAttackerBonus(targetEffects, pending) {
    if (!pending.attackerName) return { bonus: 0, roll: null, displayLabel: 'Bane' };
    const baneOnAttacker = targetEffects.filter(te => te.target === pending.attackerName && te.effect === 'bane_penalty');
    if (baneOnAttacker.length === 0) return { bonus: 0, roll: null, displayLabel: 'Bane' };
    const r = rollExpression('1d4');
    if (!r) return { bonus: 0, roll: null, displayLabel: 'Bane' };
    return { bonus: r.total, roll: r.total, displayLabel: baneOnAttacker[0].displayLabel || 'Bane' };
}

// Bless: add 1d4 to saving throws
function rollBlessSaveBonus(targetEffects, pending) {
    const blessEffectsForSave = targetEffects.filter(te => te.target === pending.targetName && te.effect === 'bless_bonus');
    if (blessEffectsForSave.length === 0) return 0;
    const r = rollExpression('1d4');
    return r ? r.total : 0;
}

// CLA-324: against_spell advantage only on saves against spells — spell-origin is
// identifiable from the pending prompt flag or a spell-save-owned lastAttack stamp.
function hasSpellOriginSaveAdvantage(targetSaveModifiers, pending, campaignName) {
    const hasAgainstSpellAdvantage = targetSaveModifiers.some(mod => mod.target === 'saving_throw' && mod.effect === 'advantage' && mod.condition === 'against_spell');
    if (!hasAgainstSpellAdvantage) return false;
    const lastAttackOrigin = getRuntimeValue('campaign', 'lastAttack', campaignName) || {};
    const spellOrigin = pending.isSpellDamage === true ||
      (lastAttackOrigin.rollType === 'spell-save' && (!pending.attackerName || lastAttackOrigin.attackerName === pending.attackerName));
    return spellOrigin;
}

// BA-001: 2014-only clause — 2024 Dodge grants attack-roll disadvantage
// against the dodger, NOT advantage on Dexterity saving throws.
function hasDodgeDexSaveAdvantage(targetActiveBuffs, saveType, targetChar) {
    const isDodging = Array.isArray(targetActiveBuffs) && targetActiveBuffs.some(b => b.effect === 'dodge');
    return isDodging && saveType.toUpperCase() === 'DEX' && (targetChar?.rules || '5e') !== '2024';
}

function computeSaveAdvantage(pending, saveType, targetEffects, targetChar, campaignName) {
    const targetSaveModifiers = targetChar?.saveModifiers || targetChar?.computedStats?.saveModifiers || [];
    const advantage = hasSpellOriginSaveAdvantage(targetSaveModifiers, pending, campaignName);
    const targetActiveBuffs = getRuntimeValue(pending.targetName, 'activeBuffs', campaignName) || [];
    const dodgeAdvantage = hasDodgeDexSaveAdvantage(targetActiveBuffs, saveType, targetChar);
    const beaconWisAdvantage = targetEffects.some(te => te.effect === 'beacon_of_hope') && saveType.toUpperCase() === 'WIS';
    const circleOfPowerAdvantage = isCircleOfPowerActive(pending.targetName, campaignName);
    return {
        saveAdvantage: advantage || dodgeAdvantage || beaconWisAdvantage || circleOfPowerAdvantage,
        circleOfPowerAdvantage,
        targetActiveBuffs,
    };
}

// CLA-211: the Leading Evasion chooser is authoritative — ONLY the
// GM-ticked allies fold; Skip (evasionDeclined) grants nobody, and an
// unselected quick-roll target pays full on a failed save.
// Hoisted sibling to keep resolveEvasionFlags under the §45 complexity ceiling.
function resolveSharedEvasionFlags({ pending, evasionOptions, isIncapacitated, hasOwnEvasion }) {
    const { selectedAllies, evasionDeclined } = evasionOptions || {};
    if (hasOwnEvasion || evasionDeclined) return { hasSelectedEvasion: false, hasSharedEvasion: false };
    return { hasSelectedEvasion: !isIncapacitated && (selectedAllies?.has?.(pending.targetName) || false), hasSharedEvasion: false };
}

function resolveEvasionFlags({ pending, targetChar, normalizedSaveType, evasionOptions, campaignName }) {
    const targetConditions = getRuntimeValue(pending.targetName, 'activeConditions', campaignName) || [];
    const isIncapacitated = targetConditions.some(c => String(c).toLowerCase() === 'incapacitated');
    const halfDamage = pending.dcSuccess === 'half';

    const ownEvasion = targetChar?.computedStats?.evasionEffects;
    const hasOwnEvasion = !isIncapacitated && halfDamage && ownEvasion?.some(ef => ef.saveType === normalizedSaveType);
    const { hasSelectedEvasion, hasSharedEvasion } = resolveSharedEvasionFlags({ pending, evasionOptions, isIncapacitated, hasOwnEvasion });
    const hasEvasion = [hasOwnEvasion, hasSelectedEvasion, hasSharedEvasion].some(Boolean) || isCircleOfPowerActive(pending.targetName, campaignName);
    return { hasEvasion, hasOwnEvasion, hasSelectedEvasion, isIncapacitated };
}

function hasBlessedStrikesOptions(pending) {
    return pending.context?.playerStats?.automation?.actions?.some(
        a => a.type === 'damage_bonus' && a.options?.length > 0 && a.options.includes('Potent Spellcasting')
    ) || false;
}

function collectCantripTempHpBonuses(playerStats) {
    const allAutomation = [
        ...(playerStats.automation.actions || []),
        ...(playerStats.automation.passives || []),
    ];
    const cantripBonuses = playerStats.automation.actions.filter(
        a => a.type === 'damage_bonus' && a.options?.length > 0 && a.tempHpExpression
    );
    const upgradedNames = new Set(allAutomation.filter(b => b.upgrades).map(b => b.upgrades));
    return cantripBonuses.filter(b => !upgradedNames.has(b.name));
}

async function grantMissedCantripTempHp(pending, campaignName, characterName) {
    const playerStats = pending.context?.playerStats;
    if (!playerStats?.automation?.actions) return;
    for (const bonus of collectCantripTempHpBonuses(playerStats)) {
        const tempHp = evaluateAutoExpression(bonus.tempHpExpression, playerStats);
        if (!tempHp || isNaN(tempHp) || !(tempHp > 0)) continue;
        const combatSummaryForTargets = await loadCombatSummary(campaignName);
        const allies = combatSummaryForTargets?.creatures?.filter(c =>
            c.type === 'player' || c.type === 'npc' || c.type === 'monster'
        ) || [];
        if (allies.length === 0) continue;
        const targets = allies.map(c => ({
            name: c.name,
            currentHp: c.currentHp,
            maxHp: c.maxHp,
            size: c.size,
            type: c.type,
        }));
        window.dispatchEvent(new CustomEvent('potent-spellcasting-temp-hp', {
            detail: {
                title: 'Improved Blessed Strikes — Potent Spellcasting',
                targets,
                tempHp,
                campaignName,
                attackerName: characterName,
                confirmLabel: 'Grant Temp HP',
            },
            bubbles: true,
        }));
    }
}

function isShieldBlockingMagicMissile(targetActiveBuffs, pending) {
    const isShieldActive = Array.isArray(targetActiveBuffs) && targetActiveBuffs.some(b => b.effect === 'shield');
    const isMagicMissile = pending.name && pending.name.toLowerCase() === 'magic missile';
    return isShieldActive && !!isMagicMissile;
}

function logQuickRollEvasion({ pending, saveResult, saveType, evasionFlags, circleOfPowerAdvantage, logEntry }) {
    const { hasOwnEvasion, hasSelectedEvasion } = evasionFlags;
    // Ledger name convention: the own fold stays 'Evasion'; the chooser-ticked
    // fold carries the authored feature name 'Leading Evasion' (CLA-211) —
    // aligned with the sibling lanes (saveProcessing logSaveEvasionRoll,
    // useLoggedDiceRollEventHandlers logEvasionIfNeeded, handleNpcSaveDamage).
    logEntry({
        type: 'roll',
        characterName: pending.targetName,
        rollType: 'evasion',
        name: hasOwnEvasion ? 'Evasion' : hasSelectedEvasion ? 'Leading Evasion' : circleOfPowerAdvantage ? 'Circle of Power' : 'Leading Evasion',
        targetName: pending.targetName,
        saveType,
        saveDc: pending.saveDc,
        saveResult: saveResult.success ? 'success' : 'failure',
        dcSuccess: pending.dcSuccess,
        timestamp: Date.now(),
        id: utils.guid(),
    });
}

async function adjustQuickRollCantripDamage(finalDamage, pending, saveResult, campaignName, characterName) {
    const isCantripFlag = pending.isCantrip || false;
    if (hasBlessedStrikesOptions(pending) && isCantripFlag && saveResult.success && pending.dcSuccess === 'none') {
        return Math.floor(pending.rawDamage / 2);
    }
    if (isCantripFlag && !saveResult.success && pending.dcSuccess === 'none') {
        await grantMissedCantripTempHp(pending, campaignName, characterName);
    }
    return finalDamage;
}

function buildQuickRollSavePopup({ pending, target, saveResult, finalDamage, applyResult, saveDc, saveType, baneSave, baneAttacker }) {
    return {
        type: 'save-damage',
        name: pending.name,
        formula: pending.formula,
        rolls: pending.rolls,
        total: finalDamage,
        bonus: 0,
        modifier: pending.modifier,
        damageType: pending.damageType,
        targetName: target.name,
        targetCurrentHp: applyResult?.newHp,
        targetOldHp: applyResult?.oldHp,
        targetMaxHp: target.type === 'player'
            ? (getRuntimeValue(target.name, 'hitPoints') ?? 0)
            : target.maxHp,
        saveDc,
        saveType,
        dcSuccess: pending.dcSuccess,
        saveResult,
        finalDamage: applyResult?.finalDamage,
        damageApplied: true,
        damageReduced: applyResult?.damageReduced,
        baneRoll: baneSave.roll,
        baneDisplayLabel: baneSave.displayLabel,
        baneAttackerRoll: baneAttacker.roll,
        baneAttackerDisplayLabel: baneAttacker.displayLabel,
        blessRoll: null,
    };
}

function buildGloriousDefenseBlockPopup(characterName, popupMessage) {
    return {
        type: 'd20',
        rollType: 'attack',
        name: 'Glorious Defense',
        rolls: [],
        bonus: 0,
        targetName: null,
        targetAc: null,
        hit: undefined,
        isAutoMiss: false,
        forcedMode: undefined,
        isCrit: false,
        isAutoCrit: false,
        defensiveDuelistBonus: 0,
        popupMessage,
    };
}

function getCharismaBonus(charactersRef, playerName) {
    return charactersRef?.current?.find(c => c.name === playerName)?.abilities?.find(a => a.name === 'Charisma')?.bonus || 0;
}

function evaluateGloriousDefenseOutcome(lastAttack, chaMod) {
    const newAc = lastAttack.targetAc != null ? lastAttack.targetAc + chaMod : null;
    return newAc != null ? (lastAttack.d20 + lastAttack.bonus >= newAc) : null;
}

function pickGloriousDefenseAttack(playerCreature) {
    const attacks = playerCreature?.attacks || [];
    const meleeAttacks = attacks.filter(a => a.range === MELEE_REACH_FEET);
    return meleeAttacks.length > 0 ? meleeAttacks[0] : attacks[0];
}

export function createSaves(deps) {
    const { characterName, campaignName, setPopupHtml, logEntry, logAndShow, pendingSaves, charactersRef } = deps;

    async function triggerGloriousDefenseCounterAttack() {
        const playerName = characterName;
        const chaBonus = getCharismaBonus(charactersRef, playerName);

        const usesKey = 'gloriousDefenseUses';
        const usesMax = Math.max(1, chaBonus);
        const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
        const currentUses = Number(storedUses ?? usesMax);

        // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a
        // corrupt gloriousDefenseUses bucket coerces to NaN through the ?? selector
        // (which only catches null/undefined — the class-derived usesMax default leg
        // is provably finite), and `NaN <= 0` is FALSE — the gate below would PASS
        // and the spend would write NaN−1 into the bucket (the PP130 root-cause
        // shape). Single-operand: non-finite can ONLY be a corrupt stored bucket.
        // Refuse loudly naming the defect with the lane's own block-popup shape
        // carrying DEFECT-NAMING copy (not the misleading "no uses remaining" row —
        // a corrupt store is NOT an exhaustion face), ZERO writes, no W13=A row.
        // Finite faces (numeric strings included) untouched.
        if (!Number.isFinite(currentUses)) {
            console.error('[useLoggedDiceRollSaves] Refusing Glorious Defense — stored gloriousDefenseUses bucket is not a finite number:', playerName, storedUses);
            setPopupHtml(buildGloriousDefenseBlockPopup(characterName, `${characterName}'s stored Glorious Defense uses are invalid — the counterattack is refused until a GM repairs the bucket.`));
            return;
        }

        if (currentUses <= 0) {
            setPopupHtml(buildGloriousDefenseBlockPopup(characterName, `${characterName} has no uses remaining for Glorious Defense. Recharges on a Long Rest.`));
            return;
        }

        const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);

        if (!lastAttack || lastAttack.targetName !== playerName) {
            setPopupHtml(buildGloriousDefenseBlockPopup(characterName, `${characterName}: The last attack did not target you.`));
            return;
        }

        const chaMod = Math.max(1, chaBonus);
        const wouldHit = evaluateGloriousDefenseOutcome(lastAttack, chaMod);
        const attackerName = lastAttack.attackerName || 'Unknown creature';

        if (wouldHit === true) {
            setPopupHtml(buildGloriousDefenseBlockPopup(characterName, `The CHA bonus (+${chaMod}) was not enough to change the outcome.`));
            return;
        }

        // Attack becomes a miss — use the counterattack
        const combatSummary = await loadCombatSummary(campaignName);
        const playerCreature = combatSummary?.creatures?.find(c => c.type === 'player' && c.name === playerName);
        const attack = pickGloriousDefenseAttack(playerCreature);

        if (!attack) {
            setPopupHtml(buildGloriousDefenseBlockPopup(characterName, `${characterName} has no melee attack available.`));
            return;
        }

        await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

        logEntry({
            type: 'ability_use',
            characterName: playerName,
            abilityName: 'Glorious Defense',
            description: `${playerName} used Glorious Defense against ${attackerName} — the attack misses due to the CHA modifier (${chaMod}) and ${playerName} makes a melee counterattack.`,
            targetName: attackerName,
        }).catch((e) => { console.error("[useLoggedDiceRollSaves] Error:", e); });

        logAndShow(attack.name, attack.hitBonus, 'attack', { targetName: attackerName, forcedMode: undefined });
    }
    async function quickRollPlayerSave(promptId, targetName, saveType, saveDc, evasionOptions) {
        const pending = pendingSaves[promptId];
        if (!pending) return;

        const combatSummary = await loadCombatSummary(campaignName);
        const target = combatSummary?.creatures?.find(c => c.name === pending.targetName);
        if (!target) return;

        const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        const disadvantage = consumeSaveDisadvantage(targetEffects, pending, campaignName, saveType);

        const baneSave = rollBaneSavePenalty(targetEffects, pending);
        const baneAttacker = rollBaneAttackerBonus(targetEffects, pending);
        const blessSaveBonus = rollBlessSaveBonus(targetEffects, pending);

        const targetChar = (charactersRef.current || []).find(c => c.name === pending.targetName);
        const { saveAdvantage, circleOfPowerAdvantage, targetActiveBuffs } = computeSaveAdvantage(pending, saveType, targetEffects, targetChar, campaignName);
        // Restore Balance (CLA-295, Q2): the armed flag is consumed here too —
        // saves are d20 rolls, so the reaction answers them like attack rolls.
        const saveMode = await maybeCancelSaveForcedMode({ disadvantage, saveAdvantage, pending, combatSummary, campaignName });
        const saveResult = rollSaveForCreature(target, saveType, saveDc, saveMode.disadvantage, saveMode.saveAdvantage);
        saveResult.total += baneSave.penalty + blessSaveBonus + baneAttacker.bonus;

        const normalizedSaveType = normalizeSaveType(saveType);
        const evasionFlags = resolveEvasionFlags({ pending, targetChar, normalizedSaveType, evasionOptions, campaignName });
        // MA-0298: Soul Tome combo hit damage is unconditional — full damage on
        // a successful save (the save gates only the trap). MA-0218 semantics
        // (no trap arm) stay byte-identical.
        let finalDamage = pending.soulTomeTrap ? pending.rawDamage : computeDamageAfterEvasion(pending.rawDamage, saveResult.success, pending.dcSuccess, evasionFlags.hasEvasion);

        if (evasionFlags.hasEvasion) {
            logQuickRollEvasion({ pending, saveResult, saveType, evasionFlags, circleOfPowerAdvantage, logEntry });
        }

        if (isShieldBlockingMagicMissile(targetActiveBuffs, pending)) {
            finalDamage = 0;
        }

        finalDamage = await adjustQuickRollCantripDamage(finalDamage, pending, saveResult, campaignName, characterName);
        const ignoreResistance = (pending.playerStats && hasIgnoreResistance(pending.playerStats, pending.damageType)) || false;
        const allCharacters = charactersRef.current || [];
        const applyResult = await applyDamageToTarget(combatSummary, pending.targetName, finalDamage, [pending.damageType], { campaignName, characters: allCharacters, ignoreResistance: ignoreResistance, attackerName: pending.attackerName || characterName });

        storage.set('combatSummary', combatSummary, campaignName);

        delete pendingSaves[promptId];

        sendSaveResult(campaignName, targetName, {
            promptId,
            success: saveResult.success,
            roll: saveResult.roll,
            total: saveResult.total,
            saveBonus: saveResult.bonus,
        });

        setPopupHtml(buildQuickRollSavePopup({ pending, target, saveResult, finalDamage, applyResult, saveDc, saveType, baneSave, baneAttacker }));
    }

    return {
        quickRollPlayerSave,
        triggerGloriousDefenseCounterAttack,
    };
}
