/**
 * Shared utility for calculating character proficiencies.
 * This logic is common across both 5e and 2024 rule sets,
 * with rule-specific differences abstracted via a config object.
 */

/**
 * Calculate the allowed proficiencies and their choices for a character.
 *
 * @param {Object} playerStats - The player's statistics including class and race data
 * @param {boolean} skill - If true, calculate skill proficiencies; if false, calculate non-skill proficiencies
 * @param {Function} getProficiencyChoiceCount - Function that returns the number of proficiency choices allowed by class
 * @param {Object} config - Rule-specific configuration
 * @param {Function} config.raceProficiencies - Function(playerStats) => Array, returns additional proficiencies from race traits/subrace
 * @param {Function} config.backgroundToolProficiencies - Function() => Array, returns tool proficiencies from background
 * @param {Function} config.backgroundToolProficiencyChoices - Function() => Array, returns tool proficiency choices from background (e.g., "Choose one kind of Artisan's Tools")
 * @param {Object} config.bonusSource - Object containing bonus_skill_proficiencies and/or bonus_proficiencies (e.g., class.subclass or class.major)
 * @returns {Array} [proficienciesAllowed, proficiencies] - Allowed count and sorted array of proficiency names
 */
function baseProficiencies(playerStats) {
    return [
        ...new Set([
            ...(playerStats.class.proficiencies || []),
            ...(playerStats.race.starting_proficiencies || [])
        ])
    ];
}

export const getProficiencies = (playerStats, skill = true, getProficiencyChoiceCount, config) => {
    let proficienciesAllowed = 0;

    // Base proficiencies from class and race starting proficiencies
    let proficiencies = baseProficiencies(playerStats);

    // Add rule-specific race proficiencies (e.g., race.traits and race.subrace for 5e, empty for 2024)
    const raceProficiencies = config.raceProficiencies(playerStats);
    proficiencies = [...new Set([...proficiencies, ...raceProficiencies])];

    // Merge proficiency_choices from bonusSource (e.g., subclass/major choices like Battle Master's Student of War)
    if (config.bonusSource?.proficiency_choices) {
        config.bonusSource.proficiency_choices.forEach(pc => {
            if (pc.from && pc.from.length > 0) {
                proficiencies = [...new Set([...proficiencies, ...pc.from])];
            }
        });
    }

    if (skill) {
        // Filter to only skill proficiencies and strip the 'Skill' prefix
        proficiencies = proficiencies
            .filter((proficiency) => proficiency.startsWith('Skill'))
            .map((proficiency) => proficiency.substring(7));

        // Background grants 2 skill proficiencies
        proficienciesAllowed = proficiencies.length + 2;

        // Add bonus skill proficiencies from subclass/major (e.g., Bard/Lore, Cleric/Knowledge)
        if (config.bonusSource && config.bonusSource.bonus_skill_proficiencies) {
            proficienciesAllowed += config.bonusSource.bonus_skill_proficiencies;
        }

        // Add class-based skill proficiency choices
        proficienciesAllowed += getProficiencyChoiceCount(playerStats, true);

        // Merge fixed skill grants from subclass/major bonus_proficiencies
        // (e.g., Warrior of Mercy's Implements of Mercy grants Insight and Medicine)
        if (config.bonusSource?.bonus_proficiencies) {
            const bonusSkills = config.bonusSource.bonus_proficiencies
                .filter((proficiency) => proficiency.startsWith('Skill'))
                .map((proficiency) => proficiency.substring(7));
            proficiencies = [...new Set([...proficiencies, ...bonusSkills])];
        }

        // Merge with already-selected skill proficiencies
        if (playerStats.skillProficiencies) {
            proficiencies = [...new Set([...proficiencies, ...playerStats.skillProficiencies])];
        }
    } else {
        // Filter to only non-skill proficiencies
        proficiencies = proficiencies.filter((proficiency) => !proficiency.startsWith('Skill'));

        // Add background tool proficiencies (2024)
        if (config.backgroundToolProficiencies) {
            const bgTools = config.backgroundToolProficiencies();
            proficiencies = [...new Set([...proficiencies, ...bgTools])];
        }

        // Add background tool proficiency choices (2024) — e.g., "Choose one kind of Artisan's Tools"
        if (config.backgroundToolProficiencyChoices) {
            const bgToolChoices = config.backgroundToolProficiencyChoices();
            bgToolChoices.forEach(choice => {
                if (choice.from && choice.from.length > 0) {
                    proficiencies = [...new Set([...proficiencies, ...choice.from])];
                    proficienciesAllowed += choice.choose || 1;
                }
            });
        }

        // Add bonus proficiencies from subclass/major (e.g., Bard/Valor, Rogue/Assassin)
        // Skill: prefixed entries are fixed skill grants handled in the skill pass
        if (config.bonusSource && config.bonusSource.bonus_proficiencies) {
            const bonusProfs = config.bonusSource.bonus_proficiencies.filter((proficiency) => !proficiency.startsWith('Skill'));
            proficiencies = [...new Set([...proficiencies, ...bonusProfs])];
        }

        // Calculate allowed count from existing proficiencies plus class choices
        proficienciesAllowed = proficiencies.length + getProficiencyChoiceCount(playerStats, false);

        // Merge with already-selected proficiencies
        if (playerStats.proficiencies) {
            proficiencies = [...new Set([...proficiencies, ...playerStats.proficiencies])];
        }
    }

    return [proficienciesAllowed, proficiencies.sort()];
};

/**
 * Count a proficiency-choices entry's choose value into the lane it routes to
 * (skills vs non-skills), keyed on the "Skill: " prefix of from[0]. A missing
 * or empty from contributes 0 — the guarded from[0] read shared by the class,
 * race-options, and subrace lanes.
 * @param {Object} options - { choose, from } entry from class proficiency_choices,
 * race starting_proficiency_options, or a subrace racial_trait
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
 * Calculate the number of proficiency choices allowed by class and race (5e rules).
 * @param {Object} playerStats
 * @param {boolean} skills - If true, count skill choices; if false, count non-skill choices
 * @returns {number}
 */
export function getProficiencyChoiceCount(playerStats, skills = true) {
  let proficiencyChoiceCount = 0;
  (playerStats.class.proficiency_choices || []).forEach(pc => {
    proficiencyChoiceCount += countChoicesForLane(pc, skills);
  });
  proficiencyChoiceCount += countChoicesForLane(playerStats.race.starting_proficiency_options, skills);
  if (playerStats.race.subrace && playerStats.race.subrace.racial_traits) {
    playerStats.race.subrace.racial_traits.forEach(racial_trait => {
      proficiencyChoiceCount += countChoicesForLane(racial_trait.proficiency_choices, skills);
    });
  }
  return proficiencyChoiceCount;
}
