/**
 * Resistances & Immunities validation service for character creation wizard
 * Provides non-blocking warnings about resistance/immunity selections
 * Supports both 5e and 2024 rulesets
 */

import { fetchClassData, fetchRaceData } from '../ui/dataLoader.js';
import { normalizeDamageResistanceTypes } from './race-rules/damageResistanceTypes.js';

/**
 * Extracts resistances from race traits for 5e
 * Reads from race JSON data instead of hardcoded mappings
 * @param {object} raceData - The race data object
 * @param {string} subraceName - The selected subrace name (optional)
 * @returns {string[]} - Array of resistance types
 */
function extract5eRaceResistances(raceData, subraceName) {
  const resistances = new Set();

  if (!raceData || !raceData.traits) {
    return [];
  }

  // Check base race traits
  raceData.traits.forEach(trait => {
    const desc = trait.description || '';
    const name = trait.name || '';

     // Tiefling: Hellish Resistance - fire damage resistance
    if (name.includes('Hellish Resistance') && desc.includes('resistance to fire damage')) {
      resistances.add('Fire');
    }

    // Dwarf: Dwarven Resilience - poison damage resistance
    if (name.includes('Dwarven Resilience') && desc.includes('resistance against poison damage')) {
      resistances.add('Poison');
    }

    // Dragonborn: Damage Resistance - depends on draconic ancestry
      // Read from subrace data instead of hardcoded mapping
    if (name.includes('Damage Resistance') || name.includes('damage resistance')) {
        // For dragonborn, the resistance type depends on ancestry choice
        // We'll handle this in the subrace check below
      }
    });

  // Check subrace traits
  if (subraceName && raceData.subraces) {
    const subrace = raceData.subraces.find(sr =>
      sr.name === subraceName || sr.index === subraceName.toLowerCase()
    );
    if (subrace && subrace.racial_traits) {
      subrace.racial_traits.forEach(trait => {
        const desc = trait.description || '';
        const name = trait.name || '';

          // Stout Halfling: Stout Resilience - poison damage resistance
        if (name.includes('Stout Resilience') && desc.includes('resistance against poison damage')) {
          resistances.add('Poison');
          }
          
          // Check for damage resistance in subrace traits. Clause capture per the
          // fixpass#55/#57 family idiom (siblings: raceBuffService.add5eTraitResistances
          // and race-rules/2024.js getResistances): ONE "resistance to" prefix can
          // coordinate multiple types — "resistance to acid and cold damage" (5e Water
          // Genasi "Water Walk", verbatim races.json). The old /resistance to (\w+) damage/
          // adjacency required "<word> damage" and matched the coordinated clause ZERO
          // times, dropping BOTH types (fixpass#57).
          const resistMatches = [...desc.matchAll(/(?:resistance|resistant) to ([^.]+)/gi)];
          resistMatches.forEach(match => {
            // 'the' guard: "resistance to the damage type …" names no explicit type
            if (/^the\b/i.test(match[1])) return;
            match[1]
              .split(/\s+and\s+/i)
              .forEach(part => {
                const type = part.replace(/\s+damage$/i, '');
                // This lane's grant shape is Capitalized type names ('Fire', 'Acid') —
                // unlike the raceBuffService sibling's verbatim-case output.
                if (type) {
                  resistances.add(type.charAt(0).toUpperCase() + type.slice(1).toLowerCase());
                }
              });
          });
        });
      }

    // Canonical 5e subrace grant: the structured damage_resistance field (owner
    // ruling 2026-12-18 — the recorded resistance MUST be granted). Sibling
    // lanes read the same field: race-rules/5e.js getResistances and
    // raceBuffService.applySubraceBuffs. This is the Earth Genasi face — its
    // types (Bludgeoning/Piercing/Slashing) live ONLY here, no resistance prose
    // in its racial_traits (backlog fixpass#58). Set-dedup merges with any
    // prose-granted types (Water/Fire/Air Genasi carry both faces on disk).
    // The old Dragonborn subrace-description prose special case is REMOVED:
    // dead on disk (no Dragonborn subrace description carries resistance
    // prose — the ancestry type lives in this structured field).
    if (subrace && subrace.damage_resistance) {
      normalizeDamageResistanceTypes(
        subrace.damage_resistance,
        `${subrace.name || 'unknown'} subrace`
      ).forEach(type => resistances.add(type));
    }
  }

  return Array.from(resistances);
}

