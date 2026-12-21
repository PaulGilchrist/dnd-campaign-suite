import { rollExpression, rollExpressionDoubled } from '../../dice/diceRoller.js';
import { markCritDoubledGroups } from '../critFormulaStamp.js';
import { resolveDiceExpression } from '../automation/automationExpressions.js';
import { getCombatContext, getTargetFromAttacker } from '../../rules/combat/damageUtils.js';
import { getCurrentCombatRound, loadCombatSummary } from '../../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applyDamageToTarget } from '../../rules/combat/applyDamage.js';
import { addEntry } from '../../ui/logService.js';
import { collectWeaponMastery } from '../../combat/automation/automationService.js';
import { featureModules } from './features/index.js';
import { shieldBash } from './features/shieldBash.js';
import { applyMasteryEffect } from '../../automation/handlers/combat/weaponMasteryHandler.js';
import { isWithinRange } from '../../rules/combat/rangeCheck.js';
import { createSaveListener } from '../../automation/common/savePrompt.js';
import { addCondition } from '../../combat/conditions/conditionSaveService.js';
import { checkOncePerTurn, markOncePerTurn } from '../../automation/common/oncePerTurn.js';

const CLEAVE_LATCH_KEY = '_Cleave_UsedRound';

function logCleaveBlocked(ctx, targetName) {
  addEntry(ctx.campaignName, {
    type: 'automation blocked',
    characterName: ctx.playerStats.name,
    abilityName: 'Cleave',
    description: `Cleave already used this turn — extra attack refused (cleave_refused once_per_turn).`,
    targetName: targetName || null,
  }).catch((e) => { console.error('[attackRollPostDamage:log-error]', e); });
}

// fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the canonical
// { round, activeCreature } latch read, ONE per file shared by this file's two
// dynamic-key once-per-round lanes (the damage-type modifier + the unarmed
// rider — the preferred shape over two inline copies; the Batch A reader idiom,
// assassinate.js:14 / crusher.js:13). Null leg = provably finite 0 and
// getCurrentCombatRound never returns 0, so the unset baseline stays byte-
// identical; a non-record face has no .round and a record's .round can be
// NaN/'abc' — both resolve NON-FINITE for the callers' Number.isFinite gate.
// Finiteness, not typeof.
function readLatchRound(storedLatch) {
  return Number(storedLatch == null ? 0 : storedLatch.round);
}

export function buildFeatureRidersStep() {
  return {
    name: 'featureRiders',
    subscribe: 'celestial:applied',
    emit: 'riders:applied',
    condition: () => true,
    handler: async (ctx) => {
      let data = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      for (const feat of featureModules) {
        if (feat.condition(ctx)) {
          const result = await feat.handler(ctx, data);
          if (!result) continue;
          if (result.modal) return result;
          if (result.popup) return result;
          if (result.data) data = result.data;
          if (result.sideEffects) await result.sideEffects();
        }
      }
      return { data };
    },
  };
}

const DAMAGE_TYPE_BREAK = Symbol('damage-type-break');

async function applyDamageTypeModifiers(ctx, ps, dmgMods) {
  for (const mod of dmgMods) {
    const key = `_${mod.name.replace(/\s+/g, '_')}_usedRound`;
    const round = getCurrentCombatRound(ctx.campaignName);
    // W11(a) single-shape read: the canonical { round, activeCreature } record.
    if (mod.oncePerTurn) {
      const storedLatch = getRuntimeValue(ps.name, key, ctx.campaignName);
      const latchRound = readLatchRound(storedLatch);
      // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
      // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
      // mirror): a corrupt stored latch resolves to a non-finite round (a non-
      // record face has no .round; a record's .round can be NaN/'abc'), and the
      // former `?.round === round` FAILED OPEN — the damage-type modifier re-
      // applied in the same round (a DECISION leak, not a NaN write — the stamp
      // side writes a finite round). FAIL CLOSED: loud console.error + this
      // lane's continue skip, ZERO writes (no token consume/clear, no modal, no
      // latch stamp), no refusal-log row (developer guard — a corrupt store is
      // NOT an already-used row). Finiteness, not typeof.
      if (!Number.isFinite(latchRound)) {
        console.error(`[attackRollPostDamage] Refusing damage-type modifier "${mod.name}" — stored round latch is not a finite number:`, ps.name, key);
        continue;
      }
      if (latchRound === round) continue;
    }
    const stored = getRuntimeValue(ps.name, 'empoweredStrikesDamageType', ctx.campaignName);
    if (stored) { ctx.attack.damageType = stored; setRuntimeValue(ps.name, 'empoweredStrikesDamageType', null, ctx.campaignName); return DAMAGE_TYPE_BREAK; }
    if (mod.options?.length > 0) {
      return await resolveDamageTypeModifierChoice(ctx, mod, ps);
    }
  }
  return undefined;
}

async function resolveDamageTypeModifierChoice(ctx, mod, ps) {
  const normalOption = mod.options.find(o => o.name !== 'Force');
  const forceOption = mod.options.find(o => o.name === 'Force');

  const cs = await getCombatContext(ctx.campaignName);
  const target = cs ? getTargetFromAttacker(cs, ps.name) : null;

  if (target && normalOption && forceOption) {
    const lower = normalOption.damageType.toLowerCase();
    const isImmune = target.immunities?.some(i => i.toLowerCase() === lower);
    const isResisted = target.resistances?.some(r => r.toLowerCase() === lower);

    if (isImmune || isResisted) {
      // fixpass#648 (site E — dead-assignment removal, #628 site-6 verdict class):
      // the former function-scope `let chosenType = normalOption?.damageType ||
      // ctx.attack.damageType` was DEAD — chosenType is read ONLY after the
      // overwrite below (the non-immune fall-through return never reads it).
      // Removed; the declaration now lives with its single reader.
      const chosenType = forceOption.damageType;
      ctx.attack.damageType = chosenType;
      const reason = isImmune ? 'immune to' : 'resists';
      addEntry(ctx.campaignName, {
        type: 'ability_use',
        characterName: ps.name,
        abilityName: mod.name,
        description: `${mod.name} — auto-selected ${chosenType} damage (${target.name} ${reason} ${normalOption.damageType})`,
        targetName: target.name,
      }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

      ctx.attack.damageType = chosenType;
      return {
        data: { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] },
        popup: `<b>${mod.name}</b><br/>${target.name} ${reason} ${normalOption.damageType} — using <b>${chosenType}</b>`,
      };
    }
  }

  return {
    data: { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])], _damageTypeModifier: mod },
    modal: { type: 'damageTypeChoice', props: { title: `${mod.name} — Damage Type`, types: mod.options.map(o => o.name) } },
  };
}

