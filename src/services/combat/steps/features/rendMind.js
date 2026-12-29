import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { createSaveListener } from '../../../automation/common/savePrompt.js';
import { addEntry } from '../../../ui/logService.js';
import { addCondition } from '../../conditions/conditionSaveService.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';

// Validate-first DC resolver (class-A no-fallback — the landed family shape,
// MIRRORED not re-derived: resolveEnergyRedirectionSaveDc
// reactionDamageHandler.js / resolveToppleSaveDc useCharActionsCleave.js):
// the retired `dex?.bonus || 0` + `ps.proficiency || 0` tails LAUNDERED a
// missing/corrupt DEX row or PB to a fabricated +0 — a LOWER WIS save DC on
// corrupt data (PB derives from level, +2..+6 — never 0 or absent; a
// missing/corrupt DEX row is NEVER a legal 0). Direct row inspection catches
// BOTH corrupt faces: a missing/corrupt row coerces Number(undefined) → NaN.
// FAILS CLOSED: loud console.error naming the defect + the corrupt values,
// then null — the caller refuses BEFORE createSaveListener (the first write).
// ZERO writes on refusal: no save prompt, no '_RendMind_Used' latch (the
// feature never fired — consuming the once-per-long-rest latch on a
// data-error refusal would strand a healthy retry), no stunned condition, no
// log row; NO refusal-log row (refusalLog.js W13-A: developer-only data-hole
// guards stay console-only). Finiteness for the DEX mod (0/negative are
// rules-true); the integer >0 census for PB.
function resolveRendMindSaveDc(playerStats) {
  const dexAbility = playerStats.abilities?.find(a => a.name === 'Dexterity');
  const dexBonus = Number(dexAbility?.bonus);
  const prof = Number(playerStats.proficiency);
  if (!Number.isFinite(dexBonus) || !(Number.isInteger(prof) && prof > 0)) {
    console.error('[rendMind] Refusing Rend Mind — Dexterity bonus or proficiency bonus missing/corrupt (corrupt character row; never fabricate):', playerStats.name, { dexterityBonus: dexAbility?.bonus, proficiency: playerStats.proficiency });
    return null;
  }
  return 8 + dexBonus + prof;
}

export const rendMind = {
  name: 'rendMind',
  condition: (ctx) => {
    const effSneak = ctx.effectiveSneakDice || 0;
    const isPsychicBlade = ctx.attack?.name?.includes('Psychic Blade');
    return effSneak > 0 && isPsychicBlade && !!ctx.targetName;
  },
  handler: async (ctx, prevData) => {
    const ps = ctx.playerStats;
    const rendMind = (ps.automation?.passives || []).find(
      a => a.type === 'attack_rider' && a.trigger === 'psychic_blade_sneak_attack_hit' && a.saveType
    );
    if (!rendMind) return { data: prevData };

    // CLA-293: re-arm comes from LONG_REST_RESOURCES (restRules-constants.js)
    // nulling '_RendMind_Used' on long rest — the former '_LastLongRest'/
    // '_CurrentLongRest' reads had zero writers app-wide (dead code).
    const key = '_RendMind_Used';
    const active = getRuntimeValue(ps.name, key, ctx.campaignName);
    if (!active) {
      // Validate-first bail (BEFORE createSaveListener — the first write): a
      // corrupt DEX row or PB refuses the whole rider here — zero writes, no
      // latch consumption (see resolveRendMindSaveDc above).
      const dc = resolveRendMindSaveDc(ps);
      if (dc === null) return { data: prevData };
      const { promise } = createSaveListener(ctx.campaignName, { targetName: ctx.targetName, saveType: 'WIS', saveDc: dc });
      await setRuntimeValue(ps.name, key, true, ctx.campaignName);
      const sr = await promise;
      if (!sr.success) {
        const cs = await getCombatContext(ctx.campaignName);
        const conditionDef = { key: 'stunned', label: 'Stunned' };
        addCondition({ combatSummary: cs, creatureName: ctx.targetName, conditionDef, dc, ability: 'WIS', getRuntimeValue, setRuntimeValue, campaignName: ctx.campaignName, playerStats: ps });
      }
      addEntry(ctx.campaignName, { type: 'ability_use', characterName: ps.name, abilityName: 'Rend Mind', description: `Rend Mind triggered on ${ctx.targetName} — ${sr?.success ? 'succeeded' : 'failed'} WIS save (DC ${dc})${sr?.success ? '' : ' — Stunned condition applied'}`, targetName: ctx.targetName }).catch((e) => { console.error("[rendMind:log-error]", e); });
    }
    return { data: prevData };
  },
};
