import { rollExpression, parseConstant } from '../../dice/diceRoller.js';
import { getCurrentCombatRound } from '../../../encounters/combatData.js';
import { getRuntimeValue, setRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { evaluateAutoExpression } from '../../combat/automation/automationService.js';
import { getActiveBuffs } from '../../automation/common/buffToggle.js';
import { resolveDiceExpression } from '../automation/automationExpressions.js';
import { addEntry } from '../../ui/logService.js';
import { selectBrutalStrikeRiders } from '../brutalStrikeSelection.js';
import { brutalStrikeTeForOption, buildBrutalStrikeGrantEntry } from '../brutalStrikeGrants.js';
import { addExpiration } from '../../rules/effects/expirations.js';
import { writeTargetEffectsBucket } from '../conditions/targetEffectsBucket.js'

// #1241-family silent-zero sweep (fix#241 census): generic dice-shape gate for
// the passive rider lanes. Same byte-test as frenzyExprIsDice below (fix#241 —
// its hunk is immutable, so this lane gate keeps its own name): bracket labels
// stripped, '[count]d[sides>=1]' anywhere in the resolved bytes passes; flat
// tokens and junk decline LOUD instead of vanishing at rollExpression-null.
const riderExprIsDice = (expr) => /\d*d[1-9]\d*/i.test(String(expr ?? '').replace(/\s*\[.*?\]\s*/g, ''));

// fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX WAVE BATCH D: the canonical
// { round, activeCreature } latch read, ONE per file shared by this file's four
// once-per-round lanes (frenzy / divine fury / weapon-hit bonus / celestial
// revelation — the preferred shape over four inline copies; the file already
// hosts the two hoisted *LatchSpentThisRound readers, #845/#847 — extend that
// pattern). Null leg = provably finite 0 and getCurrentCombatRound never returns
// 0, so the unset baseline stays byte-identical; a non-record face has no .round
// and a record's .round can be NaN/'abc' — both resolve NON-FINITE for the
// callers' Number.isFinite gate (the former `?.round === round` fail-open leg).
// The assassinate.js:14 / crusher.js:13 Batch A reader idiom. Finiteness, not typeof.
function readLatchRound(storedLatch) {
  return Number(storedLatch == null ? 0 : storedLatch.round);
}

// Shared authored damageType resolver for the passive rider lanes (the
// :55-56 house-bytes chain, minus the retired fabricated 'Slashing' tail —
// Class A #1098 attack-lane family): the rider's OWN authored damageType wins,
// else the attack row's authored damageType — both are authored fields, never
// fabrications. Lowercased as authored (the formula-label bytes). null when
// NEITHER is authored — a corrupt-only face (disk census 2026-12-22: every
// damage_bonus row on the melee_weapon_hit / melee_heavy_weapon_hit triggers
// authors damageType — Radiant Strikes 'Radiant', Heavy Weapon Mastery
// 'same_as_weapon'; attack rows derive damage_type from equipment.json, zero
// typeless), and the callers decline LOUD with zero contribution (the
// #1241-family idiom of this file).
function resolveRiderDamageType(a, attack) {
  const authored = a.damageType || attack?.damageType;
  return typeof authored === 'string' && authored.trim() !== '' ? authored.toLowerCase() : null;
}

function applyMeleeWeaponHitBonuses(ctx, acc) {
  const melee = (ctx.playerStats.automation.actions || []).filter(x => x.type === 'damage_bonus' && x.trigger === 'melee_weapon_hit');
  if (melee.length === 0 || ctx.isMeleeOrUnarmed !== true) return acc;
  for (const a of melee) {
    // OPT-IN EXEMPTION (honest zero — keep quiet, #1241-family census): the only
    // disk passenger here that can NEVER roll is 5e Divine Smite — classes.json:
    // damageExpression '2d8 + (spell_slot_level - 1)d8', resourceType 'spell_slot',
    // casting_time '1 action'. Its bonus is paid by a spell slot the player selects
    // on the rider-modal lane; auto-rolling it in this passive lane would fabricate
    // free smite every melee hit, so the spell_slot_level token keeps it inert here
    // BY DESIGN — loud would be false-positive spam on every paladin attack.
    if (String(a.damageExpression ?? '').includes('spell_slot_level')) continue;
    if (!riderExprIsDice(a.damageExpression)) {
      console.error(`[attackRollBonuses] unrecognized melee weapon-hit rider "${a.name ?? a.damageExpression}" expression "${a.damageExpression}" — zero contribution`);
      continue;
    }
    const r = rollExpression(a.damageExpression);
    if (!r) {
      console.error(`[attackRollBonuses] melee weapon-hit rider "${a.name ?? a.damageExpression}" failed to roll dice expression "${a.damageExpression}" — zero contribution`);
      continue;
    }
    // damageType chain mirrors applyHeavyWeaponHitBonusEntry house bytes —
    // the authored legs (the rider's own type, else the attack row's) via the
    // shared resolver; the fabricated `|| 'Slashing'` tail is RETIRED (Class A
    // — a corrupt typeless face declines LOUD with zero contribution, the
    // #1241-family idiom, never launders a fabricated label).
    const dt = resolveRiderDamageType(a, ctx.attack);
    if (dt === null) {
      console.error(`[attackRollBonuses] melee weapon-hit rider "${a.name ?? a.damageExpression}" carries no damageType and the attack row has none either — zero contribution`);
      continue;
    }
    acc.formula += ` + ${a.damageExpression} [${dt}]`; acc.total += r.total; acc.rolls = [...acc.rolls, ...r.rolls];
  }
  return acc;
}

// NaN-on-string ledger leg (#1241-family): evaluateAutoExpression RETURNS STRINGS
// for dice formulas (automationExpressions :249) and for unresolved tokens (:259) —
// the old `if (!bonusValue) return` guard passed 'abc'/'0'-style strings straight
// into `acc.total += bonusValue`, concatenating or poisoning the running total with
// NaN. Unrolled strings are re-rolled first (token→'4d6' honest dice), else parsed
// as a constant; only a Number.isFinite value may ever reach acc. Returns
// { value, rolled, display } or null for "decline LOUD".
function resolveHeavyBonus(r, evalResult) {
  if (r) return { value: r.total, rolled: r, display: null };
  if (typeof evalResult === 'string') {
    const rerolled = rollExpression(evalResult);
    if (rerolled) return { value: rerolled.total, rolled: rerolled, display: evalResult };
    const flat = parseConstant(evalResult);
    if (typeof flat === 'number' && Number.isFinite(flat)) return { value: flat, rolled: null, display: String(flat) };
    return null;
  }
  if (typeof evalResult === 'number' && Number.isFinite(evalResult)) return { value: evalResult, rolled: null, display: String(evalResult) };
  return null;
}

// same_as_weapon LABEL resolver — TWO AUTHORED legs, ONE resolution system
// (fixpass#1123 S54 landed it for the heavy-weapon rider; fixpass#1148 S70
// owner ruling 6b reuses it for the brutal-strike rider — the #1102
// face-9 determination was MIS-DETERMINED for this shape).
// 'same_as_weapon' DECLARES "the weapon's type", and the formula label has
// TWO AUTHORED legs: the rider's OWN name wins (the disk-canonical 2024 GWM
// runtime row rides its benefit name 'Heavy Weapon Mastery' through the
// damage_bonus builder's `name: feature.name` leg — the committed
// silentZero-census + automationBonuses pins), else the attack row's OWN
// authored damageType, lowercased (the borrowed weapon type — the
// frenzyDamageLabel / natural20DamageLabel house resolution in this file;
// the committed end-to-end pin is
// useAttackDamageResolution.automationDamage.test.js; the brutal-strike
// riders ride their names the same way — the attack_rider builder stamps
// `name: feature.name`: 'Brutal Strike' / 'Improved Brutal Strike' /
// 'Brutal Strike (Level 17)', 2024/classes.json :395/:552/:715 census).
// The face-9 census conflated the benefit wrapper's name with the disk
// automation row's fields:
// the row itself (2024/feats.json:1419-1425) authors NO name, so a nameless
// same_as_weapon rider is HEALTHY on a typed attack row. The fabricated
// `|| 'slashing'` tail stays RETIRED: null (NEITHER leg authored — nameless
// rider + typeless attack row; corrupt-only: attack rows derive damage_type
// from equipment.json, zero typeless) = the caller's loud zero-contribution
// refusal.
function sameAsWeaponRiderLabel(a, ctx) {
  if (typeof a.name === 'string' && a.name.trim() !== '') return a.name;
  const attackType = ctx.attack?.damageType;
  return typeof attackType === 'string' && attackType.trim() !== '' ? attackType.toLowerCase() : null;
}

function applyHeavyWeaponHitBonusEntry(ctx, a, acc) {
  const r = rollExpression(a.damageExpression);
  const evalResult = evaluateAutoExpression(a.damageExpression, ctx.playerStats);
  const resolved = resolveHeavyBonus(r, evalResult);
  if (!resolved) {
    console.error(`[attackRollBonuses] heavy weapon rider "${a.name ?? a.damageExpression}" expression "${a.damageExpression}" did not resolve to a finite number (evaluated: ${JSON.stringify(evalResult)}) — zero contribution`);
    return;
  }
  const { value: bonusValue, rolled, display } = resolved;
  // Honest zero (frenzy '0d6' legal-zero family, :81 cite): a finite 0 adds
  // nothing and no formula bytes — silent by design, NOT the flagged fork.
  if (bonusValue === 0) return;
  // No-fallback law (charter Class A — same family as the melee-lane chain):
  // the fabricated `|| 'Slashing'` chain tail is RETIRED — unresolvable →
  // decline LOUD with zero contribution (#1241-family idiom).
  const dt = resolveRiderDamageType(a, ctx.attack);
  if (dt === null) {
    console.error(`[attackRollBonuses] heavy weapon rider "${a.name ?? a.damageExpression}" carries no damageType and the attack row has none either — zero contribution`);
    return;
  }
  // same_as_weapon LABEL leg — fixpass#1123 S54 corrects the #1102 face-9
  // determination, which was MIS-DETERMINED for this shape (see
  // sameAsWeaponRiderLabel's census note): the healthy nameless face borrows
  // the attack row's authored type; only NEITHER-leg-authored declines LOUD.
  let label = dt;
  if (dt === 'same_as_weapon') {
    label = sameAsWeaponRiderLabel(a, ctx);
    if (label === null) {
      console.error(`[attackRollBonuses] heavy weapon rider "${a.name ?? a.damageExpression}" declares same_as_weapon but carries no name and the attack row has no damageType — zero contribution`);
      return;
    }
  }
  acc.formula += ` + ${display ?? a.damageExpression} [${label}]`;
  acc.total += bonusValue;
  if (rolled) acc.rolls = [...acc.rolls, ...rolled.rolls];
}

function applyHeavyWeaponHitBonuses(ctx, acc) {
  const heavy = (ctx.playerStats.automation.actions || []).filter(x => x.type === 'damage_bonus' && x.trigger === 'melee_heavy_weapon_hit');
  if (heavy.length === 0 || !(ctx.attack?.properties || []).includes('Heavy')) return acc;
  for (const a of heavy) {
    applyHeavyWeaponHitBonusEntry(ctx, a, acc);
  }
  return acc;
}

function abilityBonus(playerStats, abilityName) {
  return playerStats.abilities?.find(a => a.name === abilityName)?.bonus ?? 0;
}

function isStrengthAttack(ctx) {
  const attackAbilityName = ctx.attack?.abilityName;
  if (attackAbilityName) return attackAbilityName.toLowerCase() === 'strength';
  return abilityBonus(ctx.playerStats, 'Strength') >= abilityBonus(ctx.playerStats, 'Dexterity');
}

function frenzyTriggerActive(ctx) {
  const buffs = getRuntimeValue(ctx.playerStats.name, 'activeBuffs', ctx.campaignName) || [];
  if (!buffs.some(b => b.effect === 'advantage_attacks_advantage_against')) return false;
  if (!buffs.some(b => b.damageBonusExpression)) return false;
  return isStrengthAttack(ctx);
}

// No-fallback law (charter Class A — the #1098 attack-lane family): the
// fabricated `|| 'Slashing'` tail is RETIRED. same_as_weapon resolves to the
// attack row's OWN authored type (disk census: both Frenzy rows — classes.json
// + 2024/classes.json — declare 'same_as_weapon'; attack rows derive
// damage_type from equipment.json, zero typeless), so a typeless attack row is
// corrupt-only: null = the caller's loud zero-contribution refusal (the latch
// stays untouched — no dice, no bytes, no stamp).
function frenzyDamageLabel(ctx, a) {
  if (a.damageType === 'same_as_weapon') {
    const attackType = ctx.attack?.damageType;
    return typeof attackType === 'string' && attackType.trim() !== '' ? attackType.toLowerCase() : null;
  }
  return a.damageType.toLowerCase();
}

// Ledger silent-zero fix: Frenzy is dice-only RAW ("roll a number of d6s equal
// to your Rage Damage bonus") and BOTH disk Frenzy riders author the canonical
// 'rage_damage_d6' (public/data/classes.json:466 + 2024/classes.json:888 census;
// zero campaign rows carry anything else). Dice-shape test on the RESOLVED bytes:
// '[count]d[sides>=1]' after stripping bracket labels (diceRoller parseExpression
// :39/:46 byte-style); zero-count '0d6' stays legal honest-zero (diceRoller
// :43-44 precedent). Flat resolved tokens (bare 'rage_damage' → '4' via the
// token table) and unknown future tokens used to fall through rollExpression as
// null and drop SILENTLY with zero contribution — they now decline LOUD.
const frenzyExprIsDice = (expr) => /\d*d[1-9]\d*/i.test(String(expr ?? '').replace(/\s*\[.*?\]\s*/g, ''));

function applyFrenzyBonuses(ctx, acc) {
  const frenzy = (ctx.playerStats.automation.actions || []).filter(x => x.type === 'damage_bonus' && x.trigger === 'reckless_attack_hit_while_raging');
  if (frenzy.length === 0) return acc;
  // W11(a) single-shape read (batch-2 convergence) + ROUND-LATCH FAMILY FIX
  // WAVE BATCH D: the latch is the canonical { round, activeCreature } record;
  // readLatchRound's null leg keeps the absent baseline byte-identical, and the
  // finiteness gate below closes the former fail-open leg — an absent or corrupt
  // store used to read undefined, which never matches a round, so the gate
  // answered "not used" and re-fired the frenzy dice in the same round.
  const storedLatch = getRuntimeValue(ctx.playerStats.name, '_frenzyUsedRound', ctx.campaignName);
  const latchRound = readLatchRound(storedLatch);
  const round = getCurrentCombatRound(ctx.campaignName);
  // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
  // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
  // mirror): a corrupt stored latch resolves to a non-finite round (a
  // non-record face has no .round; a record's .round can be NaN/'abc'), and the
  // former `?.round === round` FAILED OPEN — frenzy 1d6 re-applied in the same
  // round (a DECISION leak, not a NaN write — the stamp side writes a finite
  // round). The null-leg 0 default is provably finite and getCurrentCombatRound
  // never returns 0, so the unset baseline stays byte-identical. FAIL CLOSED:
  // loud console.error + this lane's acc pass-through, ZERO writes (no dice, no
  // formula bytes, no latch stamp), no refusal-log row (developer guard — a
  // corrupt store is NOT an already-used row). Finiteness, not typeof.
  if (!Number.isFinite(latchRound)) {
    console.error('[attackRollBonuses] Refusing frenzy bonus — stored round latch is not a finite number:', ctx.playerStats.name, '_frenzyUsedRound');
    return acc;
  }
  if (latchRound === round || !ctx.hit) return acc;
  if (!frenzyTriggerActive(ctx)) return acc;
  // #1026 latch honesty: track what the loop ACTUALLY applied; the once-per-round
  // latch is written only if a rider landed (write-only-if-applied, mirroring the
  // applyWeaponHitBonus :336→consumeWeaponHitUses :347 guard family in this file).
  // W11(a) batch-2 convergence: the stamp is the canonical { round, activeCreature }
  // record (the sibling celestial lane's direct-record idiom below).
  let applied = false;
  for (const a of frenzy) {
    const resolvedExpr = resolveDiceExpression(a.damageExpression, ctx.playerStats);
    if (!frenzyExprIsDice(resolvedExpr)) {
      console.error(`[attackRollBonuses] unrecognized frenzy expression: "${a.damageExpression}" (resolves to "${resolvedExpr}") — frenzy is rage_damage_d6 dice-only: zero contribution, latch untouched`);
      continue;
    }
    // Class A guard (the retired `|| 'Slashing'` tail in frenzyDamageLabel):
    // resolve the label BEFORE the roll — a corrupt typeless attack row
    // declines LOUD with zero contribution and the latch stays untouched.
    const label = frenzyDamageLabel(ctx, a);
    if (label === null) {
      console.error(`[attackRollBonuses] frenzy rider "${a.name ?? a.damageExpression}" declares same_as_weapon but the attack row carries no damageType — zero contribution, latch untouched`);
      continue;
    }
    const r = rollExpression(resolvedExpr);
    if (!r) {
      console.error(`[attackRollBonuses] frenzy rider "${a.name ?? a.damageExpression}" failed to roll dice expression "${resolvedExpr}" — zero contribution, latch untouched`);
      continue;
    }
    acc.formula += ` + ${resolvedExpr} [${label}]`;
    acc.total += r.total;
    acc.rolls = [...acc.rolls, ...r.rolls];
    applied = true;
  }
  if (applied) setRuntimeValue(ctx.playerStats.name, '_frenzyUsedRound', { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
  return acc;
}

// W11(a) single-shape read (batch-2 convergence — fixpass#847 completes the
// all-or-nothing lane): the latch is the canonical { round, activeCreature }
// record — hoisted out of applyDivineFuryBonuses to keep its complexity budget
// (the null-safe record read is one branch the function cannot spare; the
// celestialLatchSpentThisRound idiom). ROUND-LATCH FAMILY FIX WAVE BATCH D:
// readLatchRound's null leg keeps the absent baseline byte-identical, and the
// finiteness gate below closes the former fail-open leg — an absent or corrupt
// store used to read undefined, which never matches a round, so the gate
// answered "not spent" and re-fired divine fury in the same round. The modal
// writer (useModalHandlers.js handleDivineFuryDamageType) stamps the same record.
function divineFuryLatchSpentThisRound(characterName, campaignName, round) {
  const storedLatch = getRuntimeValue(characterName, '_divineFuryUsedRound', campaignName);
  const latchRound = readLatchRound(storedLatch);
  // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
  // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
  // mirror): a corrupt stored latch resolves to a non-finite round (a non-record
  // face has no .round; a record's .round can be NaN/'abc'), and the former
  // `?.round === round` FAILED OPEN — the rider re-applied with the round left
  // unspent (a DECISION leak, not a NaN write — the stamp side writes a finite
  // round). FAIL CLOSED: loud console.error + the spent (skip) face — the
  // caller's existing `return acc` refusal — ZERO writes (no latch stamp), no
  // refusal-log row (developer guard — a corrupt store is NOT an already-used
  // row). Finiteness, not typeof.
  if (!Number.isFinite(latchRound)) {
    console.error('[attackRollBonuses] Refusing divine fury bonus — stored round latch is not a finite number:', characterName, '_divineFuryUsedRound');
    return true;
  }
  return latchRound === round;
}

function applyDivineFuryBonuses(ctx, acc) {
  const df = (ctx.playerStats.automation.actions || []).filter(x => x.type === 'damage_bonus' && x.trigger === 'first_hit_while_raging');
  if (df.length === 0) return acc;
  const round = getCurrentCombatRound(ctx.campaignName);
  if (divineFuryLatchSpentThisRound(ctx.playerStats.name, ctx.campaignName, round)) return acc;
  const buffs = getRuntimeValue(ctx.playerStats.name, 'activeBuffs', ctx.campaignName) || [];
  const isRaging = buffs.some(b => b.damageBonusExpression);
  if (!isRaging) return acc;
  const a = df[0];
  // RAW census (#1241-family divine-fury check): 2024/classes.json Divine Fury
  // damageExpression is '1d6 + barbarian_level / 2' and the feature text says
  // "1d6 plus half your Barbarian level (round down)" — the halving is a FLAT
  // round-down constant (dice stay dice), so Math.floor here MATCHES RAW and can
  // never emit x.5 (census-honest, recipe unchanged). The live NaN fork was an
  // absent/non-numeric level baking 'NaN' into the expression: gate it LOUD.
  if (!Number.isFinite(ctx.playerStats.level)) {
    console.error(`[attackRollBonuses] divine fury rider "${a.name ?? a.damageExpression}" has no finite character level (level: ${ctx.playerStats.level}) — cannot halve barbarian_level: zero contribution, latch untouched`);
    return acc;
  }
  let expr = a.damageExpression || '';
  expr = expr.replace(/barbarian_level\s*\/\s*2/gi, String(Math.floor(ctx.playerStats.level / 2)))
    .replace(/barbarian_level/gi, String(ctx.playerStats.level));
  const r = rollExpression(expr);
  if (!r) {
    console.error(`[attackRollBonuses] divine fury rider "${a.name ?? a.damageExpression}" failed to roll expression "${expr}" (authored "${a.damageExpression}") — zero contribution, latch untouched`);
    return acc;
  }
  const dt = a.damageType || '';
  if (dt.includes(' or ')) {
    ctx.setDivineFuryChoice?.(dt);
    return { modalResult: {
      data: { _divineFuryPending: true, bonusExpr: expr, bonusTotal: r.total, bonusRolls: r.rolls },
      modal: { type: 'divineFury', props: { damageType: dt } },
    } };
  }
  acc.formula += ` + ${expr} [${dt}]`; acc.total += r.total; acc.rolls = [...acc.rolls, ...r.rolls];
  // #1026 same-shape guard: stamp only when the rider actually landed (r non-null).
  // The modal branch stamps on resolution in useModalHandlers.js
  // (handleDivineFuryDamageType) — landed only. W11(a) batch-2 convergence
  // (fixpass#847): the stamp is the canonical { round, activeCreature } record
  // (the sibling frenzy lane's write above).
  if (r) setRuntimeValue(ctx.playerStats.name, '_divineFuryUsedRound', { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
  return acc;
}

// CLA-044 twin of contextBuilder-sync — shared pure grant logic extracted to
// ../brutalStrikeGrants.js (brutalStrikeTeForOption / buildBrutalStrikeGrantEntry).

function applyBrutalStrikeTargetEffects(ctx, rider) {
  const effectChoices = getRuntimeValue(ctx.playerStats.name, '_brutalStrikeEffects', ctx.campaignName) || [];
  const targetName = ctx.targetName;
  if (effectChoices.length === 0 || !targetName) return;

  let storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
  const riderOptions = rider.options || [];
  const clockEffects = [];

  for (const choiceName of effectChoices) {
    const option = riderOptions.find(o => o.name === choiceName);
    if (!option) continue;
    const grant = brutalStrikeTeForOption(option, ctx.playerStats.name, targetName);
    if (!grant) continue;
    if (grant.replace) {
      storedEffects = storedEffects.filter(te => !(te.target === targetName && te.effect === grant.te.effect && te.source === ctx.playerStats.name && te.option === option.name));
    }
    storedEffects = [...storedEffects, grant.te];
    if (grant.clock) {
      clockEffects.push({ type: 'remove_target_effect', effectKey: grant.te.effect, source: ctx.playerStats.name, option: option.name, target: targetName });
    }
    addEntry(ctx.campaignName, buildBrutalStrikeGrantEntry(option, grant.te, ctx.playerStats.name, targetName))
      .catch((e) => { console.error('[brutalStrike:log-error]', e); });
  }
  writeTargetEffectsBucket(storedEffects, ctx.campaignName);
  if (clockEffects.length > 0) {
    addExpiration({ attackerName: ctx.playerStats.name, targetName, effects: clockEffects, campaignName: ctx.campaignName, rounds: undefined, expireOnCreatureName: ctx.playerStats.name });
  }
}

// S70 (owner rulings 6a+6b, 2026-12-22 — fixpass#1148) — the brutal-strike
// formula-label gate. The retired `|| 'same_as_weapon'` tail FABRICATED the
// declaration token as the label when the row authored no damageType (6a) and
// even leaked the raw token when it DID declare (6b). The ruling composes:
// RESOLVE what is declared, REFUSE LOUDLY what is neither declared nor
// resolvable. [6b] a declared 'same_as_weapon' resolves through #1123's two
// authored legs (sameAsWeaponRiderLabel — the rider's own name, else the
// attack row's authored damageType); an explicit type lowercases as authored.
// [6a] an absent/empty/non-string damageType refuses — a token is a
// DECLARATION, never a default. Unlike the melee/heavy lanes'
// resolveRiderDamageType chain, the absent face here does NOT borrow the
// attack row (the ruling guards it; it does not route it). null = the
// caller's loud zero-contribution refusal.
function brutalStrikeDamageLabel(rider, ctx) {
  const authored = rider.damageType;
  if (typeof authored !== 'string' || authored.trim() === '') return null;
  if (authored === 'same_as_weapon') return sameAsWeaponRiderLabel(rider, ctx);
  return authored.toLowerCase();
}

function applyBrutalStrikeBonuses(ctx, acc) {
  const brutalStrikeActive = getRuntimeValue(ctx.playerStats.name, '_brutalStrikeActive', ctx.campaignName);
  if (!brutalStrikeActive) return acc;
  const allAutomation = [...(ctx.playerStats.automation.actions || []), ...(ctx.playerStats.automation.passives || [])];
  const rider = selectBrutalStrikeRiders(allAutomation)[0];
  if (!rider) return acc;

  // Validate-first label resolution (S70 6a+6b — see brutalStrikeDamageLabel):
  // BEFORE the roll, the frenzy lane's ordering (:260-267) — a corrupt face
  // declines with ZERO contribution and ZERO writes: no dice, no formula
  // bytes, no targetEffects, no log claim, and the sticky stays UNTOUCHED
  // (the player's spent Brutal Strike is not consumed on a corrupt face; the
  // arm lane can re-arm — the latch/uses-untouched idiom of this file).
  const label = brutalStrikeDamageLabel(rider, ctx);
  if (label === null) {
    console.error(`[attackRollBonuses] brutal strike rider "${rider.name ?? rider.damageExpression}" carries no resolvable damage-type label (damageType absent, or same_as_weapon with no rider name and no attack-row damageType) — zero contribution, sticky untouched`);
    return acc;
  }

  const r = rollExpression(rider.damageExpression);
  if (r) {
    acc.formula += ` + ${rider.damageExpression} [${label}]`;
    acc.total += r.total;
    acc.rolls = [...acc.rolls, ...r.rolls];
  }

  applyBrutalStrikeTargetEffects(ctx, rider);

  const targetName = ctx.targetName;
  addEntry(ctx.campaignName, { type: 'ability_use', characterName: ctx.playerStats.name, abilityName: rider.name, description: `${ctx.playerStats.name} used ${rider.name} on ${targetName}`, targetName }).catch((e) => { console.error("[attackRollBonuses:log-error]", e); });

  setRuntimeValue(ctx.playerStats.name, '_brutalStrikeActive', null, ctx.campaignName);
  setRuntimeValue(ctx.playerStats.name, '_brutalStrikeEffects', null, ctx.campaignName);
  return acc;
}

export function buildAutomationBonusesStep() {
  return {
    name: 'automationBonuses',
    subscribe: 'superiority:applied',
    emit: 'automation:applied',
    condition: (ctx) => (!!ctx.playerStats.automation?.actions || !!ctx.playerStats.automation?.passives),
    handler: async (ctx) => {
      let acc = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      acc = applyMeleeWeaponHitBonuses(ctx, acc);
      // fixpass#1126 S6 (Class A/E): the monk_weapon_or_unarmed_hit rider lane is
      // RETIRED — its only disk passenger was the FABRICATED non-book level-10
      // 'Elemental Strike' row (deleted; the 2024 PHB Warrior of the Elements grants
      // nothing at level 10 — features land at 3/3/6/11/17), and its damage-type leg
      // read the never-written '_Elemental_Attunement_option' key with a fabricated
      // `|| 'fire'` tail (git -S: zero writers in all history). The remaining
      // monk-trigger disk rows are save_only Stunning Strike (both rulesets) — never
      // this lane.
      acc = applyHeavyWeaponHitBonuses(ctx, acc);
      acc = applyFrenzyBonuses(ctx, acc);
      const fury = applyDivineFuryBonuses(ctx, acc);
      if (fury.modalResult) return fury.modalResult;
      acc = fury;
      acc = applyBrutalStrikeBonuses(ctx, acc);
      return { data: acc };
    },
  };
}

const underscored = (name) => name.replace(/\s+/g, '_');

function weaponHitChoiceSkips(ctx, bonus) {
  const optKey = `_${underscored(bonus.upgrades || bonus.name)}_option`;
  const chosen = getRuntimeValue(ctx.playerStats.name, optKey, ctx.campaignName);
  if (!(bonus.options?.length > 0)) return false;
  return !chosen || !chosen.toLowerCase().includes('strike');
}

function weaponHitBonusSpent(ctx, bonus, usedKey, round) {
  // W11(a) single-shape read: the canonical { round, activeCreature } record.
  if (bonus.oncePerTurn) {
    const storedLatch = getRuntimeValue(ctx.playerStats.name, usedKey, ctx.campaignName);
    const latchRound = readLatchRound(storedLatch);
    // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
    // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
    // mirror): a corrupt stored latch resolves to a non-finite round (a non-
    // record face has no .round; a record's .round can be NaN/'abc'), and the
    // former `?.round === round` FAILED OPEN — the weapon-hit bonus re-applied
    // in the same round (a DECISION leak, not a NaN write — the stamp side
    // writes a finite round). FAIL CLOSED: loud console.error + the spent
    // (skip) face — the caller's existing `return null` refusal — ZERO writes
    // (no latch stamp, no uses spend), no refusal-log row (developer guard — a
    // corrupt store is NOT an already-used row). Finiteness, not typeof.
    if (!Number.isFinite(latchRound)) {
      console.error(`[attackRollBonuses] Refusing weapon-hit bonus "${bonus.name}" — stored round latch is not a finite number:`, ctx.playerStats.name, usedKey);
      return true;
    }
    if (latchRound === round) return true;
  }
  if (bonus.uses_expression && bonus.recharge) {
    const usesKey = `_${underscored(bonus.name)}_uses`;
    const cur = Number(getRuntimeValue(ctx.playerStats.name, usesKey, ctx.campaignName) ?? bonus.usesMax);
    if (cur <= 0) return true;
  }
  return false;
}

function consumeWeaponHitUses(ctx, bonus, usedKey, round) {
  // W11(a): canonical { round, activeCreature } record shape.
  if (bonus.oncePerTurn) setRuntimeValue(ctx.playerStats.name, usedKey, { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
  if (bonus.uses_expression && bonus.recharge) {
    const usesKey = `_${underscored(bonus.name)}_uses`;
    const stored = getRuntimeValue(ctx.playerStats.name, usesKey, ctx.campaignName);
    const cur = Number(stored ?? bonus.usesMax);
    // NaN-GATE family PART 2(5) WRITER-SIDE guard (fixpass⚠#371 census —
    // attackRollBonuses.js:325 coercion feeds the spend below): `NaN > 0` is
    // FALSE so NaN faces already fail the gate closed, but +Infinity is the
    // fail-OPEN face (Infinity > 0 is true) — the write would stamp
    // Infinity − 1 = Infinity into the uses bucket (permanently). TWO-operand:
    // the default leg (bonus.usesMax) may be absent for data-shape reasons —
    // only a PRESENT corrupt stored bucket is refused here (#361 precedent);
    // an absent-default NaN still fails the `cur > 0` gate closed. Refuse
    // loudly naming the defect + holder + stored face, the leg's own skip,
    // ZERO writes. Finiteness, not typeof; finite and numeric-string faces
    // untouched.
    if (stored != null && !Number.isFinite(cur)) {
      console.error('[attackRollBonuses] Refusing weapon-hit uses spend — stored uses bucket is not a finite number:', ctx.playerStats.name, usesKey, stored);
      return;
    }
    if (cur > 0) setRuntimeValue(ctx.playerStats.name, usesKey, cur - 1, ctx.campaignName);
  }
}

function weaponHitModalResult(bonus, r) {
  return {
    data: { _weaponHitPending: true, bonusExpr: bonus.damageExpression, bonusTotal: r.total, bonusRolls: r.rolls, _weaponHitOnceKey: `_${underscored(bonus.name)}_usedRound` },
    modal: { type: 'damageTypeChoice', props: { title: `${bonus.name} — Damage Type`, types: bonus.damageType.split(/\s+or\s+/).flatMap(t => t.split(/\s+/)).filter(Boolean) } },
  };
}

// SP-112: 'weapon_attack_hit' / 'weapon_or_beast_form_attack_hit' riders
// (Blessed Strikes/Divine Strike, Dreadful Strikes, Lunar Form) are WEAPON-ONLY.
// Mirror the combatSuperiorityQueries.js gate (`trigger weapon_attack_hit &&
// !isWeaponAttack → skip`) and the FT-071 `!attack.school && weaponType !== 'spell'`
// discriminator: a SPELL attack (Spiritual Weapon force, Luminous Arrow — any
// autoDamage carrying a spell school or spell attackType) must never collect a
// weapon damage_bonus, stamp _Divine_Strike_usedRound, or open the damage-type modal.
function isSpellAttackContext(ctx) {
  return !!ctx.autoDamageSchool
    || ctx.attack?.weaponType === 'spell'
    || ctx.attack?.attackType === 'spell'
    || !!ctx.attack?.school
    || ctx.attack?.isWeaponAttack === false;
}

function collectWeaponHitBonuses(ctx) {
  const all = [...(ctx.playerStats.automation.actions || []), ...(ctx.playerStats.automation.passives || [])];
  const upgraded = new Set(all.filter(b => b.upgrades).map(b => b.upgrades));

  return ctx.playerStats.automation.actions.filter(
    a => a.type === 'damage_bonus' && (a.trigger === 'weapon_attack_hit' || a.trigger === 'weapon_or_beast_form_attack_hit')
  ).filter(b => !upgraded.has(b.name));
}

function applyWeaponHitBonus(ctx, bonus, round, acc) {
  if (weaponHitChoiceSkips(ctx, bonus)) return null;

  const usedKey = `_${underscored(bonus.name)}_usedRound`;
  if (weaponHitBonusSpent(ctx, bonus, usedKey, round)) return null;

  // #1241-family: disk riders (Blessed/Improved Blessed, Dreadful, Lunar) are all
  // pure dice and roll cleanly — the old `if (!r) return null;` was a latent silent
  // zero for any future flat/token misauthored row. Shape-gate + roll-fail LOUD,
  // mirroring the frenzy gate:100/:105 vocabulary in this file; a declined rider
  // touches no uses/consume lanes (return before consumeWeaponHitUses).
  if (!riderExprIsDice(bonus.damageExpression)) {
    console.error(`[attackRollBonuses] unrecognized weapon-hit rider "${bonus.name ?? bonus.damageExpression}" expression "${bonus.damageExpression}" — zero contribution, uses untouched`);
    return null;
  }
  const r = rollExpression(bonus.damageExpression);
  if (!r) {
    console.error(`[attackRollBonuses] weapon-hit rider "${bonus.name ?? bonus.damageExpression}" failed to roll dice expression "${bonus.damageExpression}" — zero contribution, uses untouched`);
    return null;
  }

  const dt = bonus.damageType || '';
  if (dt.includes(' or ')) {
    return weaponHitModalResult(bonus, r);
  }
  acc.formula += ` + ${bonus.damageExpression} [${dt.toLowerCase()}]`;
  acc.total += r.total;
  acc.rolls = [...acc.rolls, ...r.rolls];

  consumeWeaponHitUses(ctx, bonus, usedKey, round);
  return null;
}

export function buildWeaponHitBonusesStep() {
  return {
    name: 'weaponHitBonuses',
    subscribe: 'automation:applied',
    emit: 'weapon_hit:applied',
    condition: (ctx) => !!ctx.playerStats.automation?.actions,
    handler: async (ctx) => {
      const acc = { formula: ctx.formula, total: ctx.total, rolls: [...(ctx.rolls || [])] };
      if (isSpellAttackContext(ctx)) return { data: acc };

      const bonuses = collectWeaponHitBonuses(ctx);
      const round = getCurrentCombatRound(ctx.campaignName);

      for (const bonus of bonuses) {
        const modalResult = applyWeaponHitBonus(ctx, bonus, round, acc);
        if (modalResult) return modalResult;
      }

      return { data: acc };
    },
  };
}

// #1035: consume the authored extraDamageType on natural_20_attack_roll rows.
// Disk census (public/data + 2024 + campaigns): the ONLY row carrying it is
// 2024 feats.json 'Boon Of Irresistible Offense' → Overwhelming Strike, string
// shape 'same_as_attack'. Mirrors the frenzyDamageLabel byte-style:
// same_as_* resolves to the attack's own type, explicit types lowercase as
// authored; missing type = unauthored metadata -> honest zero extra (loud).
// No-fallback law (charter Class A — the #1098 attack-lane family): the
// fabricated `|| 'Slashing'` tail is RETIRED — same_as_attack with a typeless
// attack row (corrupt-only: attack rows derive damage_type from
// equipment.json, zero typeless) returns '' = the caller's loud zero-extra
// refusal, the honest face.
function natural20DamageLabel(ctx, a) {
  const raw = String(a.extraDamageType || '').trim();
  if (!raw) return '';
  if (raw.toLowerCase() === 'same_as_attack') {
    const attackType = ctx.attack?.damageType;
    return typeof attackType === 'string' && attackType.trim() !== '' ? attackType.toLowerCase() : '';
  }
  return raw.toLowerCase();
}

function resolveNatural20Expression(a, playerStats) {
  const expr = a.extraDamageExpression || '';
  if (expr !== 'increased_ability_score') return expr;
  const abilityName = a.abilityIncreased || null;
  if (abilityName) {
    const abil = playerStats.abilities?.find(x => x.name === abilityName);
    return abil?.bonus || 0;
  }
  const strBonus = playerStats.abilities?.find(x => x.name === 'Strength')?.bonus || 0;
  const dexBonus = playerStats.abilities?.find(x => x.name === 'Dexterity')?.bonus || 0;
  return Math.max(strBonus, dexBonus);
}

export function buildNatural20BonusesStep() {
  const OVERWHELMING_STRIKE_TEST_ROLL = 20;

  return {
    name: 'natural20Bonuses',
    subscribe: 'weapon_hit:applied',
    emit: 'n20:applied',
    condition: (ctx) => {
      const d20Val = ctx.d20Roll;
      const matches = ctx.isNatural20 || (d20Val >= OVERWHELMING_STRIKE_TEST_ROLL);
      const hasActions = !!ctx.playerStats.automation?.actions;
      return matches && hasActions;
    },
    handler: async (ctx) => {
      let formula = ctx.formula;
      let total = ctx.total;
      let rolls = [...(ctx.rolls || [])];

      const matchingActions = ctx.playerStats.automation.actions.filter(x => x.type === 'damage_bonus' && x.trigger === 'natural_20_attack_roll');
      for (const a of matchingActions) {
        // #1035: extraDamageType is the append gate — every authored
        // natural_20_attack_roll row on disk carries it; without a consumed
        // damage type the rider contributes zero extra (no silent [name] label).
        const dt = natural20DamageLabel(ctx, a);
        if (!dt) {
          console.error(`[natural20Bonuses] "${a.name}" extraDamageType unresolvable (missing, or same_as_attack with a typeless attack row) — zero extra damage (#1035)`);
          continue;
        }
        const expr = resolveNatural20Expression(a, ctx.playerStats);
        if (!(expr || expr === 0)) {
          console.error(`[natural20Bonuses] "${a.name}" missing extraDamageExpression — zero extra (#1241-family)`);
          continue;
        }
        const r = rollExpression(String(expr));
        if (r) {
          formula += ` + ${expr} [${dt}]`;
          total += r.total;
          rolls = [...rolls, ...r.rolls];
        } else if (Number.isFinite(Number(expr))) {
          // Flat numeric leg kept (CANON 'increased_ability_score' → +5/+0, #1035):
          // numeric strings honest-coerce; anything neither rollable nor finite
          // declined LOUD instead of the old silent no-else zero.
          formula += ` + ${expr} [${dt}]`;
          total += Number(expr);
        } else {
          console.error(`[natural20Bonuses] "${a.name}" expression "${expr}" neither rolls nor resolves to a finite flat — zero extra`);
        }
      }

      return { data: { formula, total, rolls } };
    },
  };
}

// W11(a) single-shape read: the canonical { round, activeCreature } record —
// hoisted out of the step handler's condition to keep its complexity budget
// (the null-safe record read is one branch the handler cannot spare). ROUND-
// LATCH FAMILY FIX WAVE BATCH D: readLatchRound's null leg keeps the absent
// baseline byte-identical; the finiteness gate below closes the former fail-
// open leg — an absent or corrupt store used to read undefined, which never
// matches a round, so the gate answered "not spent" and the rider re-fired.
function celestialLatchSpentThisRound(characterName, usedKey, round) {
  const storedLatch = getRuntimeValue(characterName, usedKey);
  const latchRound = readLatchRound(storedLatch);
  // Validate-first guard (fixpass#849 census F5/F6 — ROUND-LATCH FAMILY FIX
  // WAVE BATCH D, the damageReductionHandler:165-182 #361 fail-open LATCH
  // mirror): a corrupt stored latch resolves to a non-finite round (a non-record
  // face has no .round; a record's .round can be NaN/'abc'), and the former
  // `?.round === round` FAILED OPEN — the rider re-applied with the round left
  // unspent (a DECISION leak, not a NaN write — the stamp side writes a finite
  // round). FAIL CLOSED: loud console.error + the spent (skip) face — the
  // caller's existing `{ data: {} }` refusal — ZERO writes (no latch stamp), no
  // refusal-log row (developer guard — a corrupt store is NOT an already-used
  // row). Finiteness, not typeof.
  if (!Number.isFinite(latchRound)) {
    console.error('[celestialRevelation] Refusing celestial revelation rider — stored round latch is not a finite number:', characterName, usedKey);
    return true;
  }
  return latchRound === round;
}

export function buildCelestialRevelationStep() {
  return {
    name: 'celestialRevelation',
    subscribe: 'n20:applied',
    emit: 'celestial:applied',
    condition: (ctx) => !!ctx.playerStats.automation?.passives,
    handler: async (ctx) => {
      if (!ctx.targetName) return { data: {} };
      const riders = ctx.playerStats.automation.passives.filter(
        a => a.type === 'attack_rider' && a.damageExpression && a.trigger === 'hit'
      );
      if (riders.length === 0) return { data: {} };

      const activeBuffs = getActiveBuffs(ctx.playerStats.name, ctx.campaignName);
      const names = ['Heavenly Wings', 'Inner Radiance', 'Necrotic Shroud'];
      const active = activeBuffs.find(b => names.includes(b.name));
      if (!active) return { data: {} };

      const rider = riders.find(r => r.name === active.name);
      if (!rider) return { data: {} };

      const usedKey = `_${rider.name.replace(/\s+/g, '_')}_usedRound`;
      const round = getCurrentCombatRound(ctx.campaignName);
      // W11(a) single-shape read: the canonical { round, activeCreature } record.
      if (rider.oncePerTurn && celestialLatchSpentThisRound(ctx.playerStats.name, usedKey, round)) return { data: {} };

      // CLA-048: rider tokens ('proficiency_bonus') are unrollable raw by
      // diceRoller (NdM/constants only) — resolve first via automation token
      // table (CLA-016 inert family), then roll dice or take the flat value.
      // Spell-origin hits ("attack or a spell") have no rider consumer outside
      // this attack pipeline (§70 zero-consumer advisory; GM-adjudicated).
      const resolvedExpr = resolveDiceExpression(rider.damageExpression, ctx.playerStats);
      const r = rollExpression(resolvedExpr);
      const bonusValue = r ? r.total : parseConstant(resolvedExpr);
      if (typeof bonusValue !== 'number' || !Number.isFinite(bonusValue) || bonusValue <= 0) {
        console.error(`[celestialRevelation] Unresolvable rider damage expression "${rider.damageExpression}"`);
        return { data: {} };
      }
      const dt = (rider.damageType || '').toLowerCase();
      const formula = `${ctx.formula} + ${resolvedExpr} [${dt}]`;
      const total = ctx.total + bonusValue;
      const rolls = [...(ctx.rolls || []), ...(r ? r.rolls : [])];
      // W11(a): canonical { round, activeCreature } record shape.
      if (rider.oncePerTurn) setRuntimeValue(ctx.playerStats.name, usedKey, { round, activeCreature: ctx.playerStats.name }, ctx.campaignName);
      return { data: { formula, total, rolls } };
    },
  };
}
