import { cloneDeep, merge } from 'lodash';
import utils from '../../ui/utils.js'
import { getCategories } from '../featureCategories.js'
import { mergeCategorizedFeatures, categorizeFeatures } from '../featureCategorizationUtils.js'
import { computePassiveSkills } from '../../shared/computePassiveSkills.js'
import { deduplicateAndSort } from '../../shared/deduplicateAndSort.js'
import { normalizeDamageResistanceTypes } from './damageResistanceTypes.js'

const featureCategories = getCategories('5e');

const raceRules = {
    getImmunities: (playerSummary) => {
           // Dependencies: None
        let immunities = [];
        if(playerSummary.race.name === "Elf") {
            immunities.push("Magical Sleep"); // Fey Ancestry
           }
        if(playerSummary.class.name === "Monk" && playerSummary.level > 9) {
            immunities.push("Disease"); // Purity of Body
            immunities.push("Poison"); // Purity of Body
           }
        if(playerSummary.class.name === "Paladin" && playerSummary.level > 2) {
            immunities.push("Disease"); // Divine Health
           }
         if(playerSummary.immunities) {
             immunities = deduplicateAndSort([...immunities, ...playerSummary.immunities]);
            }
        return immunities.sort();
        },
    getRace: (allRaces, playerSummary) => {
        const foundRace = allRaces.find((race) => race.name === playerSummary.race.name);
        if (!foundRace) {
            return undefined;
         }
        const race = merge(cloneDeep(foundRace), cloneDeep(playerSummary.race));
        if (race.ability_bonuses) {
        race.ability_bonuses = race.ability_bonuses.map((ability_bonus) => {
            ability_bonus.ability_score = utils.getAbilityLongName(ability_bonus.ability_score);
            return ability_bonus;
           });
              }
        const subrace = playerSummary.race.subrace
                        ? race.subraces?.find((subrace) => subrace.name === playerSummary.race.subrace.name)
                        : null;
        if (subrace) {
            race.subrace = merge(cloneDeep(subrace), cloneDeep(playerSummary.subrace));
           } else {
            race.subrace = null;
           }
        delete race.subraces; // We don't need these anymore
        if (race.subrace && race.subrace.ability_bonuses) {
                    race.subrace.ability_bonuses = race.subrace.ability_bonuses.map((ability_bonus) => {
            ability_bonus.ability_score = utils.getAbilityLongName(ability_bonus.ability_score);
                        return ability_bonus;
                        });
                    }
        return race;
        },
        getRacialBonus: (playerStats, abilityName) => {
             // Dependencies: Race
        let racialBonus = 0;
        if (playerStats.race.ability_bonuses) {
            let ability_bonus = playerStats.race.ability_bonuses.find((ability_bonus) => ability_bonus.ability_score == abilityName);
            if (ability_bonus) {
                racialBonus += ability_bonus.bonus;
                  }
              }
                if (playerStats.race.subrace && playerStats.race.subrace.ability_bonuses) {
                    let subrace_ability_bonus = playerStats.race.subrace.ability_bonuses.find((ab) => ab.ability_score == abilityName);
                    if (subrace_ability_bonus) {
                        racialBonus += subrace_ability_bonus.bonus;
                     }
                       }
        return racialBonus;
        },
    getResistances: (playerSummary) => {
            // Dependencies: None
        let resistances = [];
        // Structured damage_resistance reads — ONE canonical reader shape
        // (owner ruling 2026-12-19 BATCH 4): race + subrace level, both through
        // normalizeDamageResistanceTypes, matching raceBuffService.addDamageResistance
        // and the 2024 lanes. The Dwarf/Tiefling race-NAME hardcodes are retired:
        // the disk rows carry the fields (Dwarf "Poison", Tiefling "Fire" —
        // public/data/races.json), so the granted values are unchanged and only
        // the read mechanism converged. Race- and subrace-level reads are
        // independent (the old else-if chain let a race name shadow a subrace
        // field — no disk race carries both faces, so no value moves).
        if(playerSummary.race.damage_resistance) {
            resistances.push(...normalizeDamageResistanceTypes(
                playerSummary.race.damage_resistance,
                `${playerSummary.race.name || 'unknown'} race`));
        }
        if(playerSummary.race.subrace && playerSummary.race.subrace.damage_resistance) {
            resistances.push(...normalizeDamageResistanceTypes(
                playerSummary.race.subrace.damage_resistance,
                `${playerSummary.race.subrace.name || playerSummary.race.name} subrace`));
        }
        // Condition-resistance constants: the Elf/Halfling disk rows carry NO
        // structured damage_resistance face, so these name checks are the only
        // carriers — a separate concept, not a fallback alongside the field read.
        if(playerSummary.race.name === "Elf") {
            resistances.push("Charm"); // Fey Ancestry
         } else if(playerSummary.race.name === "Halfling") {
            resistances.push("Frightened"); // Brave
            if(playerSummary.race.subrace && playerSummary.race.subrace.name === "Stout Halfling") {
                resistances.push("Poison"); // Stout Resilience
           }
        }
         if(playerSummary.resistances) {
             resistances = deduplicateAndSort([...resistances, ...playerSummary.resistances]);
            }
        return resistances.sort();
        },
    getSenses: (playerStats) => {
            // Dependencies: Race, Class
         const passiveSenses = computePassiveSkills(playerStats);
         const darkvisionInSenses = passiveSenses.some((sense) => sense.name === 'Darkvision');
         const darkvisionRace = playerStats.race.traits.some((trait) => trait.name === 'Darkvision');
         if (darkvisionRace && !darkvisionInSenses) {
             passiveSenses.push({ name: 'Darkvision', value: '60 ft.' });
            }
         const feralSensesExists = hasFeralSenses(playerStats);
         if (feralSensesExists && !passiveSenses.some((sense) => sense.name === 'Feral Senses')) {
             passiveSenses.push({ name: 'Feral Senses', value: '' });
            }
         // Blind Fighting fighting style: grants 10 ft. blindvision
         const hasBlindFighting = playerStats.class?.fightingStyles && playerStats.class.fightingStyles.includes('Blind Fighting');
         if (hasBlindFighting && !passiveSenses.some((sense) => sense.name === 'Blindvision')) {
             passiveSenses.push({ name: 'Blindvision', value: '10 ft.' });
            }
         return passiveSenses.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
          },
        addTraits: (traits) => categorizeFeatures(traits, featureCategories, { descriptionField: 'description' }),
        getTraits: (playerStats) => {
            // Dependencies: Race
        let traits = raceRules.addTraits(playerStats.race.traits);
        if(playerStats.race.subrace && playerStats.race.subrace.racial_traits) {
            const subraceTraits = raceRules.addTraits(playerStats.race.subrace.racial_traits);
            traits = mergeCategorizedFeatures(traits, subraceTraits);
            }
        return traits;
        }
};

function hasFeralSenses(playerStats) {
    const classLevels = playerStats.class?.class_levels || [];
    for (const classLevel of classLevels) {
        const features = classLevel?.features || [];
        if (features.some((f) => f.name === 'Feral Senses')) {
            return true;
        }
    }
    return false;
}

export default raceRules;
