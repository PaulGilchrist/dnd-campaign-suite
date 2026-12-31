import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import utils from '../../services/ui/utils.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import { sendSaveResult, clearSavePrompt } from '../../services/combat/conditions/savePromptService.js';
import { dropPendingSavePrompt, resolveConsumerlessSavePrompt } from '../../services/automation/common/savePrompt.js';
import { applyReplayedSaveConsequence } from '../../services/automation/common/savePromptConsequence.js';
import Subscriber from './Subscriber.jsx';
import { getSaveDisadvantage, getHolyAuraSaveAdvantage, promptQueueCounterText } from './savePromptUtils.js';
import { computeSaveAdvantage, rollSaveDice, saveRollMode } from '../../services/shared/saveRollAdvantage.js';
import { computeAuraBonus } from '../../services/combat/auras/auraOfProtection.js';
import { usePreRollSaveBreakdown, getLiveBuffSaveBonusParts, resolveTargetSaveBonus, findTargetCharacter, signedBonus } from './savePromptBreakdown.js';
import PreRollBreakdown from './PreRollBreakdown.jsx';
import RollWhyNotes from './RollWhyNotes.jsx';
import { getRuntimeValue, setRuntimeValue, useRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getPendingSavePrompt } from '../../services/combat/auras/pendingSaveRegistry.js';
import { addEntry } from '../../services/ui/logService.js';
import { normalizeSaveType } from '../../services/rules/combat/applyDamage.js';
import { stampLeadingEvasionSelections, clearLeadingEvasionSelection, isLeadingEvasionSelected, LEADING_EVASION_KEY } from '../../services/rules/combat/evasionUtils.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { readCampaignChangeData, filterLiveAdoptedPrompts } from '../../services/campaign/changeDataSnapshot.js';
import storage from '../../services/ui/storage.js';
import './SavePromptModal.css';
import { getPendingPopupSetter } from '../../services/combat/auras/pendingPopupRegistry.js';
import { isCircleOfPowerActive } from '../../services/automation/handlers/buffs/circleOfPowerHandler.js';
import { consumeResistanceSaveBonus } from '../../services/automation/handlers/buffs/resistanceHandler.js';
import { useSaveRerollHandlers } from './useSaveRerollHandlers.js';
import { buildSaveStakesLine } from './promptStakes.js';
import './promptStakes.css';
import './promptFlourish.css';
import { cancelInfernalWoundAfterSaveSuccess } from '../../services/rules/features/infernalWoundService.js';
import { consumeBurstOfIngenuityBuff } from '../../services/encounters/monsterBurstOfIngenuity.js';
import { evaluateAutoExpression } from '../../services/combat/automation/automationService.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';
import { useOverlayEntranceFocus } from '../../hooks/ui/useOverlayEntranceFocus.js';

const GUARDED_MIND_SAVE_TYPES = ['Intelligence', 'Wisdom', 'Charisma', 'INT', 'WIS', 'CHA'];

// CLA-211 role: the Leading Evasion chooser TRIGGER only — "does a shareable
// holder exist in the roster, so should we ask the GM?" It deliberately does
// NOT answer who gets the share (that is the per-prompt selection stamp read
// by EvasionNote/resolveAoESaveEvasion); using presence for grants was the
// retired pre-CLA-211 blanket fold.
function hasShareableEvasionFor(current, characters) {
  if (current.dcSuccess !== 'half') return false;
  const normalizedSaveType = normalizeSaveType(current.saveType);
  return (characters || []).some(c => {
    if (utils.getName(c.name) === utils.getName(current.targetName)) return false;
    const ev = c?.computedStats?.evasionEffects;
    return ev?.some(ef => ef.saveType === normalizedSaveType && ef.shareable && ef.shareRange >= 5);
  });
}

// Reads active conditions once and answers whether the target (or its own
// feature) grants evasion for this save. Shared by roll logic and the note UI.
function getEvasionContext(current, characters, campaignName) {
  const targetConditions = getRuntimeValue(current.targetName, 'activeConditions', campaignName) || [];
  const isIncapacitated = targetConditions.some(c => String(c).toLowerCase() === 'incapacitated');
  const targetChar = (characters || []).find(c => utils.getName(c.name) === utils.getName(current.targetName));
  const ownEvasion = targetChar?.computedStats?.evasionEffects;
  const normalizedSaveType = normalizeSaveType(current.saveType);
  const hasOwnEvasion = !isIncapacitated && ownEvasion?.some(ef => ef.saveType === normalizedSaveType);
  return { isIncapacitated, hasOwnEvasion };
}

function consumeCosmicOmen(campaignName) {
  const cosmicOmenPendingRaw = getRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', campaignName);
  if (cosmicOmenPendingRaw) {
    try {
      const pending = JSON.parse(cosmicOmenPendingRaw);
      if (pending && typeof pending.value === 'number' && pending.value > 0) {
        const isWeal = pending.type === 'Weal';
        const bonus = isWeal ? pending.value : -pending.value;
        const detail = `(${bonus >= 0 ? '+' : ''}${bonus} from ${pending.type})`;
        setRuntimeValue('cosmicOmen', 'cosmicOmenPendingBonus', null, campaignName, true);
        return { bonus, detail };
      }
    } catch (_e) { /* ignore */ }
  }
  return { bonus: 0, detail: '' };
}

// Rolls 1d4 only when at least one matching targetEffect exists for the target.
function rollEffectDie(allTargetEffects, targetName, effect) {
  if (!targetName) return null;
  if (allTargetEffects.filter(te => te.target === targetName && te.effect === effect).length === 0) return null;
  return rollExpression('1d4');
}

// Bane/bless effect dice for the target and its attacker. Rolls in the same
// order as the original inline block: target bane, attacker bane, target bless.
function rollEffectDieContributions(allTargetEffects, current) {
  const baneSaveDie = rollEffectDie(allTargetEffects, current.targetName, 'bane_penalty');
  const baneAttackerDie = current.attackerName ? rollEffectDie(allTargetEffects, current.attackerName, 'bane_penalty') : null;
  const blessSaveDie = rollEffectDie(allTargetEffects, current.targetName, 'bless_bonus');
  return {
    baneSaveRoll: baneSaveDie ? baneSaveDie.total : null,
    baneSavePenalty: baneSaveDie ? -baneSaveDie.total : 0,
    baneAttackerBonus: baneAttackerDie ? baneAttackerDie.total : 0,
    baneAttackerRoll: baneAttackerDie ? baneAttackerDie.total : null,
    blessSaveBonus: blessSaveDie ? blessSaveDie.total : 0,
    blessSaveRoll: blessSaveDie ? blessSaveDie.total : null,
  };
}

// Owner ruling 2026-12-18 (gated addendum 11, verbatim): "They do not sum or
// take first. The highest AC is used from any single warding bond." Concurrent
// bonds do not stack — take the MAX single-bond saveBonus (was: first via
// .find); truthy gate preserved (zero stays hidden).
function resolveWardingBondSaveBonus(current, campaignName) {
  const targetBuffs = getRuntimeValue(current.targetName, 'activeBuffs', campaignName);
  const targetActiveBuffs = Array.isArray(targetBuffs) ? targetBuffs : [];
  let highest = null;
  for (const buff of targetActiveBuffs) {
    if (buff.effect !== 'warding_bond' || !buff.saveBonus) continue;
    if (highest === null || buff.saveBonus > highest) highest = buff.saveBonus;
  }
  return highest === null ? 0 : highest;
}

