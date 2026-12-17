import { rollD20 } from '../../services/dice/diceRoller.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';
import { getSaveDisadvantage } from './savePromptUtils.js';

// RAW flag offset for the reroll lane (fixpass#454) — mirrors the primary
// lane's arithmetic exactly (SavePromptModal.jsx rollSaveDice + saveRollMode,
// fixpass#453) and the concentration doctrine (concentrationPromptRoll.js
// :81-100): equal flags (both or neither) → ONE physical die, mode 'normal';
// advantage-only → two dice, keep the higher; disadvantage-only → two dice,
// keep the lower. A reroll re-rolls the SAME save, so the save's flags are
// honored here exactly as the primary roll honored them — the old
// advantage-blind min face made a reroll strictly worse than the roll it
// replaced (both flags: min instead of plain; advantage: plain instead of max).
// The primary lane's rollSaveDice is the twin; it is NOT importable (local to
// SavePromptModal.jsx) so the doctrine is mirrored here with the cite.
function rollRerollDice(hasAdvantage, hasDisadvantage) {
  if (hasAdvantage === hasDisadvantage) {
    const roll = rollD20();
    return { roll1: roll, roll2: roll, finalRoll: roll, mode: 'normal' };
  }
  const roll1 = rollD20();
  const roll2 = rollD20();
  return {
    roll1,
    roll2,
    finalRoll: hasDisadvantage ? Math.min(roll1, roll2) : Math.max(roll1, roll2),
    mode: hasAdvantage ? 'advantage' : 'disadvantage',
  };
}

function doReroll({ campaignName, characters, activeMapName, current, extraBonus }) {
  if (!current) return;
  let saveBonus = 0;
  try {
    const character = (characters || []).find(c => {
      const name = typeof c === 'string' ? c : c.name;
      return name && name === current.targetName;
    });
    if (character && typeof character !== 'string') {
      saveBonus = getAbilitySaveBonus(character.computedStats || character, current.saveType);
    }
  } catch { /* ignore */ }
  const aura = computeAuraBonus({ targetName: current.targetName, characters, campaignName, activeMapName, allCreatures: getCombatSummary(campaignName)?.creatures });
  return aura.then(a => {
    // The prompt's explicit advantage flag (the charm-lane producer writes it,
    // charmSpellUtils.js:172) — mirrors computeSaveAdvantage's first line
    // (SavePromptModal.jsx:110). Passive-source advantage (Dodge, Holy Aura,
    // saveModifiers…) is the reroll lane's KNOWN REMAINDER: the full advantage
    // census lives inside SavePromptModal.jsx and cannot be shared without
    // editing it (fixpass#454 follow-on face).
    const { roll1, roll2, finalRoll, mode } = rollRerollDice(!!current.advantage, getSaveDisadvantage(current, campaignName));
    const total = finalRoll + saveBonus + a.bonus + extraBonus;
    const success = total >= current.saveDc;
    return { success, finalRoll, total, saveBonus: saveBonus + a.bonus + extraBonus, roll1, roll2, mode, aura: a };
  });
}

function submitReroll({ submitSaveResult, result, current, bonusDetail, note, healingName, healingNote }) {
  submitSaveResult({
    promptId: current.promptId, targetName: current.targetName, success: result.success,
    roll: result.finalRoll, total: result.total, saveBonus: result.saveBonus,
    rawRolls: [result.roll1, result.roll2], mode: result.mode, bonusDetail,
    saveType: current.saveType, saveDc: current.saveDc, condition: current.condition,
    sourceName: current.sourceName, damageFormula: current.damageFormula,
    damageType: current.damageType, rawDamage: current.rawDamage, dcSuccess: current.dcSuccess,
    secondaryFormula: current.secondaryFormula, secondaryDamageType: current.secondaryDamageType,
    secondaryRawDamage: current.secondaryRawDamage, note, healingName, healingNote,
  });
}

export function createFanaticalFocusHandler({ campaignName, characters, activeMapName, current, rageDamageBonus, fanaticalFocusAvailable, setRerollUsedForSave, submitSaveResult }) {
  return async () => {
    if (!fanaticalFocusAvailable || !current) return;
    setRerollUsedForSave(true);
    setRuntimeValue(current.targetName, 'fanaticalFocusUsed', true, campaignName);
    const result = await doReroll({ campaignName, characters, activeMapName, current, extraBonus: rageDamageBonus });
    submitReroll({ submitSaveResult, result, current, bonusDetail: `(+${rageDamageBonus} Fanatical Focus)`, note: 'fanatical_focus_reroll', healingName: 'Fanatical Focus', healingNote: 'fanatical_focus_hp_restore' });
  };
}

