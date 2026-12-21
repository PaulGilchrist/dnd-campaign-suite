import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { setTempHp } from '../../../automation/handlers/buffs/tempHpService.js';
import { addEntry } from '../../../ui/logService.js';

export const cantripBonuses = {
  name: 'cantripBonuses',
  condition: (ctx) => {
    const isCantrip = ctx.isCantrip || ctx.playerStats.spellAbilities?.spells?.some(s => s.name === ctx.attack?.name && s.level === 0) || false;
    return isCantrip && !!ctx.playerStats.automation?.actions;
  },
  handler: async (ctx, prevData) => {
    const ps = ctx.playerStats;
    const isCantrip = ctx.isCantrip || ps.spellAbilities?.spells?.some(s => s.name === ctx.attack?.name && s.level === 0) || false;
    if (!isCantrip) return null;

    const allA = [...(ps.automation.actions || []), ...(ps.automation.passives || [])];
    const upgradedCantrip = new Set(allA.filter(b => b.upgrades).map(b => b.upgrades));

    let formula = prevData.formula;
    let total = prevData.total;
    let rolls = [...prevData.rolls];

    for (const a of ps.automation.actions.filter(x => x.type === 'damage_bonus' && x.options?.length > 0).filter(b => !upgradedCantrip.has(b.name))) {
      const result = await applyCantripDamageBonusOption(ps, ctx, a);
      if (!result) continue;
      if (result.modal) return result.modal;
      // Q13 signed fold (owner ruling 2026-12-19): the gate is NONZERO, never `> 0` — a
      // negative WIS folds ' - N' (diceRoller.js:87 parses [+-]\d+ segments only; '+-N' never
      // rolls). The temp-HP sub-lane (applyCantripDamageBonusOption's thp) is a SEPARATE
      // negative-temp-HP RAW question — untouched here.
      if (result.wisMod !== 0) { formula += ` ${result.wisMod > 0 ? '+' : '-'} ${Math.abs(result.wisMod)} [Cantrip]`; total += result.wisMod; }
    }

    return { data: { formula, total, rolls } };
  },
};

function cantripBonusOptionApplies(a, chosen) {
  if (a.options.length > 1 && !chosen) return false;
  if (chosen && !chosen.toLowerCase().includes('spellcasting')) return false;
  return true;
}

