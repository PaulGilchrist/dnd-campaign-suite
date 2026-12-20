import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { writeTargetEffectsBucket } from '../../conditions/targetEffectsBucket.js'

const LATCH_KEY = '_Tavern_Brawler_Push_UsedRound';

export const tavernBrawlerPush = {
  name: 'tavernBrawlerPush',
  condition: (ctx) => {
    return ctx.attack?.weaponType === 'unarmed' && ctx.hit !== false && !!ctx.playerStats.automation?.passives;
  },
  handler: async (ctx, prevData) => {
    const tbPush = (ctx.playerStats.automation?.passives || []).find(p => p.effect === 'tavern_brawler_push');
    if (!tbPush) return null;

    const round = getCurrentCombatRound(ctx.campaignName);
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    const storedLatch = getRuntimeValue(ctx.playerStats.name, LATCH_KEY, ctx.campaignName);
    const latchRound = Number(storedLatch == null ? 0 : storedLatch.round);
    // Validate-first guard (fixpass#849 census F7 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH A, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round (a
    // non-record face has no .round; a record's .round can be NaN/'abc'), and
    // `?.round === round` FAILED OPEN — the push te + extra log row re-fired
    // in the same round (a DECISION leak, not a NaN write — the stamp side
    // writes a finite round). The null-leg 0 default is provably finite and
    // getCurrentCombatRound never returns 0, so the unset baseline stays
    // byte-identical. FAIL CLOSED: loud console.error + this lane's
    // pass-through refusal face, ZERO writes (no te, no latch stamp), NO
    // tavern_brawler_push_refused row (developer guard — a corrupt store is
    // NOT an already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
      console.error('[tavernBrawlerPush] Refusing Tavern Brawler Push — stored round latch is not a finite number:', ctx.playerStats.name, LATCH_KEY);
      return { data: prevData };
    }
    if (latchRound === round) {
      addEntry(ctx.campaignName, {
        type: 'automation',
        automationType: 'tavern_brawler_push_refused',
        characterName: ctx.playerStats.name,
        description: `${ctx.playerStats.name}'s Tavern Brawler Push already used this turn — Push refused (once_per_turn).`,
        targetName: ctx.targetName || null,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[tavernBrawlerPush:log-error]", e); });
      return { data: prevData };
    }

    const cs = await getCombatContext(ctx.campaignName);
    const t = cs ? getTargetFromAttacker(cs, ctx.playerStats.name) : null;
    const targetName = t?.name || ctx.targetName || null;
    if (!targetName) return { data: prevData };

    // Latch awaited BEFORE the te write (playbook §39) so a same-tick
    // consumer can never read an unstamped once-per-turn key.
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(ctx.playerStats.name, LATCH_KEY, { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
    const effs = getRuntimeValue('campaign', 'targetEffects', ctx.campaignName) || [];
    // MA-0079 push marker byte-shape: numeric value, instant.
    await writeTargetEffectsBucket([...effs, { target: targetName, source: ctx.playerStats.name, effect: 'push', value: 5, duration: 'instant' }], ctx.campaignName);
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Tavern Brawler',
      description: `Tavern Brawler Push: ${targetName} pushed 5 feet straight away from ${ctx.playerStats.name} after an Unarmed Strike hit (token position GM-enforced, gridless advisory).`,
      targetName,
      timestamp: Date.now(),
    }).catch((e) => { console.error("[tavernBrawlerPush:log-error]", e); });
    return { data: prevData };
  },
};
