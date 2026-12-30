import { getRuntimeValue, setRuntimeValue, setRuntimeObject, getStore } from '../../../hooks/runtime/useRuntimeState.js';
import storage from '../../ui/storage.js';
import { rollD20 } from '../../dice/diceRoller.js';
import utils from '../../ui/utils.js';
import { sendDeathSavePrompt, sendConcentrationPrompt } from '../../combat/conditions/savePromptService.js';
import { getActiveTargetEffect } from '../../combat/conditions/targetEffectDefinitions.js';
import { rollConcentrationSave } from '../../combat/concentration/concentrationRules.js'
import { cleanupConcentrationEffects } from '../../combat/concentration/concentrationService.js';
import { consumeArmedRestoreBalance } from '../../combat/restoreBalanceState.js';
import { addEntry } from '../../ui/logService.js';
import { getDamageReductionDetails, getDamageResistances } from '../../combat/automation/automationPassives.js';
import { checkHeavyArmor } from '../core/speedUtils.js';
import { getChosenRuntimeValue } from '../../automation/common/choiceStorage.js';
import { computeAuraComboEffects } from '../../combat/auras/auraComboEffects.js';
import { isCreatureInSilenceZone } from '../../rules/features/silenceService.js';
import { applyWardingBond } from '../../rules/features/wardingBondService.js';
import { wakeSleepOnDamage } from '../../rules/features/sleepService.js';
import { breakHypnoticPatternOnDamage } from '../features/hypnoticPatternService.js';
import { endPsychicVeil } from '../../rules/features/psychicVeilService.js';
// S302 — the hidden-state reveal seam: taking damage ENDS the target's hidden
// state (the Hide popup's promise; mirrors the SP-107 wakeSleepOnDamage leg
// below). Inert when the target carries no hidden te / Hide-granted marker.
import { revealHiddenOnDamageTaken } from '../../combat/conditions/hiddenRevealService.js';
import { checkHolyAuraDamage } from '../../rules/features/holyAuraDamageService.js';
import { checkDarkOnesBlessing } from '../../rules/features/darkOnesBlessingService.js';
import { checkUndyingSentinel } from '../../rules/features/undyingSentinelService.js';
import { checkBoonOfRecoveryLastStand } from '../../rules/features/boonOfRecoveryService.js';
import { checkRelentlessEndurance } from '../../rules/features/relentlessEnduranceService.js';
import { checkRelentlessRage } from '../../rules/features/relentlessRageService.js';
import { checkDeathWard } from '../../rules/features/deathWardService.js';
// LANE GZ (GX4=C owner ruling 2026-11-30): Armor of Agathys written-text
// legs ride this hit-resolution seam — reactive Cold on melee hits and the
// "ends early if you have no Temporary Hit Points" clause (see
// armorOfAgathysHandler.armorOfAgathysOnDamageApplied for the row quote).
// applyDamageToTarget is passed IN as a parameter (helpers.js
// applyRegenerateSpell precedent) so no applyDamage.js ↔ handler import
// cycle is created.
import { armorOfAgathysOnDamageApplied } from '../../automation/handlers/buffs/armorOfAgathysHandler.js';
import { isActive as isAvengingAngelActive, cleanupAuraTargetOnDamage } from '../../automation/handlers/class-cleric-paladin/avengingAngelHandler.js';
import { endCompelledDuel } from '../../automation/handlers/spells/compelledDuelHandler.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { revertPolymorph } from '../../automation/handlers/spells/polymorphService.js';
import { cleanupWildShape } from '../../automation/handlers/class-druid/wildShapeCreatureBuilder.js';
import { vanishSummonAtZeroHp, stripSummonedFromCombatSummary } from '../../combat/summons/summonedCreatureService.js';

// Tracks which multi-attack sequences have already triggered Relentless Endurance.
// Prevents follow-up hits in the same sequence from re-killing the character.
const _reTriggeredSequenceIds = new Set();

export function clearReTriggeredSequence(damageSequenceId) {
    _reTriggeredSequenceIds.delete(damageSequenceId);
}

export function computeDamageAfterResistances(rawDamage, damageTypes, resistances, immunities, ignoreResistance = false) {
  if (!damageTypes || damageTypes.length === 0) throw new Error('computeDamageAfterResistances: damageTypes is required');
  for (const dt of damageTypes) {
    if (!dt) throw new Error('computeDamageAfterResistances: each damageType must be a non-empty string');
    const lower = dt.toLowerCase();
    if (immunities?.some(i => i.toLowerCase() === lower)) return 0;
    if (!ignoreResistance && resistances?.some(r => r.toLowerCase() === lower)) return Math.floor(rawDamage / 2);
   }
  return rawDamage;
}

function classifyDamageTypeDetails(damageTypes, resistances, immunities, ignoreResistance) {
  const typeDetails = [];
  let isImmune = false;
  let isResistant = false;
  for (const dt of damageTypes) {
    if (!dt) continue;
    const lower = dt.toLowerCase();
    if (immunities?.some(i => i.toLowerCase() === lower)) {
      isImmune = true;
      typeDetails.push({ damageType: dt, status: 'immune' });
      break;
    }
    if (!ignoreResistance && resistances?.some(r => r.toLowerCase() === lower)) {
      isResistant = true;
      typeDetails.push({ damageType: dt, status: 'resistant' });
    }
  }
  return { typeDetails, isImmune, isResistant };
}

export function computeDamageAfterResistancesWithDetails({ rawDamage, damageTypes, resistances, immunities, ignoreResistance = false, spellOrigin = false }) {
  if (!damageTypes || damageTypes.length === 0) throw new Error('computeDamageAfterResistancesWithDetails: damageTypes is required');
  const { typeDetails, isImmune, isResistant } = classifyDamageTypeDetails(damageTypes, resistances, immunities, ignoreResistance);
  if (isImmune) {
    return { finalDamage: 0, typeDetails };
  }
  if (isResistant) {
    return { finalDamage: Math.floor(rawDamage / 2), typeDetails };
  }
  if (spellOrigin && !ignoreResistance && resistances?.some(r => String(r).toLowerCase() === 'spell')) {
    // CLA-324: categorical 'Spell' resistance (e.g. Abjurer Spell Resistance passive_immunity
    // damage_resistance:['Spell']) halves spell-origin damage. 'Spell' is never a concrete
    // damage type, so it is matched via the spellOrigin flag, not the damageTypes loop.
    typeDetails.push({ damageType: 'Spell', status: 'resistant' });
    return { finalDamage: Math.floor(rawDamage / 2), typeDetails };
  }
  return { finalDamage: rawDamage, typeDetails };
}

export function computeDamageAfterSave(rawDamage, saveSuccess, dcSuccess) {
  if (!saveSuccess) return rawDamage;
  if (dcSuccess === 'half') return Math.floor(rawDamage / 2);
  // MA-0367: dc_success 'full' — the save gates a NON-damage clause only (the
  // Infernal Glaive wound), so a successful save still pays the FULL attack
  // damage. Byte-identical for every 'half'/'none' row (MA-0298 soulTome
  // discriminator stays upstream on the combo seam; MA-0218 'none' zero-on-
  // success semantics unchanged).
  if (dcSuccess === 'full') return rawDamage;
  return 0;
}

const SAVE_TYPE_ABBREVIATIONS = {
  'STRENGTH': 'STR',
  'DEXTERITY': 'DEX',
  'CONSTITUTION': 'CON',
  'INTELLIGENCE': 'INT',
  'WISDOM': 'WIS',
  'CHARISMA': 'CHA',
};

export function normalizeSaveType(saveType) {
  if (!saveType) return '';
  const upper = saveType.toUpperCase();
  return SAVE_TYPE_ABBREVIATIONS[upper] || upper;
}

export function hasEvasionForSave(evasionEffects, saveType) {
  if (!evasionEffects || evasionEffects.length === 0) return false;
  const normalized = normalizeSaveType(saveType);
  return evasionEffects.some(e => e.saveType === normalized);
}

export function computeDamageAfterEvasion(rawDamage, saveSuccess, dcSuccess, evasionActive) {
  if (evasionActive && dcSuccess === 'half') {
    if (saveSuccess) return 0;
    return Math.floor(rawDamage / 2);
  }
  return computeDamageAfterSave(rawDamage, saveSuccess, dcSuccess);
}

export function rollSaveForCreature(creature, saveType, saveDc, disadvantage = false, advantage = false) {
  // CLA-303: saveBonuses keys are lowercase (getMonsterSaveBonuses contract);
  // callers pass uppercase ('WIS') — normalize so the bonus is never silently +0.
  const bonusKey = String(saveType ?? '').toLowerCase();
  const bonus = creature?.saveBonuses?.[bonusKey] ?? creature?.saveBonuses?.[saveType] ?? 0;
  const roll1 = rollD20();
  const roll2 = disadvantage || advantage ? rollD20() : roll1;
  const finalRoll = disadvantage ? Math.min(roll1, roll2) : advantage ? Math.max(roll1, roll2) : roll1;
  const total = finalRoll + bonus;
  const success = total >= saveDc;
  return { roll: finalRoll, total, bonus, success, rawRolls: [roll1, roll2] };
}

// Relentless Hunter (Ranger): "Taking damage can't break your Concentration on Hunter's
// Mark." The exemption is rule-exact ONLY while the concentrated spell IS Hunter's Mark.
// Feature availability is resolved from class_levels data (feature presence at the
// character's level) — NOT a hardcoded magic number. Reuses the established feature-name
// pattern (see WizardStepMagicItems.jsx:31-33).
function findHunterPlayer(characters, creatureName) {
  return (characters || []).find(c => c.name === creatureName || c.name.startsWith(creatureName + ' '));
}

function getComputedStats(player) {
  return player?.computedStats || player;
}

function hasRelentlessHunterFeature(rawClassLevels, level) {
  return rawClassLevels.some(cl => cl.level <= level && (cl.features || []).some(f => f.name === 'Relentless Hunter'));
}

function hasRelentlessHunterExemption(creature, characters) {
  const concentrationSpell = creature?.concentration?.spell;
  if (concentrationSpell !== "Hunter's Mark") return false;
  const player = findHunterPlayer(characters, creature.name);
  const computed = getComputedStats(player);
  if (!computed || computed.class?.name !== 'Ranger') return false;
  const rawClassLevels = computed.class?.class_levels;
  if (!Array.isArray(rawClassLevels)) { console.error('[applyDamage] class_levels is not an array'); throw new Error('class_levels must be an array'); }
  const level = player.level ?? computed.level;
  if (level == null) {
    console.error('[applyDamage] Relentless Hunter: player level is missing');
    throw new Error('player level is required for relentless hunter check');
  }
  return hasRelentlessHunterFeature(rawClassLevels, level);
}

function logRelentlessHunterMaintained(creature, campaignName) {
  addEntry(campaignName, {
    type: 'condition',
    action: 'maintained',
    characterName: creature.name,
    condition: 'Concentration on Hunter\'s Mark',
    sourceName: 'Relentless Hunter',
  }).catch((e) => { console.error("[applyDamage] Error:", e); });
}

// CLA-315: single hit descriptor object (not positional) — trigger is
// stamped explicit (null default): the existingAttack spread would otherwise
// leak a previous trigger:'falling' fall event into the next weapon hit and
// fail open every matchesTrigger consumer (Slow Fall et al.).
function buildLastAttackUpdate(existingAttack, hit) {
  const { attackerName, targetName, rawDamage, damageTypes } = hit;
  const isSecondary = existingAttack?.primaryDamage != null;
  const update = {
    ...existingAttack,
    trigger: null,
    attackerName: attackerName || existingAttack?.attackerName || null,
    targetName,
    weaponType: existingAttack?.weaponType || 'melee',
    isUnarmedStrike: existingAttack?.isUnarmedStrike || false,
    rawDamage,
    ...(isSecondary ? {} : {
      primaryDamage: rawDamage,
      primaryDamageType: damageTypes[0] || null
    }),
    secondaryDamage: isSecondary ? rawDamage : null,
    secondaryDamageType: isSecondary ? damageTypes[0] || null : null,
    damageTypes,
    damageApplied: true,
    timestamp: Date.now(),
  };
  if (hit.trigger) update.trigger = hit.trigger;
  return update;
}

// CLA-336: passive resistances are read LIVE at hit-resolution (name included so
// runtime-key gates inside getDamageResistances resolve), because computedStats is
// only recomputed on character-JSON serial changes — runtime toggles never refresh it.
function getPlayerPassiveResistances(creature, playerComputed, playerStats) {
  const statsForPassives = playerComputed?.automation || playerStats?.automation;
  if (statsForPassives?.passives?.length) {
    return getDamageResistances({ name: creature.name, automation: statsForPassives });
  }
  return [];
}

