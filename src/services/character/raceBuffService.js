/**
 * Race Buff Service
 * Computes race-granted stat buffs for both 5e and 2024 rulesets.
 * Used to apply racial bonuses during character creation (wizard).
 */

import { normalizeDamageResistanceTypes } from './race-rules/damageResistanceTypes.js';

const FULL_NAMES = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

function expandAbilityName(name) {
  return FULL_NAMES[name.toLowerCase()] || name;
}

/**
 * Compute race buffs from a selected race + subrace
 * @param {object} race - Race data from JSON
 * @param {object} playerData - Character data (has race.name, race.subrace etc)
 * @param {string} ruleset - '5e' or '2024'
 * @returns {object} - Structured buff result
 */
export function computeRaceBuffs(race, playerData, ruleset = '5e') {
  const result = {
    abilityScoreIncreases: [],
    proficiencies: [],
    languages: [],
    resistances: [],
    traits: [],
    speed: null,
    hitPointBonusPerLevel: 0,
    feats: [],
  };

  if (!race) return result;

  addDamageResistance(result, race, `${race.name || 'unknown'} race`);

  if (ruleset === '5e') {
    const abilityBonuses = race.ability_bonuses || [];
    abilityBonuses.forEach(ab => {
      const abilityName = ab.name || ab.ability_score;
      if (!abilityName) return;
      result.abilityScoreIncreases.push({
        name: expandAbilityName(abilityName),
        amount: ab.bonus || 1,
      });
    });
  }

  const startingProfs = race.starting_proficiencies || [];
  startingProfs.forEach(prof => {
    result.proficiencies.push({ name: prof });
  });

  const raceLanguages = race.languages || [];
  raceLanguages.forEach(lang => {
    result.languages.push(lang);
  });

  const traits = race.traits || [];
  traits.forEach(trait => {
    applyTraitBuffs(trait, result, ruleset);
  });

  const subrace = resolveSubrace(race, playerData);
  if (subrace) {
    applySubraceBuffs(subrace, result, ruleset);
  }

  return result;
}

function resolveSubrace(race, playerData) {
  const subraceName = playerData?.race?.subrace?.name;
  if (!race.subraces) return null;
  return race.subraces.find(sr => sr.name === subraceName) || null;
}

// ONE consistent structured-field read (owner ruling 2026-12-19 Q9 — EXTEND
// BOTH, uniformity): the damage_resistance field is read the SAME way for
// both rulesets at both levels (race here + subrace in applySubraceBuffs),
// through normalizeDamageResistanceTypes — the canonical normalizer the
// sibling lanes use (race-rules/5e.js + race-rules/2024.js getResistances,
// resistancesValidation extractors). The 5e race-level fields (Dwarf "Poison"
// · Tiefling "Fire", verbatim races.json) become read here; the old 2024-only
// gate + raw push is retired, and the 5e-only subrace block that used to live
// in applySubraceBuffs is subsumed by this one reader.
function addDamageResistance(result, source, context) {
  if (!source.damage_resistance) return;
  normalizeDamageResistanceTypes(source.damage_resistance, context).forEach(type => {
    if (!result.resistances.includes(type)) {
      result.resistances.push(type);
    }
  });
}

function applyTraitBuffs(trait, result, ruleset) {
  result.traits.push({ name: trait.name, description: trait.description });

  if (ruleset === '5e') {
    add5eTraitProficiencies(trait, result);
  }

  addTraitSpeed(trait, result);

  if (ruleset === '2024') {
    addSkillProficiencies2024(trait, result);
    addChoiceOptions2024(trait, result);
  }

  if (ruleset === '5e') {
    add5eTraitResistances(trait, result);
  }
}

function applySubraceBuffs(subrace, result, ruleset) {
  // The structured damage_resistance field is the canonical subrace grant
  // lane — owner ruling 2026-12-18 (the recorded resistance MUST be granted),
  // extended by owner ruling 2026-12-19 Q9 to ONE consistent read for both
  // rulesets (see addDamageResistance). The sibling character-sheet lanes
  // (race-rules/5e.js + race-rules/2024.js getResistances) read the SAME
  // field. This carries the recorded resistance into the wizard for every
  // subrace that has one: Genasi (Earth ['Bludgeoning','Piercing','Slashing'],
  // Water ['Acid','Cold'], Fire, Air) and the Dragonborn ancestry types.
  // Subrace racial_traits prose is pushed raw below and never reaches
  // add5eTraitResistances, so the field is the only subrace grant face here.
  addDamageResistance(result, subrace, `${subrace.name || 'unknown'} subrace`);

  if (ruleset === '5e' && subrace.ability_bonuses) {
    subrace.ability_bonuses.forEach(ab => {
      const abilityName = ab.name || ab.ability_score;
      if (!abilityName) return;
      const expandedName = expandAbilityName(abilityName);
      const existing = result.abilityScoreIncreases.find(
        inc => inc.name === expandedName
      );
      if (existing) {
        existing.amount += ab.bonus || 1;
      } else {
        result.abilityScoreIncreases.push({
          name: expandedName,
          amount: ab.bonus || 1,
        });
      }
    });
  }

  if (subrace.starting_proficiencies) {
    subrace.starting_proficiencies.forEach(prof => {
      result.proficiencies.push({ name: prof });
    });
  }

  if (subrace.languages) {
    subrace.languages.forEach(lang => {
      if (!result.languages.includes(lang)) {
        result.languages.push(lang);
      }
    });
  }

  if (subrace.hit_point_bonus_per_level) {
    result.hitPointBonusPerLevel += subrace.hit_point_bonus_per_level;
  }

  if (subrace.racial_traits) {
    subrace.racial_traits.forEach(trait => {
      result.traits.push({ name: trait.name, description: trait.description });
      if (trait.proficiencies) {
        trait.proficiencies.forEach(prof => {
          result.proficiencies.push({ name: prof });
        });
      }
    });
  }
}

