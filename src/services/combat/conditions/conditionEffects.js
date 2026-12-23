import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { applySaveModifiers } from './conditionEffectsInternal.js';

const CONDITIONS_THAT_CANNOT_ACT = new Set([
   'incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious',
 ])

const SAVE_MODIFIER_TARGETS = new Set([
  'saving_throw', 'save', 'concentration_saving_throws', 'death_saving_throws',
])

const SAVE_CONDITION_LABELS = {
  charmed: 'charmed',
  frightened: 'frightened',
  poison: 'poisoned',
}

const IMMUNITY_BUCKETS = {
  advantage: 'saveAdvantage',
  disadvantage: 'saveDisadvantage',
}

// !!! ADDING A NEW TARGET EFFECT? !!!
// First check if it exists in src/services/combat/conditions/targetEffectDefinitions.js
// Every new te.effect value MUST be added there with label/description/group/icon.
// The GM UI depends on this registry to display manual-add options.

function buildBaseEffects() {
  return {
    attackAdvantageCount: 0,
    attackAdvantageReasons: [],
    attackDisadvantageCount: 0,
    abilityCheckDisadvantage: false,
    abilityCheckAdvantageAbilities: null,
    abilityCheckDisadvantageAbilities: null,
    abilityCheckAdvantage: false,
    abilityCheckAdvantageReasons: [],
    abilityCheckAdvantageSkill: null,
    autoFailSaves: [],
    saveDisadvantage: [],
    cannotAct: false,
    cannotActReason: null,
    speedZero: false,
    speedReduction: 0,
    concentrationBroken: false,
    targetAdvantageCount: 0,
    targetAdvantageReasons: [],
    targetDisadvantageCount: 0,
    targetAdvantageIfWithin5ft: false,
    targetDisadvantageIfBeyond5ft: false,
    autoCritWithin5ft: false,
    resistantToAll: false,
    poisonImmune: false,
    saveAdvantage: [],
    saveAdvantageCount: 0,
    saveAdvantageReasons: [],
    saveDisadvantageCount: 0,
    saveDisadvantageAbilities: null,
    autoReroll: false,
    autoRerollForSaves: false,
    autoRerollForChecks: false,
    autoRerollForAttack: false,
    autoRerollCondition: null,
    autoRerollBonus: null,
    strSaveReplace: false,
    strCheckReplace: false,
    wisCheckReplace: false,
    reliableTalent: false,
    tacticalMind: false,
    tacticalMindBonus: null,
    strokeOfLuck: false,
    bardicInspiration: false,
    luckyAdvantage: false,
    luckyDisadvantage: false,
    modifyD20Roll: false,
    modifyD20RollDice: null,
    modifyD20RollCanBeBonusOrPenalty: false,
    dexJump: false,
    d20Floor10: false,
    noAdvantageAgainst: false,
    darkOnesLuck: false,
    portent: false,
    potentCantrip: false,
    passWithoutTraceBonus: null,
    improvedIllusions: false,
    illusoryReality: false,
    riderSaveDisadvantage: false,
    riderAttackBonus: 0,
    // fixpass#1236: riderDamageExpression/riderDamageType/damageDoubled/
    // riderNoReactions default fields are GONE — every fold that wrote them is
    // deleted or stripped (consumer-absent, the #1234 push shape): the damage
    // expression rides chosenOption.damageExpression in the option lane,
    // damageDoubled rides the automation rider row (hitResolution.js:372),
    // reaction denial is enforced by assertCanAct.js:40 on the te-row key
    // channel. Also stripped below: weakeningBreathDamageSubtractDie (the
    // damage consumer reads te.damageSubtractDie directly), cleaveAttack/
    // nickExtraAttack (folds deleted), toppleEffect (stamp deleted).
    riderCannotOpportunityAttack: false,
    // fixpass#1234: the pushEffect/pushDistance default fields are GONE — the
    // push fold that wrote them is deleted (consumer-absent, see the tombstone
    // above); zero writers, zero readers repo-wide (the #1229 f5 census).
    // fixpass#1239: the save-bundle default fields (saveType/saveDc/
    // saveAbility/conditionToApply/conditionDuration) are GONE — the family
    // sweep (#1236 REPORTED-DEBT, S214): the generic leg + the death_strike/
    // incapacitated/topple bundle legs were the only writers, and every folded
    // field had ZERO readers (the save prompts route through the pending-prompt
    // lane channel — SavePromptModal reads current.saveType/current.condition;
    // the spell-side DC math reads the AUTOMATION row via buildSaveDc).
    // hexSaveDisadvantage/hexSaveDisadvantageAbility are GONE with them —
    // orphan defaults (ZERO writers/readers repo-wide; the hex_save_disadvantage
    // fold writes saveDisadvantage/saveDisadvantageCount, both live).
    strCheckDisadvantage: false,
     strCheckAdvantage: false,
     acPenalty: 0,
    rayOfEnfeebleDamageReduction: false,
    weakeningBreathDamageSubtract: false,
    // fixpass#1236: weakeningBreathDamageSubtractDie is GONE — the fold leg is
    // deleted (handlePlainDamage.js:97 + the badge tooltip read
    // te.damageSubtractDie directly from the te row, never the folded copy).
    resistanceDamageReduction: false,
    seeInvisibilityActive: false,
    wardingBondAcBonus: 0,
    // fixpass#1236: cleaveAttack default field is GONE — the cleave fold is
    // deleted (consumer-absent, tombstone at the LATE map site).
    vexAdvantageTargets: null,
    // fixpass#1236: nickExtraAttack default field is GONE — the nick fold is
    // deleted (consumer-absent AND producerless, tombstone at the site).
    // toppleEffect default field is GONE — the topple stamp is deleted
    // (consumer-absent). fixpass#1239: toppleSaveType/toppleSaveDc/
    // toppleSaveAbility are GONE too — the #1236 follow-on (B) orphan
    // defaults: ZERO writers repo-wide (the topple fold wrote
    // saveType/saveDc/saveAbility instead — itself deleted in #1239), zero
    // readers.
    saveBonusExpression: null,
   }
}

function pushSaveEffectForModifier(effects, mod, label) {
  if (mod.effect === 'advantage') effects.saveAdvantage.push(label);
  if (mod.effect === 'disadvantage') effects.saveDisadvantage.push(label);
}

function applyConditionSaveModifier(effects, mod, conditionSet) {
  const label = SAVE_CONDITION_LABELS[mod.condition]
  if (label) {
    if (conditionSet.has(label)) pushSaveEffectForModifier(effects, mod, label);
    return;
  }
  if (mod.condition === 'magic' && mod.abilities && mod.abilities.length > 0) {
    // Track per-ability advantage for traits like Gnomish Cunning
    if (mod.effect === 'advantage') effects.saveAdvantageAbilities = [...(effects.saveAdvantageAbilities || []), ...mod.abilities];
    if (mod.effect === 'disadvantage') effects.saveDisadvantageAbilities = [...(effects.saveDisadvantageAbilities || []), ...mod.abilities];
    return;
  }
  if (mod.condition === 'against_spell') pushSaveEffectForModifier(effects, mod, 'against_spell');
  // 'visible_effect' modifiers are suppressed here (Danger Sense handled below via activeSaveModifiers)
}