async function resolveUnarmedRiderOption(ctx, rider, ps, damage) {
  const optKey = `_${rider.name.replace(/\s+/g, '_')}_selectedOption`;
  const stored = getRuntimeValue(ps.name, optKey, ctx.campaignName);
  if (stored) {
    const opt = rider.options.find(o => o.name === stored);
    if (opt?.effect === 'damage_bonus') {
      // CLA-016 inert-rider family (fixpass#389): the disk rows (2024 feats.json
      // Unarmed Fighting — '1d6/1d8 + STR modifier') are TOKEN-form; diceRoller
      // rolls NdM/constants only, so the raw token string parses NULL and the
      // rider was inert for EVERY character regardless of sign. Resolve through
      // the shared automation token table first (the assassinate.js:37 /
      // celestialRevelation sibling idiom) — the #385 sign-aware fold rides the
      // resolver (a negative STR folds the authored '+' away → '1d6-3', never
      // the '+-' shape parseExpression rejects). A resolved face that still will
      // not roll is a corrupt row: loud refusal, never a fabricated default.
      // W6(a) ruling (test-maintain-gated.md, Wave 6 — REPLACEMENT SEMANTICS):
      // the disk feat text is literal ('1d6 plus your Strength modifier INSTEAD
      // OF the normal damage of an Unarmed Strike' — 2024 feats.json:3248), so
      // the rider roll REPLACES the normal unarmed-strike damage (formula/total/
      // rolls), it is never added to it. One canonical composition across both
      // lanes — the modal-handler twin is handleEnhancedUnarmedChoice in
      // useModalHandlers.js (same flip, same change).
      // Owner ruling 2026-12-19 [10] (Enhanced Unarmed Strike rider crit =
      // CRIT-DOUBLES — rules-faithful: crits double damage dice): the rider die
      // is part of THIS attack's damage dice, so a crit rolls it through the
      // canonical doubled dispatcher the base/sneak lanes use (rollBaseDamage /
      // sneakAttack — rollExpressionDoubled, single-set rolls, flat modifier
      // never doubled) and stamps the sheet-lane `*2` marker so the doubled die
      // is visible in the breakdown like every other doubled die. W6(a)
      // REPLACEMENT semantics are UNCHANGED: the crit-doubled rider roll still
      // replaces the base payload, never adds to it.
      const wasCrit = !!ctx.isCrit;
      const resolved = resolveDiceExpression(opt.damageExpression, ps);
      const rr = wasCrit ? rollExpressionDoubled(resolved) : rollExpression(resolved);
      if (rr) {
        damage.formula = `${wasCrit ? markCritDoubledGroups(resolved) : resolved} [${opt.damageType || 'same_as_weapon'}]`;
        damage.total = rr.total;
        damage.rolls = [...rr.rolls];
      } else {
        console.error(`[attackRollPostDamage] Unresolvable unarmed rider damage expression "${opt.damageExpression}" (resolved: "${resolved}")`);
      }
      setRuntimeValue(ps.name, optKey, null, ctx.campaignName);
    }
    return null;
  }
  if (rider.options?.length > 0) {
    // fixpass#391: the pause must CARRY the rider row — actionPipeline.js:55
    // spreads result.data onto the pause snapshot and applyPauseState copies
    // _attackRider onto pendingDamage, so the modal click routes to
    // handleEnhancedUnarmedChoice (InlineChoiceModals.jsx:159) instead of
    // falling through to handleGenericDamageTypeChoice, whose
    // `${formula} + ${bonusExpr}` composition reads weapon-hit-bonus payload
    // fields this pause lacks (the '+ undefined'/NaN face). Sibling idiom:
    // resolveDamageTypeModifierChoice's data: { ..., _damageTypeModifier }.
    return {
      data: { _attackRider: rider },
      modal: { type: 'damageTypeChoice', props: { title: `${rider.name} — Enhanced Unarmed Strike`, types: rider.options.map(o => o.name) } },
    };
  }
  return null;
}

export function buildDamageTypeModifiersStep() {
  return {
    name: 'damageTypeModifiers',
    subscribe: 'riders:applied',
    emit: 'dmg_type:modified',
    condition: (ctx) => ctx.attack?.weaponType === 'unarmed' && !!ctx.playerStats.automation?.passives,
    handler: async (ctx) => {
      const damage = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      const ps = ctx.playerStats;

      const dmgMods = ps.automation.passives.filter(a => a.type === 'damage_type_modifier' && a.trigger === 'unarmed_strike_hit');
      const modsOutcome = await applyDamageTypeModifiers(ctx, ps, dmgMods);
      if (modsOutcome && modsOutcome !== DAMAGE_TYPE_BREAK) return modsOutcome;

      const riders = ps.automation.passives.filter(a => a.type === 'attack_rider' && a.trigger === 'unarmed_strike_hit' && a.chooseOne && a.options?.length > 0);
      for (const rider of riders) {
        const key = `_${rider.name.replace(/\s+/g, '_')}_usedRound`;
        const round = getCurrentCombatRound(ctx.campaignName);
        // W11(a) single-shape read (converged with the Empowered arm above and
        // the modal writers — owner ruling 2026-12-19): the canonical
        // { round, activeCreature } record — readLatchRound's null leg keeps the
        // absent baseline byte-identical, and the finiteness gate below closes
        // the former fail-open leg (same gate comparison as the W11(a) read
        // above): an absent or corrupt store used to read undefined, which
        // never matches a round number, so the gate answered "not used" and the
        // rider re-applied in the same round.
        if (rider.oncePerTurn) {
          const storedLatch = getRuntimeValue(ps.name, key, ctx.campaignName);
          const latchRound = readLatchRound(storedLatch);
          // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY
          // FIX WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open
          // LATCH mirror): a corrupt stored latch resolves to a non-finite
          // round (a non-record face has no .round; a record's .round can be
          // NaN/'abc'), and the former `?.round === round` FAILED OPEN — the
          // rider re-applied with the round left unspent. FAIL CLOSED: loud
          // console.error + this lane's continue skip, ZERO writes (no selection
          // consume/clear, no modal, no latch stamp), no refusal-log row
          // (developer guard — a corrupt store is NOT an already-used row).
          // Finiteness, not typeof.
          if (!Number.isFinite(latchRound)) {
            console.error(`[attackRollPostDamage] Refusing unarmed rider "${rider.name}" — stored round latch is not a finite number:`, ps.name, key);
            continue;
          }
          if (latchRound === round) continue;
        }
        const outcome = await resolveUnarmedRiderOption(ctx, rider, ps, damage);
        if (outcome) return outcome;
      }

      return { data: { ...damage } };
    },
  };
}

