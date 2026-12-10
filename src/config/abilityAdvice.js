/**
 * Ability-score advice table — the ONE source of truth for "which ability
 * does this class want most / least."
 *
 * Consumed by three lanes so they can never disagree:
 *  - the wizard's Ability Scores step (step 9): per-ability Maximize /
 *    Least-useful badges, the recommended-order summary, and race (5e ASI)
 *    / background (2024 +2) interaction notes;
 *  - the 2024 background-increase default seed (WizardStepAbilities +
 *    useWizardBackgroundAbility): the advice note and the seeded +2/+1/+0
 *    distribution rank from the same helper here;
 *  - quickBuildService.buildAbilities: maps each class's priority order onto
 *    QUICK_BUILD_SCORE_LADDER to derive the level-1 base-score array (always
 *    a legal 27-point point-buy permutation).
 *
 * Sources (owner-ruled 2026-12-09):
 *  - 2024: the official "Standard Array by Class" table (2024 Basic Rules /
 *    PHB), with two owner overrides: Cleric keeps Strength second (many
 *    clerics wear heavy armor) and Rogue leads Dexterity then Constitution
 *    (Arcane Trickster may favor Intelligence, but Dex/Con stays fine).
 *  - 5e: the same orderings — core-class priorities agree across both
 *    rulesets, so ONE order per class is kept (no per-ruleset split).
 *
 * This is advisory guidance, not rules enforcement: nothing here blocks or
 * auto-corrects a player's choices.
 */

// Point-buy ladder, highest first: 15+14+13+12+10+8 costs exactly 27 points.
export const QUICK_BUILD_SCORE_LADDER = [15, 14, 13, 12, 10, 8];

// abilityName → best-to-worst priority, plus a one-line why. `priority` is
// always a permutation of the six ability names (pinned by tests).
export const ABILITY_ADVICE = {
  Barbarian: {
    priority: ['Strength', 'Constitution', 'Dexterity', 'Wisdom', 'Intelligence', 'Charisma'],
    reason: 'Strength drives attacks and Rage damage; Constitution buys hit points and unarmored defense; Intelligence rarely matters.',
  },
  Bard: {
    priority: ['Charisma', 'Dexterity', 'Intelligence', 'Constitution', 'Wisdom', 'Strength'],
    reason: 'Charisma powers spells and face skills; Dexterity aids AC and initiative; Strength is least useful.',
  },
  Cleric: {
    priority: ['Wisdom', 'Strength', 'Constitution', 'Charisma', 'Intelligence', 'Dexterity'],
    reason: 'Wisdom powers spells; Strength stays second so many clerics can wear heavy armor; Dexterity is least useful.',
  },
  Druid: {
    priority: ['Wisdom', 'Constitution', 'Intelligence', 'Dexterity', 'Charisma', 'Strength'],
    reason: 'Wisdom powers spells; Constitution buys hit points; Strength is least useful.',
  },
  Fighter: {
    priority: ['Strength', 'Dexterity', 'Constitution', 'Charisma', 'Wisdom', 'Intelligence'],
    reason: 'Strength or Dexterity drives attacks; Constitution buys hit points; Intelligence is least useful.',
  },
  Monk: {
    priority: ['Dexterity', 'Wisdom', 'Constitution', 'Strength', 'Intelligence', 'Charisma'],
    reason: 'Dexterity drives attacks and AC; Wisdom is a key ability; Charisma is least useful.',
  },
  Paladin: {
    priority: ['Strength', 'Charisma', 'Constitution', 'Wisdom', 'Dexterity', 'Intelligence'],
    reason: 'Strength drives attacks; Charisma powers spells and auras; Intelligence is least useful.',
  },
  Ranger: {
    priority: ['Dexterity', 'Wisdom', 'Constitution', 'Strength', 'Charisma', 'Intelligence'],
    reason: 'Dexterity drives attacks and AC; Wisdom powers spells; Intelligence is least useful.',
  },
  Rogue: {
    priority: ['Dexterity', 'Constitution', 'Wisdom', 'Intelligence', 'Charisma', 'Strength'],
    reason: 'Dexterity drives attacks and AC and Constitution buys hit points; Arcane Tricksters may favor Intelligence over Wisdom, but Dex/Con stays fine for it; Strength is least useful.',
  },
  Sorcerer: {
    priority: ['Charisma', 'Constitution', 'Dexterity', 'Wisdom', 'Strength', 'Intelligence'],
    reason: 'Charisma powers spells; Constitution buys hit points; Intelligence is least useful.',
  },
  Warlock: {
    priority: ['Charisma', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Strength'],
    reason: 'Charisma powers pact magic; Dexterity aids AC; Strength is least useful.',
  },
  Wizard: {
    priority: ['Intelligence', 'Wisdom', 'Constitution', 'Dexterity', 'Charisma', 'Strength'],
    reason: 'Intelligence powers spells and DC; Wisdom aids saves and Perception; Strength is least useful.',
  },
};

/** The advice entry for a class, or null when the class is unknown. */
export function getAbilityAdvice(className) {
  return ABILITY_ADVICE[className] || null;
}

/**
 * Display tier for an ability on a class: 'maximize' for the top two picks,
 * 'least-useful' for the bottom pick, null for the middle (shown in the
 * summary's full order instead). Null when the class is unknown.
 */
export function getAbilityTier(className, abilityName) {
  const advice = ABILITY_ADVICE[className];
  if (!advice) return null;
  const rank = advice.priority.indexOf(abilityName);
  if (rank === 0 || rank === 1) return 'maximize';
  if (rank === advice.priority.length - 1) return 'least-useful';
  return null;
}

/**
 * Sort ability names best-to-worst by the class priority (names the class
 * does not rank sort last, keeping their relative order). The single ranking
 * source for both the 2024 background advice note and its seeded default.
 * Returns the input order unchanged when the class is unknown.
 */
export function rankByClassPriority(className, abilityNames) {
  const advice = ABILITY_ADVICE[className];
  if (!advice) return [...abilityNames];
  const rankOf = (name) => {
    const rank = advice.priority.indexOf(name);
    return rank === -1 ? advice.priority.length : rank;
  };
  return [...abilityNames].sort((a, b) => rankOf(a) - rankOf(b));
}

/**
 * Seeded default for the 2024 background Ability Score Increase (3-point
 * pool: "Increase one ability by 2 and another by 1, or increase all three
 * by 1"): +2 on the top-ranked background ability, +1 on the second, +0 on
 * the third — the same ranking the advice note recommends. Unknown class
 * falls back to the flat +1/+1/+1 legal alternative. Fully user-overridable:
 * this is the panel's opening distribution, never an enforced one.
 */
export function defaultBackgroundAssignments(className, abilityNames) {
  const defaults = {};
  if (!ABILITY_ADVICE[className]) {
    abilityNames.forEach(name => { defaults[name] = 1; });
    return defaults;
  }
  const amounts = [2, 1, 0];
  rankByClassPriority(className, abilityNames).forEach((name, index) => {
    defaults[name] = amounts[index] || 0;
  });
  return defaults;
}