function buildBonusDetail({ auraBonusStr, cosmicOmenDetail, baneSaveRoll, baneAttackerRoll, blessSaveRoll, wardingBondSaveBonus, resistanceSaveRoll }) {
  const bonusDetailParts = [auraBonusStr, cosmicOmenDetail];
  if (baneSaveRoll) {
    bonusDetailParts.push(`-${baneSaveRoll} [Bane]`);
  }
  if (baneAttackerRoll) {
    bonusDetailParts.push(`+${baneAttackerRoll} [Bane]`);
  }
  if (blessSaveRoll) {
    bonusDetailParts.push(`+${blessSaveRoll} [Bless]`);
  }
  // B1-3 (2014/5e Resistance): the d4 that landed on THIS save — the spell
  // ended the moment it folded (consumeResistanceSaveBonus), so the token
  // rides the same '+N [Bless]' effect-die idiom.
  if (resistanceSaveRoll) {
    bonusDetailParts.push(`+${resistanceSaveRoll} [Resistance]`);
  }
  // Signed token: the roll reader folds ANY truthy saveBonus (a dialled/GM-
  // stamped bond can be negative), so the display must render the negative
  // fold too — '-N [Warding Bond]', the Bane token idiom above. Gating on
  // >0 hid a value the total includes (roll/display disagreement).
  if (wardingBondSaveBonus) {
    bonusDetailParts.push(`${signedBonus(wardingBondSaveBonus)} [Warding Bond]`);
  }
  return bonusDetailParts.filter(Boolean).join(' ') || undefined;
}

function buildSaveDamageFields(current) {
  const rawDamage = current.rawDamage || 0;
  const damageType = current.damageType || null;
  return {
    damageFormula: current.damageFormula || null,
    attackName: current.sourceName || current.name || null,
    damageType,
    rawDamage,
    primaryDamage: rawDamage,
    primaryDamageType: damageType,
    actualDamage: rawDamage,
    damageApplied: rawDamage > 0,
  };
}

function buildSecondaryDamageFields(current) {
  if (!current.secondaryFormula) return {};
  return {
    secondaryFormula: current.secondaryFormula,
    secondaryDamageType: current.secondaryDamageType || null,
    secondaryRawDamage: current.secondaryRawDamage || 0,
    secondaryTotal: current.secondaryRawDamage || 0,
  };
}

function buildLastAttackData(current, { finalRoll, roll1, roll2, result, total, success }) {
  return {
    attackerName: current.attackerName || current.targetName,
    targetName: current.targetName,
    d20: finalRoll,
    d20Rolls: [roll1, roll2],
    // FULL folded bonus (base + aura + omen + bane/bless dice + warding-bond/
    // burst flat folds) — d20 + bonus === total, so save consumers that
    // recompute the total from this record (Boon of Fate, reroll re-surfaces)
    // can never disagree with the modal's live breakdown line.
    bonus: result.saveBonus,
    total,
    rollType: 'save',
    saveType: current.saveType || null,
    saveDc: current.saveDc,
    saveResult: success ? 'success' : 'failure',
    saveConditions: current.condition ? [current.condition] : (current.saveConditions || []),
    ...buildSaveDamageFields(current),
    ...buildSecondaryDamageFields(current),
    timestamp: Date.now(),
  };
}

function computeHasEvasion(current, campaignName, hasOwnEvasion, isIncapacitated, hasSelectedEvasion) {
  const sharedEvasion = !hasOwnEvasion && !isIncapacitated && hasSelectedEvasion;
  return hasOwnEvasion || sharedEvasion || isCircleOfPowerActive(current.targetName, campaignName);
}

function auraBonusString(aura) {
  if (!(aura.bonus > 0)) return undefined;
  return `(+${aura.bonus} aura${aura.sourceName ? ' from ' + aura.sourceName : ''})`;
}

// Restore Balance (CLA-295, owner ruling 2026-12-19 Q2): saving throws ARE d20
// rolls — an armed holder within 60 ft who can see the roller cancels this save's
// Advantage/Disadvantage to a single normal d20, mirroring the attack lane's
// maybeCancelForcedMode seam (useLoggedDiceRollAttack.js). All-or-nothing: one
// consumption per armed reaction; the WHOLE save roll forces to normal (both
// flags cleared — no partial effects). The RAW-offset doctrine (fixpass#453)
// gates the consult: both flags cancel to a plain d20 already, so an unaffected
// roll never spends the reaction (the attack lane's normal-mode pin, extended).
// The consume owns the campaign-log row (restoreBalanceState.js addEntry — same
// log shape as the attack lane).
async function cancelSaveForcedModeIfArmed({ hasAdvantage, hasDisadvantage, current, campaignName }) {
  if (hasAdvantage === hasDisadvantage) return { hasAdvantage, hasDisadvantage };
  const cancelledBy = await consumeArmedRestoreBalance(
    campaignName, getCombatSummary(campaignName), current.targetName, current.name || current.sourceName, 'save',
  );
  return cancelledBy ? { hasAdvantage: false, hasDisadvantage: false } : { hasAdvantage, hasDisadvantage };
}

// Full save-roll resolution: evasion, advantage/disadvantage, dice, and all
// bonus contributions (aura, cosmic omen, bane, bless, warding bond).
async function computeSaveRollOutcome({ current, characters, campaignName, activeMapName, hasSelectedEvasion }) {
  const { saveBonus, saveModifiers } = resolveTargetSaveBonus(current, characters, campaignName);

  const aura = await computeAuraBonus({ targetName: current.targetName, characters, campaignName, activeMapName, allCreatures: getCombatSummary(campaignName)?.creatures });
  const auraBonus = aura.bonus;

  const { isIncapacitated, hasOwnEvasion } = getEvasionContext(current, characters, campaignName);
  const hasEvasion = computeHasEvasion(current, campaignName, hasOwnEvasion, isIncapacitated, hasSelectedEvasion);

  // Restore Balance (CLA-295, Q2): the raw source census feeds the cancel seam;
  // everything below reads the EFFECTIVE mode (one derive point).
  const rawHasDisadvantage = getSaveDisadvantage(current, campaignName);
  const rawHasAdvantage = computeSaveAdvantage({ current, campaignName, hasDisadvantage: rawHasDisadvantage, saveModifiers, characters });
  const { hasAdvantage, hasDisadvantage } = await cancelSaveForcedModeIfArmed({ hasAdvantage: rawHasAdvantage, hasDisadvantage: rawHasDisadvantage, current, campaignName });

  const { roll1, roll2, finalRoll } = rollSaveDice(hasAdvantage, hasDisadvantage);
  const { bonus: cosmicOmenAppliedBonus, detail: cosmicOmenDetail } = consumeCosmicOmen(campaignName);

  // Bane (target + attacker) and bless effect dice, then Warding Bond flat bonus.
  const allTargetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
  const { baneSaveRoll, baneSavePenalty, baneAttackerBonus, baneAttackerRoll, blessSaveBonus, blessSaveRoll } =
    rollEffectDieContributions(allTargetEffects, current);

  // B1-3 (2014/5e Resistance — owner ruling 2026-12-20): the armed d4-to-one-
  // save — rolled AND consumed at this seam (once-then-ends: the spell ends the
  // moment the d4 lands on a save). Unarmed ⇒ byte-inert zero (the burst-of-
  // ingenuity §214 idiom); the 2024 damage-reduction lane never arms this te.
  const resistanceSave = consumeResistanceSaveBonus(current.targetName, campaignName, { saveType: normalizeSaveType(current.saveType) });

  // Warding Bond: +1 flat bonus to saving throws — the highest single bond
  // governs (owner ruling 2026-12-18: MAX, not sum/first).
  const wardingBondSaveBonus = resolveWardingBondSaveBonus(current, campaignName);

  // MA-1510: Burst of Ingenuity ONE-SHOT +2 — same activeBuffs saveBonus
  // fold channel as warding_bond; consume folds + strips the armed stamp on
  // this save (arm→next-resolve-consume §214, playbook §76 live seam).
  const burstSave = consumeBurstOfIngenuityBuff(current.targetName, campaignName, { rollType: 'save', rollName: current.name || current.sourceName });

  const saveBonusTotal = saveBonus + auraBonus + cosmicOmenAppliedBonus + baneSavePenalty + blessSaveBonus + baneAttackerBonus + wardingBondSaveBonus + burstSave.bonus + resistanceSave.bonus;
  const total = finalRoll + saveBonusTotal;
  const success = total >= current.saveDc;
  const bonusDetail = buildBonusDetail({ auraBonusStr: auraBonusString(aura), cosmicOmenDetail, baneSaveRoll, baneAttackerRoll, blessSaveRoll, wardingBondSaveBonus, resistanceSaveRoll: resistanceSave.applied ? resistanceSave.bonus : null });
  const rollMode = saveRollMode(hasAdvantage, hasDisadvantage);

  return {
    hasEvasion, finalRoll, roll1, roll2, saveBonus, auraBonus, cosmicOmenAppliedBonus, total, success,
    result: { success, roll: finalRoll, total, saveBonus: saveBonusTotal, bonusDetail: burstSave.applied ? `${bonusDetail ? bonusDetail + ' ' : ''}+${burstSave.bonus} [Burst of Ingenuity]` : bonusDetail, rawRolls: [roll1, roll2], mode: rollMode, baneRoll: baneSaveRoll, blessRoll: blessSaveRoll, baneAttackerRoll: baneAttackerRoll },
  };
}

