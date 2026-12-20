import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { writeTargetEffectsBucket } from '../../conditions/targetEffectsBucket.js'

function findEldritchStrikeRiders(playerStats) {
  const riders = [...(playerStats.automation?.actions || []), ...(playerStats.automation?.passives || [])];
  return riders.filter(
    a => a.type === 'attack_rider' && a.trigger === 'weapon_attack_hit' && !a.damageExpression && a.name !== "Stalker's Flurry"
  );
}

function buildStrikeTargetEffect(targetName, rider) {
  const option = rider.options[0];
  return { target: targetName, source: rider.name, option: option.name, effect: option.effect, value: option.value || null, noOpportunityAttacks: option.noOpportunityAttacks || false, duration: 'until_start_of_next_turn' };
}

export const eldritchStrikes = {
  name: 'eldritchStrikes',
  condition: (ctx) => !!ctx.playerStats.automation?.actions || !!ctx.playerStats.automation?.passives,
  handler: async (ctx, prevData) => {
    const riders = findEldritchStrikeRiders(ctx.playerStats);
    if (riders.length === 0) return null;

    for (const rider of riders) {
      const key = `_${rider.name.replace(/\s+/g, '_')}_usedRound`;
      const round = getCurrentCombatRound(ctx.campaignName);
      if (rider.oncePerTurn) {
        // W11(a) single-shape read: the canonical { round, activeCreature } record.
        const storedLatch = getRuntimeValue(ctx.playerStats.name, key, ctx.campaignName);
        const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
        // Validate-first guard (fixpass#849 census F7 — ROUND-LATCH FAMILY FIX
        // WAVE BATCH A, the damageReductionHandler:165-182 #361 fail-open
        // LATCH mirror): a corrupt stored latch resolves to a non-finite round
        // (a non-record face has no .round; a record's .round can be NaN/'abc'),
        // and `?.round === round` FAILED OPEN — the strike te (disadvantage)
        // was re-applied in the same round (a DECISION leak, not a NaN write —
        // the stamp side writes a finite round). The null-leg 0 default is
        // provably finite and getCurrentCombatRound never returns 0, so the
        // unset baseline stays byte-identical. FAIL CLOSED: loud console.error
        // + this lane's rider-skip face, ZERO writes (no te, no latch stamp),
        // no refusal-log row (developer guard — a corrupt store is NOT an
        // already-used row). Finiteness, not typeof.
        if (!Number.isFinite(latchRound)) {
          console.error('[eldritchStrikes] Refusing strike rider — stored round latch is not a finite number:', ctx.playerStats.name, key);
          continue;
        }
        if (latchRound === round) continue;
      }

      const cs = await getCombatContext(ctx.campaignName);
      const t = cs ? getTargetFromAttacker(cs, ctx.playerStats.name) : null;
      if (t?.name && rider.options?.length > 0) {
        const effs = getRuntimeValue('campaign', 'targetEffects') || [];
        writeTargetEffectsBucket([...effs, buildStrikeTargetEffect(t.name, rider)], ctx.campaignName);
        // W11(a): canonical { round, activeCreature } record shape.
        if (rider.oncePerTurn) setRuntimeValue(ctx.playerStats.name, key, { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
        addEntry(ctx.campaignName, { type: 'ability_use', characterName: ctx.playerStats.name, abilityName: rider.name, description: `${ctx.playerStats.name} used ${rider.name} on ${t.name}, imposing Disadvantage on the target's next saving throw.`, targetName: t.name }).catch((e) => { console.error("[eldritchStrikes:log-error]", e); });
      }
    }
    return { data: prevData };
  },
};
