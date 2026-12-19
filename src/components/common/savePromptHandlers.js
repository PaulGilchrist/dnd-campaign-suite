import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';
import { getSaveDisadvantage } from './savePromptUtils.js';
import { computeSaveAdvantage, rollSaveDice, saveRollMode } from '../../services/shared/saveRollAdvantage.js';

function doReroll({ campaignName, characters, activeMapName, current, extraBonus }) {
  if (!current) return;
  let saveBonus = 0;
  let saveModifiers = null;
  try {
    const character = (characters || []).find(c => {
      const name = typeof c === 'string' ? c : c.name;
      return name && name === current.targetName;
    });
    if (character && typeof character !== 'string') {
      saveBonus = getAbilitySaveBonus(character.computedStats || character, current.saveType);
      saveModifiers = character.saveModifiers || character.computedStats?.saveModifiers;
    }
  } catch { /* ignore */ }
  const aura = computeAuraBonus({ targetName: current.targetName, characters, campaignName, activeMapName, allCreatures: getCombatSummary(campaignName)?.creatures });
  return aura.then(a => {
    // W15(a) (owner ruling, test-maintain-gated.md SESSION 25 Wave 15): the
    // reroll reads the FULL advantage census — the SAME shared
    // computeSaveAdvantage the primary roll uses (explicit flag,
    // saveModifiers, Dodge, Zealous Presence, Beacon of Hope, Circle of
    // Power, Holy Aura, Holy Nimbus). fixpass#454 read ONLY the explicit
    // current.advantage flag (the charm-lane producer writes it,
    // charmSpellUtils.js:172); the passive sources were this lane's known
    // remainder until the shared-module extraction. The RAW-offset
    // arithmetic below is the shared rollSaveDice/saveRollMode — this
    // lane's former rollRerollDice was the THIRD COPY of that arithmetic
    // (primary modal + concentration twin + reroll helper); the three
    // copies consolidate in the shared module (one canonical copy, no
    // duplicate arithmetic survives). A reroll re-rolls the SAME save, so
    // the save's advantage is honored here exactly as the primary roll
    // honored it.
    const hasDisadvantage = getSaveDisadvantage(current, campaignName);
    const hasAdvantage = computeSaveAdvantage({ current, campaignName, hasDisadvantage, saveModifiers, characters });
    const { roll1, roll2, finalRoll } = rollSaveDice(hasAdvantage, hasDisadvantage);
    const mode = saveRollMode(hasAdvantage, hasDisadvantage);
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
