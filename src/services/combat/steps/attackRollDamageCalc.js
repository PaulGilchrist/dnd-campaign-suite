import { rollExpression, rollExpressionDoubled, rollExpressionMaximized } from '../../dice/diceRoller.js';
import { markCritDoubledGroups } from '../critFormulaStamp.js';
import { hasTwoWeaponFighting } from '../../combat/automation/automationService.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { getChosenRuntimeValue } from '../../automation/common/choiceStorage.js';
import { writeTargetEffectsBucket } from '../conditions/targetEffectsBucket.js'

// The sheet-lane `*2` crit stamp lives in critFormulaStamp.js (zero-import
// module — the unarmed rider lanes in attackRollPostDamage.js /
// useModalHandlers.js share the ONE definition; owner ruling [10] 2026-12-19).

// Q13 signed-fold law (owner ruling 2026-12-19; #751/fix#1468(a) twin): "add your
// Charisma modifier" is RAW-SIGNED — no "minimum of 0" clause exists in any of the
// three feature texts (2024 PHB Radiant Soul / Elemental Affinity / Blessed Strikes→
// Potent Spellcasting). The append gates below are NONZERO, never `> 0`; a negative
// CHA mod folds ' - N' (diceRoller.js:87 parses [+-]\d+ segments only; '+-N' never rolls).
function getCharismaModifier(ps) {
  const charismaAbility = ps.abilities?.find(a => a.name === 'Charisma');
  return charismaAbility?.bonus || 0;
}

function applyElementalAffinity(formula, ctx, ps) {
  const elementalAffinityType = getChosenRuntimeValue(ps, 'Elemental Affinity', 'chosenType', ctx.campaignName);
  if (!elementalAffinityType || typeof elementalAffinityType !== 'string') return formula;
  const spellDamageType = (ctx.attack?.damageType || '').toLowerCase();
  if (spellDamageType !== elementalAffinityType.toLowerCase()) return formula;
  const chaMod = getCharismaModifier(ps);
  if (chaMod === 0) return formula;
  return `${formula} ${chaMod > 0 ? '+' : '-'} ${Math.abs(chaMod)} [Elemental Affinity]`;
}

// CLA-279: execution/index.js computeRadiantSoul is the single owner of the direct-path
// adder — attack.damage may already carry " + N [Radiant Soul]"; never re-append.
function applyRadiantSoulBonus(formula, ctx, ps) {
  const radiantSoulPassive = ps.automation?.passives?.find(p => p.type === 'radiant_soul');
  if (!radiantSoulPassive || !radiantSoulPassive.hasAutomation || formula.includes('[Radiant Soul]')) return formula;
  const spellDamageType = (ctx.attack?.damageType || '').toLowerCase();
  const damageTypes = (radiantSoulPassive.damageTypes || []).map(dt => dt.toLowerCase());
  const oncePerTurnKey = `_radiantSoul_${ps.name.replace(/\s+/g, '_')}_oncePerTurn`;
  const onceUsed = getRuntimeValue(ps.name, oncePerTurnKey, ctx.campaignName);
  if (onceUsed || !damageTypes.includes(spellDamageType)) return formula;
  const chaMod = getCharismaModifier(ps);
  if (chaMod === 0) return formula;
  return `${formula} ${chaMod > 0 ? '+' : '-'} ${Math.abs(chaMod)} [Radiant Soul]`;
}

