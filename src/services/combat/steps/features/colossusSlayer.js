import { rollExpression, rollExpressionDoubled } from '../../../dice/diceRoller.js';
import { markCritDoubledGroups } from '../../critFormulaStamp.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';

export const colossusSlayer = {
  name: 'colossusSlayer',
  condition: (ctx) => {
    return getRuntimeValue(ctx.playerStats.name, "_Hunter's_Prey_choice", ctx.campaignName) === 'Colossus Slayer';
  },
  handler: async (ctx, prevData) => {
    const cs = await getCombatContext(ctx.campaignName);
    const t = cs ? getTargetFromAttacker(cs, ctx.playerStats.name) : null;
    if (!t || t.currentHp == null || t.maxHp == null || t.currentHp >= t.maxHp) return { data: prevData };

    const key = '_Hunters_Prey_Colossus_UsedRound';
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const storedLatch = getRuntimeValue(ctx.playerStats.name, key, ctx.campaignName);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass#849 census F7 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH A, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round (a
    // non-record face has no .round; a record's .round can be NaN/'abc'), and
    // `?.round === round` FAILED OPEN — +1d8 re-applied in the same round (a
    // DECISION leak, not a NaN write — the stamp side writes a finite round).
    // The null-leg 0 default is provably finite and getCurrentCombatRound
    // never returns 0, so the unset baseline stays byte-identical. FAIL
    // CLOSED: loud console.error + this lane's pass-through refusal face,
    // ZERO writes (no latch stamp), no refusal-log row (developer guard — a
    // corrupt store is NOT an already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
      console.error('[colossusSlayer] Refusing Colossus Slayer — stored round latch is not a finite number:', ctx.playerStats.name, key);
      return { data: prevData };
    }
    if (latchRound === getCurrentCombatRound(ctx.campaignName)) return { data: prevData };

    // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the +1d8 is part of THIS
    // attack's damage dice (same target as the attack), so a crit rolls it
    // through the canonical doubled dispatcher (#833 template — dice-only
    // doubling) and the appended group carries the sheet-lane `*2` marker.
    const wasCrit = !!ctx.isCrit;
    const r = wasCrit ? rollExpressionDoubled('1d8') : rollExpression('1d8');
    if (!r) return { data: prevData };

    return {
      data: {
        formula: `${prevData.formula} + ${wasCrit ? markCritDoubledGroups('1d8') : '1d8'} [extra]`,
        total: prevData.total + r.total,
        rolls: [...prevData.rolls, ...r.rolls],
      },
      sideEffects: async () => {
        // W11(a): canonical { round, activeCreature } record shape.
        setRuntimeValue(ctx.playerStats.name, key, { round: getCurrentCombatRound(ctx.campaignName), activeCreature: ctx.playerStats.name }, ctx.campaignName);
        // Self-log mandate (#1050): every automation logs its trigger with the
        // event details. Sibling dice-append riders self-log in sideEffects
        // after the latch stamp (epitomeEmpoweredStrikes.js:30-39) — the
        // featureRiders dispatcher (attackRollPostDamage.js:35-45) stays pure
        // routing and never logs for its modules.
        addEntry(ctx.campaignName, {
          type: 'ability_use',
          characterName: ctx.playerStats.name,
          abilityName: 'Colossus Slayer',
          description: `${ctx.playerStats.name} used Colossus Slayer on ${t.name} — +1d8 extra damage rolled ${r.total} [${r.rolls.join(', ')}] (target below HP maximum ${t.currentHp}/${t.maxHp}, once per turn).`,
          targetName: t.name,
        }).catch((e) => { console.error("[colossusSlayer:log-error]", e); });
      },
    };
  },
};
