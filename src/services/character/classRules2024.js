import { cloneDeep } from 'lodash';
import { getCategories } from './featureCategories.js'
import { mergeCategorizedFeatures, addFeatures } from './featureCategorizationUtils.js'
import utils from '../ui/utils.js';

const featureCategories = getCategories('2024');

// 2024 classes have weapon_proficiencies, armor_training, and tool_proficiencies as strings
const WEAPON_PROFICIENCY_MAP = {
    'Simple weapons': ['Simple Weapons'],
    'Simple and Martial weapons': ['Simple Weapons', 'Martial Weapons'],
    'Simple weapons and Martial weapons that have the Light property': ['Simple Weapons', 'Light Martial Weapons'],
    'Simple weapons and Martial weapons that have the Finesse or Light property': ['Simple Weapons', 'Finesse Martial Weapons', 'Light Martial Weapons']
};

const ARMOR_PROFICIENCY_MAP = {
    'Light armor': ['Light Armor'],
    'Light armor and Shields': ['Light Armor', 'Shields'],
    'Light and Medium armor and Shields': ['Light Armor', 'Medium Armor', 'Shields'],
    'Light, Medium, and Heavy armor and Shields': ['Light Armor', 'Medium Armor', 'Heavy Armor', 'Shields']
};

// The PERSISTED major/subclass field is `class.subclass` for BOTH rulesets
// (the wizard authors it; 2024 "Majors" ride the same key). `class.major` is
// never persisted — it is the RESOLVED 2024 object this function attaches to
// the merged class (consumers read playerStats.class.major). Resolution-only
// here since the no-legacy sweep retired the persisted-`class.major` read
// (no writer ever emitted it).
function resolveMajor(characterClass, majorName) {
    if (!majorName) {
        return null;
    }
    const major = characterClass.majors?.find((candidate) => candidate.name === majorName);
    return major ? cloneDeep(major) : { name: majorName, features: [] };
}

// Divine Order: Protector grants Martial weapons and Heavy armor
// Primal Order: Warden grants Martial weapons and Medium armor
const ORDER_GRANTS = {
    'Cleric': { key: 'divineOrder', order: 'Protector', grants: ['Martial Weapons', 'Heavy Armor'] },
    'Druid': { key: 'primalOrder', order: 'Warden', grants: ['Martial Weapons', 'Medium Armor'] }
};

function appendOrderProficiencies(proficiencies, characterClass, playerSummary) {
    const rule = ORDER_GRANTS[characterClass.name];
    if (rule && playerSummary.class?.[rule.key] === rule.order) {
        proficiencies.push(...rule.grants);
    }
}

// If it starts with "Choose", the player has already selected their skills in character JSON
// Otherwise, parse skills like "History, Insight, Medicine, Persuasion, or Religion"
function appendSkillProficiencies(proficiencies, skillString) {
    if (!skillString || skillString.startsWith('Choose')) {
        return;
    }
    const skills = skillString.split(',').map(skill => skill.trim().replace(' or ', ''));
    proficiencies.push(...skills.map(skill => `Skill: ${skill}`));
}

// Convert string proficiencies to array format for consistency with rules engine
function buildProficiencies(characterClass, playerSummary) {
    const proficiencies = [];

    if (characterClass.weapon_proficiencies) {
        proficiencies.push(...(WEAPON_PROFICIENCY_MAP[characterClass.weapon_proficiencies] || []));
    }

    if (characterClass.armor_training && characterClass.armor_training !== 'None') {
        proficiencies.push(...(ARMOR_PROFICIENCY_MAP[characterClass.armor_training] || []));
    }

    // If it starts with "Choose", the player has already selected their tools in character JSON
    if (characterClass.tool_proficiencies && !characterClass.tool_proficiencies.startsWith('Choose')) {
        proficiencies.push(characterClass.tool_proficiencies);
    }

    appendSkillProficiencies(proficiencies, characterClass.skill_proficiencies || characterClass.skill_proficiencies_choices);
    appendOrderProficiencies(proficiencies, characterClass, playerSummary);

    return proficiencies;
}