// #1028 latch honesty (fix#63 attackRollBonuses.js:86-96 applied-flag stamp-if-applied
// shape): the once-per-turn latch is consumed only when the adder ACTUALLY lands on this
// roll. Disk law (public/data/2024/classes.json, Warlock → Celestial Patron, level 6):
// "add Charisma modifier to that spell's damage" — the modifier is SIGNED (Q13 ruling
// 2026-12-19, #751 twin), so at Cha mod 0 nothing is added and nothing is consumed; the
// latch stays armed and the next qualifying Radiant/Fire attack rides. The append sites
// gate on NONZERO chaMod — applyRadiantSoulBonus (:42 above, signed ' - N' fold) and
// execution/damageCalculation.js computeRadiantSoul :143 for the pre-baked CLA-279 path
// (still zero-floored — Q13 follow-on) — so a '[Radiant Soul]' byte in the rolled
// formula is the applied-nonzero proof.
function markRadiantSoulUsed(ctx, ps, formula) {
  if (!ps?.automation?.passives) return;
  const radiantSoulPassive = ps.automation.passives.find(p => p.type === 'radiant_soul');
  if (!radiantSoulPassive || !radiantSoulPassive.hasAutomation) return;
  const spellDamageType = (ctx.attack?.damageType || '').toLowerCase();
  const damageTypes = (radiantSoulPassive.damageTypes || []).map(dt => dt.toLowerCase());
  if (!damageTypes.includes(spellDamageType)) return;
  if (!formula.includes('[Radiant Soul]')) return; // stamp only if applied (#1028)
  const oncePerTurnKey = `_radiantSoul_${ps.name.replace(/\s+/g, '_')}_oncePerTurn`;
  setRuntimeValue(ps.name, oncePerTurnKey, true, ctx.campaignName);
}

// CLA-120: cast-resolution (execution/index.js computeEmpoweredEvocation) is the
// single owner of the INT fold — the formula may already carry " + N [Empowered
// Evocation]"; never re-append (CLA-279 shape). Owner ruling (#1027 arbitrated
// 2026-12-18, fix#162/#350/#366 census): the gate is NONZERO, NEVER `> 0` — a
// negative INT mod SUBTRACTS, rendered ' - N' (diceRoller.js:87 parses [+-]\d+
// segments only; '+-N' never rolls — the deleted directSpellDamageSteps.js:31-36
// twin idiom (file retired fixpass#1149/S72);
// upstream producers already signed: useAttackDamageResolution.js:184 + the
// postCastRiderService selector).
function applyEmpoweredEvocation(formula, empEvocMod) {
  if (empEvocMod === 0 || formula.includes('[Empowered Evocation]')) return formula;
  return `${formula} ${empEvocMod > 0 ? '+' : '-'} ${Math.abs(empEvocMod)} [Empowered Evocation]`;
}

export function buildRollBaseDamageStep() {
  return {
    name: 'rollBaseDamage',
    subscribe: 'charger:checked',
    emit: 'damage:rolled',
    condition: (ctx) => !!ctx.attack?.damage || !!ctx.autoFormulaOverride,
    handler: async (ctx) => {
      const wasCrit = ctx.isCrit;
      if (wasCrit && ctx.setPopupHtml) ctx.setPopupHtml(null);

      let formula = ctx.autoFormulaOverride || ctx.attack.damage;
      const baseDamageType = (ctx.attack?.damageType || '').toLowerCase();
      if (baseDamageType) {
        formula = `${formula} [${baseDamageType}]`;
      }

      const ps = ctx.playerStats;
      formula = applyEmpoweredEvocation(formula, ctx.empoweredEvocationModifier || 0);
      formula = applyElementalAffinity(formula, ctx, ps);
      formula = applyRadiantSoulBonus(formula, ctx, ps);

      const isOverchannel = ctx.overchannelActive;
      const result = isOverchannel
        ? rollExpressionMaximized(formula)
        : (wasCrit ? rollExpressionDoubled(formula) : rollExpression(formula));
      if (!result) return null;

      markRadiantSoulUsed(ctx, ps, formula);

      // Overchannel beats crit upstream (rollExpressionMaximized ran, nothing doubled),
      // so the *2 stamp fires only on the roll that actually used rollExpressionDoubled.
      if (wasCrit && !isOverchannel) formula = markCritDoubledGroups(formula);

      return {
        data: { formula, total: result.total, rolls: result.rolls, modifier: result.modifier },
      };
    },
  };
}

