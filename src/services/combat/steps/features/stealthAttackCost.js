import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveSneakAttackDice } from '../../../automation/handlers/class-fighter-rogue/stealthAttackHandler.js';

export const stealthAttackCost = {
  name: 'stealthAttackCost',
  condition: (ctx) => {
    const cost = getRuntimeValue(ctx.playerStats.name, 'stealthAttackCost', ctx.campaignName);
    return cost > 0;
  },
  handler: async (ctx, prevData) => {
    const cost = getRuntimeValue(ctx.playerStats.name, 'stealthAttackCost', ctx.campaignName);
    // #18 family (adjudication 2026-12-27): SHARE the handler's resolution —
    // resolveSneakAttackDice (find-by-level + dual-key 2024 flat
    // sneak_attack_num_d6 ?? 5e class_specific.sneak_attack.dice_count + loud
    // missing-row refusal). The old index read class_levels[level-1] + flat-only
    // `|| 0` MISSED the row on sparse shapes and never resolved a 5e row's
    // authored dice, diverging from the handler's gate. The resolver's loud 0
    // feeds the not-enough-dice gate below: refusal, zero writes — never a
    // fabricated pool.
    const dice = resolveSneakAttackDice(ctx.playerStats);
    if (dice >= cost) {
      // Spend the AUTHORED face — the same dual-key the resolver read. A 5e row
      // authors class_specific.sneak_attack.dice_count; stamping the flat key
      // there would fabricate a 2024 authorship face on a 5e row.
      const classLevel = ctx.playerStats.class?.class_levels?.find(cl => cl.level === ctx.playerStats.level);
      if (classLevel?.sneak_attack_num_d6 != null) {
        classLevel.sneak_attack_num_d6 -= cost;
      } else if (classLevel?.class_specific?.sneak_attack?.dice_count != null) {
        classLevel.class_specific.sneak_attack.dice_count -= cost;
      }
      await setRuntimeValue(ctx.playerStats.name, 'stealthAttackCost', 0, ctx.campaignName);
    }
    return { data: prevData };
  },
};