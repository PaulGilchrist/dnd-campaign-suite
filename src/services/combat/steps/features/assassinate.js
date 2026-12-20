// @improved-by-ai
import { rollExpression } from '../../../dice/diceRoller.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { resolveDiceExpression, resolveNumericExpression } from '../../automation/automationExpressions.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

// fixpass#849 census F7 — ROUND-LATCH FAMILY FIX WAVE BATCH A: the canonical
// { round, activeCreature } latch read (null leg = provably finite 0; a
// non-record face or corrupt .round resolves non-finite). File-local reader:
// the handler sits AT the complexity ratchet (15), so the ternary lives here
// instead of inline — semantics identical to the inline fleet shape.
function readLatchRound(storedLatch) {
  return Number(storedLatch == null ? 0 : storedLatch.round);
}

function inBonusWindow(ctx, cs, round) {
  // CLA-016: only when Sneak Attack actually applied dice to this attack
  if ((ctx.effectiveSneakDice || 0) <= 0) return false;
  if (round !== 1) return false;
  const pc = cs.creatures?.find(c => c.name === ctx.playerStats.name);
  return !pc?.hasActed;
}

export const assassinate = {
  name: 'assassinate',
  condition: (ctx) => !!ctx.playerStats.automation?.actions,
  handler: async (ctx, prevData) => {
    const a = ctx.playerStats.automation.actions.find(
      x => x.type === 'damage_bonus' && x.trigger === 'first_round_sneak_attack_hit'
    );
    if (!a) return null;

    const cs = await getCombatContext(ctx.campaignName);
    if (!cs) return null;
    const round = getCurrentCombatRound(ctx.campaignName);
    if (!inBonusWindow(ctx, cs, round)) return null;

    // Once per round: only the first qualifying sneak hit gets the bonus
    // (W11(a) single-shape read: the canonical { round, activeCreature } record).
    const latchKey = '_assassinate_usedRound';
    const storedLatch = getRuntimeValue(ctx.playerStats.name, latchKey, ctx.campaignName);
    const latchRound = readLatchRound(storedLatch);
    // Validate-first guard (fixpass#849 census F7 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH A, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round (a
    // non-record face has no .round; a record's .round can be NaN/'abc'), and
    // `?.round === round` FAILED OPEN — the round-1 bonus re-applied to a
    // later qualifying sneak hit (a DECISION leak, not a NaN write — the
    // stamp side writes a finite round). The null-leg 0 default is provably
    // finite and getCurrentCombatRound never returns 0, so the unset baseline
    // stays byte-identical. FAIL CLOSED: loud console.error + this lane's
    // null refusal face, ZERO writes (no latch stamp), no refusal-log row
    // (developer guard — a corrupt store is NOT an already-used row).
    // Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
      console.error('[assassinate] Refusing Assassinate bonus — stored round latch is not a finite number:', ctx.playerStats.name, latchKey);
      return null;
    }
    if (latchRound === round) return null;

    // CLA-016: token-resolve before rolling ("rogue_level" → flat number;
    // raw token reached rollExpression unparseable and the bonus was inert).
    const resolved = resolveDiceExpression(a.damageExpression, ctx.playerStats);
    const roll = rollExpression(resolved);
    const bonus = roll ? roll.total : resolveNumericExpression(a.damageExpression, ctx.playerStats);
    if (!(typeof bonus === 'number' && !isNaN(bonus) && bonus > 0)) return null;

    setRuntimeValue(ctx.playerStats.name, latchKey, { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);

    const damageType = a.damageType || 'Sneak Attack';
    const label = roll ? resolved : String(bonus);
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Assassinate',
      description: `Assassinate: +${bonus} [${damageType}] extra damage to ${ctx.targetName} (first-round sneak attack hit)`,
      targetName: ctx.targetName,
    }).catch((e) => { console.error('[assassinate:log-error]', e); });

    return {
      data: {
        formula: `${prevData.formula} + ${label} [${damageType}]`,
        total: prevData.total + bonus,
        rolls: [...(prevData.rolls || []), ...(roll?.rolls || [])],
      },
    };
  },
};
