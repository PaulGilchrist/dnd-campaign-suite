import { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { rollExpression, rollExpressionDoubled, canRollExpression, parseConstant } from '../../services/dice/diceRoller.js';
import useLoggedDiceRoll from '../../hooks/combat/useLoggedDiceRoll.js';
import { normalizeSaveType } from '../../services/rules/combat/applyDamage.js';
import { extractDamageTypes, formatDamageTypes, getTargetFromAttacker, getResistanceNotice } from '../../services/rules/combat/damageUtils.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { findCreatureByName } from '../../services/rules/combat/damageUtils.js';
import { computeConditionEffects, combineAttackModes, CONDITIONS_THAT_CANNOT_ACT } from '../../services/combat/conditions/conditionEffects.js';
import { hasElusiveFeature } from '../../services/combat/conditions/elusiveFeature.js';
import { isProtectionFromEvilAndGoodActive, isCreatureWarded } from '../../services/automation/handlers/buffs/protectionFromEvilAndGoodHandler.js';
import { resolveCreatureType } from '../../services/combat/creatureTypeResolver.js';
import { computeRangeEffect, getDistanceFeet, getNearestPlacedItem, rangeToFeet } from '../../services/rules/combat/rangeValidation.js';
import { isDistanceInRange, isWithinRange } from '../../services/rules/combat/rangeCheck.js';
import { getLionDisadvantageAgainst } from '../../services/combat/auras/lionAuraUtils.js';
import * as mapsService from '../../services/maps/mapsService.js';
import { useRuntimeValue, getRuntimeValue, setRuntimeValue, setRuntimeObject } from '../../hooks/runtime/useRuntimeState.js';
import AttackResultPopup from '../common/AttackResultPopup.jsx';
import AllySelectionModal from '../common/AllySelectionModal.jsx';
import { getCombatSummary } from '../../services/encounters/combatData.js';
import { addEntry } from '../../services/ui/logService.js';
import { MonsterCardBody } from './MonsterCardBody.jsx';
import { MonsterEvasionModal } from './MonsterEvasionModal.jsx';
import { saveAbilityAbbr, abilityNameMap, extractConditionsFromSaveEffect, getSaveModifierForSaveType, toAbbr, spellHasDamage, spellDamageFormulaAtBaseLevel, extractSpellcastingSpellUses, extractSpellNamesFromSpellcasting, getGatedMonsterReaction, resolveMonsterGatedReaction, MONSTER_REACTION_USES_KEY, buildChargeBonusOffer, buildChargeBonusGrantLog, buildChargeBonusDeclineLog, buildTwoHandedVariantOffer, buildTwoHandedVariantSelectLog, buildRangedVariantOffer, buildRangedVariantSelectLog, buildRangedBandAdvisory, buildHitConditionClause, buildHitChoiceOffer, buildHitChoiceSelectedLog, buildHitChoiceAppliedLog, buildHitChoiceAdvisoryLog, evaluateTargetPrerequisiteGate, gazeImmunityActive, buildGazeImmunityRefusalLog, isSpellAttackSpell, spellDamageFormulaAtLevel, spellCastLevelFromSpellcasting, monsterSpellAttackBonus, parseConcentrationDisadvantageClause, parseSpeedHalfClause, parseSubtractDieClause, parsePushFeetClause, parseSlowedClauses, parseExhaustionLevelClause, parseWeakeningBreathClause, parseBanishTransportClause, parseSoulTomeTrapClause, parseDreamPlaneBanishClause, parseAcPenaltyClause, parseSpeedZeroClause, parseSpeedReduceClause, buildNoTargetRefusalPopup, buildNoTargetRefusalLog, parseAnimalSpiritVariants, parseSaveVariantChooser, parseBothOutcomesClause, parseTempHpGrantClause, extractFlatHitDamage, spellDamagelessSaveCondition, spellSaveLegOutcome, parseHpThresholdKillClause, parseInfernalWoundClause, parseSaveMarginClause, parseSaveHpMaxReduce, parseSaveAttackerRecover, parseSaveTargetEffect, parseSaveDamageFields, parseEyeRayGrant, parseEyeRays, pickEyeRay, buildEyeRayAction, eyeRayAutoSuccessReason, buildEyeRayPickerPopup, buildEyeRayPickerRollLog, buildEyeRayAbilityUseLog, buildEyeRayAutoSuccessLog, eyeRaySaveSpellInfo, buildEyeRayAdvisoryLog, isUtilitySpellCastRow, resolveAttackRange } from './MonsterCardHelpers.js';
import { AnimalSpiritVariantModal } from './AnimalSpiritVariantModal.jsx';
import { SaveVariantChooserModal } from './SaveVariantChooserModal.jsx';
import { loadSpells } from '../../services/ui/dataLoader.js';
import { MONSTER_SPELL_USES_KEY, monsterAbilitySaveUsesGate, spendMonsterAbilityUse, buildAbilitySaveRefusalLog, buildAbilitySaveRefusalPopup, extractConditionDurationNote } from '../../services/encounters/monsterAbilityUses.js';
import { resolveMonsterSummonRow } from '../../services/encounters/monsterSummon.js';
import { resolveBestialFuryStrikeGate, resolveBestialFuryMarkStrike } from '../../services/automation/handlers/class-ranger/primalCompanionHandler.js';
import { resolveCreateThrallRiderHit } from '../../services/automation/handlers/spells/summonSpiritHandler.js';
import { resolveMonsterActionAdvisoryRow } from '../../services/encounters/monsterActionAdvisory.js';
import { resolveSelfAuraRow } from '../../services/encounters/monsterSelfAura.js';
import { resolveMonsterSelfBuffRow, doublePrimaryDiceCount, endSelfBuffOnTrigger, isMonsterSelfBuffRow, buildAlreadyEnlargedRefusalPopup, buildAlreadyEnlargedRefusalLog } from '../../services/encounters/monsterSelfBuff.js';
import { resolveMonsterGrantReactionRow } from '../../services/encounters/monsterGrantReaction.js';
import { resolveShapeShiftSelection, declineShapeShiftSelection } from '../../services/encounters/monsterShapeShift.js';
import { ShapeShiftModal } from './ShapeShiftModal.jsx';
import { resolveUtilitySpellCastRow } from '../../services/encounters/monsterUtilitySpellCast.js';
import { getActiveTargetEffect } from '../../services/combat/conditions/targetEffectDefinitions.js';
import { clearPendingOa, buildOaResolutionLog, buildSpeedyOaDisadvantageReason, buildSpeedyOaDisadvantageLog } from '../../services/combat/pendingOpportunityAttacks.js';
import { hasSpeedyOpportunityDisadvantage } from '../../services/combat/automation/automationPassives.js';
import { expendLegendaryUse, legendaryDelegateAction, legendaryDelegateAttackName, buildLegendaryRefusalPopup, buildLegendaryRefusalLog, parseLegendaryAllyPrerequisite, legendaryAllyPrerequisiteSatisfied, buildLegendaryPrerequisiteRefusalPopup, buildLegendaryPrerequisiteRefusalLog, applyLegendarySelfHeal, legendaryCheckRow, legendaryCheckBonus, legendaryCheckLabel, buildLegendaryAdvisoryPopup, buildLegendaryAdvisoryLog, regularActionCooldownRefusal, stampRegularActionCooldown } from '../../services/encounters/monsterLegendaryUses.js';
import { resolveLairRow } from '../../services/encounters/monsterLairActions.js';
import { MONSTER_RECHARGE_KEY, monsterRechargeGate, spendMonsterRecharge, buildRechargeRefusalPopup, buildRechargeRefusalLog } from '../../services/encounters/monsterRecharge.js';
import { resolveRoarStageAction } from '../../services/rules/features/roarService.js';
import SaveAttackAoeModal from '../char-sheet/modals/shared/SaveAttackAoeModal.jsx';
import HandoutPreview from '../handouts/HandoutPreview.jsx';
import MonsterStatCard from '../handouts/MonsterStatCard.jsx';
import { useHandoutPreview } from '../../hooks/ui/useHandoutPreview.js';
import './MonsterCardModal.css';

// MA-0031/MA-0035: a save row whose authored description names a cone or a
// line is an AoE — route through the existing area picker instead of the
// single-target block save. Coverage feet parsed from the row text
// ("30-foot Cone" / "60-foot-long, 5-foot-wide Line"); gridless coverage
// stays advisory via isWithinRange lenient mode (§7).
// MA-0084: coverage feet for an authored point-centered sphere/radius save
// row (Adult Bronze Dragon Thunderclap "20-foot-radius Sphere … within 90
// feet") — parsed from the RADIUS token ("20-foot-radius" / "10-ft-radius"),
// never the point-placement text (90 ft). Cylinder rows (radius + height
// clause) stay untouched (null).
function sphereRadiusFeet(description) {
  if (/\bcylinder\b/i.test(description)) return null;
  const m = description.match(/(\d+(?:\.\d+)?)\s*[- ]?(?:foot|feet|ft\.?)?[- ]?radius\b/i);
  return m ? Number(m[1]) : null;
}

// MA-0590: coverage feet for an authored emanation save row (Demilich Howl
// "range": "30-foot Emanation") — parsed from the RANGE field byte ONLY: the
// composite attack+save Dao Earth Burst carries the same wording inside its
// description (range_save/description, MA-0551 two-chip fork), so parsing the
// description would reroute that adjudicated seam. Byte-inert null for every
// row without the authored emanation range.
function emanationRadiusFeet(action) {
  const m = String(action?.range || '').match(/^(\d+(?:\.\d+)?)\s*[- ]?(?:foot|feet|ft\.?)?[- ]?emanation\b/i);
  return m ? Number(m[1]) : null;
}

// Shapeless-row fallback (complexity hoist, playbook §45/§105): the MA-0084
// sphere/radius token is GM point-placed (rangeGateFt null); the MA-0590
// emanation range is attacker-origin, so it rides the MA-0031 cone gate
// (rangeGateFt = the authored feet; gridless stays lenient §42). Both were
// picker-inert before their rows landed (MA-0084 / MA-0317→MA-0590).
function radiusAoeFallback(action, description) {
  const radiusFt = sphereRadiusFeet(description);
  if (radiusFt != null) {
    return { shape: 'Radius', feet: radiusFt, rangeGateFt: null };
  }
  const emanationFt = emanationRadiusFeet(action);
  if (emanationFt != null) {
    return { shape: 'Radius', feet: emanationFt, rangeGateFt: emanationFt };
  }
  const cubeFt = cubeCoverageFeet(action, description);
  if (cubeFt != null) {
    return { shape: 'Cube', feet: cubeFt, rangeGateFt: null, shapeNote: 'modeled as radius — Darkness / Difficult Terrain / Concentration GM-enforced' };
  }
  return null;
}

// MA-0875: coverage feet for an authored point-placed Cube save row (Gnoll
// Demoniac Hunger of Yeenoghu "30-foot Cube of magical Darkness originating
// from a point it can see within 60 feet"). A Cube is not a picker-native
// shape, so it rides the MA-0084 point-centered Radius picker as an honest
// radius approximation with a shapeNote advisory (MA-0673 "90-foot-radius
// Cube" precedent, §85/§228 — accepted cube→radius residual). The origin is
// GM-placed within the authored numeric range, so rangeGateFt stays null
// like the sphere (selection advisory); the 60-ft token gates WHERE the
// origin goes, never target selection. Arm ONLY when the row ALSO authors
// a numeric origin range: object-clause cubes (Rust Monster "destroys a
// 1-foot Cube of the object", range:"") and self-move engulf (Gelatinous
// Cube — "cube" never digit-adjacent) stay byte-inert null, and the
// Beholder-family eye-ray rows (range: null, disintegration "10-foot
// Cube" prose) never reroute. Checked AFTER radiusAoeFallback's radius/
// emanation legs so MA-0673 "90-foot-radius Cube" parses Radius first
// byte-identical.
function cubeCoverageFeet(action, description) {
  const text = String(description || '').replace(/<[^>]+>/g, ' ');
  const m = text.match(/(\d+(?:\.\d+)?)\s*[- ]?\s*(?:foot|feet|ft\.?)?\s*\bcube\b/i);
  if (!m) return null;
  const originFt = rangeToFeet(action?.range);
  return originFt != null ? Number(m[1]) : null;
}

// MA-1071 twin: only a real save DC arms the area picker — the household DC0
// decoy (Myconid Rapport Spores save_dc:0 + radius prose) never does
// (MA-0551 Number(save_dc) > 0 convention; hasRealSaveDc hoisted for §5 cap).
function hasRealSaveDc(action) {
  return action?.save_dc != null && Number(action.save_dc) > 0;
}

// MA-1878: prose shape scrape runs over LOS-sanitized text for VARIANT
// CHOOSER rows that author a NUMERIC origin range — "line of sight" on the
// Demogorgon Gaze single-target sighted save ("one creature it can see
// within 120 ft." + range:"120 feet") is a targeting condition, NOT an area
// shape; the MA-1436 §412 fingerprint (prose /\bline\b/ fabricating a fake
// 60-ft Line picker, feet-token list empty because the prose says "120 ft.")
// dies here. The guard is double-gated on row.variants so every adjudicated
// prose-shape row stays byte-identical: Young Green Dragon Wall of Thorns
// (MA-1785 pins its Line picker — "blocks line of sight" there IS the wall
// area) and Tarrasque Frightful Presence (range:null) never sanitize.
function proseShapeText(action, description) {
  return action?.variants && rangeToFeet(action?.range) != null ? description.replace(/\bline of sight\b/gi, ' ') : description;
}

// eslint-disable-next-line react-refresh/only-export-components
export function breathAoeShape(action, spellInfo) {
  if (spellInfo) return null;
  if (!hasRealSaveDc(action)) return null;
  // MA-0042: an authored zone (e.g. Adult Black Dragon Insect Cloud) is a
  // persisting radius area — picker centered on a GM-chosen point, so the
  // attacker-origin coverage gate does NOT apply (selection advisory).
  // MA-0610: this zone branch is checked BEFORE sphereRadiusFeet, so an
  // authored zone.radius_ft opens the Radius picker even when the description
  // names a Cylinder (the MA-0084 cylinder exclusion never applies).
  if (action.zone?.radius_ft != null) {
    return { shape: 'Radius', feet: Number(action.zone.radius_ft), rangeGateFt: null };
  }
  const description = String(action.description || '');
  // MA-1436: an authored emanation RANGE wins over prose shape — the Satyr
  // Revelmaster Fey Melody row ("range": "60-foot Emanation") mentions "line
  // of sight" in its description, and the MA-0042-era prose /\bline\b/ scrape
  // misread it as a 60-ft LINE picker (live repro fingerprint). Census: no
  // other emanation-range row carries prose cone/line/radius/sphere tokens,
  // so hoisting the MA-0590 RANGE-field check ahead of the prose scrape is
  // byte-inert everywhere else; radiusAoeFallback's emanation leg below now
  // only ever sees rows without a prose shape (unchanged output).
  const emanationFt = emanationRadiusFeet(action);
  if (emanationFt != null) {
    return { shape: 'Radius', feet: emanationFt, rangeGateFt: emanationFt };
  }
  const shapeText = proseShapeText(action, description);
  const shape = /\bcone\b/i.test(shapeText) ? 'Cone' : (/\bline\b/i.test(shapeText) ? 'Line' : null);
  // MA-0084: a sphere/radius save row is an area too — route it through the
  // same area picker as the MA-0031 cones / MA-0042 zones. The GM positions
  // the center, so the attacker-origin gate does NOT apply (zone shape).
  if (shape === null) {
    const radiusAoe = radiusAoeFallback(action, description);
    if (radiusAoe != null) return radiusAoe;
  }
  if (!shape) return null;
  const tokens = [...description.matchAll(/(\d+(?:\.\d+)?)\s*-?\s*(?:foot|feet)\b/gi)].map(t => Number(t[1]));
  // MA-0064: a lair line leads with its WIDTH ("5-foot-wide line … within
  // 120 feet") — coverage extends to the greatest authored distance, so the
  // gate takes the largest token. Verified breath lines state length first
  // (first === max), keeping every existing row byte-identical.
  const feet = shape === 'Line'
    ? (tokens.length ? Math.max(...tokens) : 60)
    : (tokens[0] ?? 30);
  return { shape, feet, rangeGateFt: feet };
}

// MA-0042: persisting-zone marker payload for authored `zone` rows (currently
// only Adult Black Dragon's Insect Cloud). Written at picker confirm by the
// area picker: zone te per covered creature + caster tracking key
// `_lair_insect_cloud_<caster>` (radius/saveDc, SP-111 zone shape). No
// turn-END zone-damage consumer exists in this engine (expireStaleEffects
// zone phases are turn-START save/restraint passes; the turn-end seams are
// condition_removal/sleep/stink-cleanup only), so the RAW "repeat 3d6 at
// turn end" clause is recorded + logged as GM-enforced (CLA-325 precedent)
// — wiring a turn-end zone-damage pass would be new state design.
// MA-0610: MA-0042 zone-damage-at-turn-end stays advisory, BUT a zone row
// may now author zone.recurring_damage (turn-START tick → whirlwindService)
// and zone.repeat_save (turn-END repeat save → repeatSaveService); those
// descriptors ride the te payload below to their consumers.
// MA-0610: recurring-damage + repeat-save descriptors ride the zone te so
// the turn-start tick (whirlwindService) and generic turn-END repeat-save
// roller (repeatSaveService) can consume them per victim. Byte-inert —
// returns {} for every existing zone row (MA-0042/0043/0085 author neither
// key), merged via spread so those payloads stay byte-identical.
function ma0610ZoneDescriptors(zone) {
  const extra = {};
  if (zone.recurring_damage) {
    extra.recurringDie = String(zone.recurring_damage).toLowerCase();
    extra.recurringType = zone.recurring_damage_type || null;
  }
  if (zone.repeat_save && typeof zone.repeat_save === 'object') {
    extra.repeatSave = {
      saveType: zone.repeat_save.save_type || null,
      dc: zone.repeat_save.dc ?? null,
      condition: zone.repeat_save.condition || null,
    };
  }
  return extra;
}

// eslint-disable-next-line react-refresh/only-export-components
export function zoneTeForAction(action) {
  if (!action?.zone?.radius_ft || !action.name) return null;
  const slug = String(action.name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const baseKey = action.zone.effect_key || `lair_${slug}`;
  const payload = {
    effectKey: baseKey,
    trackingPrefix: baseKey,
    radiusFt: Number(action.zone.radius_ft),
    repeatTurnEnd: action.zone.repeat_turn_end === true,
    damage: action.damage_dice_primary || null,
    duration: action.duration || null,
    ...ma0610ZoneDescriptors(action.zone),
  };
  // MA-0043: authored advisory clause (e.g. darkness "dispel only by
  // 2nd-level+ light — GM-enforced") rides the arm log. Absent on
  // MA-0042's insect-cloud row (payload byte-identical there).
  if (action.zone.advisory) payload.clause = action.zone.advisory;
  // MA-0085: optional zone noun (e.g. Adult Bronze Dragon Fog Cloud "fog")
  // for the save-less picker copy. Absent → 'darkness' (MA-0043 byte-identical).
  if (action.zone.noun) payload.noun = action.zone.noun;
  return payload;
}

// MA-0031: recharge gate at row click — a spent breath weapon refuses with a
// popup + `<action-slug>_refused (not recharged)` log, zero save prompts.
// Returns { refused, gate } (gate null when refused or row not rechargeable).
// MA-0298: combo trap arms (Soul Tome te parse + fail conditions + the
// MA-0048 repeat-save clause) ride the auto-damage context to the player
// save-result seam. Byte-inert nulls for every other row.
function comboTrapArmsFrom(autoDamage) {
  return {
    saveConditions: autoDamage.saveConditions || null,
    soulTomeTrap: autoDamage.soulTomeTrap || null,
    repeatSave: autoDamage.repeatSave || null,
    // MA-0367: Infernal Wound arm rides the combo auto-damage to the
    // save-result fail seam. Byte-inert null elsewhere.
    infernalWound: autoDamage.infernalWound || null,
    // MA-0501: staged petrify ladder arm (Cockatrice) rides the combo
    // auto-damage to the save-fail seams. Byte-inert null elsewhere.
    stagedPetrify: autoDamage.stagedPetrify || null,
  };
}

function rechargeRefusalOnSpent({ action, spellInfo, monsterName, campaignName, setPopupHtml }) {
  const gate = spellInfo ? null : monsterRechargeGate(action, getRuntimeValue(monsterName, MONSTER_RECHARGE_KEY));
  if (gate && !gate.available) {
    setPopupHtml(buildRechargeRefusalPopup({ monsterName, actionName: action.name, threshold: gate.threshold }));
    addEntry(campaignName, buildRechargeRefusalLog({ monsterName, actionName: action.name, rechargeKey: gate.key, threshold: gate.threshold }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging recharge refusal:', e); });
    return { refused: true, gate: null };
  }
  return { refused: false, gate };
}

// MA-0031: post-gate save resolution. Non-recharge/non-cone rows fire the
// byte-identical single-target block save synchronously (today's flow).
// A spent-but-passed recharge row awaits its fire-spend first (picker-open
// spend convention, CLA-384); cone/line rows then open the existing AoE area
// picker instead of the single-target prompt.
// Block-save half-on-success is the app-wide dcSuccess convention (MV-20);
// spell rows carry their own authored dc_success. MA-0030: an authored
// per-action dc_success (e.g. Chilling Gaze "Success: no damage") overrides
// the 'half' default — every row without one stays byte-identical.
function resolveBlockSaveDcSuccess(spellInfo, action) {
  if (spellInfo) return spellInfo.dcSuccess || null;
  // MA-1071 twin: DC0 decoy arms no half-on-success default (MA-0551 >0 convention).
  return Number(action?.save_dc) > 0 ? (action.dc_success ?? 'half') : null;
}

// MA-0068: authored staged sleep row (Adult/Ancient Brass Dragon Sleep
// Breath) — failed saves stage the sleep inside the picker (sleepService
// SP-107 shape: Incapacitated → turn-END repeat save → Unconscious). OWNER
// DURATION LAW (AGENTS.md restated 2026-11-29 — 1 round = 6 seconds): the
// disk authors unconscious_minutes:10 (Adult+Ancient rows only — the
// wyrmling/young 1-minute rows carry NO staged_sleep, so the spell-face
// default never reaches this producer) and this transport NEVER counts rounds
// here. Canonical combat-duration verdict { until: 'combat', unconsciousMinutes }
// mirrors the stagedParalysisForAction twin below — the authored minutes ride
// VERBATIM as display copy + the marker byte (the lenient `|| 10` default
// stays deleted: no-fallbacks law — a missing/invalid unconscious_minutes
// byte rides as NaN and the SaveAttackAoeModal consumer throws LOUD rather
// than inventing a clock). Downstream honors the transport: sleepService
// escalateSleepTe arms the FINITE count (10 authored minutes × 10 = 100
// rounds at 1 round = 6 seconds) carrying the until:'combat' sweep marker
// (expirationQueue.js:7-22; maturity OR sweep, whichever hits first) and
// wakeSleepOnDamage stays the real ender either way. Byte-inert flag default.
function sleepStagingForAction(spellInfo, action) {
  if (spellInfo || !action?.staged_sleep) return null;
  return { until: 'combat', unconsciousMinutes: Number(action.staged_sleep.unconscious_minutes) };
}

// MA-0248: authored staged paralysis row (Ancient Silver Dragon Paralyzing
// Breath) — failed saves stage the ladder inside the picker (MA-0068 staged
// shape: Incapacitated → turn-END repeat save → Paralyzed, repeating each
// turn until a repeat save succeeds). OWNER DURATION LAW (AGENTS.md restated
// 2026-11-29 — 1 round = 6 seconds): the disk authors paralyzed_minutes:1 and
// this transport NEVER counts rounds here. Canonical combat-duration verdict
// { until: 'combat', paralyzedMinutes } mirrors the sleepStagingForAction
// twin above — the authored minutes ride VERBATIM as display copy + the
// marker byte (the lenient `|| 1` default is DELETED: no-fallbacks law — A15/
// B5-13, the B6-8 #3 family — a missing/invalid paralyzed_minutes byte rides
// as NaN and the SaveAttackAoeModal consumer's stagedAuthoredMinutes throws
// LOUD rather than inventing a clock; the `|| 1` silently laundered the
// corrupt face into the book-true 1, defeating that refusal — paralyzing-
// BreathService's contract is "a producer that loses the transport bytes
// mid-flight still throws LOUD"). Book-true disk rows (paralyzed_minutes: 1)
// are byte-identical. The ladder matures only at initiative seams (turn-END
// repeat saves); downstream, SaveAttackAoeModal reads paralyzedMinutes/until
// for its transport + display copy and paralyzingBreathService arms the FINITE
// count (authored minutes × 10 = 10 rounds) carrying the until:'combat' sweep
// marker (expirationQueue.js:7-22 — maturity OR sweep, whichever hits first;
// `rounds: Infinity` RETIRED). This producer never manufactures a clock.
// NOT sleep staging — paralysis never wakes on
// damage, so it rides its own paralyzing_staged te (paralyzingBreathService,
// MA-0102 sibling shape). Byte-inert flag default.
// eslint-disable-next-line react-refresh/only-export-components
export function stagedParalysisForAction(spellInfo, action) {
  if (spellInfo || !action?.staged_paralysis) return null;
  return { until: 'combat', paralyzedMinutes: Number(action.staged_paralysis.paralyzed_minutes) };
}

// MA-0079: authored push clause (Adult Bronze Dragon Repulsion Breath —
// "pushed up to 60 feet straight away"). Feet parsed for the picker's failed-
// save push marker te (MA-0073 parse shape); null for every clauseless row —
// byte-inert. Spell rows never carry the monster push clause.
function pushFeetForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parsePushFeetClause(action?.save_effect)?.feet ?? null;
}

// MA-0087: authored failed-save "slowed" rider clause (Adult Copper Dragon
// Slowing Breath). Parsed once and forwarded to the cone picker as an
// optional te-grant seam (byte-inert null for clauseless rows). 'slowed' is
// not a registered condition, so each clause maps to an existing registered te.
function slowedClausesForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parseSlowedClauses(action?.save_effect);
}

// MA-0102: authored failed-save weakening clause (Adult Gold Dragon Weakening
// Breath). Parsed once and forwarded to the cone picker as an optional
// te-grant seam (byte-inert null for clauseless rows, MA-0087 shape): the
// picker grants the registered weakening_breath te on failed saves, excludes
// creatures already weakened by this dragon, and the turn-END seam repeats
// the save at Disadvantage until success or the 1-minute auto-success clock.
function weakeningBreathForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parseWeakeningBreathClause(action?.save_effect);
}

// MA-0115: authored failed-save AC-penalty clause (Adult Green Dragon
// Noxious Miasma — "the target takes a −2 penalty to AC until the end of
// its next turn"). Parsed once and forwarded to the radius picker as an
// optional te-grant seam (byte-inert null for clauseless rows, MA-0087
// shape): the picker grants the registered ac_penalty te on each failed
// save (live consumer: conditionEffects acPenalty → sheet AC fold).
function acPenaltyClauseForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parseAcPenaltyClause(action?.save_effect);
}