// CLA-023 (owner ruling 2026-12-14 — option C: GM-advisory manual toggle): the 5e
// 'Avatar of Battle' row is PROSE-QUALIFIED — "You gain resistance to bludgeoning,
// piercing, and slashing damage from nonmagical weapons."
// (public/data/classes.json:3676) — but the collection lanes emit its damageTypes
// UNGATED (automationPassives.gatedResistanceTypes gates only Stormborn/Full of
// Stars; rulesFactory's autoResistances merge mirrors that), halving ALL B/P/S.
// The 2024 row ("Resistance to Bludgeoning, Piercing, and Slashing damage." — no
// qualifier, public/data/2024/classes.json) carries the IDENTICAL automation
// envelope and is CORRECTLY ungated, so the envelope alone cannot tell the two
// apart: the HOLDER's `rules` provenance is the discriminator (5e characters
// carry rules:'5e'). Guessing magic from damage type is FORBIDDEN — the GM IS the
// signal source: a per-character runtime flag on the ATTACKER's store (the
// wrathOfTheSeaActive gate idiom — one canonical key, GM-declared on the creature
// card) declares "this character's weapon attacks count as magical". When the flag
// is set, that attack's B/P/S bypass the 5e nonmagical-only halving; 2024 holders
// are NEVER suppressed. Default-off = byte-identical (flag absent ⇒ gate never
// fires). Census (fix#356): Avatar of Battle is the 5e data's ONLY
// type:'resistance' passive carrying B/P/S (Aura of Warding = Necrotic/Psychic/
// Radiant; no race/feat/spell B/P/S source), so filtering the baked+live-passive
// union here is provenance-faithful — the FT-009/CLA-110 chooser folds and the
// buff/aura/absorption lanes merge AFTER this seam and are never touched.
function suppressDeclaredMagicalWeaponResistances({ resistances, playerStats, playerComputed, attackerName, campaignName }) {
  if (!attackerName) return resistances;
  if (!getRuntimeValue(attackerName, 'magicalWeaponAttacks', campaignName)) return resistances;
  if (playerStats?.rules !== '5e') return resistances;
  const statsForPassives = playerComputed?.automation || playerStats?.automation;
  const passive = (statsForPassives?.passives || [])
    .find(p => p.type === 'resistance' && p.name === 'Avatar of Battle');
  if (!passive) return resistances;
  const suppressedTypes = new Set((passive.damageTypes || []).map(t => String(t).toLowerCase()));
  return resistances.filter(r => !suppressedTypes.has(String(r).toLowerCase()));
}

// FT-009: Boon Of Energy Resistance (2024 Epic Boon) — the Energy Resistances
// benefit is a runtime chooser, not a static automation passive. Its chosen types
// live ONLY under the runtime key `_Energy_Resistances_chosenTypes` (stamped by
// boonOfEnergyResistanceHandler), and computedStats never refreshes on a mid-session
// re-pick (CLA-336 §playerComputed staleness). So read the producer key LIVE at
// hit-resolution and fold into the player's resistances — the CLA-336 Stormborn
// live-read shape. Byte-inert for every character without the key set.
function getBoonEnergyResistances(playerStats, campaignName) {
  const chosen = getChosenRuntimeValue(playerStats, 'Energy Resistances', 'chosenTypes', campaignName);
  return Array.isArray(chosen) ? chosen : [];
}

// CLA-110: Elemental Affinity (2024 Draconic Sorcery lv6) — the chosen damage
// type lives ONLY under the runtime key `_Elemental_Affinity_chosenType` (stamped
// by elementalAffinityHandler via choiceStorage name "Elemental Affinity").
// rulesFactory merges it into computedStats.resistances for RENDER only (CLA-336
// staleness), so read the producer key LIVE at hit-resolution — the FT-009 Boon
// Energy lane above, same shape. Byte-inert for every character without the key.
function getElementalAffinityResistances(playerStats, campaignName) {
  const chosen = getChosenRuntimeValue(playerStats, 'Elemental Affinity', 'chosenType', campaignName);
  return chosen ? [chosen] : [];
}

function addBuffResistances(resistances, activeBuffs) {
  for (const buff of activeBuffs) {
    if (buff.resistanceTypes?.length) {
      resistances = [...new Set([...resistances, ...buff.resistanceTypes])];
    }
  }
  return resistances;
}

// CLA-113: Elemental Epitome (2024 Warrior of the Elements lv17) — the chosen
// resistance type is stamped on activeBuffs as {effect:'epitome_resistance',
// damageType:<type>} by elementalEpitomeHandler. addBuffResistances above reads
// resistanceTypes arrays only, so this MA-0681-shaped effect-scoped reader folds
// the single damageType LIVE at hit-resolution — the producer REPLACES the same
// entry in place on every re-pick (per-turn re-choosability), so no
// computedStats refresh is needed (CLA-336 staleness). Byte-inert for every
// character without the epitome buff armed.
function getEpitomeResistances(activeBuffs) {
  const types = activeBuffs
    .filter(b => b && b.effect === 'epitome_resistance' && b.damageType)
    .map(b => b.damageType);
  return types.length > 0 ? [...new Set(types)] : [];
}

// MA-0681: Elemental Absorption (Elemental Cultist, 1/Day) — a MONSTER (NPC)
// defensive reaction. The press-at-pending-hit resolver (MonsterCardHelpers)
// stamps a one-shot activeBuffs entry {effect:'elemental_absorption',
// resistanceTypes:[<type>]}. addBuffResistances above is player-only, so this
// narrow reader folds ONLY elemental_absorption buffs' resistanceTypes into an
// NPC target's live resistances — it gives Resistance to THAT damage instance
// (halved by computeDamageAfterResistancesWithDetails). Byte-inert for every
// other buff/effect; players already carry the addBuffResistances channel.
// EXPORTED for the save-lane convention (W8(a) owner ruling 2026-12-18): the
// pre-reduced + ignoreResistance:true save lanes (ElementalAttunementModal /
// SaveAttackAoeModal) fold the armed instance-resistance into their OWN local
// pre-reduction with this same reader, so a save instance is halved exactly as
// the attack lane's canonical pipeline halves it. Accepts the raw runtime
// activeBuffs value (a non-array normalizes to empty — the lanes read it
// straight off the store).
export function addElementalAbsorptionResistances(resistances, activeBuffs) {
  const buffs = Array.isArray(activeBuffs) ? activeBuffs : [];
  const types = buffs
    .filter(b => b && b.effect === 'elemental_absorption' && Array.isArray(b.resistanceTypes))
    .flatMap(b => b.resistanceTypes);
  return types.length > 0 ? [...new Set([...resistances, ...types])] : resistances;
}

// B2-8 (owner ruling 2026-12-20): the save lanes' local pre-reduction folds the
// SAME runtime resistance/immunity sources the attack lane's canonical pipeline
// (resolveCreatureDefenses) folds — the save-lane extension of the W8(a)
// armed-absorption convention above. Per-source save applicability is
// rules-verified (damage resistance/immunity applies to damage from ANY source
// including saves — the 5e Resistance & Vulnerability text carries NO attack
// qualifier):
//   - Boon of Energy Resistance + Elemental Affinity chooser channels, generic
//     buff resistanceTypes, epitome (PLAYER targets — the canonical player
//     branch, same merge order): every producer is damage-type-scoped ("gain
//     Resistance to ... damage" — Boon of Energy Resistance, Elemental
//     Affinity, Elemental Epitome, Protection-from-Energy-style buff rows);
//     none carries an attack qualifier, so all fold into save damage.
//   - armed elemental_absorption (NPC targets — the canonical NPC branch):
//     the W8(a) fold, unchanged.
//   - Silence thunder immunity (ALL creatures): the spell's own text grants
//     thunder immunity to creatures entirely inside the zone (both rulesets'
//     rows) — damage-type-scoped, no attack qualifier.
//   - aura resistances (ALL creatures — Aura of Warding): "you and allies have
//     Resistance to ... damage" — no attack qualifier. Consumes the SAME
//     characters list the canonical pipeline consumes (the aura holders'
//     computedStats); a caller without the full party list passes the summary
//     stubs and the fold is inert (isAuraContributing gates on computedStats).
// NOT folded, with reasons (trace-complete per the ruling):
//   - CLA-023 magical-weapon suppression: ATTACK-scoped by its own definition
//     (the GM flag declares the ATTACKER's weapon attacks magical); a save is
//     never a weapon attack, and the suppressed 5e Avatar of Battle resistance
//     is "from nonmagical weapons" — RAW-inapplicable to save damage anyway.
//   - live passive passives + the player's baked computedStats base: the save
//     lanes read combatSummary rows (player stubs — CLA-119/CLA-237 family),
//     which carry neither automation nor computedStats, so the canonical
//     player-branch base/passive reads (including the CLA-110 stale-slot
//     replacement, which is keyed on the unreachable computedStats) have no
//     data here. The PC prompt lane rides the engine instead
//     (ignoreResistance:false + full-stat characters) and folds them there.
//   - CLA-324 categorical 'Spell' resistance: rides the target's passives
//     (unreachable per the previous bullet) — transitively inert.
// Resolution semantics mirror the canonical resolver: same readers, same merge
// order, same immunity-beats-resistance behavior (the caller feeds the result
// into computeDamageAfterResistancesWithDetails — the engine's own halving
// function). isPlayer derives from the row's type exactly as applyDamageToTarget
// does. The chooser readers take the holder's PlayerStats in the canonical
// pipeline, but every read is keyed by NAME (choiceStorage.makeKey + the
// per-name runtime store) — the name-only stand-in resolves the IDENTICAL
// key/store bytes.
export async function resolveSaveLaneDefenses({ creature, campaignName, characters }) {
  const rawBuffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName);
  const activeBuffs = Array.isArray(rawBuffs) ? rawBuffs : [];
  let resistances = creature.resistances || [];
  let immunities = creature.immunities || [];
  if (creature.type === 'player') {
    const boonEnergyResistances = getBoonEnergyResistances({ name: creature.name }, campaignName);
    if (boonEnergyResistances.length > 0) {
      resistances = [...new Set([...resistances, ...boonEnergyResistances])];
    }
    const elementalAffinityResistances = getElementalAffinityResistances({ name: creature.name }, campaignName);
    if (elementalAffinityResistances.length > 0) {
      resistances = [...new Set([...resistances, ...elementalAffinityResistances])];
    }
    resistances = addBuffResistances(resistances, activeBuffs);
    const epitomeResistances = getEpitomeResistances(activeBuffs);
    if (epitomeResistances.length > 0) {
      resistances = [...new Set([...resistances, ...epitomeResistances])];
    }
  } else {
    resistances = addElementalAbsorptionResistances(resistances, activeBuffs);
  }
  immunities = applySilenceThunderImmunity(creature, activeBuffs, immunities, campaignName).immunities;
  // The party list is the aura fold's ONLY input (the holders' computedStats);
  // an absent list (a modal rendered without the prop — the test case) consults
  // nobody: the fleet party-list normalization idiom (evasionUtils.js:55
  // `(characters || []).find`). Production mounts always pass the full list.
  const auraComboEffects = await computeAuraComboEffects({ targetName: creature.name, characters: characters || [] });
  if (auraComboEffects.resistances.length > 0) {
    resistances = [...new Set([...resistances, ...auraComboEffects.resistances])];
  }
  return { resistances, immunities };
}

// Silence — Thunder immunity for ANY creature (player or monster) inside the silence zone
function applySilenceThunderImmunity(creature, activeBuffs, immunities, campaignName) {
  for (const buff of activeBuffs) {
    if (buff.effect === 'silence' && buff.sourceCharacter) {
      if (isCreatureInSilenceZone(creature.name, buff.sourceCharacter, campaignName)) {
        if (!immunities.some(i => String(i).toLowerCase() === 'thunder')) {
          immunities = [...immunities, 'Thunder'];
        }
        return { immunities, silenceThunderImmunity: true };
      }
    }
  }
  return { immunities, silenceThunderImmunity: false };
}

