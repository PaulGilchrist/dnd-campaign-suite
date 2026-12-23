// @maintained-by-ai 2026-12-11
// Compute-canon lane: per-te and per-modifier fold math of computeConditionEffects,
// pinned as EXACT changed-fields diffs vs the engine defaults (folded()). Any
// byte a fixture moves beyond DEFAULTS must appear in the row; {} proves
// inertness. Zero-leak falsifier built into every assertion.
//
// Family ownership (verified, nothing re-driven here):
//   dispatch order + condition-handler census + combine matrix + readers
//     → conditionEffects.test.js (its "applyTargetEffect dispatch" block owns
//        the early+generic order face — the late-over-generic save-bundle face
//        was RETIRED with the family in fixpass#1239; its "combineAttackModes"
//        matrix owns the net-mode consumer rows)
//   attacksOther consumer gate → conditionEffectsCombine.test.js (its header
//     forwards the producer-side te→field folds back HERE)
//   restoreBalance (incl. CLA-295 never-passive) → restoreBalance.test.js
//     ("computeConditionEffects — restoreBalance is never set passively")
//   roles: marked_as_prey/pesky_swarm → animal-spirit.test.js · bolster
//     → bolster.test.js · clairvoyant combine roles → clairvoyant.test.js
//   clairvoyant COMPUTE fold (CLA-053 defender-leg) stays HERE — the exact-diff
//     row in the parameterized table below is stronger than the combine file's
//     transitive coverage (pins zero-leak on a minimal fixture).
//   Registry golden shape is targetEffectDefinitions.test.js (#820); the fold
//     census below iterates the REAL registry, never hand-type — a new te with
//     no handler pins {} automatically, an unpinned handler fold fails loudly.
import { describe, it, expect, vi } from 'vitest';
import { computeConditionEffects } from './conditionEffects.js';
import { TARGET_EFFECT_DEFINITIONS } from './targetEffectDefinitions.js';

// Engine default byte-shape — the census baseline (same folded() pattern as
// conditionEffects.test.js).
const DEFAULTS = computeConditionEffects();
const folded = (options) => {
  const result = computeConditionEffects(options);
  return Object.fromEntries(
    Object.entries(result).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])),
  );
};

// ---------------------------------------------------------------------------
// saveModifier folds — applyConditionSaveModifier keyword channel +
// applySaveModifiers/applyTargetModifiers fold math (per #998: reroll /
// lucky_point / specialEffects tables are owned HERE, preserved as a census).
// ---------------------------------------------------------------------------