// MA-0146: authored failed-save speed-zero clause (Adult White Dragon
// Freezing Burst — "the target's Speed is 0 until the end of the target's
// next turn"). Parsed once and forwarded to the radius picker as an optional
// te+condition grant seam (byte-inert null for clauseless rows, MA-0115
// shape): the picker grants speed_zero te + activeCondition on each failed
// save with a rounds:2 expiry clock; live consumer conditionEffects
// speedZero → sheet Speed 0.
function speedZeroClauseForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parseSpeedZeroClause(action?.save_effect);
}

// MA-1530: authored failed-save Speed-reduce-by-N clause (Steam Mephit Steam
// Breath — "the target's Speed decreases by 10 feet until the end of the
// mephit's next turn"). Parsed once and forwarded to the cone picker as an
// optional te-grant seam (byte-inert null for clauseless rows, MA-0146
// shape): the picker grants the registered speed_reduction te (value −N) on
// each failed save with ONE attacker-anchored clock (MA-0995/MA-1147 twin);
// live consumer conditionEffects speed_reduction → "Speed -N" fold.
function speedReduceClauseForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parseSpeedReduceClause(action?.save_effect);
}

// MA-0303: authored both-outcomes clause (Arch-hag Crackling Wave —
// "Failure or Success: The target is cursed ... can't take Reactions until
// the curse ends"). Parsed once and forwarded to the cone picker as an
// optional success-leg grant seam (byte-inert null for every row whose
// "Failure or Success:" tail names no condition/Reactions clause, MA-0087
// shape): the picker grants cursed + no_reactions te on SUCCESSFUL saves
// with one rounds:2 clock; failed saves keep the existing fail legs
// byte-identical.
function bothOutcomesClauseForAction(spellInfo, action) {
  if (spellInfo) return null;
  return parseBothOutcomesClause(action?.save_effect);
}

// MA-0563: AoE picker secondary pool — the MA-0427 transport triple rides the
// cone/radius picker (previously PRIMARY-only, playbook §9). Null triple is
// byte-inert for every single-damage row. When a secondary rides, the picker
// damage label sheds the joined secondary type ("Fire/Necrotic" → "Fire") so
// each pool logs its own type; a shared-type row keeps the full label.
function pickerSecondaryFields(action) {
  const transport = buildSecondaryDamageTransport(action);
  return {
    secondaryFormula: transport.autoDamageSecondaryFormula,
    secondaryType: transport.autoDamageSecondaryDamageType,
  };
}

function pickerPrimaryDamageType(action, getDamageTypesForAction, secondaryType) {
  const types = getDamageTypesForAction(action);
  if (!secondaryType) return formatDamageTypes(types);
  const primaryOnly = types.filter(t => t !== secondaryType);
  return formatDamageTypes(primaryOnly.length > 0 ? primaryOnly : types);
}

// MA-1436: a chosen variant's dc_success overrides the row default (the
// row-level field describes neither song once the chooser owns the legs).
// Hoisted to keep executeBlockSaveRoll under the §45 complexity ceiling.
function blockSaveDcSuccess(spellInfo, action, saveVariant) {
  return saveVariant?.dc_success || resolveBlockSaveDcSuccess(spellInfo, action);
}

// MA-0348: row save_effect until-clause wins; else the damageless spell leg's
// honest concentration note. MA-1436: a chosen variant's duration_note wins
// over the row (variant owns the legs). Hoisted for the §45 ceiling.
function blockSaveConditionDurationNote(action, spellInfo, saveVariant) {
  return saveVariant?.duration_note || extractConditionDurationNote(action?.save_effect) || spellInfo?.conditionDurationNote || null;
}