// Handle passive_immunity save advantage (e.g., Psychic Defense) — applies regardless of current conditions
function applyPassiveImmunityModifier(effects, mod) {
  if (!mod.saveType || !mod.condition || mod.target !== 'saving_throw') return;
  if (mod.abilities && mod.abilities.length > 0) return;
  const bucket = IMMUNITY_BUCKETS[mod.effect];
  if (bucket && !effects[bucket].includes(mod.condition)) {
    effects[bucket].push(mod.condition);
  }
}

function applyConditionEffect(effects, condition, ctx) {
  const handler = CONDITION_EFFECT_HANDLERS[condition]
  if (!handler) return
  handler(effects, ctx)
}

const CONDITION_EFFECT_HANDLERS = {
  blinded: (effects) => {
    effects.attackDisadvantageCount++
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Blinded')
  },
  charmed: (effects) => {
    effects.attackDisadvantageCount++
    effects.saveDisadvantage.push('dex')
  },
  frightened: (effects) => {
    effects.attackDisadvantageCount++
    effects.abilityCheckDisadvantage = true
  },
  grappled: (effects) => {
    effects.speedZero = true
    effects.attackDisadvantageCount++
  },
  incapacitated: (effects) => {
    effects.cannotAct = true
    effects.concentrationBroken = true
  },
  invisible: (effects, ctx) => {
    if (ctx.seeInvisibilityActive || ctx.hasFaerieFire) return
    // Faerie Fire prevents benefiting from Invisible — suppress the advantage/disadvantage
    effects.attackAdvantageCount++
    effects.attackAdvantageReasons.push('Invisible')
    effects.targetDisadvantageCount++
  },
  paralyzed: (effects) => {
    effects.cannotAct = true
    effects.speedZero = true
    effects.autoFailSaves.push('str', 'dex')
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Paralyzed')
    effects.autoCritWithin5ft = true
  },
  petrified: (effects) => {
    effects.cannotAct = true
    effects.speedZero = true
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Petrified')
    effects.autoFailSaves.push('str', 'dex')
    effects.resistantToAll = true
    effects.poisonImmune = true
  },
  poisoned: (effects) => {
    effects.attackDisadvantageCount++
    effects.abilityCheckDisadvantage = true
  },
  prone: (effects) => {
    effects.attackDisadvantageCount++
    effects.targetAdvantageIfWithin5ft = true
    effects.targetDisadvantageIfBeyond5ft = true
  },
  speed_zero: (effects) => {
    effects.speedZero = true
  },
  restrained: (effects) => {
    effects.speedZero = true
    effects.attackDisadvantageCount++
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Restrained')
    effects.saveDisadvantage.push('dex')
  },
  stunned: (effects) => {
    effects.cannotAct = true
    effects.speedZero = true
    effects.autoFailSaves.push('str', 'dex')
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Stunned')
  },
  unconscious: (effects) => {
    effects.cannotAct = true
    effects.speedZero = true
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Unconscious')
    effects.autoFailSaves.push('str', 'dex')
    effects.autoCritWithin5ft = true
  },
  dazed: (effects) => {
    effects.dazed = true
    effects.targetAdvantageCount++
    effects.targetAdvantageReasons.push('Dazed')
  },
  slow: (effects) => {
    effects.speedHalved = true;
    effects.acPenalty = (effects.acPenalty || 0) + 2;
    effects.slowNoReactions = true;
    effects.slowActionLimit = true;
    effects.slowSingleAttackLimit = true;
    effects.slowSomaticFailure = true;
    // DEX save disadvantage from Slow
    if (!effects.saveDisadvantage.includes('dex')) {
      effects.saveDisadvantage.push('dex');
    }
  },
  // Forcecaged: trapped in cage, can't leave by nonmagical means — speed 0
  forcecaged: (effects) => {
    effects.speedZero = true;
    effects.cannotAct = true;
    effects.concentrationBroken = true;
  },
  // Mazed: banished to labyrinthine demiplane, can't attack or be attacked
  mazed: (effects) => {
    effects.speedZero = true;
    effects.cannotAct = true;
    effects.concentrationBroken = true;
  },
}

// Helper function for blindsight/truesight checks
function attackerHasBlindsightOrTruesight(senses) {
  if (!senses || !Array.isArray(senses)) return false;
  return senses.some(s => {
    const name = (s.name || s.type || '').toLowerCase();
    return name === 'blindsight' || name === 'truesight';
  });
}

function addUniqueReason(reasons, value) {
  if (value && !reasons.includes(value)) reasons.push(value);
}

function bumpCount(effects, key) {
  effects[key] = (effects[key] || 0) + 1;
}