export function buildBuildContextStep() {
  return {
    name: 'buildContext',
    subscribe: 'damage:rolled',
    emit: 'context:built',
    condition: (ctx) => !ctx.buildCtxResult && !ctx.autoDamageSource,
    handler: async (ctx) => {
      const buildFn = ctx.mapName ? ctx.buildCtx : ctx.buildCtxSync;
      if (!buildFn) return { data: {} };

      // WM-008: damage-phase ctx rebuild — do not consume one-shot attack te.
      const buildResult = await buildFn(ctx.attack, { consumeAttackTe: false });
      const sneakDice = buildResult?.sneakAttackDice || 0;
      const data = { buildCtxResult: buildResult, sneakDice };
      if (!ctx.targetName && buildResult?.targetName) data.targetName = buildResult.targetName;
      return { data };
    },
  };
}

export function buildSneakAttackStep() {
  return {
    name: 'sneakAttack',
    subscribe: 'context:built',
    emit: 'sneak:applied',
    condition: (ctx) => (ctx.sneakDice || 0) > 0,
    handler: async (ctx) => {
      const wasCrit = ctx.isCrit;
      const cost = Number(getRuntimeValue(ctx.playerStats.name, '_cunningStrikeCostUsed', ctx.campaignName) ?? 0);
      const effective = Math.max(0, ctx.sneakDice - cost);

      let formula = ctx.formula;
      let total = ctx.total;
      let rolls = [...(ctx.rolls || [])];

      if (effective > 0) {
        const sneakFormula = `${effective}d6`;
        const result = wasCrit ? rollExpressionDoubled(sneakFormula) : rollExpression(sneakFormula);
        if (result) {
          // Crit sneak pool really rolled doubled → same `*2` marker idiom as the base group.
          formula += ` + ${wasCrit ? markCritDoubledGroups(sneakFormula) : sneakFormula} [Sneak Attack]`;
          total += result.total;
          rolls = [...rolls, ...result.rolls];
          // B5-1 convergence (2026-12-20): canonical { round, activeCreature } record
          // (activeCreature = the HOLDER, FT-082 / markOncePerTurn twin). The gate
          // reader (contextBuilder-sync computeSneakAttackDice) reads stored.round with
          // the NaN-GATE fail-closed matrix. The stamp is post-damage (no CLAIM
          // semantics) — the server latch guard's first-write-wins face is inert here.
          await setRuntimeValue(ctx.playerStats.name, '_SneakAttack_usedRound', { round: getCurrentCombatRound(ctx.campaignName), activeCreature: ctx.playerStats.name }, ctx.campaignName);
        }
      }

      if (cost > 0) {
        await setRuntimeValue(ctx.playerStats.name, '_cunningStrikeCostUsed', 0, ctx.campaignName);
      }

      return { data: { formula, total, rolls, effectiveSneakDice: effective } };
    },
  };
}

export function buildTwoWeaponFightingStep() {
  return {
    name: 'twoWeaponFighting',
    subscribe: 'sneak:applied',
    emit: 'twf:applied',
    condition: (ctx) => ctx.isBonusActionAttack && !!ctx.playerStats,
    handler: async (ctx) => {
      if (!hasTwoWeaponFighting(ctx.playerStats)) return { data: {} };

      const props = ctx.attack?.properties || [];
      if (!props.includes('Light') || !ctx.attack?.abilityName) return { data: {} };

      const ability = ctx.playerStats.abilities?.find(a => a.name === ctx.attack.abilityName);
      const mod = ability?.bonus || 0;
      if (mod <= 0) return { data: {} };

      // run2#3482: the guard must recognize the pipeline's OWN spaced idiom (` + N [Label]`
      // — this step's append below, rollBaseDamage's Empowered-Evocation fold, sneakAttack);
      // the old compact-only `\+N\[Label\]` regex matched nothing the codebase emits, so a
      // pre-folded spaced modifier failed open and was APPENDED TWICE. \s* on both sides
      // accepts arbitrary spacing (the compact fixture shape stays guarded); a longer digit
      // run (`+13 [Dexterity]`) still can't match — \s* never crosses digits.
      const re = new RegExp(`\\+\\s*${mod}\\s*\\[${ctx.attack.abilityName}\\]`);
      if (ctx.formula.match(re)) return { data: {} };

      const rolls = [...(ctx.rolls || []), mod];
      return {
        data: {
          formula: `${ctx.formula} + ${mod} [${ctx.attack.abilityName}]`,
          total: ctx.total + mod,
          rolls,
        },
      };
    },
  };
}

