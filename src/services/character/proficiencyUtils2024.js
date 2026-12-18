export { getProficiencies } from './proficiencyUtils.js';

/**
 * Count a proficiency-options entry's choose value into the lane it routes to
 * (skills vs non-skills), keyed on the "Skill: " prefix of from[0]. A missing
 * or empty from contributes 0 — the guarded from[0] read shared by the
 * starting_proficiency_options, traits, and major lanes.
 * @param {Object} options - { choose, from } entry from race options, a race trait, or a major
 * @param {boolean} skills
 * @returns {number}
 */
function countChoicesForLane(options, skills) {
  if (!options || !options.from || options.from.length === 0) {
    return 0;
  }
  const isSkillChoice = options.from[0].startsWith('Skill: ');
  if ((skills && isSkillChoice) || (!skills && !isSkillChoice)) {
    return options.choose;
  }
  return 0;
}

/**
 * Calculate the number of proficiency choices allowed by class and race (2024 rules).
 * @param {Object} playerStats
 * @param {boolean} skills
 * @returns {number}
 */
export function getProficiencyChoiceCount(playerStats, skills = true) {
  let proficiencyChoiceCount = 0;
  if (skills && playerStats.class.skill_proficiency_choices) {
    // Disk grammar (2024/classes.json census): "Choose N …" (Druid) and
    // "Choose any N …" (Barbarian, Bard — count-only, choices resolved in chapter 1).
    const phrase = playerStats.class.skill_proficiency_choices;
    const match = phrase.match(/Choose(?: any)?\s+(\d+)/i);
    if (match) {
      proficiencyChoiceCount = parseInt(match[1], 10);
    } else {
      console.error(`Unrecognized skill_proficiency_choices prose, counted as 0: ${JSON.stringify(phrase)}`);
    }
   }

  // Race starting proficiency options (synthetic on 2024 — guarded like traits/major)
  proficiencyChoiceCount += countChoicesForLane(playerStats.race.starting_proficiency_options, skills);

  // Count proficiency choices from race traits (e.g., Human's Skillful)
  if (playerStats.race?.traits) {
    playerStats.race.traits.forEach(trait => {
      proficiencyChoiceCount += countChoicesForLane(trait.proficiency_choices, skills);
    });
  }

  // Count proficiency choices from subclass/major (e.g., Battle Master's Student of War)
  if (playerStats.class.major?.proficiency_choices) {
    playerStats.class.major.proficiency_choices.forEach(pc => {
      proficiencyChoiceCount += countChoicesForLane(pc, skills);
    });
  }

  return proficiencyChoiceCount;
}
