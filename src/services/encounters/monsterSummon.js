// MA-0648: monster-side summon affordance for actions[] rows authored
// automation:{type:"monster_summon", options:[{monster},{monster,chance}]}
// (Drow Mage "Summon Demon" — formerly a zero-affordance inert row).
// One chip click = gate → coin-flip adjudication (d100 ≤ chance×100 picks
// the chance option, else the first chance-less fallback) → spawn the
// chosen monster into combatSummary as an ally of the caster, initiative
// right after the caster (summonSpiritHandler's spawn seam: cs push + sort
// + storage.set + combat-summary-updated dispatch), te "summoned" registered
// on the spawn, every step logged. Uses economy reuses the MA-0020
// monsterSpellUses gate/spend/refusal untouched (numeric uses/maxUses).
// "Can't summon other demons", dismiss-as-action and the exact 10-minute
// expiry clock stay §70 advisory residuals on the summon log.
// MA-0664: optional `count` dice (Dust Mephit "Variant: Summon Mephits" —
// 25% chance of 1d4 dust mephits): the count roll lands AFTER the chance
// flip succeeds (failed flip = zero count roll, zero spawn); N copies spawn
// with unique names via the EB getNextUniqueMonsterName seam, ONE summons
// log lists all names + count detail, te "summoned" per spawn carrying the
// row's duration_minutes. Rows without `count` spawn exactly one copy,
// byte-identical to MA-0648 behavior.
// MA-1215: Myconid Sovereign "Animating Spores" — RECHARGE-economy summon
// row (recharge:"3", no uses/maxUses, no chance flip): the live MA-0031
// monsterRechargeGate/spendMonsterRecharge channel (MA-0882 byte-shape) is
// consulted/spent on the summon click — spent refuses `<slug>_refused`
// zero-spawn, fresh spends (ability_use log) then spawns the disk
// "myconid-spore-servant" block. Rows WITHOUT recharge stay byte-identical;
// rows WITHOUT duration_minutes carry the authored advisory verbatim (the
// §70 24h-rise / 1d4+1-week clocks are never fabricated as "10 minutes").
import { addEntry } from '../ui/logService.js';
import { registerTargetEffect } from '../combat/conditions/targetEffectDefinitions.js';
import { rollDie, rollExpression } from '../dice/diceRoller.js';
import { applyDamageToTarget } from '../rules/combat/applyDamage.js';
import { resolveAppliedDamage } from '../../hooks/combat/handlers/damageHandlerUtils.js';
import { getCombatSummary } from './combatData.js';
import { getNextUniqueMonsterName, getMonsterSaveBonuses } from './encounterToInitiative.js';
import { resolveMonsterIRV } from '../npcs/monsterIrvUtils.js';
import { monsterAbilitySaveUsesGate, spendMonsterAbilityUse, buildAbilitySaveRefusalLog, buildAbilitySaveRefusalPopup } from './monsterAbilityUses.js';
import { MONSTER_RECHARGE_KEY, monsterRechargeGate, spendMonsterRecharge, buildRechargeRefusalPopup, buildRechargeRefusalLog } from './monsterRecharge.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { armDurationClockIfEnforced, zonesClockEnforcementLive } from '../rules/effects/zoneDurationClock.js';
import { loadMonsters } from '../ui/dataLoader.js';
import storage from '../ui/storage.js';
import cloneDeep from 'lodash/cloneDeep.js';

export function isMonsterSummonRow(row) {
  return row?.automation?.type === 'monster_summon'
    && Array.isArray(row.automation.options)
    && row.automation.options.length > 0;
}

// Single honest coin flip: the chance option lands on d100 ≤ chance×100,
// a miss falls back to the first chance-less option (RAW "or attempts to
// summon a shadow demon with a 50 percent chance of success" — else quasit).
// MA-0651: rows with NO chance-less fallback (Drow Priestess "yochlol, 30%
// chance of success" — miss means nothing arrives + self-damage) return
// monster:null on failure so the resolver routes the self-damage leg.
export function adjudicateSummonAttempt(options, rollFn = rollDie) {
  const attempt = options.find(o => o && o.chance != null);
  const fallback = options.find(o => o && o.chance == null) || null;
  if (!attempt) {
    return { monster: (fallback || options[0]).monster, roll: null, success: true, chance: null };
  }
  const roll = rollFn(100);
  const success = roll <= Math.round(attempt.chance * 100);
  return {
    monster: success ? attempt.monster : (fallback ? fallback.monster : null),
    roll,
    success,
    chance: attempt.chance,
  };
}