export function createDisciplinedSurvivorHandler({ campaignName, characters, activeMapName, current, currentFocusPoints, disciplinedSurvivorAvailable, setRerollUsedForSave, submitSaveResult }) {
  return async () => {
    if (!disciplinedSurvivorAvailable || !current) return;
    setRerollUsedForSave(true);
    setRuntimeValue(current.targetName, 'focusPoints', currentFocusPoints - 1, campaignName);
    const result = await doReroll({ campaignName, characters, activeMapName, current, extraBonus: 0 });
    submitReroll({ submitSaveResult, result, current, bonusDetail: '(-1 Focus Point)', note: 'disciplined_survivor_reroll', healingName: 'Disciplined Survivor', healingNote: 'disciplined_survivor_hp_restore' });
  };
}

export function createGuardedMindHandler({ campaignName, current, guardedMindAvailable, setRerollUsedForSave, submitSaveResult }) {
  return async () => {
    if (!guardedMindAvailable || !current) return;
    setRerollUsedForSave(true);
    setRuntimeValue(current.targetName, '_guardedMind_usedRest', 'rest', campaignName);
    const saveLabel = (current.saveType || 'Save').toUpperCase();
    submitSaveResult({
      promptId: current.promptId, targetName: current.targetName, success: true,
      roll: 20, total: current.saveDc, saveBonus: 0, rawRolls: [20], mode: 'normal',
      bonusDetail: '(Guarded Mind)', saveType: current.saveType, saveDc: current.saveDc,
      condition: current.condition, sourceName: current.sourceName,
      damageFormula: current.damageFormula, damageType: current.damageType,
      rawDamage: current.rawDamage, dcSuccess: current.dcSuccess,
      secondaryFormula: current.secondaryFormula, secondaryDamageType: current.secondaryDamageType,
      secondaryRawDamage: current.secondaryRawDamage, note: 'guarded_mind_reroll',
      healingName: 'Guarded Mind', healingNote: 'guarded_mind_hp_restore',
    });
    addEntry(campaignName, {
      type: 'ability_use', characterName: current.targetName, abilityName: 'Guarded Mind',
      description: `${current.targetName} used Guarded Mind to override a failed ${saveLabel} save.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[SavePromptModal] Error:', e); });
  };
}

export function createIndomitableHandler({ campaignName, characters, activeMapName, current, indomitableAvailable, currentUses, maxUses, rerollBonus, setRerollUsedForSave, submitSaveResult }) {
  return async () => {
    if (!indomitableAvailable || !current) return;
    setRerollUsedForSave(true);
    const max = maxUses || 1;
    if (currentUses >= max) return;
    setRuntimeValue(current.targetName, 'indomitableUses', currentUses + 1, campaignName);
    const result = await doReroll({ campaignName, characters, activeMapName, current, extraBonus: rerollBonus });
    submitReroll({ submitSaveResult, result, current, bonusDetail: `(+${rerollBonus} Indomitable)`, note: 'indomitable_reroll', healingName: 'Indomitable', healingNote: 'indomitable_hp_restore' });
    const saveLabel = (current.saveType || 'Save').toUpperCase();
    addEntry(campaignName, {
      type: 'ability_use', characterName: current.targetName, abilityName: 'Indomitable',
      description: `${current.targetName} used Indomitable to reroll a failed ${saveLabel} saving throw (+${rerollBonus}). Uses used: ${currentUses + 1}/${max}.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[SavePromptModal] Error logging Indomitable reroll:', e); });
  };
}

export function createLivingLegendHandler({ campaignName, characters, activeMapName, current, livingLegendAvailable, setRerollUsedForSave, submitSaveResult }) {
  return async () => {
    if (!livingLegendAvailable || !current) return;
    setRerollUsedForSave(true);
    const result = await doReroll({ campaignName, characters, activeMapName, current, extraBonus: 0 });
    submitReroll({ submitSaveResult, result, current, bonusDetail: undefined, note: 'living_legend_reroll', healingName: 'Living Legend', healingNote: 'living_legend_hp_restore' });
  };
}