const EARLY_TARGET_EFFECT_HANDLERS = {
  disadvantage_on_next_save: (effects) => {
    effects.riderSaveDisadvantage = true;
    bumpCount(effects, 'saveDisadvantageCount');
  },
  next_attack_advantage: (effects, te) => {
    if (te.vexTarget) {
      effects.vexAdvantageTargets = [...(effects.vexAdvantageTargets || []), te.vexTarget];
    } else {
      bumpCount(effects, 'attackAdvantageCount');
      effects.attackAdvantageReasons.push(te.source || 'Next Attack Advantage');
    }
  },
  next_attack_bonus: (effects, te) => {
    // No-fallback law (B5-13 / charter Class A — fixpass#1247 S207 batch 1):
    // the retired `|| 5` tail FABRICATED a +5 attack bonus for a valueless
    // row. Producer census: every live producer authors the value — both live
    // Sundering Blow option rows author value: 5 (2024/classes.json:581/745)
    // and brutalStrikeGrants copies it (its own `|| 5` producer-side tail is
    // retired in the same pass, class-C sibling); the GM-add lane prefills the
    // registry default. 5 is not a universal book default, so a valueless row
    // is corrupt-only → validate-first, refuse LOUDLY, zero writes — the
    // ac_penalty guard's family predicate (parseInt parse + finite + > 0; the
    // parse keeps this leg's own parseInt contract, so a numeric string
    // parses exactly as before).
    const bonus = parseInt(te.value, 10);
    if (!Number.isFinite(bonus) || bonus <= 0) {
      console.error(`[conditionEffects] next_attack_bonus te row authors no valid attack-bonus value — refusing to fabricate one (B5-13):`, te.value);
      return;
    }
    effects.riderAttackBonus = (effects.riderAttackBonus || 0) + bonus;
  },
  distracting_strike_advantage: (effects, te) => {
    bumpCount(effects, 'targetAdvantageCount');
    effects.targetAdvantageReasons.push(te.source || 'Next Attack Adv vs Target');
  },
  crusher_enhanced_critical: (effects, te) => {
    bumpCount(effects, 'targetAdvantageCount');
    effects.targetAdvantageReasons.push(te.source || 'Attack Adv');
  },
  slasher_enhanced_critical: (effects) => {
    bumpCount(effects, 'targetAttackDisadvantageCount');
  },
  disadvantage_next_attack: (effects) => {
    bumpCount(effects, 'attackDisadvantageCount');
  },
  // MA-0275: Animal Lord Marked as Prey — the lord's attacks against the
  // marked target have Advantage until the start of the lord's next turn.
  // Rides the verified vexTarget channel (next_attack_advantage / CLA-341
  // Studied Attacks shape): combineAttackModes folds adv only when the
  // current attack names the vexTarget.
  marked_as_prey: (effects, te) => {
    if (te.vexTarget) {
      effects.vexAdvantageTargets = [...(effects.vexAdvantageTargets || []), te.vexTarget];
    } else {
      bumpCount(effects, 'attackAdvantageCount');
      effects.attackAdvantageReasons.push(te.source || 'Marked as Prey');
    }
  },
  // MA-0275: Animal Lord Pesky Swarm — Disadvantage on attack rolls AND
  // ability checks until the end of the holder's next turn. attackDisadvantage
  // feeds combineAttackModes (monster + PC attack modes); abilityCheckDisadvantage
  // feeds CharAbilities/useCharActionsBaseActions check rolls (verified
  // disadvantage_perception_checks consumer chain).
  pesky_swarm: (effects) => {
    bumpCount(effects, 'attackDisadvantageCount');
    effects.abilityCheckDisadvantage = true;
  },
  // F-991-1 (Class C — #991's deferred follow-on, dispatchable now #987's
  // conditionEffects lane has settled): Symbol: Discord's ABILITY-CHECK leg.
  // The registry copy ("Disadvantage on attack rolls and ability checks" —
  // targetEffectDefinitions.js symbol_discord) splits across two lanes exactly
  // like its pesky_swarm twin: the ATTACK-roll face is enforced in
  // contextBuilder-sync.js accumulateStoredEffectCounts (#991 landed, pinned
  // contextBuilder-sync.symbol.test.js), and THIS handler is the
  // ability-check face — the pesky_swarm mechanism EXACTLY
  // (`effects.abilityCheckDisadvantage = true`, the same field the verified
  // CharAbilities/useCharActionsBaseActions check-roll consumers read — the
  // disadvantage_perception_checks channel). The attack face is NOT bumped
  // here: the attack leg stays contextBuilder-sync's alone, so the two legs
  // coexist without double-enforcement in this lane. The "incapable of
  // meaningful communication" clause stays GM-enforced (no fabricated face).
  symbol_discord: (effects) => {
    effects.abilityCheckDisadvantage = true;
  },
  // MA-0542: Cyclops Oracle Flash of Light hit-clause — Disadvantage on
  // attack rolls only (no ability-check leg). Same verified pesky_swarm /
  // disadvantage_next_attack channel: attackDisadvantageCount feeds
  // combineAttackModes for the holder's own attack rolls.
  disadvantage_attack_rolls: (effects) => {
    bumpCount(effects, 'attackDisadvantageCount');
  },
  // fixpass#1236 — the `attached` fold is DELETED (Class E, consumer-absent at
  // the 100%-sure bar): its only output attachedBy had ZERO readers repo-wide
  // (the fold was the sole writer; the field never had a default — fold-only
  // ephemera). The producer te rows keep their own fate: the hit_target_effect
  // lane (MonsterCardHelpers.js:1051; monsters.json hit_target_effect:
  // 'attached') keeps writing the row, and 'attached' is REGISTERED
  // (targetEffectDefinitions.js:1607) — the badge lane's generic registry path
  // renders it; the hitClause owner lane
  // (handlePlainDamage.hitClause.test.js:231/:252) pins the row landing. The
  // MA-0553 advisory legs (Blinded/suffocation/speed-0/DC13-detach) stay
  // GM-enforced (§69) — the deleted stamp fed no consumer.
  reckless_attack: (effects) => {
    bumpCount(effects, 'targetAdvantageCount');
    effects.targetAdvantageReasons.push('Reckless Attack');
  },
  disadvantage_perception_checks: (effects) => {
    effects.abilityCheckDisadvantage = true;
  },
  escape_the_horde: (effects) => {
    bumpCount(effects, 'targetDisadvantageCount');
  },
  protection: (effects) => {
    bumpCount(effects, 'targetDisadvantageCount');
  },
  multiattack_defense: (effects) => {
    bumpCount(effects, 'targetDisadvantageCount');
  },
  taunting_step: (effects, te) => {
    effects.attacksOtherDisadvantageSource = te.source;
  },
  compelled_duel: (effects, te) => {
    effects.attacksOtherDisadvantageSource = te.source;
  },
  // fixpass#1236 — the `no_reactions` fold is DELETED (Class E,
  // consumer-absent at the 100%-sure bar): its only output riderNoReactions
  // had ZERO readers repo-wide. The reaction denial is enforced on the TE-ROW
  // KEY channel — assertCanAct.js:40 blocks the reaction bucket on
  // te.effect === 'no_reactions' — never on the folded field (the
  // openHandTechniqueHandler.js:304 comment's "conditionEffects riderNoReactions"
  // enforcement claim named this dead stamp; the assertCanAct leg is the real
  // enforcement). Producers keep their fate: the 5e Addle
  // (openHandTechniqueHandler noReactionsRows), the Slow clause lanes
  // (MonsterCardHelpers.js:179/:226) and SaveAttackAoeModal keep writing
  // no_reactions te rows — the key is REGISTERED (badge lane renders it).
  // frozen_grip's riderNoReactions byte died with the same field (below).
  // B5-13 census (fixpass#1241 S215): the `|| 10` tail is KEPT — RULES-DEFINED.
  // The sole valueless-row producer is the hit_target_effect passthrough
  // (applyHitClauseTargetEffect writes {duration, ability?} — no value; the
  // monsters.json rows carry the book prose, not a structured value), and the
  // book fixes 10 ft for EVERY live row (Hobgoblin Warlord Javelin / Merrow
  // Ocean Spear / Warrior Commander Longbow — "Speed decreases by 10 feet";
  // the registry declares the same defaults.value: 10). The tail is the live
  // mechanism for that lane — guarding it would refuse the book-correct −10 ft.
  // Every value-bearing producer (brutalStrikeGrants 15 / Hamstring feat 10 /
  // Slow mastery 10 / branches 1000 / Frost's Chill 10 / speedReduceClause
  // parsed) authors a numeric value, so the tail never fires for them.
  speed_reduction: (effects, te) => {
    effects.speedReduction = (effects.speedReduction || 0) + (te.value || 10);
  },
  // MA-1012: Ice Devil Ice Spear composite hit-clause te — mirrors the
  // MA-0087 trio consumer where live: speed_reduction numeric leg
  // (te.value||10 = RAW −10 ft, consumed by charSummaryCalc). fixpass#1236:
  // the former no_reactions marker (effects.riderNoReactions) is DELETED —
  // consumer-absent (zero readers; reaction denial is enforced on the te-row
  // key channel by assertCanAct.js:40, never the folded field; the no_reactions
  // fold tombstone above). The no-Reactions/Bonus-Action/move-economy clauses
  // have no consumer channel app-wide (§70) — GM-enforced advisory carried on
  // the registry description + grant log (the badge tooltip's "no Reactions"
  // claim is registry copy). The producer te row keeps its fate: the hit-
  // clause lane (monsters.json:38410 hit_target_effect: 'frozen_grip') writes
  // it; the badge lane reads te.value/te.source directly.
  // B5-13 census (fixpass#1241 S215): the `|| 10` tail is KEPT — RULES-DEFINED,
  // the speed_reduction twin above. The passthrough producer is valueless by
  // design and the book fixes 10 ft for the one live row (Ice Devil Ice Spear —
  // "its Speed decreases by 10 feet"; registry defaults.value: 10). Guarding
  // would refuse the book-correct −10 ft.
  frozen_grip: (effects, te) => {
    effects.speedReduction = (effects.speedReduction || 0) + (te.value || 10);
  },
  // MA-0073: Scorching Sands failed-save clause — halved Speed until the
  // end of the target's next turn. Consumed by charSummaryCalc (halved
  // numeric Speed) + CharSummary attribution line.
  speed_half: (effects, te) => {
    effects.speedHalved = true;
    if (te.source) effects.speedHalvedSource = te.source;
  },
  // fixpass#1234 — the `push` fold is DELETED (Class E, consumer-absent at the
  // 100%-sure bar): its only outputs pushEffect/pushDistance had ZERO production
  // readers (#1229 f5 census, re-verified at current bytes — every other
  // pushEffect/pushDistance hit is an unrelated automation-field or local lane:
  // shove's auto.pushDistance, saveAttack's auto.pushEffect string
  // normalization, weaponMastery's local te-row variable, attackRider's local,
  // wrath's pushDistanceFt). The 8 push-te producers keep writing their te rows
  // — those rows keep their own fate: the badge lane's generic registry path
  // renders the 'push' definition (targetEffectDefinitions.js:1673, the
  // "Pushed" badge) and brutalStrike grant logs read te.value directly. The
  // fold was one inert consumer of the bucket; its `te.value || 10` tail died
  // WITH it — deletion is the stamp, no guard needed for a dead fold (#1215
  // automationCollector precedent). An unregistered te key is inert by contract
  // (applyTargetEffect's `if (early)` dispatch — pinned in
  // conditionEffectsCompute.test.js).
  // fixpass#1236: the riderDamageExpression/riderDamageType legs are DELETED
  // (Class E, consumer-absent): zero readers repo-wide — the damage expression
  // rides the OPTION lane (chosenOption.damageExpression —
  // useAttackDamageResolution.js:181 / useModalHandlers.js:311 /
  // AttackRiderModal.jsx:34), never the folded effects copy.
  // fixpass#1245 (Class E, DEAD WEIGHT at the 100% bar): the
  // riderAttackBonus leg is DELETED too. Producer census: the sole te-row
  // producer (attackRiderHandler buildRiderEffect) copies option.value, and
  // every live damage_bonus option authors damageExpression/damageType, never
  // a numeric value (2024/feats.json:3259/3265 Enhanced Unarmed Strike; the
  // `option: 'damage_bonus'` data rows map via mapAutomationEffectOption —
  // automationInfoBuilder/attack.js:98 — with no value field; damage_bonus is
  // UNREGISTERED so the GM-add lane cannot author it; no hit_target_effect
  // row; no direct handler writer). So every live row launders null → 0:
  // the leg always added 0 — invisible to EVERY reader of riderAttackBonus
  // (the > 0 gates: MonsterCardBody.jsx:159 / ConditionEffectBadges.jsx:448;
  // the || 0 attack-bonus read: MonsterCardModal.jsx:2934), and no reader
  // expects the damage_bonus write. (fixpass#1241's tail census kept the
  // `|| 0` launder as a no-op — compatible verdict: the tail was not a
  // fabricator, but the leg's write is observationally identical to no write
  // for every live row, so deletion is the cleaner end-state.) The field
  // stays LIVE via next_attack_bonus (:317 — a different key, untouched).
  // The key is now UNREGISTERED — the producer te row folds NOTHING, inert by
  // contract (applyTargetEffect's `if (early)` dispatch). The te rows' fate
  // is independent of the fold: attackRollDamageCalc.js:231 reads them
  // directly on the option lane (te.damageExpression), and the grant-log
  // descriptor (attackRiderHandler.js:909) reads damageExpression too.
  // fixpass#1224 face (a) — the prone_and_push fold is DELETED (Class E,
  // producerless at the 100%-sure bar): #1222 face (b) removed the sole te-row
  // producer (shieldBash's Prone leg now routes to the condition lane), and
  // the only prone_and_push in all data is the thrust OPTIONS lane
  // (classes.json:5637), whose consumer writes condition + log only — never a
  // te row. Its exclusive output field proneEffect had zero readers;
  // pushEffect/pushDistance then rode the push fold above — itself DELETED in
  // fixpass#1234 (consumer-absent; both fields are gone from buildBaseEffects).
  // An unregistered te key is inert by contract (applyTargetEffect's `if (early)`
  // dispatch — pinned in conditionEffectsCompute.test.js).
}