export function buildSummonCoinFlipLog({ monsterName, action, verdict }) {
  const pct = Math.round((verdict.chance ?? 0) * 100);
  return {
    type: 'roll',
    characterName: monsterName,
    rollType: 'monster_summon_coin_flip',
    name: `${action.name} summon attempt`,
    rolls: verdict.roll != null ? [verdict.roll] : [],
    total: verdict.roll ?? 0,
    bonus: 0,
    mode: 'normal',
    description: `${monsterName} flips for ${action.name}: d100 ${verdict.roll} vs ${pct}% — ${verdict.success ? `success, summons ${verdict.monster}` : (verdict.monster ? `failure, falls back to ${verdict.monster}` : 'failure, no summon answers')}.`,
    timestamp: Date.now(),
  };
}

// MA-1215: rows WITHOUT authored duration_minutes (Myconid Sovereign
// "Animating Spores" — RAW 24-hour rise + 1d4+1 weeks, no week-clock
// primitive, §70) never print a fabricated "10 minutes": the authored
// advisory carries the honest RAW clocks. Rows WITH duration_minutes
// (MA-0648/0651/0664/0757) stay byte-identical.
function summonDurationTail({ action, plural, durationMinutes, campaignName }) {
  if (durationMinutes != null) {
    // L5-003 §8.3 + no-timers T3: authored minute durations are now
    // COMBAT-SCOPED while zones enforcement is live — no round countdown.
    if (zonesClockEnforcementLive(campaignName)) {
      return { sep: ', ', tail: `${plural ? 'remain' : 'remains'} ${durationMinutes} minutes (combat-scoped — despawn when this combat ends, swept at the next initiative roll or a rest; enforcement: zones; dismissing early stays with the GM).` };
    }
    return { sep: ', ', tail: `${plural ? 'remain' : 'remains'} ${durationMinutes} minutes (expiry clock, dismiss-as-action and "can't summon other ${plural ? 'creatures' : 'creature'}" are GM-enforced residuals).` };
  }
  return { sep: '. ', tail: action.automation.advisory || `${plural ? 'remain' : 'remains'} animate until destroyed (GM-adjudicated).` };
}

export function buildSummonSpawnLog({ monsterName, action, summonedNames, countRoll = null, durationMinutes, campaignName }) {
  const names = summonedNames.join(', ');
  const countDetail = countRoll ? `${action.automation.count} rolled ${countRoll.total} (${countRoll.rolls.join(' + ')}): ` : '';
  const plural = summonedNames.length > 1;
  const { sep, tail } = summonDurationTail({ action, plural, durationMinutes, campaignName });
  return {
    type: 'summons',
    characterName: monsterName,
    summonName: names,
    summonCount: summonedNames.length,
    countRoll,
    description: `${monsterName} summons ${countDetail}${names} via ${action.name} — ${plural ? 'allies' : 'ally'} of ${monsterName}, ${plural ? 'appear' : 'appears'} within ${action.automation.range_ft} ft${sep}${tail}`,
    summonedCreatures: summonedNames,
    timestamp: Date.now(),
  };
}

// MA-0651: failed summon with no fallback (Drow Priestess RAW) — the
// summoner takes the authored self_damage_formula damage. Rolled via
// diceRoller, applied through the canonical applyDamageToTarget seam
// (resistances + currentHp + hp_change log), self psychic damage roll
// logged with full detail. fixpass#670 (LOG-ROW COPY over-claim face —
// the #628 family law): the copy claims ONLY what was applied (`applied`
// — #668's producer feeds the resolveAppliedDamage read); refusal (null)
// claims no damage, the roll detail (rolls/total) stays a fact either way.
export function buildSummonSelfDamageLog({ monsterName, action, damageRoll, applied }) {
  const damageType = action.automation.self_damage_type || 'psychic';
  const claim = applied != null
    ? ` — it takes ${applied} ${damageType} damage (rolled ${damageRoll.rolls.join(' + ')})`
    : '';
  return {
    type: 'roll damage',
    characterName: monsterName,
    rollType: 'monster_summon_self_damage',
    name: `${action.name} failed summon backlash`,
    rolls: damageRoll.rolls,
    total: damageRoll.total,
    damageType,
    formula: action.automation.self_damage_formula,
    description: `${monsterName}'s ${action.name} attempt fails${claim}.`,
    timestamp: Date.now(),
  };
}

