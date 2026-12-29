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
             // fixpass#18 family twin shape: the 2024 disk authors beast_max_cr on
             // EVERY Druid row (20/20 — explicit 0 at lv1), so an absent face is a
             // CORRUPT row, not a grant: loud console.error + honest zero. The zero
             // FALLS THROUGH (the getClericFeatures continuation shape) so the
             // rule-derived Moon override below — a book formula keyed on level,
             // not on this field — still fires for a corrupt Moon row.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const authoredCR = classLevel?.beast_max_cr;
        if (authoredCR == null) {
            console.error('[classRules2024] getDruidMaxWildShapeChallengeRating: refusing to fabricate beast_max_cr — the level-matching class_levels entry authors no beast_max_cr (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCR, ')');
        }
        let maxWildShapeChallengeRating = authoredCR ?? 0;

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
          // fixpass#18 family twin shape: the 2024 disk authors wild_shape on EVERY
          // Druid row (20/20 — explicit 0 at lv1), so an absent face is a CORRUPT
          // row, not a grant: loud console.error + honest zero, never fabricated
          // uses. (An explicit authored 0 — the disk's lv1 face — stays silent.)
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const authoredUses = classLevel?.wild_shape;
        if (authoredUses == null) {
            console.error('[classRules2024] getDruidWildShapeUses: refusing to fabricate — the level-matching class_levels entry authors no wild_shape (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredUses, ')');
            return 0;
        }
        return authoredUses;
        },
    getDruidBeastKnownForms(playerStats) {
           // 2024 Rules: Use beast_known_forms from class_levels
           // fixpass#18 family twin shape: the 2024 disk authors beast_known_forms
           // on EVERY Druid row (20/20 — explicit 0 at lv1), so an absent face is
           // a CORRUPT row, not a grant: loud console.error + honest zero.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const authoredForms = classLevel?.beast_known_forms;
        if (authoredForms == null) {
            console.error('[classRules2024] getDruidBeastKnownForms: refusing to fabricate — the level-matching class_levels entry authors no beast_known_forms (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredForms, ')');
            return 0;
        }
        return authoredForms;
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
            // fixpass#18 family twin shape: the 2024 disk authors second_wind on
            // EVERY Fighter row (20/20, starting at 2 — never 0), so an absent
            // face is a CORRUPT row, not a grant: loud console.error + honest
            // zero, never fabricated uses.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const authoredUses = classLevel?.second_wind;
        if (authoredUses == null) {
            console.error('[classRules2024] getSecondWind: refusing to fabricate — the level-matching class_levels entry authors no second_wind (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredUses, ')');
            return 0;
        }
        return authoredUses;
       },
    getWeaponMastery: (playerStats) => {
             // 2024 Rules: Get weapon mastery count for Fighter and Barbarian
             // fixpass#18 family twin shape: the 2024 disk authors weapon_mastery
             // on EVERY Fighter row (20/20, starting at 3 — never 0), so an absent
             // face is a CORRUPT row, not a grant: loud console.error + honest
             // zero, never fabricated weapon choices.
             const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
             const authoredCount = classLevel?.weapon_mastery;
             if (authoredCount == null) {
                 console.error('[classRules2024] getWeaponMastery: refusing to fabricate — the level-matching class_levels entry authors no weapon_mastery (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCount, ')');
                 return 0;
             }
             return authoredCount;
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
             // fixpass#18 family twin shape: the 2024 disk authors focus_points on
             // EVERY Monk row (20/20 — explicit 0 at lv1), so an absent face is a
             // CORRUPT row, not a grant: loud console.error + honest zero, never
             // fabricated focus. (An explicit authored 0 — the disk's lv1 face —
             // stays silent.)
             const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
             const authoredPoints = classLevel?.focus_points;
             if (authoredPoints == null) {
                 console.error('[classRules2024] getFocusPoints: refusing to fabricate — the level-matching class_levels entry authors no focus_points (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredPoints, ')');
                 return 0;
             }
             // fixpass⚠#480 (NaN-GATE family, B5-13 validate-first): the
             // `== null` gate above catches only null/undefined — a corrupt
             // TRUTHY focus_points (e.g. 'abc') slipped through and was
             // returned raw, and a downstream spend gate's `<= 0` comparison
             // is FALSE for a non-numeric string (NaN) → the gate PASSED and
             // wrote NaN−1. Finiteness intercept (the getMartialArtsDie #935
             // shape — finiteness, not typeof): loud console.error + honest
             // zero, the same refusal as the absent face.
             if (!Number.isFinite(Number(authoredPoints))) {
                 console.error('[classRules2024] getFocusPoints: refusing to fabricate — the level-matching class_levels entry authors a non-finite focus_points (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredPoints, ')');
                 return 0;
             }
             return authoredPoints;
         },
        getUnarmoredMovementIncrease: (playerStats) => {
                       // 2024 Rules: Get unarmored movement increase for Monk
                       // fixpass#1259 twin shape (#18 family): fleet .find row-by-level
                       // discovery; the 2024 disk authors unarmored_movement_increase on
                       // EVERY Monk row (20/20 — explicit 0 at lv1, 10 at lv2+), so an
                       // absent face is a CORRUPT row, not a grant: loud console.error +
                       // honest zero, never fabricated movement. (Consumer is class-gated:
                       // charSummaryCalc.js Monk-only + getMonkFeatures.)
                     const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                     const authoredIncrease = classLevel?.unarmored_movement_increase;
                     if (authoredIncrease == null) {
                         console.error('[classRules2024] getUnarmoredMovementIncrease: refusing to fabricate — the level-matching class_levels entry authors no unarmored_movement_increase (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredIncrease, ')');
                         return 0;
                     }
                     return authoredIncrease;
                 },
                getFavoredEnemy: (playerStats) => {
                                       // 2024 Rules: Get favored enemy count for Ranger
                                       // fixpass#1259 twin shape (#18 family): fleet .find row-by-level
                                       // discovery; the 2024 disk authors favored_enemy on EVERY Ranger
                                       // row (20/20: lv1-4=2, lv5-8=3, lv9-12=4, lv13-16=5, lv17-20=6),
                                       // so an absent face is a CORRUPT row, not a grant: loud
                                       // console.error + honest zero, never fabricated enemies.
                                     const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                                     const authoredEnemies = classLevel?.favored_enemy;
                                     if (authoredEnemies == null) {
                                         console.error('[classRules2024] getFavoredEnemy: refusing to fabricate — the level-matching class_levels entry authors no favored_enemy (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredEnemies, ')');
                                         return 0;
                                     }
                                     return authoredEnemies;
                                  },
                                getRogueSneakAttack: (playerStats) => {
                                                                       // 2024 Rules: Get sneak attack dice count for Rogue
                                                                        // fixpass#1259 twin shape (#18 family): the fleet .find idiom
                                                                        // reads the row BY LEVEL (the index read missed it on sparse
                                                                        // shapes); absent authorship is a corrupt row, not a grant —
                                                                        // loud console.error + honest zero, never fabricated dice.
                                                                    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                                                                    const authoredDice = classLevel?.sneak_attack_num_d6;
                                                                    if (authoredDice == null) {
                                                                        console.error('[classRules2024] getRogueSneakAttack: refusing to fabricate sneak attack dice — the level-matching class_levels entry authors no sneak_attack_num_d6 (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredDice, ')');
                                                                        return { dice_count: 0, dice_value: 6 };
                                                                       }
                                                                    return { dice_count: authoredDice, dice_value: 6 };
                                                                   },
                                                                getEldritchInvocations: (playerStats) => {
                                                                       // 2024 Rules: Get eldritch invocations count for Warlock
                                                                        // fixpass#1259 twin shape (#18 family): fleet .find row-by-level
                                                                        // discovery; absent authorship is a corrupt row — loud
                                                                        // console.error + honest zero, never fabricated invocations.
                                                                    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                                                                    const authoredInvocations = classLevel?.eldritch_invocations;
                                                                    if (authoredInvocations == null) {
                                                                        console.error('[classRules2024] getEldritchInvocations: refusing to fabricate — the level-matching class_levels entry authors no eldritch_invocations (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredInvocations, ')');
                                                                        return 0;
                                                                       }
                                                                    return authoredInvocations;
                                                                     },
      getClericFeatures: (playerStats) => {
          // 2024 Rules: Get Cleric features
          // fixpass#1259 twin shape (#18 family): fleet .find row-by-level discovery;
          // absent authorship is a corrupt row, not a grant — loud console.error +
          // honest zero (the resolveMaxChannelDivinityCharges twin shape).
          const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
          const authoredCharges = classLevel?.channel_divinity;
          if (authoredCharges == null) {
              console.error('[classRules2024] getClericFeatures: refusing to fabricate Channel Divinity max — the level-matching class_levels entry authors no channel_divinity (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCharges, ')');
          }
          const maxChannelDivinity = authoredCharges ?? 0;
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
            // fixpass#1259 twin shape (#18 family): fleet .find row-by-level discovery;
            // absent authorship is a corrupt row, not a grant — loud console.error +
            // honest zero (the resolveMaxChannelDivinityCharges twin shape).
            const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
            const authoredCharges = classLevel?.channel_divinity;
            if (authoredCharges == null) {
                console.error('[classRules2024] getPaladinFeatures: refusing to fabricate Channel Divinity max — the level-matching class_levels entry authors no channel_divinity (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCharges, ')');
            }
            const maxChannelDivinity = authoredCharges ?? 0;
            const extraAttacks = playerStats.level > 4 ? 1 : 0;
            return {
                maxChannelDivinity,
                auraRange: null,
                extraAttacks
            };
        },
        getSorcererFeatures(playerStats) {
            // fixpass#1259 twin shape (#18 family): fleet .find row-by-level discovery;
            // absent authorship is a corrupt row, not a grant — loud console.error +
            // honest zero (the resolveMaxChannelDivinityCharges twin shape).
            const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
            const authoredSorceryPoints = classLevel?.sorcery_points;
            if (authoredSorceryPoints == null) {
                console.error('[classRules2024] getSorcererFeatures: refusing to fabricate — the level-matching class_levels entry authors no sorcery_points (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredSorceryPoints, ')');
            }
            const maxSorceryPoints = authoredSorceryPoints ?? 0;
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
                // fixpass#18 family twin shape: the 2024 disk authors
                // class_specific.arcane_recovery_levels on EVERY Wizard row
                // (20/20 — explicit 1 at lv1), so an absent face is a CORRUPT
                // row, not a grant: loud console.error + honest zero (the
                // getClericFeatures continuation shape — the aggregate's other
                // fields are independent of this read).
                const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                const authoredArcaneRecoveryLevels = classLevel?.class_specific?.arcane_recovery_levels;
                if (authoredArcaneRecoveryLevels == null) {
                    console.error('[classRules2024] getWizardFeatures: refusing to fabricate — the level-matching class_levels entry authors no class_specific.arcane_recovery_levels (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredArcaneRecoveryLevels, ')');
                }
                const arcaneRecoveryLevels = authoredArcaneRecoveryLevels ?? 0;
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
         // fixpass#1259 twin shape (#18 family): fleet .find row-by-level discovery;
         // absent authorship is a corrupt row, not a grant — loud console.error +
         // honest zero (the resolveMaxChannelDivinityCharges twin shape).
         const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
         const authoredBardicDie = classLevel?.bardic_die;
         if (authoredBardicDie == null) {
             console.error('[classRules2024] getBardFeatures: refusing to fabricate — the level-matching class_levels entry authors no bardic_die (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredBardicDie, ')');
         }
         const bardicDie = authoredBardicDie ?? 0;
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