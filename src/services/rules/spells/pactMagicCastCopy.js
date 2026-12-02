// Improvement 2026-11-30 run C — Pact Magic effective-cast copy for the
// spell-detail popup. A warlock's slots are all the same (high) level, so a
// ladder spell (e.g. Armor of Agathys) ALWAYS resolves at that level — the
// popup's base-level description block undersold the payoff while the cast
// landed honestly (slot level 5, 25 temp HP). This module derives the notice
// line from the spell row's own slot ladder, mirroring the
// armorOfAgathysHandler.resolveAgathysAmount highest-below fallback.
//
// Shared copy lives HERE, not exported from the component file
// (react-refresh/only-export-components lint law — playbook §1).

// BY-name spell templates — the same by-name dispatch the GZ cast lane uses
// (triggerSpellsGz.js `spell.name.toLowerCase() === 'armor of agathys'`).
const EFFECTIVE_CAST_TEMPLATES = {
  'armor of agathys': ({ level, amount, damageType }) =>
    `Cast at slot level ${level}: you gain ${amount} temporary hit points and creatures that hit you with a melee attack take ${amount} ${damageType} damage.`,
};

function firstSlotLadder(spell) {
  const ladders = [
    spell?.damage?.damage_at_slot_level,
    spell?.heal_at_slot_level,
    spell?.upcast_at_slot_level,
  ];
  return ladders.find(l => l && typeof l === 'object' && Object.keys(l).length > 0) || null;
}

// Ladder read with the house highest-below fallback (resolveHealExpression /
// resolveAgathysAmount twin): flat '5'/'25' or dice-string authoring both pass
// through verbatim — never a fabricated value.
function resolveLadderValue(ladder, level) {
  const levels = Object.keys(ladder).map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
  const atOrBelow = levels.filter(l => l <= level);
  const raw = ladder[String(level)] ?? ladder[level]
    ?? (atOrBelow.length ? ladder[atOrBelow[atOrBelow.length - 1]] : null);
  return raw == null ? null : raw;
}

/**
 * Notice line for a NO-CHOICE Pact Magic caster (warlock) whose effective
 * cast level is above the spell's base level. Returns null when there is
 * nothing to disclose: not escalated, no slot ladder (non-ladder spells
 * resolve at their base level even when paid from a higher slot — the
 * SpellDetailPopup.warlockSlots lane), or an unresolvable ladder rung (LOUD,
 * MA-1215 never fabricate).
 */
export function getPactMagicEffectiveCastCopy(spell, effectiveLevel) {
  const level = Number(effectiveLevel);
  if (!spell || spell.level === 0 || !Number.isFinite(level) || !(level > (spell.level || 0))) return null;
  const ladder = firstSlotLadder(spell);
  if (!ladder) return null;
  const amount = resolveLadderValue(ladder, level);
  if (amount == null) {
    console.error('[pactMagicCastCopy] Slot ladder has no value at the effective cast level', {
      spellName: spell.name,
      effectiveLevel: level,
    });
    return null;
  }
  const baseAmount = resolveLadderValue(ladder, spell.level);
  const damageType = spell.damage?.damage_type;
  const template = EFFECTIVE_CAST_TEMPLATES[(spell.name || '').toLowerCase()];
  if (template && Number.isFinite(Number(amount)) && damageType) {
    return template({ spell, level, amount: Number(amount), damageType });
  }
  // Equal-rung ladders escalate nothing (2024 Hex: 1d6 at every slot level —
  // its real upcast is a concentration-duration change in higher_level prose,
  // not the ladder), so there is nothing to disclose, same as the equal-level
  // gate above. Dice strings compare verbatim — the module never coerces.
  if (String(amount) === String(baseAmount)) return null;
  return baseAmount == null
    ? `Cast at slot level ${level}: ${amount} at that level.`
    : `Cast at slot level ${level}: ${amount} instead of the base level-${spell.level} ${baseAmount}.`;
}