function logSpellResistance(creature, rawDamage, finalDamage, campaignName) {
  addEntry(campaignName, {
    type: 'automation',
    creatureName: creature.name,
    name: 'Spell Resistance',
    description: `${creature.name} has resistance to damage of spells — ${rawDamage} spell damage halved to ${finalDamage}.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[applyDamage] Spell Resistance log failed:', e); });
}

// CLA-336: concrete-type resistance from passive passives (e.g. Stormborn
// Cold/Lightning/Thunder while Wrath of the Sea is active) halves damage — log it.
function logPassiveResistance({ creature, rawDamage, finalDamage, resistanceDetails, passiveResistances, campaignName }) {
  const matchedPassiveTypes = resistanceDetails
    .filter(rd => rd.status === 'resistant' &&
      passiveResistances.some(pr => String(pr).toLowerCase() === String(rd.damageType).toLowerCase()))
    .map(rd => rd.damageType);
  if (matchedPassiveTypes.length === 0) return;
  addEntry(campaignName, {
    type: 'automation',
    creatureName: creature.name,
    name: 'Damage Resistance',
    description: `${creature.name} has resistance to ${matchedPassiveTypes.join(', ')} damage — ${rawDamage} damage halved to ${finalDamage}.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[applyDamage] Damage Resistance log failed:', e); });
}

function logSilenceImmunity(creature, rawDamage, campaignName) {
  addEntry(campaignName, {
    type: 'automation',
    creatureName: creature.name,
    name: 'Silence',
    description: `${creature.name} is immune to Thunder damage inside the Silence zone — ${rawDamage} damage negated.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[applyDamage] Silence immunity log failed:', e); });
}

// FT-045: Heavy Armor Master (2024) automation row — the reduction entry is the
// only consumer of the wearing_heavy_armor condition. Detect it to decide whether
// a hit resolution owes an applied/refused automation log (mission rule).
function findHeavyArmorMasterPassive(playerComputed, playerStats) {
  const automation = playerComputed?.automation || playerStats?.automation || {};
  const all = [...(automation.passives || []), ...(automation.reactions || []), ...(automation.specialActions || [])];
  return all.find(a => a && a.type === 'damage_reduction' && (a.condition || '') === 'wearing_heavy_armor');
}

function logHeavyArmorMaster({ creature, rawDamage, finalDamage, reduction, damageType, campaignName }) {
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'heavy_armor_master_applied',
    characterName: creature.name,
    name: 'Heavy Armor Master',
    description: `${creature.name} wears Heavy armor — Heavy Armor Master reduces this ${damageType} damage by ${reduction}: ${rawDamage} reduced to ${finalDamage}.`,
    reducedBy: reduction,
    rawDamage,
    appliedDamage: finalDamage,
    damageType,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[applyDamage] Heavy Armor Master log failed:', e); });
}

function logHeavyArmorMasterRefused({ creature, reason, damageType, campaignName }) {
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'heavy_armor_master_refused',
    characterName: creature.name,
    name: 'Heavy Armor Master',
    reason,
    description: `Heavy Armor Master does not reduce this ${damageType} damage (${reason}).`,
    damageType,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[applyDamage] Heavy Armor Master refusal log failed:', e); });
}

// FT-045: catalog entries never carry an `equipped` flag — worn-armor truth is
// inventory.equipped (names). Reuse the shared speedUtils gate (CLA-405 era).
function isTargetWearingHeavyArmor(playerComputed, playerStats) {
  const allEquipment = playerComputed?.equipment || playerStats?.equipment || [];
  const equippedItems = playerStats?.inventory?.equipped || playerComputed?.inventory?.equipped || [];
  return checkHeavyArmor(equippedItems, allEquipment);
}

function markChosenResistanceUsed(playerComputed, creatureName, campaignName) {
  const hasTrigger = (playerComputed?.automation?.passives || []).some(
    p => p.type === 'damage_reduction' && p.trigger === 'damage_taken_of_chosen_resistance_type'
  );
  if (hasTrigger) {
    setRuntimeValue(creatureName, 'resistanceUsedThisTurn', true, campaignName);
  }
}

// Owner ruling #16 (2026-12-20 — "honor the flag", parallel to the resistance
// lane's adjudicated CLA-023 behavior): the 5e Heavy Armor Master reduces B/P/S
// "from nonmagical weapons" (public/data/feats.json benefit text); the 2024 row
// carries NO nonmagical qualifier (any attack hit while wearing Heavy armor).
// The GM-declared attacker flag `magicalWeaponAttacks` — the SAME canonical key
// suppressDeclaredMagicalWeaponResistances reads — suppresses the HAM reduction
// for that attack: 5e holders ONLY (the holder's `rules` provenance
// discriminates, the CLA-023 gate idiom); default-off = byte-identical.
function declaredMagicalWeaponAttack({ playerStats, attackerName, campaignName }) {
  if (!attackerName) return false;
  if (!getRuntimeValue(attackerName, 'magicalWeaponAttacks', campaignName)) return false;
  return playerStats?.rules === '5e';
}

// Strip ONLY the HAM row's contribution (the FT-045 identity markers:
// type damage_reduction + condition wearing_heavy_armor) — a co-existing
// reduction row (e.g. the chosen-resistance trigger) survives the suppression,
// mirroring the resistance lane's filter that removes only the flagged
// passive's types.
function stripHeavyArmorMasterReduction(playerComputed) {
  const automation = playerComputed?.automation;
  if (!automation) return playerComputed;
  const isHamRow = a => a && a.type === 'damage_reduction' && (a.condition || '') === 'wearing_heavy_armor';
  const strip = arr => Array.isArray(arr) ? arr.filter(a => !isHamRow(a)) : arr;
  return {
    ...playerComputed,
    automation: {
      ...automation,
      passives: strip(automation.passives),
      reactions: strip(automation.reactions),
      specialActions: strip(automation.specialActions),
    },
  };
}

// Apply damage reduction from features (e.g., Heavy Armor Master)
function applyFeatureDamageReduction({ creature, playerComputed, playerStats, damageTypes, finalDamage, campaignName, attackerName = null }) {
  const isWearingHeavyArmor = isTargetWearingHeavyArmor(playerComputed, playerStats);
  const ham = findHeavyArmorMasterPassive(playerComputed, playerStats);
  // #16: a GM-declared magical weapon attack suppresses the 5e HAM reduction
  // (RAW: "from nonmagical weapons"). The strip is surgical — only the HAM row
  // leaves the envelope; other reduction rows still fold.
  const magicalWeapon = !!ham && declaredMagicalWeaponAttack({ playerStats, attackerName, campaignName });
  const reductionStats = magicalWeapon ? stripHeavyArmorMasterReduction(playerComputed) : playerComputed;
  const { total: totalReduction, sources } = getDamageReductionDetails(reductionStats, damageTypes[0], isWearingHeavyArmor);
  const reduction = totalReduction || 0;
  if (reduction > 0) {
    const rawBeforeReduction = finalDamage;
    finalDamage = Math.max(0, finalDamage - reduction);
    // HONEST APPLIED DELTA: the feat's raw capacity can exceed the incoming
    // damage (e.g. HAM capacity 5 clamping a 3 to 0). Every metadata surface
    // below reports the reduction ACTUALLY applied (reducedFrom - amount),
    // never the theoretical capacity — a breakdown entry with reducedBy >
    // reducedFrom invites "where did the negative damage come from?" reads.
    const appliedReduction = rawBeforeReduction - finalDamage;
    markChosenResistanceUsed(playerComputed, creature.name, campaignName);
    if (ham) {
      logHeavyArmorMaster({ creature, rawDamage: rawBeforeReduction, finalDamage, reduction: appliedReduction, damageType: damageTypes[0], campaignName });
    }
    // Reduction breakdown record consumed by the hp_change damageBreakdown
    // (buildDamageBreakdownEntries) — amount is the POST-reduction value, same
    // field convention resistance uses for its halved amount; reducedFrom/
    // reducedBy expose the shrink end-to-end on the log row.
    const featureReduction = {
      damageType: damageTypes[0],
      source: [...new Set(sources)].join(' + '),
      reducedBy: appliedReduction,
      reducedFrom: rawBeforeReduction,
      amount: finalDamage,
    };
    return { finalDamage, damageReducedByFeature: appliedReduction, featureReduction };
  }
  if (ham && finalDamage > 0) {
    // #16 reason precedence: armor first (existing), then damage-type coverage
    // (existing), then the magical-weapon suppression — the only true reason
    // when the row WOULD otherwise have applied.
    const hamCoversDamageType = (ham.damageTypes || []).some(dt => dt.toLowerCase() === String(damageTypes[0]).toLowerCase());
    const reason = !isWearingHeavyArmor ? 'not_wearing_heavy_armor'
      : !hamCoversDamageType ? 'non_bp_s_damage'
      : magicalWeapon ? 'magical_weapon_attack'
      : 'non_bp_s_damage';
    logHeavyArmorMasterRefused({ creature, reason, damageType: damageTypes[0], campaignName });
  }
  return { finalDamage, damageReducedByFeature: 0, featureReduction: null };
}

// Self-damage: Arcane Ward absorbs damage to the wizard themselves
function absorbIntoArcaneWard(creature, wardDamage, campaignName) {
  const wardActive = getRuntimeValue(creature.name, 'arcaneWardActive', campaignName);
  if (!wardActive) return wardDamage;
  const storedWardHp = getRuntimeValue(creature.name, 'arcaneWardHp', campaignName);
  const wardHp = Number(storedWardHp ?? 0);
  // Validate-first guard (fixpass#18 NaN-GATE family idiom, #361 pattern): a corrupt
  // arcaneWardHp bucket coerces to NaN through the ?? 0 selector (which only catches
  // null/undefined), and `NaN <= 0` is FALSE — the gate below would PASS, Math.min
  // returns NaN, and BOTH the ward write and the returned damage would carry NaN into
  // the temp-HP/HP lanes (absorbWithTempHp's `> 0` gate then re-stamps NaN tempHp).
  // Single-operand: the `?? 0` default leg is provably finite, so non-finite can ONLY
  // be a corrupt stored bucket. Refuse loudly naming the defect, the leg's own
  // no-absorption shape (identical to the wardHp <= 0 early return — damage passes
  // through unabsorbed), ZERO writes, no W13=A refusal row (a corrupt store is not a
  // depleted-ward row). Finite faces (numeric strings included) are untouched — this
  // checks finiteness, not typeof.
  if (!Number.isFinite(wardHp)) {
    console.error('[applyDamage] Refusing arcane-ward absorption — stored arcaneWardHp bucket is not a finite number:', creature.name, storedWardHp);
    return wardDamage;
  }
  if (wardHp <= 0) return wardDamage;
  const wardAbsorbed = Math.min(wardDamage, wardHp);
  const newWardHp = wardHp - wardAbsorbed;
  setRuntimeValue(creature.name, 'arcaneWardHp', newWardHp, campaignName);
  return wardDamage - wardAbsorbed;
}

// Temp HP absorbs damage first for all creatures. Alongside the surviving
// damage, reports the absorb leg { absorbed, before, after } (null when
// nothing was absorbed) so the hp_change producers can disclose the absorb
// in the chronicle instead of logging damage against untouched real HP
// (2026-11-30 temp-HP-absorb-copy backlog).
function absorbWithTempHp(creature, damage, campaignName) {
  let damageAfterTempHp = damage;
  let tempHpAbsorb = null;
  const currentTempHp = Number(getRuntimeValue(creature.name, 'tempHp', campaignName) || 0);
  if (currentTempHp > 0) {
    const absorbed = Math.min(damageAfterTempHp, currentTempHp);
    damageAfterTempHp -= absorbed;
    setRuntimeValue(creature.name, 'tempHp', currentTempHp - absorbed, campaignName);
    if (absorbed > 0) tempHpAbsorb = { absorbed, before: currentTempHp, after: currentTempHp - absorbed };
  }
  return { damageAfterTempHp, tempHpAbsorb };
}

// Polymorph: when the beast form's temp-HP buffer is depleted, the transformation ends
async function revertPolymorphIfBufferDepleted(creature, campaignName) {
  const polymorphBuffer = Number(getRuntimeValue(creature.name, 'polymorphTempHp', campaignName) || 0);
  const tempHpAfterDrain = Number(getRuntimeValue(creature.name, 'tempHp', campaignName) || 0);
  if (polymorphBuffer > 0 && tempHpAfterDrain <= 0) {
    await revertPolymorph(creature.name, campaignName);
  }
}

// The app's "no data" HP fingerprint (liveTargetHp.storedNumber /
// initiativeService.hpNumber idiom): '' / non-numeric / absent are null —
// "this source carries no HP truth". 0 stays data (zero-is-data law).
function hpNumber(value) {
  if (value == null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

// THIN-BUCKET DAMAGE ANCHOR (bug-thin-bucket-player-damage-silently-lost,
// 2026-12-08): a player bucket carrying NO `currentHitPoints` is a legitimate
// thin shape — the max-only `{hitPoints}` mount bake is exactly what the enter
// seam gives the AUTO-MOUNTED sheet character — and the old no-fallback read
// made every committed monster HIT absorb ZERO damage: zero HP, zero rows,
// zero feedback, one console red. Mirrors the row-fallback lineage the app
// already adopted for this shape — the display twin resolveLiveTargetHp
// (bucket current → row current), the commit-lane twin fixed by 2feea79d2
// (auraOfVitalityHandler.targetHpValues bucket-first + row fallback), and the
// enter-seam re-bake twin resolvePlayerRowHpTruth (initiativeService.js, which
// resolves a max-only bucket's current half to the max ⇒ full HP). Precedence:
// the combatSummary row `currentHp` FIRST (the real-HP re-bake law — rows
// carry REAL HP at bake), then the maxes read as at-full-HP (bucket
// `hitPoints`, row `maxHp`). Returns the resolved value plus its source label
// so the seed belt never misnames where the anchor came from; null ⇒ NO source
// carries truth. The damage write below seeds `currentHitPoints` back into the
// bucket, so a second hit rides the normal lane — one canonical shape, no
// compat branch.
function resolvePlayerDamageAnchor(creature, campaignName) {
  const sources = [
    { source: 'the combatSummary row currentHp', value: creature.currentHp },
    { source: 'the bucket hitPoints max', value: getRuntimeValue(creature.name, 'hitPoints', campaignName) },
    { source: 'the combatSummary row maxHp', value: creature.maxHp },
  ];
  for (const candidate of sources) {
    const num = hpNumber(candidate.value);
    if (num !== null) return { anchor: num, source: candidate.source };
  }
  return null;
}

function applyPlayerHpDamage({ creature, damageAfterTempHp, options, campaignName, rawDamage, finalDamage, attackerName }) {
  // #1185 FIXED: pass campaignName for arity CONSISTENCY with siblings
  // (:432/:443/:753). Honest caveat: getRuntimeValue is arity-2
  // (useRuntimeState.js:63) — this 3rd arg is structurally discarded, exactly
  // as at every sibling. The store is keyed by characterKey only, so true
  // cross-campaign isolation is the deferred infra item (#1520 unify call);
  // the shadow-read risk is store-wide, never site-specific.
  const storedCurrentHp = getRuntimeValue(creature.name, 'currentHitPoints', campaignName);
  let oldHp = hpNumber(storedCurrentHp);
  if (oldHp === null) {
    const resolved = resolvePlayerDamageAnchor(creature, campaignName);
    if (resolved === null) {
      const store = getStore(creature.name);
      const storeKeys = [...store.keys()];
      console.error(`[applyDamage] currentHitPoints not found for "${creature.name}"`, {
        creatureNameChars: JSON.stringify(creature.name),
        campaignName,
        storeKeys,
        creatureType: creature.type,
        rawDamage,
        finalDamage,
      });
      // VISIBLE REFUSAL (bug-thin-bucket-player-damage-silently-lost): the
      // throw alone was console-only silence — the Done-press lane commits no
      // rows past this point (handlePlainDamage.js), so the campaign log kept
      // showing an adjudicated attack with no consequence. This choke is
      // shared by EVERY damage path, so the refusal is recorded here: the
      // adjudication stays honest even when a caller swallows the rejection.
      addEntry(campaignName, {
        type: 'automation',
        automationType: 'damage_refused',
        characterName: creature.name,
        sourceName: attackerName || null,
        description: `Damage refused: could not resolve ${creature.name}'s current Hit Points (neither the runtime bucket's currentHitPoints/hitPoints nor the combatSummary row carries a usable value) — ${finalDamage} damage from ${attackerName || 'the attack'} was NOT applied. Open ${creature.name}'s character sheet to initialize HP, then replay the attack.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error('[applyDamage] Error logging refused damage:', e); });
      throw new Error(`currentHitPoints not found for ${JSON.stringify(creature.name)}`);
    }
    console.warn(`[applyDamage] ${creature.name} has no runtime currentHitPoints — anchoring the ${finalDamage} damage on ${resolved.source} (${resolved.anchor} HP); the HP write below seeds the bucket (bug-thin-bucket-player-damage-silently-lost)`);
    oldHp = resolved.anchor;
  }
  let newHp = Math.max(0, oldHp - damageAfterTempHp);
  const actualDamageTaken = oldHp - newHp;
  // If RE already fired in this damage sequence, don't let follow-up hits re-kill
  if (options?.damageSequenceId && _reTriggeredSequenceIds.has(options.damageSequenceId) && newHp <= 0 && oldHp > 0) {
    newHp = 1;
  }
  setRuntimeValue(creature.name, 'currentHitPoints', newHp, campaignName);

  if (creature.wildShapeSource && newHp <= 0 && oldHp > 0) {
    cleanupWildShape(creature.name, campaignName);
    setRuntimeValue(creature.name, 'deathSaves', [false, false, false], campaignName);
    setRuntimeValue(creature.name, 'deathFailures', [false, false, false], campaignName);
  }
  return { oldHp, newHp, actualDamageTaken };
}

function applyCreatureHpDamage(creature, damageAfterTempHp, options, campaignName) {
  const storedCurrentHp = creature.currentHp;
  const oldHp = Number(storedCurrentHp ?? 0);
  // Validate-first guard (NaN-GATE family READ-SIDE idiom — fixpass#395, the
  // #384 poison-leg monster twin, same holder/face/write shape): this leg read
  // the combatSummary entry's currentHp RAW, so a non-finite face
  // ('abc'/NaN/Infinity — deliverable ONLY through the free-write change-data
  // lane; every in-app writer gates the face: canonical-data bake,
  // parseInt-clamped GM commit, mount-merge pass-through) flowed into
  // `Math.max(0, oldHp - damage)` and re-stamped NaN on the SAME entry, echoed
  // to every client by the combatSummary persist lane. Single-operand: the
  // `?? 0` default leg is provably finite (null/undefined coerce to 0 both
  // ways), so non-finite can ONLY be a corrupt entry face. Refuse loudly
  // naming the defect, the holder and the stored face; the leg's own refusal
  // BEFORE the write — ZERO writes (the entry keeps its corrupt byte, never
  // re-stamped NaN; the damage is never silently consumed), no log row, no
  // W13=A row on a corrupt face. The CALLER refuses the lane on null (the
  // entry-admission refusal contract), so EVERY downstream leg stops: no sleep
  // wake, no ward events/record, no death-outcome dispatch, no combatSummary
  // persist (the corrupt face is never re-echoed), no hp_change row, no Armor
  // of Agathys rider. Upstream legs (lastAttack stamp, resistance/absorb/
  // temp-HP lanes) already ran — the poison-twin "caller's legs still run"
  // shape, mirrored. Finite faces (numeric strings included — '30' − 10 = 20
  // before and after) are untouched: this checks finiteness, not typeof.
  if (!Number.isFinite(oldHp)) {
    console.error('[applyDamage] Refusing HP damage — combatSummary currentHp is not a finite number:', creature.name, storedCurrentHp);
    return null;
  }
  let newHp = Math.max(0, oldHp - damageAfterTempHp);
  const actualDamageTaken = oldHp - newHp;
  if (options?.damageSequenceId && _reTriggeredSequenceIds.has(options.damageSequenceId) && newHp <= 0 && oldHp > 0) {
    newHp = 1;
  }
  creature.currentHp = newHp;

  if (creature.wildShapeSource && newHp <= 0 && oldHp > 0) {
    const druidName = creature.wildShapeSource;
    cleanupWildShape(druidName, campaignName);
    setRuntimeValue(druidName, 'currentHitPoints', 0, campaignName);
    setRuntimeValue(druidName, 'deathSaves', [false, false, false], campaignName);
    setRuntimeValue(druidName, 'deathFailures', [false, false, false], campaignName);
  }
  return { oldHp, newHp, actualDamageTaken };
}

// Update lastAttack with actual HP damage dealt (after resistances, feature reduction, ward absorption)
function recordActualDamageInLastAttack(isSecondary, wardDamage, campaignName) {
  const existing = getRuntimeValue('campaign', 'lastAttack') || null;
  if (!existing) return;
  existing.actualDamage = isSecondary ? (existing.actualDamage || 0) + wardDamage : wardDamage;
  setRuntimeValue('campaign', 'lastAttack', existing, campaignName);
}

// Projected Ward: record recent damage on the damaged player so an Abjurer's
// reaction (arcaneWardHandler) can roll back-absorb it. Mirrors the
// bastionOfLawLastAttackDamage record mechanism (campaign lastAttack).
// Exported for the record lane's DIRECT pins (applyDamage.test.js): the leg-(b)
// corrupt face (non-finite actualDamageTaken) is UNREACHABLE end-to-end under
// the current bytes — isUsableRawDamage gates rawDamage finite, applyPlayerHpDamage
// validates oldHp through hpNumber, and the absorb lanes gate NaN with `> 0`
// (#371) — so the choke-point guard below can only be pinned directly.
function recordProjectedWardDamage({ creature, actualDamageTaken, isSecondary, attackerName, damageTypes, campaignName }) {
  const damagedIsWarden = getRuntimeValue(creature.name, 'arcaneWardActive', campaignName);
  if (damagedIsWarden) return;
  // NaN-GATE family WRITER-SIDE guard (fixpass⚠#367-filed remainder — this
  // function is the AUTHOR of the record the arcaneWardHandler #366/#367 reader
  // guards defend against; those stay the choke-point defense regardless of
  // author). Leg (b): the admission gate `actualDamageTaken <= 0` does NOT fire
  // for NaN (`NaN <= 0` is false), so a NaN actualDamageTaken would record
  // `rawDamage: NaN` — benign at the handler seam (NaN is falsy → the no-damage
  // path) but NON-FINITE on disk/store. Validate-first: loud refusal naming the
  // defect, SKIP-RECORD (ZERO writes, no log row — a corrupt admission is not a
  // damage_refused row). Consumer census: the sole reader (arcaneWardHandler.js
  // :152-154) treats a MISSING record as a first-class no-damage path, and
  // useInitiativeEffects.js:98 resets the key unconditionally at combat start —
  // no consumer expects a record to exist, so skipping breaks no contract.
  // Finiteness, not typeof.
  if (!Number.isFinite(actualDamageTaken)) {
    console.error('[applyDamage] Refusing projected-ward record — actualDamageTaken is not a finite number:', creature.name, actualDamageTaken);
    return;
  }
  if (actualDamageTaken <= 0) return;
  const prevRecord = getRuntimeValue(creature.name, 'projectedWardDamage', campaignName);
  const sameSequence = isSecondary && prevRecord && attackerName && prevRecord.attackerName === attackerName;
  const prevRawDamage = sameSequence ? Number(prevRecord.rawDamage || 0) : 0;
  // Leg (a): the same-sequence accumulation propagated a non-finite previous
  // record with NO finiteness check (`actual + Infinity` = Infinity poisons
  // every subsequent accumulation; 'abc'/{} coerce NaN through Number()).
  // SKIP-RECORD on a corrupt prev: the corrupt record STAYS in the store and
  // keeps facing the handler's #366 reader refusal — the writer never repairs
  // it by overwriting. A NaN prev coerces to 0 through the `|| 0` leg (falsy)
  // — finite, rides through, record rewrites finite (per the read). Finite and
  // numeric-string prevs are untouched.
  if (!Number.isFinite(prevRawDamage)) {
    console.error('[applyDamage] Refusing projected-ward accumulation — stored projectedWardDamage.rawDamage is not a finite number:', creature.name, prevRecord.rawDamage);
    return;
  }
  const recordedDamage = actualDamageTaken + prevRawDamage;
  setRuntimeValue(creature.name, 'projectedWardDamage', {
    rawDamage: recordedDamage,
    damageType: damageTypes[0] || null,
    attackerName: attackerName || null,
    timestamp: Date.now(),
  }, campaignName);
}

// Strip one condition key (case-insensitive) from the working list and log the
// removal as its own fact. Writes NOTHING — the caller owns the single merged
// activeConditions (+meta purge) write (#1207, fix#27 §39 canon); logs stay
// per-condition.
function removeConditionFromList({ creature, conditions, conditionKey, displayName, reason, campaignName }) {
  if (!conditions.some(c => String(c).toLowerCase() === conditionKey)) return conditions;
  const filtered = conditions.filter(c => String(c).toLowerCase() !== conditionKey);
  addEntry(campaignName, {
    type: 'condition',
    action: 'removed',
    characterName: creature.name,
    condition: displayName,
    reason,
    timestamp: Date.now(),
  }).catch((e) => { console.error("[applyDamage] Error:", e); });
  return filtered;
}

// Frightened always ends on damage; Charmed ends on damage unless the target is
// dominated (dominated targets get a repeat save instead — see handleDominateRepeatSave).
// fix#27 §39 canon (mirrors useInitiativeEffects.js:178-184 / concentrationService.js:221-227):
// both removals accumulate against the SINGLE snapshot read below and land in ONE
// merged write (filtered activeConditions plus, when present, the activeConditionMeta
// purge for the stripped keys). The old per-condition filter-AND-write pair shared
// that one stale read, so with frightened+charmed coexisting the later charmed-write
// re-added the Frightened the frightened-write had just removed (last-writer-wins
// resurrection, #1207). Per-condition removal LOGS stay separate entries (distinct
// facts); the ARRAY gets one write; zero writes when nothing breaks (#1512 dirty-guard parity).
function removeCombatConditionsOnDamage(creature, domination, isPlayer, campaignName) {
  // SP-069: Hypnotic Pattern ends for an affected creature that takes damage —
  // strip its charmed/incapacitated/speed_zero trio BEFORE the generic reads so
  // the charmed strip below is a no-op on hypno targets (single owner per fact).
  if (!domination) {
    breakHypnoticPatternOnDamage(creature.name, campaignName);
  }
  const conditions = getRuntimeValue(creature.name, 'activeConditions') || [];
  let remaining = removeConditionFromList({ creature, conditions, conditionKey: 'frightened', displayName: 'Frightened', reason: 'took damage', campaignName });
  if (!domination) {
    const reason = isPlayer ? 'took damage (Friends)' : 'took damage (Charm)';
    remaining = removeConditionFromList({ creature, conditions: remaining, conditionKey: 'charmed', displayName: 'Charmed', reason, campaignName });
  }
  if (remaining !== conditions) {
    // A stripped condition never orphans its activeConditionMeta row (bug
    // beguiling-song-own-damage-strips-its-charm data-hygiene leg — mirrors
    // conditionSaveService.js removeCondition + the stripConditionsMerged
    // merged-write idiom in clearExpirationEffects.js): when meta rows for
    // the stripped keys exist, the filtered list AND the purged meta ride
    // ONE setRuntimeObject call (same-endpoint law §5 MA-0809 — two
    // un-awaited per-key POSTs share the full-store replace route and can
    // reorder network-side, resurrecting the purged row). No meta rows →
    // the legacy single-key write stays byte-identical.
    const strippedKeys = conditions
      .filter(c => !remaining.some(r => String(r).toLowerCase() === String(c).toLowerCase()))
      .map(c => String(c).toLowerCase());
    const existingMeta = getRuntimeValue(creature.name, 'activeConditionMeta', campaignName) || {};
    const remainingMeta = { ...existingMeta };
    let metaChanged = false;
    for (const key of strippedKeys) {
      if (remainingMeta[key]) {
        delete remainingMeta[key];
        metaChanged = true;
      }
    }
    if (metaChanged) {
      setRuntimeObject(creature.name, { activeConditions: remaining, activeConditionMeta: remainingMeta }, campaignName);
    } else {
      setRuntimeValue(creature.name, 'activeConditions', remaining, campaignName);
    }
  }
}

// Compelled Duel: the effect ends if the target takes damage from anyone other than the caster
function endDuelIfDamagedByOther(creature, attackerName, campaignName) {
  if (!attackerName || attackerName === creature.name) return;
  const duelEffects = (getRuntimeValue('campaign', 'targetEffects') || []).filter(
    te => te.effect === 'compelled_duel' && te.target === creature.name && te.source !== attackerName
  );
  if (duelEffects.length > 0) {
    endCompelledDuel(duelEffects[0].source, creature.name, campaignName,
      `${attackerName} damaged ${creature.name}, breaking the duel.`);
  }
}

// Clean up Avenging Angel Frightful Aura tracking list when a creature takes damage
function cleanupAvengingAngelAuras(creature, characters, campaignName) {
  for (const char of characters) {
    if (isAvengingAngelActive(char.name, campaignName)) {
      cleanupAuraTargetOnDamage(char.name, creature.name, campaignName).catch(e => {
        console.error('[applyDamage] Avenging Angel aura cleanup failed:', e);
      });
    }
  }
}

// Dispatch order is rule-significant: features intercept drop-to-0 in this exact order,
// each short-circuiting the rest. Relentless Endurance additionally marks the damage
// sequence so follow-up hits in the same sequence don't re-kill.
const ZERO_HP_INTERCEPTORS = [
  { check: checkUndyingSentinel, name: 'Undying Sentinel' },
  { check: checkBoonOfRecoveryLastStand, name: 'Boon of Recovery' },
  { check: checkRelentlessEndurance, name: 'Relentless Endurance' },
  { check: checkRelentlessRage, name: 'Relentless Rage' },
  { check: checkDeathWard, name: 'Death Ward' },
];

function interceptZeroHitPoints({ creature, playerComputed, options, finalDamage, oldHp, newHp, campaignName }) {
  for (const interceptor of ZERO_HP_INTERCEPTORS) {
    const result = interceptor.check(creature, playerComputed, campaignName);
    if (result.intercepted) {
      if (interceptor.name === 'Relentless Endurance' && options?.damageSequenceId) {
        _reTriggeredSequenceIds.add(options.damageSequenceId);
      }
      // Ledger honesty: the HP leg has already stored newHp. Synchronous interceptors
      // (Undying Sentinel, Boon of Recovery, Relentless Endurance, Death Ward) carry
      // their own post-interception newHp and the spread keeps it. Relentless Rage's
      // async contract ({ awaitingSave: true }) has no post-save HP at trigger time,
      // so it falls back to the stored bucket truth — every consumer row (fall_damage,
      // popups, targetCurrentHp feeds) then renders an honest number, never undefined.
      return { newHp, ...result, damageDealt: finalDamage, oldHp, interceptedFeature: interceptor.name };
    }
  }
  return null;
}

// Player concentration: queue a CON save prompt (or log the Relentless Hunter exemption).
// Returns true when the combat summary was marked changed (prompt queued).
function promptPlayerConcentrationSave(creature, characters, attackerName, campaignName) {
  if (hasRelentlessHunterExemption(creature, characters)) {
    logRelentlessHunterMaintained(creature, campaignName);
    return false;
  }
  const promptId = utils.guid();
  sendConcentrationPrompt(campaignName, {
    promptId,
    targetName: creature.name,
    spellName: creature.concentration.spell,
    dc: creature.concentration.dc,
    attackerName,
  });
  return true;
}

// True when the ATTACKER carries a concentration_breaker face (a saveModifiers
// row: condition 'concentration_breaker' + effect 'disadvantage').
function attackerHasConcentrationBreaker(characters, attackerName) {
  // Owner ruling 6.4 (2026-12-21 — #901 residual; close-as-by-design): the
  // falsy-attackerName early return is INTENTIONAL — the honest "nothing to
  // check" face (without an attacker identity there is no one to look a
  // concentration_breaker up for); a loud refusal would fire on legitimate
  // identity-less flows (ambient/hazard damage) = noise without signal. The
  // #901 crash family was fixed at the lane guards — this file deliberately
  // untouched; one identity-less caller reaching here documents itself at its
  // call site (handleNpcSaveDamage.js multi-save second target).
  if (!attackerName) return false;
  const attacker = characters.find(c => c.name === attackerName || c.name.startsWith(attackerName + ' '));
  const attackerModifiers = attacker?.saveModifiers || attacker?.computedStats?.saveModifiers;
  return attackerModifiers?.some(mod =>
    mod.condition === 'concentration_breaker' && mod.effect === 'disadvantage'
  ) ?? false;
}

// #974/F30 (owner ruling 2026-12-21 #969/6.2 follow-on): the concentration-
// advantage census for the NPC damage leg — the trigger-aware home the 2014 War
// Caster face needs. Mirrors #969's collector shape (createConcentrationHandlers
// collectAdvantageSources), extended for the damage trigger this lane HAS by
// construction: BOTH faces collect here, where the trigger-agnostic GM tracker
// lane (#969) stop-collects the 2014 one —
//   • the 2024 UNCONDITIONAL face — target 'concentration_saving_throws' +
//     effect 'advantage' (2024 PHB p.209; 2024/feats.json War Caster), and
//   • the 2014 DAMAGE-SCOPED face — target 'saving_throw' + condition
//     'concentration_spell_damage' + effect 'advantage' + Constitution ability
//     (2014 PHB p.170 "when you take damage"; feats.json War Caster). Its trigger
//     gate is satisfied HERE because this roll only runs when damage landed.
// Reads the HOLDER'S OWN saveModifiers row — the same dual read the attacker-side
// breaker uses (attackerHasConcentrationBreaker). The holder is a non-player
// (players take the prompt lane), so a same-named `characters` lookup would be a
// name-collision artifact, not a producer channel — the holder's own row is the
// one honest channel. CENSUS honesty: the feat producer (rules.js getPlayerStats
// → collectSaveModifiers) is PLAYER-ONLY today — no producer emits these rows
// onto non-player holder rows yet; the lane is trigger-correct for the 2014
// face's home per the ruling, for the day a holder carries the face.
// #1030 (ledger #17, owner ruling 2026-12-21): the census ALSO collects the
// TE-BASED ward source — Holy Aura. BOOK: the ward protects EVERY warded
// creature (edition-wide, not spell-only) — the player concentration lane
// already collects it (concentrationPromptRoll.js via getHolyAuraSaveAdvantage);
// the NPC leg missed the te class, leaving a warded NPC's auto-rolled CON save
// without the advantage its warded player counterpart gets at the prompt.
// Reader shape REUSED, not reinvented: getActiveTargetEffect — the registry
// reader this lane already uses for the MA-0038 breaker te (handleNpcConcentrationBreak) —
// performs the same target+effect match the player-lane reader does; the source
// label mirrors the player lane's literal 'Holy Aura'. Unlike the saveModifiers
// faces this one is LIVE for non-player holders today: applyHolyAura registers
// the holy_aura te for EVERY chosen target, NPC included.
function collectConcentrationAdvantageSources(creature, campaignName) {
  const saveModifiers = creature?.saveModifiers || creature?.computedStats?.saveModifiers;
  const advantageSources = [];
  if (saveModifiers) {
    saveModifiers.forEach(mod => {
      const isUnconditionalFace = mod.target === 'concentration_saving_throws' && mod.effect === 'advantage';
      const isDamageScopedFace = mod.target === 'saving_throw' && mod.condition === 'concentration_spell_damage' &&
        mod.effect === 'advantage' && mod.abilities?.includes('Constitution');
      if (mod.source && (isUnconditionalFace || isDamageScopedFace) && !advantageSources.includes(mod.source)) {
        advantageSources.push(mod.source);
      }
    });
  }
  if (getActiveTargetEffect(campaignName, creature?.name, 'holy_aura') && !advantageSources.includes('Holy Aura')) {
    advantageSources.push('Holy Aura');
  }
  return advantageSources;
}

// #974/F30: census + Restore Balance consult + effective-mode resolution —
// hoisted (§45 complexity cap; the #969 hoist idiom). Mirrors #969's
// resolveEffectiveConcentrationMode seam SHAPE at the call site: the consult
// gates on the EFFECTIVE forced mode — the breaker disadvantage OR a collected
// advantage source (the F30 threading makes both dice-forcing) — so a plain
// concentration save NEVER spends the reaction. Census doctrine (#969, #834
// breaker-over-advantage precedence): an effective disadvantage CANCELS the
// passive advantage sources. All-or-nothing (B4-2): on consumption BOTH the flag
// and the sources clear, and the roll + the log mode resolve from the EFFECTIVE
// flags (a consumed save never rolls/logs 'advantage'/'disadvantage'). The seam
// itself is NOT importable from #969's lane (proven import cycle
// createConcentrationHandlers → concentrationService → … → applyDamage + the
// service→component direction), so this leg mirrors its shape here — the census
// doctrine and the RAW-offset dice (concentrationRules 5th param) are the reused
// derivations; the consult wiring is per-lane by codebase convention
// (concentrationPromptRoll's cancelConcentrationForcedModeIfArmed is the twin).
async function resolveNpcConcentrationEffectiveMode({ creature, hasConcentrationBreaker, combatSummary, campaignName }) {
  const advantageSources = collectConcentrationAdvantageSources(creature, campaignName);
  let effectiveDisadvantage = hasConcentrationBreaker;
  let effectiveSources = advantageSources;
  if (hasConcentrationBreaker || advantageSources.length > 0) {
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, creature.name, 'Concentration', 'save');
    if (cancelledBy) {
      effectiveDisadvantage = false;
      effectiveSources = [];
    }
  }
  const effectiveAdvantage = effectiveSources.length > 0 && !effectiveDisadvantage;
  return { effectiveDisadvantage, effectiveAdvantage };
}

