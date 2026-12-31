import { getAbilitySaveModifier } from '../../services/shared/abilityLookup.js';
import { findLastAttack } from '../../services/automation/common/damageRollback.js';
import { createSaveListener } from '../../services/automation/common/savePrompt.js';
import { getCombatContext } from '../../services/rules/combat/damageUtils.js';
import { applyDamageToTarget, computeDamageAfterSave } from '../../services/rules/combat/applyDamage.js';
import { isWithinRange } from '../../services/rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../services/rules/combat/rangeValidation.js';
import { rollExpression, canRollExpression } from '../../services/dice/diceRoller.js';
import { applyHealingToTarget } from '../../services/rules/combat/applyHealing.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../services/ui/logService.js';
import { setTempHp } from '../../services/automation/handlers/buffs/tempHpService.js';
import { MONSTER_RECHARGE_KEY, monsterRechargeGate, spendMonsterRecharge, rechargeActionKey, parseRechargeThreshold, buildRechargeRefusalPopup, buildRechargeRefusalLog } from '../../services/encounters/monsterRecharge.js';
import { registerTargetEffect } from '../../services/combat/conditions/targetEffectDefinitions.js';
import { addExpiration } from '../../services/rules/effects/expirationQueue.js';
import { resolveMonsterRedirectAttackRow } from '../../services/encounters/monsterRedirectAttack.js';
import { resolveMonsterJinxRow } from '../../services/encounters/monsterJinx.js';
import { resolveMonsterGuardianProtectionRow } from '../../services/encounters/monsterGuardianProtection.js';
import { resolveMonsterSpellReflectionRow } from '../../services/encounters/monsterSpellReflection.js';
import { resolveMonsterBurstOfIngenuityRow } from '../../services/encounters/monsterBurstOfIngenuity.js';
import { legendaryDelegateAction } from '../../services/encounters/monsterLegendaryUses.js';
import { isAtWillUsesLimit } from '../../services/encounters/monsterAbilityUses.js';
import { loadSpells } from '../../services/ui/dataLoader.js';

export function hasEntries(obj) {
  return obj && Object.keys(obj).length > 0;
}

export function hasSenseEntries(senses) {
  if (!senses) return false;
  return senses.blindsight || senses.darkvision || senses.truesight || senses.tremorsense || senses.passive_perception;
}

export function saveAbilityAbbr(full) {
  const map = { Strength: 'STR', Dexterity: 'DEX', Constitution: 'CON', Intelligence: 'INT', Wisdom: 'WIS', Charisma: 'CHA' };
  return map[full] || full?.substring(0, 3).toUpperCase();
}

const abilityNameMap = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export { abilityNameMap };

export function parseInitiativeBonus(initStr) {
  if (!initStr) return null;
  const match = initStr.match(/^([+-]\d+)/);
  return match ? parseInt(match[1], 10) : null;
}

export function formatSenses(senses) {
  const parts = [];
  if (senses.blindsight) parts.push(`blindsight ${senses.blindsight}`);
  if (senses.darkvision) parts.push(`darkvision ${senses.darkvision}`);
  if (senses.truesight) parts.push(`truesight ${senses.truesight}`);
  if (senses.tremorsense) parts.push(`tremorsense ${senses.tremorsense}`);
  if (senses.passive_perception) parts.push(`passive Perception ${senses.passive_perception}`);
  return parts.join(', ');
}

const CONDITIONS = ['blinded', 'charmed', 'cursed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious'];

// MA-0038: authored failed-save concentration-disadvantage clause (Adult
// Black Dragon Cloud of Insects — "Disadvantage on saving throws to
// maintain Concentration until the end of its next turn"). Not a condition,
// so extractConditionsFromSaveEffect can never see it; this clause parse
// arms the te producer in saveProcessing on a failed save.
export function parseConcentrationDisadvantageClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const re = /disadvantage on saving throws to maintain\s*(?:<\/?strong>)?\s*concentration/i;
  return re.test(saveEffect) ? { effect: 'concentration_disadvantage' } : null;
}

// MA-0073: authored failed-save speed-halved clause (Adult/Ancient Brass
// Dragon Scorching Sands — "the target's Speed is halved until the end of
// its next turn"). Not a condition, so extractConditionsFromSaveEffect can
// never see it; this clause parse arms the speed_half te producer in
// saveProcessing on a failed save (MA-0038 pattern).
export function parseSpeedHalfClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  return /speed is halved/i.test(saveEffect) ? { effect: 'speed_half' } : null;
}

// MA-0146: authored failed-save speed-zero clause (Adult White Dragon
// Freezing Burst — "the target's Speed is 0 until the end of the target's
// next turn"). Not a canonical condition, so extractConditionsFromSaveEffect
// can never see it; this clause parse arms the speed_zero producer (te +
// activeCondition) in the picker/saveProcessing failed-save seams
// (MA-0073 parse shape). Byte-inert (null) for rows without the clause.
export function parseSpeedZeroClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  return /speed is 0\b/i.test(saveEffect) ? { effect: 'speed_zero' } : null;
}

// MA-1530: authored failed-save Speed-reduce-by-N clause (Steam Mephit Steam
// Breath — "the target's Speed decreases by 10 feet until the end of the
// mephit's next turn"). Neither parseSpeedHalfClause nor parseSpeedZeroClause
// matches "Speed decreases by N feet" (grep-zero transport pre-fix); this
// clause parse maps the rider to the registered speed_reduction te with the
// parsed numeric value (registry default 10 = RAW −10 ft) — te+clock producer
// in the SaveAttackAoeModal picker fail leg (MA-0146 grant shape, MA-0995/
// MA-1147 attacker-anchored clock twin). Byte-inert (null) for rows without
// the clause — frost-giant Great Bow's save_effect decoy never reaches the
// picker save seam (attack row, no save_dc).
export function parseSpeedReduceClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/speed\s+decreases?\s+by\s+(\d+)\s+feet/i);
  return m ? { effect: 'speed_reduction', value: Number(m[1]) } : null;
}

// MA-0093: authored failed-save subtract-die debuff clause (Adult Copper
// Dragon Giggling Magic — "the target rolls 1d6 whenever it makes an
// ability check or attack roll and subtracts the number rolled"). Maps the
// clause to the registered giggling_magic_debuff te; the parsed die rides
// the te as subtractDie and drives the generalized roll-time consumer
// (computeSubtractDiePenalty). Arms the te producer in saveProcessing on a
// failed save (MA-0073 parse shape).
export function parseSubtractDieClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/rolls\s+(\d+d\d+)\b[^.]*subtract(?:s)?\s+the number rolled/i);
  return m ? { effect: 'giggling_magic_debuff', die: m[1].toLowerCase(), displayLabel: 'Giggling Magic' } : null;
}

// MA-0102: authored failed-save weakening clause (Adult Gold Dragon Weakening
// Breath — "Disadvantage on Strength-based D20 Tests and subtracts 3 (1d6)
// from its damage rolls. It repeats the save at the end of each of its turns,
// ending the effect on itself on a success. After 1 minute, it succeeds
// automatically."). Maps the clause to the registered weakening_breath te;
// strCheckDisadvantage rides the generic te field the generalized roll-time
// consumers already read (ray_of_enfeeble_debuff chain, MA-0093 shape), and
// damageSubtractDie carries the die for the damage-roll consumer (NOT
// subtractDie — that key subtracts from d20 tests, wrong RAW here). Arms the
// te producer at the monster cone picker on a failed save (MA-0087 parse
// shape). Byte-inert (null) for rows without the clause.
//
// OWNER DURATION LAW (AGENTS.md restated 2026-11-29 — supersedes the
// 2026-10/16 Infinity-sentinel program; fix#23 paralyzing sibling): the
// auto-success transport rides the authored minute count VERBATIM plus the
// until:'combat' sweep marker — every weakening-breath disk row (all four
// gold dragons) authors "After 1 minute"; the service counts the minutes at
// 1 round = 6 seconds (1×10 = 10 finite rounds + marker). The retired
// CLA-334 minutes×10 round countdown is not manufactured HERE; a clause
// WITHOUT the auto-success prose keeps autoSuccessMinutes null (a data hole
// the grant seam REFUSES LOUD — never a silently fabricated clock).
export function parseWeakeningBreathClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/disadvantage on strength-based\s*(?:<\/?strong>)?\s*d20 tests?[^.]*subtract(?:s)?[^.]*\((\d+d\d+)\)/i);
  if (!m) return null;
  const minutes = saveEffect.match(/after\s+(\d+)\s+minute/i);
  return {
    effect: 'weakening_breath',
    strCheckDisadvantage: true,
    damageSubtractDie: m[1].toLowerCase(),
    repeatSave: true,
    until: 'combat',
    autoSuccessMinutes: minutes ? Number(minutes[1]) : null,
  };
}

// MA-0079: authored failed-save push clause (Adult Bronze Dragon Repulsion
// Breath — "pushed up to 60 feet straight away from the dragon"). Not a
// condition, so extractConditionsFromSaveEffect can never see it; this clause
// parse arms the push te marker grant in the AoE picker on a failed save
// (MA-0073 parse shape; token movement itself stays GM-enforced §7).
export function parsePushFeetClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/push(?:ed)? up to (\d+) feet/i);
  return m ? { feet: Number(m[1]) } : null;
}

// MA-0087: authored failed-save "slowed" rider clause (Adult Copper Dragon
// Slowing Breath — "can't take Reactions; its Speed is halved; and it can
// take either an action or a Bonus Action, not both"). 'slowed' is NOT a
// registered condition (no badge consumer in conditions.json / the sheet), so
// the canonical machinery maps each clause to an EXISTING registered te with a
// live consumer: speed_half (MA-0073), no_reactions, no_action_and_bonus_action
// (Stinking Cloud / slow2024 / CharReactions). Byte-inert (null) for rows
// without any clause. Mirrors the MA-0073 parse shape.
export function parseSlowedClauses(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const clauses = [];
  if (/speed is halved/i.test(saveEffect)) clauses.push('speed_half');
  if (/can[’']?t take Reactions/i.test(saveEffect)) clauses.push('no_reactions');
  if (/either an action or a Bonus Action[^.]*not both/i.test(saveEffect)) clauses.push('no_action_and_bonus_action');
  return clauses.length > 0 ? { effects: clauses } : null;
}

// MA-0751: authored failed-save exhaustion-level clause (Fomorian Warping
// Hex — "The target gains 1 Exhaustion level."). 'exhaustion' is NOT in the
// canonical CONDITIONS word list (it is LEVEL-based, stackable to 6, so the
// boolean condition-list grant is not expressive for it), so
// extractConditionsFromSaveEffect can never see it; this clause parse arms
// the level-aware exhaustion grant in saveProcessing on a failed save
// (MA-0711 slowedClauses inline both-seams shape). The grant writes the
// canonical per-victim runtime exhaustionLevel storage consumed by
// exhaustionRules/CharConditions/rest rules — no new te. Byte-inert (null)
// for every row without the clause. The Salamander Inferno Master twin
// ("The target gains 1 Exhaustion level whenever it takes this burning
// damage") is a RECURRING burn-tick clause on a picker-route Sphere row
// (§87 recurring ticks need an explicit consumer) — excluded explicitly so
// the one-shot save-fail grant never over-grants it.
export function parseExhaustionLevelClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  if (/whenever it takes this burning damage/i.test(saveEffect)) return null;
  const m = saveEffect.match(/gains? (\d+) exhaustion levels?/i);
  return m ? { effect: 'exhaustion', level: Math.max(1, Number(m[1]) || 1) } : null;
}

// MA-0303: authored both-outcomes tail clause (Arch-hag Crackling Wave —
// "Failure or Success: The target is cursed until the end of the hag's next
// turn. The target can't take Reactions until the curse ends."). Every AoE
// picker seam is fail-only (applySaveFailConditions early-returns on
// saveSuccess), so the tail clauses never landed on a successful save. This
// parse arms a success-leg grant of ONLY what the tail after
// "Failure or Success:" itself names: canonical conditions (MA-0063
// extraction scoped to the tail) + the registered no_reactions te (MA-0087
// key), drained by ONE rounds:2 clock (MA-0073 shape). Every other
// "Failure or Success:" row — caster recharge restrictions ("can't take this
// action again", Kraken/Lich/Solar/Cataclysm/dragon legendaries), 0-HP
// thresholds (Colossus Divine Beam, Juvenile Shadow Shadow Breath), Animal
// Lord variant lists, Steam Mephit resistance notes, Succubus HP-max
// drain — names no canonical condition and no Reactions clause in its tail →
// null (byte-inert outside this row family). MA-0087 parse shape.
export function parseBothOutcomesClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/failure or success:\s*([\s\S]*)/i);
  if (!m) return null;
  const tail = m[1];
  const conditions = extractConditionsFromSaveEffect(tail);
  const effects = /can[’']?t take Reactions/i.test(tail) ? ['no_reactions'] : [];
  if (conditions.length === 0 && effects.length === 0) return null;
  return { conditions, effects };
}

// MA-0115: authored failed-save AC-penalty clause (Adult Green Dragon
// Noxious Miasma — "the target takes a −2 penalty to AC until the end of
// its next turn"). Not a condition, so extractConditionsFromSaveEffect can
// never see it; this parse arms the ac_penalty te producer at the failed-
// save seams (saveProcessing + SaveAttackAoeModal picker, MA-0073 parse
// shape). Value N parsed from the −N/-N token; the live consumer
// (conditionEffects acPenalty accumulation) already folds it into AC.
// Byte-inert (null) for rows without the clause.
export function parseAcPenaltyClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const m = saveEffect.match(/[\u2212-]\s*(\d+)\s*penalt(?:y|ies) to AC/i);
  return m ? { effect: 'ac_penalty', value: Number(m[1]) } : null;
}

// MA-0104: authored failed-save demiplane-transport clause (Adult/Ancient
// Gold Dragon Banish — "transported to a harmless demiplane until the start
// of the dragon's next turn"). Not a condition, so extractConditionsFromSaveEffect
// can never see it; this parse arms the banished_demiplane te producer at the
// failed-save seam in saveProcessing (MA-0073 parse shape). Distinct te from
// the PC spell `banishment` (concentration/permanent semantics would misfire
// its badge/handler consumers). Byte-inert (null) for rows without the clause;
// "trapped in a demiplane inside the Soul Tome" (different wording) never
// matches. Reappearance placement stays GM-enforced §7.
export function parseBanishTransportClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  return /transported to a harmless demiplane/i.test(saveEffect) ? { effect: 'banished_demiplane' } : null;
}

// MA-0107: authored failed-save dream-plane banishment clause (Adult Gold
// Dragon lair action "Dream Plane Banishment" — "banished to a dream plane,
// a different plane of existence the dragon has imagined into being"). Not a
// condition, so extractConditionsFromSaveEffect can never see it; this parse
// arms the lair_dream_plane te producer at the failed-save seam in
// saveProcessing (MA-0104 parse shape). Distinct te from the MA-0104
// `banished_demiplane` (Banish wording never matches) and from the PC spell
// `banishment`. Byte-inert (null) for rows without the clause; the ancient
// gold dragon's lair dict gained the clause in MA-0222 (byte-mirror here).
// MA-0298: authored failed-save Soul Tome trap clause (Arcanaloth Banishing
// Claw — "the target is trapped in a demiplane inside the Soul Tome ... the
// target repeats the save, escaping the tome on a success"). RAW byte stays
// "trapped" (parseBanishTransportClause MA-0104 matches "transported to a
// harmless demiplane" ONLY — its wording never matches here and vice versa).
// Distinct soulTome flag arms the INDEFINITE trap producer (soulTomeTrapService
// — no expiry clock until a repeat save ends it), per the MA-0104 te shape with
// duration honest. Byte-inert (null) for every other row.
export function parseSoulTomeTrapClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  return /trapped in a demiplane/i.test(saveEffect) ? { effect: 'banished_demiplane', soulTome: true } : null;
}

export function parseDreamPlaneBanishClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  return /banished to a dream plane/i.test(saveEffect) ? { effect: 'lair_dream_plane' } : null;
}

// MA-0275: Animal Lord "Animal Spirit" authored variant trio ("Failure or
// Success: One of the following effects occurs: Fortify (Forager Only) —
// 20 Temporary Hit Points / Marked as Prey (Hunter Only) — Advantage on
// attack rolls against the target until the start of the animal lord's next
// turn / Pesky Swarm (Sage Only) — Disadvantage on attack rolls and ability
// checks until the end of its next turn"). The lord represents ONE form
// (DM's choice), so the GM picks the variant at the chip-click chooser
// (MonsterCardModal); the chosen clause lands state + log at the save
// outcome seam (saveProcessing). Byte-inert (null) for every row that does
// not carry ALL three named variant headers — no other wording matches. A
// trio row that does NOT author the THP phrase ("gains N temporary hit
// points") also refuses (null) — the #1195 guard below.
export function parseAnimalSpiritVariants(action) {
  const saveEffect = action?.save_effect;
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  const fortify = /fortify\s*\(\s*forager only\s*\)/i.test(saveEffect);
  const prey = /marked as prey\s*\(\s*hunter only\s*\)/i.test(saveEffect);
  const swarm = /pesky swarm\s*\(\s*sage only\s*\)/i.test(saveEffect);
  if (!fortify || !prey || !swarm) return null;
  // Class A #1195 (S166 — #1184 §7.3's filing, the fortify tempHp face): the
  // SOLE trio row on disk (Animal Lord/Animal Spirit, monsters.json:5264-5272
  // — deep-walk census: exactly ONE save_effect in the whole bestiary carries
  // ANY trio header, and it authors "gains 20 Temporary Hit Points") authors
  // the THP phrase, so a missing/zero capture is CORRUPT-ONLY — the retired
  // `|| 20` tail fabricated a 20 THP grant on a row that never authored it,
  // and the value rides setTempHp game state + the temp_hp log row at the
  // save-outcome seam. A corrupt THP face refuses the WHOLE trio honestly
  // (null = the parser's refusal transport — the chooser does not arm), loud,
  // zero writes. Guard set mirrors #1190's medicineDc leg: non-finite OR 0
  // (the values `Number(x) || 20` launders — a missing phrase captures NaN,
  // '0'/'00' capture 0); `(\d+)` cannot capture empty or negative, so those
  // faces are unreachable here.
  const thpMatch = saveEffect.match(/gains\s+(\d+)\s+temporary hit points/i);
  const tempHp = thpMatch ? Number(thpMatch[1]) : NaN;
  if (!Number.isFinite(tempHp) || tempHp === 0) {
    console.error('[MA-0275] Animal Spirit — corrupt fortify tempHp (missing/non-finite/zero); the variant trio refuses to arm, zero writes (never launder):', { save_effect: saveEffect });
    return null;
  }
  const rangeMatch = String(action.description || '').match(/within\s+(\d+)\s*feet/i);
  return {
    rangeFt: rangeMatch ? Number(rangeMatch[1]) : null,
    variants: [
      { key: 'fortify', label: 'Fortify', form: 'Forager', tempHp },
      { key: 'marked_as_prey', label: 'Marked as Prey', form: 'Hunter' },
      { key: 'pesky_swarm', label: 'Pesky Swarm', form: 'Sage' },
    ],
  };
}

// MA-1436: GM-chosen save-row variant chooser (Satyr Revelmaster Fey
// Melody — "Charming: … Frightening: …" mutually exclusive songs, DM's
// choice per casting). Arms ONLY on the structured `variants` array the
// DATA now authors (≥2 complete entries with key/label/conditions) — never
// on prose, so every unauthored row stays byte-inert null and the MA-0275
// Animal-Spirit prose chooser is untouched. Each variant carries its own
// conditions / damage / dc_success / duration_note; the chip press opens the
// chooser before any roll, and the picked variant replaces the row-level
// saveDamageFormula + saveConditions threading into the block-save seam.
// MA-1878: a variant may declare a registered te instead of canonical
// conditions (Demogorgon Confusing Gaze → confusion te — "Confused" rides
// the MA-1863 non-canonical te channel, the §346 word-scan can never see
// it). Entries need key/label PLUS conditions[] or te; malformed entries
// (no conditions, no te) stay filtered, so every existing byte-pin holds.
export function parseSaveVariantChooser(action) {
  const variants = Array.isArray(action?.variants)
    ? action.variants.filter(v => v?.key && v?.label && ((Array.isArray(v.conditions) && v.conditions.length > 0) || (typeof v.te === 'string' && v.te.length > 0)))
    : [];
  if (variants.length < 2) return null;
  return { variants };
}

// MA-0875: failed-save temporary-hit-point grant clause (Gnoll Demoniac
// Hunger of Yeenoghu — save_effect "The gnoll or a creature of its choice
// it can see gains 10 Temporary Hit Points."). "Temporary Hit Points" is
// NOT in the canonical CONDITIONS word list (§50), so
// extractConditionsFromSaveEffect can never carry it — THP rides its own
// structured clause through the save context / picker prop to the
// failed-save grant seam, where tempHpService (replace-if-larger, MA-0275
// Fortify producer semantics) writes it on the ATTACKER (the "gnoll ...
// choice" chooser is optional per MA-0875 adjudication: self-grant is the
// documented default, chooser GM-enforced). Byte-inert (null) for every
// row without the clause; MA-0275 variant chooser rows
// ("One of the following effects occurs: Fortify (Forager Only) — ...
// gains 20 Temporary Hit Points") are EXCLUDED — applyAnimalSpiritVariant
// Grant owns those grants on BOTH outcomes, arming here would double-grant
// and mis-scope them fail-only.
export function parseTempHpGrantClause(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return null;
  if (/one of the following effects occurs/i.test(saveEffect)) return null;
  if (/\(\s*[\w-]+ only\s*\)/i.test(saveEffect)) return null;
  const m = saveEffect.match(/gains\s+(\d+)\s+temporary hit points/i);
  return m ? { tempHp: Number(m[1]) } : null;
}

// MA-0367: authored infernal-wound row (Bearded Devil Infernal Glaive —
// "If the target is a creature and doesn't already have an infernal wound,
// it is subjected to ... loses 1d10 Hit Points at the start of each of its
// turns ... closes after 1 minute / healing / DC 12 Wisdom (Medicine)").
// "Infernal wound" is not a canonical condition, so extractConditionsFromSaveEffect
// can never see it; the parser arms the registered infernal_wound te producer
// at the save fail seams (saveProcessing + save-result + NPC save-damage) from
// the MA-0367 structured keys — rows without hit_target_effect stay byte-inert
// (null), so no other monster's wound prose can double-arm.
export function parseInfernalWoundClause(action) {
  if (!action || action.hit_target_effect !== 'infernal_wound') return null;
  // Class A #1184 (S114 — non-zero default-tails census, infernal-wound expiry
  // face) + Class C #1190 (S165 — the sibling tails, #1184 §7.2's filing): the
  // SOLE infernal_wound disk row (Bearded Devil/Infernal Glaive, monsters.json
  // :9081-9084 — all wound_* keys explicit, pinned in the co-located file)
  // authors wound_expires_minutes 1, wound_bleed_die '1d10' and
  // wound_medicine_dc 12, so an absent/corrupt face is CORRUPT-ONLY and the
  // retired `|| 1` / `|| '1d10'` / `|| 12` tails each fabricated a game value
  // (closure minute / bleed die / medicine DC) on a row that never authored
  // it. A corrupt face refuses the WHOLE clause honestly (the wound does not
  // arm — null is the parser's refusal transport; the save-fail consumer seams
  // treat null as "no wound clause"), loud, zero writes. 0-faces refuse (a
  // 0-minute closure is no closure; a 0 DC is no DC — the tails laundered
  // them); the die's guard set is exactly the falsy set `|| '1d10'` launders
  // (missing/null/empty); negative and truthy non-string faces pass through
  // byte-identical (out of this family — the tails never fired on them).
  const expiresMinutes = Number(action.wound_expires_minutes);
  if (!Number.isFinite(expiresMinutes) || expiresMinutes === 0) {
    console.error('[MA-0367] Infernal Wound — corrupt wound_expires_minutes (missing/non-finite/zero); the wound clause refuses to arm, zero writes (never launder):', { wound_expires_minutes: action.wound_expires_minutes });
    return null;
  }
  if (!action.wound_bleed_die) {
    console.error('[MA-0367] Infernal Wound — corrupt wound_bleed_die (missing/falsy); the wound clause refuses to arm, zero writes (never launder):', { wound_bleed_die: action.wound_bleed_die });
    return null;
  }
  const medicineDc = Number(action.wound_medicine_dc);
  if (!Number.isFinite(medicineDc) || medicineDc === 0) {
    console.error('[MA-0367] Infernal Wound — corrupt wound_medicine_dc (missing/non-finite/zero); the wound clause refuses to arm, zero writes (never launder):', { wound_medicine_dc: action.wound_medicine_dc });
    return null;
  }
  return {
    effect: 'infernal_wound',
    bleedDie: String(action.wound_bleed_die).toLowerCase(),
    expiresMinutes,
    medicineDc,
  };
}

// MA-0639: authored fail-margin rider key (Drow Hand Crossbow — "If the
// saving throw fails by 5 or more, the target is also unconscious while
// poisoned in this way"). The margin clause lives ONLY in description prose,
// so extractConditionsFromSaveEffect (save_effect-scoped) can never see it.
// STRUCTURED-KEY-ONLY arm (MA-0501/MA-0367 precedent, playbook §5) — never
// prose-parsed; null for every row without the save_margin dict, so no other
// monster's wording can double-arm. { fails_by, also } forwards on the save
// options/context to the failed-save consumer in saveProcessing.
// Bug-fix (save-margin-rider log prose): the rider binds "while poisoned IN
// THIS WAY", so it also forwards the base clause's authored poison duration
// as `duration` ("1 hour" / "1 minute") from the structured save_effect band,
// falling back to the row description only for composite rows that author the
// deep band there (Homunculus "for 1 minute"). Omitted (undefined) when no
// "for N minute(s)/hour(s)/round(s)" text exists — never invented.
export function parseSaveMarginClause(action) {
  const margin = action?.save_margin;
  if (!margin || typeof margin !== 'object') return null;
  const failsBy = Number(margin.fails_by);
  const also = typeof margin.also === 'string' ? margin.also.toLowerCase() : null;
  if (!Number.isFinite(failsBy) || !also) return null;
  const DURATION_RE = /\bfor\s+(\d+\s+(?:rounds?|minutes?|hours?))\b/i;
  const duration = String(action?.save_effect || '').match(DURATION_RE) || String(action?.description || '').match(DURATION_RE);
  const clause = { failsBy, also };
  if (duration) clause.duration = duration[1];
  return clause;
}

export function extractConditionsFromSaveEffect(saveEffect) {
  if (!saveEffect || typeof saveEffect !== 'string') return [];
  const found = [];
  for (const condition of CONDITIONS) {
    const regex = new RegExp(`\\b${condition}\\b`, 'i');
    if (regex.test(saveEffect)) {
      found.push(condition);
    }
  }
  return found;
}

