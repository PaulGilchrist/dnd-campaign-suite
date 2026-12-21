// Single source of truth for the save-roll advantage lane (W15(a) ruling —
// test-maintain-gated.md SESSION 25 Wave 15: "REROLLS READ ALL ADVANTAGE
// SOURCES"). computeSaveAdvantage answers the FULL advantage census for a
// save — the explicit prompt flag, then the passive sources (saveModifiers,
// Dodge, Zealous Presence, Beacon of Hope, Foresight, Empyrean Bolster,
// Protection from Poison (poison saves only), Circle of Power, Holy Aura,
// Holy Nimbus) — and rollSaveDice/saveRollMode are the RAW-offset arithmetic
// that turns the census answer into dice.
//
// The saveModifiers channel carries the CLA-034 condition key, the CLA-324
// against_spell origin gate, and the #22 situation-detection disjuncts
// (digest, owner ruling SESSION 29 wave-77): 'magic' (Gnome Cunning 2014 —
// spell-origin + ability-scoped), unconditional ability-scoped rows (Gnomish
// Cunning 2024), and 'not_incapacitated' (Danger Sense 2024 — DEX-scoped +
// live-condition read).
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

// CLA-324 spell/magic origin channel — the app's "against magic/spell" signal:
// the prompt's own spell-origin flag (monster-card save attacks, spell save-
// damage prompts) or a spell-save-owned campaign lastAttack from the spell
// pipeline. ONE check, shared by the against_spell (Spell Resistance) and the
// #22 'magic' (Gnome Cunning) disjuncts — no duplicate origin arithmetic.
function isSpellOriginSave(current, campaignName) {
  const lastAttackOrigin = getRuntimeValue('campaign', 'lastAttack', campaignName) || {};
  return current.isSpellDamage === true ||
    (lastAttackOrigin.rollType === 'spell-save' && (!current.attackerName || lastAttackOrigin.attackerName === current.attackerName));
}

// #22 ability scoping: a modifier carrying an ability list grants only on
// saves of those abilities (Gnome Cunning INT/WIS/CHA; Danger Sense DEX).
// normalizeSaveType handles both authored casings ('wis' / 'WIS' / 'Wisdom').
function saveAbilityMatchesModifier(current, mod) {
  if (!mod.abilities || mod.abilities.length === 0) return true;
  return mod.abilities.includes(normalizeSaveType(current.saveType));
}

// #22 Danger Sense (2024) suppression read — the target's live condition
// list, the save-lane fleet idiom (SavePromptModal.jsx getEvasionContext /
// useLoggedDiceRollSaves resolveEvasionFlags): literal 'incapacitated',
// matching the PHB-2024 text ("unless you have the Incapacitated condition").
function isTargetIncapacitated(current, campaignName) {
  const targetConditions = getRuntimeValue(current?.targetName, 'activeConditions', campaignName) || [];
  return targetConditions.some(c => String(c).toLowerCase() === 'incapacitated');
}

// #22 situation gates (digest, owner ruling SESSION 29 wave-77 — "build full
// situation-detection"; RAW-backed) — the producer-gap disjuncts, one branch
// per disk condition token. Hoisted sibling to keep modifierListGrantsAdvantage
// under the §45 complexity ceiling (the hoist-idiom the fleet save lanes use).
// The condition tokens are mutually exclusive (one string), so the early
// returns are behavior-identical to the original fall-through chain.
function modifierSituationGrants(current, mod, campaignName) {
  // CLA-324: against_spell advantage only on saves against spells — spell-origin
  // is identifiable from the prompt flag (monster-card save attacks, spell save-damage
  // prompts) or a spell-save-owned campaign lastAttack from the spell pipeline.
  if (mod.condition === 'against_spell') {
    return isSpellOriginSave(current, campaignName);
  }
  // Gnome Cunning (2014) — "advantage on all Intelligence, Wisdom, and Charisma
  // saving throws against magic" (public/data/races.json). The 'magic' condition
  // rides the CLA-324 spell-origin channel + the row's ability list.
  if (mod.condition === 'magic') {
    return isSpellOriginSave(current, campaignName) && saveAbilityMatchesModifier(current, mod);
  }
  // Gnomish Cunning (2024) — "You have Advantage on Intelligence, Wisdom, and
  // Charisma saving throws." (PHB-2024 p.191 / SRD 5.2.1 — the 2014 "against
  // magic" qualifier is retired). The corrected 2024 disk row carries NO
  // condition + the ability list — the unconditional shape the 2024 War Caster
  // concentration row already uses.
  if (!mod.condition && mod.abilities && mod.abilities.length > 0) {
    return saveAbilityMatchesModifier(current, mod);
  }
  // Danger Sense (2024) — "You have Advantage on Dexterity saving throws unless
  // you have the Incapacitated condition." (PHB-2024). The corrected 2024 disk
  // row carries the 'not_incapacitated' token + the DEX ability scope. (The
  // 2014 'visible_effect' row stays inert: RAW requires "effects that you can
  // see" and the app has no visibility producer — #22 STOP+REPORT blocker,
  // owner short-list.)
  if (mod.condition === 'not_incapacitated') {
    return !isTargetIncapacitated(current, campaignName) && saveAbilityMatchesModifier(current, mod);
  }
  return false;
}

