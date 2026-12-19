import { rollExpression } from '../../../dice/diceRoller.js';
import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getCurrentCombatRound, loadCombatSummary } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { addEntry } from '../../../ui/logService.js';

const MAX_RANGE_FEET = 30;

// fixpass#542 HP-KEY ALIAS trace — ALIVE, keep (the bucket-hydration ladder).
// `currentHitPoints` is lazily stamped (FIRST HP EVENT ONLY — the mount seed
// writes `{hitPoints:max}` alone until then), so a freshly-entered bucket
// carrying the max key with no current mirror means AT MAX, never an invisible
// 0 (resolvePlayerHpTruth canon; the same bucketMax rung resolvePlayerRowHpTruth's
// rebake law uses). `?? 0` = the no-truth (hpPending) collapse. All three
// rungs are pinned in superiorHuntersPrey.integration.test.js (both buckets /
// hitPoints-only / nothing). Monsters read the row (their HP truth).
const resolveHp = (creature) => {
  if (!creature) return { currentHp: 0, maxHp: 0 };
  if (creature.type === 'player') {
    const currentHp = getRuntimeValue(creature.name, 'currentHitPoints') ?? getRuntimeValue(creature.name, 'hitPoints') ?? 0;
    const maxHp = getRuntimeValue(creature.name, 'hitPoints') ?? 0;
    return { currentHp, maxHp };
  }
  return { currentHp: creature.currentHp ?? creature.maxHp, maxHp: creature.maxHp };
};

// Returns the attacker creature when it holds a valid Hunter's Mark
// concentration for the current target, else null.
function findHuntersMarkAttacker(cs, ctx) {
  const atk = cs.creatures?.find(c => c.name === ctx.playerStats.name);
  if (atk?.concentration?.spell !== "Hunter's Mark") return null;
  if (atk.concentration.target !== ctx.targetName) return null;
  return atk;
}

export const superiorHuntersPrey = {
  name: 'superiorHuntersPrey',
  condition: (ctx) => {
    return (ctx.playerStats.automation?.passives || []).some(p => p.type === 'superior_hunter_prey');
  },
  handler: async (ctx, prevData) => {
    const cs = await getCombatContext(ctx.campaignName);
    if (!cs) return { data: prevData };

    const atk = findHuntersMarkAttacker(cs, ctx);
    if (!atk) return { data: prevData };

    const key = '_Superior_Hunters_Prey_UsedRound';
    const round = getCurrentCombatRound(ctx.campaignName);
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    if (getRuntimeValue(ctx.playerStats.name, key, ctx.campaignName)?.round === round) return { data: prevData };

    const markedTarget = cs.creatures?.find(c => c.name === atk.concentration.target);
    if (!markedTarget) return { data: prevData };

    const isFoeSlayer = ctx.playerStats.class?.name === 'Ranger' && ctx.playerStats.level >= 20;
    const die = isFoeSlayer ? '1d10' : '1d6';

    const targets = (await collectSpreadTargets(cs, ctx, markedTarget)).map(c => ({ ...c, ...resolveHp(c) }));

    if (targets.length === 0) return { data: prevData };

    ctx.setSecondaryTargetModal?.({
      title: "Superior Hunter's Prey — Choose Second Target",
      targets,
      confirmLabel: 'Deal Damage',
      featureDescription: `Deal ${die} Force damage to a creature within ${MAX_RANGE_FEET} feet of the Hunter's Mark target. Once per turn.`,
      onTargetSelected: async (targetName) => {
        if (!targetName) return;

        const r = rollExpression(die);
        if (!r) {
          ctx.setSecondaryTargetModal?.(null);
          return;
        }

        const cs2 = await loadCombatSummary(ctx.campaignName);
        const characters = getRuntimeValue('characters', 'characters', ctx.campaignName) || [];
        // await: applyDamageToTarget is async (applyDamage.js:991) and resolves
        // {finalDamage, oldHp, newHp, ...} (:1052). Without the await, app is a
        // pending Promise — truthy at the popup guard — and both the damage log
        // and the popup spread carried finalDamage/newHp: undefined.
        const app = cs2 ? await applyDamageToTarget(cs2, targetName, r.total, ['Force'], { campaignName: ctx.campaignName, characters: characters, ignoreResistance: false, attackerName: ctx.playerStats.name }) : null;
        addEntry(ctx.campaignName, { type: 'roll', characterName: ctx.playerStats.name, rollType: 'damage', name: "Superior Hunter's Prey", formula: `${die} [Superior Hunters Prey]`, rolls: r.rolls, total: r.total, modifier: 0, damageType: 'Force', targetName, finalDamage: app?.finalDamage }).catch((e) => { console.error("[superiorHuntersPrey:log-error]", e); });
        if (app && ctx.setPopupHtml) {
          const target = cs.creatures?.find(c => c.name === targetName);
          ctx.setPopupHtml(prev => ({ ...prev, spreadTargetName: targetName, spreadFinalDamage: app.finalDamage, spreadTargetCurrentHp: app.newHp, spreadTargetMaxHp: target?.maxHp ?? 0 }));
        }

        ctx.setSecondaryTargetModal?.(null);
        // W11(a): canonical { round, activeCreature } record shape — the gate-time
        // round (the press that earned the spread), not a confirm-time re-read.
        setRuntimeValue(ctx.playerStats.name, key, { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
      },
      onSkip: () => {
        ctx.setSecondaryTargetModal?.(null);
      },
    });

    return { data: prevData };
  },
};

// Candidates for the spread attack: everyone except the attacker and the
// marked target, narrowed by map range when the attacker is on a map.
async function collectSpreadTargets(cs, ctx, markedTarget) {
  const mapName = ctx.playerStats?.mapName;
  let targets = cs.creatures?.filter(c => c.name !== ctx.playerStats.name && c.name !== markedTarget.name) || [];

  if (mapName) {
    targets = [];
    for (const c of cs.creatures) {
      if (c.name === ctx.playerStats.name || c.name === markedTarget.name) continue;
      const inRange = await isWithinRange(markedTarget.name, c.name, MAX_RANGE_FEET);
      if (inRange) targets.push(c);
    }
  }

  return targets;
}
