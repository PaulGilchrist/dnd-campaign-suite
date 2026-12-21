import { cloneDeep } from 'lodash';
import { getCategories } from '../featureCategories.js'
import { mergeCategorizedFeatures, categorizeFeatures } from '../featureCategorizationUtils.js'
import utils from '../../ui/utils.js';
import { computePassiveSkills } from '../../shared/computePassiveSkills.js';
import { deduplicateAndSort } from '../../shared/deduplicateAndSort.js';
import { normalizeDamageResistanceTypes } from './damageResistanceTypes.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { resolveElfishLineage } from '../../automation/handlers/class-other/elfishLineageHandler.js';

const featureCategories = getCategories('2024');

// Fiendish Legacy: resistance is determined by subrace name
const FIENDISH_LEGACY_RESISTANCE_MAP = {
    'Abyssal': 'Poison',
    'Chthonic': 'Necrotic',
    'Infernal': 'Fire',
};

// Ruling 5.5(1): subrace is the authoritative Fiendish-Legacy channel — the subrace
// name IS the legacy option name verbatim ("legacy" is the 2024 rules name for the
// Tiefling subspecies, not a compat lane); exact match only, no suffix stripping.
// The sheet-chooser runtime _fiendishLegacySelection refines when no subrace is set,
// so the modal choice actually drives the resistance (CLA-118 resolve shape).
function resolveFiendishLegacyName(playerSummary) {
    const raceName = playerSummary.race?.name;
    if (raceName !== 'Tiefling') return null;
    const subraceName = playerSummary.race?.subrace?.name;
    if (subraceName) return subraceName;
    return getRuntimeValue(playerSummary.name, '_fiendishLegacySelection', playerSummary.campaignName);
}

function pushFiendishLegacyResistance(resistances, legacyName) {
    const legResist = legacyName ? FIENDISH_LEGACY_RESISTANCE_MAP[legacyName] : null;
    if (legResist && !resistances.includes(legResist)) {
        resistances.push(legResist);
    }
}

