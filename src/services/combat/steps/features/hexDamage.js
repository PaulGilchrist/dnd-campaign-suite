import { rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { markCritDoubledGroups } from '../../critFormulaStamp.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

export const hexDamage = {
  name: 'hexDamage',
  condition: () => true,
  handler: async (ctx, prevData) => {
    const cs = await getCombatContext(ctx.campaignName);
    if (!cs) return { data: prevData };

    const atk = cs.creatures?.find(c => c.name === ctx.playerStats.name);
    if (atk?.concentration?.spell !== 'Hex') return { data: prevData };

    // RAW (2014 PHB + 2024 PHB): the extra die lands only when you hit THE
    // cursed target. A targetless mark (addConcentration default null /
    // honest-null cast) never applies — Q13 rules fidelity 2026-12-19.
    if (!atk.concentration.target || atk.concentration.target !== ctx.targetName) return { data: prevData };

    // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the hex die is part of THIS
    // attack's damage dice, so a crit rolls it through the canonical doubled
    // dispatcher (#833 template — dice-only doubling) and the appended group
    // carries the sheet-lane `*2` marker.
    const wasCrit = !!ctx.isCrit;
    const r = wasCrit ? rollExpressionDoubled('1d6') : rollExpression('1d6');
    if (!r) return { data: prevData };

    const data = {
      formula: `${prevData.formula} + ${wasCrit ? markCritDoubledGroups('1d6') : '1d6'} [necrotic]`,
      total: prevData.total + r.total,
      rolls: [...(prevData.rolls || []), ...r.rolls],
    };

    return { data };
  },
};