// MA-0003/MA-0012: spell names in Spellcasting descriptions are marked up
// as either <strong>Name</strong> or <em>Name</em> across monsters.json —
// both markups yield clickable per-spell links.
export function extractSpellNamesFromSpellcasting(description) {
  if (!description || typeof description !== 'string') return [];
  const names = [];
  const re = /<(?:strong|em)>([^<]+)<\/(?:strong|em)>/g;
  let match;
  while ((match = re.exec(description)) !== null) {
    const name = match[1].trim();
    if (!name || name.endsWith(':')) continue;
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

// P4-01c: the ONE monster-spell lookup — 5e roster first, 2024 second, null
// when neither authors the name. Exported so the modal's cast lane and the
// combat card's per-spell REVIEW door (the GM reads a spell before casting
// without leaving the attack picker) resolve the SAME row: one source, no
// divergent lookups. dataLoader caches + dedupes in-flight fetches, so the
// review press costs no network after the first cast lane touch.
export async function findMonsterSpell(spellName) {
  const fiveESpells = await loadSpells('5e');
  const found = fiveESpells.find(s => s.name === spellName);
  if (found) return found;
  const spells2024 = await loadSpells('2024');
  return spells2024.find(s => s.name === spellName) || null;
}

// MA-1014: spell_save_dc-only zone/utility row fingerprint (Ice Devil
// "Ice Wall": name ≠ Spellcasting, no save_dc/attack_bonus/damage/automation/
// zone/rays affordance, numeric spell_save_dc + <strong>/<em>-marked spell
// name(s) in the description). The renderer arms these as spell chips ONLY
// for names that resolve in spells.json (fake-chip guard — mid-prose
// emphasis like <strong>Concentration</strong> never arms, §161; unresolved
// names would log junk + console noise, §158). Recharge ("6") rides the
// live MA-0031 gate. Every row already covered by an existing branch
// (name "Spellcasting" → SpellCastLinks; numeric save_dc → ActionSaveRoll,
// e.g. Doppelganger Read Thoughts; attack/dice/automation/zone rows) is
// byte-inert here.
// MA-1016: minimally widened to (spell_save_dc != null || spellcasting_ability
// != null) — innate utility rows carrying NO save DC but a casting ability
// (Ice Mephit "Fog Cloud": CHA, no components, 1/Day; byte-identical twin imp
// "Invisibility": CHA, at will, self) arm the same advisory lane. The
// resolvable-name guard lives in utilitySpellNamesFor (§161 fake-chip strip).
export function isUtilitySpellCastRow(action) {
  if (!action || typeof action !== 'object') return false;
  if (/^spellcasting$/i.test(action.name || '')) return false;
  if (action.spell_save_dc == null && action.spellcasting_ability == null) return false;
  if (action.save_dc != null || action.attack_bonus != null) return false;
  if (action.automation || action.zone || Array.isArray(action.rays)) return false;
  if (action.damage_dice_primary != null || action.damage_dice_secondary != null) return false;
  return extractSpellNamesFromSpellcasting(action.description).length > 0;
}

export function extractSpellcastingSpellUses(description) {
  if (!description || typeof description !== 'string') return {};
  const uses = {};
  const re = /<(?:strong|em)>([^<]+)<\/(?:strong|em)>/g;
  let match;
  let limit = null;
  while ((match = re.exec(description)) !== null) {
    const text = match[1].trim();
    if (!text) continue;
    const dayHeader = text.match(/^(\d+)\s*\/\s*Day(?:\s*Each)?:?$/i);
    if (dayHeader) { limit = parseInt(dayHeader[1], 10); continue; }
    if (text.endsWith(':')) { limit = null; continue; }
    if (limit != null) uses[text] = limit;
  }
  return uses;
}

// MA-1883: legendary spell-delegate fingerprint — a legendary row that
// delegates to its monster's Spellcasting master (Demogorgon "Cast a Spell
// (Costs 2 Actions)") resolves to the LIVE cast lane MA-1879 armed on the
// master (markup spell chips, per-spell N/Day uses, row DC). Returns the
// master row when it exists AND carries extractable spell names; the master
// is NOT mirrored onto the child in monsters.json (MA-1881 code-side inherit
// is the single source of truth) — MonsterCardBody stamps `legendarySpellRow`
// on the render copy so the row arms gated spell chips instead of collapsing
// into the save leg (MA-1874 zero-payload CAN-route). Null = no spell
// delegate; every non-delegating row byte-inert.
export function legendarySpellCastMaster(monster, action) {
  if (!action?.delegates_to) return null;
  const master = legendaryDelegateAction(monster, action);
  if (!master || !/^spellcasting$/i.test(master.name || '')) return null;
  return extractSpellNamesFromSpellcasting(master.description).length > 0 ? master : null;
}

// MA-0348: damageless save spells (Bandit Deceiver Hold Person) live on the
// spells.json text, not the monster row — "The target must succeed on a
// wisdom saving throw or be paralyzed". Spells with damage keep routing via
// spellHasDamage; zone spells stay advisory (CLA-325: no zone/movement
// engine consumer, MA-0003 Gust of Wind precedent); dc_type must agree with
// the clause ability so a mismatched spell never prompts. The extracted
// condition rides saveConditions to applyFailedSaveConditions (MA-0017 seam).
const SPELL_SAVE_CONDITION_CLAUSE = /must succeed on an? (strength|dexterity|constitution|intelligence|wisdom|charisma) saving throw or be ([a-z]+)/i;
const SPELL_ABILITY_ABBR = { strength: 'STR', dexterity: 'DEX', constitution: 'CON', intelligence: 'INT', wisdom: 'WIS', charisma: 'CHA' };
export function spellDamagelessSaveCondition(spell) {
  if (!spell?.dc?.dc_type || spell?.area_of_effect) return null;
  const text = [spell?.save_effect, ...(Array.isArray(spell?.description) ? spell.description : [spell?.description])].filter(Boolean).join(' ');
  const match = text.match(SPELL_SAVE_CONDITION_CLAUSE);
  if (!match) return null;
  if (SPELL_ABILITY_ABBR[match[1].toLowerCase()] !== spell.dc.dc_type.toUpperCase()) return null;
  const condition = match[2].toLowerCase();
  return CONDITIONS.includes(condition) ? condition : null;
}

// MA-0362: damage-bearing save spells (Phantasmal Killer) carry their fail
// condition in the spell's own text ("The target must make a wisdom saving
// throw. On a failed save, the target becomes frightened"), not in a row
// save_effect. Sourced only when save_effect yields nothing, the clause
// ability agrees with dc_type, and the tail is a canonical CONDITIONS word
// (MV-31); every spell without the clause stays byte-identical.
const SPELL_MUST_MAKE_SAVE_ABILITY = /must (?:make|succeed on) an? (strength|dexterity|constitution|intelligence|wisdom|charisma) saving throw/i;
const SPELL_FAILED_SAVE_BECOMES_CLAUSE = /on a failed save[,.]?[^.]*?\b(?:becomes?|is|are|remains)\s+([a-z]+)/i;
export function spellDamageLegFailCondition(spell) {
  if (!spell?.dc?.dc_type) return null;
  const text = [spell?.save_effect, ...(Array.isArray(spell?.description) ? spell.description : [spell?.description])].filter(Boolean).join(' ');
  const ability = text.match(SPELL_MUST_MAKE_SAVE_ABILITY);
  if (!ability || SPELL_ABILITY_ABBR[ability[1].toLowerCase()] !== spell.dc.dc_type.toUpperCase()) return null;
  const match = text.match(SPELL_FAILED_SAVE_BECOMES_CLAUSE);
  if (!match) return null;
  const condition = match[1].toLowerCase();
  return CONDITIONS.includes(condition) ? condition : null;
}

// MA-0348: honest duration note for damageless spell save legs — the spell's
// own duration/concentration rides the condition meta as a GM-enforced note
// (MA-0020 until-clause shape; no auto-expiry/Repeat-save consumer exists).
export function spellConditionDurationNote(spell) {
  if (!spell?.duration) return null;
  return `for the spell's duration — ${spell.concentration ? 'Concentration, ' : ''}${spell.duration} (GM-enforced)`;
}

// MA-0348: fail-leg resolver — damage legs parse save_effect exactly as
// before; MA-0362: a damage leg with no save_effect sources its canonical
// failed-save condition from the spell's own text (Phantasmal Killer
// frightened), else stays byte-identical empty; damageless save legs grant
// the spell-text condition with an honest duration note.
export function spellSaveLegOutcome(spell, formula, saveLegCondition) {
  if (formula) {
    const saveConditions = extractConditionsFromSaveEffect(spell?.save_effect);
    if (saveConditions.length > 0) return { saveConditions, conditionDurationNote: null };
    const failCondition = spellDamageLegFailCondition(spell);
    if (failCondition) return { saveConditions: [failCondition], conditionDurationNote: spellConditionDurationNote(spell) };
    return { saveConditions, conditionDurationNote: null };
  }
  return {
    saveConditions: saveLegCondition ? [saveLegCondition] : [],
    conditionDurationNote: spellConditionDurationNote(spell),
  };
}

// S22 (fixpass #1097, owner queue 2026-12-22): the 5e cantrip ladder is
// authored under `damage_at_character_level` (spells.json — Fire Bolt
// {1:'1d10',5:'2d10',11:'3d10',17:'4d10'}), the SAME ladder shape the 2024
// twins author under `damage_at_slot_level`. The player lane has always read
// the character ladder as canonical (spellDamageUtils.resolveSpellDamageAtLevel
// — slot-first precedence, character fallback); the monster lane read ONLY the
// slot ladder, so the 11 5e cantrip rows refused honestly pre-spend (MA-1850)
// instead of resolving. Class C family extension: every slot-ladder read in
// this family gains the character-ladder twin with IDENTICAL rung semantics —
// exact key at the requested level (the MA-0087 "(level N version)"
// authored-upcast convention), else the base rung (lowest key — what a
// level-1 caster rolls, and the exact byte the 2024 twins resolve in this
// lane today). The slot ladder stays FIRST: the player lane's precedence,
// and no disk row carries both ladders (census #1094/#1097).
export function spellHasDamage(spell) {
  if (!spell) return false;
  const damage = spell.damage;
  if (!damage) return false;
  if (damage.damage_dice) return true;
  return Object.keys(damage.damage_at_slot_level || {}).length > 0
    || Object.keys(damage.damage_at_character_level || {}).length > 0;
}

export function spellDamageFormulaAtBaseLevel(spell) {
  if (!spellHasDamage(spell)) return null;
  const damage = spell.damage;
  return damage.damage_dice
    || damage.damage_at_slot_level?.[String(spell.level)]
    || Object.values(damage.damage_at_slot_level || {})[0]
    || Object.values(damage.damage_at_character_level || {})[0]
    || null;
}

// MA-0033: spells.json attack_type marks a spell as attack-roll based
// (ranged/melee) — it must resolve as an attack roll vs an armed target
// through the attack seam, NEVER as a block save.
export function isSpellAttackSpell(spell) {
  return spell?.attack_type === 'ranged' || spell?.attack_type === 'melee';
}

// MA-0286: an attack row (Melee/Ranged Spell|Weapon Attack wording or an
// attack-type indicator) with NO authored numeric attack_bonus must never
// expose a clickable damage chip — that rolls damage with no to-hit roll /
// AC check (auto-hit). Caster-dependent bonuses ("+spell attack modifier")
// are unresolvable without caster context (MA-0284), so honest suppression
// renders the row as plain text, like the Huge/Large Animated Object
// siblings. Damage-only rows (breath, auras, swallow) keep their chips.
const ATTACK_ROW_WORDING = /\b(?:melee|ranged)\s+(?:spell|weapon)\s+attack\b/i;
export function attackRowMissingToHit(action) {
  if (!action || typeof action !== 'object') return false;
  if (action.attack_bonus != null) return false;
  if (/attack/i.test(String(action.attackType || ''))) return true;
  return ATTACK_ROW_WORDING.test(String(action.description || ''));
}

// MA-1212: save-less ACTION-category zone row (Myconid Adult "Rapport Spores")
// arms the MA-0043/MA-0595 zone picker over picker-SELECTED creatures (te
// effect_key on each, no save/damage). Mirrors the demilich lair zone byte-shape
// ({radius_ft, no_save:true, effect_key, noun, advisory}) but on an actions[] row.
// Narrowly gated so every other row stays byte-inert:
//   - requires an authored zone with radius_ft AND effect_key AND no_save:true;
//   - excludes self-aura rows (self:true → resolveSelfAuraRow, MA-0554);
//   - excludes every row that already arms a save/attack/damage chip or carries an
//     automation.type (summon/selfbuff/grantreaction) — the zone-only picker is the
//     sole affordance, so a save_dc or automation never double-arms.
const ZONE_PICKER_WORDING = /\bemanation\b/i;
function isNoSaveZoneDict(zone) {
  return !!zone && typeof zone === 'object' && zone.self !== true
    && Number(zone.radius_ft) > 0 && zone.no_save === true && !!zone.effect_key;
}
export function isZonePickerRow(action) {
  if (!action || typeof action !== 'object') return false;
  if (!isNoSaveZoneDict(action.zone)) return false;
  if (action.attack_bonus != null) return false;
  if (Number(action.save_dc) > 0) return false;
  if (action.automation) return false;
  if (/attack/i.test(String(action.attackType || ''))) return false;
  return ZONE_PICKER_WORDING.test(String(action.description || ''));
}

export function spellDamageFormulaAtLevel(spell, level) {
  if (!spellHasDamage(spell)) return null;
  const atLevel = spell.damage.damage_at_slot_level?.[String(level)];
  if (atLevel) return atLevel;
  // S22: the character-ladder twin of the slot exact-key read above — the
  // "(level N version)" convention resolves a cantrip at its authored book
  // rung (Fire Bolt level 5 → '2d10'); a clauseless cantrip (castLevel 0)
  // carries no rung and falls to the base rung via AtBaseLevel.
  const atCharLevel = spell.damage.damage_at_character_level?.[String(level)];
  if (atCharLevel) return atCharLevel;
  return spellDamageFormulaAtBaseLevel(spell);
}

// MA-0033: "(level N version)" is the monsters.json authored-upcast
// convention (adult black dragon "Melf's Acid Arrow (level 3 version)").
// Parsed at cast time; falls back to the spell's base level.
export function spellCastLevelFromSpellcasting(description, spellName, spell) {
  const base = spell?.level ?? null;
  if (!description || !spellName) return base;
  const esc = String(spellName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const near = new RegExp(`${esc}(?:</(?:strong|em)>)?\\s*\\(level (\\d+) version\\)`, 'i');
  const m = description.match(near) || description.match(/\(level (\d+) version\)/i);
  return m ? Number(m[1]) : base;
}

// MA-0033: to-hit for a monster spell attack — authored spell_attack_bonus
// (bullywug-bog-sage convention) or the "+N to hit with spell attacks"
// prose in the Spellcasting row.
export function monsterSpellAttackBonus(action) {
  if (action?.spell_attack_bonus != null) return Number(action.spell_attack_bonus);
  const m = /(\+\d+)\s+to hit with spell attacks/i.exec(action?.description || '');
  return m ? Number(m[1]) : null;
}

export function toAbbr(name) {
  const ABBR_MAP = { Strength: 'str', Dexterity: 'dex', Constitution: 'con', Intelligence: 'int', Wisdom: 'wis', Charisma: 'cha', str: 'str', dex: 'dex', con: 'con', int: 'int', wis: 'wis', cha: 'cha' };
  return ABBR_MAP[name] || name?.substring(0, 3).toLowerCase();
}

function getCreatureSaveModifier(creature, abilityKey) {
  if (!creature) return 0;
  if (creature.saving_throws?.[abilityKey] != null) {
    return creature.saving_throws[abilityKey].modifier;
  }
  if (creature.ability_score_modifiers?.[abilityKey] != null) {
    return creature.ability_score_modifiers[abilityKey];
  }
  return 0;
}

export function getSaveModifierForSaveType(saveType, target, characters, creatures) {
  const abilityKey = toAbbr(saveType);
  if (!abilityKey || !target) return 0;

  if (target.type === 'player') {
    const playerChar = characters?.find(c => c.name === target.name);
    if (playerChar?.abilities) {
      return getAbilitySaveModifier(playerChar.abilities, abilityKey);
    }
    return getCreatureSaveModifier(creatures?.find(c => c.name === target.name), abilityKey);
  }

  return getCreatureSaveModifier(target, abilityKey);
}

// MA-0006: gated monster reactions (e.g. Aarakocra Aeromancer Feather Fall
// 1/Day). Rows carry automation {type:'reaction', trigger:'falling',
// effect:'feather_fall'}; the monster card gates them on the campaign
// lastAttack CLA-315 'falling' trigger seam (no fall-damage pipeline exists —
// negation is recorded advisory, GM-enforced for monsters, CLA-325 precedent).
export const MONSTER_REACTION_USES_KEY = 'monsterReactionUses';

// MA-0007: conditional charge-damage clause (e.g. Aarakocra Skirmisher Talons
// "3d4+2 if moved 30+ ft straight toward the target"). The app has no monster
// movement-distance subsystem (§7), so the clause surfaces as a GM-adjudication
// offer on the attack HIT popup (CLA-325 advisory precedent).
function chargeClauseFeet(condition) {
  const m = /(\d+)\s*(?:\+\s*)?feet/i.exec(condition);
  return m ? Number(m[1]) : null;
}

function chargeOfferLabel(feet, dice, modifier, damageType, condition) {
  // MA-1363: movement-charge clauses keep the feet-token / "Charge" chrome
  // (byte-identical, MA-1174/1175 pins); static-state clauses (e.g.
  // "bloodied") carry the condition text in the offer head instead.
  const cond = String(condition || '').trim();
  const head = feet ? `${feet}+ ft Charge`
    : (!cond || /feet/i.test(cond)) ? 'Charge'
      : cond.charAt(0).toUpperCase() + cond.slice(1);
  const modText = modifier ? `+${modifier}` : '';
  return `${head}: +${dice}${modText} ${damageType}?`;
}

export function buildChargeBonusOffer(action, name) {
  const cd = action?.conditional_damage;
  if (!cd?.dice) return null;
  const modifier = Number(cd.modifier) || 0;
  const damageType = cd.damage_type || action?.damage_type_primary || '';
  const condition = cd.condition || '';
  const formula = modifier ? `${cd.dice} + ${modifier}` : cd.dice;
  return {
    dice: cd.dice,
    modifier,
    damageType,
    condition,
    formula,
    label: chargeOfferLabel(chargeClauseFeet(condition), cd.dice, modifier, damageType, condition),
    attackName: name || action?.name || 'Attack',
  };
}

// MA-0010: monster attack-hit grapple/restrain clause (monsters.json
// hit_conditions + escape_dc). Forwarded onto the attack context so the
// plain-damage handler can apply the conditions to the target on a hit.
// MA-0016: hit_target_effect (e.g. 'no_healing' — Aberrant Spirit (Slaad)
// Claw "can't regain Hit Points") rides the same clause as a te write.
// MA-0575: random-condition rider (Death Slaad Chaos Blade — "a condition
// determined by rolling 1d4: 1 Charmed; 2 Frightened; 3 Poisoned; 4
// Incapacitated" until the slaad's next turn). Structured
// hit_condition_roll:{die, conditions[]} rides the same hit-clause seam;
// the consumer rolls the die on the resolved hit and grants conditions[roll-1].
// Byte-inert outside authored rows (key absent = null = no clause).
export function parseHitConditionRoll(action) {
  const hcr = action?.hit_condition_roll;
  if (!hcr || !Number.isInteger(Number(hcr.die)) || Number(hcr.die) < 2) return null;
  if (!Array.isArray(hcr.conditions) || hcr.conditions.length === 0) return null;
  return { die: Number(hcr.die), conditions: hcr.conditions.map(c => String(c).toLowerCase()) };
}

// MA-0855: condition-choice rider (Githzerai Psion Psychic Warp — "the
// githzerai's choice of (A) Charmed … or (B) Prone"). When hit_choice is
// armed the hit-clause consumer MUST NOT auto-grant the whole hit_conditions
// array on every hit (that over-grants Charmed+Prone together — RAW-wrong);
// the HIT-popup chooser grants ONLY the GM's picked condition instead. So the
// hit_conditions array stays the authored grant LEDGER in the row but is
// SUPPRESSED here (conditions:[]) whenever hit_choice carries options, and the
// clause collapses to null (no te / no conditionRoll alongside) so
// handlePlainDamage.maybeApplyHitClause early-returns. Rows WITHOUT hit_choice
// (e.g. MA-0841 Draconic Strike) are byte-identical — the suppression only
// arms on the structured hit_choice key.
export function hitChoiceArmed(action) {
  return Array.isArray(action?.hit_choice?.options) && action.hit_choice.options.length > 0;
}

// MA-1352: Psychic Gray Ooze Pseudopod ability-scoped save-disadv rider —
// "the target has Disadvantage on Intelligence saving throws until the end of
// the ooze's next turn". hit_target_effect rides the registered te key
// (ability_save_disadvantage); hit_target_effect_ability carries the chosen
// ability abbreviation and is validated against the six abilities. Byte-inert
// outside authored rows (keys absent = null = no ability payload).
const HIT_EFFECT_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export function parseHitTargetEffectAbility(action) {
  const raw = action?.hit_target_effect_ability;
  if (typeof raw !== 'string') return null;
  const ability = toAbbr(raw.trim().toLowerCase());
  return HIT_EFFECT_ABILITIES.includes(ability) ? ability : null;
}

// MA-1842: Apep Constrict ongoing grapple-damage rider — "the target has
// the Grappled condition (escape DC 26) and takes 18 (4d8) Bludgeoning
// damage at the start of every turn until released". Recurring ticks need an
// explicit te + consumer (MA-0367/MA-0610 precedent, playbook §87) —
// hit_conditions alone never tick. STRUCTURED-KEY-ONLY
// grapple_ongoing_damage:{dice,damage_type} rides the MA-0010 hit-clause
// seam to the resolved-hit producer in handlePlainDamage (which registers the
// registered constrict_grapple te carrying inflictor + die + escape_dc and
// ONE rounds:100 backstop clock), ticked at the victim's turn-start by
// constrictGrappleService via the turnStartEffects pre-playerStats guard.
// Byte-inert null for every row without the key — sibling grapple rows
// (Vine Blight, Constrictor Snake) stay byte-identical.
export function parseGrappleOngoingDamage(action) {
  const rider = action?.grapple_ongoing_damage;
  if (!rider || typeof rider !== 'object') return null;
  const dice = String(rider.dice || '').trim().toLowerCase();
  if (!dice) return null;
  // fixpass#1142 (S80 face [c]): the `|| 'Bludgeoning'` fabrication is RETIRED
  // — it masked the landed consumer guard (constrictGrappleService.js:152-156,
  // #1055: "a fabricated damage type is forbidden") exactly the way #1107[d]'s
  // builder maskers masked their handlers. A damage rider without an authored
  // type is structurally incomplete for the tick (the type stamps every tick
  // log): the rider disarms to null — the file's own invalid-rider idiom, and
  // the sibling parseSaveDamageFields (:976) rides honest null for a missing
  // type. The grapple CONDITION lives on its own hit_conditions field and
  // still arms. Disk census: both grapple_ongoing_damage rows (Apep/Ladon
  // Constrict) author Bludgeoning → corrupt-only.
  const damageType = String(rider.damage_type || '').trim();
  if (!damageType) {
    console.error('[MonsterCardHelpers] parseGrappleOngoingDamage: grapple_ongoing_damage row carries dice but NO damage_type — the ongoing-damage rider is disarmed (a fabricated damage type is forbidden):', action?.name, rider);
    return null;
  }
  return { dice, damageType };
}

// MA-1451: Shadow "Draining Swipe" numeric ability-score drain rider —
// "Hit: ... the target's Strength score decreases by 1d4. The target dies if
// this reduces that score to 0." Not a canonical condition, so
// extractConditionsFromSaveEffect / hit_conditions (fixed-condition lists,
// §107 MA-0575) can never carry a numeric-score delta; the structured
// hit_ability_drain:{ability,dice} key rides the same MA-0010 hit-clause
// seam to the resolved-hit consumer in handlePlainDamage, which rolls the
// die, accumulates the delta on the victim's registered ability_score_drain
// te, and logs every leg. STRUCTURED-KEY-ONLY (MA-0367/MA-0639 precedent,
// playbook §5) — never prose-parsed; byte-inert null for every row without
// the key, so no other monster's drain wording can double-arm.
export function parseHitAbilityDrain(action) {
  const drain = action?.hit_ability_drain;
  if (!drain || typeof drain !== 'object') return null;
  const ability = toAbbr(String(drain.ability || '').toLowerCase());
  if (!HIT_EFFECT_ABILITIES.includes(ability)) return null;
  const dice = String(drain.dice || '').toLowerCase();
  return /^1d\d+$/.test(dice) ? { ability, dice } : null;
}

// MA-1459: Shambling Mound "Charged Tendril" size-conditional transport
// rider — "If the target is a Medium or smaller creature, the shambling mound
// pulls the target 5 feet straight toward itself". Not a condition, not
// damage: an instant positional clause §944/§205/§101 never parsed app-wide
// on attack rows (parsePushFeetClause is save-picker-only, pulled_toward had
// a single PC-spell producer). The structured hit_pull:{distance_ft,size_limit}
// key rides the same MA-0010/MA-1451 hit-clause seam to the resolved-hit
// consumer in handlePlainDamage, which size-gates the victim, grants the
// registered pulled_toward te (value = feet, duration 'instant' — the PC
// Warping Implosion pull-marker convention, SaveAttackAoeModal:191/:1485)
// and logs the pull grant + GM token-move advisory. STRUCTURED-KEY-ONLY
// (MA-0367/MA-0639 precedent, playbook §5) — byte-inert null for every row
// without the key; size_limit validated against the size ladder.
const PULL_SIZE_LIMITS = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
export function parseHitPull(action) {
  const pull = action?.hit_pull;
  if (!pull || typeof pull !== 'object') return null;
  const distanceFt = Number(pull.distance_ft);
  if (!Number.isInteger(distanceFt) || distanceFt < 1) return null;
  if (!PULL_SIZE_LIMITS.includes(pull.size_limit)) return null;
  return { distanceFt, sizeLimit: pull.size_limit };
}

// MA-1489: Specter "Life Drain" numeric HP-max-drain rider — "If the target
// is a creature, its Hit Point maximum decreases by an amount equal to the
// damage taken" (§947: the class was zero-state app-wide — hpMaxReduction
// consumers were reset-only, no te, no parser). Not a condition and not a
// dice table, so hit_conditions / hit_condition_roll can never carry it;
// the structured hit_hp_max_reduce:{equal_to:"damage"} key rides the same
// MA-0010/MA-1451 hit-clause seam to the resolved-hit consumer in
// handlePlainDamage, which reduces the victim's max HP by the applied
// damage, accumulates the ledger on the registered hp_max_reduce te, and
// logs every leg. STRUCTURED-KEY-ONLY (MA-1451 byte-twin precedent,
// playbook §5) — never prose-parsed; byte-inert null for every row without
// the key, so no other monster's max-reduction wording can double-arm.
// Key-naming decision: MA-1451's hit_ability_drain:{...} / MA-1459's
// hit_pull:{...} snake_case hit_* convention; equal_to:"damage" mirrors the
// RAW "equal to the damage taken" clause (the only magnitude source the row
// prose offers — the consumer reads applyResult.finalDamage).
// MA-1645: magnitude scope extension — equal_to:"secondary" (Vampire
// Nightbringer Bite "decreases by an amount equal to the Necrotic damage
// taken" — the NECROTIC pool is damage_dice_secondary on the dual-damage
// row; the plain byte-twin equal_to:"damage" would drain the PRIMARY
// Piercing-only magnitude, the WRONG pool). Consumer
// (handlePlainDamage.applyHitHpMaxReduce) reads secondaryFinalDamage ONLY
// when equal_to:"secondary" — no fallback to primary (disk wording is the
// truth); every existing equal_to:"damage" row (Specter, all MA-1451/1489
// twins) stays byte-identical.
export function parseHitHpMaxReduce(action) {
  const rider = action?.hit_hp_max_reduce;
  if (!rider || typeof rider !== 'object') return null;
  const equalTo = String(rider.equal_to || '').toLowerCase();
  return equalTo === 'damage' || equalTo === 'secondary' ? { equalTo } : null;
}

// MA-1645: hit-lane ATTACKER-recover rider — the attack-row twin of
// MA-1639's save_attacker_recover (same grammar, same consumer discipline),
// keyed on the structured hit_attacker_recover key ONLY (never prose —
// MA-1489/MA-1547/MA-1639 structured-key-only precedent), so every
// clauseless attack row stays byte-identical. RAW (Vampire Nightbringer
// Bite): "the vampire regains Hit Points equal to that amount" — "that
// amount" = the NECROTIC damage taken (equal_to:"secondary"), NOT half,
// NOT the combined total (disk description is canonical). The consumer
// (handlePlainDamage.maybeApplyHitClause → applyHitAttackerRecover) heals
// the ATTACKER through the canonical applyHealingToTarget choke point
// (no_healing + infernal-wound choke points honored, MA-0016/MA-0367).
// Byte-inert null for every row without the key.
export function parseHitAttackerRecover(action) {
  const rider = action?.hit_attacker_recover;
  if (!rider || typeof rider !== 'object') return null;
  const equalTo = String(rider.equal_to || '').toLowerCase();
  return equalTo === 'damage' || equalTo === 'secondary' ? { equalTo } : null;
}

// MA-1547: Succubus "Draining Kiss" save-path HP-max-drain rider — the
// save-row twin of MA-1489's hit_hp_max_reduce (§1096: that seam was
// attack-hit-path-only, handlePlainDamage.js:990; "Failure or Success: the
// target's Hit Point maximum decreases by an amount equal to the damage
// taken" was structurally unexpressible on save rows). STRUCTURED-KEY-ONLY
// (MA-1489/MA-1451 byte-inert precedent) — reads ONLY the save_hp_max_reduce
// key, never prose, so every clauseless save row (and the succubus' own
// untouched incubus twin) stays byte-identical. The consumer
// (saveProcessing.applySaveDamage via hpMaxReduceService.applyHpMaxReduce)
// reduces the victim's max HP by the damage TAKEN (finalDamage — half-floored
// on success already folded upstream via dc_success:'half') on BOTH faces,
// accumulates the registered hp_max_reduce te ledger, no clock (RAW ends only
// at greater restoration; LR restore rides the ledger, MA-1489 convention).
export function parseSaveHpMaxReduce(action) {
  const rider = action?.save_hp_max_reduce;
  if (!rider || typeof rider !== 'object') return null;
  return String(rider.equal_to || '').toLowerCase() === 'damage' ? { equalTo: 'damage' } : null;
}

// MA-1639: Vampire Bite save-path ATTACKER-recover rider — the regain twin of
// MA-1547's save_hp_max_reduce, keyed on the structured save_attacker_recover
// key ONLY (never prose — MA-1489/MA-1547 structured-key-only precedent), so
// every clauseless save row stays byte-identical. RAW: "the vampire regains
// Hit Points equal to that amount" — "that amount" = the damage the drain
// rider takes (the Necrotic pool on the dual-damage Bite row), NOT half of
// the total (the disk text is the truth; the manifest half-damage wording was
// indicative only). The consumer (saveProcessing.applySaveDamage →
// applySaveAttackerRecoverLeg) heals the ATTACKER by the SAME riderDamage the
// drain rider consumed, through the canonical applyHealingToTarget choke point
// (no_healing + infernal-wound choke points honored, MA-0016/MA-0367) and
// logs roll face + heal amount + save outcome. Byte-inert null for every row
// without the key.
export function parseSaveAttackerRecover(action) {
  const rider = action?.save_attacker_recover;
  if (!rider || typeof rider !== 'object') return null;
  return String(rider.equal_to || '').toLowerCase() === 'damage' ? { equalTo: 'damage' } : null;
}

// MA-1847: Apep "Devour the Boat" save-path TARGET-effect rider — the
// save-lane twin of MA-0016's hit_target_effect (raw registered te key
// string, never prose — MA-1547/MA-1489 structured-key-only precedent),
// keyed on the structured save_target_effect key ONLY, so every clauseless
// save row stays byte-identical. RAW: failed DC 26 CON save — "unable to
// regain Hit Points until the start of Apep's next turn". The consumer
// (saveProcessing.applyFailedSaveClauseGrants → grantSaveTargetEffectClause)
// registers the te sourced from the attacker with ONE anchored clock
// (expireOnCreatureName=attacker fires at the attacker's NEXT turn-start,
// §38 exact) and consumes at the canonical healingBlock choke points
// (applyHealingToTarget/healingRoll, MA-0016/MA-0556 heal lane live).
export function parseSaveTargetEffect(action) {
  const key = action?.save_target_effect;
  if (!key || typeof key !== 'string' || key.trim() === '') return null;
  return { effect: String(key) };
}

// MA-1563: save-leg-specific damage pool (Swarm of Poisonous Snakes Bites
// "save_damage_dice":"4d6"/"save_damage_type":"Poison") — structured keys
// only, never prose. Byte-inert null for every row without the keys, so all
// legacy save chips keep rolling damage_dice_primary exactly as before. The
// consumer (saveChipPlan + resolveSaveLegDamageFields in MonsterCardModal)
// overrides the save transport formula/type so the save leg rolls 4d6 Poison
// instead of the attack pool's 2d6 piercing.
export function parseSaveDamageFields(action) {
  const dice = action?.save_damage_dice;
  if (dice == null || String(dice).trim() === '') return null;
  return { dice: String(dice).trim(), damageType: action?.save_damage_type ? String(action.save_damage_type) : null };
}

function hitClauseAutoGrantConditions(action) {
  if (hitChoiceArmed(action) || !Array.isArray(action?.hit_conditions)) return [];
  return action.hit_conditions.map(c => String(c).toLowerCase());
}

// MA-1459: rider payload hoisted (§45 complexity cap — MA-1451 lineage note
// that branch-heavy additions push buildHitConditionClause over 15).
function hitClauseRiderPayload(action) {
  const targetEffect = action?.hit_target_effect || null;
  const targetEffectAbility = targetEffect ? parseHitTargetEffectAbility(action) : null;
  const conditionRoll = parseHitConditionRoll(action);
  const abilityDrain = parseHitAbilityDrain(action);
  const pull = parseHitPull(action);
  const hpMaxReduce = parseHitHpMaxReduce(action);
  const attackerRecover = parseHitAttackerRecover(action);
  const grappleOngoingDamage = parseGrappleOngoingDamage(action);
  return {
    targetEffect,
    ...(targetEffectAbility ? { targetEffectAbility } : {}),
    ...(conditionRoll ? { conditionRoll } : {}),
    ...(abilityDrain ? { abilityDrain } : {}),
    ...(pull ? { pull } : {}),
    ...(hpMaxReduce ? { hpMaxReduce } : {}),
    ...(attackerRecover ? { attackerRecover } : {}),
    ...(grappleOngoingDamage ? { grappleOngoingDamage } : {}),
  };
}

export function buildHitConditionClause(action) {
  const conditions = hitClauseAutoGrantConditions(action);
  const riders = hitClauseRiderPayload(action);
  if (conditions.length === 0 && !riders.targetEffect && !riders.conditionRoll && !riders.abilityDrain && !riders.pull && !riders.hpMaxReduce && !riders.attackerRecover && !riders.grappleOngoingDamage) return null;
  return {
    conditions,
    escapeDc: action.escape_dc != null ? Number(action.escape_dc) : null,
    attackName: action?.name || 'Attack',
    ...riders,
  };
}

// MA-0019: structured target-eligibility prerequisite (monsters.json
// target_prerequisite, e.g. Aboleth Consume Memories — "Charmed or
// Grappled by the aboleth"). by_attacker requires the condition's
// activeConditionMeta[cond].source to match the monster (provenance
// stamped by the MA-0010 hit-clause and save-fail condition seams).
export function parseTargetPrerequisite(action) {
  const tp = action?.target_prerequisite;
  if (!tp || !Array.isArray(tp.conditions) || tp.conditions.length === 0) return null;
  return {
    conditions: tp.conditions.map(c => String(c).toLowerCase()),
    byAttacker: tp.by_attacker === true,
    attackName: action?.name || 'Action',
  };
}

export function targetPrerequisiteSatisfied({ prerequisite, conditions, conditionMeta, monsterName }) {
  if (!prerequisite) return { satisfied: true };
  for (const cond of prerequisite.conditions) {
    if (!(conditions || []).some(c => String(c).toLowerCase() === cond)) continue;
    if (!prerequisite.byAttacker) return { satisfied: true, condition: cond };
    if ((conditionMeta?.[cond]?.source || null) === monsterName) return { satisfied: true, condition: cond };
  }
  return { satisfied: false };
}

export function evaluateTargetPrerequisiteGate({ action, target, monsterName, campaignName, getRuntimeValue }) {
  const prerequisite = parseTargetPrerequisite(action);
  if (!prerequisite) return { prerequisite: null, satisfied: true };
  const conditions = getRuntimeValue(target?.name, 'activeConditions', campaignName) || [];
  const conditionMeta = getRuntimeValue(target?.name, 'activeConditionMeta', campaignName) || {};
  const result = targetPrerequisiteSatisfied({ prerequisite, conditions, conditionMeta, monsterName });
  if (result.satisfied) return { prerequisite, satisfied: true };
  const conditionLabels = prerequisite.conditions.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(' or ');
  const targetLabel = target?.name || 'the target';
  return {
    prerequisite,
    satisfied: false,
    popupHtml: `<div class="mc-prerequisite-refusal"><h3>Prerequisite Not Met</h3><p>${monsterName} can't use ${action.name} on ${targetLabel} — the target must be ${conditionLabels}${prerequisite.byAttacker ? ` by ${monsterName}` : ''}. No roll, nothing spent (GM-enforced target eligibility).</p></div>`,
    refusalLog: buildTargetPrerequisiteRefusalLog({ monsterName, actionName: action.name, targetName: target?.name || 'no target', prerequisite }),
  };
}

export function buildTargetPrerequisiteRefusalLog({ monsterName, actionName, targetName, prerequisite }) {
  const slug = String(actionName || prerequisite?.attackName || 'action').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const conditionLabels = prerequisite.conditions.map(c => c.charAt(0).toUpperCase() + c.slice(1)).join(' or ');
  return {
    type: 'automation',
    automationType: `${slug}_refused`,
    characterName: monsterName,
    abilityName: actionName || prerequisite?.attackName,
    targetName,
    description: `${monsterName} ${actionName} refused — ${targetName} does not satisfy the prerequisite (${conditionLabels}${prerequisite.byAttacker ? ` by ${monsterName}` : ''}). No save rolled, nothing spent.`,
    timestamp: Date.now(),
  };
}

// MA-0352: authored HP-threshold kill clause (Banshee Deathly Wail —
// "Failure: If the target has 25 Hit Points or fewer, it drops to 0 Hit
// Points"). Numeric threshold arm threaded onto the save context for the
// failed-save threshold-kill seam in saveProcessing. Byte-inert null for
// every row without the authored numeric key.
export function parseHpThresholdKillClause(action) {
  const value = Number(action?.hp_threshold_kill);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// MA-0030: authored success-immunity (e.g. Abominable Yeti Chilling Gaze —
// "Success: immune to this yeti's Chilling Gaze for 1 hour"). A target that
// already carries the te sourced from this monster refuses the row click:
// popup + <action>_refused (immunity) log, zero save prompt.
// OWNER-LAW producer-contract guard (no-fallbacks law + Data Authority,
// fix#26 guard idiom): the immunity duration drives the enforcement clock in
// grantSuccessImmunity, so an authored FINITE duration_minutes is REQUIRED —
// every public/data/monsters.json success_immunity row authors it (disk
// census 2026-11-29: all 9 rows — gaze 60 ×2, FP 1440 ×7). The retired
// `|| 60` fabricated a 1-hour immunity nobody wrote (and mis-armed 600
// rounds + the wrong sweep class); a missing/non-finite byte is a data hole:
// console.error LOUD and THROW before any write, never a default.
// NB-3 (2026-11-29): the display-label default `si.duration || '1_hour'` is
// retired the same way — the same 9-row census proves every row authors a
// string `duration` (gaze "1_hour" ×2, FP "24_hours" ×7), so an absent one
// is a data hole, not a license to print a label nobody wrote.
export function parseSuccessImmunity(action) {
  const si = action?.success_immunity;
  if (!si || !si.effect) return null;
  const durationMinutes = Number(si.duration_minutes);
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    console.error('[MonsterCardHelpers] refusing a success_immunity row without a finite authored duration_minutes (owner duration law 2026-11-29 — the clock is the authored count at 1 round = 6 seconds, never a fabricated default) — got', si.duration_minutes, 'on effect', si.effect);
    throw new Error('parseSuccessImmunity requires an authored finite duration_minutes — never a fabricated immunity duration');
  }
  if (typeof si.duration !== 'string' || !si.duration) {
    console.error('[MonsterCardHelpers] refusing a success_immunity row without an authored string duration label (NB-3 2026-11-29 — all 9 disk rows author one; the || \'1_hour\' display default is retired, never a fabricated label) — got', JSON.stringify(si.duration), 'on effect', si.effect);
    throw new Error('parseSuccessImmunity requires an authored string duration label — never a fabricated display default');
  }
  return {
    effect: String(si.effect),
    duration: si.duration,
    durationMinutes,
  };
}

export function gazeImmunityActive({ action, target, monsterName, targetEffects }) {
  const immunity = parseSuccessImmunity(action);
  if (!immunity || !target) return null;
  const te = (targetEffects || []).find(e =>
    e.target === target.name && e.effect === immunity.effect && e.source === monsterName);
  return te ? immunity : null;
}

export function buildGazeImmunityRefusalLog({ monsterName, actionName, targetName }) {
  const slug = String(actionName || 'action').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return {
    type: 'automation',
    automationType: `${slug}_refused (immunity)`,
    characterName: monsterName,
    abilityName: actionName,
    targetName,
    description: `${targetName} is immune to ${monsterName}'s ${actionName} (save-granted immunity) — no save rolled, no damage, nothing spent.`,
    timestamp: Date.now(),
  };
}

export function buildChargeBonusGrantLog({ monsterName, offer, total }) {
  return {
    type: 'automation',
    automationType: 'conditional_damage_granted',
    characterName: monsterName,
    abilityName: offer.attackName,
    description: `${monsterName} ${offer.attackName} charge bonus granted (${offer.condition}) — +${total} ${offer.damageType} (${offer.formula}).`,
    timestamp: Date.now(),
  };
}

export function buildChargeBonusDeclineLog({ monsterName, offer }) {
  return {
    type: 'automation',
    automationType: 'conditional_damage_declined',
    characterName: monsterName,
    abilityName: offer.attackName,
    description: `${monsterName} ${offer.attackName} charge bonus declined (${offer.condition}) — base damage only.`,
    timestamp: Date.now(),
  };
}

// MA-0325: authored two-handed versatile-damage variant (monsters.json
// damage_dice_two_handed, e.g. Azer Warhammer "1d8 + 3, or 1d10 + 3 if used
// with two hands"). ALTERNATIVE primary dice (unlike MA-0007's ADDITIVE
// conditional_damage): the HIT popup offers a GM-adjudicated choice
// (MA-0007 offer-on-result shape); picking two-handed swaps the auto-damage
// formula before Done, so the variant leg can actually surface. Rows without
// the key are byte-inert (null).
export function buildTwoHandedVariantOffer(action, name) {
  const variant = action?.damage_dice_two_handed;
  const base = action?.damage_dice_primary;
  if (!variant || !base || variant === base) return null;
  const damageType = action?.damage_type_primary || '';
  return {
    formula: variant,
    baseFormula: base,
    damageType,
    label: `Two-Handed: ${variant} ${damageType}?`,
    attackName: name || action?.name || 'Attack',
  };
}

// MA-0855: authored condition-choice rider (monsters.json hit_choice, e.g.
// Githzerai Psion Psychic Warp — "the githzerai's choice of (A) the Charmed
// condition … or (B) the Prone condition, provided the target is a Large or
// smaller creature"). MA-0325 offer-on-result mirror, but this selects WHICH
// CONDITION to grant rather than which damage dice: the HIT popup offers a GM
// chooser, the picked condition is the ONLY one granted, and buildHitCondition-
// Clause suppresses the hit_conditions array auto-grant whenever hit_choice is
// armed. Byte-inert when the structured key is absent (null → no chooser, all
// other rows unchanged).
export function buildHitChoiceOffer(action, name) {
  const hc = action?.hit_choice;
  if (!hc || !Array.isArray(hc.options) || hc.options.length === 0) return null;
  const options = hc.options.map(o => String(o).toLowerCase());
  const attackName = name || action?.name || 'Attack';
  const optionLabels = options.map(c => c.charAt(0).toUpperCase() + c.slice(1));
  return {
    options,
    label: `Condition Choice: ${optionLabels.join(' or ')}`,
    note: hc.note || null,
    attackName,
  };
}

export function buildHitChoiceSelectedLog({ monsterName, offer, chosen, targetName = null }) {
  const optionLabels = offer.options.map(c => c.charAt(0).toUpperCase() + c.slice(1));
  const label = chosen.charAt(0).toUpperCase() + chosen.slice(1);
  return {
    type: 'automation',
    automationType: 'hit_choice_selected',
    characterName: monsterName,
    abilityName: offer.attackName,
    targetName,
    description: `${monsterName} ${offer.attackName} hit choice — GM chose ${label} of (${optionLabels.join(' or ')}); only ${label} applied.${offer.note ? ` ${offer.note}` : ''}`,
    timestamp: Date.now(),
  };
}

// shape of handlePlainDamage.applyHitClauseConditions (type:'condition' +
// condition field + source meta) so badges/tests treat the chooser grant the
// same as any other hit-clause condition grant.
export function buildHitChoiceAppliedLog({ offer, chosen, targetName }) {
  const label = chosen.charAt(0).toUpperCase() + chosen.slice(1);
  return {
    type: 'condition',
    action: 'applied',
    characterName: targetName,
    condition: label,
    reason: `${offer.attackName} (GM choice)`,
    note: offer.note || null,
    timestamp: Date.now(),
  };
}

// A Done pressed without any popup choice must NEVER over-grant both options
// (RAW-wrong). This records the undecided leg honestly: no condition granted.
export function buildHitChoiceAdvisoryLog({ monsterName, offer, targetName = null }) {
  const optionLabels = offer.options.map(c => c.charAt(0).toUpperCase() + c.slice(1));
  return {
    type: 'automation',
    automationType: 'hit_choice_undecided',
    characterName: monsterName,
    abilityName: offer.attackName,
    targetName,
    description: `${monsterName} ${offer.attackName} choice undecided — no condition granted (GM made no popup choice; options were ${optionLabels.join(' or ')}).`,
    timestamp: Date.now(),
  };
}

// MA-0436: authored melee-or-ranged dual-mode variant (monsters.json
// damage_dice_ranged + range "N/M" band, e.g. Bugbear Javelin "2d6 + 2 in
// melee or 1d6 + 2 at range"). MA-0325 mirror: ALTERNATIVE primary dice
// offered on the HIT popup; picking ranged swaps the Done auto-damage formula.
// Arming requires the authored variant dice AND the melee-or-ranged wording —
// rows without both are byte-inert (null). Range band is advisory
// (gridless-lenient, playbook §42): normalFt/longFt ride the offer for logs.
export function parseRangedBand(range) {
  if (!range || typeof range !== 'string') return null;
  const match = range.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return null;
  return { normalFt: Number(match[1]), longFt: Number(match[2]) };
}

// Bestiary attack rows carry the range either structured (`reach`/`range`) or
// authored in prose ("Ranged Weapon Attack: … range 80/320 ft., …"). Resolve
// the RAW range token (string/number) so dual notation survives to
// rangePairToFeet for band adjudication; when nothing is derivable return
// null → the band stays LENIENT (never invent a numeric limit).
export function resolveAttackRange(action) {
  if (action?.reach) return action.reach;
  if (action?.range) return action.range;
  const prose = /(?:\breach|\brange)\s+(\d+(?:\s*\/\s*\d+)?)\s*(?:feet|ft\.?)/i.exec(action?.description || '');
  return prose ? `${prose[1].replace(/\s+/g, '')} ft.` : null;
}

// MA-0529: dice-identical dual-mode rows (Cult Fanatic Dagger "1d4 + 2" in
// BOTH modes) still carry a RAW 20/60 band — the mode CHOICE is enforced even
// when no dice swap exists, so an authored "N/M" band arms the chooser with
// formula === baseFormula (band advisory rides the ranged-select log). Rows
// with NO band and identical/absent variant dice stay byte-inert (null).
function rangedVariantRowArmed(row, band) {
  const variant = row.damage_dice_ranged;
  const base = row.damage_dice_primary;
  if (!base) return false;
  if (!band && (!variant || variant === base)) return false;
  return /melee or ranged/i.test(row.description || '');
}

export function buildRangedVariantOffer(action, name) {
  const row = action || {};
  const variant = row.damage_dice_ranged;
  const base = row.damage_dice_primary;
  const band = parseRangedBand(row.range);
  if (!rangedVariantRowArmed(row, band)) return null;
  const damageType = row.damage_type_primary || '';
  return {
    formula: variant || base,
    baseFormula: base,
    damageType,
    label: `Ranged: ${variant || base} ${damageType}?`,
    attackName: name || row.name || 'Attack',
    range: row.range || null,
    normalFt: band ? band.normalFt : null,
    longFt: band ? band.longFt : null,
  };
}

// MA-0539: PURE-ranged rows (authored "N/M" band, NO reach, no melee mode) —
// rangeToFeet cannot split bands and no chooser applies (MA-0436 chooser is
// melee-or-ranged only). Gridless/no-token-gate rows record the authored band
// as an advisory rangeReason so the attack log carries band truth.
export function buildRangedBandAdvisory(action) {
  if (!action || action.reach) return null;
  const band = parseRangedBand(action.range);
  if (!band) return null;
  return `Range band ${band.normalFt}/${band.longFt} ft — gridless: advisory (GM-enforced).`;
}

export function buildRangedVariantSelectLog({ monsterName, offer, mode, defaulted = false, rangeNote = null }) {
  const formula = mode === 'ranged' ? offer.formula : offer.baseFormula;
  return {
    type: 'automation',
    automationType: mode === 'ranged' ? 'ranged_variant_selected' : 'melee_variant_selected',
    characterName: monsterName,
    abilityName: offer.attackName,
    description: `${monsterName} ${offer.attackName} ${mode === 'ranged' ? 'RANGED' : 'melee'} variant selected${defaulted ? ' (default — no popup choice made)' : ''} — ${formula} ${offer.damageType} applied on Done.${rangeNote ? ` ${rangeNote}` : ''}`,
    timestamp: Date.now(),
  };
}

export function buildTwoHandedVariantSelectLog({ monsterName, offer, hands, defaulted = false }) {
  const formula = hands === 'two-handed' ? offer.formula : offer.baseFormula;
  return {
    type: 'automation',
    automationType: hands === 'two-handed' ? 'two_handed_variant_selected' : 'one_handed_variant_selected',
    characterName: monsterName,
    abilityName: offer.attackName,
    description: `${monsterName} ${offer.attackName} ${hands === 'two-handed' ? 'TWO-HANDED' : 'one-handed'} variant selected${defaulted ? ' (default — no popup choice made)' : ''} — ${formula} ${offer.damageType} applied on Done.`,
    timestamp: Date.now(),
  };
}

const GATED_MONSTER_REACTIONS = {
  feather_fall: { effect: 'feather_fall', trigger: 'falling', label: 'Feather Fall', icon: 'fa-feather' },
  // MA-0013: Aberrant Cultist Counterspell (2/Day) — reactive spell-cast
  // reaction. Gate is a spell-origin campaign lastAttack by a NON-monster
  // attacker, unresolved-as-countered (CLA-325 spell-origin seam). RAW:
  // spell level ≤3 auto-countered; ≥4 ability check d20+spellcasting mod
  // vs DC 10+spellLevel (CLA-322 dispel shape, single ability mod — no PB;
  // boundary per SRD 5.1 "3rd level or lower fails / 4th or higher checks"
  // — #1207, the retired <3/≥3 split checked one level early).
  counterspell: { effect: 'counterspell', trigger: 'enemy_spell_cast', label: 'Counterspell', icon: 'fa-shield' },
  // MA-0329: Azer Pyromancer Hellish Rebuke (2/Day) — reactive spell-damage
  // reaction. RAW trigger: takes damage from a creature it can see within
  // 60 ft (no vision model in-app — seen is GM-enforced advisory, CLA-325).
  // Gate reads the campaign lastAttack the monster as damaged target with
  // damage dealt (same identity/damage fields the PC-side reactionDamage
  // consumers gate on); DEX save vs the authored spell DC (15, MA-0328
  // lineage), 2d10 fire half on save, 2/Day spend + round latch.
  hellish_rebuke: { effect: 'hellish_rebuke', trigger: 'takes_damage', label: 'Hellish Rebuke', icon: 'fa-fire' },
  // MA-0341: Bandit Captain Parry — reactive defense reaction. RAW trigger:
  // hit by a melee attack roll while wielding a weapon (equip precondition is
  // GM-enforced advisory, CLA-325); response +2 AC against THAT attack.
  // Gate keys off the campaign lastAttack identity: melee weaponType, this
  // monster as target, hit, and damage NOT yet applied via Done (abandoned
  // popup window). Press stamps _parry_ac_bonus on the target's activeBuffs
  // (getParryAcBonus channel — mirrors SP-125 warding_bond acBonus), consumed
  // by the next resolved attack in attackPostProcessing. At Will sentinel
  // (usage:'At Will'+uses:999) — RAW unlimited, no uses/day; 1/round latch
  // (_parry_usedRound, MA-0013 counterspell shape).
  parry: { effect: 'parry', trigger: 'melee_hit', label: 'Parry', icon: 'fa-shield-halved' },
  // MA-1170: Mind Flayer Arcanist Shield — reactive +5 AC defense reaction
  // (2024 Monster Core: reaction when targeted by a spell, cast Shield, +5 AC
  // against the triggering attack roll; AC 16 → 21). Gate keys off the RAW
  // campaign lastAttack spell-origin (isSpellOriginLastAttack MA-0013 seam,
  // MA-0245 storeCampaignLastAttack fallback makes weaponType useless here)
  // with this monster as target, damage NOT yet committed (limited_foresight
  // MA-0548 pending-window — the shield hardens the roll before Done). Press
  // stamps activeBuffs {effect:'shield', acBonus:5, oneShot:true} — the +5
  // fold is the EXISTING generic channel getShieldAcBonus
  // (loggedDiceRollUtils.js:49) read at useLoggedDiceRollAttack.js:481 against
  // ANY acTargetName; zero new AC math. OneShot flag separates the monster
  // reaction buff from the persistent PC Shield-spell buff (shieldHandler.js —
  // that one survives every attack until its turn-start expiry). Consumed by
  // the next resolved attack against the defender in attackPostProcessing
  // (consumeShieldAcBonus, parry_consumed MA-0341 lineage). At Will sentinel
  // (usage:'At Will'+uses:999, MA-1140 shape) — the chip counter stays honest:
  // every press spends MONSTER_REACTION_USES[shield] (999→998…) + 1/round
  // latch (_shield_usedRound, MA-0013 shape) + lastAttack.shieldResolved stamp.
  shield: { effect: 'shield', trigger: 'targeted_by_spell', label: 'Shield', icon: 'fa-shield' },
  // MA-1463: Shield Guardian Protection — reactive +5 AC defender-side defense
  // reaction (MM: an attack roll hits the amulet wearer within 5 ft; the wearer
  // gains +5 AC, including against the triggering attack, until the start of
  // the guardian's next turn). Defender is NOT the guardian: the wearer is
  // identified press-time via the GM-armed cs.targetName seam (MA-0882/MA-0891
  // getTargetFromAttacker — no amulet-persistence subsystem in-app; §42 gridless
  // advisory). Gate keys off the campaign lastAttack identity against the WEARER
  // (targetName===wearer, hit, damage not yet applied — parry MA-0341 /
  // redirect MA-0891 pending-window lineage) + round latch (_guardian_protection_
  // usedRound, MA-0013 shape). At Will (usage:'At Will'+uses:999, MA-1140
  // shape): MONSTER_REACTION_USES is NEVER written (parry never-spends shape).
  // Press stamps the ONE-SHOT buff {effect:'guardian_protection', name:'Guardian
  // Protection', acBonus:5, oneShot:true} on the WEARER's activeBuffs — folded
  // via the EXISTING generic channel (getGuardianProtectionAcBonus
  // loggedDiceRollUtils + computeEffectiveAc hitResolution, MA-1170 shield
  // lineage) and consumed by the next resolved attack (attackPostProcessing
  // consumeGuardianProtectionAcBonus); guardian-turn-start expiry rides ONE
  // anchor clock (§38, MA-0548 expireOnCreatureName shape). Refusals log-only
  // (§235d). Grants carry NO popupHtml (§217 pending-Done survival).
  guardian_protection: { effect: 'guardian_protection', trigger: 'attacked_by_hit', label: 'Protection', icon: 'fa-shield-heart' },
  // MA-1488: Spectator Spell Reflection — two-faced reactive retaliation
  // (MM: the spectator succeeds a spell's save OR a spell's attack roll
  // misses it; the CASTING creature takes a Dex save vs DC 12 or eats 3d6
  // Force — RAW silent on a save success, dc_success:'none' MV-20 kill).
  // Formerly the ungated generic save-shell chip: fired ANY time, spent
  // NOTHING, half-leaked on success (§128 live repro). Gate keys off the
  // campaign lastAttack spell-origin (isSpellOriginLastAttack MA-0013 seam)
  // aimed at the monster with a miss face (hit:false, MA-0245 stamp) or a
  // save-success face (saveResult:'success' MA-0816 + targetResults fold
  // §893) — monsterSpellReflectionIdentityRefusal, jinx MA-0895 service
  // lineage. 1/round latch (_spell_reflection_usedRound, MA-0013 shape) +
  // every press spends MONSTER_REACTION_USES[spell_reflection] (At Will
  // sentinel usage:'At Will'+uses:999, shield/jinx spend-every-press shape).
  // The generic ActionSaveRoll chip is SUPPRESSED on gated rows (sole-press
  // mandate) — MA-0694 self-buff suppression precedent. Refusals log-only
  // (§235d). See services/encounters/monsterSpellReflection.js.
  spell_reflection: { effect: 'spell_reflection', trigger: 'spell_miss_or_save_success', label: 'Spell Reflection', icon: 'fa-arrows-turn-right' },
  // MA-0895: Goblin Hexer Jinx — reactive miss-negation reaction. RAW trigger:
  // a creature the hexer can see hits it with an attack roll (seen is
  // GM-enforced advisory, CLA-325); response: the ATTACKER makes a WIS save
  // vs DC 13, and on a failed save THE ATTACK MISSES INSTEAD. Gate keys off
  // the campaign lastAttack identity (parry MA-0341 pending-Done window —
  // hit:true, damageApplied:false), NOT the generic save-shell whose isolated
  // block save never consumed the save_effect clause. FAIL stamps
  // campaign.pendingJinx; the resolve consumer in handlePlainDamage
  // (consumePendingJinxOnResolve, MA-0891 redirect twin) converts the pending
  // attack to hit:false + zero damage BEFORE Done commits it. At Will
  // sentinel (usage:'At Will'+uses:999) — RAW unlimited; 1/round latch
  // (_jinx_negate_usedRound) + lastAttack.jinxResolved identity stamp.
  jinx_negate: { effect: 'jinx_negate', trigger: 'attacked_by_missable_hit', label: 'Jinx', icon: 'fa-eye' },
  // MA-0399: Black Pudding Split — reactive self-duplication reaction. RAW
  // trigger: while Large/Medium with 10+ HP, becomes Bloodied OR is subjected
  // to Lightning/Slashing damage. The gate reads live combatSummary HP
  // (bloodied: currentHp <= floor(maxHp/2), applyDamage.js threshold math)
  // and the campaign lastAttack damageTypes (handlePlainDamage stamp) —
  // "subjected to" is satisfied even when immunity zeroes the damage.
  // No monster-duplication subsystem exists (§7 no-consumer family), so the
  // response is a GM-executed advisory record (CLA-325, MA-0006 record-only
  // precedent): popup + ability_use log carry the exact duplication
  // instruction (one size smaller, floor(hp/2) each, own initiative).
  // At Will sentinel (usage:'At Will'+uses:999, MA-0341 shape) — RAW
  // unlimited; 1/round latch (_split_usedRound) + lastAttack.splitResolved
  // event stamp are the only fire limits.
  split: { effect: 'split', trigger: 'bloodied_or_lightning_slashing', label: 'Split', icon: 'fa-droplet' },
  // MA-0467: Celestial Spirit (Defender) Healing Touch — self-initiated touch
  // heal reaction (2024 PHB: reaction, touch, target regains 2d8+spell level).
  // No attack event gates it (unlike parry/counterspell) — GM-click fires the
  // touch, gated by the 1/round latch + At Will sentinel (usage:'At Will'+
  // uses:999, MA-0341 shape) + touch reach (isWithinRange 5 ft., gridless
  // lenient §42) + a live wound on the target. Dice fold via the summon seam
  // ("spell level"→slotLevel, MA-0465 lineage); heal rides the canonical
  // applyHealingToTarget choke point (MA-0367).
  heal: { effect: 'heal', trigger: 'touch', label: 'Healing Touch', icon: 'fa-hand-holding-medical' },
  // MA-0516: Construct Spirit (Clay) Berserk Lashing — reactive attack
  // reaction (2024 PHB: take damage from a creature → Slam attack vs THAT
  // creature, or half-speed move, advisory). Gate is the campaign lastAttack
  // identity (same damaged-target/damage-dealt probe as hellish_rebuke
  // MA-0329 — any weapon OR spell damage arms; "if possible" move-alternative
  // stays GM-adjudicated, CLA-325). The response routes the folded Slam row
  // from the summoned combatant's actions (attack_bonus backfill + dice token
  // fold, MA-0465/0284 caster-fold lineage) through the modal's existing
  // attack-roll seam (deps.handleAttack) against the triggering attacker.
  // Unfolded rows (EB-direct join, off-RAW route per MA-0286 adjudication)
  // refuse honestly — no false +0 auto-hit. At Will sentinel
  // (usage:'At Will'+uses:999, MA-0341 shape) — RAW unlimited; 1/round latch
  // (_attack_usedRound) + lastAttack.berserkLashingResolved identity stamp.
  attack: { effect: 'attack', trigger: 'damage_taken', label: 'Berserk Lashing', icon: 'fa-hand-fist' },
  // MA-0544: Cyclops Oracle Portent — d20-replacement pool reaction. No
  // D20-Test event dispatch exists app-wide (advisory-pool floor, CLA-325):
  // GM-click when a D20 Test happens, the app rolls the 1d20 and STORES it
  // on the monster's runtime `portentRolls` pool; replacement-application
  // stays GM-enforced, logged clearly. The authored recharge "4-6" is the
  // real economy: fire spends MONSTER_RECHARGE_KEY[Portent] via
  // spendMonsterRecharge (MA-0031) — second press refuses honestly until a
  // d6 4+ at the monster's own turn-start regains it (rollMonsterRecharges,
  // turnStartEffects seam; the spent stamp IS the regain registration).
  portent: { effect: 'portent', trigger: 'd20_test_seen', label: 'Portent', icon: 'fa-dice-d20' },
  // MA-0548: Cyclops Sentry Limited Foresight — pre-roll cloud reaction.
  // RAW trigger: a creature the cyclops can see makes an attack roll
  // against it (vision is GM-enforced advisory, CLA-325). Gate is the
  // campaign lastAttack identity (parry MA-0341 lineage, WITHOUT the
  // hit requirement — the roll is clouded before its result is committed;
  // damageApplied:true refuses as too-late). Response: te
  // `disadvantage_attack_rolls` on the ATTACKER (MA-0542 registered te,
  // consumer bumpCount(attackDisadvantageCount) in conditionEffects.js)
  // + self te `next_attack_advantage` with vexTarget = the attacker
  // (CLA-341 verified target-scoped adv channel, §69) — one merged
  // addExpiration anchored on the cyclops (MA-0016/§38 anchor leg fires
  // at its NEXT turn-start; RAW end-of-turn anchor is the accepted
  // advisory residual). Economy is the authored recharge "6"
  // (spendMonsterRecharge MA-0031 — the spent stamp IS the regain
  // registration via rollMonsterRecharges at the monster's turn-start)
  // + the 1/round latch (`_limited_foresight_usedRound`, MA-0013 shape).
  limited_foresight: { effect: 'limited_foresight', trigger: 'attacked_by_seen', label: 'Limited Foresight', icon: 'fa-eye' },
  // MA-0681: Elemental Cultist Elemental Absorption (1/Day) — reactive
  // damage-taken reaction. RAW trigger: takes Acid/Cold/Fire/Lightning/
  // Thunder damage; response gives Resistance to THAT instance + 10 THP.
  // Press-at-pending-hit (parry MA-0341 precedent — defender presses the
  // chip on their OWN initiative card over the attacker's pending HIT popup,
  // before Done commits damage). The press stamps a one-shot activeBuffs
  // resistance entry ({effect:'elemental_absorption', resistanceTypes:[<type>]}),
  // grants 10 THP via the canonical tempHpService replace-if-larger channel
  // (MA-0275 producer lineage), spends the 1/Day use (MONSTER_REACTION_USES
  // MA-0013 spend shape), and marks the campaign lastAttack absorbed. The
  // HALVING rides the canonical resistance pipeline: applyDamage.
  // resolveCreatureDefenses folds the armed buff's resistanceTypes into the
  // NPC target's resistances (computeDamageAfterResistancesWithDetails →
  // floor(raw/2)); the 10 THP then absorbs the halved instance before HP
  // (absorbWithTempHp). Done on the pending popup applies it. The armed buff
  // is one-shot — consumed once the triggering attack resolves
  // (consumeElementalAbsorption in attackPostProcessing, parry_consumed
  // lineage), so a later hit never re-halves. Non-elemental damage / spent
  // uses refuse honestly (elemental_absorption_refused, zero spend).
  elemental_absorption: { effect: 'elemental_absorption', trigger: 'damage_taken_elemental', label: 'Elemental Absorption', icon: 'fa-cube' },
  // MA-0891: Goblin Boss Redirect Attack — reactive retarget reaction. RAW
  // trigger: a creature the goblin can see makes an attack roll against it
  // (vision is GM-enforced advisory, CLA-325). Press-over-pending lineage
  // (parry MA-0341/§217 — defender chip pressed while the attacker's HIT
  // popup is pending, no popupHtml on success so the pending Done survives).
  // Gate is campaign lastAttack identity (pending attack against the boss,
  // damage not yet committed) + the GM-armed cs.targetName seam
  // (getTargetFromAttacker MA-0882 shape — the goblin's own card-armed
  // Small/Medium ally is the chosen redirect target; no_target/self_target/
  // size refuse zero-spend). Economy: MONSTER_REACTION_USES +
  // `_redirect_attack_usedRound` 1/round latch (MA-0881 shape), At Will
  // sentinel (usage:'At Will'+uses:999, MA-0341 shape). Press stamps campaign
  // pendingRedirect + lastAttack retarget fields; the victim swap rides the
  // resolve consumer in handlePlainDamage (consumePendingRedirectOnResolve),
  // te `redirect_attack` lands on the ALLY rounds:1. 5-ft proximity + the
  // physical position swap are gridless GM-enforced advisory (§42/§70).
  redirect_attack: { effect: 'redirect_attack', trigger: 'attacked_by_seen', label: 'Redirect Attack', icon: 'fa-right-left' },
  // MA-1354: Psychic Gray Ooze Mind Corrosion — reactive punish-the-caster
  // reaction. RAW trigger: the ooze fails a saving throw against a spell or
  // other magical effect created by a creature; response: the TRIGGERING
  // creature takes 1d6 Psychic (no save — flat). Gate keys off the RAW
  // campaign lastAttack identity (hellish_rebuke MA-0329 lineage — read the
  // RAW lastAttack, not the normalized wrapper): this monster as save-fail
  // target (saveResult:'failure'), spell-origin via isSpellOriginLastAttack
  // (MA-0013/MA-1170 seam), and an identifiable triggering creature other
  // than the ooze (saveless flat-damage-to-triggerer channel — same
  // applyDamageToTarget producer as hellish_rebuke MA-0725 / MA-1242).
  // At Will sentinel (usage:'At Will'+uses:999, MA-0006/0300/0305 shape) —
  // RAW unlimited; 1/round latch (_mind_corrosion_usedRound, MA-0013 shape)
  // + lastAttack.mindCorrosionResolved event stamp give the honest
  // 1-per-trigger limit. No range on the RAW row — no range gate.
  mind_corrosion: { effect: 'mind_corrosion', trigger: 'fails_save_vs_spell', label: 'Mind Corrosion', icon: 'fa-brain' },
  // MA-1407: Rust Monster Reflexive Antennae — reactive defender reaction.
  // RAW trigger: an attack roll hits the rust monster; response: the rust
  // monster uses Antennae — the attacker makes a DC 11 Dexterity save
  // (numerics carried from the Antennae action row: save_dc 11, Dexterity;
  // RAW Antennae carry NO damage dice — the corrosion ladder is a
  // GM-enforced advisory on the attacker's metal object, CLA-325 / MA-0399
  // record-only precedent — so the resolver adjudicates the save leg via
  // the hellish_rebuke MA-0329 createSaveListener seam with dcSuccess:'none'
  // and logs the corrosion outcome, never fabricating HP damage).
  // Gate keys off the campaign lastAttack identity (parry MA-0341 lineage —
  // this monster as target with hit:true; PC attacks stamp top-level
  // hit:true on committed attack rolls, live-verified in the MA-1407
  // transcript). At Will sentinel (usage:'At Will'+uses:999, MA-0341 shape)
  // — RAW unlimited; 1/round latch (_reflexive_antennae_usedRound, MA-0013
  // shape) + lastAttack.reflexiveAntennaeResolved event stamp give the honest
  // 1-per-trigger limit.
  reflexive_antennae: { effect: 'reflexive_antennae', trigger: 'attacked_by_hit', label: 'Reflexive Antennae', icon: 'fa-bug' },
  // MA-1510: Sphinx of Wonder Burst of Ingenuity — buff-the-roller reaction
  // (MM: the sphinx or another creature within 30 ft makes an ability check
  // or saving throw; +2 to the roll, 2/Day). No pending-attack event exists
  // for checks/saves, so the roller is identified press-time via the
  // sphinx's OWN card-armed cs.targetName seam (MA-1463 guardian wearer-
  // press lineage — self is RAW-legal, no self_target refusal). Press arms a
  // ONE-SHOT activeBuffs {effect:'burst_of_ingenuity', saveBonus:2} on the
  // ROLLER (guardian_protection MA-1463 oneShot channel); the +2 folds and
  // the stamp CONSUMES at the roller's next check/skill (d20RollComputation
  // pendingSkillCheckBonus fold-seam mirror) or save resolution
  // (saveProcessing.processNpcSave + SavePromptModal — the live
  // warding_bond saveBonus fold seams §76). Economy: numeric uses:2/
  // maxUses:2 (the "2/Day" STRING was a NaN null-gate, MA-1502) — every
  // press spends MONSTER_REACTION_USES[burst_of_ingenuity] (MA-0013 shape)
  // + 1/round latch (_burst_of_ingenuity_usedRound). 30-ft proximity is
  // gridless advisory (§42); rest-rearm GM-enforced (§70). See
  // services/encounters/monsterBurstOfIngenuity.js.
  burst_of_ingenuity: { effect: 'burst_of_ingenuity', trigger: 'ability_check_or_save', label: 'Burst of Ingenuity', icon: 'fa-lightbulb' },
};

const SIZE_LADDER = ['colossal', 'gargantuan', 'huge', 'large', 'medium', 'small', 'tiny'];

export function oneSizeSmaller(size) {
  const idx = SIZE_LADDER.indexOf(String(size || '').toLowerCase());
  if (idx === -1 || idx === SIZE_LADDER.length - 1) return null;
  const smaller = SIZE_LADDER[idx + 1];
  return smaller.charAt(0).toUpperCase() + smaller.slice(1);
}

export function isSpellOriginLastAttack(lastAttack) {
  if (!lastAttack) return false;
  return lastAttack.rollType === 'spell-attack'
    || lastAttack.rollType === 'spell-save'
    || lastAttack.attackType === 'spell'
    || lastAttack.isSpellDamage === true
    || !!lastAttack.damageSchool
    || (lastAttack.saveType != null && lastAttack.saveDc != null);
}

// A counterspell reaction must be provoked by someone ELSE's spell — a
// monster-origin lastAttack (this creature's own spell, or any monster cast)
// never satisfies the trigger, so PC attacker type is required.
export function counterspellTriggerSatisfied({ lastAttack, attackerIsPC }) {
  return isSpellOriginLastAttack(lastAttack) && attackerIsPC === true;
}

export function counterspellGate({ lastAttack, attackerIsPC, monsterName, currentRound, storedUses, usedRound, action }) {
  if (!counterspellTriggerSatisfied({ lastAttack, attackerIsPC })) {
    return { ok: false, reason: 'trigger', message: `Counterspell: no enemy spell to counter — ${monsterName} can only react to a spell cast by another creature.` };
  }
  if (lastAttack.counterspellResolved === true) {
    return { ok: false, reason: 'countered', message: `Counterspell: ${lastAttack.attackName || 'that spell'} is already resolved against — refused.` };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Counterspell face;
  // the CANONICAL comment for this file's 12 sibling gates, which carry the
  // IDENTICAL `Number(currentRound) || 0` tail): validate-first finiteness leg.
  // The retired `|| 0` tail LAUNDERED a corrupt round into 0 — `round > 0` then
  // FALSE, so the round-latch gate SKIPPED (fail-open: a second Reaction inside
  // the same round), and the resolver's latch stored the RAW corrupt round so
  // every later press missed the latch too (permanent fail-open). Census: the
  // SOLE producer (readGatedReactionContext :2452 `Number(cs?.round ?? 1)`)
  // hands a finite number on every healthy face (no combat / nullish round → 1),
  // so the tail was corrupt-only (a non-numeric cs.round → NaN; JSON disk cannot
  // persist NaN — a runtime-store hole, the #1166[a] shape). The guard refuses
  // loud + log-only (the resolver's pre-existing `!gate.ok` refusal transport:
  // <effect>_refused row, zero writes — the refusal precedes the latch+spend,
  // CLA-361). Finite faces (0 included — the tail was IDENTITY for 0) are
  // byte-unchanged. Full per-face census: .opencode/plans/fixpass-1174-mch-zero-gates.md.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0013] Counterspell — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: 'Counterspell: the combat round is unreadable — nothing rolled, nothing spent.' };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: `Counterspell: Reaction already used this round — refused.` };
  }
  const used = Number((storedUses && storedUses.counterspell) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: `Counterspell: ${limit}/Day uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.` };
  }
  return { ok: true, used, limit };
}

// CLA-322 dispel-check arithmetic, SRD 5.1 boundary: level ≤3 auto-countered
// (no roll — "If the creature is casting a spell of 3rd level or lower, its
// spell fails and has no effect"); ≥4 d20 + spellcasting ability modifier vs
// DC 10 + spell level (ability mod only, never PB stacked). rollD20 is a
// thunk so the auto path never rolls. #1207: the boundary was <3/≥3 — one
// level early (a 3rd-level spell is "3rd level or lower" = AUTO; CLA-322
// itself cited the correct ≤3/≥4 split).
export function resolveCounterspellCheck({ spellLevel, abilityMod, rollD20 }) {
  // Class A #1209 (S184): the retired `Number(spellLevel) || 0` LAUNDERED a
  // corrupt level to 0 = cantrip = AUTO-counter — the #1174 round-latch shape
  // on the level face: NaN from a garbage stamp (the caller's resolveSpellLevel
  // `Number(...)` admits NaN; `??` never catches it) → 0 → ≤3 → auto — a
  // monster silently auto-countering a spell whose level is unreadable,
  // spending a use on a guaranteed win and stamping the cast resolved.
  // Validate-first: a spell level IS a non-negative integer (0 = cantrip is an
  // AUTHORED value; absence/null/NaN/non-integer/negative are corruption, not
  // values). Refuse loud + honest — the resolver rides its pre-existing
  // counterspell_refused transport (zero writes), mirroring #1203's
  // refuseMonsterCounterspellNoCastingFace (loud + audit row + zero spend).
  if (!Number.isInteger(spellLevel) || spellLevel < 0) {
    console.error('[MA-0013] Counterspell — corrupt spell level (not a non-negative integer); refusing the counter, zero writes (never launder):', { spellLevel });
    return { ok: false, reason: 'level_corrupt', message: 'Counterspell: the triggering spell\'s level is unreadable — nothing rolled, nothing spent.' };
  }
  if (spellLevel <= 3) return { auto: true, countered: true, spellLevel };
  const raw = typeof rollD20 === 'function' ? rollD20() : rollD20;
  const d20 = Number(raw);
  const mod = Number(abilityMod) || 0;
  const total = d20 + mod;
  const targetDC = 10 + spellLevel;
  return { auto: false, countered: total >= targetDC, d20, mod, total, targetDC, spellLevel };
}

// MA-0329: event-identity refusal probe — no trigger-string stamp exists on
// ordinary attacks, so like counterspell (MA-0013) the gate keys off event
// identity: monster must be the damaged target with damage actually dealt
// (actualDamage merged by handlePlainDamage on weapon hits; primaryDamage /
// targetResults totals on spell legs). Returns a refusal reason or null.
export function hellishRebukeIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  const dealt = Number(lastAttack.actualDamage ?? ((lastAttack.primaryDamage || 0) + (lastAttack.secondaryDamage || 0)));
  if (!(dealt > 0)) return 'damage';
  if (lastAttack.hellishRebukeResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const HELLISH_REBULE_REFUSAL_MESSAGES = {
  trigger: (m) => `Hellish Rebuke: ${m} was not the damaged target of the last attack — refused.`,
  damage: (m) => `Hellish Rebuke: the last attack dealt ${m} no damage — refused.`,
  reacted: () => 'Hellish Rebuke: already responded to that attack — a single hit provokes one rebuke.',
  attacker: () => 'Hellish Rebuke: no identifiable attacker to rebuke — refused.',
  round: () => 'Hellish Rebuke: Reaction already used this round — refused.',
  round_corrupt: () => 'Hellish Rebuke: the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `Hellish Rebuke: ${limit}/Day uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.`,
};

export function hellishRebukeGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = hellishRebukeIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: HELLISH_REBULE_REFUSAL_MESSAGES[identity](monsterName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Hellish Rebuke
  // face; canonical census + shape: counterspellGate above / the S107 plan
  // file). Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0329] Hellish Rebuke — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: HELLISH_REBULE_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: HELLISH_REBULE_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.hellish_rebuke) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: HELLISH_REBULE_REFUSAL_MESSAGES.uses(limit) };
  }
  return { ok: true, used, limit, attackerName: lastAttack.attackerName };
}

// Numeric spec read from the authored row — never a baked default before the
// row exists (DC 15 authored via the MA-0328 Spellcasting lineage).
export function hellishRebukeSpec(action) {
  const auto = action?.automation || {};
  const saveDc = Number(auto.saveDc ?? action?.save_dc);
  if (!Number.isFinite(saveDc) || saveDc <= 0) return { reason: 'dc', message: 'Hellish Rebuke: no authored numeric spell save DC on the row — no save rolled, nothing spent.' };
  const formula = auto.damageExpression;
  if (!formula) return { reason: 'formula', message: 'Hellish Rebuke: no authored damage formula on the row — nothing rolled, nothing spent.' };
  // fixpass#1142 (S80 face [c]): the `|| 'Fire'` fabrication is RETIRED — the
  // type refusal joins this function's own validate-first spec legs (the caller
  // refuses loud + nothing spent at :2939-2943). Disk census: both Hellish
  // Rebuke rows (Azer Pyromancer / Fiend Cultist) author Fire → corrupt-only.
  if (!auto.damageType) return { reason: 'damageType', message: 'Hellish Rebuke: no authored damage type on the row — nothing rolled, nothing spent.' };
  // fixpass#1152 (S83 faces [b]+[d]): the saveType/dcSuccess/rangeFt tails join
  // the same validate-first legs. Census at COMMITTED bytes: BOTH disk rows
  // author saveType 'DEX' + dcSuccess 'half' in automation, AND the top-level
  // range '60 ft.' — the fallback read `auto.range ?? action?.range` resolves
  // it (rangeToFeet → 60), so the `?? 60` tail was NOT load-bearing: #1142's
  // LOAD-BEARING verdict is FALSIFIED (its census read auto.range only and
  // missed the top-level fallback this read already consumes — this file's own
  // HR data-lock pins range '60 ft.' on both rows). Book-true (8 sources,
  // 2014 SRD + 2024 PHB): Hellish Rebuke range = 60 feet — the rows already
  // carry the book-true value on the consumed field, so NO data authoring is
  // owed (monsters.json stays fenced this pass; races.json's Tiefling grant
  // carries no automation/range and this spec is never consumed by the
  // spell-cast lane). All three faces are corrupt-only → validate-first refuse,
  // nothing rolled, nothing spent.
  if (!auto.saveType) return { reason: 'saveType', message: 'Hellish Rebuke: no authored saving throw on the row — nothing rolled, nothing spent.' };
  if (!auto.dcSuccess) return { reason: 'dcSuccess', message: 'Hellish Rebuke: no authored save-success treatment on the row — nothing rolled, nothing spent.' };
  const rangeFt = rangeToFeet(auto.range ?? action?.range);
  if (rangeFt == null) return { reason: 'range', message: 'Hellish Rebuke: no authored range on the row — nothing rolled, nothing spent.' };
  return { spec: { saveDc, formula, saveType: auto.saveType, damageType: auto.damageType, dcSuccess: auto.dcSuccess, rangeFt } };
}

// MA-1354: event-identity probe (mirrors hellishRebukeIdentityRefusal
// MA-0329, swapped from damaged-target to save-fail-target): the ooze must
// be the target of the last campaign lastAttack with a FAILED save against a
// spell-origin effect (isSpellOriginLastAttack MA-0013 seam — saveType+saveDc
// ride the save-prompt and NPC-save-damage stamps alike). Returns a refusal
// reason or null.
export function mindCorrosionIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  if (!isSpellOriginLastAttack(lastAttack)) return 'spell';
  const saveFailed = lastAttack.saveResult === 'failure'
    || (lastAttack.targetResults || []).some(t => t.targetName === monsterName && t.saveResult === 'failure');
  if (!saveFailed) return 'save';
  if (lastAttack.mindCorrosionResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const MIND_CORROSION_REFUSAL_MESSAGES = {
  trigger: (m) => `Mind Corrosion: ${m} was not the save target of the last effect — refused.`,
  spell: () => 'Mind Corrosion: the last save was not against a spell or magical effect — refused.',
  save: () => 'Mind Corrosion: the last save against this monster succeeded — no corrosion.',
  reacted: () => 'Mind Corrosion: already responded to that save failure — one corrosion per trigger.',
  attacker: () => 'Mind Corrosion: no identifiable triggering creature — refused.',
  round: () => 'Mind Corrosion: Reaction already used this round — refused.',
  round_corrupt: () => 'Mind Corrosion: the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `Mind Corrosion: ${limit} uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.`,
};

export function mindCorrosionGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = mindCorrosionIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: MIND_CORROSION_REFUSAL_MESSAGES[identity](monsterName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Mind Corrosion
  // face; canonical census + shape: counterspellGate above / the S107 plan
  // file). Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-1354] Mind Corrosion — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: MIND_CORROSION_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: MIND_CORROSION_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.mind_corrosion) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: MIND_CORROSION_REFUSAL_MESSAGES.uses(limit) };
  }
  return { ok: true, used, limit, triggererName: lastAttack.attackerName };
}

// Numeric spec read from the authored row — never a baked default before the
// row exists (MA-0329 spec-read lineage).
export function mindCorrosionSpec(action) {
  const auto = action?.automation || {};
  const formula = auto.damageExpression;
  if (!formula) return { reason: 'formula', message: 'Mind Corrosion: no authored damage formula on the row — nothing rolled, nothing spent.' };
  // fixpass#1142 (S80 face [c]): the `|| 'Psychic'` fabrication is RETIRED —
  // the same validate-first spec-leg shape as hellishRebukeSpec (the caller
  // refuses loud + nothing spent at :2995-2999). Disk census: the Psychic Gray
  // Ooze row authors Psychic → corrupt-only.
  if (!auto.damageType) return { reason: 'damageType', message: 'Mind Corrosion: no authored damage type on the row — nothing rolled, nothing spent.' };
  return { spec: { formula, damageType: auto.damageType } };
}

// MA-1407: event-identity probe (mirrors parryIdentityRefusal MA-0341 hit
// gate + mindCorrosionIdentityRefusal MA-1351 stamp guard): the rust monster
// must be the TARGET of the last campaign lastAttack with hit:true (the
// attack roll HIT — committed attack rolls stamp top-level hit:true, live
// verified MA-1407). Returns a refusal reason or null.
export function reflexiveAntennaeIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  if (lastAttack.hit !== true) return 'miss';
  if (lastAttack.reflexiveAntennaeResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const REFLEXIVE_ANTENNAE_REFUSAL_MESSAGES = {
  trigger: (m) => `Reflexive Antennae: ${m} was not the target of the last attack — refused.`,
  miss: (m) => `Reflexive Antennae: the last attack against ${m} did not hit — nothing to react to.`,
  reacted: () => 'Reflexive Antennae: already responded to that attack — one reaction per trigger.',
  attacker: () => 'Reflexive Antennae: no identifiable attacker to corrode — refused.',
  round: () => 'Reflexive Antennae: Reaction already used this round — refused.',
  round_corrupt: () => 'Reflexive Antennae: the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `Reflexive Antennae: ${limit} uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.`,
};

export function reflexiveAntennaeGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = reflexiveAntennaeIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: REFLEXIVE_ANTENNAE_REFUSAL_MESSAGES[identity](monsterName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Reflexive
  // Antennae face; canonical census + shape: counterspellGate above / the S107
  // plan file). Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-1407] Reflexive Antennae — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: REFLEXIVE_ANTENNAE_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: REFLEXIVE_ANTENNAE_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.reflexive_antennae) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: REFLEXIVE_ANTENNAE_REFUSAL_MESSAGES.uses(limit) };
  }
  return { ok: true, used, limit, attackerName: lastAttack.attackerName };
}

// Numeric spec read from the authored row — never a baked default before the
// row exists (MA-0329/MA-1354 spec-read lineage). Antennae numerics carried
// from the Antennae action row are saveDc 11 / Dexterity; RAW Antennae have
// NO damage dice, so no formula is required here — the save leg adjudicates
// and the corrosion ladder stays advisory (never fabricated damage).
export function reflexiveAntennaeSpec(action) {
  const auto = action?.automation || {};
  const saveDc = Number(auto.saveDc ?? action?.save_dc);
  if (!Number.isFinite(saveDc) || saveDc <= 0) return { reason: 'dc', message: 'Reflexive Antennae: no authored numeric save DC on the row — no save rolled, nothing spent.' };
  // fixpass#1158 (S89): the saveType/dcSuccess tails join the same
  // validate-first spec legs (#1152 S83[b] hellishRebukeSpec idiom — the
  // caller refuses loud + nothing spent at the reflexive_antennae resolver's
  // specRead leg). Census at current bytes: the sole disk row (Rust Monster
  // reactions[0], MA-1407) AUTHORS saveType 'DEX' + dcSuccess 'none' +
  // saveDc 11 + saveEffect — the design-note numerics above ARE the row's
  // authored values (locked by the ma1407 disk-lock pin), so the tails were
  // corrupt-only, never load-bearing. Nothing rolled, nothing spent on a
  // corrupt face; the spec return rides the authored values verbatim.
  if (!auto.saveType) return { reason: 'saveType', message: 'Reflexive Antennae: no authored saving throw on the row — nothing rolled, nothing spent.' };
  if (!auto.dcSuccess) return { reason: 'dcSuccess', message: 'Reflexive Antennae: no authored save-success treatment on the row — nothing rolled, nothing spent.' };
  // fixpass#1160 S96 (Class E — dead-code delete, 100%-sure bar): the dead
  // `corrosion: auto.saveEffect || null` spec field is DELETED. Trace: BORN
  // dead at 630d1f292 (MA-1407 birth commit — the resolver born in the SAME
  // commit already wrote hardcoded advisory corrosion text) and consumed by
  // NO revision ever (git log --all -S 'spec.corrosion' is empty; the sole
  // production consumer resolveMonsterReflexiveAntennae reads saveDc/
  // saveType/dcSuccess only). The row's saveEffect stays on disk as
  // GM-advisory data; the spec simply no longer copies it.
  return { spec: { saveDc, saveType: auto.saveType, dcSuccess: auto.dcSuccess } };
}

// MA-0341: event-identity probe (mirrors hellishRebukeIdentityRefusal) — the
// parry must answer the ONE melee attack that hit this monster and whose
// damage is not yet committed (popup abandoned, Done not pressed). Returns a
// refusal reason token or null.
export function parryIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.rollType !== 'attack') return 'trigger';
  // Spell-origin stamp guard (MA-0245 lineage: storeCampaignLastAttack falls
  // back weaponType:'melee' for spells) — Parry answers WEAPON melee attacks.
  if (isSpellOriginLastAttack(lastAttack)) return 'spell';
  if (lastAttack.weaponType !== 'melee') return 'melee';
  if (lastAttack.targetName !== monsterName) return 'trigger';
  if (lastAttack.hit !== true) return 'miss';
  if (lastAttack.damageApplied === true || Number(lastAttack.actualDamage ?? 0) > 0) return 'resolved';
  if (lastAttack.parryResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const PARRY_REFUSAL_MESSAGES = {
  trigger: (m) => `Parry: no melee attack has targeted ${m} — refused.`,
  melee: (m) => `Parry: the last attack against ${m} was not a melee attack — refused.`,
  spell: (m) => `Parry: the last attack against ${m} was a spell attack — Parry answers melee weapon attacks only.`,
  miss: (m) => `Parry: the melee attack against ${m} missed — nothing to parry.`,
  resolved: () => 'Parry: damage is already applied on that attack — too late to parry.',
  reacted: () => 'Parry: already responded to that attack — one parry per attack.',
  attacker: () => 'Parry: no identifiable attacker to parry against — refused.',
  round: () => 'Parry: Reaction already used this round — refused.',
  round_corrupt: () => 'Parry: the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `Parry: ${limit} uses already spent today — refused.`,
  acBonus_corrupt: () => 'Parry: the row\'s AC bonus is unreadable — nothing armed, nothing spent.',
};

export function parryGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = parryIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: PARRY_REFUSAL_MESSAGES[identity](monsterName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Parry face;
  // canonical census + shape: counterspellGate above / the S107 plan file).
  // Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0341] Parry — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: PARRY_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: PARRY_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.parry) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: PARRY_REFUSAL_MESSAGES.uses(limit) };
  }
  // Class A #1184 (S114 — non-zero default-tails census, Parry acBonus face;
  // canonical shape: the round_corrupt leg above / the #1174 plan file). ALL
  // 14 parry disk rows author automation.acBonus PER-ROW (2/3/4/5/6 — pinned
  // in the co-located data locks), so an absent/corrupt face is CORRUPT-ONLY:
  // the retired `|| 2` tail fabricated +2 AC on a row that never authored it
  // (and there is no single RAW default to launder toward — the bonus is
  // row-specific). Validate-first; the gate hands the validated value to
  // buildParryBuff. Zero 0-face: a +0 Parry arms nothing and no authoring
  // path produces it. Negative faces pass through byte-identical (the tail
  // never fired on them — out of this family).
  const acBonus = Number(action?.automation?.acBonus);
  if (!Number.isFinite(acBonus) || acBonus === 0) {
    console.error('[MA-0341] Parry — corrupt automation.acBonus (missing/non-finite/zero); refusing the press, zero writes (never launder):', { monsterName, acBonus: action?.automation?.acBonus });
    return { ok: false, reason: 'acBonus_corrupt', message: PARRY_REFUSAL_MESSAGES.acBonus_corrupt() };
  }
  return { ok: true, used, limit, attackerName: lastAttack.attackerName, acBonus };
}

// MA-0341: At Will sentinel — never spends MONSTER_REACTION_USES (RAW
// unlimited, uses:999 is an honest sentinel, MA-0006/0300/0305). The
// _parry_usedRound round-latch + lastAttack.parryResolved identity stamp
// are the only fire limits; the authored +N AC rides activeBuffs until the
// next resolved attack consumes it. acBonus arrives VALIDATED from
// parryGate (#1184 — the retired `|| 2` fabrication tail is gone; a corrupt
// row refuses at the gate, never here).
function buildParryBuff(lastAttack, acBonus) {
  return {
    effect: 'parry',
    acBonus,
    source: 'Parry',
    vsAttack: `${lastAttack.attackerName}:${lastAttack.attackName || 'melee attack'}`,
    appliedRoundContext: { d20: lastAttack.d20, total: lastAttack.total, targetAc: lastAttack.targetAc },
    timestamp: Date.now(),
  };
}

// MA-1203: an authored row may carry its RAW advisory legs (e.g. Mummy Lord
// Whirlwind of Sand's teleport + Blinded burst, gridless §70 advisory) in
// automation.description and a non-'Parry' row name — both are threaded into
// the spend log so the GM-enforced instruction lands in the campaign log.
// Byte-inert for the existing parry twins (name 'Parry', no description).
function buildParrySpendLog({ monsterName, lastAttack, buff, action }) {
  const newAc = (Number(lastAttack.targetAc) || 0) + buff.acBonus;
  const label = action?.name || 'Parry';
  const advisory = action?.automation?.description ? ` ${action.automation.description}` : '';
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: label,
    description: `${monsterName} uses ${label} — +${buff.acBonus} AC against ${lastAttack.attackerName}'s ${lastAttack.attackName || 'melee attack'} (AC ${lastAttack.targetAc} → ${newAc}). Dismiss the pending attack popup WITHOUT Done, then re-click the attacker's ${lastAttack.attackName || 'attack'} chip to re-resolve vs AC ${newAc}. Wielding a melee weapon is GM-enforced (no equip model). At Will — unlimited uses, 1 Reaction per round.${advisory}`,
    timestamp: Date.now(),
  };
}