const LATE_TARGET_EFFECT_HANDLERS = {
  // fixpass#1236 — the `mass_fear` fold is DELETED (Class E, PRODUCERLESS at
  // the 100%-sure bar — the #1224 prone_and_push shape): nothing ever writes a
  // mass_fear te row. The only 'mass_fear' effect string in all data is the
  // Stalker's Flurry attack_rider OPTION (2024/classes.json:8881), consumed by
  // the two delegation lanes (attackRiderHandler.js:985, stalkersFlurry.js:13)
  // — both call resolveMassFear, which resolves saves directly and writes the
  // frightened CONDITION (massFearHandler.js applyFearCondition), never a te
  // row. Unregistered (not GM-addable); zero rows in public/campaigns. Its
  // massFearRange output had zero readers; the save-bundle bytes it wrote were
  // the dead save-bundle family — DELETED in fixpass#1239 along with the
  // generic leg that kept those fields as write targets, so a hypothetical
  // mass_fear te row carrying saveType+condition now folds NOTHING (pinned in
  // conditionEffectsCompute.test.js).
  // Handle Death Strike — doubles damage on failed CON save.
  // fixpass#1236: the damageDoubled leg is DELETED (Class E, consumer-absent —
  // zero readers of the folded field: hitResolution.js:372 gates on the
  // AUTOMATION rider's damageDoubled, the lane channel; attack.js:167 /
  // attackRiderHandler.js:699 copy the rider row's own field). The producer te
  // row keeps its fate: handlePlainDamage.js:395/:473 reads it directly from
  // the bucket.
  // fixpass#1239: the `death_strike` fold itself is DELETED (Class E, the
  // save-bundle family sweep, S214): its only writes were the dead
  // saveType/saveDc/saveAbility folded fields (ZERO readers — the save prompts
  // route through the pending-prompt lane channel; the spell-side DC math reads
  // the AUTOMATION row via buildSaveDc). The key stays REGISTERED
  // (targetEffectDefinitions.js:845 — the badge lane's generic registry path
  // renders the producer rows); a death_strike te now folds NOTHING — inert by
  // contract (applyTargetEffect's `if (late)` dispatch).
  // Owner ruling 4.7(a) (2026-12-21): the mover-side `no_opportunity_attacks`
  // (Disengage family) fold into riderCannotOpportunityAttack is RETIRED —
  // that badge face reflects defender-side denials ONLY (a Disengaging
  // creature must not render a "No OA" badge; RAW: Disengage governs the
  // disengager's movement, not their later OAs). The mover-side row renders
  // through the registry generic-badge path with the no_opportunity_attacks
  // definition's own honest copy. The defender-side display fold is the
  // te.noOpportunityAttacks boolean-field leg in applyTargetEffect below
  // (the same field the OA engine enforces — ruling 4.7(c)).
  // Handle Hurl Through Hell — incapacitated condition with save.
  // fixpass#1236: the hurlThroughHell marker is DELETED (Class E,
  // consumer-absent — zero readers of the folded field: HurlThroughHellModal
  // operates on props + the te-row channel (it writes the incapacitated te
  // row itself at :233), never the folded stamp).
  // fixpass#1239: the `incapacitated` fold itself is DELETED (Class E, the
  // save-bundle family sweep, S214): its only writes were the dead
  // saveType/saveDc/saveAbility/conditionToApply/conditionDuration folded
  // fields (ZERO readers — the save prompts route through the pending-prompt
  // lane channel). UNREGISTERED key — the producer te row (HurlThroughHellModal
  // :233) keeps its fate on the te-row/props channel; the row folds NOTHING —
  // inert by contract. (The incapacitated CONDITION handler — cannotAct/
  // concentrationBroken — is a different map and stays.)
  // Handle Clairvoyant Combatant — target has Disadvantage on attacks against you, you have Advantage on attacks against target
  // CLA-053 defender-leg fold fix: the te rides on the BONDED creature's bucket, so
  // "bonded has Disadvantage on attacks against you" must fold on the ATTACKER side —
  // verified byte-shape slasher_enhanced_critical (:318) via combineAttackModes (:849)
  // attackerEffects.targetAttackDisadvantageCount. The old targetDisadvantageCount fold
  // was only read when the te holder was the DEFENDER (defenders attacking themselves).
  // Attackers other than the bonded creature are over-granted a Disadvantage vs the
  // bonded creature (§42-channel approximation of the RAW "against you" scoping).
  clairvoyant_combatant: (effects, te) => {
    if (te.attackerAdvantage) {
      bumpCount(effects, 'targetAdvantageCount');
      effects.targetAdvantageReasons.push('Clairvoyant Combatant');
    }
    if (te.defenderDisadvantage) {
      bumpCount(effects, 'targetAttackDisadvantageCount');
    }
  },
  // Handle Foresight — the target has Advantage on D20 Tests, and other creatures have Disadvantage on attack rolls against it (unless attacker has Blindsight or Truesight)
  // #996 fix: reasons are a MULTI-SOURCE LEDGER (ConditionEffectBadges.jsx :99-103
  // joins every entry into the 'Adv Check' tooltip). The old :483 wholesale assign
  // clobbered co-existing bolster/advantage_abilities/guidance reasons on the same
  // target — audit-trail loss. All three legs now append via addUniqueReason,
  // mirroring bolster (:497-501) exactly; counts are unaffected.
  foresight: (effects, te, attackerSenses) => {
    bumpCount(effects, 'attackAdvantageCount');
    addUniqueReason(effects.attackAdvantageReasons, 'Foresight');
    bumpCount(effects, 'saveAdvantageCount');
    addUniqueReason(effects.saveAdvantageReasons, 'Foresight');
    effects.abilityCheckAdvantage = true;
    addUniqueReason(effects.abilityCheckAdvantageReasons, 'Foresight');
    if (!attackerHasBlindsightOrTruesight(attackerSenses)) {
      bumpCount(effects, 'targetDisadvantageCount');
    }
  },
  // MA-0694: Empyrean Bolster — Advantage on D20 Tests (attacks + saves +
  // ability checks) on the HOLDER until the end of the empyrean's next turn.
  // Same verified fold channels as foresight (minus the defender-disadvantage
  // leg): attackAdvantageCount feeds combineAttackModes (monster + PC attack
  // rolls); saveAdvantageCount feeds CharAbilities/CharSheet save chips;
  // abilityCheckAdvantage feeds CharAbilities/useCharActionsBaseActions checks.
  // Gridless 30-ft radius + ally membership are GM-enforced (§42 advisory).
  bolster_advantage: (effects, te) => {
    bumpCount(effects, 'attackAdvantageCount');
    addUniqueReason(effects.attackAdvantageReasons, te.source || 'Bolstered');
    bumpCount(effects, 'saveAdvantageCount');
    addUniqueReason(effects.saveAdvantageReasons, te.source || 'Bolstered');
    effects.abilityCheckAdvantage = true;
    addUniqueReason(effects.abilityCheckAdvantageReasons, te.source || 'Bolstered');
  },
  // Handle Blur — creatures have Disadvantage on attack rolls against the target (unless attacker has Blindsight or Truesight)
  blur: (effects, te, attackerSenses) => {
    if (!attackerHasBlindsightOrTruesight(attackerSenses)) {
      bumpCount(effects, 'targetDisadvantageCount');
    }
  },
  // Handle Faerie Fire — attack rolls against affected creature have Advantage if attacker can see it, and creature can't benefit from Invisible
  faerie_fire: (effects, te) => {
    bumpCount(effects, 'targetAdvantageCount');
    if (!effects.targetAdvantageReasons) {
      effects.targetAdvantageReasons = [];
    }
    addUniqueReason(effects.targetAdvantageReasons, te.source);
    // The Invisible-suppression leg (noAdvantageAgainstInvisible) is DELETED —
    // fixpass#1236 (Class E, consumer-absent: zero readers repo-wide). The
    // suppression it claimed is ACTUALLY enforced via conditionCtx.hasFaerieFire
    // (:927 → the invisible condition handler :196) — the te-row channel,
    // never the folded field.
  },
  // Handle Hex — target has Disadvantage on ability checks of chosen ability
  hex_ability_check_disadvantage: (effects, te) => {
    if (!effects.abilityCheckDisadvantageAbilities) {
      effects.abilityCheckDisadvantageAbilities = [];
    }
    addUniqueReason(effects.abilityCheckDisadvantageAbilities, te.ability);
  },
  // Handle Enhance Ability — target has Advantage on ability checks of chosen ability
  enhance_ability: (effects, te) => {
    if (!effects.abilityCheckAdvantageAbilities) {
      effects.abilityCheckAdvantageAbilities = [];
    }
    if (te.ability) {
      addUniqueReason(effects.abilityCheckAdvantageAbilities, String(te.ability).toUpperCase());
    }
  },
  // Handle Adv Check (advantage_abilities) — target has Advantage on all ability checks
  advantage_abilities: (effects, te) => {
    effects.abilityCheckAdvantage = true;
    if (!effects.abilityCheckAdvantageReasons) {
      effects.abilityCheckAdvantageReasons = [];
    }
    addUniqueReason(effects.abilityCheckAdvantageReasons, te.source);
  },
  // Handle Adv (advantage_attacks) — target has Advantage on attack rolls
  advantage_attacks: (effects, te) => {
    bumpCount(effects, 'attackAdvantageCount');
    if (!effects.attackAdvantageReasons) {
      effects.attackAdvantageReasons = [];
    }
    addUniqueReason(effects.attackAdvantageReasons, te.source);
  },
  // Handle Adv Save (advantage_saves) — target has Advantage on saving throws
  advantage_saves: (effects, te) => {
    bumpCount(effects, 'saveAdvantageCount');
    if (!effects.saveAdvantageReasons) {
      effects.saveAdvantageReasons = [];
    }
    addUniqueReason(effects.saveAdvantageReasons, te.source);
  },
  // Handle Eldritch Hex — target has Disadvantage on saves of chosen ability
  hex_save_disadvantage: (effects, te) => {
    if (!effects.saveDisadvantage.includes(te.ability?.toLowerCase())) {
      effects.saveDisadvantage.push(te.ability?.toLowerCase());
    }
    bumpCount(effects, 'saveDisadvantageCount');
  },
  // Handle Ray of Enfeeblement debuff — STR check disadvantage + damage reduction
  ray_of_enfeeble_debuff: (effects, te) => {
    if (te.strCheckDisadvantage) effects.strCheckDisadvantage = true;
    if (te.rayOfEnfeebleDamageReduction) effects.rayOfEnfeebleDamageReduction = true;
  },
  // MA-0102: Weakening Breath (Adult Gold Dragon) — STR-test disadvantage
  // rides the same generic strCheckDisadvantage flag the check/grapple
  // consumers already read (CharAbilities.jsx:47 / useCharActionsBaseActions.js:377).
  // fixpass#1236: the weakeningBreathDamageSubtractDie leg is DELETED (Class E,
  // consumer-absent — zero readers of the folded field: the damage-roll
  // consumer handlePlainDamage.js:97 and the badge tooltip read
  // te.damageSubtractDie DIRECTLY from the te row, never the folded copy).
  // weakeningBreathDamageSubtract stays (live badge guard,
  // ConditionEffectBadges.jsx:523).
  weakening_breath: (effects, te) => {
    if (te.strCheckDisadvantage) effects.strCheckDisadvantage = true;
    if (te.damageSubtractDie) {
      effects.weakeningBreathDamageSubtract = true;
    }
  },
  // Handle Resistance — reduce damage of chosen type by 1d4 (once per turn)
  resistance_damage_reduction: (effects) => {
    effects.resistanceDamageReduction = true;
  },
  // fixpass#1236 — the `cleave` fold is DELETED (Class E, consumer-absent at
  // the 100%-sure bar): cleaveAttack/cleaveTarget/cleaveSource had ZERO
  // readers repo-wide. 'cleave' is UNREGISTERED (badge lane refuses it) and no
  // lane reads the te rows directly (assertCanAct doesn't key on it). The
  // producer (weaponMasteryHandler applyMasteryEffect via the WeaponMastery
  // Modal lane) keeps writing its te row — the row is inert by contract, the
  // identical contract #1234 pinned for push.
  // fixpass#1236 — the `nick` fold is DELETED (Class E, consumer-absent AND
  // producerless): nickExtraAttack/nickTarget/nickSource had ZERO readers
  // repo-wide, and NO te row is ever written for the key — applyNickMastery
  // writes the `_Nick_UsedRound` round-latch channel (weaponMasteryHandler.js:
  // "It is a self-mode flag, so no targetEffect is written"), which the extra
  // Light-attack enforcement reads (CharBonusActions.jsx:552 / CharSheet.jsx:427
  // compare the latch against getCurrentCombatRound). 'nick' is UNREGISTERED
  // (badge lane refuses it). The fold never fired.
  // Handle Topple — CON save, Prone condition on failure.
  // fixpass#1236: the toppleEffect stamp is DELETED (Class E, consumer-absent —
  // zero readers repo-wide; the fold was the sole writer). The producer te row
  // keeps its own fate: toppleCleanup.js:8/:41 collects on te.effect/
  // te.appliedRound (the te-row channel), independent of the fold.
  // fixpass#1239: the `topple` fold itself is DELETED (Class E, the save-bundle
  // family sweep, S214): its only writes were the dead save-bundle folded
  // fields (ZERO readers — the save prompts route through the pending-prompt
  // lane channel; the fold's `te.saveDc ?? 'ability'` tail died WITH the write
  // — the #495 saveDc:0 contract lives in the pending-prompt lane
  // (buildPromptPayload/buildSaveDc), untouched). UNREGISTERED key — the
  // producer te row (weaponMasteryHandler.js:15, the WeaponMasteryModal lane)
  // folds NOTHING — inert by contract.
  // Handle Slow — AC penalty and DEX save disadvantage
  ac_penalty: (effects, te) => {
    // No-fallback law (B5-13 / charter Class A — fixpass#1241 S215 tail census):
    // the retired `|| 2` tail FABRICATED a −2 AC penalty for a valueless row.
    // Producer census: every live producer authors the parsed value —
    // saveProcessing + SaveAttackAoeModal grantAcPenaltyClause parse the −N
    // from the save_effect book text (parseAcPenaltyClause), and the GM-add
    // lane (EffectAdder) prefills the registry default. 2 is not a universal
    // book default (every ac_penalty feature states its own −N), so a valueless
    // row is reachable only by corruption → validate-first, refuse LOUDLY, zero
    // fabricated writes (the attackRiderHandler push-guard idiom, fixpass#1222
    // face (c)). The Slow CONDITION's −2 AC is a different lane (the 'slow'
    // condition handler above — hardcoded, no te) and is untouched.
    if (!Number.isFinite(te.value) || te.value <= 0) {
      console.error(`[conditionEffects] ac_penalty te row authors no valid AC-penalty value — refusing to fabricate one (B5-13):`, te.value);
      return;
    }
    effects.acPenalty = (effects.acPenalty || 0) + te.value;
    // MA-0115: source attribution (Noxious Miasma te) — CharSummary penalty
    // line reads the source; the Slow path (condition 'slow', no te) keeps
    // its byte-identical fallback label.
    if (te.source) effects.acPenaltySource = te.source;
  },
  dodge: (effects) => {
    bumpCount(effects, 'targetDisadvantageCount');
    if (!effects.saveAdvantage.includes('dex')) {
      effects.saveAdvantage.push('dex');
    }
  },
  bane_penalty: (effects) => {
    effects.banePenalty = true;
  },
  bless_bonus: (effects) => {
    effects.blessBonus = true;
  },
  beacon_of_hope: (effects) => {
    effects.beaconOfHope = true;
    effects.saveAdvantageAbilities = [...new Set([...(effects.saveAdvantageAbilities || []), 'WIS'])];
    effects.saveAdvantageReasons.push('Beacon of Hope');
  },
  holy_aura: (effects, te) => {
    bumpCount(effects, 'targetDisadvantageCount');
    bumpCount(effects, 'saveAdvantageCount');
    if (!effects.saveAdvantageReasons) {
      effects.saveAdvantageReasons = [];
    }
    addUniqueReason(effects.saveAdvantageReasons, te.source);
    effects.saveAdvantageReasons.push('Holy Aura');
  },
  circle_of_power: (effects) => {
    effects.saveAdvantage.push('against_spell');
    effects.saveAdvantageReasons.push('Circle of Power');
  },
  // B5-13 census (fixpass#1241 S215): the `|| '10'` tail is KEPT — RULES-DEFINED.
  // Book-verified: Pass Without Trace grants "+10 bonus to Dexterity (Stealth)
  // checks" in BOTH rulesets (5e spells.json / 2024 spells.json), and the app
  // models exactly that (CharAbilities passWithoutTraceStealthBonus parseInts it
  // for Stealth only). The spell producer (passWithoutTraceService) always
  // authors bonusExpression '+10'; the tail is the live mechanism for the GM-add
  // lane, whose registry shape is fields ['source','value'] (EffectAdder writes
  // `value`, never `bonusExpression`) — the tail launders that row to the
  // book-correct '10'. Guarding would refuse a legitimate GM-added row.
  pass_without_trace_bonus: (effects, te) => {
    effects.passWithoutTraceBonus = te.bonusExpression || '10';
  },
  dex_save_disadvantage: (effects) => {
    // fixpass#1236: the slowDexSaveDisadvantage stamp is DELETED (Class E,
    // consumer-absent — zero readers repo-wide; the fold was the sole writer).
    // The Slow spell's DEX-save disadvantage is enforced through the
    // saveDisadvantage bucket the consumers read (CharAbilities.jsx:171).
    if (!effects.saveDisadvantage.includes('dex')) {
      effects.saveDisadvantage.push('dex');
    }
  },
  // MA-1352: Psychic Gray Ooze Pseudopod ability-scoped save-disadv te —
  // pushes the chosen ability (no saveDisadvantageCount bump, mirroring the
  // dex sibling; the dedicated ConditionEffectBadges spec renders the badge).
  ability_save_disadvantage: (effects, te) => {
    const ability = String(te?.ability || '').toLowerCase().slice(0, 3);
    if (ability && !effects.saveDisadvantage.includes(ability)) {
      effects.saveDisadvantage.push(ability);
    }
  },
}