// Subrace resistances for 2024: the structured damage_resistance field
// (owner ruling 2026-12-19 Q9 — EXTEND BOTH, uniformity). The old
// addResistanceMatch prose tokenizer + the Dragonborn subrace-DESCRIPTION
// special case are REMOVED: dead on disk — no 2024 subrace row carries
// resistance prose in traits or description; the recorded type lives ONLY in
// this structured field (the three Tiefling legacies Poison/Necrotic/Fire,
// the ten Dragonborn ancestries). Sibling lanes read the SAME field with the
// SAME normalizer: raceBuffService.addDamageResistance (wizard-buff lane,
// both rulesets) + race-rules/2024.js getResistances (character-sheet lane).
function extract2024SubraceResistances(raceData, subraceName) {
  const resistances = new Set();
  if (!subraceName || !raceData.subraces) {
    return resistances;
  }
  const subrace = raceData.subraces.find(sr => sr.name === subraceName);
  if (!subrace) {
    return resistances;
  }
  if (subrace.damage_resistance) {
    normalizeDamageResistanceTypes(
      subrace.damage_resistance,
      `${subrace.name || 'unknown'} subrace`
    ).forEach(type => resistances.add(type));
  }
  return resistances;
}

/**
 * Extracts resistances from race data for 2024
 * Reads the structured damage_resistance field at race + subrace level
 * (owner ruling 2026-12-19 Q9 — one consistent structured-field read, both
 * rulesets), via normalizeDamageResistanceTypes like every sibling lane.
 * @param {object} raceData - The race data object
 * @param {string} subraceName - The selected subrace name (optional)
 * @returns {string[]} - Array of resistance types
 */
function extract2024RaceResistances(raceData, subraceName) {
  const resistances = new Set();

  if (!raceData || !raceData.traits) {
    return [];
  }

  // Structured race-level damage_resistance (owner ruling 2026-12-19 Q9):
  // the 2024 Dwarf records "Poison" HERE. The old Dwarven Resilience prose
  // special case is REMOVED — redundant dual reader; the structured field is
  // the canonical Dwarf grant now.
  if (raceData.damage_resistance) {
    normalizeDamageResistanceTypes(
      raceData.damage_resistance,
      `${raceData.name || 'unknown'} race`
    ).forEach(type => resistances.add(type));
  }

  // Check base race traits
  raceData.traits.forEach(trait => {
    const desc = trait.description || '';
    const name = trait.name || '';

    // Aasimar: Celestial Resistance - Necrotic and Radiant. The ONE 2024
    // resistance face with NO structured field on disk (trait prose is the
    // only record), so this name-gated read stays as its sole reader.
    if (name.includes('Celestial Resistance') && desc.includes('Resistance to Necrotic')) {
      resistances.add('Necrotic');
      resistances.add('Radiant');
    }
  });

  // Subrace-specific resistances (structured damage_resistance field —
  // Tiefling legacies, Dragonborn ancestries)
  extract2024SubraceResistances(raceData, subraceName).forEach(r => resistances.add(r));

  return Array.from(resistances);
}

/**
 * Extracts immunities from class features
 * @param {object} classData - The class data object
 * @param {string} version - '5e' or '2024'
 * @param {number} level - Character level
 * @returns {string[]} - Array of immunity types
 */