function selfDamagePending(action, verdict) {
  return !verdict.success && verdict.monster == null && !!action.automation.self_damage_formula;
}

async function resolveSummonSelfDamageOutcome({ action, monsterName, campaignName, setPopupHtml, verdict, remaining, deps }) {
  const getCS = deps.getCombatSummary || getCombatSummary;
  const combatSummary = getCS(campaignName) || { round: 1, creatures: [] };
  if (!Array.isArray(combatSummary.creatures)) combatSummary.creatures = [];
  verdict.selfDamage = await applySummonSelfDamage({ action, monsterName, campaignName, combatSummary, deps });
  setPopupHtml(buildSummonPopup({ monsterName, summonedNames: [], verdict, remaining }));
  return { resolved: true, summonedName: null, summonedNames: [], countRoll: null, verdict, remaining };
}

async function applySummonSelfDamage({ action, monsterName, campaignName, combatSummary, deps }) {
  const log = deps.addEntry || addEntry;
  const rollExpr = deps.rollExpression || rollExpression;
  const apply = deps.applyDamageToTarget || applyDamageToTarget;
  const damageRoll = rollExpr(action.automation.self_damage_formula);
  if (!damageRoll) {
    console.error(`[monsterSummon] unparsable self_damage_formula "${action.automation.self_damage_formula}"`);
    return null;
  }
  const result = await apply(combatSummary, monsterName, damageRoll.total, [action.automation.self_damage_type || 'psychic'], { campaignName, characters: [], attackerName: monsterName });
  // fixpass#668 (?raw face — the #628/#646/#652/#660 family law, #613
  // honest-null contract): the old `result?.finalDamage ?? 0` fabricated a
  // resolved "0 damage" verdict on an engine REFUSAL (null result — the
  // empty-board fallback above, unusable raw, the corrupt-HP leg),
  // indistinguishable from a real immunity 0, and read an INTERCEPTED row's
  // damageDealt (applyDamage.js interceptZeroHitPoints stamps it; finalDamage
  // is absent on intercept rows) as 0. Honest read: resolveAppliedDamage —
  // null on refusal (loud engine contract), damageDealt on intercept, the
  // applied number otherwise; the popup selfNote gates on != null, so a
  // refusal claims NO self-damage.
  const applied = resolveAppliedDamage(result, result?.intercepted);
  // fixpass#670 (LOG-ROW COPY over-claim face — the #628 family law): the
  // roll-detail row used to write BEFORE apply and unconditionally claim
  // "it takes N psychic damage" — damage an engine refusal never applied,
  // and on the intercept/resistance legs the ROLL total instead of the
  // applied value. The write moves below the #668 producer so the copy
  // claims ONLY what was applied — the builder's != null gate is the
  // popup selfNote's gate (one story in log + popup; refusal keeps the
  // roll record with no damage claim, #669's log-entry-no-claim shape).
  // Ordering consequence per #651's precedent: the row lands AFTER the
  // engine's hp_change row.
  await log(campaignName, buildSummonSelfDamageLog({ monsterName, action, damageRoll, applied }));
  return { ...damageRoll, applied };
}

function summonFlipNote(verdict) {
  if (verdict.roll == null) return '';
  return `Coin flip: d100 ${verdict.roll} — ${verdict.success ? 'summon attempt succeeds' : 'attempt fails'}.\n`;
}

function summonCountNote(countRoll) {
  if (!countRoll) return '';
  return ` Count: ${countRoll.formula || 'dice'} rolled ${countRoll.total}.`;
}