function buildResultDispatchDetail({ current, result, saveBonus, rawRolls, rollMode, evasionActive }) {
  return {
    promptId: current.promptId,
    targetName: current.targetName,
    saveType: current.saveType,
    saveDc: current.saveDc,
    success: result.success,
    roll: result.roll,
    total: result.total,
    saveBonus,
    bonusDetail: result.bonusDetail,
    rawDamage: current.rawDamage,
    dcSuccess: current.dcSuccess,
    rawRolls,
    mode: rollMode,
    evasionActive,
  };
}

function computePromptDisplayState(current, campaignName) {
  return {
    abilityLabel: current ? (current.saveType || '').toUpperCase() : '',
    promptHasDisadvantage: current ? getSaveDisadvantage(current, campaignName) : false,
    promptHasAdvantage: current ? (!!current.advantage || getHolyAuraSaveAdvantage(current, campaignName)) : false,
  };
}



// Identity gate for the prompt queue (duplicate-overlay double-mount backlog
// 2026-11-07). A prompt's identity is its promptId when BOTH the queued entry
// and the incoming echo carry one (per-prompt lane); otherwise it falls back
// to the ARRIVAL KEY — one server key holds exactly one live prompt, so a
// second value echo on the same key is an echo of the queued prompt (a local
// write racing its own SSE echo), never a new prompt. This suppresses the
// stale-twin face: an echo whose payload lacks the promptId the queue already
// stored (undefined !== 'p-1' used to pass the old promptId-only check and
// append a second overlay over the SAME server key — rolling/Dismissing one
// DELETEd the key and stranded the twin until its null echo happened to
// land). Genuine multi-prompt stacking is untouched: different promptIds —
// even two prompts sharing one legacy bare-target key (producer collapse
// face, pinned by .dismiss-hygiene) — still decide by promptId. And with
// promptId-unknown on both sides, distinct targets/keys no longer collide
// into a false suppression the way the old `undefined === undefined` equality
// did. A null cleared-key echo reviving/evicting stays in handleEvent's
// cleared branch (clearedPromptKeysRef doctrine in the component below).
function isSamePrompt(p, promptId, keySuffix) {
  if (p.promptId && promptId) return p.promptId === promptId;
  return p.promptKeySuffix === keySuffix;
}

function appendSavePrompt(prev, event, prefix) {
  const keySuffix = event.key.slice(prefix.length);
  if (prev.some(p => isSamePrompt(p, event.data.promptId, keySuffix))) return prev;
  const { sourceAttackerName, attackerName: eventDataAttackerName, targetName: dataTargetName, promptId, ...restData } = event.data;
  // The arrival key identifies the SERVER key this prompt lives on:
  // '<Target>-<promptId>' (per-prompt lane) or bare '<Target>' (legacy/
  // staged producers). Queue it verbatim so Dismiss/Done clear exactly the
  // key that exists instead of guessing at a sibling shape (drained-queue
  // 404 class, backlog 2026-11-03).
  const targetName = dataTargetName
    || (promptId && keySuffix.endsWith(`-${promptId}`)
      ? keySuffix.slice(0, -(promptId.length + 1))
      : keySuffix)
    || null;
  const newPrompt = { targetName, attackerName: eventDataAttackerName || sourceAttackerName, promptId, ...restData, promptKeySuffix: keySuffix };

  return [...prev, newPrompt];
}

// Shared submit path for Dismiss/Done with a resolved result.
function submitResultAndClear(campaignName, current, result, { includeBaneRoll, evasionActive, sendExtra, clearPrompt, advance, characters, combatSummary }) {
  const saveBonus = result.saveBonus;
  const rollMode = result.mode || 'normal';
  const rawRolls = result.rawRolls || [result.roll];

  sendSaveResult(campaignName, current.targetName, {
    promptId: current.promptId,
    success: result.success,
    roll: result.roll,
    total: result.total,
    saveBonus,
    rawRolls,
    mode: rollMode,
    bonusDetail: result.bonusDetail,
    ...sendExtra,
  });

  // Consumerless-replay rescue (must run BEFORE the dispatch below and before
  // dropPendingSavePrompt): when this page holds no live createSaveListener
  // chain for this prompt (the producer died in a reload), this writes the
  // honest save_result + save_lapsed rows and restores the FT-082 base-attack
  // stash store-side. A live same-page chain makes it a no-op (savePrompt.js).
  resolveConsumerlessSavePrompt(campaignName, current, {
    promptId: current.promptId,
    targetName: current.targetName,
    success: result.success,
    roll: result.roll,
    total: result.total,
    saveBonus,
  });

  // Durable replayed-save apply side (bug-replayed-save-prompt-resolves-with-
  // zero-consequences): a stacker prompt carrying a persisted `consequence`
  // contract lands its condition/clock/rows here when no live same-page
  // consumer exists (the owning AoE modal died with a reload). Registry-gated
  // inside (savePromptConsequence.js) — a mounted stacker never double-applies,
  // and prompts without a contract are byte-inert.
  applyReplayedSaveConsequence(campaignName, current, {
    success: result.success,
    roll: result.roll,
    total: result.total,
    saveBonus,
  }, { characters, combatSummary });

  window.dispatchEvent(new CustomEvent('save-result', {
    detail: {
      ...buildResultDispatchDetail({ current, result, saveBonus, rawRolls, rollMode, evasionActive }),
      ...(includeBaneRoll ? { baneRoll: result.baneRoll } : {}),
    },
  }));

  // CLA-211: consume the per-prompt Leading Evasion share stamp AFTER the
  // adjudication dispatch — synchronous listeners read it during dispatch,
  // and the prune POST stays ordered behind sendSaveResult for remote lanes.
  clearLeadingEvasionSelection(campaignName, current.promptId);

  // The creator tab's save-result listener above already swept the bucket
  // row (its write makes this one a no-op via valuesEqual); on a tab without
  // that listener (cross-tab Done, staged lane) this drop is the row's only
  // sweeper — never absent, never double-POSTed.
  dropPendingSavePrompt(campaignName, current.promptId);

  clearPrompt();
  advance();
}