// NPC concentration: auto-roll the CON save inline. Returns true when broken.
async function handleNpcConcentrationBreak(creature, characters, attackerName, combatSummary, campaignName) {
  const saveBonus = creature?.saveBonuses?.['con'] ?? 0;
  const rawActiveBuffs = getRuntimeValue(creature.name, 'activeBuffs');
  const activeBuffs = Array.isArray(rawActiveBuffs) ? rawActiveBuffs : [];
  const dragonConstellationActive = activeBuffs.some(b => b.name === 'Starry Form' && b.constellation === 'Dragon');

  if (hasRelentlessHunterExemption(creature, characters)) {
    logRelentlessHunterMaintained(creature, campaignName);
    return false;
  }

  // MA-0038: static concentration_breaker OR the live te written by a
  // failed-save clause (e.g. Adult Black Dragon Cloud of Insects).
  const teConcentrationDis = getActiveTargetEffect(campaignName, creature.name, 'concentration_disadvantage');
  const hasConcentrationBreaker = attackerHasConcentrationBreaker(characters, attackerName) || !!teConcentrationDis;
  if (teConcentrationDis) {
    addEntry(campaignName, {
      type: 'automation',
      automationType: 'concentration_disadvantage_applied',
      characterName: creature.name,
      sourceName: teConcentrationDis.source,
      abilityName: teConcentrationDis.actionName || 'Concentration Save',
      description: `${creature.name} rolls this Concentration save with Disadvantage (${teConcentrationDis.source}${teConcentrationDis.actionName ? ` — ${teConcentrationDis.actionName}` : ''}).`,
    }).catch((e) => { console.error("[applyDamage:concentration-disadvantage]", e); });
  }
  // #974/F30 (owner ruling 2026-12-21 #969/6.2 follow-on): the advantage census
  // threads HERE — this leg auto-rolls the NPC's CON save BECAUSE damage landed,
  // so the damage trigger is known by construction (the trigger-agnostic GM
  // tracker lane #969 stop-collects the 2014 face; this is its trigger-aware
  // home). The census (collectConcentrationAdvantageSources) + the B4-2 consult
  // and effective-mode resolution (resolveNpcConcentrationEffectiveMode — mirrors
  // #969's resolveEffectiveConcentrationMode seam shape: consult gates on the
  // EFFECTIVE forced mode, consumption clears BOTH the flag and the sources, an
  // effective disadvantage cancels the passive advantage sources) live in the
  // hoisted helpers above. Restore Balance (CLA-295, owner ruling 2026-12-20
  // B4-2): an armed holder within 60 ft who can see the roller still cancels the
  // save's forced mode to a single normal d20 — now on the breaker disadvantage
  // OR a collected advantage source; a plain concentration save NEVER spends the
  // reaction. The Dragon constellation floor is a minimum-roll mechanic, not
  // adv/dis — never consumed. The consume owns the campaign-log row
  // (restoreBalanceState.js addEntry); this lane stamps NO second row.
  const { effectiveDisadvantage, effectiveAdvantage } = await resolveNpcConcentrationEffectiveMode({ creature, hasConcentrationBreaker, combatSummary, campaignName });
  const { success, roll, total, rawRolls } = rollConcentrationSave(saveBonus, creature.concentration.dc, dragonConstellationActive, effectiveDisadvantage, effectiveAdvantage);
  if (!success) {
    const spellName = creature.concentration.spell;
    creature.concentration = null;
    stripSummonedFromCombatSummary(combatSummary, creature.name);
    addEntry(campaignName, {
      type: 'condition',
      action: 'removed',
      characterName: creature.name,
      condition: 'Concentrating on ' + spellName,
      sourceName: 'Concentration broken by damage',
    }).catch((e) => { console.error("[applyDamage] Error:", e); });
    cleanupConcentrationEffects(creature.name, spellName, campaignName);
    return true;
  }
  addEntry(campaignName, {
    type: 'roll',
    characterName: creature.name,
    rollType: 'save',
    name: 'Concentration Save',
    targetName: creature.concentration.spell,
    rolls: rawRolls || [roll],
    mode: effectiveDisadvantage ? 'disadvantage' : effectiveAdvantage ? 'advantage' : 'normal',
    total: total,
    bonus: total - roll,
    saveType: 'CON',
    saveDc: creature.concentration.dc,
    saveResult: 'success',
  }).catch((e) => { console.error("[applyDamage] Error:", e); });
  return false;
}