// MA-1215 byte-split (hoisted for the complexity cap): authored duration
// prints the exact legacy "for N minutes" clause; an unauthored row (spore
// servant — weeks-clock §70) rides its advisory verbatim instead of the
// fabricated default.
function summonPopupStay(durationMinutes, action, campaignName) {
  if (durationMinutes != null) {
    if (zonesClockEnforcementLive(campaignName)) {
      return `, for ${durationMinutes} ${durationMinutes === 1 ? 'minute' : 'minutes'} (combat-scoped — despawn when this combat ends, swept at the next initiative roll or a rest; enforcement: zones).`;
    }
    return `, for ${durationMinutes} ${durationMinutes === 1 ? 'minute' : 'minutes'} (expiry GM-enforced).`;
  }
  return `. ${action?.automation?.advisory || 'Duration and corpse eligibility are GM-adjudicated.'}`;
}

export function buildSummonPopup({ monsterName, summonedNames, verdict, remaining, countRoll = null, durationMinutes = 10, action = null, campaignName = null }) {
  const flip = summonFlipNote(verdict);
  const usesNote = remaining != null ? ` ${remaining} use(s) left today (resets at dawn, GM-enforced).` : '';
  if (!summonedNames || summonedNames.length === 0) {
    const dmg = verdict.selfDamage;
    // fixpass#668: the applied-damage claim gates on != null — an engine
    // refusal (resolveAppliedDamage's honest null) claims NO self-damage in
    // the popup (#670: the roll-detail log row's copy claims the SAME
    // applied value — one story in log + popup).
    const selfNote = dmg?.applied != null ? ` ${monsterName} takes ${dmg.applied} ${dmg.damageType || 'psychic'} damage (rolled ${dmg.rolls.join(' + ')}).` : '';
    return `<div class="mc-prerequisite-refusal"><h3>${monsterName}'s summon fails</h3><p>${flip}No summon answers the call.${selfNote}${usesNote}</p></div>`;
  }
  const names = summonedNames.join(', ');
  const plural = summonedNames.length > 1;
  const crowd = plural ? `${summonedNames.length} copies join` : `${names} joins`;
  const ally = plural ? 'allies' : 'an ally';
  const stay = summonPopupStay(durationMinutes, action, campaignName);
  return `<div class="mc-prerequisite-refusal"><h3>${monsterName} summons ${names}</h3><p>${flip}${crowd} the fight as ${ally} of ${monsterName}, acting right after it${stay}${summonCountNote(countRoll)}${usesNote}</p></div>`;
}

// fix#79 census (#1136 selfAura precedent): the mid-flight double-spend
// refusal in gateAndSpendSummon used to be LOG-ONLY — spendMonsterAbilityUse
// logs `${slug}_refused` with a loud console guard, but the raced second
// click saw NOTHING. Now it answers in the UI. House refusal-popup SHAPE
// (mc-prerequisite-refusal div, 'refused' / 'no … spent' / 'reset at dawn
// (GM-enforced for monsters)' vocabulary — buildAbilitySaveRefusalPopup
// CANON) with reason-DISTINCT words (#1348): the gate-exhausted arm says
// 'Uses Exhausted'; this arm fired because the spend raced a preceding click
// that already burned the use mid-flight, so it says 'Already Summoning'.
export function buildSummonDoubleSpendRefusalPopup({ monsterName, useKey, maxUses }) {
  return `<div class="mc-prerequisite-refusal"><h3>Already Summoning</h3><p>${monsterName} is already summoning via ${useKey} — a preceding click spent the ${maxUses}/Day use. ${useKey} refused: no second use spent, no summons arrive. Uses reset at dawn (GM-enforced for monsters).</p></div>`;
}

function getCasterInitiativeValue(combatSummary, casterName) {
  const casterCreature = combatSummary.creatures.find(c => c.name === casterName);
  if (casterCreature?.initiative !== '' && casterCreature?.initiative !== undefined) {
    return parseInt(casterCreature.initiative, 10) || 0;
  }
  return 0;
}