const raceRules = {
    getImmunities: (playerSummary) => {
            // 2024 Rules: Simplified immunities based on racial traits
        let immunities = [];

            // Check traits for immunity effects
        if (playerSummary.race && playerSummary.race.traits) {
            playerSummary.race.traits.forEach(trait => {
                if (trait.description && trait.description.toLowerCase().includes('immunity')) {
                        // Extract immunity type from description
                    const match = trait.description.match(/immunity to ([^\s.]+)/i);
                    if (match) {
                        immunities.push(match[1]);
                        }
                    }
                    // Trance: "magic can't put you to sleep"
                if (trait.name === 'Trance') {
                    immunities.push('Magical Sleep');
                    }
               });
            }

        if(playerSummary.immunities) {
            immunities = deduplicateAndSort([...immunities, ...playerSummary.immunities]);
            }

        return immunities;
         },
    getRace: (allRaces, playerSummary) => {
        const race = cloneDeep(allRaces.find((race) => race.name === playerSummary.race.name));

                 // Handle case where race is not found in allRaces
            if (!race) {
                return playerSummary.race;
                 }

                 // Merge with player summary data
            // B7-B #28: cloneDeep the merge SOURCES. Object.assign is a SHALLOW
            // merge — the nested objects of playerSummary.race (traits, subrace,
            // damage_resistance) were copied by REFERENCE into the clone, so the
            // returned "fresh" race aliased the caller's record and any
            // in-place mutation (e.g. the ability_bonuses conversion below) wrote
            // THROUGH to the source. The 5e twin (5e.js:35) already deep-clones
            // both sides; this keeps 2024's whole-key REPLACEMENT semantics (lodash
            // `merge` array-index-merges — a different contract) with independent
            // values instead.
            Object.assign(race, cloneDeep(playerSummary.race));

            // Resolve subrace from JSON data to get full subrace fields (e.g. damage_resistance)
            if (race.subraces && playerSummary.race.subrace) {
                const foundSubrace = race.subraces.find((sr) => sr.name === playerSummary.race.subrace.name);
                if (foundSubrace) {
                    race.subrace = Object.assign(cloneDeep(foundSubrace), cloneDeep(playerSummary.race.subrace));
                }
            }

            // Convert ability names if present
        if (race.ability_bonuses) {
                        race.ability_bonuses = race.ability_bonuses.map((ability_bonus) => {
                ability_bonus.ability_score = utils.getAbilityLongName(ability_bonus.ability_score);
                return ability_bonus;
               });
            }

        return race;
         },
     getRacialBonus: () => {
            // 2024 Rules: No racial ability score bonuses
            // This is a placeholder for future implementation if needed
        return 0;
         },
    getResistances: (playerSummary) => {
            // 2024 Rules: structured damage_resistance reads — ONE canonical reader
            // shape (B5-8 convergence, mirroring the #840 5e.js reader): race +
            // subrace level, both independent, both through
            // normalizeDamageResistanceTypes. The trait-prose tokenizer
            // (/Resistance to .../) is RETIRED: the disk census
            // (public/data/2024/races.json) proves EVERY 2024 resistance grant
            // carries the structured field — Aasimar race-level ["Necrotic",
            // "Radiant"], Dwarf race-level "Poison", Dragonborn/Tiefling
            // subrace-level — so the tokenizer was a redundant dual reader: its
            // disk matches duplicated field values (Celestial Resistance, Dwarven
            // Resilience) or were guarded dead weight (the 'the' guard on the
            // Dragonborn clause, the Fiendish Legacies table skip), and its one
            // unguarded hit leaked ALL THREE Tiefling legacies for an unresolved
            // choice. No prose-only face exists in 2024 data, so convergence
            // needed no data authorship (contrast the 5e Stout prose-only face,
            // kept + reported by #840).
        let resistances = [];

        if (playerSummary.race && playerSummary.race.damage_resistance) {
            resistances.push(...normalizeDamageResistanceTypes(
                playerSummary.race.damage_resistance,
                `${playerSummary.race.name || 'unknown'} race`));
        }

        if (playerSummary.race && playerSummary.race.subrace && playerSummary.race.subrace.damage_resistance) {
            resistances.push(...normalizeDamageResistanceTypes(
                playerSummary.race.subrace.damage_resistance,
                `${playerSummary.race.subrace.name || playerSummary.race.name} subrace`));
        }

        // Fiendish Legacy map: the one non-structured carrier — the sheet chooser's
        // runtime refinement covers a Tiefling with no subrace set (CLA-139); the
        // resolved case is carried by the subrace row's structured field.
        const fiendishLegacyName = resolveFiendishLegacyName(playerSummary);
        pushFiendishLegacyResistance(resistances, fiendishLegacyName);

        if(playerSummary.resistances) {
            resistances = deduplicateAndSort([...resistances, ...playerSummary.resistances]);
        }

        return resistances;
          },
    getSenses: (playerStats) => {
            // 2024 Rules: Extract senses from racial traits and class features
         const passiveSenses = computePassiveSkills(playerStats);

         // Check for Feral Senses class feature (Ranger level 18 - grants Blindsight 30 ft.)
         const feralSensesExists = hasFeralSenses2024(playerStats);
         if (feralSensesExists && !passiveSenses.some((sense) => sense.name === 'Blindsight')) {
             passiveSenses.push({ name: 'Blindsight', value: '30 ft.' });
         }

         if (playerStats.race && playerStats.race.traits) {
             playerStats.race.traits.forEach(trait => addTraitSenses(trait, passiveSenses));
             }

          // Blind Fighting fighting style: grants 10 ft. blindvision
          const hasBlindFighting = playerStats.class?.fightingStyles && playerStats.class.fightingStyles.includes('Blind Fighting');
          if (hasBlindFighting && !passiveSenses.some((sense) => sense.name === 'Blindvision')) {
              passiveSenses.push({ name: 'Blindvision', value: '10 ft.' });
          }

           // Elfish Lineage: Drow lineage overrides Darkvision to 120 ft.
           if (resolveElfishLineage(playerStats, playerStats.campaignName) === 'Drow') {
               applyDarkvisionMinimum(passiveSenses, 120);
           }

           // Gnomish Lineage: Deep Gnome lineage overrides Darkvision to 120 ft.
           if (resolveGnomishLineage(playerStats) === 'Deep Gnome') {
               applyDarkvisionMinimum(passiveSenses, 120);
           }

         return passiveSenses.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
          },
        addTraits: (traits) => categorizeFeatures(traits, featureCategories, { descriptionField: 'description' }),
        getTraits: (playerStats) => {
             // 2024 Rules: Process racial traits including lineages
        let traits = raceRules.addTraits(playerStats.race?.traits);

            // Handle lineage-specific traits
        const resolvedLineage = playerStats.race?.lineage
            || getRuntimeValue(playerStats.name, '_gnomishLineageSelection', playerStats.campaignName)
            || resolveElfishLineage(playerStats, playerStats.campaignName);
        if (resolvedLineage && playerStats.race.traits) {
            const lineageTraits = [];
            playerStats.race.traits.forEach(trait => {
                if (trait.sub_traits) {
                    const selectedLineage = trait.sub_traits.find(st => st.name === resolvedLineage);
                    if (selectedLineage) {
                        lineageTraits.push({
                            name: `${trait.name} (${selectedLineage.name})`,
                            description: selectedLineage.description,
                            details: null
                         });
                      }
                  }
              });

            if (lineageTraits.length > 0) {
                const categorizedLineageTraits = raceRules.addTraits(lineageTraits);
                traits = mergeCategorizedFeatures(traits, categorizedLineageTraits);
             }
        }

            // Handle subrace traits (e.g., Goliath giant ancestry traits)
        if (playerStats.race?.subrace && playerStats.race.subrace.traits) {
            const subraceTraits = raceRules.addTraits(playerStats.race.subrace.traits);
            traits = mergeCategorizedFeatures(traits, subraceTraits);
        }

        return traits;
          }
};

