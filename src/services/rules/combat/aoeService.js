import { hitTestOverlay } from '../../../models/SpellOverlay.js';
import { rollSaveForCreature, applyDamageToTarget, computeDamageAfterEvasion, hasEvasionForSave, normalizeSaveType } from './applyDamage.js';
import { sendSavePrompt } from '../../combat/conditions/savePromptService.js';
import utils from '../../ui/utils.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getCoronaSaveDisadvantageSync } from '../../combat/auras/coronaAuraUtils.js';
import { isCircleOfPowerActive } from '../../automation/handlers/buffs/circleOfPowerHandler.js';
import { abilitySaveDisadvantageActive } from '../../combat/conditions/targetEffectDefinitions.js';
// S287 (owner ruling 2026-12-23, Decision 1ii): the Magical Ambush cast-seam
// signal fold — per-creature save disadvantage on the overlay-armed area lane.
import { ambushDisadvantagesCreature } from '../../combat/conditions/hiddenStateService.js';
import { writeTargetEffectsBucket } from '../../combat/conditions/targetEffectsBucket.js'
import { consumeArmedRestoreBalance } from '../../combat/restoreBalanceState.js';

// Restore Balance (CLA-295, owner ruling 2026-12-19 BATCH-2): saving throws ARE
// d20 rolls — the NPC auto-resolve branch of this lane rolls them itself, so an
// armed holder within 60 ft who can see the roller cancels the save's
// Advantage/Disadvantage to a single normal d20, mirroring the #777 save lanes
// (useLoggedDiceRollSaves.js maybeCancelSaveForcedMode) and the attack lane's
// seam (useLoggedDiceRollAttack.js). All-or-nothing: one consumption per armed
// reaction; the WHOLE save roll forces to normal (both flags cleared — no
// partial effects). rollSaveForCreature keeps the LOWER die when both flags are
// set, so either flag means the roll IS affected; a normal save is never
// consulted (the reaction stays armed). The consume owns the campaign-log row
// (restoreBalanceState.js addEntry — same log shape as the attack lane); this
// lane stamps NO second row. rollName stays null: the AoE cast's spell name is
// not threaded to processAoeNpcs (the caller handleAoeDamage.js owns it), and
// the consume's own copy renders the nameless face honestly. The PLAYER branch
// is NOT here: sendAoePlayerSaves routes prompts through the extended
// SavePromptModal / quick-roll lane, which carry their own consume (#777).
async function maybeCancelSaveForcedMode({ disadvantage, saveAdvantage, rollerName, combatSummary, campaignName }) {
    if (!disadvantage && !saveAdvantage) return { disadvantage, saveAdvantage };
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, null, 'save');
    return cancelledBy ? { disadvantage: false, saveAdvantage: false } : { disadvantage, saveAdvantage };
}

function hasSoulstitchProtection(targetName, attackerName, campaignName) {
    if (!attackerName) return false;
    const key = `_${attackerName.replace(/\s+/g, '_')}_Soulstitch_Spells_active`;
    const stored = getRuntimeValue(attackerName, key, campaignName);
    return Array.isArray(stored) && stored.includes(targetName);
}

export function getAffectedCreatures(overlay, players, placedItems, combatSummary) {
  if (!overlay || !combatSummary?.creatures) return [];

  const posMap = new Map();
  for (const p of players || []) {
    posMap.set(p.name, { gridX: p.gridX, gridY: p.gridY, altitudeFt: p.altitudeFt });
  }
  for (const item of placedItems || []) {
    if (item.type === 'npc' && item.name) {
      posMap.set(item.name, { gridX: item.gridX, gridY: item.gridY, altitudeFt: item.altitudeFt });
    }
  }

  const affected = [];
  for (const creature of combatSummary.creatures) {
    const pos = posMap.get(creature.name);
    if (!pos) continue;
    // Phase 6 flight (owner ruling 2026-12-31, Q5): the target's altitude rides
    // into the hit test — point-centered bounded shapes (sphere, cube)
    // adjudicate in 3D, column-family shapes keep their book column geometry.
    // placedItems rows carry no altitude (monsters can't fly in-app yet), so
    // they read the ground band through getAltitudeFt — never a fabrication.
    if (hitTestOverlay(overlay, pos.gridX, pos.gridY, pos.altitudeFt)) {
      affected.push({ creature, gridX: pos.gridX, gridY: pos.gridY });
    }
  }
  return affected;
}

function resolveNpcSaveDisadvantage({ creature, campaignName, damageType, saveType, mapData }) {
  // CLA-063 + 2026-11-04 range fix: sync lane measures bearer↔victim distance
  // from the active-map tokens carried in mapData (aoeCtx); gridless/unplaced
  // pairs stay consulted-and-passes lenient inside the util.
  const coronaResult = getCoronaSaveDisadvantageSync({
    targetName: creature.name,
    campaignName,
    damageType,
    mapData,
  });
  if (coronaResult.disadvantage) return true;
  // S270 — dead heightenTarget disadvantage leg removed (B7-A #30 family): no
  // production producer stamps heightenTarget into the AoE dice context (the
  // overlay door's metaCtx carries metamagicHeighten — a boolean — never a name).
  const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
  const idx = targetEffects.findIndex(te => te.target === creature.name && te.effect === 'disadvantage_on_next_save');
  if (idx !== -1) {
    targetEffects.splice(idx, 1);
    writeTargetEffectsBucket([...targetEffects], campaignName);
    return true;
  }
  // MA-1352: ability-scoped ability_save_disadvantage te (Psychic Gray Ooze
  // Pseudopod) — scoped to the save type being rolled, NOT consumed here.
  if (abilitySaveDisadvantageActive(targetEffects, creature.name, saveType)) return true;
  return false;
}