export async function resolveMonsterParry({ action, monsterName, campaignName, lastAttack, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const gate = parryGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'parry_refused',
      name: 'Parry',
      description: `Parry refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: gate.message };
  }
  const buff = buildParryBuff(lastAttack, gate.acBonus);
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const buffs = getRV(monsterName, 'activeBuffs') || [];
  const newBuffs = [...(Array.isArray(buffs) ? buffs : []), buff];
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, 'activeBuffs', newBuffs, campaignName);
  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    parryResolved: true,
    parriedBy: monsterName,
    parryAcBonus: buff.acBonus,
  }, campaignName);
  const entry = buildParrySpendLog({ monsterName, lastAttack, buff, action });
  await log(campaignName, entry);
  return { ok: true, message: entry.description, acBonus: buff.acBonus, newAc: (Number(lastAttack.targetAc) || 0) + buff.acBonus };
}

// MA-1170: Mind Flayer Arcanist Shield — event-identity probe mirroring
// limitedForesightIdentityRefusal (MA-0548) + isSpellOriginLastAttack
// (MA-0013): the trigger is a SPELL targeting this monster, so spell-origin is
// REQUIRED (a plain weapon attack never satisfies it), the target must be this
// monster, and damageApplied:true is the too-late boundary (the shield hardens
// the roll before Done commits it). Returns a refusal reason token or null.
export function shieldIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  if (!isSpellOriginLastAttack(lastAttack)) return 'spell';
  if (lastAttack.damageApplied === true) return 'resolved';
  if (lastAttack.shieldResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const SHIELD_REFUSAL_MESSAGES = {
  trigger: (m) => `Shield: no spell has targeted ${m} — Shield is a reaction to being targeted by a spell.`,
  spell: (m) => `Shield: the last attack against ${m} was not spell-origin — Shield answers spells only.`,
  resolved: () => 'Shield: damage is already applied on that spell — too late to raise the shield.',
  reacted: () => 'Shield: already responded to that spell — one shield per triggering spell.',
  attacker: () => 'Shield: no identifiable spellcaster to shield against — refused.',
  round: () => 'Shield: Reaction already used this round — refused.',
  round_corrupt: () => 'Shield: the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `Shield: ${limit} uses already spent today — refused.`,
  acBonus_corrupt: () => 'Shield: the row\'s AC bonus is unreadable — nothing armed, nothing spent.',
};

export function shieldGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = shieldIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: SHIELD_REFUSAL_MESSAGES[identity](monsterName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Shield face;
  // canonical census + shape: counterspellGate above / the S107 plan file).
  // Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-1170] Shield — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: SHIELD_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: SHIELD_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.shield) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: SHIELD_REFUSAL_MESSAGES.uses(limit) };
  }
  // Class A #1184 (S114 — non-zero default-tails census, Shield acBonus face;
  // canonical shape: the round_corrupt leg above / the #1174 plan file). ALL
  // 3 shield disk rows (Mind Flayer Arcanist / Noble Prodigy / Quaggoth
  // Thonot) author automation.acBonus 5, so an absent/corrupt face is
  // CORRUPT-ONLY: the retired `|| 5` tail ("default 5 matches the spell")
  // fabricated +5 on a row that never authored it — a book-true literal is
  // still a fabrication (the Death Ward lesson, #1168). Validate-first; the
  // gate hands the validated value to buildShieldBuff. Zero 0-face (a +0
  // Shield arms nothing); negative faces pass through byte-identical (out of
  // this family — the tail never fired on them).
  const acBonus = Number(action?.automation?.acBonus);
  if (!Number.isFinite(acBonus) || acBonus === 0) {
    console.error('[MA-1170] Shield — corrupt automation.acBonus (missing/non-finite/zero); refusing the press, zero writes (never launder):', { monsterName, acBonus: action?.automation?.acBonus });
    return { ok: false, reason: 'acBonus_corrupt', message: SHIELD_REFUSAL_MESSAGES.acBonus_corrupt() };
  }
  return { ok: true, used, limit, attackerName: lastAttack.attackerName, acBonus };
}

// MA-1170: one-shot armed buff — oneShot:true marks the MONSTER reaction stamp
// so consumeShieldAcBonus never strips a PC Shield-spell buff (shieldHandler
// buff survives every attack until its own turn-start expiry). acBonus arrives
// VALIDATED from shieldGate (#1184 — the retired `|| 5` "default 5 matches
// the spell" fabrication tail is gone; a corrupt row refuses at the gate).
function buildShieldBuff(lastAttack, acBonus) {
  return {
    effect: 'shield',
    acBonus,
    oneShot: true,
    source: 'Shield',
    vsAttack: `${lastAttack.attackerName}:${lastAttack.attackName || 'spell attack'}`,
    appliedRoundContext: { d20: lastAttack.d20, total: lastAttack.total, targetAc: lastAttack.targetAc },
    timestamp: Date.now(),
  };
}

function buildShieldSpendLog({ monsterName, lastAttack, buff, remaining }) {
  const newAc = (Number(lastAttack.targetAc) || 0) + buff.acBonus;
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Shield',
    description: `${monsterName} casts Shield in response to ${lastAttack.attackerName}'s ${lastAttack.attackName || 'spell'} — +${buff.acBonus} AC against the triggering attack roll (AC ${lastAttack.targetAc} → ${newAc}). Dismiss the pending attack popup WITHOUT Done, then re-click ${lastAttack.attackerName}'s attack chip to re-resolve vs AC ${newAc}; a fresh attack against ${monsterName} also folds the +5. At Will — 1 Reaction per round. ${remaining} left on the counter.`,
    timestamp: Date.now(),
  };
}

async function resolveMonsterShieldReaction({ action, monsterName, campaignName, lastAttack, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const gate = shieldGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'shield_refused',
      name: 'Shield',
      description: `Shield refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: gate.message };
  }
  const buff = buildShieldBuff(lastAttack, gate.acBonus);
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const buffs = getRV(monsterName, 'activeBuffs') || [];
  const newBuffs = [...(Array.isArray(buffs) ? buffs : []), buff];
  // Latch + spend AWAITED before the buff stamp (CLA-361) — the next click
  // must not find the Reaction refirable, and the chip counter update rides
  // the same awaited chain.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, shield: gate.used + 1 }, campaignName);
  await setRV(monsterName, 'activeBuffs', newBuffs, campaignName);
  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    shieldResolved: true,
    shieldedBy: monsterName,
    shieldAcBonus: buff.acBonus,
  }, campaignName);
  const remaining = Math.max(0, gate.limit - gate.used - 1);
  const entry = buildShieldSpendLog({ monsterName, lastAttack, buff, remaining });
  await log(campaignName, entry);
  return { ok: true, message: entry.description, acBonus: buff.acBonus, newAc: (Number(lastAttack.targetAc) || 0) + buff.acBonus, remaining };
}

