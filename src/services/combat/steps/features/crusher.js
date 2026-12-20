import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../../services/ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { writeTargetEffectsBucket } from '../../conditions/targetEffectsBucket.js'

// fixpass#849 census F7 — ROUND-LATCH FAMILY FIX WAVE BATCH A: the canonical
// { round, activeCreature } latch read (null leg = provably finite 0; a
// non-record face or corrupt .round resolves non-finite). File-local reader:
// applyCrusherRiderMove sits AT the complexity ratchet (15), so the ternary
// lives here instead of inline — semantics identical to the inline fleet shape.
function readLatchRound(storedLatch) {
  return Number(storedLatch == null ? 0 : storedLatch.round);
}

export const crusher = {
  name: 'crusher',
  condition: (ctx) => {
    const isBludgeoning = (ctx.attack?.damageType || '').toLowerCase() === 'bludgeoning';
    return isBludgeoning && !!ctx.playerStats.automation?.passives;
  },
  handler: async (ctx, prevData) => {
    const ps = ctx.playerStats;
    await applyCrusherRiderMove(ctx, ps);
    await applyCrusherEnhancedCritical(ctx, ps);
    return { data: prevData };
  },
};

function crusherMoveEffect(targetName, feat) {
  const option = feat.options[0];
  return { target: targetName, source: feat.name, option: option.name, effect: option.effect, value: option.value || null, sizeLimit: option.sizeLimit || null, noOpportunityAttacks: option.noOpportunityAttacks || false, duration: 'until_start_of_next_turn' };
}

// Once-per-turn bludgeoning hit rider: push/pull/prone via first option.
async function applyCrusherRiderMove(ctx, ps) {
  const isBludgeoning = (ctx.attack?.damageType || '').toLowerCase() === 'bludgeoning';
  if (!isBludgeoning) return;
  const crusherFeat = (ps.automation?.passives || []).find(a => a.type === 'attack_rider' && a.trigger === 'bludgeoning_damage_hit' && a.oncePerTurn);
  if (!crusherFeat) return;
  const key = `_${crusherFeat.name.replace(/\s+/g, '_')}_usedRound`;
  const round = getCurrentCombatRound(ctx.campaignName);
  // W11(a) single-shape read: the canonical { round, activeCreature } record.
  const storedLatch = getRuntimeValue(ps.name, key, ctx.campaignName);
  const latchRound = readLatchRound(storedLatch);
  // Validate-first guard (fixpass#849 census F7 — ROUND-LATCH FAMILY FIX
  // WAVE BATCH A, the damageReductionHandler:165-182 #361 fail-open LATCH
  // mirror): a corrupt stored latch resolves to a non-finite round (a
  // non-record face has no .round; a record's .round can be NaN/'abc'), and
  // `?.round === round` FAILED OPEN — the push/pull/prone te was re-written in
  // the same round (a DECISION leak, not a NaN write — the stamp side writes
  // a finite round). The null-leg 0 default is provably finite and
  // getCurrentCombatRound never returns 0, so the unset baseline stays
  // byte-identical. FAIL CLOSED: loud console.error + this lane's rider-move
  // skip face, ZERO writes (no te, no latch stamp), no refusal-log row
  // (developer guard — a corrupt store is NOT an already-used row).
  // Finiteness, not typeof.
  if (!Number.isFinite(latchRound)) {
    console.error('[crusher] Refusing bludgeoning rider move — stored round latch is not a finite number:', ps.name, key);
    return;
  }
  if (latchRound === round) return;
  const cs = await getCombatContext(ctx.campaignName);
  const t = cs ? getTargetFromAttacker(cs, ps.name) : null;
  if (!t?.name || !crusherFeat.options?.length) return;
  const effs = getRuntimeValue('campaign', 'targetEffects') || [];
  writeTargetEffectsBucket([...effs, crusherMoveEffect(t.name, crusherFeat)], ctx.campaignName);
  // W11(a): canonical { round, activeCreature } record shape.
  setRuntimeValue(ps.name, key, { round, activeCreature: ps.name }, ctx.campaignName);
}

// Crusher crit effect: advantage on attack rolls until next turn
async function applyCrusherEnhancedCritical(ctx, ps) {
  if (!(ctx.isCrit && ps.automation?.passives)) return;
  const cc = ps.automation.passives.find(a => a.type === 'conditional_advantage' && a.trigger === 'critical_hit_bludgeoning');
  if (!cc) return;
  const cs = await getCombatContext(ctx.campaignName);
  const t = cs ? getTargetFromAttacker(cs, ps.name) : null;
  if (!t?.name) return;
  const effs = getRuntimeValue('campaign', 'targetEffects') || [];
  writeTargetEffectsBucket([...effs, { target: t.name, source: cc.name, effect: 'crusher_enhanced_critical', duration: 'until_start_of_next_turn' }], ctx.campaignName);
  addExpiration({ attackerName: ps.name, targetName: t.name, effects: [
    { type: 'remove_target_effect', effectKey: 'crusher_enhanced_critical', source: cc.name }
  ], campaignName: ctx.campaignName, rounds: undefined, expireOnCreatureName: ps.name });
  await addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ps.name,
    abilityName: cc.name,
    description: `${ps.name} scored a critical hit with bludgeoning damage on ${t.name}. Attack rolls against ${t.name} have Advantage until the start of ${ps.name}'s next turn.`,
  }).catch((e) => { console.error('[crusher] Error logging:', e); });
}