function extractDarkvisionFeet(value) {
    if (!value) return 0;
    const match = String(value).match(/(\d+)\s*ft/i);
    return match ? parseInt(match[1], 10) : 0;
}



function resolveGnomishLineage(playerStats) {
    return playerStats.race?.lineage
        || getRuntimeValue(playerStats.name, '_gnomishLineageSelection', playerStats.campaignName)
        || playerStats.race?.subrace?.name;
}

function applyDarkvisionMinimum(passiveSenses, feet) {
    const value = `${feet} ft.`;
    const darkvisionIndex = passiveSenses.findIndex(s => s.name === 'Darkvision');
    if (darkvisionIndex === -1) {
        passiveSenses.push({ name: 'Darkvision', value });
        return;
    }
    if (extractDarkvisionFeet(passiveSenses[darkvisionIndex].value) < feet) {
        passiveSenses[darkvisionIndex] = { ...passiveSenses[darkvisionIndex], value };
    }
}

function addTraitSenses(trait, passiveSenses) {
    if (!trait.description) return;
    addDarkvisionSense(trait, passiveSenses);
    addTremorsenseSense(trait, passiveSenses);
}

function addDarkvisionSense(trait, passiveSenses) {
    if (!trait.description.toLowerCase().includes('darkvision')) return;
    const darkvisionMatch = trait.description.match(/darkvision with a range of (\d+) feet/i);
    if (!darkvisionMatch) return;
    if (!passiveSenses.some((sense) => sense.name === 'Darkvision')) {
        passiveSenses.push({ name: 'Darkvision', value: `${darkvisionMatch[1]} ft.` });
    }
}

// Tremorsense (skip Stonecunning — it's a bonus action with uses, not a passive sense)
function addTremorsenseSense(trait, passiveSenses) {
    if (!trait.description.toLowerCase().includes('tremorsense')) return;
    if (trait.name === 'Stonecunning') return;
    const tremorsenseMatch = trait.description.match(/tremorsense with a range of (\d+) feet/i);
    if (!tremorsenseMatch) return;
    if (!passiveSenses.some((sense) => sense.name === 'Tremorsense')) {
        passiveSenses.push({ name: 'Tremorsense', value: `${tremorsenseMatch[1]} ft.` });
    }
}

function hasFeralSenses2024(playerStats) {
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