// MA-0399: event-identity + live-state probe (mirrors hellishRebukeIdentityRefusal).
// Bloodied reads the combatSummary snapshot (monster HP truth = cs currentHp);
// lightning/slashing reads the campaign lastAttack damageTypes stamp — an
// immune hit still counts as "subjected to" per the row's RAW wording.
function splitAttackDamageTypes(lastAttack) {
  if (Array.isArray(lastAttack?.damageTypes)) return lastAttack.damageTypes;
  return lastAttack?.primaryDamageType ? [lastAttack.primaryDamageType] : [];
}

function splitElementalType(lastAttack, monsterName, damageTypes) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return null;
  return splitAttackDamageTypes(lastAttack).find(t => damageTypes.some(d => String(t).toLowerCase() === String(d).toLowerCase())) || null;
}

function splitBloodied(monster, minHp) {
  const hp = Number(monster.currentHp ?? 0);
  const maxHp = Number(monster.maxHp ?? 0);
  return hp >= minHp && hp > 0 && maxHp > 0 && hp <= Math.floor(maxHp / 2);
}

// Class A #1168 (S68 — the trigger-type fabrication tail, the #1125[d]/#1131-face-1
// family, Split face): the validated trigger type set (null = corrupt/missing —
// the caller refuses the elemental leg honestly, never fabricates; the
// #1125/#1131/#1153 validator shape VERBATIM). Census at current bytes — BOTH
// Split disk rows (Black Pudding + Ochre Jelly, monsters.json) author damageTypes
// ['Lightning','Slashing'] on the reaction automation, so a row without a usable
// face is CORRUPT-ONLY: the retired `: ['Lightning', 'Slashing']` tail FABRICATED
// the trigger type set (a book-true literal is still a fabrication — the Death
// Ward lesson). A corrupt row refuses the ELEMENTAL leg honestly (empty set → no
// match → the existing 'trigger' refusal); the bloodied leg is independently
// row-authored (minHp) and unaffected. Loud, zero writes.
function resolveSplitTriggerTypes(auto) {
  const damageTypes = auto?.damageTypes;
  if (!Array.isArray(damageTypes) || damageTypes.length === 0) return null;
  return damageTypes.every(t => typeof t === 'string' && t.trim() !== '') ? damageTypes : null;
}