// fixpass#1249 (S131 — item 21 self-adjudicated 2026-12-22): the label
// ladder's fabricated final rung RETIRES per B5-13. The old tail
// `te.label || (te.damageType || ctx.attack?.damageType || 'same_as_weapon')`
// FABRICATED the declaration token as the folded-die label when all three
// authored legs were absent (#1148 §8.3 census: the ladder's final rung —
// the book is silent on it, so the ladder honestly stops at the last
// book-true rung). A token is a DECLARATION, never a default. The ladder:
// te.label VERBATIM > te.damageType lowered > attack damageType lowered
// (the three rungs byte-identical to the old chain); inputs beyond them —
// absent/empty/declared-token/non-string on every leg — receive this lane's
// loud per-rider refusal: the #1161 resolver idiom composed over this lane's
// rungs. null = the caller's zero-contribution refusal: zero dice
// (validate-first, #1148 ordering), zero formula bytes, zero total/rolls
// mutation — and the rider is NOT consumed: it stays in the bucket for the
// next attack (#1148 latch/uses-untouched doctrine: a GM-placed die is never
// spent on a corrupt face). Producer census (#1249): the ONLY production
// te-row producer is the option-modal builder (automationInfoBuilder/attack.js
// mapAutomationEffectOption — stamps damageType '' when the option authors
// none; the disk's same_as_weapon rows are ALL automation-block rows riding
// the attackRollBonuses/executeAttackRider lanes, never this bucket), so
// every refusal face is corrupt-only/hand-built — the healthy pipeline
// resolves via the attack row's equipment-derived type (#1161 census).
function targetEffectRiderLabel(te, ctx) {
  if (typeof te.label === 'string' && te.label.trim() !== '') return te.label;
  for (const authored of [te.damageType, ctx.attack?.damageType]) {
    if (typeof authored === 'string' && authored.trim() !== '' && authored !== 'same_as_weapon') {
      return authored.toLowerCase();
    }
  }
  return null;
}

