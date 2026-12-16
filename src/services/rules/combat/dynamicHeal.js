// fixpass#300 (#22 warMagic trio — owner ruling (A) MODEL THE DYNAMIC HEAL,
// SESSION 10 2026-12-15): the DYNAMIC spell-heal capability — the ONE
// dedicated dispatch. Vampiric Touch's heal_at_slot_level token 'half_damage'
// (2024/spells.json VT row — "you regain Hit Points equal to half the amount
// of Necrotic damage dealt") is NOT a dice expression: resolveHealExpression
// returns it verbatim and rollExpression cannot parse it (parseExpression
// matches dice shapes only), so the heal was silently dropped in EVERY lane.
// This module resolves the token and applies the heal AFTER the spell's damage
// has landed: the caster regains floor(finalDamage / 2).
//
// Contract law:
// - 'half_damage' is the ONLY token value this capability implements. Any
//   other authored heal token ('max', dice ladders, 'N short rest dice', '1')
//   belongs to its own lane and is NEVER given invented semantics here; a
//   truthy out-of-contract token reaches the console LOUDLY (no-fallback).
// - No-fallback: a non-finite finalDamage at dispatch refuses LOUDLY
//   (console.error + no write) — never fabricate 0 or a guessed heal amount.
// - The heal rides the canonical applyHealingToTarget chokepoint (MA-0016
//   no_healing + dead-target seam + max-HP clamp + Infernal Wound close),
//   then one hp_change row — the fleet heal idiom (warMagicSpellHandler's
//   static heal lane is the byte-shape twin).
// - Registry-first: healing is not a condition — no targetEffect key exists
//   or is needed (targetEffectDefinitions.js carries only the no_healing
//   block te the chokepoint already honours).

import { applyHealingToTarget } from './applyHealing.js';
import { addEntry } from '../../ui/logService.js';

export const DYNAMIC_HEAL_HALF_DAMAGE = 'half_damage';

/**
 * Resolve the row's dynamic-heal token at the cast slot level.
 * Fleet slot-ladder law (twin of the spellCastService execution lane's
 * resolveHealExpression ladder): the exact tier at the slot level wins, else
 * the highest tier at or below it.
 * @param {Object} spell - The spell row carrying (optionally) heal_at_slot_level
 * @param {number} slotLevel - The cast slot level (metaCtx.slotLevel || spell.level)
 * @returns {string|null} The authored token, or null when the row carries no
 *   usable heal ladder (non-object or empty).
 */
export function resolveDynamicHealToken(spell, slotLevel) {
    const ladder = spell?.heal_at_slot_level;
    if (!ladder || typeof ladder !== 'object') return null;
    const exact = ladder[String(slotLevel)];
    if (exact != null) return exact;
    const levels = Object.keys(ladder).map(Number).sort((a, b) => a - b);
    const highestBelow = levels.filter(l => l <= slotLevel).pop();
    return highestBelow != null ? ladder[String(highestBelow)] : null;
}

/**
 * Pure resolver: heal token + finalDamage → heal amount.
 * @param {string|null} token - The row's authored heal token at the cast level
 * @param {number} finalDamage - The damage that actually landed (post-resistance)
 * @returns {number|null} null = the capability does not fire (no token; an
 *   out-of-contract token refused loudly; a non-finite finalDamage refused
 *   loudly). A number = floor(finalDamage / 2) — 0 when the damage floor is 0.
 */
export function resolveDynamicHealAmount(token, finalDamage) {
    if (!token) return null;
    if (token !== DYNAMIC_HEAL_HALF_DAMAGE) {
        console.error(`[dynamicHeal] heal token "${token}" is out of the dynamic-heal contract (only '${DYNAMIC_HEAL_HALF_DAMAGE}' is implemented) — no heal semantics invented.`);
        return null;
    }
    if (!Number.isFinite(finalDamage)) {
        console.error(`[dynamicHeal] ${DYNAMIC_HEAL_HALF_DAMAGE} heal refused: finalDamage is not finite (${String(finalDamage)}) — no heal amount fabricated.`);
        return null;
    }
    return Math.floor(finalDamage / 2);
}

/**
 * The ONE dispatch: call AFTER the spell's damage has applied. For a
 * 'half_damage' row the caster regains floor(finalDamage / 2) through the
 * canonical applyHealingToTarget chokepoint, then one hp_change row.
 * @param {Object} args
 * @param {string} args.spellName - The spell's name (hp_change note)
 * @param {string|null} args.token - resolveDynamicHealToken output at the cast level
 * @param {number} args.finalDamage - The damage that actually landed
 * @param {string} args.casterName - Who regains the HP ("you" in the row text)
 * @param {Object} args.combatSummary - The board summary (chokepoint input)
 * @param {string} args.campaignName - Campaign key
 * @returns {{healAmount: number|null}} healAmount null = not dispatched /
 *   refused loudly; 0 = dispatched with an honest zero (damage floor 0, seam
 *   block, or clamped-to-nothing); >0 = the healed amount that landed.
 */
export function applyDynamicHealAfterDamage({ spellName, token, finalDamage, casterName, combatSummary, campaignName }) {
    const amount = resolveDynamicHealAmount(token, finalDamage);
    if (amount == null) return { healAmount: null };
    if (amount <= 0) return { healAmount: 0 };
    const healResult = applyHealingToTarget(combatSummary, casterName, amount, campaignName);
    if (!healResult) {
        console.error(`[dynamicHeal] applyHealingToTarget resolved no result for ${casterName} — ${spellName} dynamic heal not applied (no target row in the combat summary).`);
        return { healAmount: 0 };
    }
    const actualHeal = healResult.actualHeal ?? 0;
    addEntry(campaignName, {
        type: 'hp_change',
        targetName: casterName,
        delta: actualHeal,
        currentHp: healResult.newHp,
        maxHp: healResult.maxHp,
        isHealing: true,
        sourceName: casterName,
        note: spellName,
        formula: DYNAMIC_HEAL_HALF_DAMAGE,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[dynamicHeal:log-error]', e); });
    return { healAmount: actualHeal };
}