// Class A #1184 (S114 — the non-zero default-tails census, Split minHp face;
// #1168's honest-absence shape applied to the sibling leg): BOTH disk Split
// rows (Black Pudding + Ochre Jelly) author minHp 10 (monsters.json — pinned
// verbatim in the co-located test file), so an absent/corrupt face is
// CORRUPT-ONLY and the retired `|| 10` tail fabricated the RAW floor. The
// validator returns NaN on a corrupt face — the bloodied comparison fails
// CLOSED through its existing clause (hp >= NaN is false), mirroring how the
// empty damageTypes set fails the elemental leg's .find; the caller logs it
// loud. Zero 0-face (a 0 floor drops the RAW "10+ HP" clause); negative faces
// pass through byte-identical (out of this family — the tail never fired on
// them).
function resolveSplitMinHp(auto) {
  const minHp = Number(auto?.minHp);
  return Number.isFinite(minHp) && minHp !== 0 ? minHp : NaN;
}

export function splitTriggerEvidence({ lastAttack, monster, auto }) {
  if (!monster) return { satisfied: false, reason: 'combatant' };
  const minHp = resolveSplitMinHp(auto);
  if (Number.isNaN(minHp)) {
    console.error('[MA-0399] Split — row carries no usable minHp (missing/non-finite/zero); the bloodied trigger leg refuses honestly (elemental leg unaffected; zero writes):', auto);
  }
  const authoredTypes = resolveSplitTriggerTypes(auto);
  if (!authoredTypes) {
    console.error('[MonsterCardHelpers] Split row carries no usable damageTypes — the elemental trigger leg refuses honestly (bloodied leg unaffected; zero writes):', auto);
  }
  const damageTypes = authoredTypes || [];
  const size = String(monster.size || '').toLowerCase();
  if (size !== 'large' && size !== 'medium') return { satisfied: false, reason: 'size', size: size || null };
  const hp = Number(monster.currentHp ?? 0);
  const maxHp = Number(monster.maxHp ?? 0);
  if (splitBloodied(monster, minHp)) return { satisfied: true, via: 'bloodied', hp, maxHp };
  const elemental = splitElementalType(lastAttack, monster.name, damageTypes);
  if (elemental) return { satisfied: true, via: 'damage_type', hp, maxHp, damageType: elemental };
  return { satisfied: false, reason: 'trigger', hp, maxHp };
}

const SPLIT_REFUSAL_MESSAGES = {
  combatant: (m) => `Split: ${m} is not an active combatant in the current encounter — refused.`,
  size: (m, t) => `Split: ${m} is ${t.size || 'size-unknown'} — Split only triggers while Large or Medium. Refused.`,
  trigger: (m, t) => `Split: ${m} is not Bloodied (${t.hp}/${t.maxHp}, needs ≤ half with 10+ HP) and no Lightning/Slashing damage targeted it — refused.`,
  reacted: () => 'Split: already responded to that damage event — refused.',
  round: () => 'Split: already used this round — refused.',
  round_corrupt: () => 'Split: the combat round is unreadable — nothing rolled, nothing spent.',
};

export function splitGate({ lastAttack, monster, monsterName, currentRound, usedRound, auto }) {
  const trigger = splitTriggerEvidence({ lastAttack, monster, auto });
  if (!trigger.satisfied) {
    return { ok: false, reason: trigger.reason, message: SPLIT_REFUSAL_MESSAGES[trigger.reason](monsterName, trigger) };
  }
  if (lastAttack && lastAttack.targetName === monsterName && lastAttack.splitResolved === true) {
    return { ok: false, reason: 'reacted', message: SPLIT_REFUSAL_MESSAGES.reacted() };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Split face;
  // canonical census + shape: counterspellGate above / the S107 plan file).
  // Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0399] Split — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: SPLIT_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: SPLIT_REFUSAL_MESSAGES.round() };
  }
  return { ok: true, ...trigger, eachHp: Math.floor(trigger.hp / 2) };
}

// MA-1249: species-threaded Split prose (MA-0869 hardcoded-label lineage).
// Default fallback 'Black Pudding' keeps pudding prose byte-identical;
// Ochre Jelly prints "Ochre Jellies"/"jellies" (last-word pluralization).
function splitSpeciesNames(species) {
  const base = String(species || 'Black Pudding').replace(/\s+\d+$/, '');
  const pluralize = (w) => (/[bcdfghjklmnpqrstvwxz]y$/i.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
  const i = base.lastIndexOf(' ');
  const lastPlural = pluralize(i === -1 ? base : base.slice(i + 1));
  return { plural: i === -1 ? lastPlural : `${base.slice(0, i + 1)}${lastPlural}`, nounLower: lastPlural.toLowerCase() };
}

function buildSplitAdvisoryPopup({ monsterName, gate, newSize, eachHp, species }) {
  const triggerText = gate.via === 'bloodied'
    ? `Bloodied at ${gate.hp}/${gate.maxHp} HP`
    : `subjected to ${gate.damageType} damage (at ${gate.hp}/${gate.maxHp} HP)`;
  const names = splitSpeciesNames(species);
  return `<div class="mc-prerequisite-refusal"><h3>Split — GM-Executed Duplication</h3><p>${monsterName} Split trigger confirmed (${triggerText}). Response: replace ${monsterName} with <strong>two ${newSize} ${names.plural}</strong>, Hit Points divided evenly — <strong>${eachHp}/${eachHp} HP each</strong> — each on its own Initiative. No monster-duplication subsystem exists: add the two ${names.nounLower} via the Encounter Builder and stamp ${eachHp} HP on each card (GM-enforced, advisory record).</p></div>`;
}

function buildSplitSpendLog({ monsterName, gate, newSize, eachHp, species }) {
  const triggerText = gate.via === 'bloodied'
    ? `Bloodied at ${gate.hp}/${gate.maxHp} HP`
    : `subjected to ${gate.damageType} damage (at ${gate.hp}/${gate.maxHp} HP)`;
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Split',
    description: `${monsterName} uses Split (${triggerText}) — GM duplication instruction: replace ${monsterName} with two ${newSize} ${splitSpeciesNames(species).plural} at ${eachHp}/${eachHp} HP each (floor(${gate.hp}/2)), each on its own Initiative. No monster-duplication subsystem — add via Encounter Builder + stamp HP (GM-enforced, advisory record). At Will — unlimited, 1 Reaction per round.`,
    timestamp: Date.now(),
  };
}