export async function processAoeNpcs({ combatSummary, affected, rawDamage, damageType, saveDc, saveType, dcSuccess, campaignName, attackerName, characters, mapData, magicalAmbush }) {
  const results = [];
  for (const { creature } of affected) {
    if (creature.type !== 'npc') continue;
    // S287: Magical Ambush folds per-creature beside the corona/rider/ability
    // sources — 2024 Invisible condition disadvantages EVERY creature in the
    // area; 2014 keys the per-observer hidden state (the cast-seam signal,
    // Decision 1ii additive stamp). Both rulesets' book text: "any saving
    // throw it makes against the spell" (Crawford 2017: area saves included).
    const disadvantage = resolveNpcSaveDisadvantage({ creature, campaignName, damageType, saveType, mapData })
      || ambushDisadvantagesCreature(magicalAmbush, creature.name);
    const advantage = isCircleOfPowerActive(creature.name, campaignName);
    // Restore Balance (CLA-295, BATCH-2): the armed flag is consumed here too —
    // saves are d20 rolls, so the reaction answers them like the attack lane.
    const saveMode = await maybeCancelSaveForcedMode({ disadvantage, saveAdvantage: advantage, rollerName: creature.name, combatSummary, campaignName });
    const saveResult = rollSaveForCreature(creature, saveType, saveDc, saveMode.disadvantage, saveMode.saveAdvantage);
    const isSoulstitchProtected = hasSoulstitchProtection(creature.name, attackerName, campaignName);
    const evasionEffects = creature.evasionEffects || [];
    const hasEvasion = hasEvasionForSave(evasionEffects, normalizeSaveType(saveType));
    const finalDamage = isSoulstitchProtected ? 0 : computeDamageAfterEvasion(rawDamage, saveResult.success, dcSuccess, hasEvasion);
    // fixpass#649 (backlog :1185): ASYNC engine (applyDamage.js:1286) — un-awaited,
    // the `?? finalDamage` fallback ALWAYS fired (Promise.finalDamage is undefined),
    // so results carried pre-resistance damage and undefined newHp/damageReduced.
    // Awaited, `?.` keeps the honest null-refusal leg (#613 contract) — no
    // fabricated fallback (the sibling non-save lane in handleAoeDamage.js already
    // reads applyResult?.finalDamage un-fallbacked).
    const applyResult = await applyDamageToTarget(combatSummary, creature.name, finalDamage, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: attackerName });
    results.push({
      creatureName: creature.name,
      // saveSuccess-unification ruling (Q14, 2026-12-19, #752 family): the row
      // carries the canonical saveResult string (fleet idiom — handleNpcSaveDamage.js
      // buildSaveLogData); soulstitch folds to 'success' — the row's own
      // soulstitchProtected field carries that leg.
      saveResult: isSoulstitchProtected ? 'success' : (saveResult.success ? 'success' : 'failure'),
      saveRoll: saveResult.roll,
      saveBonus: saveResult.bonus,
      finalDamage: applyResult?.finalDamage,
      newHp: applyResult?.newHp,
      damageReduced: applyResult?.damageReduced,
      soulstitchProtected: isSoulstitchProtected,
    });
  }
  return results;
}

export function sendAoePlayerSaves({ affected, rawDamage, damageType, saveDc, saveType, dcSuccess, campaignName, spellName, attackerName, formula, mapData, magicalAmbush }) {
  const pendingList = [];
  for (const { creature } of affected) {
    if (creature.type !== 'player') continue;
    const promptId = utils.guid();
    pendingList.push({
      promptId,
      targetName: creature.name,
      creature,
     });

    // CLA-063: sync lane, mapData-measured / gridless-lenient (see resolveNpcSaveDisadvantage).
    const coronaResult = getCoronaSaveDisadvantageSync({
      targetName: creature.name,
      campaignName,
      damageType,
      mapData,
    });
    const targetEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const hasRiderDisadvantage = targetEffects.some(te => te.target === creature.name && te.effect === 'disadvantage_on_next_save');
    // MA-1352: ability-scoped ability_save_disadvantage te (MA-0016 hit-clause
    // producer) — disadvantage only on saves of the te's ability.
    const hasAbilitySaveDisadvantage = abilitySaveDisadvantageActive(targetEffects, creature.name, saveType);
    // S270 — the heightenDisadvantage fold term was removed with the dead
    // heightenTarget param (B7-A #30 family — no producer ever stamped it).
    // S287 — Magical Ambush folds per-creature beside the three sources above
    // (2024 Invisible condition = every creature; 2014 = the per-observer
    // hidden state from the cast-seam signal — Decision 1ii).
    const disadvantage = coronaResult.disadvantage || hasRiderDisadvantage || hasAbilitySaveDisadvantage
      || ambushDisadvantagesCreature(magicalAmbush, creature.name);

    sendSavePrompt(campaignName, {
      promptId,
      targetName: creature.name,
      saveType,
      saveDc,
      dcSuccess,
      damageFormula: formula,
      damageType,
      sourceName: spellName,
      sourceAttackerName: attackerName,
      rawDamage,
      disadvantage,
    });
  }
  return pendingList;
}