export function buildTargetEffectsStep() {
  return {
    name: 'targetEffects',
    subscribe: 'twf:applied',
    emit: 'effects:applied',
    condition: () => true,
    handler: async (ctx) => {
      const raw = getRuntimeValue('campaign', 'targetEffects');
      const stored = Array.isArray(raw) ? raw : [];
      const riders = stored.filter(te => te.effect === 'damage_bonus' && te.damageExpression);
      if (riders.length === 0) return { data: {} };

      let formula = ctx.formula;
      let total = ctx.total;
      let rolls = [...(ctx.rolls || [])];

      // Owner ruling 2026-12-20 [B2-1 fleet-rider-crit]: the GM manual damage_bonus
      // die joins the attack's damage, so a crit rolls it through the canonical
      // doubled dispatcher (#833 template — dice-only doubling, flat modifiers never
      // doubled) and the appended group carries the sheet-lane `*2` marker. A
      // flat/unrollable expression returns null from BOTH dispatchers, so the
      // existing `if (r)` skip is unchanged on every face.
      const wasCrit = !!ctx.isCrit;
      const refused = new Set();
      for (const te of riders) {
        // fixpass#1249 (S131): validate-first label gate — BEFORE the roll
        // (#1148 ordering): an unresolvable label refuses the rider PER-RIDER
        // with zero dice, zero formula bytes, zero total/rolls mutation; the
        // rider stays in the bucket (never consumed on a corrupt face).
        const dt = targetEffectRiderLabel(te, ctx);
        if (dt === null) {
          refused.add(te);
          console.error(`[attackRollDamageCalc] targetEffects damage_bonus rider cannot fold — no resolvable label (label absent/empty; damageType absent/empty/same_as_weapon on the effect AND the attack row): zero contribution, rider stays in the bucket`);
          continue;
        }
        const r = wasCrit ? rollExpressionDoubled(te.damageExpression) : rollExpression(te.damageExpression);
        if (r) {
          formula += ` + ${wasCrit ? markCritDoubledGroups(te.damageExpression) : te.damageExpression} [${dt}]`;
          total += r.total;
          rolls = [...rolls, ...r.rolls];
        }
      }

      // fixpass#1249 (S131): the clear consumes every damage_bonus rider
      // EXCEPT the refused ones — a refused rider stays in the bucket for the
      // next attack (the #1148/#1161 "resource never spent on a corrupt
      // face" law, composed onto this lane's bucket drain).
      const remaining = stored.filter(te => te.effect !== 'damage_bonus' || refused.has(te));
      writeTargetEffectsBucket(remaining, ctx.campaignName);

      return { data: { formula, total, rolls } };
    },
  };
}

// fixpass#1161 (S93 — the pipeline-fold twin of #1159's face F, #1154's S86
// resolver shape composed VERBATIM for THIS lane's fold labels). The retired
// `|| 'same_as_weapon'` tail FABRICATED the declaration token as the folded-die
// label for the four context-type stickies (feinting/riposte/attackRider/
// lunging) whenever the attack row lacked a damageType. A token is a
// DECLARATION, never a default. This step consumes the SAME attackRiderDieValue
// sticky family #1154 ruled on: CONTEXT-TYPE sources with NO authored legs (the
// die sources carry no name stamp; the maneuver-name label system belongs to
// the labelKey source — commanderStrike in the step below — which never
// consults this label). Census: the pipeline attack row is equipment-derived
// (#1123 typeless-zero; buildNormalizedAttack ← autoDamage ← equipment.json;
// the pipeline is player-lane only), so the absent face is corrupt-only and
// the declared-token face is hand-built-runtime-only (#1154 §3.1 closure:
// zero production token producers remain). Explicit types ride VERBATIM —
// this lane's healthy face is LOWERCASE (the old tail lowercased; consume's
// existing internal lowering preserves it — 'Slashing' → '[slashing]' stays
// byte-identical). null = the caller's loud per-source refusal: zero formula
// bytes, zero total/rolls mutation, ZERO setRuntimeValue writes — the sticky
// stays armed/re-armable (#1148 latch/uses-untouched doctrine: a spent
// superiority die is never consumed on a corrupt face; the die survives for
// the log-wrapper consumer or the next attack).
function superiorityDieLabel(authored) {
  if (typeof authored !== 'string' || authored.trim() === '') return null;
  if (authored === 'same_as_weapon') return null;
  return authored;
}