// MA-0757: summons fold the source block like summonSpiritHandler does —
// transform at spawn time. `summonMods.actions` carries the row-authored
// reductions ("lacks this action"); `ability_scores` rides the cs combatant
// ONLY when a stat_override exists (Int/Cha 1 boulders), so drow-mage/
// priestess/dust-mephit spawns stay byte-identical.
function buildSummonedCreature({ monster, name, casterName, initiativeValue, summonMods = {} }) {
  const irv = resolveMonsterIRV(monster);
  // Class A run2#5423 (no-fallback law): AC/HP are validated validate-first
  // by resolveSummonSpawn's monster-block guard — read the block's own
  // values; a data hole refuses there, never fabricates AC 10 / HP 10 here.
  const ac = monster.armor_class;
  const hp = monster.hit_points;
  return {
    name,
    type: 'npc',
    monsterType: monster.type,
    size: monster.size || null,
    initiative: String(initiativeValue - 0.1),
    targetName: null,
    ac,
    resistances: irv.resistances,
    immunities: irv.immunities,
    vulnerabilities: irv.vulnerabilities,
    concentration: null,
    maxHp: hp,
    currentHp: hp,
    saveBonuses: getMonsterSaveBonuses(monster),
    monsterIndex: monster.index || null,
    actions: summonMods.actions || monster.actions || [],
    reactions: monster.reactions || [],
    summonedBy: casterName,
    summonSource: 'monster_ability',
    ...(summonMods.ability_scores ? { ability_scores: summonMods.ability_scores } : {}),
  };
}

// MA-0757: Galeb Duhr "Animate Boulders" — the boulder IS the summoner's
// own block ("Each boulder ... lacks this action", RAW), so a self-summon
// (summoned index === summoner's cs monsterIndex) NEVER carries another
// monster_summon automation action: boulders cannot chain-animate, and the
// same guard stops any future self-referential summon from recursing.
// Option-level exclude_actions drops named rows from the spawn; option-level
// stat_override patches ability_scores onto the cs combatant (card stamp via
// npcClickFormHandlers.runMonster). Rows without these fields get the full
// block verbatim (MA-0648/0651/0664 spawns byte-identical).
function resolveSummonMods({ action, monster, combatSummary, monsterName, verdict }) {
  const summonerIndex = combatSummary.creatures.find(c => c.name === monsterName)?.monsterIndex ?? null;
  const option = action.automation.options.find(o => o && o.monster === verdict.monster) || null;
  const selfSummon = !!monster.index && monster.index === summonerIndex;
  const excluded = new Set(option?.exclude_actions || []);
  const actions = (monster.actions || []).filter(a =>
    !excluded.has(a.name) && !(selfSummon && a?.automation?.type === 'monster_summon'));
  const ability_scores = option?.stat_override
    ? { ...(monster.ability_scores || {}), ...option.stat_override }
    : null;
  return { actions, ability_scores };
}

// MA-1215: recharge-economy summon rows (Myconid Sovereign "Animating Spores"
// Recharge 3, no uses/maxUses) consult the live MA-0031 monsterRechargeMap
// FIRST (MA-0882 gateRecharge byte-shape): a spent row refuses with the
// canonical "Not Recharged" popup + `animating_spores_refused` log — zero
// flip, zero spawn, zero spend. Rows WITHOUT a recharge spec (every legacy
// summon) get null gates and stay byte-identical.
async function gateSummonRecharge({ action, monsterName, campaignName, setPopupHtml, log, deps }) {
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const rechargeGate = monsterRechargeGate(action, getRV(monsterName, MONSTER_RECHARGE_KEY) || {});
  if (rechargeGate && !rechargeGate.available) {
    setPopupHtml(buildRechargeRefusalPopup({ monsterName, actionName: action.name, threshold: rechargeGate.threshold }));
    await log(campaignName, buildRechargeRefusalLog({ monsterName, actionName: action.name, rechargeKey: rechargeGate.key, threshold: rechargeGate.threshold }));
    return { ok: false };
  }
  return { ok: true, gate: rechargeGate };
}