export async function resolveMonsterSplit({ action, monsterName, campaignName, lastAttack, cs, currentRound, usedRound, latchKey, species, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const monster = (cs?.creatures || []).find(c => c.name === monsterName) || null;
  const gate = splitGate({ lastAttack, monster, monsterName, currentRound, usedRound, auto: action?.automation });
  if (!gate.ok) {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'split_refused',
      name: 'Split',
      description: `Split refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: gate.message, popupHtml: `<div class="mc-prerequisite-refusal"><h3>Split Refused</h3><p>${gate.message} Nothing spent, no duplication.</p></div>` };
  }
  const newSize = oneSizeSmaller(monster.size) || 'one size smaller';
  // Stamp the round latch BEFORE the advisory write (CLA-361 precedent).
  await setRV(monsterName, latchKey, currentRound, campaignName);
  if (lastAttack && lastAttack.targetName === monsterName) {
    await setRV('campaign', 'lastAttack', {
      ...lastAttack,
      splitResolved: true,
      splitBy: monsterName,
      splitIntoHp: gate.eachHp,
    }, campaignName);
  }
  const entry = buildSplitSpendLog({ monsterName, gate, newSize, eachHp: gate.eachHp, species });
  await log(campaignName, entry);
  return { ok: true, message: entry.description, eachHp: gate.eachHp, newSize, popupHtml: buildSplitAdvisoryPopup({ monsterName, gate, newSize, eachHp: gate.eachHp, species }) };
}

// MA-0681: Elemental Cultist Elemental Absorption (1/Day) — damage-taken
// gated reaction, press-at-pending-hit (parry MA-0341 lineage). A pending
// elemental hit (target=this monster, hit, damage NOT yet committed via Done)
// arms it; the press stamps a one-shot resistance activeBuffs entry + 10 THP
// via tempHpService (MA-0275 monster THP producer) and spends the 1/Day use
// (MONSTER_REACTION_USES MA-0013 spend shape). The halving rides the canonical
// resistance pipeline in applyDamage.resolveCreatureDefenses (the armed buff's
// resistanceTypes fold into the NPC target's resistances → floor(raw/2)); the
// 10 THP then absorbs the halved instance before HP (absorbWithTempHp).
// Refusals log elemental_absorption_refused and spend nothing.
function elementalAbsorptionTypes(auto) {
  // Class A #1168 (S68 — the trigger-type fabrication tail, the
  // #1125[d]/#1131-face-1 family): census at current bytes — the Elemental
  // Cultist disk row (monsters.json) authors damageTypes
  // ['Acid','Cold','Fire','Lightning','Thunder'] on the reaction automation, so a
  // row without a usable face is CORRUPT-ONLY: the retired
  // `: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder']` tail FABRICATED the
  // trigger type set (a book-true literal is still a fabrication — the Death Ward
  // lesson). A corrupt row now refuses the reaction honestly (empty set → no type
  // match → the existing 'type' refusal; zero writes). Loud, zero writes.
  const damageTypes = auto?.damageTypes;
  const valid = Array.isArray(damageTypes) && damageTypes.length > 0
    && damageTypes.every(t => typeof t === 'string' && t.trim() !== '');
  if (!valid) {
    console.error('[MonsterCardHelpers] Elemental Absorption row carries no usable damageTypes — the reaction refuses honestly (no types match; zero writes):', auto);
    return [];
  }
  return damageTypes.map(t => String(t).toLowerCase());
}

function elementalAbsorptionIncomingTypes(lastAttack) {
  if (Array.isArray(lastAttack?.damageTypes) && lastAttack.damageTypes.length > 0) return lastAttack.damageTypes;
  if (lastAttack?.primaryDamageType) return [lastAttack.primaryDamageType];
  if (lastAttack?.damageType) return [lastAttack.damageType];
  return [];
}

function elementalAbsorptionPendingDamage(lastAttack) {
  return Number(lastAttack?.actualDamage ?? ((lastAttack?.primaryDamage || 0) + (lastAttack?.secondaryDamage || 0)));
}

// Event-identity probe (mirrors parryIdentityRefusal MA-0341 / hellish
// MA-0329). Returns a refusal reason token or null.
export function elementalAbsorptionIdentityRefusal(lastAttack, monsterName, auto) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  if (lastAttack.hit !== true) return 'miss';
  if (lastAttack.damageApplied === true) return 'resolved';
  if (lastAttack.elementalAbsorptionResolved === true) return 'reacted';
  const types = elementalAbsorptionTypes(auto);
  const matched = elementalAbsorptionIncomingTypes(lastAttack).find(t => types.includes(String(t).toLowerCase()));
  if (!matched) return 'type';
  return null;
}

export function elementalAbsorptionMatchedType(lastAttack, auto) {
  const types = elementalAbsorptionTypes(auto);
  return elementalAbsorptionIncomingTypes(lastAttack).find(t => types.includes(String(t).toLowerCase())) || null;
}

// Class A #1184 (S114 — non-zero default-tails census, EA tempHp face;
// canonical shape: the round_corrupt leg in the gate below / the #1174 plan
// file). The Elemental Cultist disk row authors automation.tempHp 10
// (monsters.json — pinned verbatim in the co-located file), so an absent/
// corrupt face is CORRUPT-ONLY: the retired `|| 10` tail fabricated the THP
// grant on a row that never authored it. Returns the authored finite NON-ZERO
// tempHp, or null on a corrupt face (the gate refuses loud, zero writes — the
// grant rides game state and must never be laundered). Zero 0-face (a 0-THP
// grant grants nothing); negative faces pass through byte-identical (out of
// this family — the tail never fired on them).
function resolveElementalAbsorptionTempHp(action) {
  const tempHp = Number(action?.automation?.tempHp);
  return Number.isFinite(tempHp) && tempHp !== 0 ? tempHp : null;
}

const ELEMENTAL_ABSORPTION_REFUSAL_MESSAGES = {
  trigger: (m) => `Elemental Absorption: ${m} was not the damaged target of the last attack — refused.`,
  miss: (m) => `Elemental Absorption: the last attack against ${m} missed — nothing to absorb.`,
  resolved: () => 'Elemental Absorption: damage is already applied on that attack — too late to absorb.',
  reacted: () => 'Elemental Absorption: already responded to that damage — one absorption per hit.',
  type: (m) => `Elemental Absorption: the damage against ${m} was not Acid/Cold/Fire/Lightning/Thunder — refused.`,
  round: () => 'Elemental Absorption: Reaction already used this round — refused.',
  round_corrupt: () => 'Elemental Absorption: the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `Elemental Absorption: ${limit}/Day uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.`,
  tempHp_corrupt: () => 'Elemental Absorption: the row\'s temp HP grant is unreadable — nothing armed, nothing spent.',
};

export function elementalAbsorptionGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = elementalAbsorptionIdentityRefusal(lastAttack, monsterName, action?.automation);
  if (identity) {
    return { ok: false, reason: identity, message: ELEMENTAL_ABSORPTION_REFUSAL_MESSAGES[identity](monsterName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Elemental
  // Absorption face; canonical census + shape: counterspellGate above / the
  // S107 plan file). Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0681] Elemental Absorption — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: ELEMENTAL_ABSORPTION_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: ELEMENTAL_ABSORPTION_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.elemental_absorption) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: ELEMENTAL_ABSORPTION_REFUSAL_MESSAGES.uses(limit) };
  }
  // Class A #1184 (S114 — non-zero default-tails census, EA tempHp face;
  // canonical census + shape: resolveElementalAbsorptionTempHp above — null =
  // corrupt, refuse loud, zero writes; the grant rides game state).
  const tempHp = resolveElementalAbsorptionTempHp(action);
  if (tempHp === null) {
    console.error('[MA-0681] Elemental Absorption — corrupt automation.tempHp (missing/non-finite/zero); refusing the press, zero writes (never launder):', { monsterName, tempHp: action?.automation?.tempHp });
    return { ok: false, reason: 'tempHp_corrupt', message: ELEMENTAL_ABSORPTION_REFUSAL_MESSAGES.tempHp_corrupt() };
  }
  return { ok: true, used, limit, matchedType: elementalAbsorptionMatchedType(lastAttack, action?.automation), pendingDamage: elementalAbsorptionPendingDamage(lastAttack), tempHp };
}

// One-shot armed resistance to THAT instance; consumed once the triggering
// attack resolves (consumeElementalAbsorption, attackPostProcessing — the
// parry_consumed MA-0341 lineage).
function buildElementalAbsorptionBuff(action, lastAttack, matchedType) {
  return {
    effect: 'elemental_absorption',
    resistanceTypes: [matchedType],
    source: action?.name || 'Elemental Absorption',
    vsAttack: `${lastAttack.attackerName || 'the attacker'}:${lastAttack.attackName || 'attack'}`,
    timestamp: Date.now(),
  };
}

export async function resolveMonsterElementalAbsorption({ action, monsterName, campaignName, lastAttack, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const log = deps.addEntry || addEntry;
  const grantTempHp = deps.setTempHp || setTempHp;
  const gate = elementalAbsorptionGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) {
    await log(campaignName, {
      type: 'automation',
      automationType: 'elemental_absorption_refused',
      characterName: monsterName,
      name: 'Elemental Absorption',
      description: `Elemental Absorption refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: gate.message, popupHtml: `<div class="mc-prerequisite-refusal"><h3>Elemental Absorption Refused</h3><p>${gate.message} Nothing spent.</p></div>` };
  }
  const tempHp = gate.tempHp;
  const buff = buildElementalAbsorptionBuff(action, lastAttack, gate.matchedType);
  const buffs = getRV(monsterName, 'activeBuffs') || [];
  const newBuffs = [...(Array.isArray(buffs) ? buffs : []).filter(b => !(b && b.effect === 'elemental_absorption')), buff];
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, elemental_absorption: gate.used + 1 }, campaignName);
  const newTempHp = grantTempHp(monsterName, tempHp, campaignName);
  // Dedicated temp-HP row class (owner ruling 2026-12-20 W-LOGFAMILY,
  // digest #7; ruling 4.5 conversion — composite split): the absorption grant
  // rides temp_hp with the family's canonical stamps; the ability_use row
  // below keeps the reaction event (sibling row — no context lost). Reaction
  // use charging is untouched (log row only).
  await log(campaignName, {
    type: 'temp_hp',
    targetName: monsterName,
    amount: tempHp,
    sourceName: 'Elemental Absorption',
    description: `${monsterName} gains ${tempHp} Temporary Hit Points from Elemental Absorption (now ${newTempHp} THP).`,
    timestamp: Date.now(),
  });
  await setRV(monsterName, 'activeBuffs', newBuffs, campaignName);
  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    elementalAbsorptionResolved: true,
    absorbedBy: monsterName,
    elementalAbsorbedType: gate.matchedType,
  }, campaignName);
  const remaining = Math.max(0, gate.limit - gate.used - 1);
  const halved = Math.floor(gate.pendingDamage / 2);
  const rawNote = gate.pendingDamage > 0 ? `${gate.pendingDamage} ${gate.matchedType} halved to ${halved}` : `${gate.matchedType}`;
  const description = `${monsterName} uses Elemental Absorption — Resistance to this instance of ${rawNote} damage on Done, and gains ${tempHp} Temporary Hit Points (now ${newTempHp} THP). Press Done on the pending attack popup to commit the halved damage. 1/Day · ${remaining} left today.`;
  await log(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Elemental Absorption',
    description,
    timestamp: Date.now(),
  });
  return { ok: true, message: description, tempHp: newTempHp, matchedType: gate.matchedType, halved, remaining, popupHtml: `<div class="mc-prerequisite-refusal"><h3>Elemental Absorption</h3><p>${monsterName} absorbs the ${gate.matchedType} instance — ${gate.pendingDamage} halved to ${halved} on Done, +${tempHp} THP (now ${newTempHp}). Press <strong>Done</strong> on the pending attack popup.</p></div>` };
}

export function getGatedMonsterReaction(action) {
  const effect = action?.automation?.effect;
  return effect ? GATED_MONSTER_REACTIONS[effect] || null : null;
}

export function monsterReactionUsesRemaining(action, storedUses) {
  const maxUses = action?.maxUses ?? action?.uses ?? null;
  if (maxUses == null) return null;
  // At Will sentinel (uses:999, MA-0006/0341 family): RAW-unlimited rows print
  // NO counter — GatedReactionLink hides the em at null and the row's honest
  // "At Will" usage note stays the affordance text. Real limits keep the
  // maxUses−spends counter byte-identical (spend economy unchanged).
  if (isAtWillUsesLimit(maxUses)) return null;
  const used = Number(storedUses?.[action?.automation?.effect]) || 0;
  return Math.max(0, maxUses - used);
}

function lastAttackTrigger(lastAttack) {
  if (!lastAttack) return null;
  if (lastAttack.trigger) return lastAttack.trigger;
  if (lastAttack.attackEvent && lastAttack.attackEvent.trigger) return lastAttack.attackEvent.trigger;
  return null;
}

function reactionInvolvesMonster(lastAttack, monsterName) {
  return Boolean(lastAttack) && (lastAttack.attackerName === monsterName || lastAttack.targetName === monsterName);
}

function reactionMaxUses(action) {
  if (action && action.maxUses != null) return Number(action.maxUses);
  if (action && action.uses != null) return Number(action.uses);
  return 1;
}

export function monsterReactionGate({ def, action, monsterName, lastAttack, currentRound, storedUses, usedRound }) {
  if (lastAttackTrigger(lastAttack) !== def.trigger) {
    return { ok: false, reason: 'trigger', message: `${def.label}: no falling event — ${monsterName} can only react to a fall.` };
  }
  if (!reactionInvolvesMonster(lastAttack, monsterName)) {
    return { ok: false, reason: 'actor', message: `${def.label}: ${monsterName} is not the falling creature — refused.` };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, record-only gated
  // reaction face (Feather Fall); canonical census + shape: counterspellGate
  // above / the S107 plan file). Validate-first finiteness leg; finite faces
  // byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error(`[MA-0006] ${def.label} — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):`, { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: `${def.label}: the combat round is unreadable — nothing rolled, nothing spent.` };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: `${def.label}: Reaction already used this round (1/round) — refused.` };
  }
  const used = Number((storedUses && storedUses[def.effect]) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: `${def.label}: 1/Day uses already spent today — refused. Uses reset at a long rest; GM-enforced for monsters.` };
  }
  return { ok: true, used, limit };
}

async function readGatedReactionContext({ def, campaignName, monsterName, deps }) {
  const findLast = deps.findLastAttack || findLastAttack;
  const getCombat = deps.getCombatContext || getCombatContext;
  const getRV = deps.getRuntimeValue || getRuntimeValue;
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const latchKey = `_${def.effect}_usedRound`;
  const lastAttack = await findLast(campaignName);
  const cs = await getCombat(campaignName);
  const currentRound = Number(cs?.round ?? 1);
  const storedUses = getRV(monsterName, MONSTER_REACTION_USES_KEY) || {};
  const usedRound = Number(getRV(monsterName, latchKey) ?? 0);
  // RAW campaign lastAttack (not findLastAttack's normalized wrapper, which
  // drops spell-origin fields like rollType/damageSchool).
  const rawLastAttack = await getRV('campaign', 'lastAttack') || lastAttack;
  return { getRV, setRV, log, latchKey, lastAttack, rawLastAttack, cs, currentRound, storedUses, usedRound };
}

// MA-1354: gated resolvers that consume the full RAW-lastAttack props shape.
const RAW_EVENT_GATE_RESOLVERS = {
  counterspell: resolveMonsterCounterspell,
  hellish_rebuke: resolveMonsterHellishRebuke,
  mind_corrosion: resolveMonsterMindCorrosion,
  reflexive_antennae: resolveMonsterReflexiveAntennae,
  // MA-1488: two-faced spell trigger (miss OR save-success) — service owns
  // the identity probe + save + 'none' damage legs (jinx MA-0895 file shape).
  spell_reflection: resolveMonsterSpellReflectionRow,
  // MA-1510: buff-the-roller trigger (ability check OR save, press-time
  // roller identification) — service owns the gates + ONE-SHOT saveBonus
  // arm; the +2 folds/consumes at the roll seams (d20RollComputation
  // check/skill + saveProcessing/SavePromptModal saveBonus folds).
  burst_of_ingenuity: resolveMonsterBurstOfIngenuityRow,
};

export async function resolveMonsterGatedReaction({ action, monsterName, campaignName, species, deps = {} }) {
  const def = getGatedMonsterReaction(action);
  if (!def) return null;
  const ctx = await readGatedReactionContext({ def, campaignName, monsterName, deps });

  // MA-1354: lastAttack-identity resolvers sharing this exact props shape —
  // table lookup keeps the dispatcher flat as the roster grows.
  const rawEventResolver = RAW_EVENT_GATE_RESOLVERS[def.effect];
  if (rawEventResolver) {
    return rawEventResolver({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, cs: ctx.cs, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps });
  }

  if (def.effect === 'parry') {
    return resolveMonsterParry({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV } });
  }

  if (def.effect === 'shield') {
    return resolveMonsterShieldReaction({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV } });
  }

  if (def.effect === 'split') {
    return resolveMonsterSplit({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, cs: ctx.cs, currentRound: ctx.currentRound, usedRound: ctx.usedRound, latchKey: ctx.latchKey, species, deps: { ...deps, setRuntimeValue: ctx.setRV } });
  }

  if (def.effect === 'heal') {
    return resolveMonsterHealReaction({ action, monsterName, campaignName, cs: ctx.cs, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV, setRuntimeValue: ctx.setRV } });
  }

  if (def.effect === 'attack') {
    return resolveMonsterAttackReaction({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, cs: ctx.cs, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, setRuntimeValue: ctx.setRV } });
  }

  if (def.effect === 'portent') {
    return resolveMonsterPortentReaction({ action, monsterName, campaignName, currentRound: ctx.currentRound, getRV: ctx.getRV, setRV: ctx.setRV, log: ctx.log, deps });
  }

  if (def.effect === 'limited_foresight') {
    return resolveMonsterLimitedForesight({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, currentRound: ctx.currentRound, usedRound: ctx.usedRound, latchKey: ctx.latchKey, getRV: ctx.getRV, setRV: ctx.setRV, log: ctx.log, deps });
  }

  if (def.effect === 'elemental_absorption') {
    return resolveMonsterElementalAbsorption({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV, setRuntimeValue: ctx.setRV } });
  }

  if (def.effect === 'redirect_attack') {
    return resolveMonsterRedirectAttackRow({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, cs: ctx.cs, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV, setRuntimeValue: ctx.setRV } });
  }

  if (def.effect === 'jinx_negate') {
    return resolveMonsterJinxRow({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, cs: ctx.cs, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV, setRuntimeValue: ctx.setRV } });
  }

  if (def.effect === 'guardian_protection') {
    return resolveMonsterGuardianProtectionRow({ action, monsterName, campaignName, lastAttack: ctx.rawLastAttack, cs: ctx.cs, currentRound: ctx.currentRound, usedRound: ctx.usedRound, latchKey: ctx.latchKey, deps: { ...deps, getRuntimeValue: ctx.getRV, setRuntimeValue: ctx.setRV } });
  }

  return resolveRecordOnlyGatedReaction({ def, action, monsterName, campaignName, lastAttack: ctx.lastAttack, currentRound: ctx.currentRound, storedUses: ctx.storedUses, usedRound: ctx.usedRound, latchKey: ctx.latchKey, setRV: ctx.setRV, log: ctx.log });
}

// MA-0467: Healing Touch — dice preference order: the summoned combatant's
// folded reaction row (summonSpiritHandler.resolveMonsterReactions stamps
// "2d8+spell level" → "2d8+<slot>"), else the row itself when already
// numeric. An unfolded token (EB-direct join, off-RAW route per the caster-
// fold adjudication) is honestly refused — zero spend, no mod-0 silent roll.
export function healReactionDice({ action, combatant }) {
  const folded = (combatant?.reactions || []).find(r => r?.automation?.effect === 'heal');
  const formula = [folded?.damage_dice_primary, action?.damage_dice_primary]
    .find(d => d != null && canRollExpression(String(d)));
  return formula != null ? String(formula) : null;
}

function healTargetState(cs, targetName, getRV) {
  const creature = (cs?.creatures || []).find(c => c.name === targetName);
  if (!creature) return null;
  const maxHp = Number(creature.maxHp ?? 0);
  const hp = creature.type === 'player'
    ? Number(getRV(targetName, 'currentHitPoints') ?? creature.currentHp ?? 0)
    : Number(creature.currentHp ?? 0);
  return { hp, maxHp };
}

export function healGate({ monsterName, targetName, state, formula, inRange, currentRound, usedRound, storedUses, action }) {
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Healing Touch
  // face; canonical census + shape: counterspellGate above / the S107 plan
  // file). Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0467] Healing Touch — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: 'Healing Touch: the combat round is unreadable — nothing rolled, nothing spent.' };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: `Healing Touch: Reaction already used this round (1/round) — refused.` };
  }
  const used = Number((storedUses && storedUses.heal) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: `Healing Touch: ${limit} uses already spent today — refused.` };
  }
  if (!formula) {
    return { ok: false, reason: 'dice', message: `Healing Touch: no rollable dice for ${monsterName} — "spell level" is unresolved off the summon cast path. Refused.` };
  }
  if (!state) {
    return { ok: false, reason: 'target', message: `Healing Touch: ${targetName} is not an active combatant — refused.` };
  }
  if (!inRange) {
    return { ok: false, reason: 'range', message: `Healing Touch: ${targetName} is out of touch (5 ft.) — refused.` };
  }
  if (state.hp > 0 && state.hp >= state.maxHp) {
    return { ok: false, reason: 'full_hp', message: `Healing Touch: ${targetName} is already at full hit points (${state.hp}/${state.maxHp}) — nothing to heal, nothing spent.` };
  }
  return { ok: true, used, limit, formula, hp: state.hp, maxHp: state.maxHp };
}

function buildHealRefusalLog({ monsterName, gate }) {
  return {
    type: 'automation',
    characterName: monsterName,
    automationType: 'heal_refused',
    name: 'Healing Touch',
    description: `Healing Touch refused (${gate.reason}): ${gate.message}`,
    timestamp: Date.now(),
  };
}

function buildHealAbilityUseLog({ monsterName, targetName, gate, roll, result }) {
  const actualHeal = result ? result.actualHeal : 0;
  const newHp = result ? result.newHp : gate.hp;
  const blockedNote = result && actualHeal === 0 ? ' (healing blocked — no HP regained)' : '';
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Healing Touch',
    description: `${monsterName} uses Healing Touch on ${targetName} — ${gate.formula} rolled ${roll.total}${blockedNote}. ${targetName} ${gate.hp}/${gate.maxHp} → ${newHp}/${gate.maxHp}. At Will — unlimited, 1 Reaction per round.`,
    timestamp: Date.now(),
  };
}

function buildHealHpChangeLog({ monsterName, targetName, result }) {
  return {
    type: 'hp_change',
    targetName,
    sourceName: monsterName,
    delta: result.actualHeal,
    currentHp: result.newHp,
    maxHp: result.maxHp,
    isHealing: true,
    isUnconscious: false,
    timestamp: Date.now(),
  };
}

function buildHealPopupHtml({ monsterName, targetName, gate, roll, result }) {
  const actualHeal = result ? result.actualHeal : 0;
  const newHp = result ? result.newHp : gate.hp;
  return `<div class="mc-prerequisite-refusal"><h3>Healing Touch</h3><p>${monsterName} touches ${targetName} — ${gate.formula} rolled <strong>${roll.total}</strong>, ${targetName} regains <strong>${actualHeal}</strong> HP (${gate.hp}/${gate.maxHp} → ${newHp}/${gate.maxHp}).</p></div>`;
}

function resolveHealDeps(deps) {
  return {
    setRV: deps.setRuntimeValue || setRuntimeValue,
    getRV: deps.getRuntimeValue || getRuntimeValue,
    log: deps.addEntry || addEntry,
    checkRange: deps.isWithinRange || isWithinRange,
    applyHeal: deps.applyHealingToTarget || applyHealingToTarget,
    rollDice: deps.rollExpression || rollExpression,
  };
}

async function resolveMonsterHealReaction({ action, monsterName, campaignName, cs, currentRound, storedUses, usedRound, latchKey, deps }) {
  const { setRV, getRV, log, checkRange, applyHeal, rollDice } = resolveHealDeps(deps);
  const combatant = (cs?.creatures || []).find(c => c.name === monsterName) || null;
  const armed = deps.getTarget ? deps.getTarget() : null;
  const targetName = (armed && armed.name) || monsterName;
  const state = healTargetState(cs, targetName, getRV);
  const inRange = await checkRange(monsterName, targetName, 5);
  const gate = healGate({ monsterName, targetName, state, formula: healReactionDice({ action, combatant }), inRange, currentRound, usedRound, storedUses, action });
  if (!gate.ok) {
    await log(campaignName, buildHealRefusalLog({ monsterName, gate }));
    return { ok: false, message: gate.message, popupHtml: `<div class="mc-prerequisite-refusal"><h3>Healing Touch Refused</h3><p>${gate.message}</p></div>` };
  }
  const roll = rollDice(gate.formula);
  if (!roll) {
    const diceGate = { reason: 'dice', message: `${gate.formula} did not resolve — nothing spent.` };
    await log(campaignName, buildHealRefusalLog({ monsterName, gate: diceGate }));
    return { ok: false, message: diceGate.message };
  }
  // Round latch stamped AWAITED before the heal write (CLA-361 precedent) —
  // the 1/round fire limit must be visible to the next click before it reads.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, heal: gate.used + 1 }, campaignName);
  const result = applyHeal(cs, targetName, roll.total, campaignName);
  const spendLog = buildHealAbilityUseLog({ monsterName, targetName, gate, roll, result });
  await log(campaignName, spendLog);
  if (result) {
    await log(campaignName, buildHealHpChangeLog({ monsterName, targetName, result }));
  }
  return { ok: true, message: spendLog.description, healAmount: result ? result.actualHeal : 0, rollTotal: roll.total, targetName, popupHtml: buildHealPopupHtml({ monsterName, targetName, gate, roll, result }) };
}

// MA-0516: reactive attack reaction (Construct Spirit (Clay) Berserk
// Lashing). Event identity mirrors hellishRebukeIdentityRefusal (MA-0329) —
// ANY damage (weapon or spell legs) dealt to this monster by a distinct
// creature arms it; a resolved lashing stamp stops refire on the same event.
export function attackReactionIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  const dealt = Number(lastAttack.actualDamage ?? ((lastAttack.primaryDamage || 0) + (lastAttack.secondaryDamage || 0)));
  if (!(dealt > 0)) return 'damage';
  if (lastAttack.berserkLashingResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const ATTACK_REACTION_REFUSAL_MESSAGES = {
  trigger: (m) => `${m} was not the damaged target of the last attack — refused.`,
  damage: (m) => `the last attack dealt ${m} no damage — refused.`,
  reacted: () => 'already responded to that damage event — one lashing per trigger.',
  attacker: () => 'no identifiable attacker to lash against — refused.',
  round: () => 'Reaction already used this round — refused.',
  round_corrupt: () => 'the combat round is unreadable — nothing rolled, nothing spent.',
  uses: (limit) => `${limit} uses already spent today — refused.`,
  target: (m, a) => `${m} must Slam the creature that damaged it — arm ${a} on the card first.`,
  fold: (m) => `${m} was not summoned via the cast path — no folded caster mod/dice — refused.`,
};

export function attackReactionGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action }) {
  const identity = attackReactionIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: ATTACK_REACTION_REFUSAL_MESSAGES[identity](monsterName, lastAttack?.attackerName) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, attack reaction
  // (Berserk Lashing) face; canonical census + shape: counterspellGate above /
  // the S107 plan file). Validate-first finiteness leg; finite faces
  // byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0516] Berserk Lashing (attack reaction) — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: ATTACK_REACTION_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: ATTACK_REACTION_REFUSAL_MESSAGES.round() };
  }
  const used = Number((storedUses && storedUses.attack) || 0);
  const limit = reactionMaxUses(action);
  if (used >= limit) {
    return { ok: false, reason: 'uses', message: ATTACK_REACTION_REFUSAL_MESSAGES.uses(limit) };
  }
  return { ok: true, used, limit, attackerName: lastAttack.attackerName };
}

// The folded Slam row rides the summoned combatant's actions (resolveMonster-
// Actions backfill + foldRowDice token fold, MA-0465 lineage). A row still
// carrying an unfolded token ("+spell attack modifier" / "spell level") is
// the EB-direct off-RAW route (MA-0286 adjudication) — refuse, never bake a
// false +0 auto-hit.
export function attackReactionSlamRow({ action, combatant }) {
  const attackName = String(action?.automation?.attack || 'Slam');
  return (combatant?.actions || []).find(a => a?.name === attackName) || null;
}

export function attackReactionFoldCheck(slamRow) {
  if (!slamRow) return { reason: 'fold', message: 'no Slam row on the combatant — refused.' };
  // MA-0286 fix#39 hinge: Number(null)===0 is FINITE, so the old isFinite-
  // only guard let attack_bonus:null (and ''/whitespace) slip through and fold
  // a false +0 auto-hit — the exact outcome :2518-2522 and MA-0286 (:560-566,
  // "NO authored numeric attack_bonus must never expose a clickable damage chip
  // … never bake a false +0 auto-hit") promise to refuse. Strict presence-
  // before-coercion (house idiom: npcStatBlockUtils.js:23 trim-presence;
  // monsterLegendaryUses.js:161 != null before isFinite): only an authored
  // numeric literal folds — number or numeric-string, authored 0 INCLUDED
  // (MA-0762 Gas Spore Touch arms attack_bonus:0: zero is a real bonus,
  // absent is not). Missing/non-numeric bonus keeps the row unfolded.
  const rawBonus = slamRow.attack_bonus;
  const attackBonus = String(rawBonus ?? '').trim() !== '' ? Number(rawBonus) : NaN;
  const formula = slamRow.damage_dice_primary != null ? String(slamRow.damage_dice_primary) : null;
  if (!Number.isFinite(attackBonus)) return { reason: 'fold', message: 'Slam attack_bonus is unfolded — summon via the cast path. Refused.' };
  if (!formula || !canRollExpression(formula)) return { reason: 'fold', message: `Slam damage "${formula}" is unfolded — no rollable dice. Refused.` };
  return { attackBonus, formula, damageType: slamRow.damage_type_primary || 'Bludgeoning' };
}

// Fold + armed-target verification: RAW slams the creature that dealt the
// damage, so the armed target must be the triggering attacker — never a
// false +0 auto-hit, never a swung-at-bystander.
export function attackReactionFireCheck({ action, combatant, armed, attackerName, monsterName }) {
  const slamRow = attackReactionSlamRow({ action, combatant });
  const fold = attackReactionFoldCheck(slamRow);
  if (fold.reason) return { reason: 'fold', message: fold.message };
  if (!armed || armed.name !== attackerName) {
    return { reason: 'target', message: ATTACK_REACTION_REFUSAL_MESSAGES.target(monsterName, attackerName) };
  }
  return { slamRow, ...fold };
}

function buildAttackReactionRefusalLog({ monsterName, action, reason, message }) {
  const name = action?.name || 'Berserk Lashing';
  return {
    type: 'automation',
    characterName: monsterName,
    automationType: 'berserk_lashing_refused',
    name,
    description: `${name} refused (${reason}): ${message}`,
    timestamp: Date.now(),
  };
}

function buildAttackReactionSpendLog({ monsterName, action, attackerName, spec }) {
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: action?.name || 'Berserk Lashing',
    description: `${monsterName} uses Berserk Lashing — Slam attack on ${attackerName}, the creature that damaged it (+${spec.attackBonus} to hit, ${spec.formula} ${spec.damageType}). Half-speed move alternative is GM-adjudicated (advisory — no OA gridless). At Will — unlimited, 1 Reaction per round.`,
    timestamp: Date.now(),
  };
}

async function refuseAttackReaction({ monsterName, action, campaignName, log, reason, message }) {
  await log(campaignName, buildAttackReactionRefusalLog({ monsterName, action, reason, message }));
  return { ok: false, message, popupHtml: `<div class="mc-prerequisite-refusal"><h3>${action?.name || 'Berserk Lashing'} Refused</h3><p>${message}</p></div>` };
}

async function resolveMonsterAttackReaction({ action, monsterName, campaignName, lastAttack, cs, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const gate = attackReactionGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) return refuseAttackReaction({ monsterName, action, campaignName, log, reason: gate.reason, message: gate.message });
  const combatant = (cs?.creatures || []).find(c => c.name === monsterName) || null;
  const armed = deps.getTarget ? deps.getTarget() : null;
  const spec = attackReactionFireCheck({ action, combatant, armed, attackerName: gate.attackerName, monsterName });
  if (spec.reason) return refuseAttackReaction({ monsterName, action, campaignName, log, reason: spec.reason, message: spec.message });
  // Round latch + spend + event stamp AWAITED before the attack fires
  // (CLA-361 precedent) — a thrown attack step cannot leave the Reaction refirable.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, attack: gate.used + 1 }, campaignName);
  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    berserkLashingResolved: true,
    lashedBy: monsterName,
    lashedTarget: gate.attackerName,
  }, campaignName);
  const entry = buildAttackReactionSpendLog({ monsterName, action, attackerName: gate.attackerName, spec });
  await log(campaignName, entry);
  if (!deps.handleAttack) {
    console.error('[MA-0516] handleAttack dep missing — Berserk Lashing attack not routed');
    return { ok: false, message: `${entry.description} ATTACK ROLL NOT ROUTED (no modal seam).` };
  }
  deps.handleAttack('Berserk Lashing (Slam)', spec.attackBonus, {
    name: 'Berserk Lashing (Slam)',
    damage_dice_primary: spec.formula,
    damage_type_primary: spec.damageType,
    reach: '5 ft.',
    description: null,
  });
  return { ok: true, message: entry.description, attackerName: gate.attackerName, attackBonus: spec.attackBonus, formula: spec.formula };
}

// MA-0006: record-only gated reactions (Feather Fall) — the app has no
// fall-damage pipeline, so a resolved use is an advisory negation record
// (CLA-325) after the round-latch + uses gate.
async function resolveRecordOnlyGatedReaction({ def, action, monsterName, campaignName, lastAttack, currentRound, storedUses, usedRound, latchKey, setRV, log }) {
  const gate = monsterReactionGate({ def, action, monsterName, lastAttack, currentRound, storedUses, usedRound });
  if (!gate.ok) {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: `${def.effect}_refused`,
      name: def.label,
      description: `${def.label} refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: gate.message };
  }
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, [def.effect]: gate.used + 1 }, campaignName);
  const remaining = Math.max(0, gate.limit - gate.used - 1);
  const message = `${monsterName} uses ${def.label} — falling damage negated (GM-enforced for monsters — advisory record, no fall-damage pipeline). ${gate.limit}/Day · ${remaining} left today.`;
  await log(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: def.label,
    description: message,
    timestamp: Date.now(),
  });
  return { ok: true, message, remaining };
}