describe('computeConditionEffects — saveModifier folds (exact diff vs defaults)', () => {
  const adv = (o = {}) => ({ target: 'saving_throw', effect: 'advantage', ...o });
  const dis = (o = {}) => ({ target: 'saving_throw', effect: 'disadvantage', ...o });
  it.each([
    // Keyword channel (:134): the label rides the bucket; applySaveModifiers
    // is suppressed for CONDITION_KEYWORDS so counts stay untouched.
    ['charmed + advantage (condition leg folds too)', { conditions: ['charmed'], saveModifiers: [adv({ condition: 'charmed' })] }, { attackDisadvantageCount: 1, saveAdvantage: ['charmed'], saveDisadvantage: ['dex'] }],
    ['charmed + disadvantage', { conditions: ['charmed'], saveModifiers: [dis({ condition: 'charmed' })] }, { attackDisadvantageCount: 1, saveDisadvantage: ['charmed', 'dex'] }],
    ['frightened + disadvantage', { conditions: ['frightened'], saveModifiers: [dis({ condition: 'frightened' })] }, { attackDisadvantageCount: 1, abilityCheckDisadvantage: true, saveDisadvantage: ['frightened'] }],
    ['poison label maps to poisoned', { conditions: ['poisoned'], saveModifiers: [adv({ condition: 'poison' })] }, { attackDisadvantageCount: 1, abilityCheckDisadvantage: true, saveAdvantage: ['poisoned'] }],
    ['poison label + disadvantage', { conditions: ['poisoned'], saveModifiers: [dis({ condition: 'poison' })] }, { attackDisadvantageCount: 1, abilityCheckDisadvantage: true, saveDisadvantage: ['poisoned'] }],
    ['against_spell labels the bucket but never bumps the count', { saveModifiers: [adv({ condition: 'against_spell' })] }, { saveAdvantage: ['against_spell'] }],
    ['against_spell disadvantage — same count guard', { saveModifiers: [dis({ condition: 'against_spell' })] }, { saveDisadvantage: ['against_spell'] }],
    ['magic + abilities tracks per-ability, not count', { saveModifiers: [adv({ condition: 'magic', abilities: ['DEX'] })] }, { saveAdvantageAbilities: ['DEX'] }],
    ['magic + abilities disadvantage', { saveModifiers: [dis({ condition: 'magic', abilities: ['CON', 'WIS'] })] }, { saveDisadvantageAbilities: ['CON', 'WIS'] }],
    // visible_effect suppression (Danger Sense): dropped only while an
    // action-stealing condition is active; siblings still fold.
    ['visible_effect suppressed when incapacitated, sibling survives', { conditions: ['incapacitated'], saveModifiers: [adv({ condition: 'visible_effect' }), adv()] }, { cannotAct: true, concentrationBroken: true, saveAdvantageCount: 1 }],
    ['visible_effect applies when not incapacitated', { saveModifiers: [adv({ condition: 'visible_effect' })] }, { saveAdvantageCount: 1 }],
    // #22 Danger Sense (2024): the not_incapacitated token shares the
    // visible_effect suppression family (sheet badge parity with the census
    // saveRollAdvantage.js isTargetIncapacitated).
    ['not_incapacitated suppressed when incapacitated, sibling survives', { conditions: ['incapacitated'], saveModifiers: [adv({ condition: 'not_incapacitated', abilities: ['DEX'] }), adv()] }, { cannotAct: true, concentrationBroken: true, saveAdvantageCount: 1 }],
    ['not_incapacitated applies when not incapacitated (abilities tracked, not count)', { saveModifiers: [adv({ condition: 'not_incapacitated', abilities: ['DEX'] })] }, { saveAdvantageAbilities: ['DEX'] }],
    // #22 Gnomish Cunning (2024 corrected disk shape — NO condition + the
    // ability list, PHB-2024 p.191): the abilities channel tracks per-ability.
    ['unconditional ability-tagged save advantage tracks abilities, not count', { saveModifiers: [adv({ abilities: ['INT', 'WIS', 'CHA'] })] }, { saveAdvantageAbilities: ['INT', 'WIS', 'CHA'] }],
    // Plain + attack-target counts
    ['plain save advantage bumps count only', { saveModifiers: [adv()] }, { saveAdvantageCount: 1 }],
    ['plain save disadvantage bumps count only', { saveModifiers: [dis()] }, { saveDisadvantageCount: 1 }],
    ['ability-tagged save disadvantage tracks abilities, not count', { saveModifiers: [dis({ abilities: ['CON', 'WIS'] })] }, { saveDisadvantageAbilities: ['CON', 'WIS'] }],
    ['attack_rolls advantage', { saveModifiers: [{ target: 'attack_rolls', effect: 'advantage' }] }, { attackAdvantageCount: 1 }],
    ['attack_rolls disadvantage', { saveModifiers: [{ target: 'attack_rolls', effect: 'disadvantage' }] }, { attackDisadvantageCount: 1 }],
    // Reroll family
    ['reroll on saving_throw arms saves only, stamps condition + bonus', { saveModifiers: [{ target: 'saving_throw', effect: 'reroll', condition: 'favored_enemy', bonusExpression: '+5' }] }, { autoRerollForSaves: true, autoRerollCondition: 'favored_enemy', autoRerollBonus: '+5' }],
    ['CLA-216: d20 reroll on roll_equals_1 arms attacks + checks + saves', { saveModifiers: [{ target: 'd20', effect: 'reroll', condition: 'roll_equals_1' }] }, { autoRerollForChecks: true, autoRerollForSaves: true, autoRerollForAttack: true, autoRerollCondition: 'roll_equals_1' }],
    ['CLA-216: d20 reroll without roll_equals_1 leaves autoRerollForAttack un-armed', { saveModifiers: [{ target: 'd20', effect: 'reroll', condition: 'convert_miss_to_hit' }] }, { autoRerollForChecks: true, autoRerollForSaves: true, autoRerollCondition: 'convert_miss_to_hit' }],
    // STR replacement routes by target (conditionEffectsInternal.js :358 gate)
    ['STR replacement on saving_throw sets strSaveReplace only', { saveModifiers: [{ target: 'saving_throw', effect: 'replacement', saveType: 'STR' }] }, { strSaveReplace: true }],
    ['STR replacement on check sets strCheckReplace only', { saveModifiers: [{ target: 'check', effect: 'replacement', saveType: 'STR' }] }, { strCheckReplace: true }],
    ['wis_replacement stamps flag + abilities', { saveModifiers: [{ target: 'check', effect: 'wis_replacement', abilities: ['CHA'] }] }, { wisCheckReplace: true, wisCheckReplaceAbilities: ['CHA'] }],
    ['tactical_mind carries its bonus expression', { saveModifiers: [{ target: 'saving_throw', effect: 'tactical_mind', bonusExpression: 'int_level' }] }, { tacticalMind: true, tacticalMindBonus: 'int_level' }],
    // lucky_point rides its own effectType channel — the adv/dis counters
    // never move (honest exact diff replaces the old single-field toBe).
    ['lucky_point effectType advantage arms luckyAdvantage only', { saveModifiers: [{ target: 'saving_throw', effect: 'lucky_point', effectType: 'advantage' }] }, { luckyAdvantage: true }],
    ['lucky_point effectType disadvantage arms luckyDisadvantage only', { saveModifiers: [{ target: 'saving_throw', effect: 'lucky_point', effectType: 'disadvantage' }] }, { luckyDisadvantage: true }],
    ['modify_d20_roll with explicit dice', { saveModifiers: [{ target: 'saving_throw', effect: 'modify_d20_roll', diceExpression: '2d6', canBeBonusOrPenalty: true }] }, { modifyD20Roll: true, modifyD20RollDice: '2d6', modifyD20RollCanBeBonusOrPenalty: true }],
    ['modify_d20_roll defaults to 2d4', { saveModifiers: [{ target: 'saving_throw', effect: 'modify_d20_roll' }] }, { modifyD20Roll: true, modifyD20RollDice: '2d4' }],
    ['pass_without_trace default bonus 10', { saveModifiers: [{ target: 'saving_throw', effect: 'pass_without_trace' }] }, { passWithoutTraceBonus: '10' }],
    ['pass_without_trace explicit bonus', { saveModifiers: [{ target: 'saving_throw', effect: 'pass_without_trace', bonusExpression: '+5' }] }, { passWithoutTraceBonus: '+5' }],
    // save_bonus TAGGED-TOKEN grammar (owner ruling 2026-12-18 SESSION 25 Wave
    // 6) + PER-TOKEN SCOPE (owner ruling #48/#909 — B3-12 documented shape):
    // the appended token carries the modifier's TRUE source so the sheet chips
    // name it; a SCOPED modifier stamps its ability list on the token itself
    // (abilities present = scoped); an unscoped modifier stamps NO field
    // (= all saves by definition — the flat saveBonusAbilities union gate is
    // retired). expression stringifies the bonus.
    ['save_bonus appends an unscoped token tagged with the modifier source (no abilities field = all saves)', { saveModifiers: [{ source: 'Racial Shifting', target: 'saving_throw', effect: 'save_bonus', bonusExpression: 'wisdom_modifier' }] }, { saveBonusExpression: [{ source: 'Racial Shifting', expression: 'wisdom_modifier' }] }],
    ['save_bonus defaults the expression to 0 and stamps the scoped abilities on the token (per-token scope; the union lane is retired)', { saveModifiers: [{ source: 'Test Feature', target: 'saving_throw', effect: 'save_bonus', abilities: ['CON'] }] }, { saveBonusExpression: [{ source: 'Test Feature', expression: '0', abilities: ['CON'] }] }],
    ['str_check_disadvantage', { saveModifiers: [{ target: 'check', effect: 'str_check_disadvantage' }] }, { strCheckDisadvantage: true }],
    ['ray_of_enfeeble_damage_reduction', { saveModifiers: [{ target: 'saving_throw', effect: 'ray_of_enfeeble_damage_reduction' }] }, { rayOfEnfeebleDamageReduction: true }],
    // Single-flag specialEffects table (owned here per #998) — one row each
    ['reliable_talent', { saveModifiers: [{ target: 'saving_throw', effect: 'reliable_talent' }] }, { reliableTalent: true }],
    ['stroke_of_luck', { saveModifiers: [{ target: 'saving_throw', effect: 'stroke_of_luck' }] }, { strokeOfLuck: true }],
    ['d20_floor_10', { saveModifiers: [{ target: 'saving_throw', effect: 'd20_floor_10' }] }, { d20Floor10: true }],
    ['no_advantage_against', { saveModifiers: [{ target: 'saving_throw', effect: 'no_advantage_against' }] }, { noAdvantageAgainst: true }],
    ['dark_ones_luck', { saveModifiers: [{ target: 'saving_throw', effect: 'dark_ones_luck' }] }, { darkOnesLuck: true }],
    ['portent', { saveModifiers: [{ target: 'saving_throw', effect: 'portent' }] }, { portent: true }],
    ['improved_illusions', { saveModifiers: [{ target: 'saving_throw', effect: 'improved_illusions' }] }, { improvedIllusions: true }],
    ['illusory_reality', { saveModifiers: [{ target: 'saving_throw', effect: 'illusory_reality' }] }, { illusoryReality: true }],
    ['potent_cantrip', { saveModifiers: [{ target: 'saving_throw', effect: 'potent_cantrip' }] }, { potentCantrip: true }],
    // Peerless Athlete: skills route to the skill list; abilities are NOT
    // promoted to abilityCheckAdvantageAbilities (stays null → exact diff).
    ['peerless_athlete skills route, abilities suppressed', { saveModifiers: [
      { target: 'ability_check', condition: 'peerless_athlete', effect: 'advantage', abilities: ['STR'], skills: ['Athletics'] },
      { target: 'ability_check', condition: 'peerless_athlete', effect: 'advantage', abilities: ['DEX'], skills: ['Acrobatics'] },
    ], isPeerlessAthlete: true }, { peerlessAthleteAdvantageSkills: ['Athletics', 'Acrobatics'] }],
    ['deception_performance_checks stores both skills', { saveModifiers: [{ target: 'deception_performance_checks', condition: 'disguised', effect: 'advantage', ability: 'Charisma' }] }, { abilityCheckAdvantageSkills: ['Deception', 'Performance'] }],
    // CLA-295 restore_balance row dropped: the identical fixture + pin lives in
    // restoreBalance.test.js (its "never set passively" table — never-passive is
    // that file's lane).
  ])('%s', (_name, options, expected) => {
    expect(folded(options)).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// Registry te census (#820): every GM-addable te key, granted bare
// ({ effect }), must fold EXACTLY the documented bytes (OVERRIDE) or nothing
// (default {}). Golden-once — iterate TARGET_EFFECT_DEFINITIONS, never
// hand-type. Unregistered keys have no handler at all: inertness pinned
// below (kept per #998).
// ---------------------------------------------------------------------------

describe('computeConditionEffects — registry te census (bare te, exact diff)', () => {
  // Bare-te folds that non-trivially stamp fields (handlers with fallbacks).
  const OVERRIDE = {
    slasher_enhanced_critical: { targetAttackDisadvantageCount: 1 },
    disadvantage_next_attack: { attackDisadvantageCount: 1 },
    // fixpass#1247 (B5-13 S207 batch 1 census): the next_attack_bonus OVERRIDE
    // entry is REMOVED — the bare (valueless) next_attack_bonus te is now
    // REFUSED by the fold's validate-first guard (the `|| 5` fabricator is
    // retired; both live Sundering Blow producer rows author value: 5 and
    // brutalStrikeGrants copies it). The census skips it (COVERED_ELSEWHERE
    // below) and the loud refusal + the valid-value face are pinned in the
    // standalone refusal pin + the parameterized-te table ("next_attack_bonus
    // honors explicit value").
    next_attack_advantage: { attackAdvantageCount: 1, attackAdvantageReasons: ['Next Attack Advantage'] },
    distracting_strike_advantage: { targetAdvantageCount: 1, targetAdvantageReasons: ['Next Attack Adv vs Target'] },
    disadvantage_attack_rolls: { attackDisadvantageCount: 1 },
    reckless_attack: { targetAdvantageCount: 1, targetAdvantageReasons: ['Reckless Attack'] },
    dodge: { targetDisadvantageCount: 1, saveAdvantage: ['dex'] }, // fold bytes pinned here; the combine-matrix dodge consumer row was cut (the cancel row subsumes it)
    escape_the_horde: { targetDisadvantageCount: 1 },
    multiattack_defense: { targetDisadvantageCount: 1 },
    // Owner ruling 4.7(a) (2026-12-21): the mover-side `no_opportunity_attacks`
    // (Disengage family) fold into riderCannotOpportunityAttack is RETIRED —
    // that badge face reflects defender-side denials ONLY (a Disengaging
    // creature must not render a "No OA" badge). The bare te now folds
    // NOTHING (absent from OVERRIDE ⇒ the census expects {}); the mover-side
    // row renders through the registry generic-badge path. The defender-side
    // boolean-field fold (the 4.7(c) display face) is pinned in the
    // parameterized-te table below.
    // fixpass#1236: the `no_reactions` fold is DELETED (Class E —
    // consumer-absent at the 100%-sure bar: its only output riderNoReactions
    // had zero readers; reaction denial is enforced by assertCanAct.js:40 on
    // the te-row key channel). The bare no_reactions te now folds NOTHING
    // (absent from OVERRIDE ⇒ the census expects {}); the producer te rows
    // keep their fate — assertCanAct's reaction bucket + the badge lane's
    // registry path. The producer shape is pinned inert in the
    // parameterized table below.
    protection: { targetDisadvantageCount: 1 },
    advantage_abilities: { abilityCheckAdvantage: true },
    advantage_attacks: { attackAdvantageCount: 1 },
    advantage_saves: { saveAdvantageCount: 1 },
    bane_penalty: { banePenalty: true },
    bless_bonus: { blessBonus: true },
    // Footgun byte kept honest: handler creates the empty Disadvantage list
    // but addUniqueReason skips the undefined ability.
    hex_ability_check_disadvantage: { abilityCheckDisadvantageAbilities: [] },
    // fixpass#1236: the slowDexSaveDisadvantage stamp is DELETED (Class E —
    // consumer-absent: zero readers; the saveDisadvantage bucket is the
    // enforced channel, CharAbilities.jsx:171).
    dex_save_disadvantage: { saveDisadvantage: ['dex'] },
    disadvantage_perception_checks: { abilityCheckDisadvantage: true },
    // F-991-1 (#991's deferred follow-on): Symbol: Discord's ability-check leg —
    // the pesky_swarm ability-check mechanism. The ATTACK face stays
    // contextBuilder-sync's alone (#991 landed), so the bare fold stamps ONLY
    // the check leg (zero attack bytes — coexistence pinned in
    // conditionEffects.symbol-discord.test.js). Census expectation flips from
    // the pre-handler {} to the honest face — extended, never deleted.
    symbol_discord: { abilityCheckDisadvantage: true },
    // Same empty-list footgun as the hex sibling (:528 creates before guard).
    enhance_ability: { abilityCheckAdvantageAbilities: [] },
    disadvantage_on_next_save: { riderSaveDisadvantage: true, saveDisadvantageCount: 1 },
    holy_aura: { targetDisadvantageCount: 1, saveAdvantageCount: 1, saveAdvantageReasons: ['Holy Aura'] },
    circle_of_power: { saveAdvantage: ['against_spell'], saveAdvantageReasons: ['Circle of Power'] },
    // fixpass#1239: the `death_strike` fold is DELETED (Class E — the
    // save-bundle family sweep, S214: its only writes were the dead
    // saveType/saveDc/saveAbility folded fields, zero readers). The bare
    // death_strike te now folds NOTHING (absent from OVERRIDE ⇒ the census
    // expects {}); the key stays REGISTERED (targetEffectDefinitions.js:845 —
    // the badge lane's generic registry path renders the producer rows).
    foresight: { attackAdvantageCount: 1, attackAdvantageReasons: ['Foresight'], saveAdvantageCount: 1, saveAdvantageReasons: ['Foresight'], abilityCheckAdvantage: true, abilityCheckAdvantageReasons: ['Foresight'], targetDisadvantageCount: 1 },
    blur: { targetDisadvantageCount: 1 },
    // fixpass#1236: the noAdvantageAgainstInvisible leg is DELETED (Class E —
    // consumer-absent: zero readers; the Invisible-suppression is enforced via
    // conditionCtx.hasFaerieFire → the invisible condition handler, never the
    // folded field).
    faerie_fire: { targetAdvantageCount: 1 },
    resistance_damage_reduction: { resistanceDamageReduction: true },
    beacon_of_hope: { beaconOfHope: true, saveAdvantageAbilities: ['WIS'], saveAdvantageReasons: ['Beacon of Hope'] },
    pass_without_trace_bonus: { passWithoutTraceBonus: '10' },
    // fixpass#1241 (B5-13 S215 census): the ac_penalty OVERRIDE entry is
    // REMOVED — the bare (valueless) ac_penalty te is now REFUSED by the fold's
    // validate-first guard (the `|| 2` fabricator is retired; every live
    // producer authors the parsed value). The census skips it (COVERED_ELSEWHERE
    // below) and the loud refusal + the valid-value face are pinned in the
    // standalone refusal pin + the parameterized-te table ("ac_penalty honors
    // explicit value").
    // MA-0995: the passthrough writes NO value — consumer default 10 must
    // equal Hobgoblin Warlord Javelin RAW "−10 ft".
    speed_reduction: { speedReduction: 10 },
    // MA-1012: frozen_grip = speed_reduction numeric leg. fixpass#1236: the
    // riderNoReactions marker byte is DELETED (consumer-absent — reaction
    // denial is enforced on the te-row key channel by assertCanAct.js:40).
    frozen_grip: { speedReduction: 10 },
    // fixpass#1234: the `push` fold is DELETED (Class E — consumer-absent at the
    // 100%-sure bar: its outputs pushEffect/pushDistance had zero production
    // readers; #1229 f5 census re-verified). The bare push te now folds NOTHING
    // (absent from OVERRIDE ⇒ the census expects {}); the producer te rows keep
    // their own fate — the badge lane's generic registry path renders the 'push'
    // definition (targetEffectDefinitions.js:1673). The value-bearing producer
    // shape is pinned inert in the parameterized table below.
    speed_half: { speedHalved: true },
    // fixpass#1236: the `attached` fold is DELETED (Class E — consumer-absent
    // at the 100%-sure bar: its only output attachedBy had zero readers). The
    // bare attached te now folds NOTHING (absent from OVERRIDE ⇒ the census
    // expects {}); the producer te rows keep their fate — the badge lane's
    // generic registry path renders the 'attached' definition
    // (targetEffectDefinitions.js:1607), and the hitClause owner lane pins the
    // row landing. The source/target-bearing producer shape (MA-1531 stirge)
    // is pinned inert in the parameterized table below.
  };
  // Bare folds with the same shape are pinned in the owner file — skipped,
  // not weakened: marked_as_prey/pesky_swarm → animal-spirit.test.js :39/:48;
  // bolster_advantage → bolster.test.js :37; hex_save_disadvantage bare pushes
  // [undefined] (te always carries ability in production) — the CON face is
  // pinned in the parameterized-te table below. ac_penalty: the bare (valueless)
  // shape is now corrupt-only — the fold's B5-13 guard refuses it LOUDLY
  // (fixpass#1241), so the bare census (which would trip the guard's
  // console.error) skips it; the refusal + valid-value faces are pinned below.
  // next_attack_bonus: the same corrupt-only shape + the same LOUD refusal
  // (fixpass#1247) — skipped here, pinned below.
  const COVERED_ELSEWHERE = ['marked_as_prey', 'pesky_swarm', 'bolster_advantage', 'hex_save_disadvantage', 'ac_penalty', 'next_attack_bonus'];
  const CENSUS = TARGET_EFFECT_DEFINITIONS.map(d => d.effect).filter(e => !COVERED_ELSEWHERE.includes(e));

  it.each(CENSUS)('%s', (effect) => {
    expect(folded({ targetEffects: [{ effect }] })).toEqual(OVERRIDE[effect] || {});
  });

  // fixpass#1241 (B5-13 S215 census): the ac_penalty `|| 2` fabricator is
  // RETIRED — a valueless ac_penalty te is corrupt-only (every live producer
  // authors the parsed value: saveProcessing/SaveAttackAoeModal parse the −N
  // from the save_effect text; the GM-add lane prefills the registry default),
  // so the fold refuses it LOUDLY with zero writes. Strongest-form pin: the
  // loud message + the honest {} refusal (no fabricated −2 AC penalty). The
  // valid-value face is pinned in the parameterized table below.
  it('ac_penalty valueless row is refused loudly — no fabricated −2 AC penalty (B5-13, fixpass#1241)', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(folded({ targetEffects: [{ effect: 'ac_penalty' }] })).toEqual({});
    expect(consoleError).toHaveBeenCalledWith(
      '[conditionEffects] ac_penalty te row authors no valid AC-penalty value — refusing to fabricate one (B5-13):',
      undefined,
    );
    consoleError.mockRestore();
  });

  // fixpass#1247 (B5-13 S207 batch 1 census): the next_attack_bonus `|| 5`
  // fabricator is RETIRED — a valueless next_attack_bonus te is corrupt-only
  // (both live Sundering Blow producer rows author value: 5; brutalStrikeGrants
  // copies it; the GM-add lane prefills the registry default), so the fold
  // refuses it LOUDLY with zero writes. Strongest-form pin: the loud message +
  // the honest {} refusal (no fabricated +5 attack bonus). The valid-value
  // face is pinned in the parameterized table below.
  it('next_attack_bonus valueless row is refused loudly — no fabricated +5 attack bonus (B5-13, fixpass#1247)', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(folded({ targetEffects: [{ effect: 'next_attack_bonus' }] })).toEqual({});
    expect(consoleError).toHaveBeenCalledWith(
      '[conditionEffects] next_attack_bonus te row authors no valid attack-bonus value — refusing to fabricate one (B5-13):',
      undefined,
    );
    consoleError.mockRestore();
  });

  it('unregistered unknown te keys are inert — no crash, no byte moves (kept per #998)', () => {
    expect(folded({ targetEffects: [{ effect: 'unknown_repeat_save' }] })).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// Parameterized tes — folds that only appear when the te carries fields
// (source/value/saveType/vexTarget/senses) or hits a registry-skipped key.
// Exact diffs; MA tickets cited inline.
// ---------------------------------------------------------------------------

describe('computeConditionEffects — parameterized te folds (exact diff)', () => {
  it.each([
    ['next_attack_advantage with vexTarget routes to the vex channel', { targetEffects: [{ effect: 'next_attack_advantage', vexTarget: 'Goblin' }] }, { vexAdvantageTargets: ['Goblin'] }],
    ['taunting_step stamps attacksOtherDisadvantageSource (gate in combine file)', { targetEffects: [{ effect: 'taunting_step', source: 'Paladin' }] }, { attacksOtherDisadvantageSource: 'Paladin' }],
    ['compelled_duel stamps attacksOtherDisadvantageSource', { targetEffects: [{ effect: 'compelled_duel', source: 'Paladin' }] }, { attacksOtherDisadvantageSource: 'Paladin' }],
    // fixpass#1236: the riderDamageExpression/riderDamageType legs are DELETED
    // (Class E — consumer-absent: zero readers; the damage expression rides
    // chosenOption.damageExpression in the option lane). fixpass#1245
    // (Class E, DEAD WEIGHT — the 100% bar): the riderAttackBonus leg is
    // DELETED too — the sole te-row producer (buildRiderEffect) copies
    // option.value, and every live damage_bonus option authors
    // damageExpression/damageType, never a value, so the leg always added 0
    // (invisible to every reader: the > 0 gates + the || 0 read). The key is
    // now UNREGISTERED → inert by contract. The fixture keeps the value: 5
    // shape — the strongest falsifier: even a value-bearing row folds NOTHING.
    ['damage_bonus te row is inert — riderAttackBonus leg deleted (dead weight, fixpass#1245)', { targetEffects: [{ effect: 'damage_bonus', value: 5, damageExpression: '2d6', damageType: 'fire' }] }, {}],
    // fixpass#1224 face (a) — the prone_and_push fold is DELETED (producerless:
    // #1222 face (b) removed the sole te-row producer; the only prone_and_push
    // in data is the thrust OPTIONS lane, condition + log only). The key is now
    // an unregistered te key → inert, the same contract as the :212 pin.
    ['prone_and_push te row is inert — fold deleted (producerless, fixpass#1224)', { targetEffects: [{ effect: 'prone_and_push', value: 5 }] }, {}],
    // fixpass#1234 — the `push` fold is DELETED (Class E, consumer-absent: its
    // outputs pushEffect/pushDistance had zero production readers — #1229 f5
    // census). The value-bearing producer shape (WM-004 et al. write these te
    // rows; the badge lane + grant logs keep their own consumers — the te rows'
    // fate is independent of the fold) now folds NOTHING — the same inert
    // contract as the prone_and_push pin above.
    ['push te row is inert — fold deleted (consumer-absent, fixpass#1234)', { targetEffects: [{ effect: 'push', value: 5 }] }, {}],
    // fixpass#1236: the toppleEffect stamp is DELETED (consumer-absent — zero
    // readers; the te row's fate is independent: toppleCleanup.js:8/:41
    // collects on the te-row channel). fixpass#1239: the save-bundle family
    // is fully DELETED (S214 — the topple fold's only writes were the dead
    // folded fields), so the topple te row now folds NOTHING.
    ['topple te row is inert — fold deleted (save-bundle family, fixpass#1239)', { targetEffects: [{ effect: 'topple', saveType: 'CON', saveDc: 14 }] }, {}],
    // fixpass#1239: the generic saveType+condition five-slot leg is DELETED
    // (zero readers — the save prompts route through the pending-prompt lane
    // channel; the spell-side DC math reads the AUTOMATION row via
    // buildSaveDc). A bare saveType+condition te now folds NOTHING.
    ['generic saveType+condition te is inert — leg deleted (fixpass#1239)', { targetEffects: [{ saveType: 'DEX', condition: 'prone', saveDc: 15, saveAbility: 'DEX' }] }, {}],
    // fixpass#1236: the `mass_fear` fold is DELETED (Class E — PRODUCERLESS:
    // nothing ever writes a mass_fear te row; the only 'mass_fear' in data is
    // the Stalker's Flurry attack_rider OPTION, consumed by the
    // resolveMassFear delegation lanes which write the frightened CONDITION
    // directly). fixpass#1239: the generic five-slot leg the rows below once
    // rode is also DELETED — mass_fear te rows now fold NOTHING (massFearRange
    // was already gone with the fold).
    ['mass_fear te row is inert — fold deleted (producerless, fixpass#1236) + generic leg deleted (fixpass#1239)', { targetEffects: [{ effect: 'mass_fear', saveType: 'WIS', saveDc: 13, condition: 'frightened', range: '30_ft' }] }, {}],
    ['mass_fear defaults shape is inert — no massFearRange, no bundle (producerless, fixpass#1236 + #1239)', { targetEffects: [{ effect: 'mass_fear', saveType: 'WIS', saveDc: 13, condition: 'frightened' }] }, {}],
    // fixpass#1236: the damageDoubled leg is DELETED (consumer-absent — zero
    // readers of the folded field; hitResolution.js:372 gates on the
    // automation rider's damageDoubled, the lane channel). fixpass#1239: the
    // death_strike fold is DELETED (save-bundle family — its only writes were
    // the dead folded fields, the CON default saveType among them).
    ['death_strike te row is inert — fold deleted (save-bundle family, fixpass#1239)', { targetEffects: [{ effect: 'death_strike', damageDoubled: true }] }, {}],
    // fixpass#1236: the hurlThroughHell marker is DELETED (consumer-absent —
    // HurlThroughHellModal operates on props + the te-row channel, never the
    // folded stamp). fixpass#1239: the incapacitated fold is DELETED (save-
    // bundle family — its only writes were the dead folded fields).
    ['incapacitated+saveType te row is inert — fold deleted (save-bundle family, fixpass#1239)', { targetEffects: [{ effect: 'incapacitated', saveType: 'WIS', saveDc: 15 }] }, {}],
    ['CLA-053 clairvoyant both legs: attacker adv + attacker-side defender disadv (compute rows are ours per #997)', { targetEffects: [{ effect: 'clairvoyant_combatant', attackerAdvantage: true, defenderDisadvantage: true }] }, { targetAdvantageCount: 1, targetAdvantageReasons: ['Clairvoyant Combatant'], targetAttackDisadvantageCount: 1 }],
    // Senses guards: Blindsight/Truesight suppress the defender-disadv leg.
    ['foresight + blindsight → no target disadvantage leg', { targetEffects: [{ effect: 'foresight' }], attackerSenses: [{ name: 'Blindsight' }] }, { attackAdvantageCount: 1, attackAdvantageReasons: ['Foresight'], saveAdvantageCount: 1, saveAdvantageReasons: ['Foresight'], abilityCheckAdvantage: true, abilityCheckAdvantageReasons: ['Foresight'] }],
    ['blur + truesight → fully inert', { targetEffects: [{ effect: 'blur' }], attackerSenses: [{ name: 'Truesight' }] }, {}],
    ['MA-1012 frozen_grip honors explicit value — riderNoReactions marker deleted (fixpass#1236)', { targetEffects: [{ effect: 'frozen_grip', value: 15 }] }, { speedReduction: 15 }],
    ['speed_reduction honors explicit value', { targetEffects: [{ effect: 'speed_reduction', value: 15 }] }, { speedReduction: 15 }],
    ['ac_penalty honors explicit value', { targetEffects: [{ effect: 'ac_penalty', value: 3 }] }, { acPenalty: 3 }],
    ['next_attack_bonus honors explicit value', { targetEffects: [{ effect: 'next_attack_bonus', value: 3 }] }, { riderAttackBonus: 3 }],
    ['enhance_ability upper-cases the chosen ability', { targetEffects: [{ effect: 'enhance_ability', ability: 'stealth' }] }, { abilityCheckAdvantageAbilities: ['STEALTH'] }],
    ['hex_save_disadvantage lower-cases the chosen ability', { targetEffects: [{ effect: 'hex_save_disadvantage', ability: 'CON' }] }, { saveDisadvantage: ['con'], saveDisadvantageCount: 1 }],
    ['hex_ability_check_disadvantage passes the ability through', { targetEffects: [{ effect: 'hex_ability_check_disadvantage', ability: 'CON' }] }, { abilityCheckDisadvantageAbilities: ['CON'] }],
    ['advantage_attacks attributes the source (attribution exemplar)', { targetEffects: [{ effect: 'advantage_attacks', source: 'Bard' }] }, { attackAdvantageCount: 1, attackAdvantageReasons: ['Bard'] }],
    ['faerie_fire attributes the source — noAdvantageAgainstInvisible leg deleted (fixpass#1236)', { targetEffects: [{ effect: 'faerie_fire', source: 'Cleric' }] }, { targetAdvantageCount: 1, targetAdvantageReasons: ['Cleric'] }],
    // fixpass#1236: the `attached` fold is DELETED (consumer-absent —
    // attachedBy had zero readers). The source/target-bearing producer shape
    // (MA-1531 stirge row) now folds NOTHING — the same inert contract as the
    // prone_and_push/push pins above. The te row keeps its fate: the badge
    // lane's generic registry path renders the 'attached' definition.
    ['attached te row is inert — fold deleted (consumer-absent, fixpass#1236)', { targetEffects: [{ target: 'Bandit 1', effect: 'attached', source: 'Darkmantle 1' }] }, {}],
    // fixpass#1236 producer-shape inertness pins for the other deleted folds:
    // cleave (producer row from weaponMasteryHandler applyMasteryEffect —
    // unregistered key, badge lane refuses it) and no_reactions (producer row
    // from the 5e Addle lane — the key stays REGISTERED for the badge lane +
    // assertCanAct's reaction bucket, but the fold is gone). nick is
    // producerless (no te row is ever written) — the bare-shape row pins the
    // contract for the impossible row.
    ['cleave te row is inert — fold deleted (consumer-absent, fixpass#1236)', { targetEffects: [{ target: 'Bandit 1', source: 'Cleave', option: 'Cleave', effect: 'cleave', value: null, duration: 'until_start_of_next_turn' }] }, {}],
    ['nick te row is inert — fold deleted (producerless, fixpass#1236)', { targetEffects: [{ effect: 'nick' }] }, {}],
    ['no_reactions te row is inert — fold deleted (consumer-absent, fixpass#1236)', { targetEffects: [{ target: 'Bandit 1', source: 'Open Hand Technique', option: 'Addle', effect: 'no_reactions', value: null, duration: 'until_end_of_next_turn' }] }, {}],
    // Owner ruling 4.7(c) (2026-12-21): the defender-side OA denial — the
    // `noOpportunityAttacks` boolean field (Open Hand Addle / Staggering Blow
    // rider rows) folds the 'No OA' badge flag under the SAME strict
    // predicate the OA engine's defenderBlockedReason enforces. The 4.7(a)
    // negative: the bare mover-side no_opportunity_attacks te folds nothing
    // (OVERRIDE row retired above — a Disengaging creature never lights the
    // defender-side flag).
    ['noOpportunityAttacks:true folds the defender-side flag (4.7c display face)', { targetEffects: [{ effect: 'addled', noOpportunityAttacks: true }] }, { riderCannotOpportunityAttack: true }],
    ['noOpportunityAttacks:false folds nothing (strict-predicate negative)', { targetEffects: [{ effect: 'addled', noOpportunityAttacks: false }] }, {}],
  ])('%s', (_name, options, expected) => {
    expect(folded(options)).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// Owner ruling #20(c) (2026-12-20) — the blanket-while-poisoned Protection
// from Poison face is RETIRED (RAW scopes the grant to "saving throws against
// being poisoned" / "to avoid or end the Poisoned condition"; the scoped faces
// live in saveRollAdvantage.js isProtectionFromPoisonSaveAdvantage +
// conditionSaveService.js hasProtectionFromPoisonAdvantage). Owner ruling #21
// (2026-12-20) — the Heroism wisdom_save_advantage companion te is RETIRED
// (neither edition's Heroism grants a save advantage): stamp + handler +
// registry entry removed together; the key is now inert like any unknown key.
// Exact-diff pins: the retired faces move ZERO bytes.
// ---------------------------------------------------------------------------

describe('computeConditionEffects — retired faces move zero bytes (#20c/#21)', () => {
  it('PfP active + poisoned condition: no blanket save advantage (condition bytes only)', () => {
    expect(folded({ conditions: ['poisoned'], isProtectionFromPoisonActive: true })).toEqual({
      attackDisadvantageCount: 1,
      abilityCheckDisadvantage: true,
    });
  });

  it('the retired wisdom_save_advantage key is inert — no fold, no crash (#21)', () => {
    expect(folded({ targetEffects: [{ effect: 'wisdom_save_advantage', source: 'Heroism' }] })).toEqual({});
  });
});