async function gateAndSpendSummon({ action, monsterName, campaignName, setPopupHtml, storedUses, deps }) {
  const log = deps.addEntry || addEntry;
  const gate = monsterAbilitySaveUsesGate(action, storedUses);
  if (gate?.exhausted) {
    setPopupHtml(buildAbilitySaveRefusalPopup({ monsterName, useKey: gate.useKey, maxUses: gate.maxUses }));
    await log(campaignName, buildAbilitySaveRefusalLog({ monsterName, useKey: gate.useKey, maxUses: gate.maxUses }));
    return { ok: false };
  }
  if (!gate) return { ok: true, remaining: null };
  const remaining = await spendMonsterAbilityUse({ monsterName, use: { useKey: gate.useKey, maxUses: gate.maxUses, actionName: action.name }, campaignName, deps });
  if (remaining == null) {
    // fix#79 census (#1136 precedent): mid-flight refused spend no longer
    // refuses silently — the raced second click answers with the reason-
    // distinct 'Already Summoning' popup. Log stays (spendMonsterAbilityUse
    // already logged `${slug}_refused`, zero spend, audit side correct).
    setPopupHtml(buildSummonDoubleSpendRefusalPopup({ monsterName, useKey: gate.useKey, maxUses: gate.maxUses }));
    return { ok: false };
  }
  return { ok: true, remaining };
}

function spawnSummonedCreatures({ combatSummary, monster, monsterName, campaignName, count, durationMinutes, summonMods, deps }) {
  // Base name on an empty board (expandMonstersToCreatures naming),
  // numbered suffix on collision (EB-join getNextUniqueMonsterName seam);
  // MA-0664: N copies spawn in sequence so each collision re-suffixes.
  const register = deps.registerTargetEffect || registerTargetEffect;
  const summonedNames = [];
  for (let i = 0; i < count; i++) {
    const summonedName = combatSummary.creatures.some(c => c.name === monster.name)
      ? getNextUniqueMonsterName(monster.name, combatSummary.creatures)
      : monster.name;
    const initiativeValue = getCasterInitiativeValue(combatSummary, monsterName);
    combatSummary.creatures.push(buildSummonedCreature({ monster, name: summonedName, casterName: monsterName, initiativeValue, summonMods }));
    register(campaignName, summonedName, 'summoned', monsterName, { duration: durationMinutes != null ? `${durationMinutes}_minutes` : 'gm_adjudicated' });
    summonedNames.push(summonedName);
  }
  combatSummary.creatures.sort((a, b) => {
    const aInit = a.initiative === '' || a.initiative === undefined ? 0 : Number(a.initiative);
    const bInit = b.initiative === '' || b.initiative === undefined ? 0 : Number(b.initiative);
    return bInit - aInit;
  });
  const setCS = deps.setCombatSummary || ((cs) => storage.set('combatSummary', cloneDeep(cs), campaignName));
  setCS(combatSummary);
  if (!deps.skipDomEvents) {
    // Mid-combat summon = PURE board refresh (owner decision 2026-11-10,
    // bug-summon-lanes-initiative-rolled-board-refresh): a summon inherits
    // the caster's initiative, it is NOT a new-combat seam. Dispatching
    // `initiative-rolled` here let the mount-scoped new-combat wipes (OA
    // markers, round flags, Hunter's Mark, Vex latch…) fire only when the
    // matching view happened to be mounted. `combat-summary-updated` is the
    // benign adoption event — mirrors summonedCreatureService.js.
    window.dispatchEvent(new CustomEvent('combat-summary-updated'));
  }
  return summonedNames;
}