function applyTargetEffect(effects, te, attackerSenses) {
  const early = EARLY_TARGET_EFFECT_HANDLERS[te.effect];
  if (early) early(effects, te);

  // Owner ruling 4.7(c) (2026-12-21): the defender-side OA denial — the
  // `noOpportunityAttacks` boolean field on the rider row (Open Hand
  // Technique Addle both editions; Improved Brutal Strike Staggering Blow —
  // book-verbatim "can't make Opportunity Attacks"). The SAME strict
  // predicate the OA engine's defenderBlockedReason now ENFORCES at the
  // block-check (opportunityTrigger.js), so the 'No OA' badge display and
  // the engine denial can never diverge — no lie in either direction.
  // (The mover-side no_opportunity_attacks key no longer folds here —
  // ruling 4.7(a); see the retired entry's note in LATE_TARGET_EFFECT_HANDLERS.)
  if (te.noOpportunityAttacks === true) {
    effects.riderCannotOpportunityAttack = true;
  }
  // fixpass#1239: the generic saveType+condition five-slot leg is DELETED
  // (Class E, the save-bundle family sweep, S214 — the #1236 REPORTED-DEBT):
  // all five folded fields (saveType/saveDc/saveAbility/conditionToApply/
  // conditionDuration) had ZERO readers (the complete internal read/write
  // audit — #1236 census, re-verified at current bytes). The save prompts
  // demonstrably route through the pending-prompt lane channel:
  // buildPromptPayload/createSaveListener build the prompt from the lane's own
  // params and SavePromptModal reads current.saveType/current.condition — never
  // from this fold. A te row carrying saveType+condition now folds NOTHING
  // beyond its EARLY/LATE handler — inert by contract.

  const late = LATE_TARGET_EFFECT_HANDLERS[te.effect];
  if (late) late(effects, te, attackerSenses);
  // banishment / forcecage / prismatic_spray_indigo / prismatic_spray_violet are
  // tracked for cleanup or escape attempts only — no direct stat modification here.
}