// MA-0013: reactive Counterspell for monsters. Mirrors MA-0006 gated-reaction
// economy (round latch + MONSTER_REACTION_USES spend + zero-spend refusals) and
// CLA-322 dispel-check arithmetic (level ≤3 auto; ≥4 d20+ability mod vs DC 10+level — SRD 5.1 boundary, #1207).
// The triggering lastAttack is stamped `counterspellResolved:true` so a second
// click on the same cast is refused (no double-countering), pass or fail.
async function resolveMonsterCounterspell({ action, monsterName, campaignName, lastAttack, cs, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const rollD20 = deps.rollD20 || (() => Math.floor(Math.random() * 20) + 1);
  const getCreature = deps.findCreatureByName || ((ctx, name) => (ctx?.creatures || []).find(c => c.name === name) || null);
  // Spell level of the triggering cast: prefer a stamped level, else resolve
  // via the spells.json lookup the modal provides (deps.resolveSpellLevel).
  const resolveLevel = deps.resolveSpellLevel || (async (la) => Number(la?.spellLevel ?? la?.overchannelSpellLevel ?? 0));
  const attackerCreature = lastAttack?.attackerName ? getCreature(cs, lastAttack.attackerName) : null;
  const attackerIsPC = attackerCreature?.type === 'player';
  // The ability check is the MONSTER's spellcasting check (Aberrant Cultist
  // WIS +4) — the counter, not the original caster's, per RAW "same
  // spellcasting ability as Spellcasting".
  const abilityMod = Number(deps.spellAbilityMod) || 0;
  const gate = counterspellGate({ lastAttack, attackerIsPC, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'counterspell_refused',
      name: 'Counterspell',
      description: `Counterspell refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: gate.message };
  }
  const spellLevel = await resolveLevel(lastAttack);
  const outcome = resolveCounterspellCheck({ spellLevel, abilityMod, rollD20 });
  // Class A #1209 (S184): a corrupt level refuses BEFORE any write — the
  // resolver's pre-existing counterspell_refused transport (identical row
  // shape to the gate refusals above): zero latch, zero spend, zero stamp.
  if (outcome.ok === false) {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'counterspell_refused',
      name: 'Counterspell',
      description: `Counterspell refused (${outcome.reason}): ${outcome.message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message: outcome.message };
  }
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, counterspell: gate.used + 1 }, campaignName);
  const spellName = lastAttack?.attackName || 'the triggering spell';
  const remaining = Math.max(0, gate.limit - gate.used - 1);
  // Stamp the triggering lastAttack as resolved against (MA-0013) — a second
  // click on the same cast is refused, whether the counter succeeded or failed.
  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    counterspellResolved: true,
    counteredSpell: spellName,
    counteredBy: monsterName,
    counterspellCheckFailed: outcome.countered !== true,
  }, campaignName);
  const message = buildCounterspellMessage({ monsterName, spellName, outcome, limit: gate.limit, remaining });
  await log(campaignName, {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Counterspell',
    description: message,
    timestamp: Date.now(),
  });
  return { ok: true, countered: outcome.countered, message, remaining };
}

// MA-0329: reactive Hellish Rebuke for monsters (Azer Pyromancer 2/Day).
// Mirrors MA-0013 gated-reaction economy (round latch + MONSTER_REACTION_USES
// spend + zero-spend refusals) and the PC-side reactionDamage seam
// (createSaveListener → save-result → computeDamageAfterSave half →
// applyDamageToTarget hp_change). Save is the ATTACKER's DEX save vs the
// monster's authored spell DC; damage is 2d10 Fire, half on save success.
// The triggering lastAttack is stamped hellishRebukeResolved so a second
// click on the same hit cannot refire even before the round latch differs.
function hellishRebukeAttackerActive(cs, attackerName) {
  const attacker = (cs?.creatures || []).find(c => c.name === attackerName);
  return Boolean(attacker) && Number(attacker.currentHp ?? attacker.currentHitPoints ?? 0) > 0;
}

async function runHellishRebukeSave({ impl, campaignName, monsterName, attackerName, spec }) {
  const { promise } = impl.createSave(campaignName, {
    targetName: attackerName,
    attackerName: monsterName,
    saveType: spec.saveType,
    saveDc: spec.saveDc,
    dcSuccess: spec.dcSuccess,
    damageFormula: spec.formula,
    damageType: spec.damageType,
    sourceName: 'Hellish Rebuke',
  });
  const detail = await promise;
  return detail?.success === true;
}

async function rollAndApplyHellishDamage({ impl, log, cs, monsterName, attackerName, campaignName, spec, success }) {
  const rolled = impl.rollDamage(spec.formula);
  const rawDamage = rolled?.total ?? 0;
  const finalDamage = computeDamageAfterSave(rawDamage, success, spec.dcSuccess);
  await log(campaignName, {
    type: 'roll',
    characterName: monsterName,
    rollType: 'damage',
    name: 'Hellish Rebuke Damage',
    formula: spec.formula,
    rolls: rolled?.rolls || [],
    total: rawDamage,
    damageType: spec.damageType,
    targetName: attackerName,
    finalDamage,
    description: `Hellish Rebuke: ${spec.formula} ${spec.damageType} = ${rawDamage} vs ${attackerName} — DEX save vs DC ${spec.saveDc} ${success ? 'SUCCEEDED — half' : 'FAILED — full'} = ${finalDamage} applied.`,
    timestamp: Date.now(),
  });
  if (finalDamage > 0) {
    const characters = (cs?.creatures || []).filter(c => c.type === 'player');
    const applyResult = await impl.applyDamage(cs, attackerName, finalDamage, [spec.damageType], { campaignName, characters, attackerName: monsterName });
    if (!applyResult) {
      console.error('[MA-0329] applyDamageToTarget failed — Hellish Rebuke damage not applied:', { monsterName, attackerName, finalDamage });
    }
  }
  return finalDamage;
}

function buildHellishRebukeSpendLog({ monsterName, attackerName, saveDc, success, finalDamage, rangeFt, limit, remaining }) {
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Hellish Rebuke',
    description: `${monsterName} uses Hellish Rebuke against ${attackerName} — ${attackerName} ${success ? 'succeeded' : 'failed'} their DEX save (DC ${saveDc}) and took ${finalDamage} Fire damage. Seen within ${rangeFt} ft is GM-enforced (no vision model). ${limit}/Day · ${remaining} left today.`,
    timestamp: Date.now(),
  };
}

async function resolveMonsterHellishRebuke({ action, monsterName, campaignName, lastAttack, cs, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const impl = {
    rollDamage: deps.rollExpression || rollExpression,
    createSave: deps.createSaveListener || createSaveListener,
    applyDamage: deps.applyDamageToTarget || applyDamageToTarget,
    inRange: deps.isWithinRange || isWithinRange,
  };
  const refuse = async (reason, message) => {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'hellish_rebuke_refused',
      name: 'Hellish Rebuke',
      description: `Hellish Rebuke refused (${reason}): ${message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message };
  };

  const gate = hellishRebukeGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) return refuse(gate.reason, gate.message);

  const specRead = hellishRebukeSpec(action);
  if (specRead.reason) {
    console.error(`[MA-0329] hellish_rebuke row refused (${specRead.reason})`, action);
    return refuse(specRead.reason, specRead.message);
  }
  const spec = specRead.spec;

  const attackerName = gate.attackerName;
  if (!hellishRebukeAttackerActive(cs, attackerName)) {
    return refuse('attacker', `Hellish Rebuke: attacker ${attackerName} is not an active combatant — refused.`);
  }
  const within = await impl.inRange(attackerName, monsterName, spec.rangeFt);
  if (!within) {
    return refuse('range', `Hellish Rebuke: ${attackerName} is not within ${spec.rangeFt} feet — refused.`);
  }

  // Stamp the latch + spend BEFORE resolving (CLA-361 precedent) so a thrown
  // save/damage step cannot leave the Reaction refirable within the round.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, hellish_rebuke: gate.used + 1 }, campaignName);

  const success = await runHellishRebukeSave({ impl, campaignName, monsterName, attackerName, spec });
  const finalDamage = await rollAndApplyHellishDamage({ impl, log, cs, monsterName, attackerName, campaignName, spec, success });

  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    hellishRebukeResolved: true,
    rebukedBy: monsterName,
    rebukeTarget: attackerName,
    rebukeDamage: finalDamage,
  }, campaignName);

  const remaining = Math.max(0, gate.limit - gate.used - 1);
  const entry = buildHellishRebukeSpendLog({ monsterName, attackerName, saveDc: spec.saveDc, success, finalDamage, rangeFt: spec.rangeFt, limit: gate.limit, remaining });
  await log(campaignName, entry);
  return { ok: true, message: entry.description, remaining, finalDamage };
}

// MA-1354: reactive Mind Corrosion for monsters (Psychic Gray Ooze, RAW
// unlimited). Mirrors the MA-0329 gated-reaction economy (round latch +
// MONSTER_REACTION_USES spend + zero-spend refusals + triggering-event
// stamp) minus the save — RAW retaliation is FLAT 1d6 Psychic on the
// triggering creature (no save), so the damage-to-triggerer channel is the
// hellish_rebuke MA-0725 applyDamageToTarget producer minus
// computeDamageAfterSave (MA-1242 flat-damage twin shape).
function mindCorrosionTriggererActive(cs, triggererName) {
  const creature = (cs?.creatures || []).find(c => c.name === triggererName);
  return Boolean(creature) && Number(creature.currentHp ?? creature.currentHitPoints ?? 0) > 0;
}

async function rollAndApplyMindCorrosionDamage({ impl, log, cs, monsterName, triggererName, campaignName, spec }) {
  const rolled = impl.rollDamage(spec.formula);
  const finalDamage = rolled?.total ?? 0;
  await log(campaignName, {
    type: 'roll',
    characterName: monsterName,
    rollType: 'damage',
    name: 'Mind Corrosion Damage',
    formula: spec.formula,
    rolls: rolled?.rolls || [],
    total: finalDamage,
    damageType: spec.damageType,
    targetName: triggererName,
    finalDamage,
    description: `Mind Corrosion: ${spec.formula} ${spec.damageType} = ${finalDamage} to ${triggererName} — no save, flat damage.`,
    timestamp: Date.now(),
  });
  if (finalDamage > 0) {
    const characters = (cs?.creatures || []).filter(c => c.type === 'player');
    const applyResult = await impl.applyDamage(cs, triggererName, finalDamage, [spec.damageType], { campaignName, characters, attackerName: monsterName });
    if (!applyResult) {
      console.error('[MA-1354] applyDamageToTarget failed — Mind Corrosion damage not applied:', { monsterName, triggererName, finalDamage });
    }
  }
  return finalDamage;
}

async function resolveMonsterMindCorrosion({ action, monsterName, campaignName, lastAttack, cs, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const impl = {
    rollDamage: deps.rollExpression || rollExpression,
    applyDamage: deps.applyDamageToTarget || applyDamageToTarget,
  };
  const refuse = async (reason, message) => {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'mind_corrosion_refused',
      name: 'Mind Corrosion',
      description: `Mind Corrosion refused (${reason}): ${message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message };
  };

  const gate = mindCorrosionGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) return refuse(gate.reason, gate.message);

  const specRead = mindCorrosionSpec(action);
  if (specRead.reason) {
    console.error(`[MA-1354] mind_corrosion row refused (${specRead.reason})`, action);
    return refuse(specRead.reason, specRead.message);
  }
  const spec = specRead.spec;

  const triggererName = gate.triggererName;
  if (!mindCorrosionTriggererActive(cs, triggererName)) {
    return refuse('triggerer', `Mind Corrosion: ${triggererName} is not an active combatant — refused.`);
  }

  // Stamp the latch + spend BEFORE resolving (CLA-361 precedent) so a thrown
  // roll/damage step cannot leave the Reaction refirable within the round.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, mind_corrosion: gate.used + 1 }, campaignName);

  const finalDamage = await rollAndApplyMindCorrosionDamage({ impl, log, cs, monsterName, triggererName, campaignName, spec });

  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    mindCorrosionResolved: true,
    corrodedBy: monsterName,
    corrosionTarget: triggererName,
    corrosionDamage: finalDamage,
  }, campaignName);

  const remaining = Math.max(0, gate.limit - gate.used - 1);
  const entry = {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Mind Corrosion',
    description: `${monsterName} uses Mind Corrosion against ${triggererName} — ${triggererName} took ${finalDamage} Psychic damage (no save). At Will — unlimited, 1 Reaction per round. ${remaining} left on the counter.`,
    timestamp: Date.now(),
  };
  await log(campaignName, entry);
  return { ok: true, message: entry.description, remaining, finalDamage };
}

// MA-1407: reactive Reflexive Antennae for monsters (Rust Monster, RAW
// unlimited). Mirrors the MA-0329 gated-reaction economy (round latch +
// MONSTER_REACTION_USES spend + zero-spend refusals + triggering-event
// stamp) with the hellish_rebuke save leg (createSaveListener vs the
// ATTACKER) minus the damage leg — the Antennae row on disk carries NO
// damage dice (DC 11 Dexterity save, effect = object corrosion −1 AC/attack
// penalty), so the resolver adjudicates the save and records the corrosion
// outcome as a GM-enforced advisory (corrosion ladder not built, CLA-325).
function reflexiveAntennaeAttackerActive(cs, attackerName) {
  const attacker = (cs?.creatures || []).find(c => c.name === attackerName);
  return Boolean(attacker) && Number(attacker.currentHp ?? attacker.currentHitPoints ?? 0) > 0;
}

async function resolveMonsterReflexiveAntennae({ action, monsterName, campaignName, lastAttack, cs, currentRound, storedUses, usedRound, latchKey, deps }) {
  const setRV = deps.setRuntimeValue || setRuntimeValue;
  const log = deps.addEntry || addEntry;
  const impl = {
    createSave: deps.createSaveListener || createSaveListener,
  };
  const refuse = async (reason, message) => {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'reflexive_antennae_refused',
      name: 'Reflexive Antennae',
      description: `Reflexive Antennae refused (${reason}): ${message}`,
      timestamp: Date.now(),
    });
    return { ok: false, message };
  };

  const gate = reflexiveAntennaeGate({ lastAttack, monsterName, currentRound, storedUses, usedRound, action });
  if (!gate.ok) return refuse(gate.reason, gate.message);

  const specRead = reflexiveAntennaeSpec(action);
  if (specRead.reason) {
    console.error(`[MA-1407] reflexive_antennae row refused (${specRead.reason})`, action);
    return refuse(specRead.reason, specRead.message);
  }
  const spec = specRead.spec;

  const attackerName = gate.attackerName;
  if (!reflexiveAntennaeAttackerActive(cs, attackerName)) {
    return refuse('attacker', `Reflexive Antennae: attacker ${attackerName} is not an active combatant — refused.`);
  }

  // Stamp the latch + spend BEFORE resolving (CLA-361 precedent) so a thrown
  // save step cannot leave the Reaction refirable within the round.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  await setRV(monsterName, MONSTER_REACTION_USES_KEY, { ...storedUses, reflexive_antennae: gate.used + 1 }, campaignName);

  const { promise } = impl.createSave(campaignName, {
    targetName: attackerName,
    attackerName: monsterName,
    saveType: spec.saveType,
    saveDc: spec.saveDc,
    dcSuccess: spec.dcSuccess,
    damageFormula: null,
    damageType: null,
    sourceName: 'Reflexive Antennae',
  });
  const detail = await promise;
  const success = detail?.success === true;

  await log(campaignName, {
    type: 'automation',
    characterName: monsterName,
    automationType: 'reflexive_antennae_corrosion',
    name: 'Reflexive Antennae',
    description: success
      ? `Reflexive Antennae: ${attackerName} SUCCEEDED the DC ${spec.saveDc} ${spec.saveType} save — no object corroded. Antennae carry no damage dice (object corrosion only).`
      : `Reflexive Antennae: ${attackerName} FAILED the DC ${spec.saveDc} ${spec.saveType} save — one worn/carried nonmagical metal object takes a −1 penalty to AC (armor) or attack rolls (weapon); armor destroyed at −10 total, weapon at −5; Mending removes it. Corrosion ladder is GM-enforced (no HP damage — Antennae roll no dice).`,
    timestamp: Date.now(),
  });

  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    reflexiveAntennaeResolved: true,
    antennaeTriggeredBy: monsterName,
    antennaeTarget: attackerName,
    antennaeSaveSuccess: success,
  }, campaignName);

  const remaining = Math.max(0, gate.limit - gate.used - 1);
  const entry = {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Reflexive Antennae',
    description: `${monsterName} uses Reflexive Antennae against ${attackerName} — ${attackerName} ${success ? 'succeeded' : 'failed'} their DC ${spec.saveDc} ${spec.saveType} save${success ? '' : ' and a metal object corrodes (−1 AC/attack, GM-enforced)'}. At Will — unlimited, 1 Reaction per round. ${remaining} left on the counter.`,
    timestamp: Date.now(),
  };
  await log(campaignName, entry);
  return { ok: true, message: entry.description, remaining };
}

export function buildCounterspellMessage({ monsterName, spellName, outcome, limit, remaining }) {
  // At-Will sentinel rows carry uses:999 — print "At Will", never "999/Day"
  // (cosmetic defect ledger pass #517; finite-limits keep the N/Day byte).
  const limitLabel = isAtWillUsesLimit(limit) ? 'At Will' : `${limit}/Day`;
  const tail = `${limitLabel} · ${remaining} left today.`;
  if (outcome.auto) return `${monsterName} Counterspells ${spellName} (spell level ${outcome.spellLevel} ≤ 3) — auto-countered. ${tail}`;
  const verdict = outcome.countered ? 'countered' : 'failed — spell resolves';
  return `${monsterName} Counterspells ${spellName}: ability check d20 (${outcome.d20}) + ${outcome.mod} = ${outcome.total} vs DC ${outcome.targetDC} — ${verdict}. ${tail}`;
}

// MA-0049: structured `usage` objects must never render as "[object Object]"
// (MV-26). Flat strings stay verbatim; d6-recharge shapes are owned by
// RechargeNote/monsterRecharge.js (null here, so the note never doubles up).
export function formatActionUsage(usage) {
  if (usage == null) return null;
  if (typeof usage === 'string') return usage;
  if (typeof usage !== 'object') return String(usage);
  const type = String(usage.type || '').toLowerCase();
  if (/recharge/.test(type)) return null;
  if (type === 'per day' && usage.times != null) return `${usage.times}/Day`;
  console.error('[MonsterCardHelpers] unformattable monster action usage', usage);
  return null;
}

// MA-0049: save-row safety gate — a single-target block save clicked with no
// armed target refuses instead of degrading to a self-target roll.
// TA-1116: the same loud lane now also fronts the ATTACK-chip press (rollNoun
// 'attack'); the save copy stays byte-identical (default), the AoE parenthetical
// is save-lane-only because attack chips never own an area picker.
// 2026-11-18 sheet-attack improve: the builders moved to their single owner
// (services/combat/noTargetRefusal.js, where the PC sheet lane's predicate
// lives too) — re-exported here so the chip consumers ride the same lane.
export { buildNoTargetRefusalPopup, buildNoTargetRefusalLog } from '../../services/combat/noTargetRefusal.js';