// One chip click: exhausted rows refuse with zero roll/zero spend/zero spawn;
// MA-1215: recharge rows FIRST consult the live MA-0031 recharge map (a spent
// row refuses `<slug>_refused` zero-spawn, MA-0882 byte-shape). Otherwise
// spend 1/Day FIRST (double-spend guard), spend the recharge (ability_use
// log), coin-flip, roll the optional MA-0664 count dice only AFTER the flip
// lands, spawn N copies into combatSummary as allies acting right after the
// caster, register te "summoned" per spawn, and log attempt + count/spawn
// detail.
export async function resolveMonsterSummonRow({ action, monsterName, campaignName, setPopupHtml, storedUses = {}, deps = {} }) {
  if (!isMonsterSummonRow(action)) return { resolved: false, reason: 'not-monster-summon' };
  const log = deps.addEntry || addEntry;
  const recharged = await gateSummonRecharge({ action, monsterName, campaignName, setPopupHtml, log, deps });
  if (!recharged.ok) return { resolved: false, reason: 'not-recharged' };
  const gateResult = await gateAndSpendSummon({ action, monsterName, campaignName, setPopupHtml, storedUses, deps });
  if (!gateResult.ok) return { resolved: false, reason: 'exhausted' };
  const remaining = gateResult.remaining;
  if (recharged.gate) await spendMonsterRecharge({ monsterName, action, campaignName, deps });

  const verdict = adjudicateSummonAttempt(action.automation.options, deps.rollDie || rollDie);
  // MA-0757: chance-less rows (Galeb Duhr "magically animates" — no d100
  // attempt) skip the coin-flip log entirely; a guaranteed summon is not a
  // flip, so logging "d100 null vs 0%" would be dishonest. Rows WITH a
  // chance (drow mage/priestess, dust mephit) log the flip byte-identical.
  if (verdict.roll != null) await log(campaignName, buildSummonCoinFlipLog({ monsterName, action, verdict }));

  // MA-0651: no chance-less fallback + failed flip → nothing spawns, the
  // summoner takes the authored self-damage instead (both outcomes logged).
  if (selfDamagePending(action, verdict)) {
    return resolveSummonSelfDamageOutcome({ action, monsterName, campaignName, setPopupHtml, verdict, remaining, deps });
  }

  // MA-0664: failed flip with no fallback and no self-damage (Dust Mephit
  // 25%) — honest zero-count/zero-spawn refusal popup, use already spent.
  if (verdict.monster == null) {
    setPopupHtml(buildSummonPopup({ monsterName, summonedNames: [], verdict, remaining }));
    return { resolved: true, summonedName: null, summonedNames: [], countRoll: null, verdict, remaining };
  }

  return resolveSummonSpawn({ action, monsterName, campaignName, setPopupHtml, verdict, remaining, deps });
}

// MA-0664: count dice roll lands ONLY after the chance flip has landed a
// monster (rows without count spawn one copy, byte-identical).
// MA-0757: numeric count is a CONSTANT (Galeb Duhr "one or two" authored as
// the adjudicable max 2 — RAW GM choice, no chooser seam app-wide, so two
// boulders spawn and the GM holds one back for "one"); constants roll ZERO
// dice. unparsable dice → caller fails honestly.
function resolveSummonCount({ action, deps }) {
  const raw = action.automation.count;
  if (typeof raw === 'number') return { count: raw, countRoll: null, unparsable: false };
  // MA-0664 PINNED contract (excluded from the no-fallback conversion): a row
  // WITHOUT count spawns exactly one copy — absence is authored, never
  // fabricated, so the explicit 1 below is the contract itself.
  if (raw == null) return { count: 1, countRoll: null, unparsable: false };
  // Class A run2#5423 (no-fallback law): any other non-dice count type is a
  // data hole — refuse through the existing unparsable contract (caller: loud
  // console.error + fail popup + resolved:false 'count-unparsable', zero
  // writes), never fabricate a count of 1.
  if (typeof raw !== 'string') return { count: null, countRoll: null, unparsable: true };
  const countRoll = (deps.rollExpression || rollExpression)(raw);
  return countRoll ? { count: countRoll.total, countRoll, unparsable: false } : { count: 1, countRoll: null, unparsable: true };
}

// Class A run2#5423 (no-fallback law): validate-first data-hole guards for
// the spawn — the monster block must carry numeric armor_class/hit_points and
// the row must carry numeric range_ft, or the summon refuses (the
// monster-not-found shape: loud console.error + fail popup + resolved:false,
// zero cs/te writes). Returns the refusal reason, or null when the data is
// sound. Hoisted for the complexity cap (the summonPopupStay precedent).
function summonSpawnDataHole({ action, monster, monsterName, verdict, remaining, setPopupHtml }) {
  if (typeof monster.armor_class !== 'number' || typeof monster.hit_points !== 'number') {
    console.error(`[monsterSummon] Monster "${monster.index}" block data hole — armor_class ${JSON.stringify(monster.armor_class)}, hit_points ${JSON.stringify(monster.hit_points)} (need numbers); summon refused, no fabricated AC/HP`);
    setPopupHtml(buildSummonPopup({ monsterName, summonedNames: [], verdict, remaining }));
    return 'monster-block-invalid';
  }
  if (typeof action.automation.range_ft !== 'number') {
    console.error(`[monsterSummon] action "${action.name}" on ${monsterName} data hole — range_ft ${JSON.stringify(action.automation.range_ft)} (need number); summon refused, no fabricated range`);
    setPopupHtml(buildSummonPopup({ monsterName, summonedNames: [], verdict, remaining }));
    return 'range-unauthored';
  }
  return null;
}