function extractClassImmunities(classData, version, level) {
  const immunities = new Set();

  if (!classData || !classData.class_levels) {
    return [];
  }

  classData.class_levels.forEach(levelData => {
    if (levelData.level > level) {
      return;
    }

    const features = levelData.features || [];
    features.forEach(feature => {
      const desc = Array.isArray(feature.description) ? feature.description.join(' ') : (feature.description || '');
      const name = feature.name || '';

       // 2024 Barbarian Path of the Berserker: Mindless Rage gives Immunity to Charmed and Frightened
      if (name.includes('Mindless Rage') && desc.includes('Immunity to')) {
          // These are condition immunities, not damage immunities
          // We don't track condition immunities in the resistances step
        }

      // Check for damage immunities in feature descriptions
      if (desc.match(/Immunity to (\w+)/gi)) {
        const matches = desc.match(/Immunity to (\w+)/gi);
        matches.forEach(match => {
          const immunityType = match.replace(/Immunity to /i, '');
          // Only add if it's a valid damage type
          const validTypes = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning',
            'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'];
          if (validTypes.includes(immunityType)) {
            immunities.add(immunityType);
      }
          });
        }
      });
    });

    // Check subclass features for 2024
  if (version === '2024' && classData.majors) {
    classData.majors.forEach(major => {
      const features = major.features || [];
      features.forEach(feature => {
        if (feature.level > level) {
          return;
        }
        const desc = feature.description || '';
        if (desc.match(/Immunity to (\w+)/gi)) {
          const matches = desc.match(/Immunity to (\w+)/gi);
          matches.forEach(match => {
            const immunityType = match.replace(/Immunity to /i, '');
            const validTypes = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning',
              'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'];
            if (validTypes.includes(immunityType)) {
              immunities.add(immunityType);
        }
            });
          }
        });
      });
  }

  // 5e subclass features
  if (version === '5e' && classData.subclasses) {
    classData.subclasses.forEach(subclass => {
      const classLevels = subclass.class_levels || [];
      classLevels.forEach(levelData => {
        if (levelData.level > level) {
          return;
        }
        const features = levelData.features || [];
         features.forEach(feature => {
           const desc = feature.description || '';
           if (desc.match(/Immunity to (\w+)/gi)) {
            const matches = desc.match(/Immunity to (\w+)/gi);
            matches.forEach(match => {
              const immunityType = match.replace(/Immunity to /i, '');
              const validTypes = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning',
                'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'];
              if (validTypes.includes(immunityType)) {
                immunities.add(immunityType);
          }
              });
            }
          });
        });
      });
  }

  return Array.from(immunities);
}

async function collectLimits2024(raceName, subraceName, className, level) {
  let resistances = [];
  let immunities = [];

  // 2024 rules: Check race traits for resistances
  if (raceName) {
    const raceData = await fetchRaceData(raceName, '2024');
    resistances = extract2024RaceResistances(raceData, subraceName);
  }

  // Check class features for immunities
  if (className) {
    const classData = await fetchClassData(className, '2024');
    immunities = extractClassImmunities(classData, '2024', level);
  }

  return { resistances, immunities };
}

async function collectLimits5e(raceName, subraceName, className, level) {
  let resistances = [];
  let immunities = [];

  // 5e rules: Check race traits for resistances
  if (raceName) {
    const raceData = await fetchRaceData(raceName, '5e');
    resistances = extract5eRaceResistances(raceData, subraceName);
    // The old Dragonborn subrace-description prose special case lived here —
    // REMOVED as dead on disk (no Dragonborn subrace description carries
    // resistance prose; the recorded ancestry type lives in the structured
    // damage_resistance field, which extract5eRaceResistances now reads).
  }

  // Check class features for immunities (rare in 5e base rules)
  if (className) {
    const classData = await fetchClassData(className, '5e');
    immunities = extractClassImmunities(classData, '5e', level);
  }

  return { resistances, immunities };
}

/**
 * Gets the allowed resistances and immunities based on ruleset, class, race, and background
 * @param {object} formData - The character form data
 * @returns {Promise<object>} - { resistances: string[], immunities: string[], details: string }
 */