// MA-0322: flat integer hit damage ("Hit: 1 Slashing damage.") authored as
// prose with NO dice (no damage_dice_primary, no parenthesized formula) —
// extractDamageDiceFromDescription can never see it, so the auto-damage chain
// silently dealt zero. This parses the constant back out for the attack-row
// auto-damage seam ONLY: every dice-bearing row ("Hit: 7 (2d8+4) …") returns
// null byte-inert, and non-hit-clause prose returns null. Rows matched live:
// Awakened Shrub Rake, Badger Bite, Bat Bite, Cat Scratch … (23 total).
// Returns the fixed amount as a numeric string; the roller resolves it
// dice-less via parseConstant (flat never doubles on crit — dice-only rule).
export function extractFlatHitDamage(action) {
  const description = String(action?.description || '');
  if (!description) return null;
  const stripped = description.replace(/<[^>]+>/g, '');
  // MA-0747: the dice guard is scoped to the PRIMARY hit clause ONLY. Dice
  // immediately after "Hit:/Failure:/Success: N" belong to the primary →
  // dice-bearing, stay null (extractDamageDiceFromDescription owns those).
  // Dice living ONLY in a secondary "plus M (XdY) <Type>" rider must NOT
  // block flat-primary extraction: "Hit: 1 Piercing damage plus 5 (2d4)
  // Poison damage." → flat "1"; the threaded damage_dice_secondary then
  // resolves the poison leg at handlePlainDamage's combined_damage_roll
  // seam (MA-0426 transport). Flying Snake Bite + Scorpion Sting byte-twins.
  if (/(?:Hit|Failure|Success):\s*\d+\s*\(\s*\d+d\d+/.test(stripped)) return null;
  const m = stripped.match(/Hit:\s*(\d+)\s+(?:[A-Za-z-]+\s+)*?damage\b/i);
  return m ? m[1] : null;
}

// ── MA-0374/MA-0383: Eye Rays picker (die = len(rays): d10 Beholder,
// d4 Beholder Zombie) ────────────────────────────────────────────────────
// Beholder actions[2] "Eye Rays" was a save-only shell: save_type
// "Varies (WIS, CON, STR, DEX)" + multi-string damage ("3d8, 4d6, …") —
// unparseable, zero ray resolution ("VAR"/"var" mod-0 fallback, playbook §6
// MA-0374/0383 family). Fix (Option A): structured per-ray data on the row
// (rays[]) + this pure picker + per-ray legs through the existing
// executeBlockSaveRoll → saveProcessing seams. Byte-inert null for every
// row without an authored rays[] array.

const EYE_RAY_SAVE_ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];

export function parseEyeRayGrant(action) {
  return action?.eyeRay ?? null;
}

export function parseEyeRays(action) {
  const rays = action?.rays;
  // MA-0383: die size is len(rays) — Beholder 10 rays/d10, Beholder
  // Zombie 4 rays/d4 (RAW "roll 1d4"). Any authored 2..N ray array arms.
  if (!Array.isArray(rays) || rays.length < 2) return null;
  const valid = rays.every(r =>
    r && typeof r.key === 'string' && typeof r.name === 'string'
    && EYE_RAY_SAVE_ABILITIES.includes(r.save_ability)
    && (r.damage_dice === null || /^\d+d\d+(\s*[+-]\s*\d+)?$/.test(String(r.damage_dice)))
    && (r.dc_success === 'half' || r.dc_success === 'none')
    && Array.isArray(r.conditions));
  return valid ? rays : null;
}

// RAW: "roll 1d10 (Beholder) / 1d4 (Beholder Zombie); reroll if already
// used that ray during this turn" — the picker die is len(rays); usedKeys
// carries the rays already fired this round (runtime key eyeRaysUsed,
// round-stamped). rollDie injected for deterministic tests.
export function pickEyeRay({ rays, usedKeys = [], rollDie }) {
  const die = Array.isArray(rays) ? rays.length : 0;
  const rerolls = [];
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const roll = Math.trunc(Number(rollDie()));
    if (!(roll >= 1 && roll <= die)) continue;
    const candidate = rays[roll - 1];
    if (candidate && !usedKeys.includes(candidate.key)) return { ray: candidate, roll, rerolls };
    rerolls.push(roll);
  }
  return { ray: null, roll: null, rerolls };
}

// Synthesized single-ray row fed to the existing block-save seam: one
// save_type, one dice formula, one dc_success — everything already parseable
// byte-inert for every other monster. eyeRay rides the save context so
// saveProcessing grants the ray's te/ladder/zero-HP clauses.
// MA-0673: AoE ray (Elemental Cataclysm event) synthesis — shape-named row
// so the existing breath picker (breathAoeShape, spellInfo null) opens with
// the event's own coverage, damage type, and both damage pools
// (damage_dice_secondary — MA-0426 transport); save_effect rides so the
// picker's speed-zero/both-outcome extractors can grant riders per-event.
function buildCataclysmEventAction(rowAction, ray) {
  // F25 census 2026-12-21 (no-fallbacks law): the retired `?? 16` backstops
  // were FABRICATIONS — eye-ray lanes author per-monster statblock DCs on the
  // action row (Beholder 16 / Beholder Zombie 14 / Death Tyrant 17 / Gazer 12
  // / Spectator 12 / Elemental Cataclysm 23), so a fabricated 16 was wrong for
  // every monster but the Beholder. The row DC now passes through VERBATIM; a
  // row missing save_dc is a data hole the grant lane REFUSES loudly
  // (beholderEyeRayService), never a guessed save difficulty.
  return {
    name: `${ray.name} (${rowAction.name})`,
    save_dc: rowAction.save_dc,
    save_type: ray.save_ability,
    dc_success: ray.dc_success,
    save_effect: ray.save_effect ?? null,
    eyeRay: { ...ray, save_dc: ray.save_dc ?? rowAction.save_dc },
    damage_dice_primary: ray.damage_dice ?? undefined,
    damage_type_primary: ray.damage_type ?? undefined,
    damage_dice_secondary: ray.damage_dice_secondary ?? undefined,
    damage_type_secondary: ray.damage_type_secondary ?? undefined,
    description: ray.shape_note ?? null,
  };
}

// Synthesized single-ray row fed to the existing block-save seam: one
// save_type, one dice formula, one dc_success — everything already parseable
// byte-inert for every other monster. eyeRay rides the save context so
// saveProcessing grants the ray's te/ladder/zero-HP clauses.
export function buildEyeRayAction(rowAction, ray) {
  // MA-0673: AoE rays (Elemental Cataclysm) route to their own picker-shaped
  // synthesis; single-target rays (Beholder/Beholder Zombie) keep the
  // byte-identical null description/save_effect leg below.
  if (ray.aoe === true) return buildCataclysmEventAction(rowAction, ray);
  // F25 census 2026-12-21 (no-fallbacks law): same fabrication family as
  // buildCataclysmEventAction — the row's authored book DC passes through
  // VERBATIM (per-ray save_dc keeps precedence), never a fabricated 16; a row
  // missing save_dc is refused loudly by the grant lane downstream.
  return {
    name: `${ray.name} (Eye Rays)`,
    save_dc: rowAction.save_dc,
    save_type: ray.save_ability,
    dc_success: ray.dc_success,
    save_effect: null,
    // MA-0383: row DC stamped onto the ray so the repeat-save ladder
    // (beholderEyeRayService) honors per-monster DCs (Zombie 14).
    eyeRay: { ...ray, save_dc: ray.save_dc ?? rowAction.save_dc },
    damage_dice_primary: ray.damage_dice ?? undefined,
    damage_type_primary: ray.damage_type ?? undefined,
    description: null,
  };
}

// MA-0673: AoE rays fire with spellInfo null so breathAoeShape parses the
// synthesized shape → the area picker opens; single-target rays keep their
// damage-type/duration spellInfo leg byte-identical (Beholder).
export function eyeRaySaveSpellInfo(ray) {
  return ray.aoe === true ? null : { damageType: ray.damage_type, conditionDurationNote: ray.duration_note, dcSuccess: ray.dc_success };
}

// MA-0673: honest advisory log for an AoE event whose RAW riders (burning
// both-outcome, recurring cloud, Cube/buried/suffocation, Athletics escape)
// have no consumer in this engine — recorded every fire so nothing is silent.
export function buildEyeRayAdvisoryLog({ monsterName, ray, actionName }) {
  return {
    type: 'automation',
    automationType: 'eye_ray_advisory',
    characterName: monsterName,
    abilityName: `${ray.name} (${actionName})`,
    sourceName: monsterName,
    description: `${monsterName} — ${ray.name}: ${ray.advisory}`,
    timestamp: Date.now(),
  };
}

export function eyeRayAutoSuccessReason(ray, csCreature) {
  if (!ray || !csCreature) return null;
  const size = String(csCreature.size || '');
  if (ray.auto_success_size && size.toLowerCase() === String(ray.auto_success_size).toLowerCase()) {
    return `${size} creatures succeed automatically`;
  }
  const type = String(csCreature.monsterType || csCreature.type || '');
  const hit = (ray.auto_success_types || []).find(t => String(t).toLowerCase() === type.toLowerCase());
  if (hit) return `${hit} creatures succeed automatically`;
  return null;
}

export function buildEyeRayPickerPopup({ monsterName, ray, roll, rerolls = [], targetName, die = 10, dc = 16, events }) {
  const rerollNote = rerolls.length > 0
    ? ` (rerolled ${rerolls.join(', ')} — already used this turn)`
    : '';
  // MA-0673: an AoE chooser (Elemental Cataclysm) lists all four events so
  // the GM sees the full d${die} table next to the picked event. Omitted for
  // every single-target ray picker → byte-identical beholder popup.
  const chooser = Array.isArray(events) && events.length > 0
    ? `<ul class="mc-eye-ray-chooser">${events.map(ev => `<li class="${ev.key === ray.key ? 'mc-eye-ray-picked-event' : ''}">${ev.name}${ev.aoe ? ` — ${ev.shape_note}` : ''} (DC ${dc} ${ev.save_ability}${ev.damage_dice ? `, ${ev.damage_dice} ${ev.damage_type}${ev.damage_dice_secondary ? ` + ${ev.damage_dice_secondary} ${ev.damage_type_secondary}` : ''}` : ', no damage'})</li>`).join('')}</ul>`
    : '';
  return `<div class="mc-eye-ray-picked"><h3><i class="fa-solid fa-eye"></i> ${ray.name}</h3><p>${monsterName} rolls ${roll}${rerollNote} on the Eye Rays d${die} — <strong>${ray.name}</strong>${ray.aoe ? ' at each creature in the area' : ` at ${targetName}`} (DC ${dc} ${ray.save_ability} save).</p>${chooser}</div>`;
}

export function buildEyeRayPickerRollLog({ monsterName, ray, roll, rerolls = [], targetName, die = 10 }) {
  const rerollNote = rerolls.length > 0 ? ` (rerolled ${rerolls.join(', ')})` : '';
  return {
    type: 'roll',
    rollType: `d${die}`,
    characterName: monsterName,
    name: `Eye Rays (d${die} ray picker)`,
    rolls: [roll],
    total: roll,
    targetName,
    description: `${monsterName} rolled ${roll}${rerollNote} on the Eye Rays d${die} — ${ray.name}.`,
    timestamp: Date.now(),
  };
}

export function buildEyeRayAbilityUseLog({ monsterName, ray, targetName, dc = 16 }) {
  // MA-0673: AoE rays log their coverage + both damage pools; secondary/
  // shape_note are absent on every single-target ray → byte-identical beholder.
  const coverage = ray.aoe && ray.shape_note ? ` in ${ray.shape_note}` : '';
  const secondary = ray.damage_dice_secondary ? ` + ${ray.damage_dice_secondary} ${ray.damage_type_secondary}` : '';
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: `${ray.name} (Eye Rays)`,
    description: `${monsterName} fires ${ray.name} from Eye Rays at ${targetName}${coverage} — DC ${dc} ${ray.save_ability} save${ray.damage_dice ? `, ${ray.damage_dice} ${ray.damage_type}${secondary} damage (half on a successful save)` : ' — no damage, condition save'} .`.replace(' .', '.'),
    timestamp: Date.now(),
  };
}

export function buildEyeRayAutoSuccessLog({ monsterName, ray, targetName, reason }) {
  return {
    type: 'automation',
    automationType: 'eye_ray_auto_success',
    characterName: targetName,
    abilityName: `${ray.name} (Eye Rays)`,
    sourceName: monsterName,
    description: `${targetName} succeeds automatically against ${monsterName}'s ${ray.name} (${reason}) — no save rolled, no effect applied.`,
    timestamp: Date.now(),
  };
}

// MA-0544: Cyclops Oracle Portent — d20-replacement pool (advisory-pool
// floor). Pool lives on the MONSTER-name runtime store under `portentRolls`
// (distinct from the PC DivinationWizard `portentDice` key). Full-store-safe:
// always spread a NEW array (in-place push skips the dirty-check POST, §39).
export const PORTENT_POOL_KEY = 'portentRolls';

function portentPoolOf(stored) {
  return Array.isArray(stored) ? stored : [];
}

function buildPortentRefusalLog({ monsterName, reason, message }) {
  return {
    type: 'automation',
    characterName: monsterName,
    automationType: 'portent_refused',
    name: 'Portent',
    description: `Portent refused (${reason}): ${message}`,
    timestamp: Date.now(),
  };
}

function buildPortentSpendLog({ monsterName, roll, poolSize, rechargeThreshold }) {
  // Class A #1184 face 8 (S167 — the portent spend-log `|| 4` display guard):
  // the Recharge clause prints ONLY on a usable VALIDATED threshold (the
  // caller's validate-first guard) — a null face OMITS the clause rather than
  // print a fabricated one (#1168 honest absence, display variant). The
  // healthy '4-6' face stays byte-identical (clause + leading space).
  const rechargeClause = Number.isFinite(rechargeThreshold)
    ? ` Recharge ${rechargeThreshold}-6: unavailable until a d6 ${rechargeThreshold}+ at the start of ${monsterName}'s next turn.`
    : '';
  return {
    type: 'ability_use',
    characterName: monsterName,
    abilityName: 'Portent',
    description: `${monsterName} uses Portent — rolled ${roll.total} (GM applies ${roll.total} in place of a D20 Test made by ${monsterName} or an ally it can see — replacement is GM-enforced advisory, no d20-replacement consumer). Pool holds ${poolSize} portent roll(s).${rechargeClause}`,
    timestamp: Date.now(),
  };
}

function buildPortentPopupHtml({ monsterName, roll, poolSize }) {
  return `<div class="mc-prerequisite-refusal"><h3>Portent</h3><p>${monsterName} rolls a Portent d20: <strong>${roll.total}</strong> — stored in the portent pool (${poolSize} held). GM applies it in place of the d20 rolled for a D20 Test made by ${monsterName} or an ally it can see (GM-enforced, advisory — no d20-replacement chooser consumer exists). Recharge 4-6 spent.</p></div>`;
}

export function portentGate({ action, monsterName, rechargeMap }) {
  const gate = monsterRechargeGate(action, rechargeMap || {});
  if (gate && !gate.available) {
    return { ok: false, reason: 'recharge', message: `Portent: not recharged — ${monsterName} must roll a d6 ${gate.threshold}+ at the start of its next turn before Portent can roll again.` };
  }
  return { ok: true, threshold: gate ? gate.threshold : null };
}

async function resolveMonsterPortentReaction({ action, monsterName, campaignName, currentRound, getRV, setRV, log, deps }) {
  const rollDice = deps.rollExpression || rollExpression;
  const gate = portentGate({ action, monsterName, rechargeMap: getRV(monsterName, MONSTER_RECHARGE_KEY) });
  if (!gate.ok) {
    await log(campaignName, buildRechargeRefusalLog({ monsterName, actionName: action?.name || 'Portent', rechargeKey: rechargeActionKey(action), threshold: parseRechargeThreshold(action?.recharge) }));
    return { ok: false, message: gate.message, popupHtml: buildRechargeRefusalPopup({ monsterName, actionName: action?.name || 'Portent', threshold: parseRechargeThreshold(action?.recharge) }) };
  }
  // Class A #1184 (S114 — non-zero default-tails census, portent pool round-stamp
  // face): the SOLE producer (readGatedReactionContext `Number(cs?.round ?? 1)`)
  // hands a FINITE round on every healthy face — a non-numeric cs.round is a
  // runtime-store hole (#1174's census trace). The retired `|| 1` tail laundered
  // the corrupt NaN into a pool entry stamped round 1. Validate-first BEFORE the
  // roll — the corrupt face rolls nothing, spends nothing, writes nothing (the
  // lane's own portent_refused transport, the dice-refusal shape below). Round 0
  // is a legitimate face (#1174's berserk round-0 control) — only non-finite
  // refuses; the validated round rides the pool entry verbatim.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0544] Portent — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    const message = 'Portent: the combat round is unreadable — nothing rolled, nothing spent.';
    await log(campaignName, buildPortentRefusalLog({ monsterName, reason: 'round_corrupt', message }));
    return { ok: false, message };
  }
  const roll = rollDice('1d20');
  if (!roll) {
    const message = 'Portent: 1d20 did not resolve — nothing rolled, nothing spent.';
    await log(campaignName, buildPortentRefusalLog({ monsterName, reason: 'dice', message }));
    return { ok: false, message };
  }
  const pool = [...portentPoolOf(getRV(monsterName, PORTENT_POOL_KEY)), { roll: roll.total, round, timestamp: Date.now() }];
  await setRV(monsterName, PORTENT_POOL_KEY, pool, campaignName);
  // Class A #1184 face 8 (S167 — the portent spend-log `|| 4` display guard):
  // the disk Portent row (Cyclops Oracle, monsters.json) authors recharge
  // '4-6' → parseRechargeThreshold → 4, so the retired `|| 4` tail was DEAD on
  // every healthy face; on a corrupt/absent recharge face (no usable gate →
  // gate.threshold null, or a '0-6' row → 0) it silently FABRICATED "Recharge
  // 4-6" in the spend-log. #1168 honest absence, DISPLAY variant: validate-
  // first — no usable threshold → the builder OMITS the Recharge clause rather
  // than print a fabricated one + loud console.error. Display-only: the pool
  // write above is real, and the recharge spend stays honest on its own (the
  // spend leg stamps nothing when the row carries no usable gate). Negative
  // parsed faces pass through byte-identical (out of this family — the tail
  // never fired on them; the Split minHp precedent).
  const rechargeThreshold = Number.isFinite(gate.threshold) && gate.threshold !== 0 ? gate.threshold : null;
  if (rechargeThreshold == null) {
    console.error('[MA-0544] Portent — row carries no usable recharge threshold (absent/non-finite/zero); the spend-log omits the Recharge clause rather than fabricating one (display-only; pool write + recharge spend unchanged):', { monsterName, gateThreshold: gate.threshold, recharge: action?.recharge });
  }
  const entry = buildPortentSpendLog({ monsterName, roll, poolSize: pool.length, rechargeThreshold });
  await log(campaignName, entry);
  await spendMonsterRecharge({ monsterName, action, campaignName, deps: { getRuntimeValue: getRV, setRuntimeValue: setRV, addEntry: log } });
  return { ok: true, message: entry.description, rollTotal: roll.total, pool, popupHtml: buildPortentPopupHtml({ monsterName, roll, poolSize: pool.length }) };
}

// MA-0548: Cyclops Sentry Limited Foresight — event-identity probe (mirrors
// parryIdentityRefusal MA-0341 WITHOUT the hit requirement: RAW clouds the
// attack roll before its result is committed, so `damageApplied:true` is the
// too-late boundary, not `hit:false`). rollType guard keeps non-attack
// events (saves/checks) off the trigger. Returns a refusal token or null.
export function limitedForesightIdentityRefusal(lastAttack, monsterName) {
  if (!lastAttack || lastAttack.targetName !== monsterName) return 'trigger';
  if (lastAttack.rollType && lastAttack.rollType !== 'attack' && lastAttack.rollType !== 'spell-attack') return 'roll';
  if (lastAttack.damageApplied === true) return 'resolved';
  if (lastAttack.limitedForesightResolved === true) return 'reacted';
  if (!lastAttack.attackerName || lastAttack.attackerName === monsterName) return 'attacker';
  return null;
}

const LIMITED_FORESIGHT_REFUSAL_MESSAGES = {
  trigger: (m) => `Limited Foresight: no attack roll has targeted ${m} — ${m} can only cloud a roll made against it.`,
  roll: () => 'Limited Foresight: the last event against the cyclops was not an attack roll — refused.',
  resolved: () => 'Limited Foresight: damage is already applied on that attack — too late to cloud the roll.',
  reacted: () => 'Limited Foresight: already responded to that attack — one foresight per trigger.',
  attacker: () => 'Limited Foresight: no identifiable attacker to cloud — refused.',
  recharge: (m, t) => `Limited Foresight: not recharged — ${m} must roll a d6 ${t ?? 6}+ at the start of its next turn before Limited Foresight can trigger again.`,
  round: () => 'Limited Foresight: Reaction already used this round — refused.',
  round_corrupt: () => 'Limited Foresight: the combat round is unreadable — nothing rolled, nothing spent.',
  target: (m, a) => `Limited Foresight must cloud the creature that attacked ${m} — arm ${a || 'the triggering attacker'} on the card first.`,
};

export function limitedForesightGate({ action, lastAttack, monsterName, rechargeMap, armed, currentRound, usedRound }) {
  const identity = limitedForesightIdentityRefusal(lastAttack, monsterName);
  if (identity) {
    return { ok: false, reason: identity, message: LIMITED_FORESIGHT_REFUSAL_MESSAGES[identity](monsterName, lastAttack?.attackerName) };
  }
  const recharge = monsterRechargeGate(action, rechargeMap || {});
  if (recharge && !recharge.available) {
    return { ok: false, reason: 'recharge', message: LIMITED_FORESIGHT_REFUSAL_MESSAGES.recharge(monsterName, recharge.threshold) };
  }
  // Class A #1174 (S107 — the #1170 S106 round-latch family, Limited Foresight
  // face; canonical census + shape: counterspellGate above / the S107 plan
  // file). Validate-first finiteness leg; finite faces byte-unchanged.
  const round = Number(currentRound);
  if (!Number.isFinite(round)) {
    console.error('[MA-0548] Limited Foresight — corrupt combat round (non-finite currentRound); refusing the press, zero writes (never launder):', { monsterName, currentRound });
    return { ok: false, reason: 'round_corrupt', message: LIMITED_FORESIGHT_REFUSAL_MESSAGES.round_corrupt() };
  }
  if (round > 0 && Number(usedRound) === round) {
    return { ok: false, reason: 'round', message: LIMITED_FORESIGHT_REFUSAL_MESSAGES.round() };
  }
  const attackerName = lastAttack.attackerName;
  if (!armed || armed.name !== attackerName) {
    return { ok: false, reason: 'target', message: LIMITED_FORESIGHT_REFUSAL_MESSAGES.target(monsterName, attackerName) };
  }
  return { ok: true, attackerName, threshold: recharge ? recharge.threshold : 6 };
}

function buildLimitedForesightGrantLogs({ monsterName, attackerName }) {
  const anchorNote = `anchor expiry fires at ${monsterName}'s next turn start — RAW end-of-turn anchor is advisory`;
  return [
    {
      type: 'condition',
      action: 'applied',
      characterName: attackerName,
      condition: 'Attacks Disadv Until Source\'s Next Turn',
      reason: `Limited Foresight (${monsterName}) — Disadvantage on attack rolls; the triggering attack re-resolves with disadvantage once the armed target is the attacker`,
      note: `disadvantage_attack_rolls te on ${attackerName} — dismissed pending popup must be re-clicked to re-roll; ${anchorNote}.`,
      timestamp: Date.now(),
    },
    {
      type: 'condition',
      action: 'applied',
      characterName: monsterName,
      condition: 'Next Attack Advantage',
      reason: `Limited Foresight — Advantage on attack rolls against ${attackerName} until the end of ${monsterName}'s next turn (vexTarget channel, CLA-341)`,
      note: `next_attack_advantage te (vexTarget: ${attackerName}) — consumed by ${monsterName}'s next attack against ${attackerName}; ${anchorNote}.`,
      timestamp: Date.now(),
    },
  ];
}

function buildLimitedForesightPopupHtml({ monsterName, attackerName }) {
  return `<div class="mc-prerequisite-refusal"><h3>Limited Foresight</h3><p>${monsterName} clouds <strong>${attackerName}</strong>'s attack roll — ${attackerName} carries Attacks Disadv Until Source's Next Turn and ${monsterName} gains Advantage on attack rolls against ${attackerName} until the end of its next turn. Dismiss the pending ${attackerName} attack popup WITHOUT Done, then re-click ${attackerName}'s attack chip to re-resolve with disadvantage (parry MA-0341 seam). Seen is GM-enforced (no vision model). Recharge 6 spent.</p></div>`;
}

async function refuseLimitedForesight({ monsterName, action, campaignName, log, gate }) {
  if (gate.reason === 'recharge') {
    await log(campaignName, buildRechargeRefusalLog({ monsterName, actionName: action?.name || 'Limited Foresight', rechargeKey: rechargeActionKey(action), threshold: parseRechargeThreshold(action?.recharge) }));
  } else {
    await log(campaignName, {
      type: 'automation',
      characterName: monsterName,
      automationType: 'limited_foresight_refused',
      name: action?.name || 'Limited Foresight',
      description: `Limited Foresight refused (${gate.reason}): ${gate.message}`,
      timestamp: Date.now(),
    });
  }
  return {
    ok: false,
    message: gate.message,
    popupHtml: gate.reason === 'recharge'
      ? buildRechargeRefusalPopup({ monsterName, actionName: action?.name || 'Limited Foresight', threshold: parseRechargeThreshold(action?.recharge) })
      : `<div class="mc-prerequisite-refusal"><h3>Limited Foresight Refused</h3><p>${gate.message} Nothing spent — Recharge kept.</p></div>`,
  };
}

async function resolveMonsterLimitedForesight({ action, monsterName, campaignName, lastAttack, currentRound, usedRound, latchKey, getRV, setRV, log, deps }) {
  const armed = deps.getTarget ? deps.getTarget() : null;
  const gate = limitedForesightGate({ action, lastAttack, monsterName, rechargeMap: getRV(monsterName, MONSTER_RECHARGE_KEY), armed, currentRound, usedRound });
  if (!gate.ok) return refuseLimitedForesight({ monsterName, action, campaignName, log, gate });
  const attackerName = gate.attackerName;
  // Round latch AWAITED before the grants (CLA-361) — the re-click that
  // re-rolls with disadvantage must not find the Reaction refirable.
  await setRV(monsterName, latchKey, currentRound, campaignName);
  registerTargetEffect(campaignName, attackerName, 'disadvantage_attack_rolls', monsterName, { duration: 'until_start_of_next_turn' });
  registerTargetEffect(campaignName, monsterName, 'next_attack_advantage', monsterName, { vexTarget: attackerName, duration: 'until_start_of_next_turn' });
  // ONE merged clock anchored on the cyclops (§38/§39 — two sequential
  // addExpiration calls race; a single list carries both remove entries).
  addExpiration({
    attackerName: monsterName,
    targetName: attackerName,
    effects: [
      { type: 'remove_target_effect', effectKey: 'disadvantage_attack_rolls', source: monsterName, target: attackerName },
      { type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: monsterName, target: monsterName },
    ],
    campaignName,
    rounds: undefined,
    expireOnCreatureName: monsterName,
  });
  await setRV('campaign', 'lastAttack', {
    ...lastAttack,
    limitedForesightResolved: true,
    foresightBy: monsterName,
    foresightTarget: attackerName,
  }, campaignName);
  for (const entry of buildLimitedForesightGrantLogs({ monsterName, attackerName })) {
    await log(campaignName, entry);
  }
  await spendMonsterRecharge({ monsterName, action, campaignName, deps: { getRuntimeValue: getRV, setRuntimeValue: setRV, addEntry: log } });
  const message = `${monsterName} uses Limited Foresight — ${attackerName}'s attack roll is clouded (Disadvantage) and ${monsterName} gains Advantage on attack rolls against ${attackerName} until the end of its next turn. Seen is GM-enforced (no vision model). Recharge 6 spent.`;
  return { ok: true, message, attackerName, popupHtml: buildLimitedForesightPopupHtml({ monsterName, attackerName }) };
}
