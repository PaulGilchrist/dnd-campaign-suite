import utils from '../../services/ui/utils.js';
import { getAbilitySaveBonus } from '../../services/combat/conditions/conditionUtils.js';
import { hasSaveModifier } from '../../services/combat/conditions/conditionEffects.js';
import { getHolyAuraSaveAdvantage } from './savePromptUtils.js';
import { rollSaveDice, saveRollMode } from '../../services/shared/saveRollAdvantage.js';
import { getActiveTargetEffect } from '../../services/combat/conditions/targetEffectDefinitions.js';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';

function findCharacter(characters, name) {
  return (characters || []).find(c => {
    const cName = typeof c === 'string' ? c : c.name;
    return cName && utils.getName(cName) === utils.getName(name);
  });
}

function getConcentrationAdvantage(current, characters, campaignName) {
  let saveBonus = 0;
  let saveModifiers = null;
  try {
    const character = findCharacter(characters, current.targetName);
    if (character && typeof character !== 'string') {
      saveBonus = getAbilitySaveBonus(character.computedStats || character, 'con');
      saveModifiers = character.saveModifiers || character.computedStats?.saveModifiers;
    }
  } catch { /* ignore */ }

  const holyAuraAdvantage = getHolyAuraSaveAdvantage(current, campaignName);
  const hasAdvantage = holyAuraAdvantage ||
    hasSaveModifier(saveModifiers, 'concentration_saving_throws', 'CON') ||
    (saveModifiers && saveModifiers.some(mod =>
      mod.target === 'saving_throw' &&
      mod.condition === 'concentration_spell_damage' &&
      mod.effect === 'advantage' &&
      mod.abilities && mod.abilities.includes('Constitution')
    ));

  const advantageSources = [];
  if (hasAdvantage && saveModifiers) {
    saveModifiers.forEach(mod => {
      if (mod.source && ((mod.target === 'concentration_saving_throws') || (mod.target === 'saving_throw' && mod.condition === 'concentration_spell_damage' && mod.effect === 'advantage' && mod.abilities && mod.abilities.includes('Constitution')))) {
        if (!advantageSources.includes(mod.source)) {
          advantageSources.push(mod.source);
        }
      }
    });
  }
  if (holyAuraAdvantage && !advantageSources.includes('Holy Aura')) {
    advantageSources.push('Holy Aura');
  }
  return { saveBonus, saveModifiers, hasAdvantage: !!hasAdvantage, advantageSources };
}

// MA-0038: static concentration_breaker attacker modifiers PLUS the live
// failed-save te (concentration_disadvantage, e.g. Adult Black Dragon's
// Cloud of Insects) carried by the concentration holder.
function hasConcentrationDisadvantage(current, characters, campaignName) {
  const te = getActiveTargetEffect(campaignName, current.targetName, 'concentration_disadvantage');
  if (te) return true;
  if (!current.attackerName) return false;
  const attacker = findCharacter(characters, current.attackerName);
  const attackerModifiers = attacker?.saveModifiers || attacker?.computedStats?.saveModifiers;
  return attackerModifiers?.some(mod =>
    mod.condition === 'concentration_breaker' && mod.effect === 'disadvantage'
  ) ?? false;
}

function hasStarryFormBuff(current, characters, saveModifiers) {
  if ((saveModifiers || []).length === 0) return false;
  const character = findCharacter(characters, current.targetName);
  const buffs = character?.activeBuffs || character?.computedStats?.activeBuffs || [];
  return buffs.some(b => b.name === 'Starry Form' && b.constellation === 'Dragon');
}

// Restore Balance (CLA-295, owner ruling 2026-12-20 B4-2): this player
// concentration PROMPT (ConcentrationPromptModal — a distinct lane from the
// generic extended SavePromptModal) rolls its own dice at the Roll Con Save
// seam, so an armed holder within 60 ft who can see the roller cancels the
// save's Advantage/Disadvantage to a single normal d20, mirroring #777's
// cancelSaveForcedModeIfArmed seam (SavePromptModal.jsx). The RAW-offset
// doctrine gates the consult: both flags (or neither) already offset to a
// plain d20, so an unaffected roll never spends the reaction. All-or-nothing:
// both flags clear on consumption and ride EVERYTHING downstream — the dice,
// the mode, the single-die rawRolls, and the source attribution (a consumed
// save never logs advantage/disadvantage) — one honest mode across the lane.
// The Starry Form dragon floor is a minimum-roll mechanic, not adv/dis — never
// consumed. The consume owns the campaign-log row (restoreBalanceState.js
// addEntry); this lane stamps NO second row.
async function cancelConcentrationForcedModeIfArmed({ hasAdvantage, hasDisadvantage, advantageSources, current, campaignName }) {
  if (hasAdvantage === hasDisadvantage) return { hasAdvantage, hasDisadvantage, advantageSources };
  const cancelledBy = await consumeArmedRestoreBalance(
    campaignName, getCombatSummary(campaignName), current.targetName, 'Concentration', 'save',
  );
  if (!cancelledBy) return { hasAdvantage, hasDisadvantage, advantageSources };
  return { hasAdvantage: false, hasDisadvantage: false, advantageSources: [] };
}

export async function resolveConcentrationRoll({ current, characters, campaignName, auraBonus, auraSourceName }) {
  const { saveBonus, saveModifiers, hasAdvantage: rawHasAdvantage, advantageSources: rawAdvantageSources } = getConcentrationAdvantage(current, characters, campaignName);
  const teDisadvantage = getActiveTargetEffect(campaignName, current.targetName, 'concentration_disadvantage');
  const rawHasDisadvantage = hasConcentrationDisadvantage(current, characters, campaignName);
  const starryFormBuff = hasStarryFormBuff(current, characters, saveModifiers);

  // Restore Balance (CLA-295, B4-2): the raw source census feeds the cancel seam;
  // everything below reads the EFFECTIVE mode (one derive point).
  const { hasAdvantage, hasDisadvantage, advantageSources } =
    await cancelConcentrationForcedModeIfArmed({
      hasAdvantage: rawHasAdvantage,
      hasDisadvantage: rawHasDisadvantage,
      advantageSources: rawAdvantageSources,
      current,
      campaignName,
    });

  // RAW-offset arithmetic + mode: the SHARED module (W15(a) consolidation —
  // the primary modal, the reroll lane and this twin formerly each carried a
  // copy; services/shared/saveRollAdvantage.js is the one canonical copy).
  // Equal flags offset into ONE plain die. The log/display lane shows that
  // single die under mode 'normal' and both dice otherwise — the same
  // mode/rawRolls correlation the modal's two-die highlight reads.
  const mode = saveRollMode(hasAdvantage, hasDisadvantage);
  const { roll1, roll2, finalRoll } = rollSaveDice(hasAdvantage, hasDisadvantage);
  const rawRolls = mode === 'normal' ? [finalRoll] : [roll1, roll2];
  let roll = finalRoll;
  if (starryFormBuff && roll <= 9) {
    roll = 10;
  }
  const total = roll + saveBonus + auraBonus;
  const success = total >= current.dc;
  const bonusDetail = auraBonus > 0 ? `(+${auraBonus} aura${auraSourceName ? ' from ' + auraSourceName : ''})` : undefined;
  const disadvantageSource = (hasDisadvantage && teDisadvantage) ? (teDisadvantage.actionName || teDisadvantage.source) : null;

  return { saveBonus, roll, rawRolls, total, success, bonusDetail, mode, advantageSources, disadvantageSource };
}