function applyRerollToCombatSummary(campaignName, { roll, rawRolls, saveBonus, total, saveType, saveDc, success, condition, secondaryFormula, secondaryDamageType, secondaryRawDamage }) {
  const cs = getCombatSummary(campaignName);
  if (!cs) return;
  cs.lastAttack = {
    ...cs.lastAttack, d20: roll, d20Rolls: rawRolls, bonus: saveBonus, total,
    saveType: saveType || null, saveDc, saveResult: success ? 'success' : 'failure',
    saveConditions: condition ? [condition] : [], timestamp: Date.now(),
    ...(secondaryFormula ? {
      secondaryFormula, secondaryDamageType: secondaryDamageType || null,
      secondaryRawDamage: secondaryRawDamage || 0, secondaryTotal: secondaryRawDamage || 0,
    } : {}),
  };
  storage.set('combatSummary', cs, campaignName);
}

function restoreHpAfterSuccessfulReroll(campaignName, { targetName, rawDamage, dcSuccess, healingName, healingNote }) {
  const lastAttack = getRuntimeValue('campaign', 'lastAttack', campaignName);
  const actualDamageApplied = lastAttack?.finalDamage ?? lastAttack?.primaryDamage ?? rawDamage;
  const damageToRestore = dcSuccess === 'half' ? Math.ceil(actualDamageApplied / 2) : actualDamageApplied;
  const currentHp = getRuntimeValue(targetName, 'hitPoints', campaignName);
  const maxHp = getRuntimeValue(targetName, 'maxHitPoints', campaignName) ?? (currentHp + actualDamageApplied);
  const restoredHp = Math.min(maxHp, (currentHp ?? 0) + damageToRestore);
  setRuntimeValue(targetName, 'hitPoints', restoredHp, campaignName);

  addEntry(campaignName, {
    type: 'roll', characterName: targetName, rollType: 'healing',
    name: healingName || 'Save Reroll', rolls: [], total: damageToRestore,
    modifier: 0, damageType: null, targetName, finalDamage: null,
    note: healingNote || 'save_reroll_hp_restore', timestamp: Date.now(),
  }).catch((e) => { console.error('[SavePromptModal] Error logging HP restore:', e); });
}

// Reroll submit path: posts the rerolled result, logs it, updates combat
// summary, restores HP on success, and clears the prompt. The prompt stays
// queued (result panel refreshes), so the later Done click must NOT re-DELETE
// the key this already swept — clearPrompt's per-key guard absorbs that
// second attempt (the reroll→Done double-404 face).
function createSubmitSaveResult(campaignName, setPrompts, clearPrompt, promptsRef) {
  return (saveData) => {
    const {
      promptId, targetName, success, roll, total, saveBonus, rawRolls, mode, bonusDetail,
      saveType, saveDc, sourceName, damageFormula, damageType, rawDamage, dcSuccess,
      note, healingName, healingNote,
    } = saveData;

    sendSaveResult(campaignName, targetName, {
      promptId, success, roll, total, saveBonus, rawRolls, mode, bonusDetail,
    });
    setPrompts(prev => prev.map((p, i) =>
      i === 0
        ? { ...p, result: { success, roll, total, saveBonus, bonusDetail, rawRolls, mode } }
        : p
    ));

    addEntry(campaignName, {
      type: 'roll', rollType: 'save-damage', name: sourceName || 'Unknown',
      formula: damageFormula || '', rolls: [roll], total,
      modifier: saveBonus, damageType: damageType || null, targetName,
      saveType: saveType || null, saveDc, saveResult: success ? 'success' : 'failure',
      saveRoll: roll, saveBonus, saveRawRolls: rawRolls, finalDamage: null,
      note: note || 'save_reroll', timestamp: Date.now(),
    }).catch((e) => { console.error('[SavePromptModal] Error logging reroll:', e); });

    applyRerollToCombatSummary(campaignName, saveData);

    if (success && rawDamage > 0) {
      // MA-0367: dc_success 'full' rows — the attack damage stands in FULL on
      // the rerolled success (nothing to restore); instead the successful save
      // closes any Infernal Wound the pre-reroll failure inflicted.
      if (dcSuccess === 'full') {
        cancelInfernalWoundAfterSaveSuccess(targetName, campaignName).catch((e) => { console.error('[SavePromptModal:infernal-wound-cancel]', e); });
      } else {
        restoreHpAfterSuccessfulReroll(campaignName, { targetName, rawDamage, dcSuccess, healingName, healingNote });
      }
    }

    clearPrompt(promptsRef.current[0] || { targetName });
  };
}

function isRaging(activeBuffs) {
  return Array.isArray(activeBuffs) && activeBuffs.some(b => b.damageBonusExpression);
}

// Fanatical Focus (2024 Barbarian 6 — "reroll it with a bonus equal to your
// Rage Damage bonus", automation condition: raging) reroll bonus. #18 family
// (adjudication 2026-12-27): the old index read class_levels[(level||1)-1] +
// `?? 2` FABRICATED the LEVEL-1 rung for every target at every level — wrong
// from lv9 for any Barbarian (both disks' own ladders say 3) and a phantom
// +2 for everyone else. Mirrors the damage pipeline's computeStanceDamageBonus
// twin EXACTLY: find the row BY LEVEL + the DUAL-KEY authorship read (2024
// flat `rage_damage`, 5e `class_specific.rage_damage_bonus` — both disks
// author the full 2/3/4 ladder, 20/20 rows) + loud refusal on a corrupt row.
// Gated on the raging flag like the pipeline twin: a non-raging target
// legitimately authors no Rage Damage (the FF lane is closed, the value is
// unused) — silence; a RAGING target whose row authors nothing is corrupt —
// loud console.error + no bonus, never a fabricated +2.
function resolveFanaticalFocusRerollBonus(targetCharacter, isRaging) {
  if (!isRaging) return 0;
  const classLevel = targetCharacter?.class?.class_levels?.find(cl => cl.level === targetCharacter.level);
  const authoredRageDamage = classLevel?.rage_damage ?? classLevel?.class_specific?.rage_damage_bonus;
  if (authoredRageDamage == null) {
    console.error('[SavePromptModal] Refusing Fanatical Focus reroll bonus — class row authors no rage damage:', targetCharacter?.name, targetCharacter?.level);
    return 0;
  }
  return authoredRageDamage;
}

function resolveCurrentFocusPoints(current, targetCharacter, campaignName) {
  // #18 family (adjudication 2026-12-27): the index read
  // class_levels[(level || 1) - 1] MISSED the level-matching row on sparse
  // shapes (`|| 1` FABRICATED level 1, `|| {}` FABRICATED an empty row). The
  // fleet .find idiom (contextBuilder-sync sneakAttackDiceCount / the
  // stealthAttackHandler resolver) reads the row BY LEVEL. The `?? 0` tail is
  // the honest no-pool read: 2024 Monk rows author focus_points on every row
  // (2024/classes.json — lv1 = 0); every other target legitimately has no
  // Focus Point pool, and 0 fails the Disciplined Survivor gate (`> 0`)
  // CLOSED — absence never grants.
  const targetClassLevel = targetCharacter?.class?.class_levels?.find(cl => cl.level === targetCharacter.level);
  const maxFocusPoints = targetClassLevel?.focus_points ?? 0;
  if (!current) return 0;
  const stored = getRuntimeValue(current.targetName, 'focusPoints', campaignName);
  const coerced = Number(stored ?? maxFocusPoints);
  // NaN-GATE family PART 2(5) WRITER-FEED guard (fixpass⚠#371 census —
  // SavePromptModal.jsx:528 cited coercion): the coerced value feeds the
  // Disciplined Survivor availability gate (`currentFocusPoints > 0`, :582)
  // and THROUGH it the focusPoints spend write (savePromptHandlers:60,
  // `currentFocusPoints − 1` — the SOLE writer post-#451). NaN faces already
  // fail the gate CLOSED (NaN > 0 is false — the fail-closed idiom dominates);
  // +Infinity is the fail-OPEN face (Infinity > 0 is true → the spend would
  // stamp Infinity − 1 = Infinity, permanently). TWO-operand: the default leg
  // (focus_points ?? 0) is provably finite, so non-finite is a corrupt stored
  // bucket only. Refuse loudly naming the defect + holder + stored face with
  // the resolver's own fail-closed refusal (NaN — the gate refuses, the spend
  // leg skips, ZERO writes downstream). Finiteness, not typeof; finite and
  // numeric-string faces untouched.
  if (stored != null && !Number.isFinite(coerced)) {
    console.error('[SavePromptModal] Refusing focusPoints resolution — stored focusPoints is not a finite number:', current.targetName, stored);
    return NaN;
  }
  return coerced;
}