// Returns `{ modal }` when a secondary-target modal must interrupt, else null.
// W4 ruling (artifact-678 rank 86): the temp-HP picker is legitimate — WIRE
// the callbacks + RESUME the flow, never retire the interrupt. Every face
// closes the modal AND resumes the paused pipeline (ctx.resumeAttackPipeline —
// the hook plumbs it onto the pipeline ctx): a Cancel forfeits only the temp
// HP, the cantrip's damage always applies ("you CAN give vitality" is the
// option; the damage is not). Mirrors the three product precedents: the
// bus-lane twin (useCharActionsEventListeners.js potent-spellcasting-temp-hp
// listener — same picker, same faces, owner ruling W4(A) E2),
// superiorHuntersPrey.js (inline onTargetSelected/onSkip + close inside the
// feature module), and the stalkersFlurry pause→resume lane (the resume
// allow-list approval in useAttackDamageResolution.js).
async function grantCantripTempHp(ctx, ps, thp) {
  const cs = await getCombatContext(ctx.campaignName);
  const allies = cs?.creatures?.filter(c => c.type === 'player' || c.type === 'npc' || c.type === 'monster') || [];
  if (ctx.setSecondaryTargetModal && allies.length > 0) {
    // #567 skip-lane latch (bus-lane twin idiom): the picker's Skip face is
    // never disabled during the skip window — a same-tick double-skip would
    // duplicate the temp-HP audit row. Per-lane closure claim, set
    // synchronously before any commit leg.
    let skipInFlight = false;
    const commitTempHp = (targetName) => {
      setTempHp(targetName, thp, ctx.campaignName);
      // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
      // digest #7): temp HP is neither the heal hp_change family nor a bare
      // ability_use — the grant rides temp_hp with the family's canonical
      // stamps (targetName/amount/sourceName/description).
      addEntry(ctx.campaignName, {
        type: 'temp_hp',
        targetName,
        amount: thp,
        sourceName: 'Potent Spellcasting',
        description: `${targetName} gains ${thp} temporary hit points from Potent Spellcasting.`,
      }).catch((e) => { console.error('[cantripBonuses:log-error]', e); });
    };
    const closeAndResume = async () => {
      ctx.setSecondaryTargetModal?.(null);
      await ctx.resumeAttackPipeline?.();
    };
    return {
      modal: {
        data: { _cantripTempHp: thp },
        modal: {
          type: 'secondaryTarget',
          props: {
            title: 'Improved Blessed Strikes — Potent Spellcasting',
            targets: allies.map(c => ({ name: c.name, currentHp: c.currentHp, maxHp: c.maxHp, size: c.size, type: c.type })),
            confirmLabel: 'Grant Temp HP',
            featureDescription: `Grant ${thp} temporary hit points to a creature within 60 feet.`,
            description: 'Choose a creature to grant temporary hit points from Potent Spellcasting.',
            // Commit face: the modal's fireCommit awaits the thenable to
            // release its dispatch latch — the resume rides inside it (the
            // tacticalMaster onConfirm precedent, CharActions.jsx).
            onTargetSelected: async (targetName) => {
              commitTempHp(targetName);
              await closeAndResume();
            },
            // Skip face: the raw button/Escape handler (the component does not
            // await) — fire-and-forget resume, the handleAttackRiderManeuverSkip
            // idiom; the closure claim above guards the commit economy.
            onSkip: () => {
              if (skipInFlight) return;
              skipInFlight = true;
              commitTempHp(ps.name);
              closeAndResume();
            },
            // HoH gold-standard face (owner ruling W4(A) E2, bus-lane twin):
            // the commit face is honestly relabeled; the zero-write Cancel
            // tier rides onDismiss, so Escape = Cancel, never the self-commit.
            skipLabel: 'Grant to self',
            onDismiss: () => { closeAndResume(); },
          },
        },
      },
    };
  }
  const e = getRuntimeValue(ps.name, 'tempHp', ctx.campaignName) || 0;
  setRuntimeValue(ps.name, 'tempHp', Math.max(e, thp), ctx.campaignName);
  // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
  // digest #7; ruling 4.5 conversion): temp HP is neither the heal hp_change
  // family nor a bare ability_use — the no-allies SELF grant rides temp_hp
  // with the family's canonical stamps (same shape as the picker's
  // commitTempHp rows above; the modal path already logs per target).
  addEntry(ctx.campaignName, {
    type: 'temp_hp',
    targetName: ps.name,
    amount: thp,
    sourceName: 'Potent Spellcasting',
    description: `${ps.name} gains ${thp} temporary hit points from Potent Spellcasting.`,
  }).catch((e) => { console.error('[cantripBonuses:log-error]', e); });
  return null;
}

// Returns null when the bonus option is not applicable, `{ modal }` when a
// secondary-target modal must interrupt, otherwise `{ wisMod }` to apply.
async function applyCantripDamageBonusOption(ps, ctx, a) {
  const optKey = `_${a.name.replace(/\s+/g, '_')}_option`;
  const chosen = getRuntimeValue(ps.name, optKey, ctx.campaignName);
  if (!cantripBonusOptionApplies(a, chosen)) return null;

  const wis = ps.abilities?.find(x => x.name === 'Wisdom');
  // Q13 signed fold (owner ruling 2026-12-19): RAW-SIGNED — no "minimum of 0" clause; the
  // zero-floor is REMOVED so the handler's NONZERO gate folds ' - N' for a negative WIS
  // (the thp/temp-HP lane below is a separate RAW question — untouched).
  const wisMod = wis?.bonus || 0;

  const thp = evaluateAutoExpression(a.tempHpExpression, ps);
  if (thp && !isNaN(thp)) {
    const modalResult = await grantCantripTempHp(ctx, ps, thp);
    if (modalResult) return modalResult;
  }

  return { wisMod };
}