async function resolveSummonSpawn({ action, monsterName, campaignName, setPopupHtml, verdict, remaining, deps }) {
  const log = deps.addEntry || addEntry;
  const monsters = deps.monsters || await loadMonsters();
  const monster = monsters.find(m => m.index === verdict.monster);
  if (!monster) {
    console.error(`[monsterSummon] Monster "${verdict.monster}" not found in monsters.json`);
    setPopupHtml(buildSummonPopup({ monsterName, summonedNames: [], verdict, remaining }));
    return { resolved: false, reason: 'monster-not-found' };
  }
  const hole = summonSpawnDataHole({ action, monster, monsterName, verdict, remaining, setPopupHtml });
  if (hole) return { resolved: false, reason: hole };

  const { count, countRoll, unparsable } = resolveSummonCount({ action, deps });
  if (unparsable) {
    console.error(`[monsterSummon] unparsable count "${action.automation.count}" on ${action.name}`);
    setPopupHtml(buildSummonPopup({ monsterName, summonedNames: [], verdict, remaining }));
    return { resolved: false, reason: 'count-unparsable' };
  }
  const durationMinutes = action.automation.duration_minutes ?? null;

  const getCS = deps.getCombatSummary || getCombatSummary;
  const combatSummary = getCS(campaignName) || { round: 1, creatures: [] };
  if (!Array.isArray(combatSummary.creatures)) combatSummary.creatures = [];
  const summonMods = resolveSummonMods({ action, monster, combatSummary, monsterName, verdict });
  const summonedNames = spawnSummonedCreatures({ combatSummary, monster, monsterName, campaignName, count, durationMinutes, summonMods, deps });

  // L5-003 §8.3 (triage #1): authored duration_minutes + zones enforcement
  // live ⇒ a REAL expiry clock (CLA-334 minutes×10) despawning via the
  // existing remove_summoned_creatures handler. OFF / unauthored duration ⇒
  // armDurationClockIfEnforced writes nothing — legacy advisory verbatim.
  const armedRounds = armDurationClockIfEnforced({
    campaignName,
    ownerName: monsterName,
    targetName: monsterName,
    effects: [{ type: 'remove_summoned_creatures', spell: action.name }],
    durationText: durationMinutes != null ? `${durationMinutes} minute` : null,
  });
  if (armedRounds != null) {
    await log(campaignName, {
      type: 'automation',
      automationType: 'duration_clock_armed',
      characterName: monsterName,
      abilityName: action.name,
      description: typeof armedRounds === 'string'
        ? armedRounds === 'combat'
          ? `Expiry clock armed: ${summonedNames.join(', ')} despawn when this combat ends — swept at the next initiative roll or a rest (enforcement: zones).`
          : armedRounds === 'rest'
            ? `Expiry clock armed: ${summonedNames.join(', ')} despawn at a rest — swept at the next short or long rest (enforcement: zones).`
            : `Expiry clock armed: ${summonedNames.join(', ')} despawn at a long rest (enforcement: zones).`
        : `Expiry clock armed: ${summonedNames.join(', ')} despawn after ${armedRounds} rounds (enforcement: zones).`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[monsterSummon] clock-arm log failed:', e); });
  }

  await log(campaignName, buildSummonSpawnLog({ monsterName, action, summonedNames, countRoll, durationMinutes, campaignName }));
  setPopupHtml(buildSummonPopup({ monsterName, summonedNames, verdict, remaining, countRoll, durationMinutes, action, campaignName }));
  return { resolved: true, summonedName: summonedNames[0], summonedNames, countRoll, verdict, remaining };
}
