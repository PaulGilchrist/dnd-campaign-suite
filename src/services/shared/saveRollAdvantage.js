// Single source of truth for the save-roll advantage lane (W15(a) ruling —
// test-maintain-gated.md SESSION 25 Wave 15: "REROLLS READ ALL ADVANTAGE
// SOURCES"). computeSaveAdvantage answers the FULL advantage census for a
// save — the explicit prompt flag, then the passive sources (saveModifiers,
// Dodge, Zealous Presence, Beacon of Hope, Circle of Power, Holy Aura, Holy
// Nimbus) — and rollSaveDice/saveRollMode are the RAW-offset arithmetic that
// turns the census answer into dice.
//
// The extraction CONSOLIDATES the three former copies of the RAW-offset
// arithmetic into this one module (no duplicate arithmetic survives):
//   1. the primary modal — SavePromptModal.jsx rollSaveDice/saveRollMode
//      (fixpass#453),
//   2. the concentration twin — concentrationPromptRoll.js inline offset +
//      mode expression (the "concentration doctrine" the other two cited),
//   3. the reroll helper — savePromptHandlers.js rollRerollDice (fixpass#454).
// The reroll lane now reads the FULL census through computeSaveAdvantage
// (W15(a) — fixpass#454 had fixed only the EXPLICIT-FLAG face; the passive
// sources were the known remainder). The concentration twin's own advantage
// census stays concentration-specific there (Holy Aura + CON-concentration
// saveModifiers); only the offset arithmetic consolidates — behavior
// identical.
//
// Census order is law: the explicit flag outranks everything (even
// disadvantage); disadvantage cancels every passive source; passive sources
// apply only when the save carries neither flag.

import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { rollD20 } from '../dice/diceRoller.js';
import { normalizeSaveType } from '../rules/combat/applyDamage.js';
import { hasBuffEffect } from '../automation/common/buffToggle.js';
import { isCircleOfPowerActive } from '../automation/handlers/buffs/circleOfPowerHandler.js';
import { getHolyAuraSaveAdvantage, getHolyNimbusSaveAdvantage } from '../../components/common/savePromptUtils.js';

// CLA-034: conditional_advantage passives with condition:"charmed"/"frightened"
// (Beguiling Twist, Brave, Fey Ancestry) mean "advantage on saves AGAINST that
// condition" — key on the condition this save is rolled against (prompt
// condition/saveConditions), never on the target merely having the condition
// active (which over-granted on unrelated saves and missed fresh saves).
function saveConditionsOfPrompt(current) {
  if (current.condition) return [current.condition];
  return current.saveConditions || [];
}

function modifierListGrantsAdvantage(current, saveModifiers, campaignName) {
  const saveConditions = saveConditionsOfPrompt(current);
  for (const mod of saveModifiers) {
    if (mod.target !== 'saving_throw' || mod.effect !== 'advantage') continue;
    if (mod.condition === 'against_spell') {
      // CLA-324: against_spell advantage only on saves against spells — spell-origin is
      // identifiable from the prompt flag (monster-card save attacks, spell save-damage
      // prompts) or a spell-save-owned campaign lastAttack from the spell pipeline.
      const lastAttackOrigin = getRuntimeValue('campaign', 'lastAttack', campaignName) || {};
      const spellOrigin = current.isSpellDamage === true ||
        (lastAttackOrigin.rollType === 'spell-save' && (!current.attackerName || lastAttackOrigin.attackerName === current.attackerName));
      if (spellOrigin) return true;
    }
    if (mod.condition && saveConditions.includes(mod.condition)) return true;
  }
  return false;
}

function isDodgeDexAdvantage(current, characters, campaignName) {
  const targetActiveBuffs = getRuntimeValue(current?.targetName, 'activeBuffs', campaignName) || [];
  const isDodgeActive = Array.isArray(targetActiveBuffs) && targetActiveBuffs.some(b => b.effect === 'dodge');
  const isDexSave = (current.saveType || '').toUpperCase() === 'DEX';
  // BA-001: 2014-only clause — 2024 Dodge grants no saving-throw benefit.
  const is2024 = ((characters || []).find(c => c.name === current?.targetName)?.rules || '5e') === '2024';
  return isDodgeActive && isDexSave && !is2024;
}

// SP-014: beacon te lives at campaign ROOT targetEffects (producers write
// via writeTargetEffectsBucket — services/combat/conditions/targetEffectsBucket.js)); the
// per-characters probe never populated. Mirrors the root-read lane
// (useLoggedDiceRollSaves.js:315/:76) plus
// te.target matching so another creature's beacon never grants cross-target.
function isBeaconOfHopeAdvantage(current, campaignName) {
  const rootTargetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
  return rootTargetEffects.some(te => te.target === current.targetName && te.effect === 'beacon_of_hope') && normalizeSaveType(current.saveType) === 'WIS';
}

export function computeSaveAdvantage({ current, campaignName, hasDisadvantage, saveModifiers, characters }) {
  if (current.advantage) return true;
  if (hasDisadvantage) return false;
  if (saveModifiers && saveModifiers.length > 0 && modifierListGrantsAdvantage(current, saveModifiers, campaignName)) return true;
  // Dodge: advantage on Dexterity saving throws only
  if (isDodgeDexAdvantage(current, characters, campaignName)) return true;
  // CLA-394 Zealous Presence: blanket advantage on saving throws (buff effect
  // advantage_attacks_and_saves) — mirrors the Dodge block shape.
  if (hasBuffEffect(current?.targetName, 'advantage_attacks_and_saves', campaignName)) return true;
  // Beacon of Hope: advantage on Wisdom saving throws
  if (isBeaconOfHopeAdvantage(current, campaignName)) return true;
  // Circle of Power: blanket advantage on saving throws
  if (isCircleOfPowerActive(current.targetName, campaignName)) return true;
  // Holy Aura: advantage on all saving throws for warded targets
  if (getHolyAuraSaveAdvantage(current, campaignName)) return true;
  // Source-restricted save advantage (e.g. Holy Nimbus: advantage against Fiends/Undead for allies)
  return !!getHolyNimbusSaveAdvantage(current, characters, campaignName);
}

export function rollSaveDice(hasAdvantage, hasDisadvantage) {
  // RAW: advantage and disadvantage OFFSET into a plain d20 — the
  // campaign-log wording '(advantage & disadvantage cancel)' (savePrompt.js
  // describeSaveRoll) and the concentration doctrine this module consolidated
  // (concentrationPromptRoll.js) are the anchors. fixpass#453 flipped the old
  // keep-the-min face (disadvantage won over an explicit advantage flag) to
  // match: ONE physical die, never two. Plain/adv/dis faces byte-identical.
  if (hasAdvantage === hasDisadvantage) {
    const roll = rollD20();
    return { roll1: roll, roll2: roll, finalRoll: roll };
  }
  const roll1 = rollD20();
  const roll2 = rollD20();
  const finalRoll = hasDisadvantage ? Math.min(roll1, roll2) : Math.max(roll1, roll2);
  return { roll1, roll2, finalRoll };
}

export function saveRollMode(hasAdvantage, hasDisadvantage) {
  // RAW offset: equal flags (both or neither) → a plain roll — the mode must
  // match the single die actually rolled (a lone die is never
  // 'advantage'/'disadvantage'; the concentration doctrine's original wording).
  if (hasAdvantage === hasDisadvantage) return 'normal';
  return hasAdvantage ? 'advantage' : 'disadvantage';
}