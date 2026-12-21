import { rules5e as raceRules } from '../../character/race-rules/index.js';
import { loadSkills } from '../../ui/dataLoader.js';
import { applyMaxHpPassives } from './carryingCapacity.js';
export { getCarryingCapacity } from './carryingCapacity.js';

export async function getAbilities(playerStats) {
    const skills = await loadSkills();
    return playerStats.abilities.map((ability) => {
        // THEME 2.5 unification (owner ruling 2026-12-21): read the TRUNK
        // proficiency — the single source. rules.js folds magic-item
        // bonuses.proficiency_bonus (Ioun Stone of Mastery +1) into
        // playerStats.proficiency, so the stone raises saves + skills here.
        const proficiency = playerStats.proficiency;
        const newAbility = { ...ability };
        newAbility.totalScore = Math.min(
            ability.baseScore + ability.featIncrease + ability.backgroundIncrease + ability.miscIncrease + raceRules.getRacialBonus(playerStats, ability.name),
            20
        );
        if((newAbility.name === 'Strength' || newAbility.name === 'Constitution') && playerStats.class.name === 'Barbarian' && playerStats.level > 19) {
            newAbility.totalScore += 4; // Primal Champion
         }
        newAbility.bonus = Math.floor((newAbility.totalScore - 10) / 2);
        const classSaves = playerStats.class.saving_throws || [];
        const featureSaves = playerStats.saveProficiencies || [];
        const allSaveProfs = [...new Set([...classSaves, ...featureSaves])];
        newAbility.proficient = allSaveProfs.includes(newAbility.name);
        newAbility.save = newAbility.proficient ? newAbility.bonus + proficiency : newAbility.bonus;
        newAbility.skills = skills.filter(skill => skill.ability === newAbility.name);
        newAbility.skills = newAbility.skills.map((skill) => {
            const proficient = playerStats.skillProficiencies.includes(skill.name);
            const newSkill = { ...skill };
            newSkill.bonus = proficient ? newAbility.bonus + proficiency : newAbility.bonus;
            // RAW law (both editions): expertise is granted only "in two of your
            // skill proficiencies" (classes.json Bard/Rogue Expertise rows) — the
            // double-proficiency bonus applies ONLY where already proficient.
            if (proficient && playerStats.expertise && playerStats.expertise.includes(skill.name)) {
                newSkill.bonus += proficiency; // expert = proficient + doubled proficiency
             }
            return newSkill;
         });
        return newAbility;
     });
}

export function getHitPoints(playerStats) {
    const constitution = playerStats.abilities?.find((ability) => ability.name === 'Constitution');
    const conBonus = constitution?.bonus || 0;
    let hitPoints = playerStats.class.hit_die + ((playerStats.class.hit_die / 2 + 1) * (playerStats.level - 1)) + (conBonus * playerStats.level);

     // Check for racial hit point bonus (e.g., Hill Dwarf Dwarven Toughness)
    if(playerStats.race?.subrace?.hit_point_bonus_per_level) {
        hitPoints += playerStats.race.subrace.hit_point_bonus_per_level * playerStats.level;
     }

      // Check for subclass hit point bonus (e.g., Draconic Sorcerer Draconic Resilience)
    if(playerStats.class.subclass?.hit_point_bonus_per_level) {
        hitPoints += playerStats.class.subclass.hit_point_bonus_per_level * playerStats.level;
     }

    return applyMaxHpPassives(playerStats, hitPoints);
}