// Resolve the defender's full resistance/immunity profile: computed stats (players),
// passive passives (CLA-336, read LIVE), the CLA-023 GM-declared magical-weapon
// suppression (5e nonmagical-only halving, attacker-keyed), buff-granted
// resistances, Silence thunder immunity, and aura-granted resistances.
function resolveBaseDefenses(creature, targetName, isPlayer, characters) {
  const playerStats = isPlayer ? characters.find(c => c.name === targetName || c.name.startsWith(targetName + ' ')) : null;
  const playerComputed = playerStats?.computedStats || playerStats;
  const resistances = isPlayer ? (playerComputed?.resistances || []) : (creature.resistances || []);
  const immunities = isPlayer ? (playerComputed?.immunities || []) : (creature.immunities || []);
  return { playerStats, playerComputed, resistances, immunities };
}

async function resolveCreatureDefenses({ creature, targetName, isPlayer, characters, campaignName, attackerName }) {
  const { playerStats, playerComputed, resistances: baseResistances, immunities: baseImmunities } = resolveBaseDefenses(creature, targetName, isPlayer, characters);
  let resistances = baseResistances;
  let immunities = baseImmunities;
  let passiveResistances = [];
  if (isPlayer && playerStats) {
    passiveResistances = getPlayerPassiveResistances(creature, playerComputed, playerStats);
    if (passiveResistances.length > 0) {
      resistances = [...new Set([...resistances, ...passiveResistances])];
    }
    // CLA-023: suppress the 5e nonmagical-only halving for a GM-declared magical
    // weapon attack (5e holders ONLY — the 2024 ungated resistance is never
    // touched). Sits BEFORE the FT-009/CLA-110 chooser folds so those 2024
    // channels merge after the suppression and are structurally protected.
    resistances = suppressDeclaredMagicalWeaponResistances({ resistances, playerStats, playerComputed, attackerName, campaignName });
    // FT-009: fold the Energy Resistances chooser types LIVE into both resistances
    // (halve the incoming damage) and passiveResistances (log the halving) so a
    // mid-session chooser re-pick takes effect without a computedStats recompute.
    const boonEnergyResistances = getBoonEnergyResistances(playerStats, campaignName);
    if (boonEnergyResistances.length > 0) {
      resistances = [...new Set([...resistances, ...boonEnergyResistances])];
      passiveResistances = [...new Set([...passiveResistances, ...boonEnergyResistances])];
    }
    // CLA-110: fold the Elemental Affinity chosen type LIVE into both resistances
    // (halve the incoming damage, floor(raw/2) + resisted:true in the breakdown)
    // and passiveResistances (log the halving) so a mid-session re-pick takes
    // effect WITHOUT a computedStats recompute — the FT-009 lane above, twin.
    // Unlike the FT-009 lane, rulesFactory :179 ALSO merges this key into
    // computedStats.resistances for the sheet, so a mid-session re-pick leaves the
    // OLD type there (CLA-336 staleness). The merge stamps its provenance
    // (_elementalAffinityResistedType): when live-chosen differs from the stamped
    // type, REPLACE the stale slot — Fire→Cold means Fire is full again. The
    // stamped slot is chooser-owned; a rare race/feat overlap of the OLD type is
    // an adjudicated edge the single-slot chooser cannot model.
    const elementalAffinityResistances = getElementalAffinityResistances(playerStats, campaignName);
    if (elementalAffinityResistances.length > 0) {
      const staleType = playerComputed?._elementalAffinityResistedType;
      if (staleType) {
        const lower = String(staleType).toLowerCase();
        resistances = resistances.filter(r => String(r).toLowerCase() !== lower);
      }
      resistances = [...new Set([...resistances, ...elementalAffinityResistances])];
      passiveResistances = [...new Set([...passiveResistances, ...elementalAffinityResistances])];
    }
  }

  const rawBuffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName);
  const activeBuffs = Array.isArray(rawBuffs) ? rawBuffs : [];

  if (isPlayer) {
    resistances = addBuffResistances(resistances, activeBuffs);
    // CLA-113: fold the epitome chosen type LIVE into both resistances (halve the
    // incoming damage, floor(raw/2) + resisted in the breakdown) and
    // passiveResistances (log the halving) — the CLA-110/FT-009 lane twin, but
    // sourced from the activeBuffs read above (already live, no new runtime read).
    const epitomeResistances = getEpitomeResistances(activeBuffs);
    if (epitomeResistances.length > 0) {
      resistances = [...new Set([...resistances, ...epitomeResistances])];
      passiveResistances = [...new Set([...passiveResistances, ...epitomeResistances])];
    }
  } else {
    // MA-0681: NPC monsters fold only their armed elemental_absorption
    // instance-resistance into live resistances (never generic buff resistances).
    resistances = addElementalAbsorptionResistances(resistances, activeBuffs);
  }
  const silenceResult = applySilenceThunderImmunity(creature, activeBuffs, immunities, campaignName);
  immunities = silenceResult.immunities;

  // Aura-granted resistances (e.g., Aura of Warding) — computeAuraComboEffects self-filters
  // to targets that are the source paladin or an ally within Aura of Protection range
  const auraComboEffects = await computeAuraComboEffects({ targetName, characters });
  if (auraComboEffects.resistances.length > 0) {
    resistances = [...new Set([...resistances, ...auraComboEffects.resistances])];
  }

  return { resistances, immunities, passiveResistances, silenceThunderImmunity: silenceResult.silenceThunderImmunity };
}