export function buildSuperiorityDieBonusesStep() {
  return {
    name: 'superiorityDieBonuses',
    subscribe: 'effects:applied',
    emit: 'superiority:applied',
    condition: () => true,
    handler: async (ctx) => {
      let formula = ctx.formula;
      let total = ctx.total;
      let rolls = [...(ctx.rolls || [])];
      const defaultDmg = superiorityDieLabel(ctx.attack?.damageType);

      const consume = (key, label) => {
        const raw = getRuntimeValue(ctx.playerStats.name, key, ctx.campaignName);
        if (raw && Number(raw) > 0) {
          // fixpass#1161: validate-first label gate (#1148/#1154 ordering —
          // BEFORE any fold/write): an unresolvable type label refuses the die
          // PER-SOURCE — zero formula bytes, zero writes, the sticky stays
          // armed (re-armable). An unarmed sticky on a typeless attack never
          // reaches this gate (the armed check above is first — nothing to
          // refuse). The label is a guaranteed non-empty string past this gate
          // (the resolver's contract), so the pre-existing typeof-string
          // ternary was dead and is gone (#1154 cleanup discipline).
          // fixpass#1167 (S99 — Class E dead-code DELETE, 100%-sure bar): this
          // closure's boolean return was READ BY NO CALLER in ANY revision —
          // `git log --all -S '= consume('` + `-S 'if (consume('` are both EMPTY
          // and all four call sites (feinting/riposte/attackRider/lunging) discard
          // it; consume is a local closure, so those are its only callers. The
          // return is removed; the control flow is byte-identical (an unarmed
          // sticky falls through, a null label refuses loud + returns, an armed
          // labeled sticky folds + clears).
          if (label === null) {
            console.error(`[attackRollDamageCalc] superiority die "${key}" cannot fold — attack row carries no resolvable damage-type label (damageType absent/empty, or the same_as_weapon token which this lane has no authored legs to resolve): zero contribution, sticky untouched`);
            return;
          }
          const val = Number(raw);
          const labelLower = label.toLowerCase();
          formula += ` + ${val} [${labelLower}]`;
          total += val;
          rolls = [...rolls, val];
          setRuntimeValue(ctx.playerStats.name, key, null, ctx.campaignName);
        }
      };

      consume('feintingAttackDieValue', defaultDmg);
      // bardicInspirationOffenseValue (the dead modal-rider's stash) is retired —
      // BI offense folds on the popup face, never through this step.
      consume('pendingRiposteDieValue', defaultDmg);
      consume('attackRiderDieValue', defaultDmg);

      const isMelee = ctx.attack?.weaponType === 'melee' || ctx.attack?.weaponType === 'unarmed';
      if (isMelee) {
        consume('lungingAttackDieValue', defaultDmg);
        // S252 F1 — declared-maneuver die (2014 Lunging Attack declaration
        // lane, maneuverDeclaration.js): a SEPARATE key from the 2024 dash
        // sticky above — that key's persist-until-next-melee-hit envelope is
        // a documented gap (docs/automations-manifest.json MN-010) and stays
        // untouched. The declared die folds ONLY on the attack that consumed
        // the declaration: the resolution-seam hygiene in attackPostProcessing.js
        // (clearDeclaredManeuverDieOnMiss) clears the sticky on a non-hit, so
        // it never phantom-folds into a later attack.
        consume('declaredManeuverDieValue', defaultDmg);
      }

      const csRaw = getRuntimeValue(ctx.playerStats.name, 'commanderStrikeBonus', ctx.campaignName);
      if (csRaw && Number(csRaw) > 0) {
        const val = Number(csRaw);
        // MN-003: fold the die as [Commander's Strike], not the weapon damage
        // type (label lied). Read the source stamp BEFORE it is cleared below.
        const csSource = getRuntimeValue(ctx.playerStats.name, 'commanderStrikeSource', ctx.campaignName) || "Commander's Strike";
        formula += ` + ${val} [${csSource}]`;
        total += val;
        rolls = [...rolls, val];
        await setRuntimeValue(ctx.playerStats.name, 'commanderStrikeBonus', null, ctx.campaignName);
        await setRuntimeValue(ctx.playerStats.name, 'commanderStrikeActive', null, ctx.campaignName);
        await setRuntimeValue(ctx.playerStats.name, 'commanderStrikeSource', null, ctx.campaignName);
      }

      return { data: { formula, total, rolls, isMeleeOrUnarmed: isMelee } };
    },
  };
}