function add5eTraitProficiencies(trait, result) {
  if (trait.proficiencies) {
    trait.proficiencies.forEach(prof => {
      result.proficiencies.push({ name: prof });
    });
  }
  // Canonical trait-level choice shape on disk (public/data/races.json): ONE
  // {choose, from} object — the same face addChoiceOptions2024 reads and the
  // skillValidation/proficiencyUtils consumers expect. (bug-racebuff-single-
  // object-proficiency-choices-throws: this lane used to .forEach an array
  // shape no 5e row ever carried — Dwarf Tool Proficiency and Half-Elf Skill
  // Versatility threw unhandled TypeErrors through computeRaceBuffs.)
  const pc = trait.proficiency_choices;
  if (pc && pc.from && pc.from.length > 0) {
    result.proficiencies.push({
      name: `${pc.choose} from: ${pc.from.join(', ')}`,
      isChoice: true,
      choose: pc.choose,
      from: pc.from,
    });
  }
}

function addTraitSpeed(trait, result) {
  if (!(trait.trait_type === 'speed' || (trait.name && trait.name.toLowerCase().includes('speed')))) {
    return;
  }
  const speedMatch = trait.description ? trait.description.match(/(\d+)\s*feet?/i) : null;
  if (speedMatch) {
    result.speed = parseInt(speedMatch[1], 10);
  }
}

function addSkillProficiencies2024(trait, result) {
  // Structured proficiency_choices is the canonical shape and owns the skill
  // semantics via addChoiceOptions2024 (isChoice option rows). Prose parsing
  // below is the fallback for prose-only rows and must never double-grant on
  // top of a choices row (Elf "Keen Senses" is choose-1-of-3, not 3 fixed).
  if (trait.proficiency_choices) return;
  if (!trait.description) return;
  // The capture class includes commas so serial-comma lists ("Insight,
  // Perception, or Survival") cross every separator; the splitter below
  // normalizes and/or/commas. (bug-list serial-comma item: the class used to
  // exclude commas, so a list could never match past its first separator.)
  const skillMatch = trait.description.match(/proficiency in the ([A-Z][a-z]+(?:,|[,\s]and[,\s]|[,\s]or[,\s]|,?)[A-Za-z\s,]+?)\s*skill/i);
  if (!skillMatch) return;
  const skillsStr = skillMatch[1]
    .replace(/\s+and\s+/g, ',')
    .replace(/\s+or\s+/g, ',')
    .replace(/,\s*,/g, ',')
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0);
  skillsStr.forEach(sName => {
    result.proficiencies.push({ name: `Skill: ${sName}` });
  });
}

function addChoiceOptions2024(trait, result) {
  const pc = trait.proficiency_choices;
  if (!pc || !pc.from || pc.from.length === 0) return;
  pc.from.forEach(prof => {
    result.proficiencies.push({ name: prof, isChoice: true, choose: pc.choose });
  });
  if (trait.name === 'Versatile') {
    result.feats = result.feats || [];
    pc.from.forEach(featName => {
      result.feats.push({ name: featName, isChoice: true, choose: pc.choose });
    });
  }
}

function add5eTraitResistances(trait, result) {
  if (!trait.description) return;
  // Capture the whole clause up to the sentence end: one prefix can coordinate
  // multiple types ("resistance to acid and cold damage" — 5e Water Genasi
  // "Water Walk", verbatim races.json). A single-token capture silently drops
  // every type after the first "and" (fixpass#55 clause-capture idiom — the 2024
  // race-rules sibling reads the structured damage_resistance field, not prose).
  const resistMatches = [...trait.description.matchAll(/(?:resistance|resistant) to ([^.]+)/gi)];
  resistMatches.forEach(match => {
    // 'the' guard: Dragonborn "resistance to the damage type associated with
    // your draconic ancestry" names no explicit type — the old \w+ capture
    // granted the literal "the" (the ancestry choice owns the real type via
    // the structured damage_resistance field).
    if (/^the\b/i.test(match[1])) return;
    match[1]
      .split(/\s+and\s+/i)
      .forEach(part => {
        const type = part.replace(/\s+damage$/i, '');
        if (type) result.resistances.push(type);
      });
  });
}