// Post-computation resistance/immunity logs, in their original evaluation order.
function logResistanceOutcomes({ creature, rawDamage, finalDamage, damageTypes, resistanceDetails, passiveResistances, silenceThunderImmunity, spellOrigin, campaignName }) {
  if (spellOrigin && rawDamage > 0 && resistanceDetails.some(rd => rd.damageType === 'Spell' && rd.status === 'resistant')) {
    logSpellResistance(creature, rawDamage, finalDamage, campaignName);
  }

  if (rawDamage > 0 && finalDamage < rawDamage) {
    logPassiveResistance({ creature, rawDamage, finalDamage, resistanceDetails, passiveResistances, campaignName });
  }

  if (silenceThunderImmunity && rawDamage > 0 && damageTypes.some(dt => String(dt).toLowerCase() === 'thunder')) {
    logSilenceImmunity(creature, rawDamage, campaignName);
  }
}

// Reaction/tracking events fired once damage actually lands (wardDamage > 0):
// warding bond, dominate repeat saves, condition removal, psychic veil, holy aura,
// compelled duel. Dispatch order is rule-significant — do not reorder.
async function handleWardedDamageEvents({ creature, combatSummary, characters, isPlayer, attackerName, wardDamage, campaignName }) {
  applyWardingBond(creature, combatSummary, campaignName, wardDamage);
  let combatSummaryChanged = false;
  // Dominate (Person/Monster/Beast): a dominated target repeats its WIS save
  // on damage instead of the generic unconditional charm-strip.
  const domination = findDomination(creature.name, combatSummary, campaignName);
  if (domination) {
    const summaryChanged = handleDominateRepeatSave({ creature, isPlayer, domination, combatSummary, characters, campaignName, attackerName });
    if (summaryChanged) combatSummaryChanged = true;
  }
  removeCombatConditionsOnDamage(creature, domination, isPlayer, campaignName);
  if (attackerName && attackerName !== creature.name) {
    // S316 — the veil's own ender family (2024 PHB Soulknife 13): dealing
    // damage ends the veil. Keyed on the veil's buff row inside the service;
    // honest end row on a real end (latch-gated idiom — inert without the row).
    endPsychicVeil(attackerName, campaignName, 'target dealt damage to a creature');
  }

  const holyAuraSaveResult = await checkHolyAuraDamage(creature, attackerName, combatSummary, campaignName, wardDamage);

  endDuelIfDamagedByOther(creature, attackerName, campaignName);

  return { combatSummaryChanged, holyAuraSaveResult };
}

// Concentration save is required when the target is concentrating and this hit
// (or the sequence's accumulated total) counts as damage.
function concentrationDamagePending(options, creature, damageTaken) {
  return !options?.skipConcentration && creature.concentration && (damageTaken > 0 || options?.concentrationTotalDamage > 0);
}

// Player drop-to-0 interception + death-save prompt + concentration prompt.
// Returns { interception, combatSummaryChanged } — the interception (when non-null)
// must be returned verbatim from applyDamageToTarget.
function handlePlayerZeroHpAndConcentration({ creature, characters, playerComputed, options, wasAlive, isNowUnconscious, oldHp, newHp, finalDamage, actualDamageTaken, attackerName, campaignName }) {
  if (wasAlive && isNowUnconscious) {
    const interception = interceptZeroHitPoints({ creature, playerComputed, options, finalDamage, oldHp, newHp, campaignName });
    if (interception) {
      return { interception, combatSummaryChanged: false };
    }

    const promptId = utils.guid();
    sendDeathSavePrompt(campaignName, {
      promptId,
      targetName: creature.name,
    });
  }

  let combatSummaryChanged = false;
  if (concentrationDamagePending(options, creature, actualDamageTaken)) {
    if (promptPlayerConcentrationSave(creature, characters, attackerName, campaignName)) {
      combatSummaryChanged = true;
    }
  }
  return { interception: null, combatSummaryChanged };
}

// Feature damage reduction → Arcane Ward → Temp HP absorption, in order.
function absorbThroughFeaturesAndWards({ creature, isPlayer, playerComputed, playerStats, damageTypes, finalDamage, campaignName, attackerName }) {
  let damageReducedByFeature = 0;
  let featureReduction = null;
  if (isPlayer) {
    ({ finalDamage, damageReducedByFeature, featureReduction } = applyFeatureDamageReduction({ creature, playerComputed, playerStats, damageTypes, finalDamage, campaignName, attackerName }));
  }
  // Arcane Ward: absorb damage before it hits HP
  let wardDamage = finalDamage;
  if (isPlayer) {
    wardDamage = absorbIntoArcaneWard(creature, wardDamage, campaignName);
  }
  // Temp HP absorbs damage first for all creatures
  const { damageAfterTempHp, tempHpAbsorb } = absorbWithTempHp(creature, wardDamage, campaignName);
  return { finalDamage, damageReducedByFeature, featureReduction, wardDamage, damageAfterTempHp, tempHpAbsorb };
}