function modifierListGrantsAdvantage(current, saveModifiers, campaignName) {
  const saveConditions = saveConditionsOfPrompt(current);
  for (const mod of saveModifiers) {
    if (mod.target !== 'saving_throw' || mod.effect !== 'advantage') continue;
    if (modifierSituationGrants(current, mod, campaignName)) return true;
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

// Owner ruling #20(a) (2026-12-20 — RAW-backed census extension): Foresight
// grants "advantage on attack rolls, ability checks, and saving throws"
// (2014) / "Advantage on D20 Tests" (2024) — the root-te read, the
// isBeaconOfHopeAdvantage shape (SP-014 root bucket + te.target match).
function isForesightSaveAdvantage(current, campaignName) {
  const rootTargetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
  return rootTargetEffects.some(te => te.target === current.targetName && te.effect === 'foresight');
}

// Owner ruling #20(b) (2026-12-20 — RAW-backed): Empyrean Bolster (MA-0694
// legendary action) — "the empyrean and each ally within 30 feet of it gain
// Advantage on D20 Tests" (monsters.json). Same root-te shape; PCs excluded
// from the auto-stamper, so the GM-manual-add face is the live carrier.
function isBolsterSaveAdvantage(current, campaignName) {
  const rootTargetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
  return rootTargetEffects.some(te => te.target === current.targetName && te.effect === 'bolster_advantage');
}

// Owner ruling #20(c) (2026-12-20 — RAW-scoped): Protection from Poison
// grants "advantage on saving throws against being poisoned" (2014) /
// "Advantage on saving throws to avoid or end the Poisoned condition" (2024)
// — POISON saves ONLY. The buff's saveAdvantageTypes marker
// (protectionFromPoisonHandler stamps ['poisoned']) + the prompt carrying the
// Poisoned condition (saveConditionsOfPrompt — the CLA-034 channel). The
// conditionKey/marker predicate mirrors conditionSaveService.js
// hasProtectionFromPoisonAdvantage (the condition-save lane's already-scoped
// face). The old blanket-while-poisoned face (conditionEffects.js
// applyProtectionFromPoisonAdvantage) is RETIRED with this scoping.
function isProtectionFromPoisonSaveAdvantage(current, campaignName) {
  const saveConditions = saveConditionsOfPrompt(current);
  if (!saveConditions.some(c => {
    const key = String(c).toLowerCase();
    return key === 'poisoned' || key === 'poison';
  })) return false;
  const targetActiveBuffs = getRuntimeValue(current?.targetName, 'activeBuffs', campaignName) || [];
  return Array.isArray(targetActiveBuffs) && targetActiveBuffs.some(
    b => b && b.name === 'Protection from Poison' && b.saveAdvantageTypes?.includes('poisoned'));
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
  // #20(a) Foresight: Advantage on D20 Tests (RAW-backed — saves included).
  if (isForesightSaveAdvantage(current, campaignName)) return true;
  // #20(b) Empyrean Bolster: Advantage on D20 Tests (RAW-backed — saves included).
  if (isBolsterSaveAdvantage(current, campaignName)) return true;
  // #20(c) Protection from Poison: advantage on POISON saves only (RAW-scoped).
  if (isProtectionFromPoisonSaveAdvantage(current, campaignName)) return true;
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