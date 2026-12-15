/**
 * Skill validation service for character creation wizard
 * Provides non-blocking warnings about skill proficiency selections
 * Supports both 5e and 2024 rulesets
 */

export { getSkillLimits } from './limits.js';
export { getPreSelectedSkills } from './pre-selected.js';
export { getExpertiseLimits } from './expertise.js';
export { validateSkills } from './validation.js';
export { getSkillInfo } from './validation.js';