// Post-HP events for damage that landed on the ward: projected-ward record,
// reaction/tracking events, avenging-angel aura cleanup. Dispatch order is rule-significant.
async function emitWardDamageEvents({ creature, combatSummary, characters, isPlayer, attackerName, isSecondary, actualDamageTaken, damageTypes, wardDamage, campaignName }) {
  let combatSummaryChanged = false;
  let holyAuraSaveResult = null;
  // Projected Ward (Abjurer reaction roll-back record)
  if (isPlayer) {
    recordProjectedWardDamage({ creature, actualDamageTaken, isSecondary, attackerName, damageTypes, campaignName });
  }
  if (wardDamage > 0) {
    const wardedEvents = await handleWardedDamageEvents({ creature, combatSummary, characters, isPlayer, attackerName, wardDamage, campaignName });
    if (wardedEvents.combatSummaryChanged) combatSummaryChanged = true;
    holyAuraSaveResult = wardedEvents.holyAuraSaveResult;
  }
  if (wardDamage > 0 && characters?.length) {
    cleanupAvengingAngelAuras(creature, characters, campaignName);
  }
  return { combatSummaryChanged, holyAuraSaveResult };
}

// SP-114: summoned creatures disappear at 0 Hit Points (canonical "disappears
// when it drops to 0 Hit Points"). Mutates combatSummary in place — the
// combatSummaryChanged persist below writes the filtered roster.
function handleSummonVanishAndConcentrationDc({ creature, combatSummary, isPlayer, wasAlive, isNowUnconscious, options, actualDamageTaken, campaignName }) {
  if (!isPlayer && wasAlive && isNowUnconscious && creature.summonedBy && creature.summonSource === 'spell') {
    vanishSummonAtZeroHp(creature, combatSummary, campaignName);
  }
  if (concentrationDamagePending(options, creature, actualDamageTaken)) {
    const dcDamage = options?.concentrationTotalDamage ?? actualDamageTaken;
    creature.concentration.dc = Math.max(10, Math.floor(dcDamage / 2));
  }
}

// Zero-HP/concentration outcomes, player vs NPC. A player interception is
// returned verbatim by applyDamageToTarget; NPC concentration breaks fold
// into combatSummaryChanged (both only ever feed the summary persist).
// ASYNC: the NPC concentration lane consults the armed Restore Balance flag
// (B4-2) at its roll seam — the consume is async, so the await rides this
// outcome resolver up to applyDamageToTarget.
async function resolveTargetDamageOutcome({ creature, combatSummary, characters, isPlayer, playerComputed, options, wasAlive, isNowUnconscious, oldHp, newHp, finalDamage, actualDamageTaken, attackerName, campaignName }) {
  if (isPlayer) {
    return handlePlayerZeroHpAndConcentration({ creature, characters, playerComputed, options, wasAlive, isNowUnconscious, oldHp, newHp, finalDamage, actualDamageTaken, attackerName, campaignName });
  }
  // D16 (owner ruling, test-maintain-bugs.md RUN8): the NPC break gate measures
  // the SAME metric as the player path — actualDamageTaken (HP actually lost),
  // NOT finalDamage (post-resistance, pre-HP). A fully temp-HP-absorbed hit
  // (0 HP lost) does NOT trigger a monster concentration check, consistent
  // with player behavior.
  if (concentrationDamagePending(options, creature, actualDamageTaken)) {
    await handleNpcConcentrationBreak(creature, characters, attackerName, combatSummary, campaignName);
  }
  return { interception: null, combatSummaryChanged: true };
}

// Persist the (possibly mutated) combat summary, broadcast, and log the HP change.
function persistAndLogDamageOutcome({ combatSummary, combatSummaryChanged, existingAttack, creature, oldHp, newHp, suppressHpLog, tempHpAbsorb, attackerName, campaignName }) {
  if (combatSummaryChanged || existingAttack) {
    storage.set('combatSummary', combatSummary, campaignName);
  }
  window.dispatchEvent(new CustomEvent('combat-summary-updated'));
  if (!suppressHpLog) {
    logDamageApplication({ creature, oldHp, newHp, campaignName, tempHpAbsorb, sourceName: attackerName });
  }
}

// CLA-324: spell-origin is knowable from the damage payload (options.isSpellDamage) or
// the campaign lastAttack (spell-save stamps, monster-card save-attack stamps).
function isSpellOriginDamage(options, existingAttack) {
  return options?.isSpellDamage === true || existingAttack?.rollType === 'spell-save' || existingAttack?.isSpellDamage === true;
}

// Stamp campaign lastAttack with this hit and return the pre-hit attack (if any).
function stampLastAttack(hit, campaignName) {
  const existingAttack = getRuntimeValue('campaign', 'lastAttack') || null;
  setRuntimeValue('campaign', 'lastAttack', buildLastAttackUpdate(existingAttack, hit), campaignName);
  return existingAttack;
}

// HP application split: players track damage-taking options distinctly from creatures.
// attackerName feeds the refusal-row copy (a named attacker keeps the damage_refused
// disclosure honest) and the hp_change sourceName stamp (run BT 2026-12-08 backlog, mirrors the
// SP-127 targetName sweep f5559bf97).
function applyTargetHpDamage({ creature, isPlayer, damageAfterTempHp, options, campaignName, rawDamage, finalDamage, attackerName }) {
  if (isPlayer) {
    return applyPlayerHpDamage({ creature, damageAfterTempHp, options, campaignName, rawDamage, finalDamage, attackerName });
  }
  return applyCreatureHpDamage(creature, damageAfterTempHp, options, campaignName);
}

function findPlayerStatsForTarget(characters, targetName) {
  return characters.find(c => c.name === targetName || c.name.startsWith(targetName + ' '));
}

// Damage-lane admission law: NON-NEGATIVE FINITE NUMBERS ONLY (fix#113 upstream
// report; refuse shape mirrors wardingBondService.js:36-43 — loud console.error,
// ZERO write/log/state). Old gate (!isNaN(x) && x != null) admitted (1) negatives —
// live pre-fix capture: rawDamage:-10 RAISED monster HP 30->40 and player store
// 25->35 with hp_change delta:+10 isHealing:false — and (2) numeric strings —
// '5' returned finalDamage:'5' (string) and concatenated into campaign
// lastAttack.actualDamage ('-1057' captured, fix#116 string-dice leak class) —
// plus Infinity (instant-kill captured). Producer census (every applyDamageToTarget
// caller): all dispatch dice-roll totals, Math.floor/Math.max results, Number()-
// coerced HP or literals — NO legitimate numeric-string wire format at this seam,
// so strings REFUSE, never coerce-fold (coercion hides producer bugs, fix#113
// garbage-boundary verdict). Negatives are upstream errors or damage-reduction
// reroll deltas mis-routed into the damage lane (fix#1536: heals live in the
// healing lane) — reported to their owners: empoweredSpellService.js:117/:158-159
// and CharSheet.handlers.js:207-210 (Puncture), both guarded only `!== 0`.
// Zero and -0 stay admitted verbatim (MA-1400 zero-damage clause riders:
// MonsterCardModal.jsx:1163; downstream :900/:1043/>0 gates no-op them).
function isUsableRawDamage(rawDamage) {
  if (typeof rawDamage !== 'number' || !Number.isFinite(rawDamage)) {
    console.error(`[applyDamage] Invalid rawDamage (${String(rawDamage)}:${typeof rawDamage}): damage lane admits finite numbers only — no HP write, no log.`);
    return false;
  }
  if (rawDamage < 0) {
    console.error(`[applyDamage] Invalid rawDamage (${rawDamage}): negative damage is not damage (RAW: damage >= 0; heals live in the healing lane) — no HP write, no log.`);
    return false;
  }
  return true;
}

// MA-0681: Elemental Absorption one-shot consume. Fires only when this
// apply's resistance came from an armed elemental_absorption buff whose
// resistanceTypes cover one of the incoming damage types. Strips the buff so
// the resistance covers THAT instance only, then logs the raw→halved detail
// plus the current THP (granted at press). Zero writes when no buff stands.
// The halving is proven two ways (W8(a) owner ruling 2026-12-18): the ATTACK
// lane shows it as this apply's own 'resistant' detail; the SAVE-lane convention
// pre-applies the halving upstream (locally pre-reduced + ignoreResistance:true),
// so the engine's details carry none — the lane's preResistanceRawDamage marker
// (the instance value BEFORE its pre-reduction) says the halving already
// happened. An immune instance is immunity, not absorption: the stamp stays armed.
async function consumeElementalAbsorptionOnApply({ creature, rawDamage, finalDamage, damageTypes, resistanceDetails, campaignName, preResistanceRawDamage = null }) {
  const rawBuffs = getRuntimeValue(creature.name, 'activeBuffs', campaignName);
  const activeBuffs = Array.isArray(rawBuffs) ? rawBuffs : [];
  const buff = activeBuffs.find(b => b && b.effect === 'elemental_absorption' && Array.isArray(b.resistanceTypes));
  if (!buff) return;
  const lowerTypes = damageTypes.map(t => String(t).toLowerCase());
  const matched = buff.resistanceTypes.find(rt => lowerTypes.includes(String(rt).toLowerCase()));
  if (!matched) return;
  const details = resistanceDetails || [];
  const matchesType = (rd) => String(rd.damageType).toLowerCase() === String(matched).toLowerCase();
  const resistedHere = details.some(rd => rd.status === 'resistant' && matchesType(rd));
  const immuneHere = details.some(rd => rd.status === 'immune' && matchesType(rd));
  const preReducedByLane = preResistanceRawDamage != null && !immuneHere;
  if (!resistedHere && !preReducedByLane) return;
  setRuntimeValue(creature.name, 'activeBuffs', activeBuffs.filter(b => !(b && b.effect === 'elemental_absorption')), campaignName);
  const tempHp = Number(getRuntimeValue(creature.name, 'tempHp', campaignName) || 0);
  // The log's raw number is the value the halving acted ON: the attack lane's
  // engine-side raw, or the save lane's marker — the engine only ever sees the
  // already-halved input there (rawDamage === finalDamage), so claiming the
  // engine-side raw would print "X halved to X".
  const absorbedFrom = preResistanceRawDamage != null ? preResistanceRawDamage : rawDamage;
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'elemental_absorption_applied',
    characterName: creature.name,
    name: 'Elemental Absorption',
    description: `${creature.name} absorbs this instance of ${matched} damage — ${absorbedFrom} halved to ${finalDamage}; ${tempHp} Temporary Hit Points standing.`,
    damageTypes,
    rawDamage: absorbedFrom,
    appliedDamage: finalDamage,
    tempHp,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MA-0681 Elemental Absorption] consume log failed:', e); });
}

// Return-payload builder for applyDamageToTarget — extracted BEHAVIOR-PRESERVING
// as the fixpass#395 complexity-ratchet offset: the monster-leg corrupt-face
// refusal added an admission branch to applyDamageToTarget, which sits AT the
// 15 ceiling; the `featureReduction || null` leg moved here (same file, same
// output — the #376 gateBrewPoisonGold / #394 buildHealFormula precedent).
function buildDamageResult({ finalDamage, oldHp, newHp, rawDamage, damageReducedByFeature, featureReduction, typeDetails, holyAuraSaveResult, tempHpAbsorb }) {
  return {
    finalDamage,
    oldHp,
    newHp,
    damageReduced: finalDamage < rawDamage,
    damageReducedByFeature,
    featureReduction: featureReduction || null,
    resistanceDetails: typeDetails,
    holyAuraSaveResult,
    tempHpAbsorb,
  };
}