// Owner ruling #20(c) (2026-12-20): the blanket-while-poisoned Protection from
// Poison face (applyProtectionFromPoisonAdvantage) is RETIRED — RAW scopes the
// grant to "saving throws against being poisoned" (2014) / "to avoid or end
// the Poisoned condition" (2024), NOT every save while poisoned. The scoped
// face lives in the canonical census (services/shared/saveRollAdvantage.js
// isProtectionFromPoisonSaveAdvantage — buff marker + prompt saveConditions)
// and in the condition-save lane (conditionSaveService.js
// hasProtectionFromPoisonAdvantage). The isProtectionFromPoisonActive OPTION
// stays threaded: the saveModifiers 'protection_from_poison_active' gate
// (conditionEffectsInternal.js) still reads it.

function normalizeConditionEffectSensesFlags(options = {}) {
  const {
    combatContext = null,
    seeInvisibilityActive = false,
    attackerName = null,
    attackerSenses = null,
    isRaging = false,
  } = options

  return {
    combatContext,
    seeInvisibilityActive,
    attackerName,
    attackerSenses,
    isRaging,
  }
}

function normalizeConditionEffectFormFlags(options = {}) {
  const {
    shapeShiftActive = false,
    isPeerlessAthlete = false,
    isLargeFormActive = false,
    isLivingLegendActive = false,
    isElderChampionActive = false,
    isElderChampionAttackerActive = false,
    isProtectionFromPoisonActive = false,
    isTranceOfOrderActive = false,
    hasPowerfulBuild = false,
  } = options

  return {
    shapeShiftActive,
    isPeerlessAthlete,
    isLargeFormActive,
    isLivingLegendActive,
    isElderChampionActive,
    isElderChampionAttackerActive,
    isProtectionFromPoisonActive,
    isTranceOfOrderActive,
    hasPowerfulBuild,
  }
}