export async function getResistanceLimits(formData) {
  const ruleset = formData.rules || '5e';
  const className = formData.class?.name || '';
  const raceName = formData.race?.name || '';
  // Canonical shape (WizardStepRace/WizardStepSubrace + disk): subrace is always
  // { name: string } — '' right after a race switch. Reading the raw object as a
  // fallback crashed extract5eRaceResistances on `.toLowerCase()` mid-switch.
  const subraceName = formData.race?.subrace?.name || '';
  const level = formData.level || 1;

  const limits = ruleset === '2024'
    ? await collectLimits2024(raceName, subraceName, className, level)
    : await collectLimits5e(raceName, subraceName, className, level);

  return {
    resistances: limits.resistances,
    immunities: limits.immunities,
    details: ruleset === '2024'
       ? `In 2024 rules, resistances and immunities come from your race (${raceName}) and class (${className}) features`
       : `In 5e rules, resistances come from your race (${raceName}) and class (${className}) features`
    };
}

/**
 * Determines which resistances and immunities are pre-selected (automatically granted)
 * @param {object} formData - The character form data
 * @returns {Promise<object>} - { resistances: string[], immunities: string[] }
 */
export async function getPreSelectedResistances(formData) {
  const limits = await getResistanceLimits(formData);
  return {
    resistances: limits.resistances,
    immunities: limits.immunities
  };
}

/**
 * Validates resistance and immunity selections and returns warnings
 * @param {object} formData - The character form data
 * @returns {Promise<object>} - Array of warning objects { message: string, type: 'warning'|'info' }
 */
function pushUngrantedWarning(warnings, selected, granted, plural) {
  const ungranted = selected.filter(item => !granted.includes(item));
  if (ungranted.length > 0) {
    warnings.push({
      message: `These ${plural} are not granted by your race, class, or background: ${ungranted.join(', ')}. Verify with your DM.`,
      type: 'warning'
      });
    }
}

function pushDuplicateWarning(warnings, selected, plural, singular) {
  if (new Set(selected).size < selected.length) {
    warnings.push({
      message: `Some ${plural} are selected multiple times. Each ${singular} should only be selected once.`,
      type: 'warning'
      });
    }
}

function pushUnselectedGrantWarning(warnings, selected, granted, plural) {
  const unselected = granted.filter(item => !selected.includes(item));
  if (unselected.length > 0) {
    warnings.push({
      message: `Your race/class grants these ${plural} that are not selected: ${unselected.join(', ')}. You may want to select them.`,
      type: 'info'
      });
    }
}

export async function validateResistances(formData) {
  const warnings = [];
  const selectedResistances = formData.resistances || [];
  const selectedImmunities = formData.immunities || [];
  const ruleset = formData.rules || '5e';

  // Get the allowed resistances and immunities
  const limits = await getResistanceLimits(formData);

  pushUngrantedWarning(warnings, selectedResistances, limits.resistances, 'resistances');
  pushUngrantedWarning(warnings, selectedImmunities, limits.immunities, 'immunities');
  pushDuplicateWarning(warnings, selectedResistances, 'resistances', 'resistance');
  pushDuplicateWarning(warnings, selectedImmunities, 'immunities', 'immunity');

  // Info message if character has no resistances or immunities
  if (selectedResistances.length === 0 && selectedImmunities.length === 0) {
    warnings.push({
      message: `Your ${ruleset === '2024' ? '2024' : '5e'} ${formData.race?.name || 'race'} ${formData.class?.name || 'class'} does not grant any resistances or immunities at level ${formData.level || 1}.`,
      type: 'info'
      });
    }

  pushUnselectedGrantWarning(warnings, selectedResistances, limits.resistances, 'resistances');
  pushUnselectedGrantWarning(warnings, selectedImmunities, limits.immunities, 'immunities');

  return warnings;
}