export async function applyDamageToTarget(combatSummary, targetName, rawDamage, damageTypes, { campaignName, characters, ignoreResistance = false, attackerName = null, suppressHpLog = false, preResistanceRawDamage, ...options } = {}) {
  if (!combatSummary) return null;
  if (!isUsableRawDamage(rawDamage)) return null;
  const creature = combatSummary.creatures.find(c => c.name === targetName);
  if (!creature) return null;

  const existingAttack = stampLastAttack({ attackerName, targetName, rawDamage, damageTypes, trigger: options.trigger }, campaignName);
  const isSecondary = existingAttack?.primaryDamage != null;

  const isPlayer = creature.type === 'player';
  const playerStats = isPlayer ? findPlayerStatsForTarget(characters, targetName) : null;
  const playerComputed = getComputedStats(playerStats);

  const defenses = await resolveCreatureDefenses({ creature, targetName, isPlayer, characters, campaignName, attackerName });
  if (!Array.isArray(damageTypes)) { throw new Error('damageTypes must be an array'); }
  const spellOrigin = isSpellOriginDamage(options, existingAttack);
  const resResult = computeDamageAfterResistancesWithDetails({ rawDamage, damageTypes, resistances: defenses.resistances, immunities: defenses.immunities, ignoreResistance, spellOrigin });

  logResistanceOutcomes({ creature, rawDamage, finalDamage: resResult.finalDamage, damageTypes, resistanceDetails: resResult.typeDetails, passiveResistances: defenses.passiveResistances, silenceThunderImmunity: defenses.silenceThunderImmunity, spellOrigin, campaignName });

  // MA-0681: Elemental Cultist Elemental Absorption — when the resistance
  // that halved THIS instance came from an armed elemental_absorption buff
  // (press-at-pending-hit), log the raw→halved instance detail and consume
  // the one-shot stamp so a later hit never re-halves (parry_consumed
  // MA-0341 one-shot lineage). Zero-effect when no matching armed buff.
  // W8(a) ruling: the save-lane convention rides preResistanceRawDamage (the
  // instance value before the lane's own pre-reduction) so the consumer sees
  // and consumes on save damage too — the engine never re-halves there.
  await consumeElementalAbsorptionOnApply({ creature, rawDamage, finalDamage: resResult.finalDamage, damageTypes, resistanceDetails: resResult.typeDetails, campaignName, preResistanceRawDamage });

  const absorbed = absorbThroughFeaturesAndWards({ creature, isPlayer, playerComputed, playerStats, damageTypes, finalDamage: resResult.finalDamage, campaignName, attackerName });
  const { finalDamage, damageReducedByFeature, featureReduction, wardDamage, damageAfterTempHp, tempHpAbsorb } = absorbed;

  await revertPolymorphIfBufferDepleted(creature, campaignName);

  const hpDamage = applyTargetHpDamage({ creature, isPlayer, damageAfterTempHp, options, campaignName, rawDamage, finalDamage, attackerName });
  // Monster-leg corrupt-face refusal (fixpass#395): the HP leg's own null refusal
  // stops the lane here — every downstream leg (sleep wake, ward events/record,
  // death-outcome dispatch, combatSummary persist, hp_change row, Armor of
  // Agathys rider) is skipped; the entry keeps its corrupt byte and the damage
  // is never applied. Same null contract as the entry-admission refusals above.
  if (!hpDamage) return null;
  const { oldHp, newHp, actualDamageTaken } = hpDamage;

  // SP-107: Sleep ends on a target that takes damage (staged Incapacitated or Unconscious).
  if (actualDamageTaken > 0) {
    wakeSleepOnDamage(campaignName, creature.name, actualDamageTaken);
    // S302: the hidden-state reveal seam — taking damage ENDS the target's
    // hidden state (the Hide popup's promise; the dispatch-mandated damage
    // terminator). Inert (zero writes, zero logs) when no hidden state.
    revealHiddenOnDamageTaken(campaignName, creature.name, actualDamageTaken);
  }

  recordActualDamageInLastAttack(isSecondary, wardDamage, campaignName);

  const wardEvents = await emitWardDamageEvents({ creature, combatSummary, characters, isPlayer, attackerName, isSecondary, actualDamageTaken, damageTypes, wardDamage, campaignName });
  let combatSummaryChanged = wardEvents.combatSummaryChanged;

  const wasAlive = oldHp > 0;
  const isNowUnconscious = newHp <= 0;

  handleSummonVanishAndConcentrationDc({ creature, combatSummary, isPlayer, wasAlive, isNowUnconscious, options, actualDamageTaken, campaignName });

  await checkDarkOnesBlessing({ characters, creature, finalDamage, wasAlive, isNowUnconscious, campaignName, attackerName });

  const outcome = await resolveTargetDamageOutcome({ creature, combatSummary, characters, isPlayer, playerComputed, options, wasAlive, isNowUnconscious, oldHp, newHp, finalDamage, actualDamageTaken, attackerName, campaignName });
  if (outcome.interception) {
    return outcome.interception;
  }
  if (outcome.combatSummaryChanged) {
    combatSummaryChanged = true;
  }

  persistAndLogDamageOutcome({ combatSummary, combatSummaryChanged, existingAttack, creature, oldHp, newHp, suppressHpLog, tempHpAbsorb, attackerName, campaignName });

  // LANE GZ: Armor of Agathys reactive Cold rider (melee attack hit against
  // the holder — fires even when this instance's damage was fully absorbed,
  // the RAW is the attack ROLL hitting) followed by the temp-HP-gone early
  // ender, both AFTER the outer lastAttack/HP bookkeeping (rider recursion
  // is self-limiting: the inner frame's existingAttack identity can never
  // satisfy the holder's hit gate — see the handler doc).
  await armorOfAgathysOnDamageApplied({ creature, attackerName, existingAttack, combatSummary, characters, applyDamage: applyDamageToTarget, campaignName });

  return buildDamageResult({ finalDamage, oldHp, newHp, rawDamage, damageReducedByFeature, featureReduction, typeDetails: resResult.typeDetails, holyAuraSaveResult: wardEvents.holyAuraSaveResult, tempHpAbsorb });
}

// Identifies a Dominate (Person/Monster/Beast) target: Charmed condition + a caster
// concentrating on a Dominate spell whose pendingExpirations carry a 'dominated'
// marker for this target. 'dominated' expirations are written ONLY by dominateHandler,
// so this gates the repeat-save behavior to domination — not every charm.
export function findDomination(targetName, combatSummary, campaignName) {
  const rawConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
  const conditions = Array.isArray(rawConditions) ? rawConditions : [];
  if (!conditions.some(c => String(c).toLowerCase() === 'charmed')) return null;
  for (const caster of combatSummary?.creatures || []) {
    const spell = String(caster.concentration?.spell || '').trim();
    if (!/^dominate (person|monster|beast)$/i.test(spell)) continue;
    const expirations = getRuntimeValue(caster.name, 'pendingExpirations', campaignName) || [];
    if (!Array.isArray(expirations)) continue;
    const dominated = expirations.some(e => e.target === targetName && Array.isArray(e.effects) && e.effects.some(ef => ef.type === 'dominated'));
    if (dominated) return { casterName: caster.name, spellName: spell };
  }
  return null;
}

function resolveDominateSaveDc(domination, characters, combatSummary) {
  const casterChar = (characters || []).find(c => c && (c.name === domination.casterName || c.name.startsWith(domination.casterName + ' ')));
  const computed = casterChar?.computedStats || casterChar;
  const saveDc = computed?.spellAbilities?.saveDc;
  if (saveDc != null) return saveDc;
  const casterCreature = combatSummary?.creatures?.find(c => c.name === domination.casterName);
  if (casterCreature?.concentration?.dc != null) return casterCreature.concentration.dc;
  console.error(`[applyDamage] No save DC available for ${domination.spellName} repeat save by ${domination.casterName}`);
  return null;
}

// Repeat WIS save when a dominated target takes damage — mirrors the established
// damage-triggered concentration-save round trip: NPCs AUTO-ROLL inline
// (concentration NPC branch), PCs get a queued save prompt via createSaveListener
// (the same subsystem dominateHandler uses on the initial cast) resolved via 'save-result'.
// On success: Charmed + dominated expiration removed, caster concentration cleared, spell ends.
// On failure: Charmed retained, spell continues.
function handleDominateRepeatSave({ creature, isPlayer, domination, combatSummary, characters, campaignName, attackerName }) {
  const { casterName, spellName } = domination;
  const saveDc = resolveDominateSaveDc(domination, characters, combatSummary);
  if (saveDc == null) return false;
  const damageWord = attackerName && attackerName !== creature.name ? ` from ${attackerName}` : '';

  const endDomination = (detail) => {
    const casterCreature = combatSummary.creatures.find(c => c.name === casterName);
    if (casterCreature && casterCreature.concentration) casterCreature.concentration = null;
    cleanupConcentrationEffects(casterName, spellName, campaignName);
    const stored = getRuntimeValue(creature.name, 'activeConditions', campaignName) || [];
    const conditions = Array.isArray(stored) ? stored : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'charmed');
    if (filtered.length !== conditions.length) {
      setRuntimeValue(creature.name, 'activeConditions', filtered, campaignName);
    }
    addEntry(campaignName, {
      type: 'roll',
      characterName: creature.name,
      rollType: 'save',
      name: `${spellName} Repeat Save`,
      rolls: detail.rawRolls || [detail.roll],
      total: detail.total,
      bonus: detail.saveBonus ?? detail.bonus ?? 0,
      saveType: 'WIS',
      saveDc,
      saveResult: 'success',
    }).catch((e) => { console.error('[applyDamage] Error:', e); });
    addEntry(campaignName, {
      type: 'condition',
      action: 'removed',
      characterName: creature.name,
      condition: 'Charmed',
      reason: `${spellName} — spell ends on successful save against damage`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[applyDamage] Error:', e); });
    storage.set('combatSummary', combatSummary, campaignName);
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
  };

  const resistDomination = (detail) => {
    addEntry(campaignName, {
      type: 'roll',
      characterName: creature.name,
      rollType: 'save',
      name: `${spellName} Repeat Save`,
      rolls: detail.rawRolls || [detail.roll],
      total: detail.total,
      bonus: detail.saveBonus ?? detail.bonus ?? 0,
      saveType: 'WIS',
      saveDc,
      saveResult: 'failure',
    }).catch((e) => { console.error('[applyDamage] Error:', e); });
    addEntry(campaignName, {
      type: 'ability_use',
      characterName: creature.name,
      abilityName: spellName,
      description: `${creature.name} failed the repeat WIS save (DC ${saveDc}) after taking damage${damageWord} — remains Charmed (dominated by ${casterName}).`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[applyDamage] Error:', e); });
  };

  if (isPlayer) {
    const { promise } = createSaveListener(campaignName, {
      targetName: creature.name,
      attackerName: casterName,
      saveType: 'WIS',
      saveDc,
      dcSuccess: 'none',
      condition: 'charmed',
      sourceName: casterName,
    });
    promise.then((detail) => {
      if (detail.success) {
        endDomination(detail);
      } else {
        resistDomination(detail);
      }
    });
    return false;
  }

  const saveResult = rollSaveForCreature(creature, 'wis', saveDc);
  if (saveResult.success) {
    endDomination(saveResult);
    return true;
  }
  resistDomination(saveResult);
  return false;
}

// Damage-lane threshold crossings ONLY (#1207): the 'recovering' arm
// (wasBloodied && !isBloodied && newHp > 0) demanded newHp > floor(maxHp/2) >= oldHp,
// i.e. HP RISING mid-damage — structurally unreachable at this helper's single caller
// chain (applyDamageToTarget :1082 -> persistAndLogDamageOutcome -> logDamageApplication):
// isUsableRawDamage (:980, fix#113) admits rawDamage >= 0 only, every resistance/
// reduction/absorb step clamps nonneg (:403/:423/:434), and newHp = max(0, oldHp - d)
// (:473/:491) never rises except (a) negative-oldHp floor to 0, killed by the arm's
// own newHp > 0 guard, and (b) the RE-sequence clamp to 1 (:476/:493), which needs
// wasBloodied oldHp <= floor(maxHp/2) < 1 — contradicting oldHp > 0. Recovery stamps
// are healing-lane vocabulary (LogHpHealingEntry.jsx); no heal producer reaches here.
function resolveHpThreshold(oldHp, newHp, maxHp) {
  const isDead = newHp <= 0;
  const wasDead = oldHp <= 0;
  const wasBloodied = oldHp > 0 && oldHp <= Math.floor(maxHp / 2);
  const isBloodied = newHp > 0 && newHp <= Math.floor(maxHp / 2);
  if (!wasDead && isDead) return 'dead';
  if (!wasBloodied && isBloodied) return 'bloodied';
  return null;
}

// Temp-HP absorb disclosure (2026-11-30 backlog): `delta` stays the honest real-HP
// movement; when temporary HP ate part of the hit the row carries
// tempHpAbsorbed/tempHpBefore/tempHpAfter so every reader (describeHpChange audit
// text, HpChangeEntry face, chronicle) discloses the absorb instead of either
// silence (full absorb) or damage copy against untouched HP.
// Run BT 2026-12-08 backlog: a known attacker stamps `sourceName` so the Log
// line reads 'X takes 14 damage from Goblin' and narration speaks the same —
// mirror of the SP-127 targetName sweep (f5559bf97). Truly source-less lanes
// (GM overrides, ticks) OMIT the field — never null/'' noise.
function logDamageApplication({ creature, oldHp, newHp, campaignName, tempHpAbsorb, sourceName }) {
  const maxHp = creature.type === 'player'
    ? (getRuntimeValue(creature.name, 'hitPoints') ?? newHp)
    : creature.maxHp;
  const delta = newHp - oldHp;
  const isDead = newHp <= 0;

  if (delta === 0 && !tempHpAbsorb) return;

  const threshold = resolveHpThreshold(oldHp, newHp, maxHp);

  const entry = {
    type: 'hp_change',
    targetName: creature.name,
    delta,
    currentHp: newHp,
    maxHp,
    isHealing: false,
    isUnconscious: isDead,
   };
  if (threshold) entry.threshold = threshold;
  if (sourceName) entry.sourceName = sourceName;
  if (tempHpAbsorb) {
    entry.tempHpAbsorbed = tempHpAbsorb.absorbed;
    entry.tempHpBefore = tempHpAbsorb.before;
    entry.tempHpAfter = tempHpAbsorb.after;
  }
  // Players at 0 HP are DYING, not dead (5e) — the audio lane needs the
  // player/monster distinction to voice 'player-down' vs 'monster-death'.
  if (creature.type === 'player') entry.isPlayer = true;

  if (creature.type === 'player') {
    setRuntimeValue(creature.name, 'currentHitPoints', newHp, campaignName);
    if (oldHp > 0 && isDead) {
      setRuntimeValue(creature.name, 'deathSaves', [false, false, false], campaignName);
      setRuntimeValue(creature.name, 'deathFailures', [false, false, false], campaignName);
    }
  }

  addEntry(campaignName, entry);
}