function normalizeConditionEffectFlags(options = {}) {
  return {
    ...normalizeConditionEffectSensesFlags(options),
    ...normalizeConditionEffectFormFlags(options),
  }
}

function normalizeConditionEffectOptions(options = {}) {
  const {
    conditions = [],
    saveModifiers = [],
    targetEffects = [],
    holyAuraTargets = [],
  } = options

  return {
    conditions,
    saveModifiers,
    targetEffects,
    holyAuraTargets,
    ...normalizeConditionEffectFlags(options),
  }
}

function computeConditionEffects(options = {}) {
  const {
    conditions,
    saveModifiers,
    targetEffects,
    isRaging,
    shapeShiftActive,
    isPeerlessAthlete,
    isLargeFormActive,
    combatContext,
    seeInvisibilityActive,
    attackerName,
    isLivingLegendActive,
    isElderChampionActive,
    isElderChampionAttackerActive,
    holyAuraTargets,
    isProtectionFromPoisonActive,
    isTranceOfOrderActive,
    hasPowerfulBuild,
    attackerSenses,
  } = normalizeConditionEffectOptions(options)

  const effects = buildBaseEffects()

  const conditionSet = new Set(conditions)

  for (const mod of saveModifiers) {
    if (SAVE_MODIFIER_TARGETS.has(mod.target)) applyConditionSaveModifier(effects, mod, conditionSet);
  }

  for (const mod of saveModifiers) {
    applyPassiveImmunityModifier(effects, mod);
  }

  // #22: the perception-gated save-advantage suppression family — 'visible_effect'
  // (Danger Sense 2014) AND 'not_incapacitated' (Danger Sense 2024) are both
  // dropped while an action-stealing condition is active, so the sheet badge
  // parity with the census (saveRollAdvantage.js isTargetIncapacitated) holds.
  const isIncapacitated = [...CONDITIONS_THAT_CANNOT_ACT].some(c => conditionSet.has(c));
  const activeSaveModifiers = isIncapacitated
    ? saveModifiers.filter(mod => mod.condition !== 'visible_effect' && mod.condition !== 'not_incapacitated')
    : saveModifiers;
  applySaveModifiers({
    effects,
    modifiers: activeSaveModifiers,
    saveType: null,
    abilityName: null,
    isRaging,
    shapeShiftActive,
    isPeerlessAthlete,
    isLargeFormActive,
    combatContext,
    conditions,
    attackerName,
    isLivingLegendActive,
    isElderChampionActive,
    isElderChampionAttackerActive,
    holyAuraTargets,
    isProtectionFromPoisonActive,
    isTranceOfOrderActive,
    hasPowerfulBuild,
  });

  const conditionCtx = {
    seeInvisibilityActive,
    hasFaerieFire: targetEffects.some(te => te.effect === 'faerie_fire'),
  }
  for (const key of conditionSet) {
    applyConditionEffect(effects, key, conditionCtx)
  }

  for (const te of targetEffects) {
    applyTargetEffect(effects, te, attackerSenses);
  }

  return effects
}

