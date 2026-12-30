import { loadSkills } from '../../ui/dataLoader.js';
import { applyMaxHpPassives } from './carryingCapacity.js';
export { getCarryingCapacity } from './carryingCapacity.js';

export async function getAbilities(playerStats) {
    const skills = await loadSkills();
    const computedAbilities = playerStats.abilities.map((ability) => {
        // THEME 2.5 unification (owner ruling 2026-12-21): read the TRUNK
        // proficiency — the single source. rules.js folds magic-item
        // bonuses.proficiency_bonus (Ioun Stone of Mastery +1) into
        // playerStats.proficiency, so the stone raises saves + skills here.
        const proficiency = playerStats.proficiency;
        const newAbility = { ...ability };
        newAbility.totalScore = Math.min(
            ability.baseScore + ability.featIncrease + ability.backgroundIncrease + ability.miscIncrease,
            20
        );
        if ((newAbility.name === 'Strength' || newAbility.name === 'Constitution') && playerStats.class.name === 'Barbarian' && playerStats.level > 19) {
            newAbility.totalScore = Math.min(newAbility.totalScore + 4, 25);
        }
        if (newAbility.name === 'Dexterity' && playerStats.class.name === 'Monk' && playerStats.level > 19) {
            newAbility.totalScore = Math.min(newAbility.totalScore + 4, 25);
        }
        if (newAbility.name === 'Wisdom' && playerStats.class.name === 'Monk' && playerStats.level > 19) {
            newAbility.totalScore = Math.min(newAbility.totalScore + 4, 25);
        }
        newAbility.bonus = Math.floor((newAbility.totalScore - 10) / 2);
        const classSaves = playerStats.class.saving_throw_proficiencies || [];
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
            // skill proficiencies" (2024/classes.json Bard/Rogue Expertise rows) — the
            // double-proficiency bonus applies ONLY where already proficient.
            if (proficient && playerStats.expertise && playerStats.expertise.includes(skill.name)) {
                newSkill.bonus += proficiency; // expert = proficient + doubled proficiency
              }
            return newSkill;
           });

        return newAbility;
       });

    // CLA-265: Divine/Primal Order bonuses must read the COMPUTED Wisdom
    // modifier. The raw stored abilities list carries no `bonus` field
    // (it is only computed above), so reading playerStats.abilities here
    // resolved wisMod to 0 and pinned the bonus at the +1 minimum.
    const thaumaturgeActive = playerStats.class?.divineOrder === 'Thaumaturge' && playerStats.class?.name === 'Cleric';
    const magicianActive = playerStats.class?.primalOrder === 'Magician' && playerStats.class?.name === 'Druid';
    if (!thaumaturgeActive && !magicianActive) {
        return computedAbilities;
    }

    const wisAbility = computedAbilities.find(a => a.name === 'Wisdom');
    if (!wisAbility) {
        console.error('getAbilities: Wisdom ability missing; order bonus falls back to +1 minimum');
    }
    const orderBonus = Math.max(1, wisAbility ? wisAbility.bonus : 0);
    const orderSkillNames = thaumaturgeActive ? ['Arcana', 'Religion'] : ['Arcana', 'Nature'];

    return computedAbilities.map((ability) => ({
        ...ability,
        skills: ability.skills.map((skill) => {
            if (orderSkillNames.includes(skill.name)) {
                return { ...skill, bonus: skill.bonus + orderBonus };
            }
            return skill;
        }),
    }));
}

export function getHitPoints(playerStats) {
    const constitution = playerStats.abilities.find((ability) => ability.name === 'Constitution');
    const hitDieStr = playerStats.class.hit_point_die || playerStats.class.hit_die;
    const hitPointDie = parseInt(String(hitDieStr).replace(/[^0-9]/g, ''), 10);
    // Class A (no-fallback law): the retired `if (isNaN(hitPointDie))
    // { hitPointDie = 8; }` floor was a SILENT value-fabricating default with
    // no adjudication comment — hit dice vary by class (d6-d12+), so there is
    // no rules-true d8; an unparseable/missing die is a CORRUPT row, not a
    // grant. Validate-first: loud console.error + honest NaN (the seed-leg
    // guard in trackedResources.addCoreResources then refuses loudly instead
    // of folding the NaN into a fabricated {0,0} max-HP bucket). The
    // `hit_point_die || hit_die` field-name chain above is UNCHANGED — two
    // names for one concept, both legal class data.
    if (!Number.isFinite(hitPointDie)) {
        console.error('[abilityCalc2024] getHitPoints: refusing to compute max HP — the class hit die is missing or unparseable (class:', playerStats.class?.name, 'raw:', hitDieStr, ')');
        return NaN;
    }
    // fix#352(b): ruleset strictness-parity with the 5e twin — twin bytes
    // abilityCalc.js:42-43 ('abilities?.find' + 'constitution?.bonus || 0').
    // Adjudication: absent CON is a DATA defect, not a game state; the twin's
    // 0-default is adopted so both rulesets answer identically, but silently
    // is not acceptable under the no-fallbacks law — the defect is named LOUD.
    if (!constitution) {
        console.error('getHitPoints: Constitution ability missing from playerStats.abilities — data defect; bonus defaulted to 0 (5e twin parity, abilityCalc.js:43)');
    }
    const conBonus = constitution?.bonus || 0;
    // Class A (no-fallback law) — the LEVEL face, the identical guard to the
    // 5e twin (abilityCalc.js getHitPoints; the family idiom is
    // summonSpiritHandler.js:650 / attackRollBonuses.js:333): a missing/corrupt
    // level made `(hitPointDie/2+1) * (undefined - 1)` NaN, and the seed leg's
    // retired `|| 0` tail folded it into a fabricated {0,0} max-HP bucket.
    // Raw Number.isFinite (no coercion). LEVEL ONLY — hit_die is the hit-die
    // guard's face above. The `constitution?.bonus || 0` below and the
    // CON-missing error above are the PINNED fix#352(b) parity contract.
    if (!Number.isFinite(playerStats.level)) {
        console.error('[abilityCalc2024] getHitPoints: refusing to compute max HP — level is missing or corrupt (class:', playerStats.class?.name, 'raw level:', playerStats.level, ')');
        return NaN;
    }
    let hitPoints = hitPointDie + ((hitPointDie / 2 + 1) * (playerStats.level - 1)) + (conBonus * playerStats.level);

    if (playerStats.race.subrace && playerStats.race.subrace.hit_point_bonus_per_level) {
        hitPoints += playerStats.race.subrace.hit_point_bonus_per_level * playerStats.level;
     }

    if (playerStats.class.major && playerStats.class.major.hit_point_bonus_per_level) {
        hitPoints += playerStats.class.major.hit_point_bonus_per_level * playerStats.level;
     }

    return applyMaxHpPassives(playerStats, hitPoints);
}