function findGuardedMindAction(targetCharacter) {
  return (targetCharacter?.computedStats?.automation?.specialActions || []).find(
    a => a.type === 'auto_reroll' && a.effect === 'override_fail_to_success' && a.oncePer === 'short_or_long_rest'
  );
}

function isIndomitableModifier(m) {
  return m.effect === 'reroll' && m.target === 'saving_throw'
    && (m.source === 'Indomitable' || /fighter_level/i.test(m.bonusExpression || ''));
}

function indomitableMaxUsesForLevel(featureLevel) {
  if (featureLevel >= 17) return 3;
  if (featureLevel >= 13) return 2;
  return 1;
}

// Indomitable (Fighter lv9+): reroll a failed save with a +fighter level bonus,
// tracked via runtime `indomitableUses` (recharged on a Long Rest).
function resolveIndomitableReroll(targetCharacter) {
  const modifiers = targetCharacter?.saveModifiers || targetCharacter?.computedStats?.saveModifiers || [];
  const modifier = modifiers.find(isIndomitableModifier);
  const featureLevel = targetCharacter?.level ?? targetCharacter?.computedStats?.level ?? 0;
  const maxUses = indomitableMaxUsesForLevel(featureLevel);
  const rerollBonus = modifier
    ? (evaluateAutoExpression(modifier.bonusExpression || '0', { level: featureLevel }) || featureLevel)
    : 0;
  return { modifier, maxUses, rerollBonus };
}

function readRerollResourceState(current, campaignName) {
  return {
    fanaticalFocusUsed: current ? getRuntimeValue(current.targetName, 'fanaticalFocusUsed', campaignName) : false,
    isRagingForSave: isRaging(getRuntimeValue(current?.targetName, 'activeBuffs', campaignName) || []),
    livingLegendActive: current ? getRuntimeValue(current.targetName, 'livingLegendActive', campaignName) === true : false,
    indomitableUses: current ? Number(getRuntimeValue(current?.targetName, 'indomitableUses', campaignName) ?? 0) : 0,
    guardedMindUsed: current ? getRuntimeValue(current.targetName, '_guardedMind_usedRest', campaignName) : false,
  };
}

function computeRerollAvailability(current, targetCharacter, campaignName) {
  const { fanaticalFocusUsed, isRagingForSave, livingLegendActive, indomitableUses, guardedMindUsed } = readRerollResourceState(current, campaignName);
  const currentFocusPoints = resolveCurrentFocusPoints(current, targetCharacter, campaignName);
  const rageDamageBonus = resolveFanaticalFocusRerollBonus(targetCharacter, isRagingForSave);

  const guardedMindSpecialAction = findGuardedMindAction(targetCharacter);
  const isValidSaveType = !!current && GUARDED_MIND_SAVE_TYPES.includes(current.saveType);
  const indomitable = resolveIndomitableReroll(targetCharacter);

  // PER-POOL lane gating (fixpass#452): each reroll lane hides ONLY on its
  // OWN pool's exhaustion — FF on its once-per-Rage flag, DS on the focus
  // points, Living Legend on its own active buff, Guarded Mind on its rest
  // latch, Indomitable on its uses. The removed cross-pool legs
  // (!fanaticalFocusUsed on DS/LL, indomitableUses < 1 on LL) let one pool's
  // state hide another pool's lane; the 2024 rules couple none of them
  // (classes.json — each feature's own resource), and the once-per-SAVE
  // exclusivity is rerollUsedForSave (SaveResultPanel), not lane visibility.
  return {
    fanaticalFocusAvailable: isRagingForSave && !fanaticalFocusUsed,
    rageDamageBonus,
    currentFocusPoints,
    disciplinedSurvivorAvailable: currentFocusPoints > 0,
    livingLegendAvailable: livingLegendActive,
    guardedMindAvailable: !guardedMindUsed && !!guardedMindSpecialAction && isValidSaveType,
    indomitableAvailable: !!indomitable.modifier && indomitableUses < indomitable.maxUses,
    indomitableUses,
    indomitableMaxUses: indomitable.maxUses,
    indomitableRerollBonus: indomitable.rerollBonus,
  };
}

function EvasionNote({ current, characters, campaignName }) {
  const { isIncapacitated, hasOwnEvasion } = getEvasionContext(current, characters, campaignName);
  // CLA-211: the shared branch must answer the SAME per-target predicate the
  // adjudication answers (resolveAoESaveEvasion's hasSelectedEvasion and the
  // roller's computeHasEvasion gate) — only targets the GM picked at the
  // Leading Evasion chooser get the share; everyone else pays normal save
  // damage. The retired blanket shareable-holder PRESENCE test
  // (hasShareableEvasionFor — kept only as the chooser TRIGGER above) printed
  // a lying "No damage on success" zero to unselected targets. The stamp
  // lives from chooser-confirm until dispatch (submitResultAndClear prunes
  // it), so it is exactly the armed-prompt-face truth; the reactive read
  // re-renders the note when another client confirms or clears the chooser.
  useRuntimeValue('campaign', LEADING_EVASION_KEY, campaignName);
  const hasSelectedEvasion = isLeadingEvasionSelected(campaignName, current.promptId, current.targetName);
  const hasSharedEvasion = !hasOwnEvasion && !isIncapacitated && hasSelectedEvasion;
  const hasEvasion = hasOwnEvasion || hasSharedEvasion || isCircleOfPowerActive(current.targetName, campaignName);
  // The generic half-damage note is SUBSUMED by the stakes line (P1) — the
  // evasion variant stays because it carries a rule the stakes line does not.
  return hasEvasion
    ? <p className="sp-note sp-evasion">Evasion: No damage on success, half damage on failure</p>
    : null;
}

function rollBreakdownText(result) {
  const hasDoubleRoll = result.mode !== 'normal' && Array.isArray(result.rawRolls) && result.rawRolls.length === 2;
  const rolls = hasDoubleRoll ? `${result.rawRolls[0]}, ${result.rawRolls[1]}` : result.roll;
  const bonusDetail = result.bonusDetail ? ` ${result.bonusDetail}` : '';
  const modeLabel = result.mode === 'advantage' ? ' (Advantage)' : result.mode === 'disadvantage' ? ' (Disadvantage)' : '';
  return `d20 (${rolls}) + ${result.saveBonus}${bonusDetail}${modeLabel}`;
}