export function buildOverchannelStep() {
  return {
    name: 'overchannel',
    subscribe: 'dmg_type:modified',
    emit: 'damage:ready',
    condition: (ctx) => ctx.overchannelActive && ctx.overchannelUseCount > 1,
    handler: async (ctx) => {
      const dicePerLevel = Math.max(2, ctx.overchannelUseCount);
      const totalDice = dicePerLevel * ctx.overchannelSpellLevel;
      const costFormula = `${totalDice}d12`;
      const r = rollExpression(costFormula);
      if (r) {
        // #52 family (Class-C — the fixpass#897 Contact Patron template, this
        // lane's self-target face): the step hardcoded `characters: null` into
        // the engine's PLAYER branch — findPlayerStatsForTarget (applyDamage.js
        // :1467 → :1360 `characters.find`) TypeErrors on the caster's own player
        // row. Forward the REAL party list — this file's canonical runtime-store
        // read (the :552 poison / :738 stalkers-flurry siblings, WITHOUT their
        // `|| []` fallback) — and refuse loudly if even THAT is absent: the
        // pipeline's null = abort (actionPipeline.js:36, the #1044 fix#69 token)
        // is the EXPLICIT lane stop ({ data: {} } would fire 'damage:ready' and
        // let proceedToDamage land unadjudicated damage), zero writes, no engine
        // call, never a fabricated list or a silent default.
        const characters = getRuntimeValue('characters', 'characters', ctx.campaignName);
        if (!Array.isArray(characters) || characters.length === 0) {
          console.error(`[attackRollPostDamage] Overchannel self-damage REFUSED for ${ctx.playerStats.name} — no character list to resolve the caster's own PLAYER row against (the engine's player branch requires the party list): zero writes, no damage applied, attack chain aborted.`);
          return null;
        }
        const cs = await loadCombatSummary(ctx.campaignName);
        // fixpass#651 (async-propagation trio site 3 — #460/#630 idiom): the engine
        // is ASYNC (applyDamage.js:1286) — un-awaited, `app` was a pending Promise
        // and the log row below ALWAYS stamped finalDamage: undefined (the
        // damage-reduction leg, LogRollEntry.jsx:251, never rendered for
        // overchannel rows). Awaited (the handler was already async), the row
        // stamps the RESOLVED engine value and lands AFTER the engine's own
        // hp_change — the #630 class-level ordering consequence (the engine's
        // self-persist + serialized write queue converge).
        const app = await applyDamageToTarget(cs, ctx.playerStats.name, r.total, ['Necrotic'], { campaignName: ctx.campaignName, characters, ignoreResistance: true, attackerName: ctx.playerStats.name });
        addEntry(ctx.campaignName, { type: 'roll', characterName: ctx.playerStats.name, rollType: 'overchannel-damage', name: 'Overchannel', formula: costFormula, rolls: r.rolls, total: r.total, modifier: r.modifier, damageType: 'Necrotic', targetName: ctx.playerStats.name, finalDamage: app?.finalDamage, note: 'Overchannel self-damage (ignores resistance/immunity)' }).catch((e) => { console.error("[damagePipeline] Error:", e); });
        return { data: {} };
      }
      // #1044-attack-twin no-free-ride (fix#70 recipe mirrored to the attack lane):
      // rollBaseDamage (attackRollDamageCalc.js :85-88) already maximized the base dice
      // upstream and every rider step since has stacked totals onto ctx — a cost-roll
      // null that still returned { data: {} } here fired 'damage:ready' and let
      // proceedToDamage land the maximized bonus with ZERO necrotic self-damage paid
      // (public/data/2024/classes.json Wizard lv14: "take 2d12 Necrotic damage per level
      // of spell slot immediately after casting"). Clean seam to strip: re-roll the BASE
      // formula with the same crit-aware dispatcher rollBaseDamage would have used
      // without overchannel (:88 — overchannel beats crit upstream, so a refused
      // overchannel hands back the crit-doubled base it suppressed, never a plain
      // roll). Loud-reject console.error + playbook §5 refusal log (a skip MUST log).
      // No latch burns — overchannel is neither sorcery-point nor once-per-turn; the
      // escalating overchannelUseCount is owned upstream by computeOverchannel.
      // Base re-roll null (only a mutated ctx.formula can — the maximized roll
      // succeeded upstream) — nothing honest to hand proceedToDamage → fix#69
      // null = abort (actionPipeline.js:36 breaks the chain; { data: {} } would continue it).
      console.error(`[attackRollPostDamage] Overchannel cost roll failed (${costFormula}) — refusing uncosted maximized bonus`);
      const base = ctx.isCrit ? rollExpressionDoubled(ctx.formula) : rollExpression(ctx.formula);
      addEntry(ctx.campaignName, {
        type: 'automation',
        characterName: ctx.playerStats.name,
        automationType: 'overchannel_refused',
        abilityName: 'Overchannel',
        note: 'overchannel_refused',
        reason: `cost roll failed (${costFormula})`,
        description: base
          ? `Overchannel refused (cost roll failed: ${costFormula}) — maximized bonus stripped, attack lands at base dice for ${base.total}. No necrotic self-damage rolled.`
          : `Overchannel refused (cost roll failed: ${costFormula}) and base damage (${ctx.formula}) could not be rolled — attack aborted, no damage applied.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
      if (!base) return null;
      return {
        data: {
          formula: ctx.formula,
          total: base.total,
          rolls: base.rolls,
          modifier: base.modifier,
          overchannelActive: false,
          overchannelRefused: true,
        },
      };
    },
  };
}

function computePoisonSaveDc(playerStats) {
  const dexMod = playerStats.abilities?.find(a => a.name === 'Dexterity')?.bonus ?? 0;
  const intMod = playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus ?? 0;
  return 8 + Math.max(dexMod, intMod) + (playerStats.proficiency || 0);
}

function poisonSavePromptData(ctx, lastAttack, targetName, saveDc) {
  return {
    targetName: targetName,
    saveType: 'CON',
    saveDc: saveDc,
    attackerName: ctx.playerStats.name,
    // fixpass#628 (||-face sweep — no-fallback law on display faces, #469
    // absent-face precedent): the old `|| '1d8'` / `|| 'slashing'` /
    // `|| 'Weapon'` literals fabricated prompt-copy legs whenever the
    // lastAttack fields were absent — the pipeline stamps lastAttack.
    // damageFormula from context.autoDamageFormula (weapon attacks never set
    // it, so '1d8+0' fired on EVERY weapon poison prompt) and damageType rides
    // two key names across lastAttack writers (null when neither is authored).
    // The fabrications landed in the save-prompt modal copy (buildSaveStakesLine)
    // AND the durable save_result ledger row (buildSaveResultEntry's truthy
    // gates stamped damageFormula/damageType/sourceName). The honest absent
    // face is null — the save-prompt lane's OWN normalization (buildPromptPayload
    // damageFormula/damageType/sourceName `|| null`) and every consumer
    // (stakes line, outcome row) already handle null gracefully. The
    // `primaryDamage || 0` leg stays: absent raw damage = 0 is the numeric
    // default class (#480 tempHp idiom), not a rule fabrication.
    damageFormula: lastAttack.damageFormula ? `${lastAttack.damageFormula}+${lastAttack.modifier || 0}` : null,
    damageType: lastAttack.damageType || lastAttack.primaryDamageType || null,
    rawDamage: lastAttack.primaryDamage || 0,
    sourceName: lastAttack.attackName || null,
  };
}

async function requestPoisonedWeaponsSave(ctx) {
  const poisonedActive = getRuntimeValue(ctx.playerStats.name, 'poisonedWeaponsActive', ctx.campaignName);
  if (!poisonedActive) return { saveResult: null, saveDc: 0 };
  const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
  if (!lastAttack?.hit) return { saveResult: null, saveDc: 0 };

  const targetName = lastAttack.targetName;
  const saveDc = computePoisonSaveDc(ctx.playerStats);

  const promptData = poisonSavePromptData(ctx, lastAttack, targetName, saveDc);
  const { promise } = createSaveListener(ctx.campaignName, promptData);

  addEntry(ctx.campaignName, {
    type: 'save_result',
    characterName: ctx.playerStats.name,
    targetName: targetName,
    saveType: 'CON',
    saveDc: saveDc,
    // fixpass#648 (site B — display-literal fabrication, #628 sites 1-3 family):
    // the old `${lastAttack.damageType || 'weapon'}` fabricated a 'weapon' damage
    // type whenever the recorded attack carried none — 'weapon' is not a damage
    // type in this engine. Honest absent face per the landed poisonSavePromptData
    // pattern: the prompt's OWN null-absent damageType (same lastAttack read, two
    // key names across writers) — the type leg reads that same value (single
    // source) and is gated out when absent (the logSaveLapsed optional-copy-leg
    // idiom); the present face is byte-identical.
    description: `Poisoned weapon: ${targetName} must make a DC ${saveDc} CON save or take ${promptData.damageType ? `${promptData.damageType} ` : ''}damage plus 2d8 Poison damage and gain the Poisoned condition until the end of your next turn.`,
    success: null,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

  const saveResult = await promise;

  setRuntimeValue(ctx.playerStats.name, 'poisonedWeaponsActive', null, ctx.campaignName);

  if (saveResult && !saveResult.success) {
    ctx.autoDamageSecondaryFormula = '2d8';
    ctx.autoDamageSecondaryName = 'Poison';
    ctx.autoDamageSecondaryDamageType = 'Poison';
  }

  return { saveResult, saveDc };
}

function applyPoisonHpDamage(targetName, actualPoisonDamage, isPlayer, creature, campaignName) {
  if (isPlayer) {
    const storedCurrentHp = getRuntimeValue(targetName, 'currentHitPoints');
    const oldHp = Number(storedCurrentHp ?? 0);
    // Validate-first guard (NaN-GATE family idiom, #371 pattern): a corrupt
    // currentHitPoints bucket rides `?? 0` untouched (it only catches null/
    // undefined) into `Math.max(0, oldHp - damage)`, re-stamping NaN on the
    // SAME bucket ('abc' − x is NaN; bounded — no cross-bucket amplification).
    // Single-operand: the `?? 0` default leg is provably finite, so non-finite
    // can ONLY be a corrupt stored bucket. Refuse loudly naming the defect, the
    // leg's own refusal BEFORE any write (no tempHp decrement, no HP write —
    // ZERO writes; poison damage is never silently consumed by a corrupt-faced
    // target), no log row. Finite faces (numeric strings included) are
    // untouched — this checks finiteness, not typeof.
    if (!Number.isFinite(oldHp)) {
      console.error('[attackRollPostDamage] Refusing poison HP damage — stored currentHitPoints bucket is not a finite number:', targetName, storedCurrentHp);
      return;
    }
    const currentTempHp = Number(getRuntimeValue(targetName, 'tempHp', campaignName) || 0);
    let damageAfterTempHp = actualPoisonDamage;
    if (currentTempHp > 0) {
      const absorbed = Math.min(damageAfterTempHp, currentTempHp);
      damageAfterTempHp -= absorbed;
      setRuntimeValue(targetName, 'tempHp', currentTempHp - absorbed, campaignName);
    }
    const newHp = Math.max(0, oldHp - damageAfterTempHp);
    setRuntimeValue(targetName, 'currentHitPoints', newHp, campaignName);
  } else {
    // Absent-entry refusal (fixpass#396 — this leg's CRASH face, a DISTINCT
    // defect class from the #384 non-finite VALUE face guarded below): the
    // lookup is `cs?.creatures?.find(c => c.name === targetName)`
    // (rollAndResolvePoisonDamage) — optional-chained, so an absent name
    // arrives as `creature === undefined` with `isPlayer === false`, and the
    // raw `creature.currentHp` read below USED TO throw a TypeError that
    // actionPipeline's runner (no try/catch, :35) propagated as an unhandled
    // rejection, stalling the mastery tail. The absence paths are real and
    // caller-UNguarded: SP-114 summon vanish (vanishSummonAtZeroHp splices a
    // spell-summoned 0-HP entry off the board inside the MAIN damage lane —
    // proceedWithDamage runs before this indefinite-wait save resolves), GM
    // removal/rename/board-clear during the save prompt's indefinite
    // adjudication, and the free-write change-data lane (combatSummary answers
    // every origin — #384's census's one corrupt source, same lane for an
    // absent row). applyFailedPoisonSaveOutcome guards only `!targetName`;
    // the sibling damage seam (applyDamageToTarget) carries the explicit
    // entry-admission (`if (!creature) return null`), and this lane's own
    // addCondition leg no-ops on absence — the contract checks presence at the
    // damage seam, it never assumes it. Honest shape per the NaN-GATE family:
    // loud refusal naming the defect and the holder, BEFORE any read/write
    // (ZERO writes — an absent entry has nothing to stamp; the dose is never
    // silently consumed), no log row. The caller's claim legs are SUPPRESSED on
    // this face (#396 follow-on 1 — adjudicated): applyFailedPoisonSaveOutcome's
    // absent branch keeps THIS loud refusal as the trace and replaces the claims
    // with one honest row; the corrupt-VALUE faces keep the #377/#384 shape.
    if (!creature) {
      console.error('[attackRollPostDamage] Refusing poison HP damage — combatSummary entry absent for target:', targetName);
      return;
    }
    const storedCurrentHp = creature.currentHp;
    const oldHp = Number(storedCurrentHp ?? 0);
    // Validate-first guard (NaN-GATE family idiom, #377 twin — the MONSTER leg
    // of the SAME function's player leg; holder-combatSummary twin of the
    // hpModifier monster leg's fix#337S stamp): this leg read the combatSummary
    // entry's currentHp RAW (no coercion, no finiteness check), so a non-finite
    // face ('abc'/NaN/Infinity) flowed into `Math.max(0, oldHp - damage)` and
    // re-stamped NaN on the SAME entry. The entry is an IN-MEMORY board row —
    // bounded, no cross-bucket/runtime-store amplification; every in-app writer
    // gates the face (canonical-data bake, parseInt-clamped GM input, finite
    // arithmetic), so the corrupt face is deliverable only through the
    // free-write change-data lane. Single-operand: the `?? 0` default leg is
    // provably finite, so non-finite can ONLY be a corrupt entry face. Refuse
    // loudly naming the defect, the holder and the stored face; the leg's own
    // refusal BEFORE the write (ZERO writes — the entry keeps its corrupt byte,
    // never re-stamped NaN; the poison dose is never silently consumed), no log
    // row. The caller's dose/record/condition legs still run — the #377
    // player-leg trace's refusal shape. Finite faces (numeric strings included)
    // are untouched — this checks finiteness, not typeof.
    if (!Number.isFinite(oldHp)) {
      console.error('[attackRollPostDamage] Refusing poison HP damage — combatSummary currentHp is not a finite number:', targetName, storedCurrentHp);
      return;
    }
    creature.currentHp = Math.max(0, oldHp - actualPoisonDamage);
  }
}

function resolvePoisonTargetDefenses(creature, characters, targetName, isPlayer) {
  const playerComputed = isPlayer
    ? (characters.find(c => (typeof c === 'string' ? c : c.name) === targetName)?.computedStats || characters.find(c => (typeof c === 'string' ? c : c.name) === targetName))
    : null;
  const resistances = isPlayer ? (playerComputed?.resistances || []) : (creature?.resistances || []);
  const immunities = isPlayer ? (playerComputed?.immunities || []) : (creature?.immunities || []);
  return { resistances, immunities };
}

function computePoisonDamageVsDefenses(poisonDamage, resistances, immunities) {
  if (immunities.includes('Poison')) return 0;
  if (resistances.includes('Poison')) return Math.max(0, Math.ceil(poisonDamage / 2));
  return Math.max(0, poisonDamage);
}

async function recordPoisonSecondaryDamage(ctx, actualPoisonDamage) {
  const existing = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
  if (!existing) return;
  existing.secondaryDamage = actualPoisonDamage;
  existing.secondaryDamageType = 'Poison';
  existing.actualDamage = (existing.actualDamage || 0) + actualPoisonDamage;
  await setRuntimeValue('campaign', 'lastAttack', existing, ctx.campaignName);
}

function buildPoisonOutcomeDescription(targetName, saveDc, primaryDmg, primaryType, actualPoisonDamage) {
  const totalDmg = primaryDmg + actualPoisonDamage;
  let desc = `<strong>${targetName}</strong> failed the CON save (DC ${saveDc}).`;
  if (primaryDmg > 0) {
    // fixpass#648 (site A consumer — null-honest type gate): the type leg drops
    // when the attack's damage type is unrecorded; present face byte-identical.
    const typeLeg = primaryType ? ` ${primaryType}` : '';
    desc += `<br/>Took <strong>${primaryDmg}${typeLeg}</strong> + <strong>${actualPoisonDamage} Poison</strong> = <strong>${totalDmg} total damage</strong>.`;
  } else {
    desc += `<br/>Took <strong>${actualPoisonDamage} Poison damage</strong>.`;
  }
  desc += `<br/><br/><em>Condition lasts until the end of your next turn.</em>`;
  return desc;
}

function rollAndResolvePoisonDamage(cs, targetName, campaignName) {
  const rollResult = rollExpression('2d8');
  // run2#2266 no-fallback refusal (no-fallback constitution / #1044 loud-refusal
  // idiom): this site carried `rollResult?.total || 7` — a fabricated default
  // asserting 7 poison damage that was never rolled. Reachability trace: the
  // formula is a hardcoded '2d8' literal and parseExpression always accepts it
  // (sides >= 1, no modifier), so the null face is unreachable in production
  // today — the `|| 7` leg was a dead default. It is still the defect class the
  // no-fallback law forbids: ANY null face (a future data-driven formula, a
  // mutated roller) would convert into a fabricated 7-damage claim — HP write,
  // lastAttack secondary stamp, ability_use row and popup all asserting damage
  // that was never rolled (log honesty: a log row must not claim a falsehood).
  // The falsy-total face went the same way: an honest 0 total (legal for
  // '0d8'-shaped formulas — diceRoller's zero-count dice stay legal) would ALSO
  // have been replaced by 7. Refuse loudly at the roll site and return the
  // abort shape — the caller replaces the claims with ONE honest row
  // (absent-face canon, fixpass#396/#469), zero damage writes.
  if (!rollResult) {
    console.error('[attackRollPostDamage] Refusing poison dose — 2d8 dose roll returned null (no fabricated default):', targetName);
    return null;
  }
  const poisonDamage = rollResult.total;
  const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
  const creature = cs?.creatures?.find(c => c.name === targetName);
  const isPlayer = creature?.type === 'player';
  const { resistances, immunities } = resolvePoisonTargetDefenses(creature, characters, targetName, isPlayer);
  const actualPoisonDamage = computePoisonDamageVsDefenses(poisonDamage, resistances, immunities);
  return { creature, isPlayer, poisonDamage, actualPoisonDamage };
}

async function applyFailedPoisonSaveOutcome(ctx, saveDc) {
  const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
  const targetName = lastAttack?.targetName;
  if (!targetName) return;

  const cs = await loadCombatSummary(ctx.campaignName);
  const poison = rollAndResolvePoisonDamage(cs, targetName, ctx.campaignName);

  // run2#2266 null-roll face — claims SUPPRESSED (absent-face canon, #396
  // follow-on 1): the dose was never rolled, so there is nothing honest to
  // write, stamp, condition or claim. The roll site's loud refusal stays the
  // trace (console.error, zero writes) and ONE honest row replaces the claims.
  // The dose-clear already happened upstream (requestPoisonedWeaponsSave spent
  // the feature when the save resolved) — it is the only write on this face.
  // The corrupt-VALUE faces keep the landed #377/#384 shape untouched.
  if (!poison) {
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Poisoned Weapons',
      description: `Poison dose on ${targetName} — target failed CON save (DC ${saveDc}) but the 2d8 dose roll failed; poison dose refused — no poison damage dealt, no Poisoned condition applied.`,
      targetName: targetName,
    }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
    return;
  }

  const { creature, isPlayer, actualPoisonDamage } = poison;

  // fixpass#396 follow-on 1 (lane canon, adjudicated at dispatch): the ABSENT
  // face — the caller's CLAIM legs must not claim against a target that is not
  // on the board. The landed #377/#384 refusal shape keeps the caller's legs
  // when the HP-write leg refuses on a CORRUPT-VALUE face because there the
  // arithmetic was meaningful: the target is present, the save was genuinely
  // adjudicated, the dose resolved against the entry's real
  // resistances/immunities, and the condition leg actually applies (the entry
  // exists). The absent face is a different class: the lookup optional-chains
  // to undefined, defenses resolve against empty arrays, the HP-write leg
  // refuses (nothing dealt), and addCondition's own absence handling no-ops
  // (nothing gained) — yet the popup + ability_use row would still claim "took
  // X Poison damage … and gained Poisoned condition," and
  // recordPoisonSecondaryDamage would stamp the dose onto lastAttack: the dose
  // silently consumed into the campaign record — the very thing the refusal
  // shape exists to prevent (the stamp is read by damageRollback's
  // counter-spell heal leg and Superior Hunter's Defense's secondary-type
  // selection). Log-honesty law: a log row must not claim a falsehood.
  // Suppression: applyPoisonHpDamage's own absence fence stays the loud trace
  // (console.error, zero writes) and ONE honest row replaces the claims. The
  // corrupt-VALUE faces keep the landed #377/#384 shape untouched.
  if (!creature) {
    applyPoisonHpDamage(targetName, actualPoisonDamage, isPlayer, creature, ctx.campaignName);
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Poisoned Weapons',
      description: `Poison dose on ${targetName} — target failed CON save (DC ${saveDc}) but ${targetName} is absent from combatSummary; poison dose refused — no poison damage dealt, no Poisoned condition applied.`,
      targetName: targetName,
    }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
    return;
  }

  if (actualPoisonDamage > 0) {
    applyPoisonHpDamage(targetName, actualPoisonDamage, isPlayer, creature, ctx.campaignName);
    await recordPoisonSecondaryDamage(ctx, actualPoisonDamage);
  }

  const conditionDef = { key: 'poisoned', label: 'Poisoned' };
  addCondition({ combatSummary: cs, creatureName: targetName, conditionDef, dc: saveDc, ability: 'CON', getRuntimeValue, setRuntimeValue, campaignName: ctx.campaignName, playerStats: ctx.playerStats });

  const primaryDmg = lastAttack?.primaryDamage || 0;
  // fixpass#648 (site A — display-literal fabrication, #628 sites 1-3 family):
  // the old `|| 'weapon'` fabricated a 'weapon' damage type on every face where
  // the un-awaited proceedWithDamage handoff had not yet stamped
  // primaryDamageType (the common race face) or the attack carried no type —
  // 'weapon' is not a damage type in this engine. Honest absent face: null via
  // the canonical two-key fold (poisonSavePromptData's own read — damageType
  // rides two key names across lastAttack writers); both consumers (the popup
  // builder + the ability_use row) gate the type leg so null never renders.
  // The `primaryDamage || 0` numeric leg stays (#480 numeric-default class).
  const primaryType = lastAttack?.damageType || lastAttack?.primaryDamageType || null;
  ctx.setPopupHtml?.({
    type: 'automation_info',
    name: 'Poisoned Weapons',
    description: buildPoisonOutcomeDescription(targetName, saveDc, primaryDmg, primaryType, actualPoisonDamage),
  });

  // fixpass#483 (immune-face honesty — the no-fallback law's falsy-conflation
  // class, the significant sibling of #480's `|| 7` fabrication and #469's
  // absent-face suppression): this row carried `took ${actualPoisonDamage ||
  // poisonDamage} Poison damage`. On the IMMUNE face (actualPoisonDamage = 0 —
  // computePoisonDamageVsDefenses returns 0 for a Poison-immune target;
  // immunity is a core mechanic, REACHABLE) `0 || poisonDamage` falls through
  // to the RAW rolled dose: the row claimed a dose the engine never dealt —
  // the HP write and the lastAttack secondary stamp are BOTH gated by
  // `actualPoisonDamage > 0` and SKIP on this face. Log-honesty law: a log row
  // must not claim a falsehood. The normal (damage-dealt) face stays
  // byte-identical (actualPoisonDamage > 0 ⇒ the `||` leg never fired). The
  // zero-actual face now claims what ACTUALLY happened — 0 poison damage,
  // resisted — while still claiming the Poisoned condition, which addCondition
  // DOES apply here (the condition leg is unconditional and the #469 absent
  // fence already returned above). The popup was already honest (it claims
  // actualPoisonDamage, never the raw dose).
  const poisonDamageClaim = actualPoisonDamage > 0
    ? `${actualPoisonDamage} Poison damage`
    : '0 Poison damage — resisted';

  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Poisoned Weapons',
    // fixpass#648 (site A consumer — null-honest type gate, same idiom as the
    // popup builder): the type word drops when the attack's damage type is
    // unrecorded; the numeric claim stays (#480 numeric-default class); present
    // face byte-identical.
    description: `Poison dose triggered on ${targetName} — target failed CON save (DC ${saveDc}), took ${poisonDamageClaim} (plus ${primaryDmg}${primaryType ? ` ${primaryType}` : ''} damage) and gained Poisoned condition.`,
    targetName: targetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

export function buildProceedToDamageStep() {
  return {
    name: 'proceedToDamage',
    subscribe: 'damage:ready',
    emit: 'damage:applied',
    condition: (ctx) => ctx.formula != null,
    handler: async (ctx) => {
      const { saveResult, saveDc } = await requestPoisonedWeaponsSave(ctx);

      ctx.proceedWithDamage({ attack: ctx.attack, formula: ctx.formula, total: ctx.total, rolls: ctx.rolls, modifier: ctx.modifier, critLabels: ctx.critLabels, pipelineCtx: ctx });

      if (saveResult && !saveResult.success) {
        await applyFailedPoisonSaveOutcome(ctx, saveDc);
      }

      return { data: { _done: true } };
    },
  };
}

// bug-sheet-attack-shield-bash-rider-drops-weapon-damage: the Shield Bash
// rider used to arm its STR save prompt inside the PRE-damage featureRiders
// loop and await it there, so a staged-HIT `Done` committed zero weapon
// damage — the hp_change only landed after the whole save→chooser chain, and
// a prompt Dismiss (never resolved per the savePrompt dismiss doctrine)
// stranded the committed hit forever. The rider now adjudicates HERE, on the
// dedicated post-damage seam: proceedToDamage has already landed the hit's
// own synchronous hp_change row; this step only mounts the push/prone save
// chain and skips cleanly (dismissed prompt, or chooser Skip/Apply → resume)
// without ever holding base damage hostage. A null module result (no
// shield-bash passive) must NOT abort the chain (actionPipeline runner
// breaks on null) — it degrades to { data: {} } like the cleave/tactical
// siblings.
export function buildShieldBashRiderStep() {
  return {
    name: 'shieldBashRider',
    subscribe: 'damage:applied',
    emit: 'bash:resolved',
    condition: shieldBash.condition,
    handler: async (ctx) => {
      const data = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      const result = await shieldBash.handler(ctx, data);
      return result || { data: {} };
    },
  };
}

export function buildStalkersFlurryPostDamageStep() {
  return {
    name: 'stalkersFlurryPostDamage',
    subscribe: 'bash:resolved',
    emit: 'cleave:check',
    condition: (ctx) => !!ctx.playerStats.automation?.passives,
    handler: async (ctx) => {
      const secondaryTarget = getRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrikeTarget', ctx.campaignName);
      const pending = getRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrike', ctx.campaignName);
      if (pending && secondaryTarget && ctx.total > 0) {
        ctx.setPopupHtml?.(null);
        ctx.setAttackRiderModal?.(null);
        const cs = await getCombatContext(ctx.campaignName);
        const characters = getRuntimeValue('characters', 'characters', ctx.campaignName) || [];
        applyDamageToTarget(cs, secondaryTarget, ctx.total, [ctx.attack.damageType], { campaignName: ctx.campaignName, characters: characters, ignoreResistance: false, attackerName: ctx.playerStats.name, suppressHpLog: false, ...{ isAutoCrit: ctx.isCrit } });
        await addEntry(ctx.campaignName, {
          type: 'ability_use',
          characterName: ctx.playerStats.name,
          abilityName: "Stalker's Flurry - Sudden Strike",
          description: `Sudden Strike: ${ctx.total} damage to ${secondaryTarget} (same as primary attack).`,
        }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
        setRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrike', null, ctx.campaignName);
        setRuntimeValue(ctx.playerStats.name, 'pendingSuddenStrikeTarget', null, ctx.campaignName);
      }
      return { data: {} };
    },
  };
}

// Ledger #1031 dead-code audit: the former `creature.type === 'player'` branch
// (runtime-store HP lookup) was unreachable — every caller routes through
// cleaveCandidateEligible, which byte-excludes players before this runs.
function resolveCleaveCreatureHp(creature) {
  if (!creature) return { currentHp: 0, maxHp: 0 };
  return { currentHp: creature.currentHp ?? creature.maxHp, maxHp: creature.maxHp };
}

// WM-001: Cleave targets a second creature — never the attacker, never the
// already-hit first target, never an ally (player), never a dead creature.
// Gridless boards cannot gate adjacency (phantom/tokenless targets cannot be
// ranged — playbook §5 lenient); token positions on a map get the RAW 5-ft
// of-first + within-reach gates.
function cleaveCandidateEligible(c, attackerName, firstTargetName) {
  if (!c || c.name === attackerName || c.name === firstTargetName) return false;
  if (c.type === 'player') return false;
  return true;
}

async function collectCleaveSecondTargets(ctx, cs, lastAttack, firstTarget) {
  const attackerName = ctx.playerStats.name;
  const firstTargetName = lastAttack.targetName;
  const hasMapPositions = !!ctx.playerStats?.mapName && !!firstTarget?.position;
  if (!hasMapPositions) {
    return cs.creatures
      .filter(c => cleaveCandidateEligible(c, attackerName, firstTargetName))
      .map(c => ({ ...c, ...resolveCleaveCreatureHp(c) }))
      .filter(c => c.currentHp > 0);
  }
  const reach = 8;
  const secondTargets = [];
  for (const c of cs.creatures) {
    if (!cleaveCandidateEligible(c, attackerName, firstTargetName)) continue;
    const nearFirst = await isWithinRange(firstTarget.name, c.name, 5);
    const nearAttacker = await isWithinRange(attackerName, c.name, reach);
    if (!nearFirst || !nearAttacker) continue;
    const resolved = { ...c, ...resolveCleaveCreatureHp(c) };
    if (!(resolved.currentHp > 0)) continue;
    secondTargets.push(resolved);
  }
  return secondTargets;
}

function rollCleaveAttack(ctx, targetAc) {
  const abilityName = ctx.playerStats?.abilities?.[0]?.name || 'STR';
  const ability = ctx.playerStats?.abilities?.find(a => a.name === abilityName);
  const abilityMod = ability?.bonus || 0;
  const attackBonus = abilityMod + (ctx.playerStats.proficiency || 0);
  const d20Roll = Math.floor(Math.random() * 20) + 1;
  const totalRoll = d20Roll + attackBonus;
  return { d20Roll, attackBonus, totalRoll, hit: totalRoll >= targetAc };
}

function logCleaveAttackRoll(ctx, cleaveTargetName, roll, targetAc) {
  addEntry(ctx.campaignName, {
    type: 'roll',
    characterName: ctx.playerStats.name,
    rollType: 'attack',
    name: `${ctx._cleaveAttackInfo.attackName} (Cleave)`,
    rolls: [roll.d20Roll],
    total: roll.d20Roll,
    bonus: roll.attackBonus,
    bonusDetail: `(+${roll.attackBonus} to hit)`,
    targetName: cleaveTargetName,
    targetAc,
    effectiveAc: targetAc,
    hit: roll.hit,
    isAutoMiss: false,
    isCrit: false,
  }).catch((e) => { console.error('[attackRollPostDamage:log-error]', e); });
}

function resolveCleaveHit(ctx, cleaveTargetName, cleaveFormula, damageResult) {
  const context = {
    targetName: cleaveTargetName,
    damageType: ctx._cleaveAttackInfo.damageType,
    attackerName: ctx.playerStats.name,
  };
  ctx.rollDamage({ name: `${ctx._cleaveAttackInfo.attackName} (Cleave)`, formula: cleaveFormula, total: damageResult.total, rolls: damageResult.rolls, modifier: 0, context: context });
  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Cleave',
    description: `${ctx.playerStats.name} used Cleave on ${ctx._cleaveAttackInfo.attackName} against ${cleaveTargetName}`,
    targetName: cleaveTargetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

function resolveCleaveMiss(ctx, cleaveTargetName, cleaveFormula) {
  const context = {
    targetName: cleaveTargetName,
    damageType: ctx._cleaveAttackInfo.damageType,
    attackerName: ctx.playerStats.name,
    isAutoMiss: true,
  };
  ctx.rollDamage({ name: `${ctx._cleaveAttackInfo.attackName} (Cleave)`, formula: cleaveFormula, total: 0, rolls: [], modifier: 0, context: context });
  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Cleave',
    description: `${ctx.playerStats.name} used Cleave on ${ctx._cleaveAttackInfo.attackName} against ${cleaveTargetName} — Miss`,
    targetName: cleaveTargetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

async function consumeCleaveLatch(ctx) {
  const latched = await checkOncePerTurn('Cleave', CLEAVE_LATCH_KEY, ctx.playerStats.name, ctx.campaignName);
  if (latched) {
    logCleaveBlocked(ctx, ctx._cleaveAttackInfo?.lastTargetName);
    ctx.setSecondaryTargetModal?.(null);
    return true;
  }
  await markOncePerTurn('Cleave', CLEAVE_LATCH_KEY, ctx.playerStats, ctx.campaignName);
  return false;
}

async function handleCleaveTargetSelected(ctx, cleaveTargetName) {
  if (!cleaveTargetName || !ctx.rollDamage) return;
  // fixpass#628 (||-face sweep — no-fallback law): the old
  // `ctx._cleaveAttackInfo?.damageFormula || '0'` rolled a fabricated '0'
  // formula whenever the recorded attack carried no damage formula — the
  // pipeline stamps lastAttack.damageFormula from context.autoDamageFormula
  // (weapon attacks never set it), so EVERY weapon cleave rolled the '0'
  // face: a 0-damage cleave claim (roll row formula '0', popup '0 damage')
  // the engine never resolved. Refuse BEFORE the once-per-turn latch — WM-001
  // consumes on the attack being made, and a refused cleave made none
  // (burning the latch would log a false "already used this turn" on the next
  // selection) — and before any roll: loud refusal + ONE honest row (#480
  // absent-face canon), zero damage claims.
  const cleaveFormula = ctx._cleaveAttackInfo?.damageFormula;
  if (!cleaveFormula) {
    console.error('[attackRollPostDamage] Refusing Cleave — the recorded attack carries no damageFormula (no fabricated \'0\' roll):', cleaveTargetName);
    addEntry(ctx.campaignName, {
      type: 'ability_use',
      characterName: ctx.playerStats.name,
      abilityName: 'Cleave',
      description: `Cleave against ${cleaveTargetName} refused — the attack's damage formula is not recorded; no cleave damage rolled, once-per-turn use not consumed.`,
      targetName: cleaveTargetName,
    }).catch((e) => { console.error('[attackRollPostDamage:log-error]', e); });
    ctx.setSecondaryTargetModal?.(null);
    return;
  }
  if (await consumeCleaveLatch(ctx)) return;

  const combatSummary = await getCombatContext(ctx.campaignName);
  const target = combatSummary?.creatures?.find(c => c.name === cleaveTargetName);
  const targetAc = target?.ac || 0;
  const roll = rollCleaveAttack(ctx, targetAc);
  const damageResult = roll.hit ? rollExpression(cleaveFormula) : null;

  ctx.setSecondaryTargetModal?.(null);
  logCleaveAttackRoll(ctx, cleaveTargetName, roll, targetAc);

  if (roll.hit && damageResult) {
    resolveCleaveHit(ctx, cleaveTargetName, cleaveFormula, damageResult);
    return;
  }
  resolveCleaveMiss(ctx, cleaveTargetName, cleaveFormula);
}

export function buildCleaveMasteryStep() {
  return {
    name: 'cleaveMastery',
    subscribe: 'cleave:check',
    emit: 'cleave:done',
    condition: (ctx) => !!ctx.setSecondaryTargetModal && ctx.attack?.name && ctx.playerStats?.automation,
    handler: async (ctx) => {
      const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
      if (!lastAttack?.hit) return { data: {} };

      const available = collectWeaponMastery(lastAttack.attackName, ctx.playerStats);
      if (!available) return { data: {} };
      const allMasteries = [available.baseMastery, ...(available.extraMasteries || [])].filter(Boolean);
      if (!allMasteries.includes('Cleave')) return { data: {} };

      const latched = await checkOncePerTurn('Cleave', CLEAVE_LATCH_KEY, ctx.playerStats.name, ctx.campaignName);
      if (latched) {
        logCleaveBlocked(ctx, lastAttack.targetName);
        return { data: {} };
      }

      const cs = await loadCombatSummary(ctx.campaignName);
      const firstTarget = cs?.creatures?.find(c => c.name === lastAttack.targetName);
      const secondTargets = await collectCleaveSecondTargets(ctx, cs, lastAttack, firstTarget);
      if (secondTargets.length === 0) return { data: {} };

      const cleaveDamageFormula = lastAttack.damageFormula
        ? lastAttack.damageFormula.replace(/\+\s*\d+/g, '').trim()
        : lastAttack.damageFormula;

      ctx._cleaveAttackInfo = {
        attackName: lastAttack.attackName,
        damageFormula: cleaveDamageFormula || lastAttack.damageFormula,
        damageType: lastAttack.damageType || 'same_as_weapon',
        lastTargetName: lastAttack.targetName,
      };

      ctx.setSecondaryTargetModal?.({
        title: 'Cleave — Choose Second Target',
        targets: secondTargets,
        onTargetSelected: (cleaveTargetName) => handleCleaveTargetSelected(ctx, cleaveTargetName),
        onSkip: () => ctx.setSecondaryTargetModal?.(null),
        featureDescription: 'On a hit, the second creature takes weapon damage (no ability modifier to damage unless negative). Once per turn.',
      });

      return {
        data: { _cleavePending: true },
        modal: { type: 'cleaveTargetSelection', props: { title: 'Cleave — Choose Second Target', targets: secondTargets } },
      };
    },
  };
}

function collectTacticalMasteries(available) {
  const choiceMasteries = available.choiceMasteries || [];
  const replaceOptions = available.replaceMasteryOptions || [];
  const modalOptions = replaceOptions.length > 0 ? replaceOptions : choiceMasteries;
  const allMasteries = [available.baseMastery, ...(available.extraMasteries || [])].filter(Boolean);
  const autoApplyMasteries = allMasteries.filter(m => !['Graze', 'Topple', 'Nick', ...choiceMasteries, ...replaceOptions].includes(m));
  return { choiceMasteries, modalOptions, autoApplyMasteries, allMasteries };
}

async function applyAutoMasteries(ctx, autoApplyMasteries, targetName) {
  for (const masteryName of autoApplyMasteries) {
    const alreadyApplied = getRuntimeValue('campaign', `_${masteryName}_appliedTarget`, ctx.campaignName);
    if (alreadyApplied === targetName) continue;
    if (masteryName !== 'Slow') {
      setRuntimeValue('campaign', `_${masteryName}_appliedTarget`, targetName, ctx.campaignName);
    }
    await applyMasteryEffect(masteryName, ctx.playerStats, ctx.campaignName, targetName).catch((e) => { console.error('[Mastery] Error:', e); });
  }
}

export function buildTacticalMasterStep() {
  return {
    name: 'tacticalMaster',
    subscribe: 'cleave:done',
    emit: 'tactical:done',
    condition: (ctx) => ctx.attack?.name && ctx.playerStats?.automation,
    handler: async (ctx) => {
      const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
      if (!lastAttack?.hit) return { data: {} };

      const available = collectWeaponMastery(lastAttack.attackName, ctx.playerStats);
      if (!available) return { data: {} };

      const { choiceMasteries, modalOptions, autoApplyMasteries } = collectTacticalMasteries(available);

      const targetName = lastAttack.targetName;

      await applyAutoMasteries(ctx, autoApplyMasteries, targetName);

      if (modalOptions.length === 0) return { data: {} };

      ctx.setModalState?.({
        tacticalMasterPending: {
          attackName: lastAttack.attackName,
          baseMastery: available.baseMastery,
          replaceOptions: modalOptions,
          targetName,
          isChoiceMode: choiceMasteries.length > 0,
          featureName: available.featureName || null,
        },
      });
      return {
        data: { _tacticalMasterPending: true },
        modal: { type: 'tacticalMaster', props: { attackName: lastAttack.attackName, baseMastery: available.baseMastery, replaceOptions: modalOptions, targetName, isChoiceMode: choiceMasteries.length > 0, featureName: available.featureName || null } },
      };
    },
  };
}

function computeToppleSaveDc(ctx, lastAttack) {
  const weaponAttack = ctx.playerStats.attacks?.find(a => a.name === lastAttack.attackName);
  const abilityName = weaponAttack?.abilityName || 'Strength';
  const ability = ctx.playerStats.abilities?.find(a => a.name === abilityName);
  const abilityMod = ability?.bonus || 0;
  const prof = ctx.playerStats.proficiency || 0;
  return { abilityName, saveDc: 8 + abilityMod + prof };
}

async function handleToppleFailure(ctx, toppleTargetName, saveDc, abilityName) {
  const cs = await loadCombatSummary(ctx.campaignName);
  const conditionDef = { key: 'prone', label: 'Prone' };
  addCondition({ combatSummary: cs, creatureName: toppleTargetName, conditionDef, dc: saveDc, ability: 'CON', getRuntimeValue, setRuntimeValue, campaignName: ctx.campaignName, playerStats: ctx.playerStats });

  addEntry(ctx.campaignName, {
    type: 'save_result',
    characterName: ctx.playerStats.name,
    rollType: 'save-topple',
    targetName: toppleTargetName,
    saveDc,
    saveType: 'CON',
    success: false,
    description: `${toppleTargetName} failed CON save vs Topple. Gains Prone condition.`,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

  addEntry(ctx.campaignName, {
    type: 'ability_use',
    characterName: ctx.playerStats.name,
    abilityName: 'Topple',
    description: `${ctx.playerStats.name} used Topple on ${toppleTargetName} — target failed CON save (DC ${saveDc}, weapon ${abilityName}), fell Prone.`,
    targetName: toppleTargetName,
  }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });
}

export function buildToppleMasteryStep() {
  return {
    name: 'toppleMastery',
    subscribe: 'tactical:done',
    emit: 'mastery:done',
    condition: (ctx) => ctx.attack?.name && ctx.playerStats,
    handler: async (ctx) => {
      const lastAttack = await getRuntimeValue('campaign', 'lastAttack', ctx.campaignName);
      if (!lastAttack?.hit) return { data: {} };

      const available = collectWeaponMastery(lastAttack.attackName, ctx.playerStats);
      if (!available) return { data: {} };
      const allMasteries = [available.baseMastery, ...(available.extraMasteries || [])].filter(Boolean);
      const choiceMast = available.choiceMasteries || [];
      const hasTopple = allMasteries.includes('Topple') || choiceMast.includes('Topple');
      if (!hasTopple) return { data: {} };
      // FIX #1037: the old base-only gate (available.baseMastery !== 'Topple') made the
      // union above dead code — Topple granted via extraMasteries (weapon_mastery_choice,
      // automationPassives.js:70-76) was also excluded from auto-apply (:575) and any modal,
      // so it vanished silently. The gate now TRUSTS hasTopple, mirroring the cleave sibling's
      // union gate (:529-530). One dedup: choiceMasteries-granted Topple is normally resolved
      // at the tacticalMaster choice modal, whose confirm lane prompts the CON save
      // (useCharActionsCleave.js:170-171) before the chain resumes here — the runner merges
      // the step's _tacticalMasterPending latch onto this ctx at the pause
      // (actionPipeline.js:38, resume lane pins the latch intact), so a choice-only grant
      // deferred to the modal never double-prompts (a Push pick must not force a Topple save).
      if (!allMasteries.includes('Topple') && ctx._tacticalMasterPending) return { data: {} };

      const toppleTargetName = lastAttack.targetName;
      const { abilityName, saveDc } = computeToppleSaveDc(ctx, lastAttack);

      const { promise } = createSaveListener(ctx.campaignName, {
        targetName: toppleTargetName,
        saveType: 'CON',
        saveDc,
      });

      addEntry(ctx.campaignName, {
        type: 'save_result',
        characterName: ctx.playerStats.name,
        targetName: toppleTargetName,
        saveType: 'CON',
        saveDc,
        description: `Topple: ${toppleTargetName} must make a DC ${saveDc} CON save (weapon ${abilityName}) or fall Prone.`,
        success: null,
      }).catch((e) => { console.error("[attackRollPostDamage:log-error]", e); });

      const result = await promise;

      if (result && !result.success) {
        await handleToppleFailure(ctx, toppleTargetName, saveDc, abilityName);
      }

      return { data: {} };
    },
  };
}

export function buildMasteryDoneStep() {
  return {
    name: 'masteryDone',
    // Mastery tail rides 'mastery:done' — emitted by toppleMastery (:817), the chain's
    // last mastery handler — so pipeline:complete is guaranteed strictly AFTER mastery
    // resolution. The old 'cleave:check' subscription was unreachable: the single-path
    // runner (actionPipeline.run → steps.find) routes 'cleave:check' to cleaveMastery
    // (:671) and never returns to it, so the marker never fired at all.
    subscribe: 'mastery:done',
    emit: 'pipeline:complete',
    condition: () => true,
    handler: async () => {
      return { data: { _pipelineComplete: true } };
    },
  };
}
