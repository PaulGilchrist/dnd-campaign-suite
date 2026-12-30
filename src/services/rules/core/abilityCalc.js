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
    // Class A (no-fallback law) — the LEVEL face of the corrupt-row family (the
    // landed idiom: summonSpiritHandler.js:650 / attackRollBonuses.js:333; the
    // seed-leg twin is trackedResources.addCoreResources): the UPLOAD lane
    // persisted characters with no level validation (the server guard
    // missingCharacterSections omitted level until the 2026-12-29 boundary extension — pre-fix on-disk rows keep this face reachable), so a missing/corrupt level reached
    // this arithmetic ungated — `(hit_die/2+1) * (undefined - 1)` = NaN, and
    // the seed leg's retired `|| 0` tail folded the NaN into a fabricated {0,0}
    // max-HP bucket. Validate-first: non-finite → loud console.error + honest
    // NaN, so the seed leg refuses loudly instead of fabricating. Raw
    // Number.isFinite (no coercion — a numeric-string level is the corrupt face
    // the family refuses). LEVEL ONLY: hit_die is out of adjudicated scope (the
    // seed-leg guard is its catch-all). The `constitution?.bonus || 0` above
    // is a PINNED intentional contract (fix#352(b) ruleset-parity —
    // abilityCalc2024.js:85-92): never change it, never guard it.
    if (!Number.isFinite(playerStats.level)) {
        console.error('[abilityCalc] getHitPoints: refusing to compute max HP — level is missing or corrupt (class:', playerStats.class?.name, 'raw level:', playerStats.level, ')');
        return NaN;
    }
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