const classRules = {
    getClass: (allClasses, playerSummary) => {
        let characterClass = cloneDeep(allClasses.find((characterClass) => characterClass.name === playerSummary.class.name));

        if (!characterClass) {
            console.warn(`Could not find class: ${playerSummary.class.name}`);
            return { class_levels: [] };
        }

            // Preserve class_levels before merging
        const classLevels = characterClass.class_levels || [];

            // Merge with player summary data
         if (playerSummary.class) {
             Object.assign(characterClass, playerSummary.class);
           }

           // Restore class_levels after merge (they may have been overwritten)
        characterClass.class_levels = classLevels;

        characterClass.major = resolveMajor(characterClass, playerSummary.class.subclass?.name);

        delete characterClass.majors;

           // Convert ability names (2024: saving_throw_proficiencies is now an array)
           // 2024 data may already have long names, so only convert if short names are found
        if (characterClass.saving_throw_proficiencies) {
                        characterClass.saving_throw_proficiencies = characterClass.saving_throw_proficiencies.map((savingThrow) => {
                const longName = utils.getAbilityLongName(savingThrow);
                return longName || savingThrow; // Keep original if not a short name
               });
           }

        characterClass.proficiencies = buildProficiencies(characterClass, playerSummary);

             return characterClass;
       },
    getDruidMaxWildShapeChallengeRating(playerStats) {
             // 2024 Rules: Use beast_max_cr from class_levels
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        let maxWildShapeChallengeRating = classLevel?.beast_max_cr || 0;

        const isMoonDruid = playerStats.class?.major?.name === 'Circle of the Moon';
        if (isMoonDruid && playerStats.level > 1) {
            maxWildShapeChallengeRating = 1;
            if (playerStats.level > 5) {
                maxWildShapeChallengeRating = Math.floor(playerStats.level / 3);
            }
        }

        return maxWildShapeChallengeRating;
        },
    getDruidWildShapeUses(playerStats) {
          // 2024 Rules: Use wild_shape from class_levels
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        return classLevel?.wild_shape || 0;
        },
    getDruidBeastKnownForms(playerStats) {
           // 2024 Rules: Use beast_known_forms from class_levels
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        return classLevel?.beast_known_forms || 0;
        },
     getDruidBeastFlySpeed(playerStats) {
            // 2024 Rules: Use beast_fly_speed from class_levels ("Yes" or "No")
         const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
         return classLevel?.beast_fly_speed === 'Yes';
         },
         getFeatures: (playerStats) => {
                    // 2024 Rules: Process class and major features
             const classLevels = playerStats.class?.class_levels?.filter(classLevel => classLevel.level <= playerStats.level) || [];

               // When level >= 10, Heightened versions replace base versions
              const isHeightened = playerStats.level >= 10;
              const replacedByHeightened = isHeightened ? ['Flurry of Blows', 'Patient Defense', 'Step of the Wind'] : [];

              // Deflect Energy (level 13) replaces Deflect Attacks (all damage types)
              const isDeflectEnergyAvailable = playerStats.level >= 13;
              const replacedByDeflectEnergy = isDeflectEnergyAvailable ? ['Deflect Attacks'] : [];

               let features = addFeatures(classLevels, featureCategories, { descriptionField: 'description' });
              if (replacedByHeightened.length > 0) {
                  const toFilter = new Set(replacedByHeightened);
                  Object.keys(features).forEach(cat => {
                      features[cat] = features[cat].filter(f => !toFilter.has(f.name));
                   });
               }
              if (replacedByDeflectEnergy.length > 0) {
                  const toFilter = new Set(replacedByDeflectEnergy);
                  Object.keys(features).forEach(cat => {
                      features[cat] = features[cat].filter(f => !toFilter.has(f.name));
                   });
               }

            const major = playerStats.class.major; // resolved object — features live ONLY here
              if (major) {
                          // 2024 majors have features directly with level property, not class_levels
                  const majorFeaturesList = major.features?.filter(feature => feature.level <= playerStats.level) || [];
                         // Create a dummy level structure for addFeatures
                  const majorLevels = [{ features: majorFeaturesList }];
                   const majorFeatures = addFeatures(majorLevels, featureCategories, { descriptionField: 'description' });

                  features = mergeCategorizedFeatures(features, majorFeatures);
                      }

             return features;
              },
    getSecondWind: (playerStats) => {
            // 2024 Rules: Get second wind uses for Fighter
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        if (!classLevel) {
            return 0;
           }
        return classLevel.second_wind || 0;
       },
    getWeaponMastery: (playerStats) => {
             // 2024 Rules: Get weapon mastery count for Fighter and Barbarian
             const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
            if (!classLevel) {
                return 0;
            }
            return classLevel.weapon_mastery || 0;
        },
        getMartialArtsDie: (playerStats) => {
             // 2024 Rules: Get martial arts die for Monk. Validate-first (owner
             // ruling 2026-12-21 THEME 1.3 — Class A / B5-13): the pinned-on-purpose
             // d4 defaults are DELETED (the no-level `return 4` + the `|| 4`) — an
             // absent class level or an absent/corrupt martial_arts_die is a data
             // defect, never a rules-true baseline (the 2024 disk authors the die on
             // every Monk row — FLAG-C: the default was unreachable via disk).
             // B1-2 family shape (automationExpressions.js:143): Number()-normalized,
             // finite-and-positive or loud console.error + null — the consumers
             // refuse honestly (healingHandler, CharClassFeatures).
             const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
             const rawDie = classLevel?.martial_arts_die;
             const die = Number(rawDie);
             // fixpass#1006 (ledger #10, Theme-1 die family): integer-and-
             // positive — isInteger subsumes isFinite; a fractional face (1.5 →
             // '1d1.5' junk, #953 finding 3) is refused here. Integer path identical.
             if (!Number.isInteger(die) || die <= 0) {
                 console.error('[classRules2024] getMartialArtsDie: refusing to fabricate a Martial Arts die — the level-matching class_levels entry has no valid martial_arts_die (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', rawDie, ')');
                 return null;
             }
             return die;
         },
        getFocusPoints: (playerStats) => {
             // 2024 Rules: Get focus points (formerly ki points) for Monk
             const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
            if (!classLevel) {
                return 0;
            }
            return classLevel.focus_points || 0;
        },
        getUnarmoredMovementIncrease: (playerStats) => {
                       // 2024 Rules: Get unarmored movement increase for Monk
                     const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                    if (!classLevel) {
                        return 0;
                     }
                    return classLevel.unarmored_movement_increase || 0;
                 },
                getFavoredEnemy: (playerStats) => {
                                      // 2024 Rules: Get favored enemy count for Ranger
                                    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                                     if (!classLevel) {
                                         return 0;
                                        }
                                     return classLevel.favored_enemy || 0;
                                  },
                                getRogueSneakAttack: (playerStats) => {
                                                                       // 2024 Rules: Get sneak attack dice count for Rogue
                                                                    const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
                                                                    if (!classLevel) {
                                                                        return { dice_count: 0, dice_value: 6 };
                                                                       }
                                                                    return { dice_count: classLevel.sneak_attack_num_d6 || 0, dice_value: 6 };
                                                                   },
                                                                getEldritchInvocations: (playerStats) => {
                                                                       // 2024 Rules: Get eldritch invocations count for Warlock
                                                                    const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
                                                                    if (!classLevel) {
                                                                        return 0;
                                                                       }
                                                                    return classLevel.eldritch_invocations || 0;
                                                                     },
      getClericFeatures: (playerStats) => {
          // 2024 Rules: Get Cleric features
          const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
          const maxChannelDivinity = classLevel?.channel_divinity || 0;
          return {
              maxChannelDivinity,
              destroyUndeadCR: null
          };
      },
      getDruidFeatures(playerStats) {
          const maxWildShapeChallengeRating = this.getDruidMaxWildShapeChallengeRating(playerStats);
          const maxWildShapeUses = this.getDruidWildShapeUses(playerStats);
          const beastKnownForms = this.getDruidBeastKnownForms(playerStats);
          const canFly = this.getDruidBeastFlySpeed(playerStats);
          const wildShapeLimitations = canFly ? 'walk, swim, or fly' : 'walk or swim only (no fly)';
          return {
              maxWildShapeUses,
              maxWildShapeChallengeRating,
              beastKnownForms,
              wildShapeLimitations
          };
       },
        getPaladinFeatures(playerStats) {
            const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
            const maxChannelDivinity = classLevel?.channel_divinity || 0;
            const extraAttacks = playerStats.level > 4 ? 1 : 0;
            return {
                maxChannelDivinity,
                auraRange: null,
                extraAttacks
            };
        },
        getSorcererFeatures(playerStats) {
            const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
            const maxSorceryPoints = classLevel?.sorcery_points || 0;
            let metamagicKnown = 0;
            if (playerStats.level >= 17) {
                metamagicKnown = 6;
             } else if (playerStats.level >= 10) {
                metamagicKnown = 4;
             } else if (playerStats.level >= 3) {
                metamagicKnown = 2;
             }
            return {
                maxSorceryPoints,
                metamagicKnown,
                maxInnateSorcery: 2,
                creatingSpellSlotCosts: []
             };
         },
        getWarlockFeatures(playerStats) {
            const invocationsKnown = this.getEldritchInvocations(playerStats);
            const hasArcanum = playerStats.level > 10;
            const arcanumLevels = hasArcanum ? {
                level6: playerStats.level >= 11 ? 1 : 0,
                level7: playerStats.level >= 13 ? 1 : 0,
                level8: playerStats.level >= 15 ? 1 : 0,
                level9: playerStats.level >= 17 ? 1 : 0
            } : null;
            return {
                invocationsKnown,
                hasArcanum,
                arcanumLevels,
                arcanums: playerStats.class?.arcanums || [],
                invocations: playerStats.class?.invocations || []
            };
        },
          getWizardFeatures(playerStats) {
                const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                const arcaneRecoveryLevels = classLevel?.class_specific?.arcane_recovery_levels || 0;
                const hasArcaneWard = (playerStats.automation?.passives ?? []).some(p => p.type === 'arcane_ward' || (p.type === 'passive_rule' && p.effect === 'arcane_ward'));
                return {
                    showWizardFeatures: true,
                    arcaneRecoveryLevels,
                    arcaneWard: hasArcaneWard
                };
           },
         getMonkFeatures(playerStats) {
             const martialArtsDie = this.getMartialArtsDie(playerStats);
             const unarmoredMovementIncrease = this.getUnarmoredMovementIncrease(playerStats);
             const maxFocusPoints = this.getFocusPoints(playerStats);
             return {
                 martialArtsDie,
                 unarmoredMovementIncrease,
                 maxFocusPoints,
                 wisdomBonus: 0
             };
          },
          getRangerFeatures(playerStats) {
              const favoredEnemies = this.getFavoredEnemy(playerStats);
              const extraAttacks = playerStats.level > 4 ? 1 : 0;
              return {
                  favoredEnemies,
                  extraAttacks
              };
           },
           getRogueFeatures(playerStats) {
               const sneakAttack = this.getRogueSneakAttack(playerStats);
               const expertise = playerStats.expertise || [];
               return { sneakAttack, expertise };
           },
           getBardFeatures: (playerStats) => {
         // 2024 Rules: Get Bard features
         const classLevel = playerStats.class?.class_levels?.[playerStats.level - 1];
         const bardicDie = classLevel?.bardic_die || 0;
         const magicalSecrets = classLevel?.class_specific?.magical_secrets ?? null;
         let subclassMagicalSecrets = 0;
         // 2024 has no Additional Magical Secrets for subclasses
         return {
             bardicDie,
             songOfRestDie: null,
             magicalSecrets,
             subclassMagicalSecrets
         };
     }
};

export default classRules;