const REROLL_BUTTONS = [
  { key: 'fanaticalFocusAvailable', handler: 'fanaticalFocus', icon: 'fa-rotate', label: (a) => `Reroll Save (+${a.rageDamageBonus})` },
  { key: 'indomitableAvailable', handler: 'indomitable', icon: 'fa-rotate', label: (a) => `Indomitable (+${a.indomitableRerollBonus})` },
  { key: 'disciplinedSurvivorAvailable', handler: 'disciplinedSurvivor', icon: 'fa-rotate', label: () => 'Reroll Save (1 Focus Point)' },
  { key: 'livingLegendAvailable', handler: 'livingLegend', icon: 'fa-rotate', label: () => 'Reroll Save' },
  { key: 'guardedMindAvailable', handler: 'guardedMind', icon: 'fa-shield-halved', label: () => 'Guarded Mind' },
];

function SaveResultPanel({ current, rerollUsedForSave, availability, handlers }) {
  const result = current.result;
  const showReroll = !result.success && !rerollUsedForSave;
  return (
    <div className={`sp-result ${result.success ? 'sp-result-success' : 'sp-result-fail'}`} data-testid="prompt-resolve-flourish">
      <p className="sp-result-label">{result.success ? 'SAVE SUCCESS' : 'SAVE FAILURE'}</p>
      <p className="sp-result-total">Total: <strong>{result.total}</strong> vs DC {current.saveDc}</p>
      <p className="sp-result-breakdown">{rollBreakdownText(result)}</p>
      {/* P5-01 (owner scope 2027-01-01): the SAVE surface's rules-as-written
          "why" notes under the total — the mechanic that fired (mode included),
          each line cited. Sits with the number it explains. */}
      <RollWhyNotes surface="save" mode={result.mode} />
      {showReroll && REROLL_BUTTONS.filter(b => availability[b.key]).map(b => (
        <button key={b.key} className="sp-stroke-btn" onClick={handlers[b.handler]} type="button">
          <i className={`fa-solid ${b.icon}`}></i> {b.label(availability)}
        </button>
      ))}
    </div>
  );
}

function withToggledAlly(selection, targetName) {
  const currentSelection = selection?.selectedAllies || [];
  return {
    selectedAllies: currentSelection.includes(targetName)
      ? currentSelection.filter(n => n !== targetName)
      : [...currentSelection, targetName],
  };
}

