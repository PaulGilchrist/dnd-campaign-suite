import { getCombatSummary } from '../../services/encounters/combatData.js';
import { getMonsterData } from '../../services/npcs/monsterUtils.js';
import { getRuntimeValue } from '../runtime/useRuntimeState.js';
import { isStable } from '../../services/combat/conditions/deathSaveRules.js';
import { isCreaturePresent } from '../../services/combat/creaturePresence.js';
import { isCreatureDead } from '../../services/shared/hpModifier.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

export function getCsAndTargets(campaignName, opts = {}) {
  const { excludeCaster = false, includeCaster = false, casterName = '' } = opts;
  const cs = getCombatSummary(campaignName);
  if (!cs?.creatures) {
    console.error(`Creature targets empty for unknown: cs=${cs ? 'exists' : 'null'}, characters.length=undefined`);
    return { cs, creatureTargets: [] };
  }
  // Split-party law: away PCs hold no slot and are not valid targets.
  let creatureTargets = cs.creatures.filter(isCreaturePresent).map(c => c.name);
  if (excludeCaster) {
    creatureTargets = creatureTargets.filter(n => n !== casterName);
  }
  if (includeCaster && !creatureTargets.includes(casterName)) {
    creatureTargets.unshift(casterName);
  }
  return { cs, creatureTargets };
}

// SP-110: canonical Spare-the-Dying target — a living creature at 0 HP that is
// not yet Stable. PCs read the runtime store (combatSummary player entries are
// 1/1 placeholders); monsters carry real HP on their combatSummary currentHp only,
// and per the canonical isCreatureDead model a monster at 0 HP is DEAD — so only
// a dying-modelled monster (deathSaves array on its cs entry) can qualify.
// Undead and constructs are excluded (5e spell text, retained app behavior).
export function isSpareTheDyingTarget(cs, creatureName) {
  const creature = cs?.creatures?.find(c => c.name === creatureName);
  if (!creature) return false;
  const monsterType = String(creature.monsterType || '').toLowerCase();
  if (monsterType.includes('undead') || monsterType.includes('construct')) return false;
  if (creature.type === 'player') {
    const hp = getRuntimeValue(creatureName, 'currentHitPoints');
    if (hp == null || Number(hp) !== 0) return false;
    if (getRuntimeValue(creatureName, 'isDead')) return false;
    const saves = getRuntimeValue(creatureName, 'deathSaves');
    return !(Array.isArray(saves) && isStable(saves));
  }
  if (Number(creature.currentHp) !== 0) return false;
  return Array.isArray(creature.deathSaves) && !isStable(creature.deathSaves);
}

export function extractMaxTargets(spell) {
  const upcastAtSlotLevel = spell.upcast_at_slot_level;
  if (!upcastAtSlotLevel || typeof upcastAtSlotLevel !== 'object') return null;
  const effectiveSlotLevel = spell.upcastLevel || spell.level;
  const value = upcastAtSlotLevel[String(effectiveSlotLevel)];
  if (value && typeof value === 'string') {
    const match = value.match(/(\d+)\s+targets?/i);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

export async function resolveHumanoids(campaignName, casterName) {
  const cs = getCombatSummary(campaignName);
  const nonCasterCreatures = cs?.creatures?.filter(c => c.name !== casterName) || [];
  const targets = [];
  for (const creature of nonCasterCreatures) {
    if (creature.type === 'player') {
      targets.push(creature.name);
    } else {
      try {
        const monsterData = await getMonsterData(creature.name, null);
        if (monsterData?.type && monsterData.type.toLowerCase() === 'humanoid') {
          targets.push(creature.name);
        }
      } catch { /* default to excluding */ }
    }
  }
  return targets;
}

export async function resolveBeasts(campaignName) {
  const cs = getCombatSummary(campaignName);
  const beastTargets = [];
  for (const creature of cs?.creatures || []) {
    if (creature.type === 'player') continue;
    // Death gate (SP-100 idiom, gateRevivify sibling): per the canonical
    // isCreatureDead model a monster at 0 HP is DEAD — a corpse is not a
    // living Beast, so it never reaches the Animal Friendship picker.
    if (isCreatureDead(cs, creature.name)) continue;
    try {
      const monsterData = await getMonsterData(creature.name, null);
      if (monsterData?.type && monsterData.type.toLowerCase() === 'beast') {
        beastTargets.push(creature.name);
      }
    } catch { /* Not a known monster, skip */ }
  }
  return beastTargets;
}

export function makePending(type, spell, extra = {}) {
  // Charter Class A (B5-13 no-fallback law — #1080 slot-level family): the
  // retired `|| 0` tail launders a corrupt spell row (no level) into a level-0
  // pending — every gated chooser then pays/refunds/logs at the fabricated
  // cantrip level (the confirm lane's prepareSpellCast cantrip branch skips
  // slot payment AND concentration). Validate-first (== null — a legal level 0,
  // i.e. a cantrip, flows through), loud console.error naming the defect + the
  // corrupt row, honest refusal (throw — factory convention, the
  // postCastRiderService.js getSculptSpellsFeatures twin; every gate caller
  // sits BEFORE its cfSetPending write, so a corrupt row arms NO pending and
  // writes nothing).
  if (spell.level == null) {
    console.error(`[spellGateHelpers] makePending: refusing to arm "${type}" — spell.level is missing; corrupt spell row ${JSON.stringify(spell)} (developer/data issue — console-only per family law). No pending, no write.`);
    throw new Error('spell.level is required to arm a gated chooser pending');
  }
  return {
    spell,
    spellName: spell.name,
    spellLevel: spell.level,
    castingTime: spell.casting_time,
    ...extra,
  };
}