function executeBlockSaveRoll({ action, spellInfo, saveDamageFormula, saveConditions, monsterName, campaignName, target, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite, usesGate, setPopupHtml, animalSpiritVariant = null, animalSpiritFortifyHp = null, saveVariant = null }) {
  const recharge = rechargeRefusalOnSpent({ action, spellInfo, monsterName, campaignName, setPopupHtml });
  if (recharge.refused) return;
  const spellName = spellInfo?.spellName || null;
  const saveType = spellInfo?.saveType || action.save_type;
  const dcSuccess = blockSaveDcSuccess(spellInfo, action, saveVariant);
  const aoe = breathAoeShape(action, spellInfo);
  // MA-0049: safety gate — a single-target block save with no armed target
  // refuses (popup + `<action>_refused (no target)`) instead of degrading
  // into a self-target save against the monster itself. AoE rows keep the
  // area picker — the picker IS their target selection.
  if (aoe == null && !target?.name) {
    const refusedName = spellName || action.name;
    setPopupHtml(buildNoTargetRefusalPopup({ monsterName, actionName: refusedName }));
    addEntry(campaignName, buildNoTargetRefusalLog({ monsterName, actionName: refusedName }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging no-target refusal:', e); });
    return;
  }
  const fire = () => {
    const saveMod = getSaveModifierForSaveType(saveType, target, characters, creatures);
    rollSavingThrow(saveAbilityAbbr(saveType), saveMod, buildAbilitySaveRollContext({
      monsterName, target, spellName, action, saveType, dcSuccess, saveDamageFormula, saveConditions, usesGate, prerequisite, getDamageTypesForAction, spellDamageType: spellInfo?.damageType, animalSpiritVariant, animalSpiritFortifyHp,
      conditionDurationNote: blockSaveConditionDurationNote(action, spellInfo, saveVariant), characters, saveVariant,
    }));
  };
  const sleepStaging = sleepStagingForAction(spellInfo, action);
  const stagedParalysis = stagedParalysisForAction(spellInfo, action);
  // MA-0079: authored push clause (Repulsion Breath "pushed up to 60 feet")
  // rides the picker as an instant marker te on failed saves (MA-0073 parse
  // shape). Null for every row without the clause — byte-inert.
  const pushFeet = pushFeetForAction(spellInfo, action);
  const slowedClauses = slowedClausesForAction(spellInfo, action);
  const weakeningBreath = weakeningBreathForAction(spellInfo, action);
  const acPenaltyClause = acPenaltyClauseForAction(spellInfo, action);
  const speedZeroClause = speedZeroClauseForAction(spellInfo, action);
  const speedReduceClause = speedReduceClauseForAction(spellInfo, action);
  const bothOutcomesClause = bothOutcomesClauseForAction(spellInfo, action);
  if (aoe == null && !recharge.gate) { fire(); return; }
  (async () => {
    if (recharge.gate) await spendMonsterRecharge({ monsterName, action, campaignName });
    if (aoe != null) {
      // MA-0633: the picker IS target selection — SaveAttackAoeModal resolves
      // inline and never reaches the MA-0020 applySaveOutcome spend — so an
      // authored N/Day ability count spends at picker-open, mirroring the
      // MA-0031 recharge picker-open spend above. Exhausted clicks are already
      // refused upstream in resolveAbilityUsesGate (fetid_cloud_refused class
      // refusals); spendMonsterAbilityUse's double-spend guard stays loud.
      if (usesGate) await spendMonsterAbilityUse({ monsterName, use: { useKey: usesGate.useKey, maxUses: usesGate.maxUses, actionName: action.name }, campaignName });
      const secondary = pickerSecondaryFields(action);
      if (aoe.shape === 'Cube') {
        // MA-0875: honest advisory each time a Cube row opens the picker —
        // darkness/difficult-terrain/concentration/repeat-save are §70
        // zero-consumer residuals, recorded GM-enforced (MA-0673
        // eye_ray_advisory precedent).
        addEntry(campaignName, {
          type: 'automation',
          automationType: 'cube_area_advisory',
          characterName: monsterName,
          abilityName: action.name,
          description: `${monsterName} conjures a ${aoe.feet}-foot Cube — modeled as a ${aoe.feet}-foot radius picker; the point origin is GM-placed within ${rangeToFeet(action?.range) ?? aoe.feet} ft. Darkness, Difficult Terrain, 1-minute Concentration duration and the turn-start/first-entry repeat save are GM-enforced.`,
          timestamp: Date.now(),
        }).catch((e) => { console.error('[MonsterCardModal] Error logging Cube area advisory:', e); });
      }
      setConePicker({ action, saveDamageFormula, saveConditions, saveType, dcSuccess, coneFt: aoe.feet, rangeGateFt: aoe.rangeGateFt, title: `${aoe.feet}-ft ${aoe.shape}${aoe.shapeNote ? ` — ${aoe.shapeNote}` : ''} (GM positions tokens; selection advisory)`, damageType: pickerPrimaryDamageType(action, getDamageTypesForAction, secondary.secondaryType), secondaryFormula: secondary.secondaryFormula, secondaryType: secondary.secondaryType, zoneTe: zoneTeForAction(action), sleepStaging, stagedParalysis, pushFeet, slowedClauses, weakeningBreath, acPenaltyClause, speedZeroClause, speedReduceClause, bothOutcomesClause, tempHpGrant: parseTempHpGrantClause(action?.save_effect), conditionDurationNote: blockSaveConditionDurationNote(action, spellInfo, saveVariant), stagedPetrify: parseStagedPetrifyClause(action), saveVariant });
      return;
    }
    fire();
  })().catch((e) => { console.error('[MonsterCardModal] Error resolving recharge/cone save leg:', e); });
}

// MA-0374/MA-0383: Eye Rays picker — RAW "roll 1d10 (Beholder) / 1d4
// (Beholder Zombie); reroll if already used that ray this turn" — the picker
// die is len(rays), monster-agnostic. The old rows were save-only shells
// ("Varies (WIS, CON, STR, DEX)" + multi-dice, playbook §6 VAR family): no
// ray ever resolved. rays[] (monsters.json) carries one single-ability save
// leg per ray; this picker rolls the die, rerolling any ray already fired
// this round (round-stamped runtime key eyeRaysUsed — self-resets, no
// initiative clear-list latch needed §5 monster-latch rule), names the ray
// in popup + picker roll log, honors the Gargantuan/Construct/Undead
// auto-success clauses, then routes THAT ray's own save through the existing
// block-save seam (half-damage/condition/threshold legs intact).
const EYE_RAYS_USED_KEY = 'eyeRaysUsed';

// Round-stamped used-ray reader + fire-prep helpers (kept out of
// resolveEyeRayFire so it stays under the complexity ceiling).
function eyeRaysFireRound(cs) {
  return Number(cs?.round ?? 1);
}

function eyeRaysUsedKeys(monsterName, round) {
  const stored = getRuntimeValue(monsterName, EYE_RAYS_USED_KEY) || {};
  return Number(stored.round) === round && Array.isArray(stored.rays) ? [...stored.rays] : [];
}

function rayPickerTargetName(target) {
  return target?.name || 'each creature in the area';
}

function resolveEyeRayAutoReason({ target, ray, cs }) {
  if (!target?.name) return null;
  return eyeRayAutoSuccessReason(ray, (cs?.creatures || []).find(c => c.name === target.name));
}

async function resolveEyeRayFire({ action, monsterName, campaignName, target, characters, creatures, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite, usesGate, setPopupHtml }) {
  const rays = parseEyeRays(action);
  if (!rays) return;
  // MA-0673: AoE rays (Elemental Cataclysm) open the breath picker — the
  // picker IS their target selection, so no pre-clicked target is required.
  // Single-target rays (Beholder / Beholder Zombie) keep the MA-0049 refusal
  // guard byte-identical (no ray.aoe → mayOpenPicker false).
  if (!target?.name && !rays.some(r => r.aoe === true)) {
    setPopupHtml(buildNoTargetRefusalPopup({ monsterName, actionName: action.name }));
    addEntry(campaignName, buildNoTargetRefusalLog({ monsterName, actionName: action.name }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging Eye Rays no-target refusal:', e); });
    return;
  }
  const cs = await getCombatContext(campaignName);
  const round = eyeRaysFireRound(cs);
  const usedKeys = eyeRaysUsedKeys(monsterName, round);
  const { ray, roll, rerolls } = pickEyeRay({ rays, usedKeys, rollDie: () => Math.floor(Math.random() * rays.length) + 1 });
  if (!ray) {
    console.error(`[MonsterCardModal] Eye Rays picker on ${monsterName} could not resolve a fresh ray after 100 rolls — refusing.`);
    return;
  }
  const targetName = rayPickerTargetName(target);
  // Latch stamp awaited BEFORE the save leg (playbook §5 runtime writes).
  await setRuntimeValue(monsterName, EYE_RAYS_USED_KEY, { round, rays: [...usedKeys, ray.key] }, campaignName);
  addEntry(campaignName, buildEyeRayPickerRollLog({ monsterName, ray, roll, rerolls, targetName, die: rays.length }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging Eye Rays picker roll:', e); });
  const autoReason = resolveEyeRayAutoReason({ target, ray, cs });
  const pickerDc = action.save_dc;
  const chooserEvents = ray.aoe === true ? rays : undefined;
  setPopupHtml(buildEyeRayPickerPopup({ monsterName, ray, roll, rerolls, targetName, die: rays.length, dc: pickerDc, events: chooserEvents }));
  if (autoReason) {
    addEntry(campaignName, buildEyeRayAutoSuccessLog({ monsterName, ray, targetName, reason: autoReason }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging Eye Rays auto-success:', e); });
    return;
  }
  addEntry(campaignName, buildEyeRayAbilityUseLog({ monsterName, ray, targetName, dc: pickerDc }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging Eye Rays ability_use:', e); });
  // MA-0673: one seam for both ray kinds — AoE rays carry spellInfo null so
  // breathAoeShape parses the event's shape → the area picker opens (target
  // selection + both damage pools + save_effect riders); single-target rays
  // keep their spellInfo damage-type leg byte-identical (Beholder).
  executeBlockSaveRoll({
    action: buildEyeRayAction(action, ray),
    spellInfo: eyeRaySaveSpellInfo(ray),
    saveDamageFormula: ray.damage_dice || null,
    saveConditions: ray.conditions || [],
    monsterName, campaignName, target, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite, usesGate, setPopupHtml,
  });
  if (ray.aoe === true && ray.advisory) {
    addEntry(campaignName, buildEyeRayAdvisoryLog({ monsterName, ray, actionName: action.name }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging Eye Rays AoE advisory:', e); });
  }
}

// MA-0275: Animal Spirit chooser seam — confirm applies an advisory 120 ft
// range gate (isWithinRange, lenient gridless §7: refusal popup + log, zero
// roll) then runs the block-save seam with the chosen variant threaded onto
// the save context; decline (variant null) logs the core-only resolution.
async function resolveAnimalSpiritSelection({ chooser, variant, monsterName, campaignName, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, setPopupHtml, setChooser }) {
  setChooser(null);
  if (!chooser) return;
  const target = chooser.target;
  if (variant && chooser.rangeFt != null && target?.name) {
    const inRange = await isWithinRange(monsterName, target.name, chooser.rangeFt);
    if (!inRange) {
      setPopupHtml(`<strong>${monsterName}</strong> — Animal Spirit requires a creature it can see within ${chooser.rangeFt} feet. Target <strong>${target.name}</strong> is out of range — no save was rolled.`);
      addEntry(campaignName, {
        type: 'automation blocked',
        characterName: monsterName,
        abilityName: 'Animal Spirit',
        description: `${monsterName}'s Animal Spirit refused — ${target.name} is not within ${chooser.rangeFt} feet. No save rolled, no effect applied.`,
        timestamp: Date.now(),
      }).catch((e) => { console.error('[MonsterCardModal] Error logging animal spirit range refusal:', e); });
      return;
    }
  }
  if (!variant) {
    addEntry(campaignName, {
      type: 'automation',
      automationType: 'animal_spirit_variant_declined',
      characterName: monsterName,
      abilityName: 'Animal Spirit',
      description: `${monsterName} casts Animal Spirit with no variant form selected — save resolves core damage only; no Fortify/Marked as Prey/Pesky Swarm effect applied.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[MonsterCardModal] Error logging animal spirit decline:', e); });
  }
  executeBlockSaveRoll({ action: chooser.action, spellInfo: chooser.spellInfo, saveDamageFormula: chooser.saveDamageFormula, saveConditions: chooser.saveConditions, monsterName, campaignName, target, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite: chooser.prerequisite, usesGate: chooser.usesGate, setPopupHtml, animalSpiritVariant: variant?.key ?? null, animalSpiritFortifyHp: variant?.tempHp ?? null });
}

// MA-1436: chooser arm for handleSaveRoll (hoisted for the §45 statement
// ceiling) — returns true when the press is consumed by the chooser or the
// recharge pre-check, so the chip press never dangles an open chooser and
// never prompts a save before the variant is chosen (the recharge refusal
// here is the ONLY log — executeBlockSaveRoll re-checks silently downstream).
// MA-0268 stage-field bundle (hoisted for the §45 statement ceiling) — the
// staged roar swaps all three legs together; byte-identical passthrough when
// resolveRoarStageAction is null.
function resolveStageSaveFields({ action, usesGate, saveDamageFormula, saveConditions }) {
  const roarAction = resolveRoarStageAction({ action, usesGate });
  const stageAction = roarAction || action;
  return {
    stageAction,
    stageFormula: roarAction ? extractDamageDiceFromDescription(stageAction.description, stageAction.damage_dice_primary) : saveDamageFormula,
    stageConditions: roarAction ? extractConditionsFromSaveEffect(stageAction.save_effect) : saveConditions,
  };
}

// MA-1868: once-per-turn cooldown gate for REGULAR monster action rows
// (Cthulhu "Psychic Shatter") — rides the MA-0073 latch vocabulary: consults
// `monsterLegendaryActionCooldowns` keyed by the row slug BEFORE any roll
// (refusal popup + `<slug>_refused (once per turn)` log, zero save/damage/
// condition) and stamps the slug once the press passes every gate. Clears at
// the monster's own turn-start via the existing regainLegendaryUses seam.
// Byte-inert on rows without the structured `once_per_turn: true` field.
function oncePerTurnActionGate({ action, monsterName, campaignName, setPopupHtml }) {
  const refusal = regularActionCooldownRefusal({ action, monsterName });
  if (refusal) {
    setPopupHtml(refusal.popupHtml);
    addEntry(campaignName, refusal.refusalLog)
      .catch((e) => { console.error('[MonsterCardModal] Error logging once-per-turn refusal:', e); });
    return true;
  }
  stampRegularActionCooldown({ action, monsterName, campaignName })
    .catch((e) => { console.error('[MonsterCardModal] Error stamping once-per-turn cooldown:', e); });
  return false;
}

// MA-0275 chooser arm hoisted alongside the MA-1436 twin (§45 ceiling) —
// byte-identical behavior, consumed-press return.
function tryOpenAnimalSpiritChooser({ stageAction, spellInfo, stageFormula, stageConditions, prerequisite, usesGate, target, setAnimalSpiritChooser }) {
  const spiritVariants = parseAnimalSpiritVariants(stageAction);
  if (!spiritVariants) return false;
  setAnimalSpiritChooser({ action: stageAction, spellInfo, saveDamageFormula: stageFormula, saveConditions: stageConditions, prerequisite, usesGate, target, ...spiritVariants });
  return true;
}

function tryOpenVariantChoosers(args) {
  return tryOpenAnimalSpiritChooser(args) || tryOpenSaveVariantChooser(args);
}

function tryOpenSaveVariantChooser({ stageAction, spellInfo, stageFormula, stageConditions, prerequisite, usesGate, target, monsterName, campaignName, setPopupHtml, setSaveVariantChooser }) {
  const variantChooser = parseSaveVariantChooser(stageAction);
  if (!variantChooser) return false;
  if (rechargeRefusalOnSpent({ action: stageAction, spellInfo, monsterName, campaignName, setPopupHtml }).refused) return true;
  setSaveVariantChooser({ action: stageAction, spellInfo, saveDamageFormula: stageFormula, saveConditions: stageConditions, prerequisite, usesGate, target, ...variantChooser });
  return true;
}

// MA-1436: generic choose-one save-variant chooser seam (Satyr Revelmaster
// Fey Melody). Skip = advisory decline log with ZERO save, ZERO grant, ZERO
// recharge spend (the core rule never rolls without an effect). A pick logs
// the choice, then runs the block-save seam with the variant's OWN damage /
// conditions / dc_success / duration_note threaded (Charming = zero damage +
// charmed/incapacitated; Frightening = 2d6+3 Psychic half-on-save +
// frightened) — the row-level fields never reach the picker for these rows.
async function resolveSaveVariantSelection({ chooser, variant, monsterName, campaignName, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, setPopupHtml, setChooser }) {
  setChooser(null);
  if (!chooser) return;
  if (!variant) {
    addEntry(campaignName, {
      type: 'automation',
      automationType: 'save_variant_declined',
      characterName: monsterName,
      abilityName: chooser.action.name,
      description: `${monsterName} uses ${chooser.action.name} with no variant chosen — no save was rolled and no effect applied.`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[MonsterCardModal] Error logging save variant decline:', e); });
    return;
  }
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'save_variant_selected',
    characterName: monsterName,
    abilityName: chooser.action.name,
    description: `${monsterName}'s ${chooser.action.name} — ${variant.label} variant chosen.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging save variant selection:', e); });
  executeBlockSaveRoll({ action: chooser.action, spellInfo: chooser.spellInfo, saveDamageFormula: variant.damage_dice ?? null, saveConditions: variant.conditions, monsterName, campaignName, target: chooser.target, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite: chooser.prerequisite, usesGate: chooser.usesGate, setPopupHtml, saveVariant: variant });
}

function getDamageTypeChoices(action) {
  return action?.damage_type_choices?.length > 0 ? action.damage_type_choices : undefined;
}

// MA-0021: legendary-row numeric mechanic resolved after a use is spent —
// routes to the same handlers the numeric chips already use (MA-0014 intact).
// MA-0022: a non-numeric row that names another action via `delegates_to`
// resolves using THAT row's attack_bonus/damage through the identical attack
// seam (Lash → Tentacle +9 / 2d6+5), logs "Lash (Tentacle attack)").
// MA-1853 inherit-BEFORE-collapse precedent, save-branch twin (MA-1881
// Demogorgon legendary Gaze → parent Gaze): the delegate's chooser fields
// are copied onto the child BEFORE the first-clause/inline-save shortcut,
// so a master carrying a live variants[] chooser travels with it (below).
// eslint-disable-next-line react-refresh/only-export-components
export function legendaryDelegateChooserAction(action, { monster, parseSaveVariantChooser }) {
  if (!action?.delegates_to) return action;
  const delegate = legendaryDelegateAction(monster, action);
  if (!delegate) return action;
  // Child authors its OWN chooser → self-resolves byte-identical (never
  // overwritten by the master's arms).
  if (parseSaveVariantChooser(action)) return action;
  // MA-1881: inherit-when-empty must NOT drop the master's chooser. When
  // the delegate master arms parseSaveVariantChooser and the child authors
  // no chooser of its own, the master's variants/save fields ride the
  // child so handleSaveRoll's shared chooser seam (tryOpenVariantChoosers)
  // opens the SAME chip-arm + roll-d6 picker on the legendary panel as on
  // the parent row — never a first-clause collapse with zero choice and
  // zero d6. Child keeps its own name (spend log + chooser header stay
  // honest); byte-inert passthrough when the master has no chooser.
  if (delegate.variants) {
    return { ...action, variants: delegate.variants, save_dc: delegate.save_dc, save_type: delegate.save_type, range: delegate.range };
  }
  return delegate;
}

function legendaryRowHasNumericMechanic(action) {
  // MA-1071 twin: a DC0 decoy is not a numeric mechanic (MA-0551 >0 convention).
  if (action.attack_bonus != null || Number(action.save_dc) > 0) return true;
  const formula = extractDamageDiceFromDescription(action.description, action.damage_dice_primary);
  return !!(formula && canRollExpression(formula));
}

// B4-5 (owner ruling 2026-12-20 — "extend the stamp (the Wave 19 'any creature'
// intent)"): the cast-event source extended to the monster-card ADVISORY cast
// seams (this file owns two: the handleSpellCast CLA-325 utility face + the
// legendary advisory row). Same campaign-level lastSpellCast record as the
// central PC seam (#789, execution/index.js) and the monster utility lane
// (monsterUtilitySpellCast.js) — the gate legs (reactionDamageHandler.js
// readFreshSpellCastCaster + spellCastTriggerCandidates) are
// creature-kind-agnostic, so a monster caster satisfies the same legs a PC
// stamp does. IDENTICAL shape: round from the SYNC cached board
// (getCombatSummary — never the async fetcher; a cold cache degrades to round
// 1, the documented round-1 aliasing residual). PROCEEDING face only at every
// call site (#789's "a blocked cast is not a cast"): the uses-gate/attack-
// plan/save-leg refusals and the spend failures above each return before the
// stamps. Key literal MIRRORED per the blessHandler.js B4-6 circular-import
// precedent; 'lastSpellCast' is registered in CAMPAIGN_KEYS so the SSE echo
// adopts campaign-level on every mounted tab.
const LAST_SPELL_CAST_KEY = 'lastSpellCast';

function stampMonsterSpellCastEvent({ monsterName, spellName, campaignName }) {
  setRuntimeValue('campaign', LAST_SPELL_CAST_KEY, {
    casterName: monsterName,
    spellName,
    round: getCombatSummary(campaignName)?.round ?? 1,
    timestamp: Date.now(),
  }, campaignName);
}

function resolveLegendaryRowMechanic(action, { monsterName, handledActionName, handleAttack, handleSaveRoll, handleDamage, setPopupHtml, campaignName }) {
  if (action.attack_bonus != null) handleAttack(handledActionName ?? action.name, action.attack_bonus, action);
  // MA-1071 twin: DC0 decoy never routes the save leg (MA-0551 >0 convention).
  else if (Number(action.save_dc) > 0) handleSaveRoll(action, extractDamageDiceFromDescription(action.description, action.damage_dice_primary), extractConditionsFromSaveEffect(action.save_effect));
  else if (action.advisory) {
    // MA-0058: advisory row (Cloaked Flight self-Invisibility + movement) —
    // spend already logged by expendLegendaryUse; land the adjudication
    // record instead of a console dead-end (MA-0024/CLA-325 model).
    setPopupHtml(buildLegendaryAdvisoryPopup({ monsterName, action }));
    addEntry(campaignName, buildLegendaryAdvisoryLog({ monsterName, action }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging legendary advisory row:', e); });
    // B4-5: the legendary spend already happened upstream (expendLegendaryUse
    // in resolveLegendaryRow — this branch is the proceeding face; the
    // spend/refusal returns never reach it). CAST FACE ONLY: MA-0270/0271
    // advisory_message rows record their own effect copy — no cast claim, no
    // spell name to record — so they stamp NOTHING.
    if (!action.advisory_message) {
      stampMonsterSpellCastEvent({ monsterName, spellName: String(action.advisory).replace(/_/g, ' '), campaignName });
    }
  }
  else if (isMonsterSelfBuffRow(action)) {
    // MA-0694: legendary self-buff child (Empyrean Bolster) — the shared
    // legendary gate already spent the use above (expendLegendaryUse);
    // resolveMonsterSelfBuffRow arms te `bolstered` + `bolster_advantage`
    // (+ self THP replace-if-larger via tempHpService) with ONE merged
    // clock and logs grants. The row authors NO uses/maxUses (§165), so
    // its internal monsterSpellUses gate is null — zero double-spend.
    resolveMonsterSelfBuffRow({ action, monsterName, campaignName, setPopupHtml, storedUses: {} })
      .catch((e) => { console.error(`[MonsterCardModal] legendary self-buff row "${action.name}" failed:`, e); });
  }
  else {
    const formula = extractDamageDiceFromDescription(action.description, action.damage_dice_primary);
    if (formula && canRollExpression(formula)) handleDamage(handledActionName ?? action.name, formula, action.damage_type_primary ? formatDamageTypes([action.damage_type_primary]) : '', action);
    else console.error(`[MonsterCardModal] legendary action "${action.name}" delegates_to "${action.delegates_to}" — no resolvable mechanic on "${monsterName}"`);
  }
}

// MA-0021: legendary-row gated click — expend 1 use (round+turn latch, refusal
// popup + legendary_use_refused zero-spend log), then resolve the row's own
// mechanic (numeric chips roll as today, MA-0014 gate intact). MA-0022: rows
// with no own numbers delegate to the named row before spending.
// MA-0023: Psychic Drain — any-ally prerequisite gate BEFORE the spend
// (≥1 creature Charmed/Grappled by the aboleth, provenance per MA-0019,
// tentacle grapples per MA-0018); met → spend, delegated Consume Memories
// save resolves via the existing MA-0019-armed-target seam untouched, then
// self_heal 1d10 rolls through the canonical applyHealingToTarget helper
// (MA-0016 choke point — 'no_healing' te refused there with healing_blocked).
// MA-0694: legendary self-buff child already-active gate — Bolster twice
// refused BEFORE any spend (RAW "can't take this action again until the
// start of its next turn" rides the te presence + the per-action cooldown
// latch): refusal popup + `bolster_refused` / already_bolstered token log,
// zero legendary use burned, zero THP, zero te re-stamp.
async function legendarySelfBuffActiveRefusal({ action, monsterName, campaignName, setPopupHtml }) {
  if (!isMonsterSelfBuffRow(action)) return false;
  const effectKey = action.automation.effect;
  if (!getActiveTargetEffect(campaignName, monsterName, effectKey)) return false;
  setPopupHtml(buildAlreadyEnlargedRefusalPopup({ monsterName, action, effectKey }));
  await addEntry(campaignName, buildAlreadyEnlargedRefusalLog({ monsterName, action, effectKey }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging legendary already-buffed refusal:', e); });
  return true;
}

// MA-1847: pre-spend prerequisite refusals, split out of resolveLegendaryRow
// to hold the §45 complexity ceiling (MA-0501 sibling-helper pattern).
// (a) MA-0023 any-ally roster-scan gate — Psychic Drain byte-shape moves here
// UNCHANGED. (b) MA-0019 armed-target gate: rows whose target_prerequisite is
// NOT the any-ally form (Apep Devour — "one Grappled creature") evaluate the
// MA-0019 gate BEFORE the spend — refuse with popup + `<slug>_refused` log,
// ZERO legendary spend, no save, no roll ("Costs 2 Actions" advisory floor:
// the refusal never burns even 1). The downstream handleSaveRoll gate at
// :2273 stays byte-identical for the satisfied press. Rows without
// target_prerequisite return false untouched.
async function legendaryAllyGateRefusal({ allyPrerequisite, monsterName, actionName, campaignName, setPopupHtml }) {
  const gateCs = await getCombatContext(campaignName);
  const sat = legendaryAllyPrerequisiteSatisfied({ prerequisite: allyPrerequisite, creatures: gateCs?.creatures || [], monsterName, getRuntimeValue });
  if (sat.satisfied) return false;
  setPopupHtml(buildLegendaryPrerequisiteRefusalPopup({ monsterName, actionName, prerequisite: allyPrerequisite }));
  addEntry(campaignName, buildLegendaryPrerequisiteRefusalLog({ monsterName, actionName, prerequisite: allyPrerequisite }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging ally-prerequisite refusal:', e); });
  return true;
}

async function legendaryPrerequisiteRefusal({ action, monsterName, campaignName, setPopupHtml, getTarget }) {
  const allyPrerequisite = parseLegendaryAllyPrerequisite(action);
  if (allyPrerequisite) return legendaryAllyGateRefusal({ allyPrerequisite, monsterName, actionName: action.name, campaignName, setPopupHtml });
  if (!action?.target_prerequisite || action.target_prerequisite.any_ally_of_attacker === true) return false;
  const gate = evaluateTargetPrerequisiteGate({ action, target: getTarget ? getTarget() : null, monsterName, campaignName, getRuntimeValue });
  if (gate.satisfied) return false;
  setPopupHtml(gate.popupHtml);
  addEntry(campaignName, gate.refusalLog)
    .catch((e) => { console.error('[MonsterCardModal] Error logging legendary target-prerequisite refusal:', e); });
  return true;
}

// MA-1881: delegate arm hoisted out of resolveLegendaryRow (§45 complexity
// ceiling) — resolves the mechanic row for a non-numeric delegating legendary
// child: chooser-inherited child (parent variants ride the child, child name
// stays), plain MA-0022 master delegate, or null = no-delegate refusal.
function legendaryDelegateMechanic(action, monster) {
  const resolved = legendaryDelegateChooserAction(action, { monster, parseSaveVariantChooser });
  if (resolved === action && !parseSaveVariantChooser(action)) return null;
  const chooserInherited = resolved !== action && Boolean(resolved.variants) && !parseSaveVariantChooser(action);
  return { mechanicAction: resolved, actionName: chooserInherited ? action.name : legendaryDelegateAttackName(action, resolved) };
}

// MA-1883: live spell-delegate lane (inherit-BEFORE-collapse, the MA-1853/
// MA-1881 precedent taken to its lane) — a stamped spell-delegate child
// (Demogorgon "Cast a Spell (Costs 2 Actions)") NEVER reaches the save leg:
// a spell-named press spends the row's RAW legendary cost (cost-parsed by
// expendLegendaryUse, MA-1847/MA-1872 residual closed) then casts through the
// SAME live handleSpellCast lane MA-1879 armed on the master (spells.json
// lookup, the spell's own dc_type + row DC 23, N/Day charge tracking, real
// damage/condition payload). Check-BEFORE-spend (MA-1150): an exhausted
// spell, an unarmed save-lane cast (MA-0049), and a press with no spell
// chosen all refuse honestly with ZERO legendary spend — never again the
// MA-1874 zero-payload CAN-route that rolled a victim save into empty air.
// Returns true when the press is consumed. Hoisted for the §45 complexity
// ceiling (MA-0501 sibling-helper pattern).
async function legendarySpellCastFlow({ action, monsterName, monster, campaignName, setPopupHtml, handleSpellCast, getTarget, spellName }) {
  const spellRow = action.legendarySpellRow;
  if (!spellRow) return false;
  const spellNames = extractSpellNamesFromSpellcasting(spellRow.description);
  if (!spellName || !spellNames.includes(spellName)) {
    setPopupHtml(buildLegendaryRefusalPopup({ monsterName, actionName: action.name, reason: 'no-spell-chosen' }));
    addEntry(campaignName, buildLegendaryRefusalLog({ monsterName, actionName: action.name, reason: 'no-spell-chosen' }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging legendary no-spell refusal:', e); });
    return true;
  }
  const spellGate = spellUsesGate(monsterName, spellRow, spellName);
  if (spellGate.exhausted) {
    await addEntry(campaignName, buildMonsterSpellRefusalEntry({ monsterName, spellName, usesMax: spellGate.usesMax }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging legendary spell refusal:', e); });
    return true;
  }
  const castSpell = await findMonsterSpell(spellName);
  const routesToSave = castSpell ? (spellHasDamage(castSpell) || Boolean(spellDamagelessSaveCondition(castSpell))) : false;
  if (refuseUnarmedMonsterSaveCast({ routesToSave, target: getTarget(), monsterName, spellName, campaignName, setPopupHtml })) return true;
  const result = await expendLegendaryUse({ monsterName, monster, actionName: `${action.name} (${spellName})`, campaignName, action });
  if (!result.spent) {
    setPopupHtml(result.popupHtml);
    return true;
  }
  handleSpellCast(spellRow, spellName)
    .catch((e) => { console.error(`[MonsterCardModal] legendary spell cast "${spellName}" failed:`, e); });
  return true;
}

async function resolveLegendaryRow({ action, monsterName, monster, campaignName, setPopupHtml, handleAttack, handleSaveRoll, handleDamage, handleCheck, handleSpellCast, getTarget, spellName = null }) {
  if (await legendaryPrerequisiteRefusal({ action, monsterName, campaignName, setPopupHtml, getTarget })) return;
  if (await legendarySpellCastFlow({ action, monsterName, monster, campaignName, setPopupHtml, handleSpellCast, getTarget, spellName })) return;
  let mechanicAction = action;
  let actionName = action.name;
  if (!legendaryRowHasNumericMechanic(action) && action.delegates_to) {
    const delegateMechanic = legendaryDelegateMechanic(action, monster);
    if (!delegateMechanic) {
      setPopupHtml(buildLegendaryRefusalPopup({ monsterName, actionName: action.name, reason: 'no-delegate' }));
      addEntry(campaignName, buildLegendaryRefusalLog({ monsterName, actionName: action.name, reason: 'no-delegate' }))
        .catch((e) => { console.error('[MonsterCardModal] Error logging legendary delegate refusal:', e); });
      return;
    }
    mechanicAction = delegateMechanic.mechanicAction;
    actionName = delegateMechanic.actionName;
  }
  // MA-0051: authored ability-check rows (Dracolich "Detect" → Wisdom
  // (Perception)) resolve the stat-block bonus BEFORE the spend — an
  // unresolvable modifier refuses with zero spend. A met gate spends 1
  // (MA-0021 latch intact) then rolls d20+mod through the existing
  // rollSkillCheck seam (same producer as the card's Skills defense chips),
  // which logs the check roll + result and shows the popup.
  const checkBonus = legendaryCheckRow(action) ? legendaryCheckBonus(monster, action) : null;
  if (legendaryCheckRow(action) && checkBonus == null) {
    setPopupHtml(buildLegendaryRefusalPopup({ monsterName, actionName: action.name, reason: 'no-check-bonus' }));
    addEntry(campaignName, buildLegendaryRefusalLog({ monsterName, actionName: action.name, reason: 'no-check-bonus' }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging check-bonus refusal:', e); });
    return;
  }
  if (await legendarySelfBuffActiveRefusal({ action, monsterName, campaignName, setPopupHtml })) return;
  const result = await expendLegendaryUse({ monsterName, monster, actionName, campaignName, action });
  if (!result.spent) {
    setPopupHtml(result.popupHtml);
    return;
  }
  if (checkBonus != null) handleCheck(legendaryCheckLabel(action), checkBonus);
  else resolveLegendaryRowMechanic(mechanicAction, { monsterName, handledActionName: actionName, handleAttack, handleSaveRoll, handleDamage, setPopupHtml, campaignName });
  if (action.self_heal) {
    applyLegendarySelfHeal({ monsterName, actionName: action.name, formula: action.self_heal, campaignName })
      .catch((e) => { console.error('[MonsterCardModal] Error applying legendary self-heal:', e); });
  }
}

// eslint-disable-next-line react-refresh/only-export-components
export function extractDamageDiceFromDescription(description, existingDamageDice) {
  if (existingDamageDice) return existingDamageDice;
  if (!description) return null;
  const hitMatch = description.match(/(?:Hit|Failure|Success):\s*\d+\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)/i);
  return hitMatch ? hitMatch[1].replace(/\s+/g, ' ').trim() : null;
}

function psychicStrikePreconditionFailed(name, target, allTargetEffects) {
  if (name !== 'Psychic Strike') return false;
  if (!target) {
    alert('Psychic Strike requires a target to be selected.');
    return true;
  }
  const hexEffect = allTargetEffects.find(te => te.target === target.name && te.effect === 'hex_ability_check_disadvantage');
  if (!hexEffect) {
    alert('Psychic Strike can only be used on a creature under the warlock\'s Hex spell.');
    return true;
  }
  return false;
}

// TA-1116 unarmed-attack law (hoisted — handleAttack sits at the complexity
// ceiling): a normal attack chip pressed with NO armed target used to roll
// real dice, log a dangling `roll attack` row missing targetName/hit, and pop
// a verdict-less panel (isAutoMiss:false). The press now refuses LOUD through
// the MA-0049 no-target popup lane (the same [data-testid=popup-overlay] +
// Done lane the sheet cannotAct gate went through in 1326072e1) with ZERO
// roll, ZERO log rows and ZERO runtime writes. OA presses carry the pinned
// marked-mover target and are unaffected; armed presses are byte-identical.
// Ordered AFTER the Psychic Strike legacy-alert lane so that row's pinned
// alert survives (interaction.test.jsx).
// First-press map-race backstop (2026-11-20 CCC backlog): while the modal's
// active-map fetch is still in flight, this press would measure range/cover
// from the gridless snapshot — refused here SILENTLY (zero roll, zero log,
// zero write) so no plain-NORMAL reading escapes the window even via the
// indirect lanes (spell-attack cast, gated reaction). The attack chip itself
// renders inert while pending, so normal presses never reach this branch.
// Pending-OA presses carry trigger-time spatial truth (OA_TRIGGER_SPATIAL_
// STATE — the marker IS the adjacency proof) and stay trigger-lenient.
function attackPressPreconditionRefused({ actionName, target, monsterName, allTargetEffects, setPopupHtml, mapMeasurePending, isOaPress }) {
  if (psychicStrikePreconditionFailed(actionName, target, allTargetEffects)) return true;
  if (mapMeasurePending && !isOaPress) return true;
  if (!target?.name) {
    setPopupHtml(buildNoTargetRefusalPopup({ monsterName, actionName, rollNoun: 'attack' }));
    return true;
  }
  return false;
}

function computeGrazeSettings(isMeleeAttack, monsterCharacter) {
  if (!isMeleeAttack || !monsterCharacter?.computedStats) return { grazeDamage: false, grazeAbilityMod: 0 };
  const weaponMastery = monsterCharacter.computedStats.automation?.passives?.find(p => p.type === 'weapon_mastery_choice');
  if (weaponMastery?.chosenMastery !== 'Graze') return { grazeDamage: false, grazeAbilityMod: 0 };
  const strAbility = monsterCharacter.computedStats.abilities?.find(a => a.name === 'Strength');
  return { grazeDamage: true, grazeAbilityMod: strAbility?.bonus || 0 };
}

function resolveTargetDefense(target, creatures, primaryDamageType) {
  if (!target) return { targetComputed: null, resistanceNotice: null };
  const targetStats = target.type === 'player'
    ? (creatures || []).find(c => c.name === target.name)
    : null;
  const targetComputed = targetStats?.computedStats || targetStats;
  const resistanceNotice = getResistanceNotice(
    primaryDamageType,
    target.type === 'player' ? (targetComputed?.resistances || []) : (target.resistances || []),
    target.type === 'player' ? (targetComputed?.immunities || []) : (target.immunities || []),
    target.name
  );
  return { targetComputed, resistanceNotice };
}

// CLA-119: Elusive (lv18+ Rogue, both rulesets) — combatSummary player entries are
// feature-less stubs (encounterToInitiative.js:57), so reading targetComputed here
// made hasElusive ALWAYS false and advantage (e.g. Faerie Fire te) was never
// cancelled vs an Elusive defender on this lane. Source the FULL rolled PlayerStats
// (characters[i].computedStats — same rulesFactory.getPlayerStats output the sheet
// lane consumes) via the shared hasElusiveFeature seam, mirroring the sibling
// defender-backed folds applyProtectionFromEvilPenalty / applyDodgePenalty (BA-001)
// in this same buildTargetEffectData chain. Incapacitated exemption reads the
// runtime activeConditions channel (what EffectAdders/conditionSaveService write).
// noAdvantageAgainst is a boolean fold consumed once in combineAttackModes (adv=0)
// — idempotent when the sheet lane already stamped the flag.
// eslint-disable-next-line react-refresh/only-export-components
export function applyElusive(targetEffectData, target, characters, campaignName) {
  if (target?.type !== 'player') return;
  const playerStats = characters?.find(c => c.name === target.name)?.computedStats || null;
  const activeConditions = getRuntimeValue(target.name, 'activeConditions', campaignName) || [];
  const isIncapacitated = activeConditions.some(c => CONDITIONS_THAT_CANNOT_ACT.has(c));
  if (hasElusiveFeature(playerStats) && !isIncapacitated) {
    targetEffectData.noAdvantageAgainst = true;
  }
}

function applyProtectionFromEvilPenalty(targetEffectData, target, campaignName, getAttackerCreature) {
  if (!isProtectionFromEvilAndGoodActive(target?.name, campaignName)) return;
  const attackerCreature = getAttackerCreature();
  if (attackerCreature && isCreatureWarded(resolveCreatureType(attackerCreature), target?.name, campaignName)) {
    targetEffectData.targetDisadvantageCount = (targetEffectData.targetDisadvantageCount || 0) + 1;
  }
}

// BA-001: Dodge is an activeBuff on the PC (useCharActionsBaseActions), not a
// condition or te, so the target-condition fold never saw it and EB monster
// attacks against a dodging PC rolled single-d20 normal mode. Mirror
// applyProtectionFromEvilPenalty (same active-buff-backed seam) and the PC-side
// fold countDodgeDisadvantage (contextBuilder-sync.js:651): attack-roll
// Disadvantage against a dodger is granted identically under 5e and 2024.
// eslint-disable-next-line react-refresh/only-export-components
export function applyDodgePenalty(targetEffectData, target, campaignName) {
  if (target?.type !== 'player') return;
  const targetActiveBuffs = getRuntimeValue(target.name, 'activeBuffs', campaignName) || [];
  if (targetActiveBuffs.some(b => b.effect === 'dodge')) {
    targetEffectData.targetDisadvantageCount = (targetEffectData.targetDisadvantageCount || 0) + 1;
  }
}

// bug-speedy-oa-disadvantage-inert: the 2024 Speedy feat (Agile Movement —
// "Opportunity Attacks have Disadvantage against you") derived, badged and was
// enforced NOWHERE on this lane — the cs row carries no `automation`, so the
// marked mover's passive must be consulted through the characters lane
// (characters[i].computedStats, the applyElusive CLA-119 seam). Sibling
// defender-passive fold of this buildTargetEffectData chain: +1 target-side
// disadvantage count ONLY on a pending-trigger OA press (oaContext) — unlike
// Dodge/Elusive this NEVER touches a normal chip attack (RAW: Speedy bites
// opportunity attacks only). Carries its attribution string so the press
// prints a `Disadv (Agile Movement…)` chip instead of a bare fold.
// eslint-disable-next-line react-refresh/only-export-components
export function applySpeedyOaPenalty(targetEffectData, target, characters, isOpportunityAttack) {
  if (!isOpportunityAttack || target?.type !== 'player') return;
  const playerStats = characters?.find(c => c.name === target.name)?.computedStats || null;
  if (!playerStats || !hasSpeedyOpportunityDisadvantage(playerStats)) return;
  targetEffectData.targetDisadvantageCount = (targetEffectData.targetDisadvantageCount || 0) + 1;
  targetEffectData.speedyOaReason = buildSpeedyOaDisadvantageReason(target.name);
}

function resolveTargetGridPos(mapData, target, attackerPlaced) {
  const targetPlayer = mapData.players?.find(p => p.name === target.name);
  if (targetPlayer) return { gridX: targetPlayer.gridX, gridY: targetPlayer.gridY };
  if (!mapData.placedItems?.length) return null;
  const targetNpc = getNearestPlacedItem(mapData.placedItems, target.name, attackerPlaced ? { gridX: attackerPlaced.gridX, gridY: attackerPlaced.gridY } : null);
  return targetNpc ? { gridX: targetNpc.gridX, gridY: targetNpc.gridY } : null;
}

const RANGE_MODE_HANDLERS = {
  disadvantage: (state, reason) => {
    state.rangeForcedMode = 'disadvantage';
    state.rangeReason = reason;
  },
  miss: (state, reason) => {
    state.isAutoMiss = true;
    state.rangeReason = reason;
  },
};

function computeMapRangeState(mapData, target, monsterName, attackRange) {
  const state = { isAutoMiss: false, rangeReason: null, rangeForcedMode: null };
  if (!mapData || !target) return state;
  const attackerPlaced = (mapData.placedItems || []).find(i => i.name === monsterName) || null;
  const targetPos = resolveTargetGridPos(mapData, target, attackerPlaced);
  if (!attackerPlaced || !targetPos) return state;
  const distanceFt = getDistanceFeet(
    { gridX: attackerPlaced.gridX, gridY: attackerPlaced.gridY },
    targetPos
  );
  const rangeResult = computeRangeEffect(attackRange, distanceFt);
  const handler = RANGE_MODE_HANDLERS[rangeResult.mode];
  if (handler) handler(state, rangeResult.reason);
  return state;
}

// ── Pending-trigger OA press lanes (bug-monster-oa-resolution-auto-missed-by-
// melee-range-gate). Extracted module-level so the card component keeps its
// statement/complexity budget; the marker itself is owned by
// services/combat/pendingOpportunityAttacks.js and armed at the token-move
// trigger seam (opportunityTrigger.js).

/** Trigger-time spatial truth for an OA: an opportunity attack is a MELEE
 *  attack that occurs the INSTANT the target breaks reach — the live marker
 *  IS the adjacency proof (`wasInReach && nowOutside` is the trigger's own
 *  precondition), so the melee-range condition is legitimately satisfied and
 *  no click-time distance may deny it. This is NOT a general range-gate
 *  escape hatch: oaContext is only ever built by the Reactions-area
 *  affordance consuming a live marker (useMonsterPendingOa.js), and every
 *  NORMAL chip press keeps measuring resolution-time positions below. */
const OA_TRIGGER_SPATIAL_STATE = Object.freeze({
  isAutoMiss: false, rangeReason: null, rangeForcedMode: null,
  coverAcBonus: 0, coverLevel: null, coverReason: null,
});

/** OA explicit-target law: the marker pins the roll to the MARKED MOVER
 *  regardless of the card's armed target-select; normal presses resolve via
 *  the card's armed lane untouched. */
function resolvePressTarget(oaContext, getArmedTarget) {
  if (!oaContext) return getArmedTarget();
  const moverRow = (oaContext.sceneCreatures || []).find(c => c && c.name === oaContext.mover);
  return moverRow || { name: oaContext.mover };
}

function resolvePressSpatialState({ oaContext, mapData, target, monsterName, attackRange, characters, campaignName }) {
  if (oaContext) return OA_TRIGGER_SPATIAL_STATE;
  const range = computeMapRangeState(mapData, target, monsterName, attackRange);
  return { ...range, ...computeCoverState(range.isAutoMiss, target, characters, mapData, campaignName) };
}

/** One-charge law: a normal press is a zero-write no-op; a pending-OA press
 *  logs honest trigger provenance ahead of the roll rows and consumes the
 *  marker — charging NOTHING (the trigger already spent the reaction via
 *  opportunityTrigger.js, and the monster card lane carries no economy gate
 *  to self-deny). `consumed` releases the hook's double-press latch on the
 *  refused-by-gate paths (nothing was spent, retry stays honest). */
function consumeOpportunityAttackContext(oaContext, monsterName, campaignName) {
  if (!oaContext) return;
  addEntry(campaignName, buildOaResolutionLog({ defenderName: monsterName, moverName: oaContext.mover }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging opportunity attack resolution:', e); });
  clearPendingOa(campaignName, monsterName);
  oaContext.consumed = true;
}

const NO_COVER = { coverAcBonus: 0, coverLevel: null, coverReason: null };

function computeBulwarkCover(target, characters) {
  for (const player of characters) {
    if (!getRuntimeValue(player.name, 'bulwarkOfForceActive')) continue;
    const bulwarkTargets = getRuntimeValue(player.name, 'bulwarkOfForceTargets') || [];
    if (bulwarkTargets.includes(target?.name)) {
      return { coverAcBonus: 2, coverLevel: 'half', coverReason: 'Bulwark of Force' };
    }
  }
  return null;
}

function computeSanctuaryCover(target, characters, campaignName) {
  for (const player of characters) {
    const sanctuaryCreatures = getRuntimeValue(player.name, 'naturesSanctuaryCreatures', campaignName) || [];
    if (sanctuaryCreatures.includes(target.name)) {
      return { coverAcBonus: 2, coverLevel: 'half', coverReason: 'Nature\'s Sanctuary' };
    }
  }
  return null;
}

function hasPassiveNamed(playerStats, passiveName) {
  return Boolean(playerStats?.automation?.passives?.some(p => p.name === passiveName));
}

function findPlacedPlayer(mapData, name) {
  return mapData.players?.find(p => p.name === name) || null;
}

function computeSmiteCover(target, characters, mapData, campaignName) {
  for (const player of characters) {
    if (!getRuntimeValue(player.name, 'smiteOfProtectionActive', campaignName)) continue;
    if (!hasPassiveNamed(player.computedStats, 'Aura of Protection')) continue;
    const paladinPos = findPlacedPlayer(mapData, player.name);
    const targetPlayer = findPlacedPlayer(mapData, target.name);
    if (!paladinPos || !targetPlayer) continue;
    const auraRange = hasPassiveNamed(player.computedStats, 'Aura Expansion') ? 30 : 10;
    if (isDistanceInRange(getDistanceFeet(paladinPos, targetPlayer), auraRange)) {
      return { coverAcBonus: 2, coverLevel: 'half', coverReason: 'Smite of Protection' };
    }
  }
  return null;
}

function computeCoverState(isAutoMiss, target, characters, mapData, campaignName) {
  if (isAutoMiss) return NO_COVER;
  if (characters) {
    const bulwark = computeBulwarkCover(target, characters);
    if (bulwark) return bulwark;
  }
  if (characters && target) {
    const sanctuary = computeSanctuaryCover(target, characters, campaignName);
    if (sanctuary) return sanctuary;
  }
  if (characters && target && mapData) {
    const smite = computeSmiteCover(target, characters, mapData, campaignName);
    if (smite) return smite;
  }
  return NO_COVER;
}

function resolveForcedMode(forcedMode, rangeForcedMode) {
  if (rangeForcedMode) return rangeForcedMode;
  return forcedMode !== 'normal' ? forcedMode : undefined;
}

// bug-monster-attack-lane-never-consults-rage-auras: monster-card attack rolls
// must consult the Lion rage aura (2024 Power of the Wilds — Lion: "any of
// your enemies within 5 feet of you have Disadvantage on attack rolls against
// targets other than you"). The aura's principal RAW audience is adjacent
// hostile monsters, but previously ONLY the PC sheet-roller lanes
// (contextBuilder-map/sync) fed the aura utils. Lane census mirrors the PC
// builders byte-for-byte: mapData present → players[] party census (monster
// tokens live in placedItems[], so a monster attacker is always off the
// party set and hostile to an unedited bearer); monster token placed →
// measured bearer↔attacker distance via isWithinRange inside the util;
// tokenless attacker or no map → skipRangeCheck (cannot-gate leniency,
// house law §44 — same lane choice as contextBuilder-sync.resolveLionAura).

// Cheap synchronous fast-path gate: returns true when the party census holds
// any creature with a Lion-option buff stamp. Deliberately broader than the
// RAW gate — hostility, self-target exclusion and range stay owned by
// lionAuraUtils.getLionDisadvantageAgainst (single source of truth); this
// only keeps the awaited util call (and its map fetch) off every monster
// attack roll in campaigns that have no raging Wild Heart bearer at all.
function hasLionBearerInScene({ mapData, campaignName }) {
  const census = mapData?.players?.length
    ? mapData.players
    : (getCombatSummary(campaignName)?.creatures || []).filter(c => c.type === 'player');
  return census.some(p => (getRuntimeValue(p.name, 'activeBuffs', campaignName) || [])
    .some(b => b.optionName === 'Lion'));
}

// eslint-disable-next-line react-refresh/only-export-components
export async function resolveMonsterLionAura({ mapData, monsterName, target, campaignName }) {
  const opts = { attackerName: monsterName, targetName: target?.name ?? null, campaignName };
  if (mapData) opts.mapData = mapData;
  const attackerPlaced = mapData ? (mapData.placedItems || []).some(i => i.name === monsterName) : false;
  if (!attackerPlaced) opts.skipRangeCheck = true;
  const lion = await getLionDisadvantageAgainst(opts);
  return lion.disadvantage ? lion : null;
}

// Net-mode fold mirroring getNetAttackMode (conditionEffects.js) — advantage
// and disadvantage cancel to normal, disadvantage is sticky.
// eslint-disable-next-line react-refresh/only-export-components
export function foldAuraDisadvantage(forcedMode, aura) {
  if (!aura) return forcedMode;
  return forcedMode === 'advantage' ? 'normal' : 'disadvantage';
}

// 2026-11-03 QA backlog (honest lenient-face copy): the aura log must not
// claim "within 5 feet" when proximity was never MEASURED. Mirrors the exact
// leniency branches of rangeCheck.isWithinRange (the gate the util used):
// no active map (__map__ pointer — covers the post-delete/deactivated face),
// or the attacker/bearer tokenless on the loaded mapData (covers the
// skipRangeCheck cannot-gate face and gridless advisories). Only when both
// tokens carry finite positions AND a map is active did the distance check
// actually compare coordinates — every other face is house-law §44 leniency.
// eslint-disable-next-line react-refresh/only-export-components
export function lionProximityWasMeasured({ mapData, monsterName, bearerName }) {
  if (!getRuntimeValue('__map__', 'activeMapName')) return false;
  const tokens = [...(mapData?.players || []), ...(mapData?.placedItems || [])];
  const hasPosition = name => {
    const t = tokens.find(x => x.name === name);
    return !!t && Number.isFinite(t.gridX) && Number.isFinite(t.gridY);
  };
  return hasPosition(monsterName) && hasPosition(bearerName);
}

// 2026-11-04 CP backlog (honest lenient tail fork): the lenient face must name
// the REAL blocker. No active map (`__map__` — the same gate
// lionProximityWasMeasured reads at its head) means proximity could never be
// compared even with positioned tokens in a stale snapshot → use the PC-lane
// twin's word "(gridless)" (contextBuilder-sync auraSkipRangeCheck forks,
// 15fcfebf3/2cd75b9de). The "(no token)" word stays reserved for the true
// tokenless face: map ACTIVE but the attacker/bearer absent from the loaded
// snapshot. Exported so the unit pins can drive both forks directly.
// eslint-disable-next-line react-refresh/only-export-components
export function lionProximityUnmeasuredTail() {
  return getRuntimeValue('__map__', 'activeMapName')
    ? 'proximity unmeasured (no token)'
    : 'proximity unmeasured (gridless)';
}

function logLionAuraApplied({ monsterName, actionName, bearerName, campaignName, proximityMeasured }) {
  // Measured face copy stays byte-identical (house law: honest adjacency rows
  // keep their proven prose); the lenient face names the bearer's rage and
  // admits the proximity was GM-enforced (advisory tone mirrors the
  // "30-ft proximity GM-enforced (gridless advisory)" house-law family).
  const clause = proximityMeasured
    ? `within 5 feet of raging ${bearerName}`
    : `rage aura of ${bearerName} applied — ${lionProximityUnmeasuredTail()} — GM-enforced`;
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'lion_aura_disadvantage',
    characterName: monsterName,
    abilityName: actionName,
    description: `${monsterName} has Disadvantage on ${actionName}: ${clause} (Power of the Wilds — Lion).`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging Lion aura disadvantage:', e); });
}

// 2026-11-03 QA backlog (multi-source disadvantage attribution): the aura folds
// the MODE (foldAuraDisadvantage) but until now never reached the popup's
// forced-mode chip as a REASON — when the range band also applied, the chip's
// single-string slot (advantageReason || rangeReason || 'conditions') printed
// only "Target out of melee range (…)" and silently dropped the aura "why"
// (the per-press log row was the only attribution surface). These builders
// produce a REASONS LIST — one entry per disadvantage source actually applied
// to THIS press, range band first (mirrors resolveForcedMode precedence) —
// which the popup renders as stacked reason chips (DiceRollResult).
// eslint-disable-next-line react-refresh/only-export-components
export function buildLionAuraReason(aura, proximityMeasured = true) {
  if (!aura) return null;
  // 2026-11-04 backlog parity (wolf fork 15fcfebf3 pattern): the measured face
  // keeps the proven chip copy byte-identical; lenient faces (no active map /
  // tokenless attacker or bearer — the same seam lionProximityWasMeasured and
  // the log row name) must NOT assert "within 5 ft": proximity was never
  // compared, so the chip admits GM-enforcement like the log's lenient tail.
  // The tail forks on the real blocker (lionProximityUnmeasuredTail):
  // "(gridless)" with no active map, "(no token)" on an active but tokenless
  // map — same seam, same words as the PC-lane twin.
  return proximityMeasured
    ? `Lion rage aura — within 5 ft of raging ${aura.source}`
    : `Lion rage aura — raging ${aura.source} — ${lionProximityUnmeasuredTail()} — GM-enforced`;
}

// The aura's reason for THIS press, or null when it is not a live
// disadvantage source (no aura verdict, or adv + aura cancelled out to
// normal). Shared by buildDisadvantageReasons and the single-string
// advantageReason channel (log row + chip parity, 2cd75b9de PC-lane pattern).
// eslint-disable-next-line react-refresh/only-export-components
export function lionAuraDisadvantageReason({ foldedMode, lionAura, proximityMeasured }) {
  return lionAura && foldedMode === 'disadvantage'
    ? buildLionAuraReason(lionAura, proximityMeasured)
    : null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildDisadvantageReasons({ foldedMode, rangeReason, isAutoMiss, rangeForcedMode, lionAura, lionProximityMeasured, speedyOaReason = null }) {
  const rangeBandApplies = Boolean(rangeReason) && (isAutoMiss || rangeForcedMode === 'disadvantage');
  return [
    rangeBandApplies ? rangeReason : null,
    lionAuraDisadvantageReason({ foldedMode, lionAura, proximityMeasured: lionProximityMeasured }),
    // Speedy (Agile Movement) fold attribution — the caller only ever passes
    // a reason for a press where the fold actually applied (folded-mode gate
    // upstream), same law as the aura reason above.
    foldedMode === 'disadvantage' ? speedyOaReason : null,
  ].filter(Boolean);
}

// Full monster-lane aura press: resolve the verdict, derive the ONE
// measured-vs-lenient flag, and log the grant — hoisted out of handleAttack
// (complexity cap). The CALLER keeps the conditional await so the no-bearer
// census face stays byte-identical synchronous (no microtask inserted).
async function resolveAndLogMonsterLionAura({ mapData, monsterName, target, actionName, campaignName }) {
  const aura = await resolveMonsterLionAura({ mapData, monsterName, target, campaignName })
    .catch((e) => { console.error('[MonsterCardModal] Error resolving Lion rage aura:', e); return null; });
  // 2026-11-04 backlog parity: ONE measured-vs-lenient flag feeds the log
  // row, the reasons list and the single-string advantageReason channel so
  // all three surfaces tell the same honest story per press.
  const proximityMeasured = !aura
    || lionProximityWasMeasured({ mapData, monsterName, bearerName: aura.source });
  if (aura) {
    logLionAuraApplied({ monsterName, actionName, bearerName: aura.source, campaignName, proximityMeasured });
  }
  return { aura, proximityMeasured };
}

// bug-speedy-oa-disadvantage-inert: the monster-card pending-OA press folded
// nothing about the MARKED MOVER's passives — an OA against a 2024 Speedy
// holder (Agile Movement: "Opportunity Attacks have Disadvantage against
// you") rolled a silent mode:'normal'. applySpeedyOaPenalty already counted
// the disadvantage into combineAttackModes; this seam turns the applied fold
// into its attribution face: the chip reason (single-string channel with the
// lion-aura precedence preserved, reasons-list entry via the caller) and ONE
// marked ledger row naming monster, action and mover (mirrors the Lion-aura
// applied row — audit honesty: the ledger never prints a silent roll for a
// disadvantaged press). Returns null reasons on every non-OA / non-holder
// press, so the roll options stay byte-identical.
// eslint-disable-next-line react-refresh/only-export-components
export function foldSpeedyOaPress({ oaContext, foldedMode, targetEffectData, lionAuraReason, monsterName, target, actionName, campaignName }) {
  const speedyReason = oaContext && foldedMode === 'disadvantage' ? targetEffectData.speedyOaReason || null : null;
  if (speedyReason) {
    addEntry(campaignName, buildSpeedyOaDisadvantageLog({ attackerName: monsterName, moverName: target?.name, actionName }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging Speedy OA disadvantage:', e); });
  }
  return { speedyReason, advantageReason: lionAuraReason || speedyReason };
}

// CLA-036: Bestial Fury rider transport fields — Fury-stamped Beast's Strike
// rows arm the hit-confirmed Hunter's Mark extra-Force leg; unstamped rows
// emit {} (byte-inert). Hoisted to keep buildAutoDamageOptions under the cap.
// eslint-disable-next-line react-refresh/only-export-components
export function bestialFuryRiderTransport(action) {
  if (action?.bestial_fury_double_strike !== true) return {};
  return { bestialFuryRider: true, bestialFuryBonus: action.bestial_fury_bonus || null };
}

// CLA-066: Create Thrall Hex rider transport — thrall-stamped attack rows
// arm the hit-confirmed extra-Psychic leg (resolveCreateThrallRiderHit);
// unstamped rows emit {} (byte-inert).
// eslint-disable-next-line react-refresh/only-export-components
export function thrallHexRiderTransport(action) {
  if (action?.thrall_hex_rider !== true) return {};
  return { thrallHexRider: true, thrallHexBonus: action.thrall_hex_bonus || null };
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildAutoDamageOptions(action, name, enlarged = false) {
  // MA-0322: dice rows resolve first (byte-inert); flat prose-only hit
  // damage ("Hit: 1 Slashing damage.") falls back to a constant formula
  // the auto-damage seam resolves dice-less.
  const baseFormula = extractDamageDiceFromDescription(action?.description, action?.damage_dice_primary) || extractFlatHitDamage(action) || null;
  // MA-0655: Duergar Enlarge — while the attacker carries te `enlarged`,
  // `strength_based:true` attack rows roll DOUBLE dice count (1d8 + 2 →
  // 2d8 + 2, 1d6 + 2 → 2d6 + 2); modifier NEVER doubled, crit ×2
  // still multiplies the doubled formula downstream unchanged. Non-STR rows
  // and every un-enlarged attack stay byte-identical.
  const autoDamageFormula = enlarged && action?.strength_based === true ? doublePrimaryDiceCount(baseFormula) : baseFormula;
  const hitClause = buildHitConditionClause(action);
  return {
    // MA-1400: damageless attack rows with an armed hit-clause rider (Roper
    // Tentacle — "Hit: Grappled (escape DC 14) + Poisoned", zero damage
    // authored) ride a dice-less constant '0' (parseConstant, MA-0322 flat
    // lineage) so the HIT popup arms Done and the resolved hit dispatches
    // through handlePlainDamage.maybeApplyHitClause — the clause consumer is
    // zero-damage tolerant (applyDamageToTarget(0) passes isUsableRawDamage
    // and returns a non-null applyResult). Grant + condition log land, HP
    // NEVER moves. Rows without an armed clause stay byte-inert null (zero
    // affordance unchanged); rows with damage keep their formula verbatim.
    autoDamageFormula: autoDamageFormula || (hitClause ? '0' : null),
    autoDamageName: name,
    // CLA-036: Bestial Fury rider transport — the Fury-stamped Beast's
    // Strike row arms the hit-confirmed Hunter's Mark extra-Force leg
    // (resolveBestialFuryMarkStrike); every other row byte-inert ({}).
    ...bestialFuryRiderTransport(action),
    // CLA-066: Create Thrall Hex rider transport — CLA-036 byte-shape twin.
    ...thrallHexRiderTransport(action),
    // MA-0427: MA-0426 secondary keys now produced by the shared transport
    // helper (name falls back to the chip name for synthesized actions).
    // MA-0551: save-leg-rider composites are stripped downstream in
    // buildAttackChipSaveOptions (spread order re-injects otherwise).
    ...buildSecondaryDamageTransport(action, name),
    hitClause,
  };
}

// MA-0427: authored secondary damage (monsters.json damage_dice_secondary /
// damage_type_secondary) as the transport triple — the MA-0426 attack-path
// keys, now shared by both save seams (block-save context + attack+save combo)
// so one producer serves every secondary-damage consumer. Byte-inert nulls
// for every row without a secondary.
// MA-0530: flat riders (Cultist Ritual Sickle "plus 1 Necrotic") author
// flat_damage_secondary instead of dice — emitted as the constant formula and
// resolved dice-less at the consumers (MA-0322 lineage), flat never doubled
// on crit (CLA-281). Dice-bearing rows keep the dice formula byte-identical.
// MA-0889: METADATA SPLIT — `secondary_condition:"advantage"` (Goblin Boss
// Scimitar/Shortbow "plus 1d4 if the attack roll had Advantage") rides the
// transport so the consumer gates the rider on the RESOLVED attack mode.
// Legacy rows without the field forward null = always-roll, preserving the
// MA-0426/0531 additive-rider semantics verbatim.
// eslint-disable-next-line react-refresh/only-export-components
export function buildSecondaryDamageTransport(action, fallbackName = null) {
  const diceSecondary = action?.damage_dice_secondary;
  const flatSecondary = action?.flat_damage_secondary;
  const secondaryFormula = diceSecondary != null && diceSecondary !== ''
    ? diceSecondary
    : (flatSecondary != null && flatSecondary !== '' ? String(flatSecondary) : null);
  if (!secondaryFormula) {
    return { autoDamageSecondaryFormula: null, autoDamageSecondaryName: null, autoDamageSecondaryDamageType: null };
  }
  return {
    autoDamageSecondaryFormula: secondaryFormula,
    autoDamageSecondaryName: fallbackName || action.name || null,
    autoDamageSecondaryDamageType: action.damage_type_secondary ? formatDamageTypes([action.damage_type_secondary]) : null,
    secondaryCondition: action?.secondary_condition ?? null,
  };
}

// MA-0551: composite attack+save fork — a save_dc riding an attack_bonus row
// gates a post-hit rider (Dao Earth Burst "Hit or Miss … DC 16 … Failure:
// 3d6 Thunder"), NEVER the fixed attack-hit damage. The attack chip must not
// arm saveDc/saveType on its auto-damage: useLoggedDiceRollDamage.js:139
// routes any NPC damage context with saveDc+saveType into
// npcSaveDamageHandler, adjudicating fixed hit damage as save damage
// (default-half leak on success). Pure-save rows (no attack_bonus) and
// save_dc-less attack rows are byte-identical.
// eslint-disable-next-line react-refresh/only-export-components
export function isCompositeAttackSaveRow(action) {
  return action?.attack_bonus != null && Number(action?.save_dc) > 0;
}

// MA-0551: save-leg rider damage — the authored damage_dice_secondary appears
// INSIDE the save_effect failure clause ("Failure: 10 (3d6) Thunder damage."),
// so the SAVE chip adjudicates it (fail full / dc_success success) while the
// attack chip pays fixed primary only. Hit-clause secondaries (Arcanaloth
// Banishing Claw "Hit: X plus 3d12", MA-0298/MA-0426) never match — their
// secondary keeps riding the attack chip byte-identical.
// eslint-disable-next-line react-refresh/only-export-components
export function saveLegCarriesSecondaryDamage(action) {
  if (!isCompositeAttackSaveRow(action) || action?.damage_dice_secondary == null) return false;
  return String(action?.save_effect || '').includes(String(action.damage_dice_secondary));
}

// MA-0560: rider-only composite save chip — Death Dog Bite ("Hit: 4 (1d4 + 2)
// Piercing … Constitution Saving Throw: DC 12. First Failure: The target has the
// Poisoned condition.") rides a CONDITION rider on an attack row; the fixed
// attack primary pays on the attack chip (MA-0551 fork), so the DC chip must
// never re-roll it — save_effect prose carries no damage POOL and no
// damage_dice_secondary → the save adjudicates the rider alone (zero extra on
// success, Poisoned + source meta on fail via applyDamagelessSaveConditions).
// Composites whose save leg DOES carry damage (Salamander/Marilith save-effect
// dice, Dao MA-0551 secondary) and pure-save rows stay byte-identical.
// MA-1000: damage-BEARING discriminator (replaces the bare-word guard) —
// the bare word "damage" false-matched termination clauses ("ends early if
// the target takes any damage", Homunculus Bite; cf. Jackalwere Sleep Gaze
// "until it takes damage") and rendered the DC chip inert by construction.
// A save leg only disarms the rider when its prose carries a real damage
// POOL: rollable dice paired with the damage word (Salamander/Marilith
// "11 (2d6 + 4) Bludgeoning damage", MA-0551 Dao secondary). Dice without
// the damage word (Death Dog (1d10) HP-max ladder — §70 readers-only) stay
// rider byte-identical, as do every verified rider whose save leg is clean.
function saveLegCarriesDamagePool(saveEffect) {
  return /\d+\s*d\s*\d+/i.test(saveEffect) && /\bdamage\b/i.test(saveEffect);
}

// eslint-disable-next-line react-refresh/only-export-components
export function saveLegIsConditionRider(action) {
  if (!isCompositeAttackSaveRow(action)) return false;
  if (saveLegCarriesSecondaryDamage(action)) return false;
  return !saveLegCarriesDamagePool(String(action?.save_effect || ''));
}

// MA-0560: save-chip plan (complexity hoist, playbook §5) — the rider-only
// composite fork + rollability/clickable shape for ActionSaveRoll.
// MA-1329: composite flat-primary rows (Poisonous Snake Bite "Hit: 1
// piercing … DC 10 … 2d4 poison") — the fixed primary is a constant and not
// rollExpression-parseable, but the save leg adjudicates the authored
// rollable secondary (MA-0816 byte-shape), so the DC chip stays CLICKABLE.
// Byte-inert: twin composites (Giant Poisonous Snake et al.) have rollable
// primaries — plan.rollable already renders their clickable branch — and
// every other non-clickable fallback row never carries secondary dice.
function saveLegHasRollableSecondary(action) {
  return saveLegCarriesSecondaryDamage(action) && canRollExpression(String(action.damage_dice_secondary));
}

// eslint-disable-next-line react-refresh/only-export-components
export function saveChipPlan(action, attackerCannotAct) {
  const riderOnly = saveLegIsConditionRider(action);
  // MA-1563: an authored save_damage_dice pool owns the save chip formula —
  // byte-inert null for every row without the key (legacy rows fall through
  // to damage_dice_primary exactly as before).
  const saveDamage = parseSaveDamageFields(action);
  const formula = riderOnly ? null : (saveDamage ? saveDamage.dice : extractDamageDiceFromDescription(action?.description, action?.damage_dice_primary));
  return {
    riderOnly,
    formula,
    rollable: formula != null && canRollExpression(formula),
    clickable: (!action.attack_bonus || riderOnly || saveLegHasRollableSecondary(action)) && !attackerCannotAct,
  };
}

// MA-0551: attack-chip save-ride — composite rows keep the rider arms
// (saveConditions/trap/wound transports) but drop the save adjudication keys,
// so the auto-damage lands via plainDamageHandler at FULL fixed value.
function buildAttackChipSaveOptions(action) {
  const opts = buildSaveOptions(action);
  if (!isCompositeAttackSaveRow(action)) return opts;
  // MA-0551: save-leg-rider secondaries belong to the SAVE chip only —
  // the emanation rider must never pre-pay fixed on attack hit.
  if (saveLegCarriesSecondaryDamage(action)) {
    return { ...opts, saveDc: null, saveType: null, dcSuccess: null, autoDamageSecondaryFormula: null, autoDamageSecondaryName: null, autoDamageSecondaryDamageType: null };
  }
  return { ...opts, saveDc: null, saveType: null, dcSuccess: null };
}

// MA-0501: authored staged petrify ladder key (Cockatrice Petrifying Bite) —
// structured-only arm (never prose-parsed, playbook §67): Restrained-first →
// turn-END repeat save → Petrified. OWNER PETRIFICATION RULING (2026-11-29,
// lane B): textbook petrification is "until cured" — the app's invented
// petrified_hours:24 was a book-violation and its disk bytes are MIGRATED to
// the canonical INDETERMINATE shape { indefinite: true }. Petrified victims
// are CLASS 5 (AGENTS.md INDETERMINATE DURATIONS): no expiration clock, no
// sweep marker, drained by NO seam — cleared only by a manual GM action (or a
// future stone-to-flesh cure lane). This producer carries the verdict
// { indefinite: true } verbatim — there is no hours byte to ride as display
// copy anymore, and cockatricePetrifyService escalateToPetrified arms NO
// queue entry at all (SaveAttackAoeModal reads the flag for its class-5 copy).
// A staged_petrify row that does not author the canonical byte is a data hole:
// LOUD refusal, never a fabricated duration (no-fallbacks law). Byte-inert
// null for every row without the structured key.
// eslint-disable-next-line react-refresh/only-export-components
export function parseStagedPetrifyClause(action) {
  if (!action?.staged_petrify) return null;
  if (action.staged_petrify.indefinite !== true) {
    console.error('[parseStagedPetrifyClause] staged_petrify row lacks the canonical `indefinite: true` byte — refusing to fabricate a petrification duration (class 5: until cured, GM-enforced); got', action.staged_petrify);
    throw new Error('staged_petrify requires indefinite: true — the authored-hours shape no longer exists');
  }
  return { indefinite: true };
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildSaveOptions(action) {
  return {
    saveDc: action?.save_dc || null,
    saveType: action?.save_type ? toAbbr(action.save_type) : null,
    // MA-1071 twin: DC0 decoy arms no dcSuccess (saveDc already collapses to
    // null via `|| 0`; the half-default must not ride it either — MA-0551 >0).
    dcSuccess: Number(action?.save_dc) > 0 ? (action?.dc_success ?? 'half') : null,
    stagedPetrify: parseStagedPetrifyClause(action),
    saveConditions: extractConditionsFromSaveEffect(action?.save_effect),
    // MA-0298: Soul Tome trap arm rides the attack+save combo context to the
    // player-save-result fail seam (soulTomeTrapService). Byte-inert null for
    // every non-trap row; MA-0104 "transported" wording never matches here.
    soulTomeTrap: parseSoulTomeTrapClause(action?.save_effect),
    // MA-0048 repeat_save seam: arm the turn-END repeat save on a fail.
    repeatSave: action?.repeat_save || null,
    // MA-0367: Infernal Glaive combo attack+save — the wound arm rides the
    // auto-damage to the save-result fail seam (infernalWoundService).
    // Byte-inert null for every row without the structured wound key.
    infernalWound: parseInfernalWoundClause(action),
    // MA-0427: secondary damage rides the save transport (see helper).
    ...buildSecondaryDamageTransport(action),
    // MA-0639: Drow Hand Crossbow fail-margin rider — structured save_margin
    // key rides the save transport to the saveProcessing failed-save consumer
    // (MA-0367 byte-shape). Byte-inert null for every clauseless row.
    saveMargin: parseSaveMarginClause(action),
  };
}

// CLA-324: spell-origin marker for monster spell attacks (against_spell gates).
function isSpellOriginAction(action) {
  return action?.spell_attack_bonus != null
    || action?.spell_save_dc != null
    || /spell attack/i.test(action?.description || '');
}

// MA-0655: Duergar Enlarge attack-damage discriminator — te `enlarged` on
// the attacker (live monsterTargetEffects channel) doubles the PRIMARY dice
// count of `strength_based:true` rows (1d8 + 2 → 2d8 + 2) via the auto
// damage options, with a marked `enlarged` log; modifier untouched, crit ×2
// still multiplies the doubled formula downstream unchanged. Non-STR rows
// and every un-enlarged attack stay byte-identical ({ enlarged: false }).
// eslint-disable-next-line react-refresh/only-export-components
export function enlargedAttackDamageFields({ monsterTargetEffects, action, name, monsterName, campaignName }) {
  const enlarged = monsterTargetEffects.some(te => te.effect === 'enlarged' && (!te.target || te.target === monsterName)) && action?.strength_based === true;
  if (!enlarged) return { enlarged: false };
  const baseFormula = extractDamageDiceFromDescription(action?.description, action?.damage_dice_primary) ?? action?.damage_dice_primary ?? null;
  addEntry(campaignName, {
    type: 'automation',
    automationType: 'enlarge_damage_doubled',
    characterName: monsterName,
    abilityName: name,
    note: 'enlarged',
    description: `${monsterName} is Enlarged — ${name} damage dice doubled: ${baseFormula} → ${doublePrimaryDiceCount(baseFormula)} (modifier not doubled).`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging enlarged damage doubling:', e); });
  return { enlarged: true };
}

function buildAttackRollOptions(v) {
  return {
    damageType: formatDamageTypes(v.primaryDamageType),
    damageTypeChoices: getDamageTypeChoices(v.action),
    resistanceNotice: v.resistanceNotice,
    forcedMode: resolveForcedMode(v.forcedMode, v.rangeForcedMode),
    isMelee: v.isMelee,
    isAutoCrit: v.isAutoCrit,
    isAutoMiss: v.isAutoMiss,
    rangeReason: v.rangeReason ?? buildRangedBandAdvisory(v.action),
    // 2026-11-03 QA backlog (multi-source disadvantage attribution): per-press
    // REASONS LIST riding alongside the single rangeReason (AUTO-MISS line and
    // machine log copy unchanged) — DiceRollResult stacks one chip per reason
    // when 2+ sources applied, legacy single chip otherwise.
    // 2026-11-04 backlog parity: single-source aura reason (wolf/lion PC-lane
    // channel — printed under the Disadv prefix too) feeding the chip and the
    // log row; null on every legacy press (byte-inert fallback chain).
    advantageReason: v.advantageReason ?? null,
    disadvantageReasons: v.disadvantageReasons ?? null,
    coverAcBonus: v.coverAcBonus,
    coverLevel: v.coverLevel,
    coverReason: v.coverReason,
    ...buildAutoDamageOptions(v.action, v.name, v.enlarged === true),
    targetName: v.target?.name,
    attackerName: v.monsterName,
    grazeDamage: v.grazeDamage,
    grazeAbilityMod: v.grazeAbilityMod,
    grazeAbilityName: 'STR',
    // Pending-OA press marker (one-charge law lane): the reaction-lane flag
    // rides the roll options so the damage pipeline skips own-turn-only
    // riders (PC CharReactions parity, FT-103 channel). Key ABSENT whenever
    // this is a normal chip press (v.isOpportunityAttackPress falsy).
    ...(v.isOpportunityAttackPress ? { isOpportunityAttack: true } : {}),
    // MA-0551: composite fork — the attack chip never arms save adjudication
    // on a row that also has an attack_bonus (fixed damage pays full).
    ...buildAttackChipSaveOptions(v.action),
    isSpellDamage: isSpellOriginAction(v.action),
    chargeBonusOffer: buildChargeBonusOffer(v.action, v.name),
    // MA-0325: two-handed versatile-damage choice (HIT popup offer).
    twoHandedVariantOffer: buildTwoHandedVariantOffer(v.action, v.name),
    // MA-0436: melee-or-ranged dual-mode damage choice (HIT popup offer).
    rangedVariantOffer: buildRangedVariantOffer(v.action, v.name),
    // MA-0855: condition-choice rider (Githzerai Psion Psychic Warp — Charmed
    // or Prone). HIT popup chooser; the picked condition is the only one
    // granted (buildHitConditionClause suppresses the array auto-grant).
    hitChoiceOffer: buildHitChoiceOffer(v.action, v.name),
  };
}

// Press-lane melee discriminator for a resolved range token: a NULL range
// (nothing derivable) is unknown, never melee — the band stays LENIENT
// instead of a fabricated figure (bug-monster-ranged-attack-wrong-range-bands).
function isMeleePressRange(attackRangeFt) {
  return attackRangeFt != null && attackRangeFt <= 5;
}

function extractConditionKeys(creature) {
  return (creature?.conditions || []).map(c => c.key);
}

function resolveTargetSaveModifiers(target, targetComputed) {
  if (target?.type === 'player') return targetComputed?.saveModifiers;
  return target?.saveModifiers || [];
}

function resolveAttackerActionBlock(attackerConditions, monsterTargetEffects, campaignName, monsterName, actionName) {
  const cloudActionBlock = monsterTargetEffects.some(te => te.effect === 'no_action_and_bonus_action');
  if (!attackerConditions.some(c => CONDITIONS_THAT_CANNOT_ACT.has(c)) && !cloudActionBlock) return false;
  if (cloudActionBlock) {
    blockStinkingCloudAction(campaignName, monsterName, actionName);
  }
  return true;
}

function buildTargetEffectData({ target, targetConditions, targetSaveModifiers, allTargetEffects, campaignName, getAttackerCreature, attackerSenses = null, characters = null, isOpportunityAttack = false }) {
  const targetRiderForTarget = allTargetEffects.filter(te => te.target === target?.name);
  const targetEffectData = computeConditionEffects({ conditions: targetConditions, saveModifiers: targetSaveModifiers, targetEffects: targetRiderForTarget, attackerSenses });
  applyElusive(targetEffectData, target, characters, campaignName);
  applyProtectionFromEvilPenalty(targetEffectData, target, campaignName, getAttackerCreature);
  applyDodgePenalty(targetEffectData, target, campaignName);
  applySpeedyOaPenalty(targetEffectData, target, characters, isOpportunityAttack);
  return targetEffectData;
}

function hasPassiveRule(computedStats, effect) {
  return computedStats?.automation?.passives?.some(p => p.type === 'passive_rule' && p.effect === effect);
}

function hasMonsterPassive(monsterCharacter, effect) {
  return hasPassiveRule(monsterCharacter?.computedStats, effect);
}

function resolveCurrentAllies(storedAllies, monsterName) {
  return Array.isArray(storedAllies) && storedAllies.length > 0 ? storedAllies : [monsterName];
}

function computeShieldOfFaithBonus(activeBuffs) {
  return Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'shield_of_faith') ? 2 : 0;
}

function blockStinkingCloudAction(campaignName, monsterName, name) {
  addEntry(campaignName, {
    type: 'automation blocked',
    characterName: monsterName,
    abilityName: name,
    description: `${monsterName} is Poisoned by Stinking Cloud and can't take an Action or Bonus Action — ${name} refused.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error:', e); });
}

// MA-0322: roll an auto-damage formula — dice rows roll as always; a flat
// constant ("1", parsed from dice-less "Hit: N <type> damage." prose) has no
// dice to roll and resolves verbatim, dice-less. Flat NEVER doubles on crit
// (dice-only doubling, playbook §4). Null when nothing resolves (MA-0014
// blocked-refusal then fires at the caller).
function resolveAutoDamageResult(formula, wasCrit) {
  const rolled = wasCrit ? rollExpressionDoubled(formula) : rollExpression(formula);
  if (rolled) return rolled;
  const flat = parseConstant(formula);
  return flat != null ? { total: flat, rolls: [], modifier: 0 } : null;
}

// MA-0014: never die silently on an unparseable damage formula — log the refusal.
function logBlockedDamageRoll(campaignName, monsterName, name, formula) {
  console.error(`[MonsterCardModal] Unparseable damage formula for ${monsterName} — ${name}: "${formula}"`);
  addEntry(campaignName, {
    type: 'automation blocked',
    characterName: monsterName,
    abilityName: name,
    description: `${monsterName} ${name}: damage formula "${formula}" could not be rolled — GM adjudicate manually.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging blocked damage roll:', e); });
}

// MA-0102 generalization: any te on this monster carrying the generic
// strCheckDisadvantage flag (ray_of_enfeeble_debuff, weakening_breath)
// forces Disadvantage on its STR ability/skill checks. Ray te already
// carries the flag, so ray behavior is byte-identical.
function hasStrTestDisadvantageOn(targetEffects, monsterName) {
  return targetEffects?.some(te => te.target === monsterName && (te.effect === 'ray_of_enfeeble_debuff' || te.strCheckDisadvantage));
}

function rayDisadvantageContext(applies) {
  return applies ? { forcedMode: 'disadvantage' } : undefined;
}

// MA-0694: Empyrean Bolster consumer — te `bolster_advantage` ON THIS
// monster (EB-joined ally or the empyrean itself) forces Advantage on its
// own save/check/skill chip rolls (attacks already fold the te live via
// computeConditionEffects → combineAttackModes). Disadvantage riders win
// the same-test conflict per RAW cancel-forward.
function hasBolsterAdvantageOn(targetEffects, monsterName) {
  return !!targetEffects?.some(te => te.target === monsterName && te.effect === 'bolster_advantage');
}

function bolsterAdvantageContext(applies) {
  return applies ? { forcedMode: 'advantage', advantageReason: 'Bolstered' } : undefined;
}

// S121 (owner ruling item 30=A, 2026-12-22): the Counterspell check (MA-0013)
// rolls d20 + the monster's SPELLCASTING ability modifier — SRD 5.1
// Counterspell: "make an ability check using your spellcasting ability. The DC
// equals 10 + the spell's level." The reaction row defers ("using the same
// spellcasting ability as Spellcasting") and the stat block names exactly ONE
// casting ability — the spell save DC and the spell attack both derive from it
// (MM archmage: "Its spellcasting ability is Intelligence (spell save DC 18,
// +10 to hit with spell attacks)" — 8+PB+INT / PB+INT). Derive that ability
// from the row's AUTHORED face: the Spellcasting master row's structured
// `spellcasting_ability`, else its prose ("using X as the spellcasting
// ability" / "Its spellcasting ability is X"). The retired hardcode read WIS
// for EVERY monster — an INT caster's Counterspell check (Arcanaloth INT +5)
// read WIS +3 in production. B5-13: no silent default — no derivable face ⇒
// null; the Counterspell press refuses loudly (handleGatedReaction guard),
// never fabricating a check.
const SPELLCASTING_ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

// eslint-disable-next-line react-refresh/only-export-components
export function monsterSpellcastingAbility(monster) {
  const master = (Array.isArray(monster?.actions) ? monster.actions : [])
    .find(a => /^spellcasting$/i.test(a?.name || ''));
  if (!master) return null;
  const description = typeof master.description === 'string' ? master.description : '';
  const authored = master.spellcasting_ability != null
    ? String(master.spellcasting_ability)
    : (/using\s+(\w+)\s+as\s+(?:the\s+)?spellcasting ability/i.exec(description)?.[1]
      ?? /spellcasting ability is\s+(\w+)/i.exec(description)?.[1]
      ?? null);
  if (!authored) return null;
  const key = toAbbr(authored);
  return SPELLCASTING_ABILITY_KEYS.includes(key) ? key : null;
}

// eslint-disable-next-line react-refresh/only-export-components
export function monsterSpellcastingMod(monster) {
  const key = monsterSpellcastingAbility(monster);
  if (!key) return null;
  const mod = monster?.ability_score_modifiers?.[key];
  return mod != null && Number.isFinite(Number(mod)) ? Number(mod) : null;
}

// S121/B5-13: the missing-face refusal face — a Counterspell press on a
// monster whose Spellcasting row authors NO derivable casting ability. Loud
// console.error + honest popup + audit row (the helper's counterspell_refused
// stamp family); zero spend, no roll, the resolver never runs. Shape mirrors
// refuseMonsterSpellAttack.
async function refuseMonsterCounterspellNoCastingFace({ monsterName, campaignName, setPopupHtml }) {
  const reason = 'no authored spellcasting ability on the Spellcasting row — the ability check cannot be derived';
  console.error(`[MonsterCardModal] Counterspell refused for '${monsterName}': ${reason}`);
  setPopupHtml(`<div class="mc-prerequisite-refusal"><h3>Counterspell Refused</h3><p>${monsterName}: ${reason}. Nothing spent, no roll.</p></div>`);
  await addEntry(campaignName, {
    type: 'automation',
    characterName: monsterName,
    automationType: 'counterspell_refused',
    name: 'Counterspell',
    description: `Counterspell refused (no_casting_face): ${monsterName} ${reason}. Zero spend, no roll.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging counterspell refusal:', e); });
}

// Class A #1211 (S186): the retired `|| 0` tails (and the `Number(...)`
// coercions feeding them) LAUNDERED a corrupt/missing spell level into a
// fabricated 0 = cantrip HERE at the modal — UPSTREAM of the #1209 helper
// guard, which then received a healthy-looking 0 it could NOT distinguish
// from an AUTHORED cantrip (`Number.isInteger(0)` passes) → auto-counter on
// a fabricated level. Faces retired: `!lastAttack → 0` (latent — the trigger
// gate refuses a falsy record first), `Number(spellLevel) || 0` and
// `Number(overchannelSpellLevel) || 0` (garbage/empty/bool stamps laundered
// to 0 or 1; no production lastAttack writer stamps spellLevel at all — the
// face is corrupt-row-only), and `spell?.level || 0` (a FAILED lookup —
// including the save/AOE lanes' rows, which stamp no attackName — minted 0).
// The modal is the lane's INPUT BOUNDARY: authored values pass through
// UNCHANGED (stamped levels, the `isCantrip` engine flag, spells.json
// `level` — data-verified numeric 0-9, cantrips included); corrupt values
// FLOW THROUGH to the helper's validate-first guard, which refuses them
// loudly (level_corrupt, zero writes — #1209's shape). Sole consumer: the
// Counterspell resolver's deps.resolveSpellLevel (the press lane below).
// Census + per-face verdicts: .opencode/plans/fixpass-1211-modal-level-tails.md
// eslint-disable-next-line react-refresh/only-export-components
export async function resolveGatedSpellLevel(lastAttack) {
  if (!lastAttack) return null;
  if (lastAttack.spellLevel != null) return lastAttack.spellLevel;
  if (lastAttack.overchannelSpellLevel != null) return lastAttack.overchannelSpellLevel;
  if (lastAttack.isCantrip === true) return 0;
  const spell = await findMonsterSpell(lastAttack.attackName);
  return spell?.level;
}

async function findMonsterSpell(spellName) {
  const fiveESpells = await loadSpells('5e');
  const found = fiveESpells.find(s => s.name === spellName);
  if (found) return found;
  const spells2024 = await loadSpells('2024');
  return spells2024.find(s => s.name === spellName) || null;
}

// MA-0012: advisory cast logs print the row's authored save_dc/save_type
// (e.g. Aberrant Cultist "spell save DC 15, Wisdom") even when the spell's
// own spells.json entry carries no structured dc.
function buildMonsterSpellCastLog({ monsterName, spellName, spell, action, usesNote }) {
  const saveAbility = spell?.dc?.dc_type || action?.save_type || null;
  const saveNote = action?.save_dc != null ? ` (spell save DC ${action.save_dc}${saveAbility ? `, ${saveAbility}` : ''})` : '';
  // #1093 S17 (Class C/D family extension of #1087, owner adjudication 2026-12-22):
  // the advisory log row states ONLY the spell's OWN duration — a concentration
  // spell WITHOUT one OMITS the note entirely (honest absence). The retired
  // `|| 'up to 1 minute'` fabricated a value into this log row.
  const concentrationNote = spell?.concentration && spell.duration ? ` Concentration (${spell.duration}).` : '';
  return `${monsterName} casts ${spellName} via Spellcasting${saveNote}.${concentrationNote}${usesNote || ''} Spell effect is recorded; GM-enforced for monsters.`;
}

function buildMonsterSpellCastEntry({ monsterName, spellName, spell, action, usesNote }) {
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: spellName,
    description: buildMonsterSpellCastLog({ monsterName, spellName, spell, action, usesNote }),
    timestamp: Date.now(),
  };
}

// MA-0033: spell-ATTACK monster casts (Melf's Acid Arrow +9 at lv3) route
// through the same attack seam as delegated rows (MA-0022 shape) — d20+bonus
// vs the armed target's AC, spell-named roll/damage logs, isSpellDamage
// marker (CLA-324). Spell-attack spells must NEVER hit the block-save path.
// Validation happens BEFORE the N/Day spend so a refusal leaks no charge.
function resolveSpellAttackPlan({ spell, spellName, action, target, spellCastLogBase }) {
  const bonus = monsterSpellAttackBonus(action);
  const castLevel = spellCastLevelFromSpellcasting(action.description, spellName, spell);
  const formula = spellDamageFormulaAtLevel(spell, castLevel);
  const missing = [];
  if (!target) missing.push('no armed target (arm via the initiative card Target selector)');
  if (bonus == null || !Number.isFinite(bonus)) missing.push('no spell attack bonus authored on the row');
  if (!formula) missing.push('no damage formula in spells.json');
  // #1094 S18 (Class A no-fallback law): a spell-attack row without an authored
  // damage TYPE is a data defect, not a value to invent — the retired
  // `|| 'Acid'` fabricated a type into damage_type_primary (resistance
  // resolution + the roll's damageType option) with no rules basis. It joins
  // the validate-first gaps: refusal BEFORE the N/Day spend, zero attack writes.
  if (!spell.damage?.damage_type) missing.push('no damage_type authored in spells.json');
  if (missing.length > 0) {
    return { ok: false, reason: missing.join('; ') };
  }
  // #1093 S17 (Class C/D family extension of #1087, owner adjudication 2026-12-22):
  // the attack-seam cast log states ONLY the spell's OWN duration — a
  // concentration spell WITHOUT one OMITS the note entirely (honest absence).
  // The retired `|| 'up to 1 minute'` fabricated a value into this log row.
  const concentrationNote = spell.concentration && spell.duration ? ` Concentration (${spell.duration}).` : '';
  return {
    ok: true,
    bonus,
    formula,
    castLevel,
    range: spell.range,
    damageType: spell.damage.damage_type,
    // fixpass#1098 FACE [c] (row-sourced copy — the #1090/#1095 shape): the
    // spell row authors attack_type (ranged/melee); isSpellAttackSpell gates
    // this plan to exactly those two values, so the interpolation never
    // fabricates. The hard-coded "ranged" was a latent mislabel for any melee
    // attack_type damage spell (census 2026-12-22: the only melee
    // attack_type spell in any monster Spellcasting row is Plane Shift, which
    // carries no damage — it never reaches this ok path).
    castLog: `${spellCastLogBase} — level ${castLevel} ${spell.attack_type} spell attack +${bonus} vs ${target.name}, formula ${formula}.${concentrationNote} Delayed/miss-splash dice are GM-enforced for monsters.`,
  };
}

async function refuseMonsterSpellAttack({ monsterName, spellName, reason, campaignName, setPopupHtml }) {
  console.error(`[MonsterCardModal] Spell attack cast refused for '${spellName}': ${reason}`);
  setPopupHtml(`<div class="mc-prerequisite-refusal"><h3>Spell Cast Refused</h3><p>${monsterName} ${spellName}: ${reason}. Nothing spent, no roll.</p></div>`);
  await addEntry(campaignName, {
    type: 'automation blocked',
    characterName: monsterName,
    abilityName: spellName,
    description: `${monsterName} ${spellName} spell attack refused — ${reason}. Zero spend, no roll.`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging spell-attack refusal:', e); });
}

// MA-0276: advisory-path casts (no save, no attack) log their own richer
// ability_use record downstream (buildMonsterSpellCastEntry carries the same
// usesNote) — skipLog prevents the double ability_use pair per spend.
async function spendMonsterSpellUseIfNeeded({ gate, monsterName, spellName, campaignName, skipLog = false }) {
  if (gate.usesMax == null) return null;
  const usesNote = ` ${gate.usesMax}/Day use spent — ${gate.usesMax - gate.used - 1} remaining today (resets at a long rest, GM-enforced for monsters).`;
  await setRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY, { ...gate.storedUses, [spellName]: gate.used + 1 }, campaignName);
  if (!skipLog) {
    await addEntry(campaignName, {
      type: 'ability_use',
      characterName: monsterName,
      abilityName: spellName,
      description: `${monsterName} casts ${spellName} via Spellcasting.${usesNote}`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[MonsterCardModal] Error logging monster spell use spend:', e); });
  }
  return usesNote;
}

// Save-attack spells keep the MA-0003 spell-attributed save routing
// (own dc_type/dc_success); hoisted to keep handleSpellCast branch-free.
function executeMonsterSaveSpellCast({ spell, spellName, action, handleSaveRoll, saveLegCondition = null }) {
  const dcSuccess = spell?.dc?.dc_success === 'none' ? 'none' : 'half';
  // MA-0087: honor the row's authored "(level N version)" upcast on the SAVE
  // leg too (Adult Copper Mind Spike lv4 = 5d8, not the base lv2 3d8) — the
  // MA-0112 base-dice residual. spellDamageFormulaAtLevel falls back to base
  // when the row author no level clause, so every clauseless row is unchanged.
  const castLevel = spellCastLevelFromSpellcasting(action?.description, spellName, spell);
  const formula = spellDamageFormulaAtLevel(spell, castLevel) || spellDamageFormulaAtBaseLevel(spell);
  // MA-0348: damageless save legs (Hold Person) grant the condition parsed
  // off the spell's own text; damage legs stay byte-identical.
  const { saveConditions, conditionDurationNote } = spellSaveLegOutcome(spell, formula, saveLegCondition);
  handleSaveRoll(action, formula, saveConditions, {
    spellName, saveType: spell?.dc?.dc_type || action.save_type, dcSuccess,
    castLevel,
    // MA-0054 (fixpass#1098 FACE [b] update): Spellcasting rows carry no
    // damage_type_primary — a typeless spell passes its honest null here. The
    // downstream no longer launders it: saveProcessing's damage branch refuses
    // formula-bearing contexts without a type loudly (the retired
    // `|| 'Slashing'` tail is gone — census: no monster row casts a typeless
    // damage formula).
    damageType: spell?.damage?.damage_type || null,
    conditionDurationNote,
  });
}

// MA-1150: save-lane check-before-spend refusal (see the handleSpellCast
// call site). A spell-info cast reaches executeBlockSaveRoll with spellInfo
// set, so breathAoeShape is null and an unarmed press ALWAYS ends in the
// MA-0049 no-target refusal — yet handleSpellCast spends its N/Day use at
// :2110 upstream (MA-0005), making the refusal's honest "zero spend" prose
// false. This guard refuses before any spend, reusing the MA-0049 popup/log
// builders byte-identically; armed presses return false and behave exactly
// as before (spend at :2110, then the single-target save prompt).
function refuseUnarmedMonsterSaveCast({ routesToSave, target, monsterName, spellName, campaignName, setPopupHtml }) {
  if (!routesToSave || target?.name) return false;
  setPopupHtml(buildNoTargetRefusalPopup({ monsterName, actionName: spellName }));
  addEntry(campaignName, buildNoTargetRefusalLog({ monsterName, actionName: spellName }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging no-target spell refusal:', e); });
  return true;
}

async function executeMonsterSpellAttackCast({ monsterName, spellName, plan, usesNote, campaignName, handleAttack }) {
  await addEntry(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: spellName,
    description: `${plan.castLog}${usesNote || ''}`,
    timestamp: Date.now(),
  }).catch((e) => { console.error('[MonsterCardModal] Error logging spell-attack cast:', e); });
  handleAttack(spellName, plan.bonus, {
    name: spellName,
    damage_dice_primary: plan.formula,
    damage_type_primary: plan.damageType,
    spell_attack_bonus: plan.bonus,
    range: plan.range,
  });
}

function spellUsesGate(monsterName, action, spellName) {
  const usesMax = extractSpellcastingSpellUses(action.description)[spellName] ?? null;
  const storedUses = getRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY) || {};
  const used = Number(storedUses[spellName]) || 0;
  return { usesMax, used, storedUses, exhausted: usesMax != null && used >= usesMax };
}

// MA-0020: N/Day ability save rows (Aboleth Dominate Mind 2/Day) gate at
// click — exhausted means refusal popup + <slug>_refused log, zero save
// prompts. Spell-cast rows already paid their uses in handleSpellCast
// (MA-0005) so spellInfo rows skip this gate.
function resolveAbilityUsesGate({ action, spellInfo, monsterName, campaignName, setPopupHtml }) {
  const usesGate = spellInfo ? null : monsterAbilitySaveUsesGate(action, getRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY));
  if (!usesGate?.exhausted) return { refused: false, usesGate };
  setPopupHtml(buildAbilitySaveRefusalPopup({ monsterName, useKey: usesGate.useKey, maxUses: usesGate.maxUses }));
  addEntry(campaignName, buildAbilitySaveRefusalLog({ monsterName, useKey: usesGate.useKey, maxUses: usesGate.maxUses }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging ability uses refusal:', e); });
  return { refused: true, usesGate: null };
}

function buildGazeImmunityRefusalPopup({ monsterName, actionName, targetName }) {
  return `<div class="mc-gaze-immunity-refusal"><h3>Immunity — ${actionName}</h3><p>${targetName} is immune to ${monsterName}'s ${actionName} (granted by a previous successful save or a previous effect ending). No save rolled, nothing spent.</p></div>`;
}

// MA-0054: a Spellcasting cast has no authored damage_type on the row —
// prefer the spell's own spells.json damage type (e.g. Shatter Thunder).
function savePrimaryDamageType(spellDamageType, action, getDamageTypesForAction) {
  return spellDamageType || getDamageTypesForAction(action)[0] || null;
}

// MA-0551: composite save-leg rider fork — on an attack+save row whose
// authored secondary dice live inside the save_effect failure clause (Dao
// Earth Burst "Failure: 10 (3d6) Thunder damage."), the SAVE leg adjudicates
// the secondary formula/type — never the fixed attack-hit primary — and the
// secondary transport is suppressed so the save leg rolls it exactly once.
// Non-matching rows (pure-save dual-damage MA-0427, hit-clause secondaries
// MA-0298, cockatrice twins) keep the legacy fields byte-identical.
function resolveSaveLegDamageFields(action, saveDamageFormula, primaryDamageType, actionName) {
  if (!saveLegCarriesSecondaryDamage(action)) {
    // MA-1563: an authored save_damage_dice pool rides the save context as
    // autoDamageFormula/autoDamageDamageType — saveProcessing.applySaveDamage
    // rolls it verbatim (4d6 Poison, halved on success via dc_success).
    // Byte-inert for rows without the keys: legacy formula/type unchanged.
    const saveDamage = parseSaveDamageFields(action);
    if (saveDamage) {
      return {
        autoDamageFormula: saveDamage.dice,
        autoDamageDamageType: saveDamage.damageType ? formatDamageTypes([saveDamage.damageType]) : null,
        ...buildSecondaryDamageTransport(action, actionName),
      };
    }
    return {
      autoDamageFormula: saveDamageFormula,
      autoDamageDamageType: saveDamageFormula && primaryDamageType ? formatDamageTypes([primaryDamageType]) : null,
      ...buildSecondaryDamageTransport(action, actionName),
    };
  }
  const saveFormula = String(action.damage_dice_secondary);
  const saveType = action.damage_type_secondary || primaryDamageType;
  return {
    autoDamageFormula: saveFormula,
    autoDamageDamageType: saveFormula && saveType ? formatDamageTypes([saveType]) : null,
    autoDamageSecondaryFormula: null,
    autoDamageSecondaryName: null,
    autoDamageSecondaryDamageType: null,
  };
}

// MA-1877: same-attack identity gate — campaign lastAttack belongs to THIS
// attacker+target (and, when named, this very action), so a Claw hit or a
// foreign monster's stale hit never arms the rider magnitude.
function riderSnapshotAttackMatches(la, monsterName, targetName, actionName) {
  if (la.attackerName !== monsterName || la.targetName !== targetName) return false;
  const lastAttackName = String(la.attackName || la.actionName || '');
  return !lastAttackName || lastAttackName === String(actionName || '');
}

// MA-1877: click-time damage snapshot for the composite rider-only save chip
// (Demogorgon Tentacle). Armed ONLY when the row carries BOTH attack_bonus
// and the structured save_hp_max_reduce key — a rider-only fork whose damage
// was ALREADY paid (in full, dc_success:"full") by the attack chip resolved
// just before this DC chip was pressed. Identity-gated to the SAME
// attacker + target + action on campaign lastAttack, and requires
// damageApplied:true so a miss (or an unpressed attack) snapshots an honest
// 0 → the consumer logs "No change" via hpMaxReduceService, never a
// fabricated reduction. magnitude = actualDamage (post-resistance applied,
// == finalDamage on clean-AC rigs) → primaryDamage → rawDamage.
function saveRiderAttackDamageSnapshot(action, monsterName, targetName) {
  if (!parseSaveHpMaxReduce(action)) return null;
  if (!isCompositeAttackSaveRow(action)) return null;
  const la = getRuntimeValue('campaign', 'lastAttack');
  if (!la || la.damageApplied !== true) return 0;
  if (!riderSnapshotAttackMatches(la, monsterName, targetName, action.name)) return 0;
  return Number(la.actualDamage || la.primaryDamage || la.rawDamage) || 0;
}

// MA-1878: pruned saveVariant transport stamp (§45 hoist out of
// buildAbilitySaveRollContext, complexity cap) — the GM-picked save-variant
// (MA-1436 chooser lane) rides the INLINE block-save context when the row
// has no area shape (Demogorgon Gaze — fake-Line picker killed by the
// MA-1878 LOS guard, single-target inline is the Bone Naga Serpentine Gaze
// canonical twin). The picker's applySaveVariantClockGrant never sees this
// row (picker never opens), so its te + clock legs ride this pruned stamp
// to the fail-face consumer saveProcessing.grantSaveVariantClause (§511
// fail-face te-grant precedent, MA-0595 zoneTe twin). Byte-inert null for
// every chooserless row (§384 pin).
// LANE 6 (2026-11-29) per-key producer adjudication:
//  - key/label: chooser gate guarantees them (MonsterCardHelpers
//    parseSaveVariantChooser filters v?.key && v?.label && …) — honest
//    pass-through.
//  - te: ABSENCE IS SHAPE-VALID (disk: Demogorgon beguiling/hypnotic and
//    both Satyr variants grant conditions with no te; only confusing
//    carries te) — `?? null` is honest normalization, kept.
//  - conditions: ABSENCE IS SHAPE-VALID (disk: confusing is te-only) —
//    `?? []` is honest normalization, kept.
//  - rounds: absence is a PRODUCER BUG, not a shape — every disk save-
//    variant row authors a finite rounds byte (Demogorgon ×3 rounds:2,
//    Satyr ×2 rounds:10), and the fix#26 consumer refuses non-finite
//    bytes. The lenient `?? null` stamp laundered the hole through
//    transport (null is also the RETIRED Infinity serialization residue)
//    — replaced by LOUD validation: console.error + throw BEFORE the
//    context is built, so a broken variant never reaches the save. The
//    consumer guard stays as the picker-lane sibling — this is producer
//    honesty, not a second defense.
function saveVariantTransportStamp(saveVariant) {
  if (!saveVariant) return null;
  if (!Number.isFinite(saveVariant.rounds)) {
    console.error('[MonsterCardModal] armed save variant without a finite authored rounds clock — refusing to stamp it into transport; got', saveVariant);
    throw new Error('saveVariant requires a finite rounds clock byte');
  }
  return { key: saveVariant.key, label: saveVariant.label, te: saveVariant.te ?? null, conditions: saveVariant.conditions ?? [], rounds: saveVariant.rounds };
}

// eslint-disable-next-line react-refresh/only-export-components
export function buildAbilitySaveRollContext({ monsterName, target, spellName, action, saveType, dcSuccess, saveDamageFormula, saveConditions, usesGate, prerequisite, getDamageTypesForAction, spellDamageType, animalSpiritVariant = null, animalSpiritFortifyHp = null, conditionDurationNote = null, characters = [], saveVariant }) {
  const primaryDamageType = savePrimaryDamageType(spellDamageType, action, getDamageTypesForAction);
  const actionName = spellName || action.name;
  const saveEffect = action?.save_effect ?? null;
  return {
    attackerName: monsterName,
    targetName: target?.name,
    actionName,
    spellName,
    saveDc: action.save_dc,
    saveType,
    dcSuccess,
    // MA-0427: dual-damage block-save rows (Brazen Gorgon Smelting Charge
    // "Failure: 2d8 + 4 Piercing damage plus 3d8 Fire damage") — the authored
    // secondary rides the save context to saveProcessing.applySaveDamage,
    // which rolls it as its own save-damage leg and halves it on a successful
    // save exactly like the primary (dc_success semantics apply to both legs).
    // MA-0551: composite save-leg riders resolved in the shared helper above.
    ...resolveSaveLegDamageFields(action, saveDamageFormula, primaryDamageType, actionName),
    autoDamageName: actionName,
    saveConditions,
    // MA-1878: MA-1436 chooser-lane variant folded onto the inline save
    // context for the fail-face te+clock consumer (stamp + rationale hoisted
    // to saveVariantTransportStamp, §45 ceiling).
    saveVariant: saveVariantTransportStamp(saveVariant),
    // SP-094: carry the full character list (with computedStats) so the save
    // lane's condition-immunity checks (PFEG ward, aura, static, feature) have
    // a real targetStats to consult. Threaded from executeBlockSaveRoll's
    // `characters`. Byte-inert when empty.
    _characters: characters,
    isSpellDamage: !!spellName,
    consumeMemoriesClause: !!prerequisite,
    // MA-0020: spend marker lands at prompt-confirm (saveProcessing); the
    // until-clause rides the condition meta as a GM-enforced durationNote.
    monsterAbilityUse: usesGate ? { useKey: usesGate.useKey, maxUses: usesGate.maxUses, actionName } : undefined,
    conditionDurationNote,
    // MA-0030: authored success-immunity clause (granted at save success in saveProcessing).
    successImmunity: action?.success_immunity || null,
    // MA-0048: authored repeat-save clause (Frightful Presence) — arm the
    // turn-end repeat-save marker at the failed-save seam in saveProcessing.
    repeatSave: action?.repeat_save || null,
    // MA-0501: Cockatrice staged petrify ladder (Restrained → turn-END repeat
    // save → Petrified, CLASS-5 indefinite per the 2026-11-29 lane-B ruling —
    // no expiration clock) — arm for the saveProcessing failed-save seam.
    stagedPetrify: parseStagedPetrifyClause(action),
    // MA-0038: authored failed-save concentration-disadvantage clause
    // (Cloud of Insects) — te producer arm for saveProcessing on a fail.
    concentrationDisadvantage: parseConcentrationDisadvantageClause(saveEffect),
    // MA-0073: authored failed-save speed-halved clause (Scorching Sands) —
    // speed_half te producer arm for saveProcessing on a fail.
    speedHalf: parseSpeedHalfClause(saveEffect),
    // MA-0093: authored failed-save subtract-die debuff clause (Giggling
    // Magic) — giggling_magic_debuff te producer arm for saveProcessing.
    subtractDebuff: parseSubtractDieClause(saveEffect),
    // MA-0104: authored failed-save demiplane-transport clause (Banish) —
    // banished_demiplane te producer arm for saveProcessing on a fail.
    demiplaneTransport: parseBanishTransportClause(saveEffect),
    // MA-0107: authored failed-save dream-plane banishment clause (Adult Gold
    // Dragon lair action) — lair_dream_plane te producer arm for
    // saveProcessing on a fail (MA-0104 shape).
    dreamPlaneBanishment: parseDreamPlaneBanishClause(saveEffect),
    // MA-0115: authored failed-save AC-penalty clause (Noxious Miasma
    // "−2 penalty to AC until the end of its next turn") — ac_penalty te
    // producer arm for saveProcessing on a fail (MA-0073 shape).
    acPenaltyClause: parseAcPenaltyClause(saveEffect),
    // MA-0146: authored failed-save speed-zero clause (Adult White Dragon
    // Freezing Burst "the target's Speed is 0 until the end of the target's
    // next turn") — speed_zero producer arm for saveProcessing on a fail
    // (MA-0073 shape; the sphere row normally routes through the radius
    // picker, which carries its own speedZeroClause seam).
    speedZeroClause: parseSpeedZeroClause(saveEffect),
    // MA-0711: Faerie Dragon Euphoria Breath — the MA-0087 slowed-clause rider
    // on the INLINE block-save seam. The row is shapeless ("within 5 feet" in
    // prose, no range field) so breathAoeShape is null and the picker never
    // opens (§159/§211) — MA-0087's grant route was picker-only, this arm is
    // its inline gap fixed in the MA-0146 speedZeroClause both-seams twin
    // shape: the SAME parseSlowedClauses output (no_reactions here) rides the
    // save context and saveProcessing.applyFailedSaveClauseGrants grants the
    // registered te(s) on a failed save with ONE §37 clock. Byte-inert null
    // for every clauseless row; picker rows keep their own setConePicker
    // slowedClauses seam byte-identical (fire() never runs for them).
    slowedClauses: parseSlowedClauses(saveEffect),
    // MA-0875: failed-save THP grant clause (Gnoll Demoniac Hunger of
    // Yeenoghu "the gnoll or a creature of its choice it can see gains 10
    // Temporary Hit Points") on the INLINE block-save seam — the same parse
    // rides the save context and saveProcessing.grantFailedSaveTempHp grants
    // it on the ATTACKER via tempHpService replace-if-larger (MA-0275
    // Fortify producer twin; self-grant default, chooser GM-enforced).
    // Byte-inert null for every clauseless row; Cube rows normally route
    // the picker (its own tempHpGrant seam), so fire() rarely sees this arm.
    tempHpGrant: parseTempHpGrantClause(saveEffect),
    // MA-0751: Fomorian Warping Hex — "The target gains 1 Exhaustion level."
    // exhaustion is LEVEL-based (stackable to 6), so it lives OUTSIDE the
    // canonical CONDITIONS word list and extractConditionsFromSaveEffect can
    // never carry it (§239 fingerprint); this arm rides the parsed level on
    // the INLINE block-save context (MA-0711 slowedClauses twin shape) to
    // saveProcessing.applyFailedSaveClauseGrants, which stacks the level(s)
    // onto the victim's canonical runtime exhaustionLevel storage with a
    // `condition applied` grant log. Byte-inert null for every clauseless
    // row; picker rows keep their own setConePicker seams byte-identical.
    exhaustionLevel: parseExhaustionLevelClause(saveEffect),
    // MA-0275: Animal Spirit GM-chosen variant (chooser at chip-click;
    // 'fortify' | 'marked_as_prey' | 'pesky_swarm' | null) — producer arm
    // for the EITHER-outcome grant in saveProcessing.
    animalSpiritVariant,
    animalSpiritFortifyHp,
    // MA-0352: authored HP-threshold kill clause (Banshee Deathly Wail —
    // "If the target has 25 Hit Points or fewer, it drops to 0 Hit Points")
    // — numeric threshold arm for the failed-save threshold-kill seam in
    // saveProcessing.applySaveDamage. Byte-inert null for every clauseless row.
    hpThresholdKill: parseHpThresholdKillClause(action),
    // MA-0367: Infernal Glaive structured wound key — infernal_wound te
    // producer arm for the saveProcessing/save-result failed-save seams
    // (block-save path; combo attack+save rides buildSaveOptions).
    infernalWound: parseInfernalWoundClause(action),
    // MA-0639: Drow Hand Crossbow fail-margin rider ({failsBy, also}) —
    // structured-key arm for the failed-save margin check in
    // saveProcessing.applyDamagelessSaveConditions (save chips ride this
    // context). Byte-inert null for every row without save_margin.
    saveMargin: parseSaveMarginClause(action),
    // MA-1547: Succubus Draining Kiss save-path HP-max drain rider — the
    // structured save_hp_max_reduce:{equal_to:"damage"} key (§1096 twin of
    // MA-1489's attack-lane hit_hp_max_reduce) rides the INLINE block-save
    // context to saveProcessing.applySaveDamage, which reduces the victim's
    // max HP by the damage TAKEN on BOTH faces via hpMaxReduceService
    // (half-floored success damage already folded via dc_success:"half").
    // Byte-inert null for every save row without the key.
    saveHpMaxReduce: parseSaveHpMaxReduce(action),
    // MA-1639: Vampire Bite attacker-recover rider — the structured
    // save_attacker_recover:{equal_to:"damage"} key rides the INLINE
    // block-save context to saveProcessing.applySaveAttackerRecoverLeg,
    // which heals the ATTACKER (cs currentHp via the canonical
    // applyHealingToTarget choke point) by the SAME riderDamage the
    // save_hp_max_reduce drain rider consumed ("equal to that amount" —
    // disk RAW). Byte-inert null for every save row without the key.
    saveAttackerRecover: parseSaveAttackerRecover(action),
    // MA-1847: Apep Devour the Boat save-path no-heal rider — the structured
    // save_target_effect:"no_healing" key rides the INLINE block-save context
    // (MA-1547/MA-1639 §233 save-rider grammar, MA-0016 hit-lane twin) to
    // saveProcessing.applyFailedSaveClauseGrants, which registers the te
    // sourced from the attacker with ONE anchored clock (§38 — fires at the
    // attacker's NEXT turn-start = RAW exact) and logs the grant. Healing
    // refuses downstream at the canonical healingBlock choke points (MA-0556
    // heal lane live — only the save-lane GRANT was missing). Byte-inert
    // null for every save row without the key; success face grants nothing.
    saveTargetEffect: parseSaveTargetEffect(action),
    // MA-1877: Demogorgon Tentacle — click-time snapshot of the damage the
    // SAME-action attack chip just paid (lastAttack.actualDamage/primaryDamage),
    // the magnitude the fail-only max-HP-reduce rider consumes on the save-FAIL
    // face (RAW "reduced by an amount equal to the damage taken" + §87
    // dc_success:"full" = damage always paid, rider gated). Required because
    // stampNpcSaveLastAttack/stampPlayerSaveLastAttack REPLACE campaign
    // lastAttack with a save descriptor BEFORE applySaveOutcome runs — by
    // grant time the attack damage is gone from lastAttack. Armed ONLY on
    // composite rows carrying the structured save_hp_max_reduce key
    // (MA-1547/MA-1489 structured-key-only precedent, identity-gated to the
    // same attacker+target+action); byte-inert null for every other row.
    saveRiderAttackDamage: saveRiderAttackDamageSnapshot(action, monsterName, target?.name),
    // MA-0374: Beholder Eye Rays — the picked ray's structured grant spec
    // (te_grants/clock_rounds/ladder/zero_hp_clause) rides the save context
    // for the saveProcessing failed-save dispatcher + zero-HP advisory.
    // Byte-inert null for every row without an authored rays[] picker.
    eyeRay: parseEyeRayGrant(action),
  };
}

function buildMonsterSpellRefusalEntry({ monsterName, spellName, usesMax }) {
  return {
    type: 'automation blocked',
    characterName: monsterName,
    abilityName: spellName,
    description: `${monsterName} has already cast ${spellName} today (${usesMax}/Day) — ${spellName} refused. Uses reset at a long rest; GM-enforced for monsters.`,
    timestamp: Date.now(),
  };
}

function resolveTwoHandedVariantSelection({ popupHtml, decision, monsterName, campaignName, setPopupHtml }) {
  const offer = popupHtml?.twoHandedVariantOffer;
  if (!offer || popupHtml?.twoHandedVariantResolved) return;
  const attackPopupSnapshot = popupHtml;
  if (decision === 'two-handed') {
    const autoDamage = attackPopupSnapshot.autoDamage
      ? { ...attackPopupSnapshot.autoDamage, formula: offer.formula, twoHandedChoice: 'two-handed' }
      : attackPopupSnapshot.autoDamage;
    addEntry(campaignName, buildTwoHandedVariantSelectLog({ monsterName, offer, hands: 'two-handed' }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging two-handed variant selection:', e); });
    setPopupHtml({ ...attackPopupSnapshot, autoDamage, twoHandedVariantResolved: 'two-handed' });
    return;
  }
  if (decision === 'one-handed') {
    const autoDamage = attackPopupSnapshot.autoDamage
      ? { ...attackPopupSnapshot.autoDamage, twoHandedChoice: 'one-handed' }
      : attackPopupSnapshot.autoDamage;
    addEntry(campaignName, buildTwoHandedVariantSelectLog({ monsterName, offer, hands: 'one-handed' }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging one-handed variant selection:', e); });
    setPopupHtml({ ...attackPopupSnapshot, autoDamage, twoHandedVariantResolved: 'one-handed' });
  }
}

// MA-0855: GM-adjudicated condition-choice rider (monsters.json hit_choice,
// e.g. Githzerai Psion Psychic Warp — "the githzerai's choice of (A) Charmed
// … or (B) Prone"). MA-0325 two-handed offer-on-result mirror, but the choice
// selects WHICH CONDITION to grant rather than which damage dice. On pick the
// chosen condition is written to the target via the canonical activeConditions
// + activeConditionMeta runtime channel (single merged setRuntimeObject so the
// two keys never race per §39) with source attribution + dc:null, and ONE
// `condition applied` + ONE `hit_choice_selected` log fires naming both options
// and the GM's pick. The UNCHOSEN option is NEVER granted, and an unpicked
// Done grants nothing extra (logUnpickedVariantDefaults records the honest
// advisory). Over-granting Charmed+Prone together is RAW-wrong and never a
// silent default here. Resolved decisions cannot re-fire (MA-0325 guardrail).
function grantHitChoiceCondition({ targetName, decision, monsterName, campaignName }) {
  const currentConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
  const newConditions = currentConditions.some(c => String(c).toLowerCase() === decision)
    ? [...currentConditions]
    : [...currentConditions, decision];
  const existingMeta = getRuntimeValue(targetName, 'activeConditionMeta', campaignName) || {};
  const newMeta = { ...existingMeta, [decision]: { ...(existingMeta[decision] || {}), source: monsterName, dc: null } };
  setRuntimeObject(targetName, { activeConditions: newConditions, activeConditionMeta: newMeta }, campaignName);
  window.dispatchEvent(new CustomEvent('combat-summary-updated'));
}

function resolveHitChoiceSelection({ popupHtml, decision, monsterName, campaignName, setPopupHtml, getTarget }) {
  const offer = popupHtml?.hitChoiceOffer;
  if (!offer || popupHtml?.hitChoiceResolved) return;
  if (!Array.isArray(offer.options) || !offer.options.includes(decision)) return;
  const attackPopupSnapshot = popupHtml;
  const target = getTarget ? getTarget() : null;
  const targetName = target?.name || attackPopupSnapshot.targetName || attackPopupSnapshot.autoDamage?.targetName;
  if (!targetName) return;
  grantHitChoiceCondition({ targetName, decision, monsterName, campaignName });
  const autoDamage = attackPopupSnapshot.autoDamage
    ? { ...attackPopupSnapshot.autoDamage, hitChoice: 'selected' }
    : attackPopupSnapshot.autoDamage;
  addEntry(campaignName, buildHitChoiceAppliedLog({ monsterName, offer, chosen: decision, targetName }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging hit choice condition:', e); });
  addEntry(campaignName, buildHitChoiceSelectedLog({ monsterName, offer, chosen: decision, targetName }))
    .catch((e) => { console.error('[MonsterCardModal] Error logging hit choice selection:', e); });
  setPopupHtml({ ...attackPopupSnapshot, autoDamage, hitChoiceResolved: decision });
}

// MA-0436: band advisory for the chosen RANGED mode (gridless-lenient,
// playbook §42): measures token distance against the authored "N/M" band only
// when a map places both tokens; the mode CHOICE is the enforced part.
function buildRangedBandNote({ offer, mapData, monsterName, target }) {
  if (!offer?.normalFt) return null;
  if (!mapData || !target) return `Range band ${offer.range} ft — no map position: advisory (GM-enforced).`;
  const attackerPlaced = (mapData.placedItems || []).find(i => i.name === monsterName) || null;
  const targetPos = resolveTargetGridPos(mapData, target, attackerPlaced);
  if (!attackerPlaced || !targetPos) return `Range band ${offer.range} ft — tokens unplaced: advisory (GM-enforced).`;
  const distanceFt = Math.round(getDistanceFeet({ gridX: attackerPlaced.gridX, gridY: attackerPlaced.gridY }, targetPos));
  if (distanceFt <= offer.normalFt) return `Distance ${distanceFt} ft — within normal range (${offer.normalFt} ft).`;
  if (distanceFt <= offer.longFt) return `Distance ${distanceFt} ft — long range (${offer.normalFt}/${offer.longFt} ft): disadvantage GM-enforced.`;
  return `Distance ${distanceFt} ft — beyond ${offer.longFt} ft: out of range, GM-enforced.`;
}

function resolveRangedVariantSelection({ popupHtml, decision, monsterName, campaignName, setPopupHtml, mapData, getTarget }) {
  const offer = popupHtml?.rangedVariantOffer;
  if (!offer || popupHtml?.rangedVariantResolved) return;
  const attackPopupSnapshot = popupHtml;
  if (decision === 'ranged') {
    const autoDamage = attackPopupSnapshot.autoDamage
      ? { ...attackPopupSnapshot.autoDamage, formula: offer.formula, rangedChoice: 'ranged' }
      : attackPopupSnapshot.autoDamage;
    const rangeNote = buildRangedBandNote({ offer, mapData, monsterName, target: getTarget?.() });
    addEntry(campaignName, buildRangedVariantSelectLog({ monsterName, offer, mode: 'ranged', rangeNote }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging ranged variant selection:', e); });
    setPopupHtml({ ...attackPopupSnapshot, autoDamage, rangedVariantResolved: 'ranged' });
    return;
  }
  if (decision === 'melee') {
    const autoDamage = attackPopupSnapshot.autoDamage
      ? { ...attackPopupSnapshot.autoDamage, rangedChoice: 'melee' }
      : attackPopupSnapshot.autoDamage;
    addEntry(campaignName, buildRangedVariantSelectLog({ monsterName, offer, mode: 'melee' }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging melee variant selection:', e); });
    setPopupHtml({ ...attackPopupSnapshot, autoDamage, rangedVariantResolved: 'melee' });
  }
}

// An unpicked popup Done records the default variant so every variant
// resolution logs its choice (MA-0325 one-handed, MA-0436 melee). MA-0855:
// a condition-choice row records the honest undecided advisory and grants
// NOTHING — never both options as a silent default.
function logUnpickedVariantDefaults({ campaignName, monsterName, autoDamage }) {
  if (autoDamage.twoHandedVariantOffer && autoDamage.twoHandedChoice === 'one-handed-default') {
    addEntry(campaignName, buildTwoHandedVariantSelectLog({ monsterName, offer: autoDamage.twoHandedVariantOffer, hands: 'one-handed', defaulted: true }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging two-handed default:', e); });
  }
  if (autoDamage.rangedVariantOffer && autoDamage.rangedChoice === 'melee-default') {
    addEntry(campaignName, buildRangedVariantSelectLog({ monsterName, offer: autoDamage.rangedVariantOffer, mode: 'melee', defaulted: true }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging ranged variant default:', e); });
  }
  if (autoDamage.hitChoiceOffer && autoDamage.hitChoice === 'undecided-default') {
    addEntry(campaignName, buildHitChoiceAdvisoryLog({ monsterName, offer: autoDamage.hitChoiceOffer, targetName: autoDamage.targetName || null }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging hit choice undecided:', e); });
  }
}

function MonsterAttackPopup({ popupHtml, campaignName, monsterName, setPopupHtml, onQuickRoll, onChargeBonus, onChargeBonusDecline, onTwoHandedVariant, onRangedVariant, onHitChoice }) {
  // The wrapper stays mounted while the stat modal is open and ONLY the
  // popup unmounts on close (GK 2026-11-17 guarded close-focus): Popup's
  // close-restore tier uses this wrapper as its stamped tabindex="-1"
  // fallback host (overlay.parentElement) — if the gate lived here, the
  // host would detach in the same commit as the guarded face and the
  // stranded-only restore would stand down, stranding focus on BODY.
  return (
    <div onClick={(e) => e.stopPropagation()}>
      {popupHtml && (
        <AttackResultPopup
          popupHtml={popupHtml}
          onClose={() => setPopupHtml(null)}
          campaignName={campaignName}
          attackerName={monsterName}
          setPopupHtml={setPopupHtml}
          onQuickRoll={popupHtml.waitingForPlayerSave ? () => onQuickRoll(popupHtml.promptId, popupHtml.targetName, popupHtml.saveType, popupHtml.saveDc) : undefined}
          onChargeBonus={onChargeBonus}
          onChargeBonusDecline={onChargeBonusDecline}
          onTwoHandedVariant={onTwoHandedVariant}
          onRangedVariant={onRangedVariant}
          onHitChoice={onHitChoice}
        />
      )}
    </div>
  );
}

// First-press map-race gate (2026-11-20 CCC backlog): the active-map doc
// fetches async on mount, and handleAttack measures range/cover from that
// snapshot — a chip pressed inside the fetch window measured gridless and
// rolled plain NORMAL past the normal-band. `mapPending` is true from the
// FIRST render whenever mapName is set (lazy init — no pre-effect window) and
// settles on resolve OR reject, so a rejected fetch never leaves the modal
// permanently dead. No active map ⇒ nothing to await ⇒ never pending. The
// attack chip renders inert while pending (MonsterAction AttackChip) and
// handleAttack refuses the same press at precondition time (backstop for the
// indirect lanes). Hoisted to a hook: MonsterCardModal sits at the
// max-statements ceiling (playbook §EffectAdder complexity precedent).
function useActiveMapFetch(campaignName, mapName) {
  const [mapData, setMapData] = useState(null);
  const [mapPending, setMapPending] = useState(() => Boolean(mapName));
  useEffect(() => {
    if (!mapName) {
      setMapData(null);
      setMapPending(false);
      return;
    }
    setMapPending(true);
    // Stale-settle guard: a mid-session mapName swap must never let the older
    // fetch clear the newer fetch's pending flag.
    let live = true;
    mapsService.loadMapData(campaignName, mapName).then(
      (data) => {
        if (!live) return;
        setMapData(data);
        setMapPending(false);
      },
      () => {
        if (!live) return;
        setMapData(null);
        setMapPending(false);
      },
    );
    return () => { live = false; };
  }, [campaignName, mapName]);
  return [mapData, mapPending];
}

// Item 4 handout lane: the printed paper face of THIS modal's monster — the
// same monsters.json row the interactive card runs, rendered through the
// shared stat-block print layout. Null while closed; zero state writes.
function MonsterPrintPreview({ open, monster, monsterName, campaignName, onClose }) {
  if (!open || !monster) return null;
  return (
    <HandoutPreview
      label={`Monster Stat Card — ${monsterName}`}
      campaignName={campaignName}
      onClose={onClose}
    >
      <MonsterStatCard monster={monster} />
    </HandoutPreview>
  );
}

function MonsterCardModal({ monster, onClose, campaignName, creatures, creatureName, mapName, characters, onTargetChange, isLocalhost, isPlayerSummoned, imageUrl }) {
  const monsterName = creatureName || monster?.name || 'Monster';
  const creatureTempHp = getRuntimeValue(monsterName, 'tempHp', campaignName) || 0;
  const fallbackCsRef = useRef(null);
  const [mapData, mapPending] = useActiveMapFetch(campaignName, mapName);
  const [evasionSelection, setEvasionSelection] = useState(null);
  // Item 4 handout lane: header Print Card opens the paper preview portal.
  // Pure per-client display flags (useHandoutPreview) — printing never
  // touches the store; stable callback identities feed MonsterCardBody's
  // content memo without churn.
  const printCard = useHandoutPreview();
  const [showAllyModal, setShowAllyModal] = useState(false);
  const [allyModalCreatures, setAllyModalCreatures] = useState([]);
  const currentAllies = resolveCurrentAllies(useRuntimeValue(monsterName, 'selectedAllies', campaignName), monsterName);
  const pendingSaveRef = useRef(null);

  useEffect(() => {
    if (creatures) return;
    getCombatContext(campaignName).then(cs => {
      if (cs) fallbackCsRef.current = cs;
    });
  }, [creatures, campaignName]);

  const storedTargetEffects = useRuntimeValue('campaign', 'targetEffects');
  const allTargetEffects = useMemo(() => storedTargetEffects ?? [], [storedTargetEffects]);
  const monsterTargetEffects = allTargetEffects.filter(te => te.target === (creatureName || monster?.name));
  const inspiringMoveNoOA = useRuntimeValue(monsterName, 'inspiringMovementNoOA', campaignName);
  const remarkableNoOA = useRuntimeValue(monsterName, 'remarkableAthleteNoOA', campaignName);
  const monsterCharacter = characters?.find(c => c.name === monsterName);
  const speedyOpportunityDisadvantage = hasMonsterPassive(monsterCharacter, 'opportunity_attacks_disadvantage');
  const speedyDifficultTerrainIgnore = hasMonsterPassive(monsterCharacter, 'ignore_difficult_terrain_on_dash');
  const shieldOfFaithBonus = computeShieldOfFaithBonus(getRuntimeValue(monsterName, 'activeBuffs') || []);
  const monsterSpellUses = useRuntimeValue(monsterName, MONSTER_SPELL_USES_KEY, campaignName);
  const monsterReactionUses = useRuntimeValue(monsterName, MONSTER_REACTION_USES_KEY, campaignName);
  // MA-0021: legendary uses map + round+turn latch subscription (header
  // counter reads used/max; the latch gates one-expend-per-turn server-side).
  const monsterLegendaryUses = useRuntimeValue(monsterName, 'monsterLegendaryUses', campaignName);
  // MA-0031: recharge map + cone picker overlay state (breath-weapon AoE).
  const monsterRecharge = useRuntimeValue(monsterName, MONSTER_RECHARGE_KEY, campaignName);
  const [conePicker, setConePicker] = useState(null);
  const [animalSpiritChooser, setAnimalSpiritChooser] = useState(null);
  const [saveVariantChooser, setSaveVariantChooser] = useState(null);
  // MA-1020: shape-shift form chooser state (Imp "Shape-Shift") — chip press
  // opens the MA-0275-byte-shape chooser; one row click resolves the stamp.
  const [shapeShiftChooser, setShapeShiftChooser] = useState(null);

  const monsterSensesArray = useMemo(() => {
    if (!monster?.senses) return null;
    const senses = [];
    const senseMap = {
      blindsight: 'Blindsight',
      darkvision: 'Darkvision',
      truesight: 'Truesight',
      tremorsense: 'Tremorsense',
    };
    for (const [key, value] of Object.entries(monster.senses)) {
      const label = senseMap[key];
      if (label && value != null) {
        senses.push({ name: label, value: `${value} ft.` });
      }
    }
    return senses.length > 0 ? senses : null;
  }, [monster]);

  const handleAllyModalOpen = () => {
    const combatSummary = getCombatSummary(campaignName);
    const targets = combatSummary?.creatures?.map(c => ({
      name: c.name,
      type: c.type,
      currentHp: c.currentHp,
      maxHp: c.maxHp,
    })) || [];
    setAllyModalCreatures(targets);
    setShowAllyModal(true);
  };

  const handleAllyModalConfirm = async (selectedAllies) => {
    setShowAllyModal(false);
    setRuntimeValue(monsterName, 'selectedAllies', selectedAllies, campaignName);
    await addEntry(campaignName, {
      type: 'ability_use',
      characterName: monsterName,
      abilityName: 'Ally Selection',
      description: `${monsterName} selected allies: ${selectedAllies.join(', ')}`,
      timestamp: Date.now(),
    }).catch((e) => { console.error('[MonsterCardModal] Error logging ally selection:', e); });
  };

  const handleAllyModalCancel = () => {
    setShowAllyModal(false);
  };

  const { popupHtml, setPopupHtml, rollAttack, rollDamage, rollAbilityCheck, rollSavingThrow, rollSkillCheck, rollInitiative, quickRollPlayerSave } = useLoggedDiceRoll(
    monsterName,
    campaignName,
    {
        autoDamageSource: monsterName,
        autoDamageRoll: async (autoDamage, isCrit) => {
          if (!autoDamage) {
            logBlockedDamageRoll(campaignName, monsterName, monsterName, null);
            setPopupHtml(null);
            return;
          }
          const target = getTarget();
          const wasCrit = isCrit || autoDamage.isAutoCrit;
          const result = resolveAutoDamageResult(autoDamage.formula, wasCrit);
          if (result) {
            const context = {
              damageType: autoDamage.damageType,
              targetName: target?.name,
              attackerName: autoDamage.attackerName || monsterName,
              isAutoCrit: wasCrit,
            };
            if (autoDamage.saveDc != null) {
              context.saveDc = autoDamage.saveDc;
              context.saveType = autoDamage.saveType;
              context.dcSuccess = autoDamage.dcSuccess;
            }
            // MA-0298: combo attack+save legs carry the trap arm + fail
            // conditions + repeat-save clause to the save-result seam.
            Object.assign(context, comboTrapArmsFrom(autoDamage));
            if (autoDamage.secondaryFormula) {
              context.autoDamageSecondaryFormula = autoDamage.secondaryFormula;
              context.autoDamageSecondaryName = autoDamage.secondaryName || autoDamage.name;
              context.autoDamageSecondaryDamageType = autoDamage.secondaryDamageType;
              // MA-0889: rider condition rides the damage context; the plain
              // consumer gates on the resolved lastAttack.forcedMode.
              context.secondaryCondition = autoDamage.secondaryCondition ?? null;
            }
            if (autoDamage.overchannelActive) {
              context.overchannelActive = autoDamage.overchannelActive;
              context.overchannelUseCount = autoDamage.overchannelUseCount;
              context.overchannelSpellLevel = autoDamage.overchannelSpellLevel;
            }
            if (autoDamage.hitClause) {
              context.hitClause = autoDamage.hitClause;
            }
            logUnpickedVariantDefaults({ campaignName, monsterName, autoDamage });
            // CLA-066: AWAITED base leg — an un-awaited fire-and-forget
            // rollDamage races the rider's awaited write (un-awaited writes in
            // one tick lose all but last, §39/§40): the rider applied its −N to
            // a stale cs snapshot and the base damage vanished from cs. The
            // rider leg never awaits its rollDamage, so awaiting here keeps
            // strict base→rider POST ordering byte-identical elsewhere.
            await rollDamage({ name: autoDamage.name, formula: autoDamage.formula, total: result.total, rolls: result.rolls, modifier: result.modifier, context: context });
            // CLA-036 lane (b): hit-confirmed Bestial Fury Hunter's Mark rider —
            // separate 1d6 Force leg + own roll-damage/hp_change log, once per
            // companion per round (MA-0007 charge-bonus separate-leg template).
            // Byte-inert when the auto-damage carries no Fury marker.
            await resolveBestialFuryMarkStrike({ campaignName, monsterName, autoDamage, rollDamage })
              .catch((e) => { console.error('[MonsterCardModal] Error resolving Bestial Fury mark rider:', e); });
            // CLA-066 lane (b): hit-confirmed Create Thrall Hex rider — separate
            // extra-Psychic leg + own roll-damage/hp_change log, once per thrall
            // per round (CLA-036 separate-leg template). Byte-inert when the
            // auto-damage carries no thrall-hex marker.
            await resolveCreateThrallRiderHit({ campaignName, monsterName, autoDamage, rollDamage })
              .catch((e) => { console.error('[MonsterCardModal] Error resolving Create Thrall Hex rider:', e); });
          } else {
            logBlockedDamageRoll(campaignName, monsterName, autoDamage.name || monsterName, autoDamage.formula);
          }
          setPopupHtml(null);
        },
       characters,
     }
  );

  const getAttackerCreature = useCallback(() => {
    if (creatures) {
      return findCreatureByName({ creatures }, monsterName);
    }
    const cs = fallbackCsRef.current;
    return cs ? findCreatureByName(cs, monsterName) : null;
  }, [creatures, monsterName]);

  const getTarget = useCallback(() => {
    if (!creatures) {
      const cs = fallbackCsRef.current;
      return cs ? getTargetFromAttacker(cs, monsterName) : null;
    }
    const attacker = findCreatureByName({ creatures }, monsterName);
    if (!attacker || !attacker.targetName) return null;
    return creatures.find(c => c.name === attacker.targetName) || null;
  }, [creatures, monsterName]);

  const getDamageTypesForAction = useCallback((action) => {
    const types = [];
    if (action.damage_type_primary) {
      types.push(action.damage_type_primary);
    }
    if (action.damage_type_secondary) {
      types.push(action.damage_type_secondary);
    }
    if (types.length === 0) {
      types.push(...extractDamageTypes(action.description));
    }
    return types;
  }, []);

  const handleAttack = async (name, bonus, action, oaContext) => {
    // MA-0294: recharge gate on ATTACK-roll rows (Ape Rock Recharge 6) —
    // mirrors the block-save seam exactly: a spent row refuses with popup +
    // `<action-slug>_refused (not recharged)` log, zero roll zero spend;
    // gate-bearing rows spend the recharge on fire (same MONSTER_RECHARGE_KEY
    // semantics; turn-start d6 recovery already rides rollMonsterRecharges
    // via the turnStartEffects seam for spent markers). Gateless rows and
    // synthesized spell-attack actions (no recharge) are byte-inert.
    const recharge = rechargeRefusalOnSpent({ action, spellInfo: null, monsterName, campaignName, setPopupHtml });
    if (recharge.refused) return;
    // OA explicit-target law: a live pending-trigger marker pins the roll to
    // the MARKED MOVER regardless of the card's armed target-select (the move
    // that provoked the reaction IS the attack's occasion). Normal chip
    // presses (oaContext === null) keep resolution-time arming untouched.
    const target = resolvePressTarget(oaContext, getTarget);
    if (attackPressPreconditionRefused({ actionName: name, target, monsterName, allTargetEffects, setPopupHtml, mapMeasurePending: mapPending, isOaPress: !!oaContext })) return;

    // CLA-036 lane (a): Bestial Fury double-strike economy — the Fury-stamped
    // Beast's Strike chip consumes one of the command's 2 strikes per press;
    // a third press in the round refuses (popup + bestial_fury_refused log,
    // zero roll). Unstamped rows are byte-inert passthroughs.
    if (resolveBestialFuryStrikeGate({ campaignName, monsterName, action, setPopupHtml })) return;

    // MA-0687: attack-row target_prerequisite gate — previously SAVE-chip-only
    // (handleSaveRoll). Reuses evaluateTargetPrerequisiteGate (MA-0019 helpers
    // shape): target failing the authored eligibility (Elephant Stomp — "one
    // prone creature") refuses BEFORE any roll with refusal popup +
    // `<action-slug>_refused` log, zero roll zero damage. Rows without the
    // structured field are byte-inert.
    const prerequisiteGate = evaluateTargetPrerequisiteGate({ action, target, monsterName, campaignName, getRuntimeValue });
    if (!prerequisiteGate.satisfied) {
      setPopupHtml(prerequisiteGate.popupHtml);
      addEntry(campaignName, prerequisiteGate.refusalLog)
        .catch((e) => { console.error('[MonsterCardModal] Error logging attack prerequisite refusal:', e); });
      return;
    }

    const primaryDamageType = action?.damage_type_primary ? [action.damage_type_primary] : [];
    // RAW range token (structured reach/range or authored prose; dual notation
    // kept intact for computeMapRangeState → rangePairToFeet). attackRangeFt is
    // the NORMAL-band feet for melee discriminators — null when nothing is
    // derivable, which stays LENIENT (never a fabricated 30 ft band).
    const attackRange = resolveAttackRange(action);
    const attackRangeFt = rangeToFeet(attackRange);
    const isMeleeAttack = isMeleePressRange(attackRangeFt);

    const { grazeDamage, grazeAbilityMod } = computeGrazeSettings(isMeleeAttack, monsterCharacter);
    const { targetComputed, resistanceNotice } = resolveTargetDefense(target, creatures, primaryDamageType);

    const attackerConditions = extractConditionKeys(getAttackerCreature());
    const targetConditions = extractConditionKeys(target);

    const targetSaveModifiers = resolveTargetSaveModifiers(target, targetComputed);

    const attackerEffects = computeConditionEffects({ conditions: attackerConditions, saveModifiers: targetSaveModifiers, targetEffects: monsterTargetEffects, attackerSenses: monsterSensesArray })
    if (resolveAttackerActionBlock(attackerConditions, monsterTargetEffects, campaignName, monsterName, name)) return;

    const targetEffectData = buildTargetEffectData({ target, targetConditions, targetSaveModifiers, allTargetEffects, campaignName, getAttackerCreature, attackerSenses: monsterSensesArray, characters, isOpportunityAttack: !!oaContext });

    const effectiveBonus = bonus + (targetEffectData.riderAttackBonus || 0);

    const forcedMode = combineAttackModes(attackerEffects, targetEffectData, attackRangeFt, target?.name);

    const isMelee = isMeleeAttack
    const isAutoCrit = isMelee && targetEffectData.autoCritWithin5ft

    // Spatial measure for the press — resolution-time token positions for
    // every NORMAL chip (byte-identical law), trigger-moment adjacency for a
    // pending OA (the marker itself IS the proof; see resolvePressSpatialState).
    const { isAutoMiss, rangeReason, rangeForcedMode, coverAcBonus, coverLevel, coverReason } =
      resolvePressSpatialState({ oaContext, mapData, target, monsterName, attackRange, characters, campaignName });

    // MA-0294: recharge fire-spend, mirroring the save-path picker-open
    // spend (CLA-384) — same map-write recipe, only for gate rows.
    if (recharge.gate) {
      spendMonsterRecharge({ monsterName, action, campaignName })
        .catch((e) => { console.error('[MonsterCardModal] Error spending attack recharge:', e); });
    }

    // MA-0658: Invisibility attack ender — RAW "until it attacks": an
    // attack rolled by a monster carrying its OWN self-buff te `invisible`
    // drops the te + cancels its merged clock with an `invisible_ended`
    // / ends_on_attack log, before the roll fires. Other monsters/te are
    // byte-inert (self-origin check on source === attacker).
    if (monsterTargetEffects.some(te => te.effect === 'invisible' && te.source === monsterName)) {
      endSelfBuffOnTrigger({ campaignName, monsterName, effectKey: 'invisible', trigger: 'attack', actionName: action?.name })
        .catch((e) => { console.error('[MonsterCardModal] Error ending invisibility on attack:', e); });
    }

    // MA-0655: Duergar Enlarge consumer — te `enlarged` on self (live
    // monsterTargetEffects channel) doubles the PRIMARY dice count of
    // `strength_based:true` attack rows (1d8 + 2 → 2d8 + 2) with a marked
    // log; modifier untouched, crit ×2 still applies downstream as today.
    const enlargedFields = enlargedAttackDamageFields({ monsterTargetEffects, action, name, monsterName, campaignName });

    // bug-monster-attack-lane-never-consults-rage-auras: the Lion rage aura is
    // consulted AFTER every refusal gate above (refused presses never pay an
    // aura fetch) and folded into the condition-derived forcedMode. The sync
    // bearer-census gate keeps the roll's microtask placement byte-identical
    // when no Wild Heart bearer is raging (sibling click→assert contract).
    const lionResolution = hasLionBearerInScene({ mapData, campaignName })
      ? await resolveAndLogMonsterLionAura({ mapData, monsterName, target, actionName: name, campaignName })
      : { aura: null, proximityMeasured: true };
    const lionAura = lionResolution.aura;
    const lionProximityMeasured = lionResolution.proximityMeasured;

    const foldedMode = foldAuraDisadvantage(forcedMode, lionAura);
    const lionAuraReason = lionAuraDisadvantageReason({ foldedMode, lionAura, proximityMeasured: lionProximityMeasured });

    // bug-speedy-oa-disadvantage-inert: fold the marked mover's Agile Movement
    // (Speedy) attribution into this press's chip channels and write the
    // marked ledger row when it applies (hoisted — handleAttack sits at the
    // complexity ceiling). Byte-inert on every non-OA / non-holder press.
    const speedyPress = foldSpeedyOaPress({ oaContext, foldedMode, targetEffectData, lionAuraReason, monsterName, target, actionName: name, campaignName });

    // One-charge law: on a normal press this is a zero-write no-op; on a
    // pending-OA press it logs the trigger provenance and consumes the
    // marker — charging NOTHING (the trigger already spent the reaction).
    consumeOpportunityAttackContext(oaContext, monsterName, campaignName);

    rollAttack(name, effectiveBonus, buildAttackRollOptions({
      action,
      name,
      target,
      monsterName,
      ...enlargedFields,
      primaryDamageType,
      resistanceNotice,
      forcedMode: foldedMode,
      rangeForcedMode,
      isMelee,
      isAutoCrit,
      isAutoMiss,
      rangeReason,
      // 2026-11-04 backlog parity (2cd75b9de PC-lane pattern): the aura reason
      // rides the single-string advantageReason channel so a single-source
      // aura press prints `Disadv (Lion rage aura — …)` instead of the
      // generic `Disadv (conditions)`, and the log row stays consistent with
      // the chip. Multi-source presses stack via disadvantageReasons below.
      // Speedy (Agile Movement) presses share the single-string channel (only
      // one of the two can be the single-source face on an OA; multi-source
      // presses stack in the list) — lion keeps precedence when both apply.
      advantageReason: speedyPress.advantageReason,
      disadvantageReasons: buildDisadvantageReasons({ foldedMode, rangeReason, isAutoMiss, rangeForcedMode, lionAura, lionProximityMeasured, speedyOaReason: speedyPress.speedyReason }),
      coverAcBonus,
      coverLevel,
      coverReason,
      grazeDamage,
      grazeAbilityMod,
      // FT-103 reaction-lane marker (PC OA sheet parity): rides the roll so
      // the damage pipeline skips own-turn-only riders. Absent key on every
      // normal press (byte-identical options object).
      isOpportunityAttackPress: oaContext,
    }));
  };

  // MA-0033: handleSpellCast (useCallback) must not depend on the
  // un-memoized attack seam handler — the ref keeps the callback stable.
  const rollHandlerRef = useRef(null);
  rollHandlerRef.current = handleAttack;

  const handleDamage = (name, formula, damageType, action) => {
    const target = getTarget();
    const wasCrit = popupHtml?.isCrit;
    if (wasCrit && setPopupHtml) setPopupHtml(null);
    const result = wasCrit ? rollExpressionDoubled(formula) : rollExpression(formula);
    if (result) {
      const context = {
        damageType,
        targetName: target?.name,
        attackerName: monsterName,
      };
      // MA-1071 twin: only a real save (DC>0) rides the plain-damage lane —
      // the DC0 decoy must never arm saveDc/saveType/half (MA-0551 >0 convention).
      if (Number(action?.save_dc) > 0) {
        context.saveDc = action.save_dc;
        context.saveType = toAbbr(action.save_type);
        context.dcSuccess = action?.dc_success ?? 'half';
      }
      rollDamage({ name: name, formula: formula, total: result.total, rolls: result.rolls, modifier: result.modifier, context: context });
    } else {
      logBlockedDamageRoll(campaignName, monsterName, name, formula);
    }
  };

  const handleAbilityCheck = (abbr, mod) => {
    const fullName = abilityNameMap[abbr] || abbr.toUpperCase();
    const context = rayDisadvantageContext(abbr === 'str' && hasStrTestDisadvantageOn(monsterTargetEffects, monsterName))
      || bolsterAdvantageContext(hasBolsterAdvantageOn(monsterTargetEffects, monsterName));
    rollAbilityCheck(fullName, mod, context);
  };

  const handleSaveThrow = (ability, mod) => rollSavingThrow(saveAbilityAbbr(ability), mod, bolsterAdvantageContext(hasBolsterAdvantageOn(monsterTargetEffects, monsterName)));

  const handleSkillCheck = (name, mod) => {
    const context = rayDisadvantageContext(name === 'Athletics' && hasStrTestDisadvantageOn(monsterTargetEffects, monsterName))
      || bolsterAdvantageContext(hasBolsterAdvantageOn(monsterTargetEffects, monsterName));
    rollSkillCheck(name, mod, context);
  };

  const handleInitiative = (bonus) => rollInitiative(bonus);

  const handleSaveRoll = useCallback((action, saveDamageFormula, saveConditions, spellInfo) => {
    const target = getTarget();
    // MA-0030: authored success-immunity gate — target already immune to this
    // monster's gaze (te sourced from this monster) → refusal, zero prompt.
    if (gazeImmunityActive({ action, target, monsterName, targetEffects: allTargetEffects })) {
      setPopupHtml(buildGazeImmunityRefusalPopup({ monsterName, actionName: action.name, targetName: target?.name }));
      addEntry(campaignName, buildGazeImmunityRefusalLog({ monsterName, actionName: action.name, targetName: target?.name || 'no target' }))
        .catch((e) => { console.error('[MonsterCardModal] Error logging gaze-immunity refusal:', e); });
      return;
    }
    const gate = evaluateTargetPrerequisiteGate({ action, target, monsterName, campaignName, getRuntimeValue });
    if (!gate.satisfied) {
      setPopupHtml(gate.popupHtml);
      addEntry(campaignName, gate.refusalLog)
        .catch((e) => { console.error('[MonsterCardModal] Error logging prerequisite refusal:', e); });
      return;
    }
    const prerequisite = gate.prerequisite;
    const { refused, usesGate } = resolveAbilityUsesGate({ action, spellInfo, monsterName, campaignName, setPopupHtml });
    if (refused) return;
    // MA-1868: regular-row once-per-turn cooldown (MA-0073 latch reuse) —
    // refuses the SECOND press in the same turn window BEFORE any save is
    // rolled; the stamp rides the successful press and clears at the
    // monster's own turn-start (regainLegendaryUses).
    if (oncePerTurnActionGate({ action, monsterName, campaignName, setPopupHtml })) return;
    // MA-0268: staged_roar row (Androsphinx Roar) — the Nth click resolves
    // ONLY the Nth roar's canonical legs, swapped by the persisted MA-0020
    // spend counter; byte-inert passthrough for every other row (legs hoisted
    // to resolveStageSaveFields for the §45 statement ceiling).
    const { stageAction, stageFormula, stageConditions } = resolveStageSaveFields({ action, usesGate, saveDamageFormula, saveConditions });
    // MA-0275: Animal Spirit variant trio — open the form chooser before any
    // save prompt; the chooser confirmation runs the same block-save seam
    // with the chosen variant threaded onto the save context.
    if (tryOpenVariantChoosers({ stageAction, spellInfo, stageFormula, stageConditions, prerequisite, usesGate, target, monsterName, campaignName, setPopupHtml, setAnimalSpiritChooser, setSaveVariantChooser })) return;
    // MA-0374/MA-0383: Eye Rays — structured rays[] + len(rays) picker
    // (RAW random ray, reroll-if-used-this-turn; d10 Beholder, d4 Beholder
    // Zombie) — the picked ray's own single-ability save leg runs
    // downstream; never the "VARIES" shell.
    if (Array.isArray(stageAction.rays) && stageAction.rays.length > 0) {
      resolveEyeRayFire({ action: stageAction, monsterName, campaignName, target, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite, usesGate, setPopupHtml })
        .catch((e) => { console.error('[MonsterCardModal] Error resolving Eye Rays picker:', e); });
      return;
    }
    // MA-0031: recharge gate + fire-spend + cone routing live downstream.
    executeBlockSaveRoll({ action: stageAction, spellInfo, saveDamageFormula: stageFormula, saveConditions: stageConditions, monsterName, campaignName, target, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, prerequisite, usesGate, setPopupHtml });
  }, [getTarget, characters, creatures, rollSavingThrow, monsterName, getDamageTypesForAction, campaignName, setPopupHtml, allTargetEffects]);

  const handleSpellCast = useCallback(async (action, spellName) => {
    const gate = spellUsesGate(monsterName, action, spellName);
    if (gate.exhausted) {
      await addEntry(campaignName, buildMonsterSpellRefusalEntry({ monsterName, spellName, usesMax: gate.usesMax }))
        .catch((e) => { console.error('[MonsterCardModal] Error logging monster spell refusal:', e); });
      return;
    }
    // MA-1014: spell_save_dc-only zone/utility row (Ice Devil "Ice Wall") —
    // recharge gate/spend (live MA-0031, spend-at-resolve MA-0633 shape) +
    // advisory cast record carrying the RAW clauses (DC/ability/level 8/
    // no-components); wall objects are §70 zero-consumer → GM-enforced.
    // Routed BEFORE the invisibility-cast ender (a refused press spent no
    // cast) and BEFORE the block-save fork — this row's spell_save_dc never
    // reaches the save DC (§218 family), so the save seam would land a
    // spend-then-"DC Unknown" trap (§860 class).
    if (isUtilitySpellCastRow(action)) {
      const utilitySpell = await findMonsterSpell(spellName);
      await resolveUtilitySpellCastRow({
        action, spellName, spell: utilitySpell,
        castLevel: spellCastLevelFromSpellcasting(action.description, spellName, utilitySpell),
        monsterName, campaignName, setPopupHtml,
      });
      return;
    }
    // MA-0658: Invisibility cast ender — RAW "until it … casts a spell":
    // a proceeding cast (post-gate) drops the monster's OWN self-buff te
    // `invisible` with an `invisible_ended` / ends_on_cast log. Reads the
    // runtime store itself (no stale-closure risk in this useCallback) and
    // self-gates: no matching self te = zero write, zero log. Exhausted
    // refusals never spent a cast, so the te stays untouched above.
    await endSelfBuffOnTrigger({ campaignName, monsterName, effectKey: 'invisible', trigger: 'cast', actionName: action?.name })
      .catch((e) => { console.error('[MonsterCardModal] Error ending invisibility on cast:', e); });
    const spell = await findMonsterSpell(spellName);
    if (!spell) {
      console.error(`[MonsterCardModal] Spell '${spellName}' not found in spells.json (5e or 2024)`);
    }
    // MA-0033: attack-roll spells validate BEFORE any uses spend, then roll
    // through the attack seam — never the block-save prompt.
    const attackPlan = spell && isSpellAttackSpell(spell)
      ? resolveSpellAttackPlan({ spell, spellName, action, target: getTarget(), spellCastLogBase: `${monsterName} casts ${spellName} via Spellcasting` })
      : null;
    if (attackPlan && !attackPlan.ok) {
      await refuseMonsterSpellAttack({ monsterName, spellName, reason: attackPlan.reason, campaignName, setPopupHtml });
      return;
    }
    // MA-0348: damageless single-target save spells (Hold Person: own dc_type,
    // no area_of_effect, "must succeed … or be paralyzed" in the spell text)
    // route through the save-prompt seam too — the DC is authored on the row
    // (MA-0237/0318/0328 data pattern) and the condition lands via the
    // MA-0017 applyFailedSaveConditions leg. Zone/utility spells without a
    // damage-or-condition save clause stay advisory (CLA-325).
    const saveLegCondition = spellHasDamage(spell) ? null : spellDamagelessSaveCondition(spell);
    const routesToSave = spellHasDamage(spell) || Boolean(saveLegCondition);
    // MA-1150: check-before-spend — mirror of the MA-0033 attack lane above.
    // A spell-info cast never parses an AoE picker shape (breathAoeShape
    // returns null for spellInfo casts), so an unarmed save-lane cast
    // (Merfolk Wavebender "Control Water") always hit the MA-0049 no-target
    // guard inside executeBlockSaveRoll — DOWNSTREAM of the :2110 spend,
    // which had already burned the 1/Day use while the refusal popup/log
    // swore "zero spend". Refuse HERE instead: the same MA-0049 popup +
    // `<spell>_refused (no target)` log fire with the ledger truthful.
    if (refuseUnarmedMonsterSaveCast({ routesToSave, target: getTarget(), monsterName, spellName, campaignName, setPopupHtml })) return;
    // MA-0276: attack and advisory paths emit their own ability_use cast log
    // carrying the usesNote — only the block-save path needs the spend log.
    const skipSpendLog = Boolean(attackPlan) || !routesToSave;
    const usesNote = await spendMonsterSpellUseIfNeeded({ gate, monsterName, spellName, campaignName, skipLog: skipSpendLog });
    if (attackPlan) {
      await executeMonsterSpellAttackCast({ monsterName, spellName, plan: attackPlan, usesNote, campaignName, handleAttack: rollHandlerRef.current });
      return;
    }
    if (routesToSave) {
      executeMonsterSaveSpellCast({ spell, spellName, action, handleSaveRoll, saveLegCondition });
      return;
    }
    // CLA-325 advisory model (GM-enforced for monsters): a non-damage utility spell
    // (e.g. Gust of Wind) records a spell-named cast + concentration marker and logs it;
    // there is no wind-line/zone engine consumer, so the effect is adjudicated by the GM.
    await addEntry(campaignName, buildMonsterSpellCastEntry({ monsterName, spellName, spell, action, usesNote }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging monster spell cast:', e); });
    // B4-5: this advisory face IS a monster utility cast — the stamp is its
    // ONLY gate visibility (the attack-roll + save-lane forks above return
    // before here and stay visible via the lastAttack leg; this face stamps no
    // lastAttack). Uses-gated refusals, attack-plan failures, and the MA-0049
    // unarmed refusal all returned above the spend: a blocked cast is not a cast.
    stampMonsterSpellCastEvent({ monsterName, spellName, campaignName });
  }, [campaignName, monsterName, handleSaveRoll, getTarget, setPopupHtml]);

  // MA-0006: gated monster reactions (Feather Fall 1/Day) — consumer of the
  // CLA-315 campaign lastAttack `trigger:'falling'` seam on the monster-card
  // path. Refusals log <effect>_refused and spend nothing; a successful use
  // spends 1/day with an ability_use log. Fall-damage negation is an
  // advisory record (GM-enforced for monsters, CLA-325 precedent — the app
  // has no fall-damage pipeline).
  // MA-0013: Counterspell (2/Day) routes through the same helper — gates on a
  // spell-origin campaign lastAttack by a PC attacker, resolves the CLA-322
  // check (level ≤3 auto; ≥4 d20+spellcasting mod vs DC 10+level — SRD 5.1
  // boundary #1207; S121: the mod derives from the row's authored casting
  // face) and stamps the triggering cast resolved so the same cast can't be
  // double-countered.
  const spellAbilityMod = monsterSpellcastingMod(monster);

  const handleGatedReaction = useCallback(async (action) => {
    const def = getGatedMonsterReaction(action);
    if (!def) return;
    // S121/B5-13: Counterspell is the one gated reaction that rolls on the
    // monster's spellcasting modifier. No derivable face ⇒ refuse loudly here
    // — zero spend, no roll, the resolver never runs. The retired WIS hardcode
    // fabricated a check for every caster instead of refusing.
    if (def.effect === 'counterspell' && spellAbilityMod == null) {
      await refuseMonsterCounterspellNoCastingFace({ monsterName, campaignName, setPopupHtml });
      return;
    }
    const result = await resolveMonsterGatedReaction({
      action,
      monsterName,
      campaignName,
      // MA-1249: species base name so Split advisory prose names the acting
      // monster's kind (default fallback keeps Black Pudding byte-identical).
      species: monster?.species || monster?.name,
      // MA-0467: getTarget arms the Healing Touch touch target (the card's
      // armed target-select); the resolver falls back to self unarmed.
      // MA-0516: Berserk Lashing routes its folded Slam attack through the
      // modal's existing attack-roll seam (ref keeps the callback late-bound).
      deps: { resolveSpellLevel: resolveGatedSpellLevel, spellAbilityMod, getTarget, handleAttack: (name, bonus, action) => rollHandlerRef.current?.(name, bonus, action) },
    });
    // MA-0399: Split — the resolver's popupHtml carries the trigger verdict
    // plus the GM duplication instruction; refusals surface the honest message.
    if (result?.popupHtml) setPopupHtml(result.popupHtml);
  }, [campaignName, monsterName, monster, spellAbilityMod, getTarget, setPopupHtml]);

  // MA-0021: legendary-row gated click — expend 1 use (round+turn latch,
  // refusal popup + legendary_use_refused zero-spend log) then resolve the
  // row's own mechanic as today (numeric chips roll via the existing
  // handlers, MA-0014 chip gate intact; non-numeric rows log the advisory).
  // MA-1883: spell-delegate chips press with their spellName — the gated
  // press spends the row's RAW cost (2) then casts the named spell live.
  const handleLegendaryRow = (action, spellName = null) => resolveLegendaryRow({
    action, monsterName, monster, campaignName, setPopupHtml, handleAttack, handleSaveRoll, handleDamage,
    handleSpellCast, spellName,
    handleCheck: handleSkillCheck,
    // MA-1847: armed-target eligibility refused BEFORE the spend.
    getTarget,
  });

  // MA-0024: lair-row gated click — mirrors the legendary gated-row model.
  // Save rows resolve through the untouched block-save seam (authored DC/
  // type, half-on-success math, MA-0017 damageless-condition leg for the
  // Grasping Tide prone); advisory rows (phantasmal force) log a spell-named
  // ability_use record (CLA-325 — GM-enforced initiative-20 cadence + 24h
  // immunity, no illusion-engine consumer); unresolvable rows refuse with a
  // lair_action_refused log and zero effect.
  // MA-0043: a save-less authored zone row (Shroud of Darkness) opens the
  // same area picker in zoneOnly mode — confirm arms the zone te + tracking
  // key and logs, but rolls NO save (canonical darkness lair = no save) and
  // applies NO damage. Light/darkvision/dispel adjudication stays advisory
  // (§7 no light model).
  const handleLairZone = useCallback((action) => {
    const radiusFt = Number(action.zone?.radius_ft) || 0;
    setConePicker({ action, saveDamageFormula: null, saveConditions: [], saveType: null, dcSuccess: null, coneFt: radiusFt, rangeGateFt: null, title: `${radiusFt}-ft radius (GM positions; selection advisory)`, damageType: null, zoneTe: zoneTeForAction(action), zoneOnly: true });
  }, []);

  const handleLairRow = (action) => resolveLairRow({
    action,
    monsterName,
    campaignName,
    setPopupHtml,
    handleSaveRoll,
    handleAttack,
    handleDamage,
    handleZone: handleLairZone,
    saveDamageFormula: extractDamageDiceFromDescription(action?.description, action?.damage_dice_primary),
    saveConditions: extractConditionsFromSaveEffect(action?.save_effect),
  });

  // MA-0007: GM-adjudicated charge-damage clause (monsters.json conditional_damage).
  // Grant: roll the clause dice, apply as its own damage roll + hp_change, log the
  // clause. Decline: base damage only, logged. Base "Done" still applies the primary
  // formula in both cases. No offer is rendered on misses (gated in DiceRollResult).
  const resolveChargeBonus = useCallback(async (decision) => {
    const offer = popupHtml?.chargeBonusOffer;
    if (!offer || popupHtml?.chargeBonusResolved) return;
    const attackPopupSnapshot = popupHtml;
    if (decision === 'granted') {
      const target = getTarget();
      const wasCrit = Boolean(attackPopupSnapshot.isCrit || attackPopupSnapshot.isAutoCrit);
      const result = wasCrit ? rollExpressionDoubled(offer.formula) : rollExpression(offer.formula);
      if (!result) {
        console.error('[MonsterCardModal] Charge bonus roll failed for formula', offer.formula);
        return;
      }
      await rollDamage({
        name: `${offer.attackName} — Charge Bonus`,
        formula: offer.formula,
        total: result.total,
        rolls: result.rolls,
        modifier: result.modifier,
        context: { damageType: offer.damageType, targetName: target?.name, attackerName: monsterName, isAutoCrit: wasCrit },
      });
      await addEntry(campaignName, buildChargeBonusGrantLog({ monsterName, offer, total: result.total }))
        .catch((e) => { console.error('[MonsterCardModal] Error logging charge bonus grant:', e); });
      setPopupHtml({ ...attackPopupSnapshot, chargeBonusResolved: 'granted' });
      return;
    }
    await addEntry(campaignName, buildChargeBonusDeclineLog({ monsterName, offer }))
      .catch((e) => { console.error('[MonsterCardModal] Error logging charge bonus decline:', e); });
    setPopupHtml({ ...attackPopupSnapshot, chargeBonusResolved: 'declined' });
  }, [popupHtml, getTarget, rollDamage, setPopupHtml, campaignName, monsterName]);

  const attackerCannotAct = useMemo(() => {
    const creature = getAttackerCreature();
    if (!creature) return false;
    return (creature.conditions || []).some(c => CONDITIONS_THAT_CANNOT_ACT.has(c.key));
  }, [getAttackerCreature]);

  // SP-111: Stinking Cloud's "can't take an Action or Bonus Action" rider —
  // blocks Actions/Traits/Legendary rows but NOT Reactions (those stay
  // gated solely by the condition-based attackerCannotAct above).
  const attackerActionBlocked = attackerCannotAct
    || monsterTargetEffects.some(te => te.effect === 'no_action_and_bonus_action');

  const hasShareableEvasionForSave = useCallback((saveType) => {
    if (!saveType || !characters) return false;
    const normalizedSaveType = normalizeSaveType(saveType);
    return characters.some(c => {
      const ev = c?.computedStats?.evasionEffects;
      return ev?.some(ef => ef.saveType === normalizedSaveType && ef.shareable && ef.shareRange >= 5);
    });
  }, [characters]);

  const handleQuickRollWithEvasion = useCallback((promptId, targetName, saveType, saveDc) => {
    const pendingSave = { promptId, targetName, saveType, saveDc };
    const hasEvasion = hasShareableEvasionForSave(saveType);
    if (hasEvasion) {
      pendingSaveRef.current = pendingSave;
      setEvasionSelection([]);
    } else {
      quickRollPlayerSave(promptId, targetName, saveType, saveDc);
    }
  }, [hasShareableEvasionForSave, quickRollPlayerSave]);

  const handleEvasionConfirm = useCallback((selectedNames) => {
    if (!pendingSaveRef.current) return;
    const { promptId, targetName, saveType, saveDc } = pendingSaveRef.current;
    const selectedAllies = new Set(selectedNames);
    quickRollPlayerSave(promptId, targetName, saveType, saveDc, { selectedAllies });
    setEvasionSelection(null);
    pendingSaveRef.current = null;
  }, [quickRollPlayerSave]);

  // CLA-211: explicit Skip must NOT fold the shared-evasion presence
  // fallback — the declined quick-roll passes evasionDeclined so only the
  // target's OWN Evasion/Circle of Power can fold (unselected = full on fail).
  const handleEvasionSkip = useCallback(() => {
    if (!pendingSaveRef.current) return;
    const { promptId, targetName, saveType, saveDc } = pendingSaveRef.current;
    quickRollPlayerSave(promptId, targetName, saveType, saveDc, { evasionDeclined: true });
    setEvasionSelection(null);
    pendingSaveRef.current = null;
  }, [quickRollPlayerSave]);

  if (!monster) return null;

  return (
    <>
    <div className={`mc-overlay${evasionSelection !== null ? ' mc-overlay--dimmed' : ''}`}>
      <MonsterCardBody
        monster={monster}
        monsterName={monsterName}
        onClose={onClose}
        creatureTempHp={creatureTempHp}
        shieldOfFaithBonus={shieldOfFaithBonus}
        handleInitiative={handleInitiative}
        handleAbilityCheck={handleAbilityCheck}
        handleSaveThrow={handleSaveThrow}
        handleSkillCheck={handleSkillCheck}
        attackerCannotAct={attackerCannotAct}
        attackerActionBlocked={attackerActionBlocked}
        spatialGatePending={mapPending}
        handleAttack={handleAttack}
        handleDamage={handleDamage}
        handleSaveRoll={handleSaveRoll}
        handleSpellCast={handleSpellCast}
        handleAllyModalOpen={handleAllyModalOpen}
        currentAllies={currentAllies}
        monsterTargetEffects={monsterTargetEffects}
        inspiringMoveNoOA={inspiringMoveNoOA}
        remarkableNoOA={remarkableNoOA}
        speedyOpportunityDisadvantage={speedyOpportunityDisadvantage}
        speedyDifficultTerrainIgnore={speedyDifficultTerrainIgnore}
        getAttackerCreature={getAttackerCreature}
        campaignName={campaignName}
        characters={characters}
        creatures={creatures}
        monsterSpellUses={monsterSpellUses}
        monsterReactionUses={monsterReactionUses}
        monsterLegendaryUses={monsterLegendaryUses}
        monsterRecharge={monsterRecharge}
        handleGatedReaction={handleGatedReaction}
        handleLegendaryRow={handleLegendaryRow}
        handleLairRow={handleLairRow}
        // MA-0554: self-origin zone row (Darkmantle Darkness Aura) — arms the
        // authored te on the monster itself (the zone picker excludes the
        // caster), spends the row's 1/Day via the MA-0020 monsterSpellUses
        // map, refuses when exhausted with zero te/zero spend. Light/vision
        // legs stay advisory (§70 no illumination model) on log + popup.
        handleZoneAuraRow={(action) => resolveSelfAuraRow({ action, monsterName, campaignName, setPopupHtml, storedUses: monsterSpellUses || {} })}
        // MA-0648: monster-side summon row (Drow Mage "Summon Demon") — coin
        // flip adjudication (shadow demon on d100 ≤ chance×100, else quasit),
        // spawn into combatSummary as ally acting right after the caster,
        // spends the row's 1/Day via the MA-0020 monsterSpellUses map,
        // refuses when exhausted with zero roll/zero spawn. Expiry clock,
        // dismiss-as-action and "can't summon other demons" are §70 residuals.
        handleSummonRow={(action) => resolveMonsterSummonRow({ action, monsterName, campaignName, setPopupHtml, storedUses: monsterSpellUses || {} })}
        // MA-0655: monster-side self-buff row (Duergar "Enlarge") — grants te
        // `enlarged` on self with ONE merged rounds:10 addExpiration clock,
        // spends the row's use via the MA-0020 monsterSpellUses map BEFORE
        // arming, refuses (zero spend) when already enlarged or exhausted.
        handleSelfBuffRow={(action) => resolveMonsterSelfBuffRow({ action, monsterName, campaignName, setPopupHtml, storedUses: monsterSpellUses || {} })}
        // MA-0882: monster-side grant-reaction row (Gnoll Pack Lord "Incite
        // Rampage") — recharge gate (live MA-0031) + armed-target gate FIRST
        // (refusal popup + <slug>_refused log, zero grant), then spends the
        // recharge (ability_use log), stamps te `incite_rampage` on the armed
        // target with ONE rounds:1 addExpiration clock, and logs the
        // grant-reaction affordance. Rampage prerequisite stays §70 advisory.
        handleGrantReactionRow={(action) => resolveMonsterGrantReactionRow({ action, monsterName, campaignName, setPopupHtml })}
        // MA-1020: monster-side shape-shift row (Imp "Shape-Shift") — chip press
        // opens the form chooser (Rat 20 / Raven 20+Fly60 / Spider 20+Climb20 /
        // True Form); one row click stamps the form's Speed dict onto the
        // combatSummary combatant via ONE merged cs POST (§39; the card Speed
        // row consumes it via runMonster npcClickFormHandlers.js:188 on card
        // reopen). True Form clears the stamp and restores the stat-block Speed.
        // At Will — no uses gate, NO expiration clock (RAW persists until it
        // shifts back — §70 persistent self-state, GM re-click).
        handleShapeShiftRow={(action) => setShapeShiftChooser({ action })}
        // MA-1212: save-less ACTION-category zone row (Myconid Adult "Rapport
        // Spores") reuses the untouched MA-0043 zoneOnly area picker — confirm
        // registers the pre-registered te on each picker-SELECTED creature with
        // NO save/damage. save_dc nulled so the MA-1071 DC0 decoy never re-arms
        // a save shell (zone picker reads only zone).
        handleZonePickerRow={(action) => handleLairZone({ ...action, save_dc: null })}
        // MA-1223: normal-action advisory row (Nalfeshnee "Teleport") — press
        // routes the record-only advisory seam (popup + ability_use log, zero
        // rolls, zero lastAttack writes); relocation stays GM-enforced (CLA-320).
        handleAdvisoryRow={(action) => resolveMonsterActionAdvisoryRow({ action, monsterName, campaignName, setPopupHtml })}
        // Mirror of the card's target-arm select in the modal header (improvement
        // 2026-11-16 XD): initiative host wires onTargetChange to the SAME
        // handleTargetChange the card select uses (combatSummary runtime-store
        // lane); hosts without a board (EncounterBuilder preview, Map) leave it
        // undefined and the header renders no arm.
        onTargetChange={onTargetChange}
        isLocalhost={isLocalhost}
        isPlayerSummoned={isPlayerSummoned}
        imageUrl={imageUrl}
        onPrintCard={printCard.openPreview}
      />
      {/* Host stays mounted while the modal is open (GK 2026-11-17 guarded
          close-focus): its stamped tabindex="-1" wrapper is the Popup tier's
          no-anchor fallback host, which must survive the popup's unmount. */}
      <MonsterAttackPopup
        popupHtml={popupHtml}
        campaignName={campaignName}
        monsterName={monsterName}
        setPopupHtml={setPopupHtml}
        onQuickRoll={handleQuickRollWithEvasion}
        onChargeBonus={() => resolveChargeBonus('granted')}
        onChargeBonusDecline={() => resolveChargeBonus('declined')}
        onTwoHandedVariant={(decision) => resolveTwoHandedVariantSelection({ popupHtml, decision, monsterName, campaignName, setPopupHtml })}
        onRangedVariant={(decision) => resolveRangedVariantSelection({ popupHtml, decision, monsterName, campaignName, setPopupHtml, mapData, getTarget })}
        onHitChoice={(decision) => resolveHitChoiceSelection({ popupHtml, decision, monsterName, campaignName, setPopupHtml, getTarget })}
      />
    </div>
    {evasionSelection !== null && pendingSaveRef.current && (
      <MonsterEvasionModal
        evasionSelection={evasionSelection}
        setEvasionSelection={setEvasionSelection}
        creatures={creatures}
        monsterName={monsterName}
        handleEvasionConfirm={handleEvasionConfirm}
        handleEvasionSkip={handleEvasionSkip}
      />
    )}
    {showAllyModal && (
        <AllySelectionModal
          creatures={allyModalCreatures}
          currentAllies={currentAllies}
          onConfirm={handleAllyModalConfirm}
          onCancel={handleAllyModalCancel}
        />
      )}
      {conePicker && (
        <SaveAttackAoeModal
          action={conePicker.action}
          playerStats={{ name: monsterName }}
          characters={characters}
          campaignName={campaignName}
          range={conePicker.coneFt}
          damage={conePicker.saveDamageFormula}
          damageType={conePicker.damageType}
          secondaryDamage={conePicker.secondaryFormula}
          secondaryDamageType={conePicker.secondaryType}
          saveType={conePicker.saveType}
          saveDc={conePicker.action.save_dc}
          dcSuccess={conePicker.dcSuccess}
          titleOverride={conePicker.title}
          excludeNames={[monsterName]}
          rangeGateFt={conePicker.rangeGateFt}
          zoneTe={conePicker.zoneTe}
          zoneOnly={conePicker.zoneOnly === true}
          saveConditions={conePicker.saveConditions}
          sleepStaging={conePicker.sleepStaging}
          stagedParalysis={conePicker.stagedParalysis}
          pushFeet={conePicker.pushFeet}
          slowedClauses={conePicker.slowedClauses}
          weakeningBreath={conePicker.weakeningBreath}
          acPenaltyClause={conePicker.acPenaltyClause}
          speedZeroClause={conePicker.speedZeroClause}
          speedReduceClause={conePicker.speedReduceClause}
          bothOutcomesClause={conePicker.bothOutcomesClause}
          tempHpGrant={conePicker.tempHpGrant}
          stagedPetrify={conePicker.stagedPetrify}
          conditionDurationNote={conePicker.conditionDurationNote}
          saveVariant={conePicker.saveVariant}
          storeLastAttack={false}
          onClose={() => setConePicker(null)}
        />
      )}
      <AnimalSpiritVariantModal
        chooser={animalSpiritChooser}
        monsterName={monsterName}
        onResolve={(variant) => resolveAnimalSpiritSelection({ chooser: animalSpiritChooser, variant, monsterName, campaignName, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, setPopupHtml, setChooser: setAnimalSpiritChooser })}
        onSkip={() => resolveAnimalSpiritSelection({ chooser: animalSpiritChooser, variant: null, monsterName, campaignName, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, setPopupHtml, setChooser: setAnimalSpiritChooser })}
      />
      <SaveVariantChooserModal
        chooser={saveVariantChooser}
        monsterName={monsterName}
        onResolve={(variant) => resolveSaveVariantSelection({ chooser: saveVariantChooser, variant, monsterName, campaignName, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, setPopupHtml, setChooser: setSaveVariantChooser })}
        onSkip={() => resolveSaveVariantSelection({ chooser: saveVariantChooser, variant: null, monsterName, campaignName, creatures, characters, rollSavingThrow, setConePicker, getDamageTypesForAction, setPopupHtml, setChooser: setSaveVariantChooser })}
      />
      <ShapeShiftModal
        chooser={shapeShiftChooser}
        monsterName={monsterName}
        onResolve={(form) => resolveShapeShiftSelection({ chooser: shapeShiftChooser, form, monsterName, campaignName, setPopupHtml, setChooser: setShapeShiftChooser })}
        onSkip={() => declineShapeShiftSelection({ chooser: shapeShiftChooser, monsterName, campaignName, setChooser: setShapeShiftChooser })}
      />
      <MonsterPrintPreview
        open={printCard.open}
        monster={monster}
        monsterName={monsterName}
        campaignName={campaignName}
        onClose={printCard.closePreview}
      />
    </>
  );
}

export default MonsterCardModal;