function getNetAttackMode(attackAdvantageCount, attackDisadvantageCount) {
  if (attackAdvantageCount > attackDisadvantageCount) return 'advantage'
  if (attackDisadvantageCount > attackAdvantageCount) return 'disadvantage'
  return 'normal'
}

// 5-ft range riders need a KNOWN range to fold at all: a null attackRange
// (no derivable reach/range on the action) stays LENIENT and folds NEITHER.
// Module-level so combineAttackModes keeps its complexity budget.
function foldFiveFootRangeRiders(adv, dis, targetEffects, attackRange) {
  if (attackRange == null) return [adv, dis]
  if (targetEffects.targetAdvantageIfWithin5ft && attackRange <= 5) adv++
  if (targetEffects.targetDisadvantageIfBeyond5ft && attackRange > 5) dis++
  return [adv, dis]
}

function combineAttackModes(attackerEffects, targetEffects, attackRange, targetName = null) {
  let adv = attackerEffects.attackAdvantageCount + targetEffects.targetAdvantageCount
  let dis = attackerEffects.attackDisadvantageCount + (attackerEffects.targetAttackDisadvantageCount || 0) + targetEffects.targetDisadvantageCount

  if (attackerEffects.vexAdvantageTargets && targetName && attackerEffects.vexAdvantageTargets.includes(targetName)) {
    adv++
  }
  ;[adv, dis] = foldFiveFootRangeRiders(adv, dis, targetEffects, attackRange)

  if (attackerEffects.attacksOtherDisadvantageSource && targetName && targetName !== attackerEffects.attacksOtherDisadvantageSource) {
    dis++
  }

  if (targetEffects.noAdvantageAgainst) {
    adv = 0
  }

  return getNetAttackMode(adv, dis)
}

function hasSaveAbilityAdvantage(abilities, saveType) {
  if (!saveType || !abilities?.length) return false;
  return abilities.includes(saveType.substring(0, 3).toUpperCase());
}

function hasSaveAdvantage(effects, saveType) {
  if (!effects) return false;
  if (effects.saveAdvantage?.includes('against_spell')) return true;
  const advCount = effects.saveAdvantageCount || 0;
  if (advCount > 0) return true;
  if (saveType && effects.saveAdvantage?.includes(saveType)) return true;
  return hasSaveAbilityAdvantage(effects.saveAdvantageAbilities, saveType);
}

export function hasSaveModifier(modifiers, target, abilityName) {
  if (!modifiers || modifiers.length === 0) return false;
  return modifiers.some(mod => {
    if (mod.target !== target) return false;
    if (mod.effect !== 'advantage') return false;
    if (mod.abilities && mod.abilities.length > 0) {
      if (!abilityName) return false;
      return mod.abilities.includes(abilityName);
    }
    return true;
  });
}

export function hasBeaconOfHope(targetName, campaignName) {
  if (!targetName) return false;
  const effects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
  return effects.some(te => te.effect === 'beacon_of_hope' && te.target === targetName);
}

export {
  computeConditionEffects,
  getNetAttackMode,
  combineAttackModes,
  CONDITIONS_THAT_CANNOT_ACT,
  hasSaveAdvantage,
}