function EvasionSelectionOverlay({ prompts, evasionSelection, onSelectionChange, onConfirm, onSkip }) {
  // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
  const overlayRef = useRef(null);
  useOverlayEntranceFocus(overlayRef);
  const selected = evasionSelection?.selectedAllies || [];
  return (
    <div className="sp-overlay sp-overlay--evasion" ref={overlayRef}>
      <div className="sp-modal">
        <div className="sp-header">
          <i className="fa-solid fa-shield-halved"></i> Leading Evasion — Choose Allies
        </div>
        <div className="sp-body">
          <p>Which of the following creatures making this save should benefit from <strong>Leading Evasion</strong>?</p>
          <p className="sp-note">Select all allies within 5 feet of the Bard. On a successful save, selected allies take no damage. On a failure, they take half damage.</p>
          <div className="secondary-target-list">
            {prompts.map((prompt, i) => (
              <label
                key={i}
                className={`secondary-target-row ${selected.includes(prompt.targetName) ? 'secondary-target-selected' : ''}`}
                onClick={() => onSelectionChange(withToggledAlly(evasionSelection, prompt.targetName))}
              >
                <input
                  type="checkbox"
                  checked={selected.includes(prompt.targetName)}
                  readOnly
                  tabIndex={-1}
                />
                <span className="secondary-target-name">
                  <strong>{prompt.targetName}</strong>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="sp-actions">
          <button
            className="sp-roll-btn"
            onClick={() => onConfirm(selected)}
            disabled={selected.length === 0}
            type="button"
          >
            <i className="fa-solid fa-shield-halved"></i> Apply Evasion ({selected.length})
          </button>
          <button className="sp-dismiss-btn" onClick={onSkip} type="button">
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}

// MA-0427: dual-damage save prompts (Brazen Gorgon Smelting Charge —
// "2d8 + 4 Piercing plus 3d8 Fire") name BOTH formulas honestly in the DC
// prompt copy; renders null for every single-damage prompt (byte-inert).
function DualDamageNotice({ current }) {
  if (!current.secondaryFormula) return null;
  const primary = current.damageFormula ? `${current.damageFormula} ${current.damageType || ''}`.trim() : 'Primary';
  const secondary = `${current.secondaryFormula} ${current.secondaryDamageType || ''}`.trim();
  return (
    <p className="sp-note">
      {primary} + {secondary} damage{current.dcSuccess === 'half' ? ', half on a successful save' : ''}
    </p>
  );
}

function SavePromptDialog({
  current, prompts, dimmed, characters, campaignName, display, hasResult, preRoll,
  rerollUsedForSave, rerollAvailability, handlers,
}) {
  // Entrance focus + stranded-close restore (backlog 2026-11-17 sp-overlay adoption).
  const overlayRef = useRef(null);
  useOverlayEntranceFocus(overlayRef);
  const { abilityLabel, promptHasDisadvantage, promptHasAdvantage } = display;
  const queueCount = prompts.length;
  const counterText = promptQueueCounterText(prompts, current);
  // P1 stakes line: the one plain-English consequence sentence (subsumes the
  // per-mode notes it replaced).
  const stakes = buildSaveStakesLine(current);
  return (
    <div className={`sp-overlay${dimmed ? ' sp-overlay--dimmed' : ''}`} ref={overlayRef}>
      {/* Stable probe anchor (backlog 2026-11-11 IE): after an AoE picker confirm the
          dispatched picker keeps its own `.sp-modal` mounted DISABLED ahead of this
          prompt in DOM order, so a first-match `.sp-modal` probe reads dead buttons.
          The testid lives on the ACTIVE prompt's modal only — both stages (Roll Save
          → Done) render through this one element — and never on picker overlays. */}
      <div className="sp-modal" data-testid="active-save-prompt">
        <div className="sp-header">
          <i className="fa-solid fa-shield-halved"></i> {hasResult ? 'Saving Throw' : 'Saving Throw Required'}
          {counterText && <span className="sp-queue-info">{counterText}</span>}
        </div>
        <div className="sp-body">
          <p><strong>{current.targetName}</strong> must make a <strong>{abilityLabel}</strong> saving throw.{promptHasAdvantage ? <span className="sp-advantage-badge"> (Advantage)</span> : ''}{promptHasDisadvantage ? <span className="sp-disadvantage-badge"> (Disadvantage)</span> : ''}</p>
          <p className="sp-dc">DC {current.saveDc}</p>
          {stakes && <p className="prompt-stakes" data-testid="prompt-stakes-line">{stakes}</p>}
          <PreRollBreakdown preRoll={preRoll} current={current} />
          {current.dcSuccess === 'half' && (
            <EvasionNote current={current} characters={characters} campaignName={campaignName} />
          )}
          <DualDamageNotice current={current} />
          {current.sourceName && <p className="sp-source">Source: {current.sourceName}</p>}
          {hasResult && (
            <SaveResultPanel
              current={current}
              rerollUsedForSave={rerollUsedForSave}
              availability={rerollAvailability}
              handlers={{
                fanaticalFocus: handlers.fanaticalFocus,
                indomitable: handlers.indomitable,
                disciplinedSurvivor: handlers.disciplinedSurvivor,
                livingLegend: handlers.livingLegend,
                guardedMind: handlers.guardedMind,
              }}
            />
          )}
        </div>
        <div className="sp-actions">
          {!hasResult ? (
            <>
              <button className="sp-roll-btn" onClick={handlers.rollSave} type="button">
                <i className="fa-solid fa-dice-d20"></i> Roll Save
              </button>
              <button className="sp-dismiss-btn" onClick={handlers.dismiss} type="button">
                Dismiss
              </button>
            </>
          )               : (
            <button className="sp-roll-btn" onClick={handlers.done} type="button">
              {queueCount > 1 ? 'Next Save' : 'Done'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SavePromptModal({ campaignName, characters, activeMapName }) {
  const [prompts, setPrompts] = useState([]);
  const [evasionSelection, setEvasionSelection] = useState(null);
  const [rerollUsedForSave, setRerollUsedForSave] = useState(false);
  const [lastEvasionState, setLastEvasionState] = useState(false);
  const selectedAlliesRef = useRef(new Set());

  const current = prompts.length > 0 ? prompts[0] : null;

  const hasShareableEvasion = !current ? false : hasShareableEvasionFor(current, characters);

  const evasionTriggeredIdsRef = useRef(new Set());

  useEffect(() => {
    if (current && hasShareableEvasion && !evasionTriggeredIdsRef.current.has(current.promptId)) {
      evasionTriggeredIdsRef.current.add(current.promptId);
      setEvasionSelection({ selectedAllies: [] });
    }
  }, [current, hasShareableEvasion]);

  const advance = useCallback(() => {
    setPrompts(prev => prev.slice(1));
  }, []);

  // Server keys this client has already DELETEd while their prompts may still
  // sit in the queue (reroll-submit clears, then Done; or rapid double
  // Dismisses racing the SSE round-trip). A second clear for the same key
  // would honest-404 — skip it. A fresh value echo on the key revives it
  // (a re-POST legitimately recreates the server key).
  const clearedPromptKeysRef = useRef(new Set());

  const clearPrompt = useCallback((prompt) => {
    const keySuffix = prompt?.promptKeySuffix || prompt?.targetName;
    if (!keySuffix) return;
    if (clearedPromptKeysRef.current.has(keySuffix)) return;
    clearedPromptKeysRef.current.add(keySuffix);
    clearSavePrompt(campaignName, keySuffix);
  }, [campaignName]);

  const handleEvent = useCallback((event) => {
    if (!event.key) return;
    const prefix = `change-${campaignName}-savePrompt-`;
    if (!event.key.startsWith(prefix)) return;
    const keySuffix = event.key.slice(prefix.length);
    if (!keySuffix) return;

    if (event.data == null) {
      // Cleared-key echo (the server broadcasts null on key DELETE, as every
      // client's Roll-Done/Dismiss does via clearPrompt): the save was
      // answered or dismissed on another client — drop exactly the
      // un-adjudicated prompt whose key was cleared (per-prompt key suffix
      // '<Target>-<promptId>', or arrival-key match), plus the legacy
      // bare-target clear which is target-wide by construction (the server
      // only ever held one key for that target). Keeps any check this client
      // already rolled so its result panel survives until Done — the
      // ConcentrationPromptModal/DeathSavePromptModal cross-tab doctrine.
      const isCleared = (p) => !p.result
        && (p.promptKeySuffix === keySuffix
          || keySuffix === `${p.targetName}-${p.promptId}`
          || keySuffix === p.targetName);
      setPrompts(prev => (prev.some(isCleared) ? prev.filter(p => !isCleared(p)) : prev));
      return;
    }

    clearedPromptKeysRef.current.delete(keySuffix);
    setPrompts(prev => appendSavePrompt(prev, event, prefix));
   }, [campaignName]);

  const handleClearedEvent = useCallback((event) => {
    if (!event.key || event.data == null) return;
    const prefix = `change-${campaignName}-savePromptCleared-`;
    if (!event.key.startsWith(prefix)) return;
    if (!event.data?.promptId) return;
    getPendingSavePrompt(event.data.promptId);
    getPendingPopupSetter(event.data.promptId);
    setPrompts(prev => prev.filter(p => p.promptId !== event.data.promptId));
  }, [campaignName]);

  // Reload-replay hydration (bug-armed-save-prompt-never-remounts-after-reload):
  // the server writes the change-data connect snapshot the MOMENT the shared
  // EventSource opens (server/routes/sse.js) — while the enter gate still
  // parks the tab on "Loading campaign...", so by the time this modal's
  // Subscriber registers below, the snapshot bytes were already dispatched to
  // the early handlers and dropped (sseClient has no late-subscriber buffer).
  // A prompt armed BEFORE a reload / fresh join therefore never reaches
  // handleEvent: the key stays armed server-side with no UI anywhere to answer
  // it, and the consumerless-rescue lane becomes unreachable. The enter-seam
  // GET already lands every savePrompt-* key, so adopt THAT snapshot on mount
  // (readCampaignChangeData — the established adopt lane, zero extra fetch
  // inside the seam) and seed the queue through the SAME appendSavePrompt
  // dedupe gate the SSE echo path uses: a prompt that already mounted live
  // never doubles, and a replayed prompt answers through the normal
  // Roll Save/Dismiss lanes (resolveConsumerlessSavePrompt included).
  useEffect(() => {
    if (!campaignName || typeof EventSource === 'undefined') return undefined;
    let cancelled = false;
    readCampaignChangeData(campaignName)
      .then(snapshot => {
        if (cancelled || !snapshot || typeof snapshot !== 'object') return undefined;
        const keyPrefix = 'savePrompt-';
        const prefix = `change-${campaignName}-${keyPrefix}`;
        const armed = Object.entries(snapshot)
          .filter(([key, value]) => key.startsWith(keyPrefix) && value && typeof value === 'object')
          .map(([key, value]) => ({ key: prefix + key.slice(keyPrefix.length), data: value }));
        if (armed.length === 0) return undefined;
        // Clear fence (run N): a stale seam snapshot replayed across an Admin
        // clear carries wiped keys — adopt ONLY keys the live store still
        // reports (one scoped GET per armed key, never on a clean snapshot).
        return filterLiveAdoptedPrompts(campaignName, armed).then(live => {
          if (cancelled || live.length === 0) return;
          setPrompts(prev => live.reduce((acc, event) => appendSavePrompt(acc, event, prefix), prev));
        });
      })
      .catch(() => { /* No snapshot (cold store / transport failure): the live
                        SSE echo lane still delivers every future arm. */ });
    return () => { cancelled = true; };
  }, [campaignName]);

  const handleDismiss = useCallback(() => {
    if (!current) return;
    const combatSummary = getCombatSummary(campaignName);
    if (current.result) {
      submitResultAndClear(campaignName, current, current.result, {
        includeBaneRoll: false, evasionActive: lastEvasionState,
        clearPrompt: () => clearPrompt(current), advance, characters, combatSummary,
      });
      return;
    }
    // Un-rolled dismissal is a client-wide answer (concentration doctrine):
    // sweep the prompt's memory-registry residue, drop its pendingSavePrompts
    // /pendingSaveListenerPrompts rows (broadcast — otherwise they orphan in
    // the campaign bucket forever, backlog 2026-11-03), clear exactly its
    // arrival key, then advance.
    getPendingSavePrompt(current.promptId);
    getPendingPopupSetter(current.promptId);
    // Producer abandonment notice (Divine Spark dismiss-softlock 2026-11-05):
    // producers parked on a raw `save-result` window listener never resolve
    // here, so modal families (DivineSparkModal et al) stranded at
    // "Rolling…" with no buttons. A dedicated `save-dismissed` event carries
    // the promptId so opted-in producers can refuse(); it is NOT a
    // `save-result` — the createSaveListener promise doctrine ("a DISMISSED
    // save never resolves", savePrompt.js) stays intact, because the ~40
    // `.promise` consumers all treat a falsy `success` as "save failed →
    // apply damage" and must never see an un-rolled save as an outcome.
    // Consumerless-replay rescue BEFORE the dispatch: an un-rolled Dismiss of
    // a replayed prompt whose chain died leaves no refusal row and no FT-082
    // restore otherwise (savePrompt.js writes the honest lapse copy, no-ops
    // when a same-page chain is listening).
    resolveConsumerlessSavePrompt(campaignName, current, null);
    // Replayed stacker prompt dismissed un-rolled (same bug family): the dead
    // consumer's honest refusal row still rides — dismissal lands NO outcome,
    // so nothing else is applied (savePromptConsequence.js gate: no live
    // listener, contract present).
    applyReplayedSaveConsequence(campaignName, current, null, { characters, combatSummary });
    window.dispatchEvent(new CustomEvent('save-dismissed', {
      detail: { promptId: current.promptId, targetName: current.targetName },
    }));
    dropPendingSavePrompt(campaignName, current.promptId);
    clearPrompt(current);
    advance();
  }, [campaignName, current, lastEvasionState, clearPrompt, advance, characters]);

  const handleRollSave = useCallback(async () => {
    if (!current) return;

    const { hasEvasion, ...roll } = await computeSaveRollOutcome({
      current, characters, campaignName, activeMapName,
      hasSelectedEvasion: selectedAlliesRef.current.has(current.targetName),
    });
    setLastEvasionState(hasEvasion);

    const cs = getCombatSummary(campaignName);
    if (cs) {
      storage.set('lastAttack', buildLastAttackData(current, roll), campaignName);
    }

    setPrompts(prev => prev.map((p, i) =>
      i === 0 ? { ...p, result: roll.result } : p
    ));
  }, [campaignName, current, characters, activeMapName, selectedAlliesRef]);

  const handleDone = useCallback(() => {
    if (!current) return;
    const result = current.result;
    if (!result) {
      advance();
      return;
    }
    submitResultAndClear(campaignName, current, result, {
      includeBaneRoll: true,
      evasionActive: lastEvasionState,
      sendExtra: { baneRoll: result.baneRoll },
      clearPrompt: () => clearPrompt(current),
      advance,
      characters,
      combatSummary: getCombatSummary(campaignName),
    });
  }, [campaignName, current, lastEvasionState, clearPrompt, advance, characters]);

  // CLA-211: persist the GM's per-save share selection to the runtime store
  // (broadcast, skipSync=false) keyed by promptId so every adjudication lane
  // gates Leading Evasion on the explicit choice — presence of a shareable
  // holder alone no longer folds. Skip grants nothing and is logged declined.
  const handleEvasionConfirm = useCallback((selectedNames) => {
    selectedAlliesRef.current = new Set(selectedNames);
    const chosen = prompts
      .filter(p => selectedNames.includes(p.targetName))
      .map(p => [p.promptId, [p.targetName]]);
    if (chosen.length > 0) {
      stampLeadingEvasionSelections(campaignName, chosen);
      addEntry(campaignName, {
        type: 'automation',
        automationType: 'leading_evasion_shared',
        characterName: current?.targetName || null,
        description: `Leading Evasion shared with ${selectedNames.join(', ')} — DC ${current?.saveDc} ${current?.saveType} save${current?.sourceName ? ` (${current.sourceName})` : ''}. Selected allies take half damage on a failed save and no damage on a successful save.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error('[SavePromptModal] Error logging Leading Evasion share:', e); });
    }
    setEvasionSelection(null);
  }, [campaignName, current, prompts]);

  const handleEvasionSkip = useCallback(() => {
    selectedAlliesRef.current = new Set();
    addEntry(campaignName, {
      type: 'automation',
      automationType: 'leading_evasion_declined',
      characterName: current?.targetName || null,
      description: `Leading Evasion share declined for DC ${current?.saveDc} ${current?.saveType} save${current?.sourceName ? ` (${current.sourceName})` : ''} — no allies selected; every unselected target pays normal save damage.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[SavePromptModal] Error logging Leading Evasion decline:', e); });
    setEvasionSelection(null);
  }, [campaignName, current]);

  const { abilityLabel, promptHasDisadvantage, promptHasAdvantage } = computePromptDisplayState(current, campaignName);
  const hasResult = current?.result != null;

  // Reactive target-buff read (CharReactions live-row pattern): an SSE echo of
  // a mid-prompt activeBuffs write notifies the runtime store, re-renders
  // here, and the breakdown line re-sums from the SAME store the roll seam
  // (resolveWardingBondSaveBonus / consumeBurstOfIngenuityBuff) reads at commit.
  const liveTargetBuffs = useRuntimeValue(current?.targetName, 'activeBuffs', campaignName);
  const liveBuffParts = useMemo(() => getLiveBuffSaveBonusParts(liveTargetBuffs), [liveTargetBuffs]);

  const preRoll = usePreRollSaveBreakdown({ current, characters, campaignName, activeMapName, buffParts: liveBuffParts });

  useEffect(() => {
    setRerollUsedForSave(false);
  }, [current?.promptId]);

  const targetCharacter = findTargetCharacter(current, characters);

  const {
    fanaticalFocusAvailable, rageDamageBonus, currentFocusPoints, disciplinedSurvivorAvailable,
    livingLegendAvailable, guardedMindAvailable, indomitableAvailable,
    indomitableUses, indomitableMaxUses, indomitableRerollBonus,
  } = computeRerollAvailability(current, targetCharacter, campaignName);

  const promptsRef = useRef([]);
  useEffect(() => {
    promptsRef.current = prompts;
  }, [prompts]);

  const submitSaveResult = useMemo(
    () => createSubmitSaveResult(campaignName, setPrompts, clearPrompt, promptsRef),
    [campaignName, clearPrompt]
  );

  const rerollAvailability = {
    fanaticalFocusAvailable,
    rageDamageBonus,
    currentFocusPoints,
    indomitableAvailable,
    indomitableUses,
    indomitableMaxUses,
    indomitableRerollBonus,
    disciplinedSurvivorAvailable,
    livingLegendAvailable,
    guardedMindAvailable,
  };

  const {
    handleFanaticalFocus, handleDisciplinedSurvivor, handleIndomitable,
    handleLivingLegend, handleGuardedMind,
  } = useSaveRerollHandlers({ campaignName, characters, activeMapName, current, setRerollUsedForSave, submitSaveResult, availability: rerollAvailability });

  return (
    <>
      {typeof EventSource !== 'undefined' && (
        <Subscriber
          campaignName={campaignName}
          handleEvent={(event) => {
            handleEvent(event);
            handleClearedEvent(event);
          }}
        />
      )}
      {current && (
        <SavePromptDialog
          current={current}
          prompts={prompts}
          dimmed={evasionSelection !== null}
          characters={characters}
          campaignName={campaignName}
          display={{ abilityLabel, promptHasDisadvantage, promptHasAdvantage }}
          hasResult={hasResult}
          preRoll={preRoll}
          rerollUsedForSave={rerollUsedForSave}
          rerollAvailability={rerollAvailability}
          handlers={{
            rollSave: handleRollSave,
            dismiss: handleDismiss,
            done: handleDone,
            fanaticalFocus: handleFanaticalFocus,
            indomitable: handleIndomitable,
            disciplinedSurvivor: handleDisciplinedSurvivor,
            livingLegend: handleLivingLegend,
            guardedMind: handleGuardedMind,
          }}
        />
      )}
      {evasionSelection !== null && (
        <EvasionSelectionOverlay
          prompts={prompts}
          evasionSelection={evasionSelection}
          onSelectionChange={setEvasionSelection}
          onConfirm={handleEvasionConfirm}
          onSkip={handleEvasionSkip}
        />
      )}
    </>
  );
}

export default SavePromptModal;
