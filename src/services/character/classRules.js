import { cloneDeep, merge } from 'lodash';
import utils from '../ui/utils.js'
import { getCategories } from './featureCategories.js'
import { mergeCategorizedFeatures, addFeatures } from './featureCategorizationUtils.js'
import { hasUnlimitedWildShape } from '../rules/features/archdruidWildShapeService.js'

const featureCategories = getCategories('5e');

const MYSTIC_ARCANUM_LEVELS = ['level_6', 'level_7', 'level_8', 'level_9'];

function getLoreMagicalSecrets(playerStats) {
    if (playerStats.class?.subclass?.name !== 'Lore' || playerStats.level <= 2) {
        return 0;
    }
    const highestSubclassLevel = classRules.getHighestSubclassLevel(playerStats);
    return highestSubclassLevel?.subclass_specific?.additional_magical_secrets_max_lvl || 0;
}

function getWarlockArcanumLevels(classSpecific) {
    const levels = {};
    MYSTIC_ARCANUM_LEVELS.forEach((suffix, index) => {
        levels[`level${index + 6}`] = classSpecific?.[`mystic_arcanum_${suffix}`] || 0;
    });
    return levels;
}

const classRules = {
    getClass: (allClasses, playerSummary) => {
         // Dependencies: None
        let characterClass = allClasses.find((characterClass) => characterClass.name === playerSummary.class.name);
        if (!characterClass) {
            return { class_levels: [] };
         }
        characterClass = merge(cloneDeep(characterClass), cloneDeep(playerSummary.class));
        let subclass = playerSummary.class.subclass ? characterClass.subclasses?.find((subclass) => subclass.name === playerSummary.class.subclass.name) : undefined;
        if (subclass) {
            characterClass.subclass = merge(cloneDeep(subclass), cloneDeep(playerSummary.class.subclass));
        } else {
            characterClass.subclass = null;
        }
        delete characterClass.subclasses; // We don't need these anymore
        if (characterClass.saving_throws) {
            characterClass.saving_throws = characterClass.saving_throws.map((savingThrow) => utils.getAbilityLongName(savingThrow));
        }
        return characterClass;
    },
    getDruidMaxWildShapeChallengeRating: (playerStats) => {
            const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
            let maxWildShapeChallengeRating = classLevel?.class_specific?.wild_shape_max_cr || 0;
            // 5e disk truth (public/data/classes.json): the Druid subclass is
            // named "Moon" — the wizard persists that exact name and getClass
            // merges it, so the runtime subclass.name is "Moon". (The prose
            // "Circle of the Moon" is the 2024 majors' disk name, consumed via
            // the resolved class.major in classRules2024 — not consulted here.)
            const isMoonDruid = playerStats.class?.subclass?.name === 'Moon';
            if (isMoonDruid && playerStats.level > 1) {
                maxWildShapeChallengeRating = 1;
                if (playerStats.level > 5) {
                    maxWildShapeChallengeRating = Math.floor(playerStats.level / 3);
                }
            }
            return maxWildShapeChallengeRating
         },
        getFeatures: (playerStats) => {
               // Dependencies: Class
            const classLevels = playerStats.class.class_levels.filter(classLevel => classLevel.level <= playerStats.level);
             let features = addFeatures(classLevels, featureCategories, { descriptionField: 'description' });
             if (playerStats.class.subclass) {
                 const subClassLevels = playerStats.class.subclass.class_levels.filter(classLevel => classLevel.level <= playerStats.level);
                 const subclassFeatures = addFeatures(subClassLevels, featureCategories, { descriptionField: 'description' });
                features = mergeCategorizedFeatures(features, subclassFeatures);
               }
            return features;
         },
    getHighestSubclassLevel: (playerStats) => {
            let subClassLevel = 0
            if (playerStats.class.subclass && playerStats.class.subclass.class_levels) {
                for (let i = 0; i < playerStats.class.subclass.class_levels.length; i++) {
                    if (playerStats.class.subclass.class_levels[i].level > playerStats.level) {
                        break;
                     } else {
                        subClassLevel = playerStats.class.subclass.class_levels[i];
                     }
                 }
             }
            return subClassLevel
         },
                 getRogueSneakAttack: (playerStats) => {
       // 5e Rules: Get sneak attack from class_specific
          const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
             if (!classLevel || !classLevel.class_specific || !classLevel.class_specific.sneak_attack) {
                 return { dice_count: 0, dice_value: 6 };
              }
             return classLevel.class_specific.sneak_attack;
           },
      getClericFeatures: (playerStats) => {
           // 5e Rules: Get Cleric class features
           const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
          const maxChannelDivinity = classLevel?.class_specific?.channel_divinity_charges || 0;
          const destroyUndeadCR = classLevel?.class_specific?.destroy_undead_cr || null;
          return {
              maxChannelDivinity,
              destroyUndeadCR
          };
       },
      getDruidFeatures: (playerStats) => {
            const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
            const classSpecific = classLevel?.class_specific;
             const maxWildShapeChallengeRating = classRules.getDruidMaxWildShapeChallengeRating(playerStats);
             // CLA-013: lv20 Archdruid (2014) — unlimited Wild Shape uses.
             const maxWildShapeUses = hasUnlimitedWildShape(playerStats) ? Infinity : 2;
            const beastKnownForms = 0;
            let wildShapeLimitations = 'walk only (no swim or fly)';
            if (classSpecific?.wild_shape_fly) {
                wildShapeLimitations = 'walk, swim, or fly';
             } else if (classSpecific?.wild_shape_swim) {
                wildShapeLimitations = 'walk or swim only (no fly)';
             }
            return {
                maxWildShapeUses,
                maxWildShapeChallengeRating,
                beastKnownForms,
                wildShapeLimitations
             };
          },
          getPaladinFeatures: (playerStats) => {
              const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
             const classSpecific = classLevel?.class_specific;
             const maxChannelDivinity = classSpecific?.channel_divinity_charges || 0;
             const auraRange = classSpecific?.aura_range || null;
             const extraAttacks = playerStats.level > 4 ? 1 : 0;
             return {
                 maxChannelDivinity,
                 auraRange,
                 extraAttacks
             };
         },
           getSorcererFeatures: (playerStats) => {
                const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
               const classSpecific = classLevel?.class_specific;
               const maxSorceryPoints = classSpecific?.sorcery_points || 0;
               const metamagicKnown = classSpecific?.metamagic_known || 0;
               const creatingSpellSlotCosts = classSpecific?.creating_spell_slots
                    ? classSpecific.creating_spell_slots.map(slot => slot.sorcery_point_cost)
                    : [];
               return {
                   maxSorceryPoints,
                   metamagicKnown,
                   maxInnateSorcery: 0,
                   creatingSpellSlotCosts
                };
            },
            getWarlockFeatures: (playerStats) => {
                const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
               const classSpecific = classLevel?.class_specific;
               const invocationsKnown = classSpecific?.invocations_known || 0;
               const hasArcanum = playerStats.level > 10;
               const arcanumLevels = hasArcanum ? getWarlockArcanumLevels(classSpecific) : { level6: 0, level7: 0, level8: 0, level9: 0 };
               const arcanums = playerStats.class?.arcanums || [];
                const pactBoon = playerStats.class?.pactBoon || null;
                const invocations = playerStats.class?.invocations || [];

               return {
                   invocationsKnown,
                   hasArcanum,
                   arcanumLevels,
                   arcanums,
                   pactBoon,
                   invocations
               };
           },
            getWizardFeatures: (playerStats) => {
                 const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
                 const arcaneRecoveryLevels = classLevel?.class_specific?.arcane_recovery_levels || 0;
                  const hasArcaneWard = (playerStats.automation?.passives ?? []).some(p => p.type === 'arcane_ward' || (p.type === 'passive_rule' && p.effect === 'arcane_ward'));
                 let wardMax = 0;
                 if (hasArcaneWard) {
                     const intMod = playerStats.abilities?.find(a => a.name === 'Intelligence')?.bonus || 0;
                     wardMax = (2 * playerStats.level) + intMod;
                 }
                return {
                    arcaneRecoveryLevels,
                    arcaneWard: hasArcaneWard,
                    arcaneWardMax: wardMax,
                    showWizardFeatures: true
                };
             },
             getMonkFeatures: (playerStats) => {
                // 5e Rules: Monk features from the disk rows (public/data/
                // classes.json class_specific, verbatim): martial_arts
                // {dice_count, dice_value} ladder — d4 L1-4, d6 L5-10, d8
                // L11-16, d10 L17-20 (dice_count is always 1 on disk) — plus
                // ki_points and unarmored_movement. wisdomBonus has NO 5e
                // disk key; the consumer (CharClassFeatures) derives the
                // Focus Save DC from playerStats.abilities, so it stays an
                // honest 0.
                const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
                const classSpecific = classLevel?.class_specific;
                // fixpass#947 (F14, Class A/C — family completion of #935
                // THEME 1.3): the `|| 0` die fabrication is DELETED. The 5e
                // disk authors dice_value on every Monk row (20/20 census
                // 2026-12-21 — the default was dead via disk), but the
                // no-fallback law bars the shape regardless. Validate-first,
                // contract-identical to the 2024 twin (classRules2024.
                // getMartialArtsDie): Number()-normalized, finite-and-positive
                // or loud console.error + null — consumers refuse honestly
                // (healingHandler, CharClassFeatures). The movement/focus
                // `|| 0` faces stay (honest floors, not ruled — #935).
                const rawDie = classSpecific?.martial_arts?.dice_value;
                const die = Number(rawDie);
                // fixpass#1006 (ledger #10, Theme-1 die family): integer-and-
                // positive — Number.isInteger subsumes isFinite, so a fractional
                // face (dice_value: 1.5 → '1d1.5' junk vocabulary; #953 finding 3)
                // is refused HERE. Integer path byte-identical.
                const validDie = Number.isInteger(die) && die > 0;
                if (!validDie) {
                    console.error('[classRules] getMonkFeatures: refusing to fabricate a Martial Arts die — the level-matching class_levels row has no valid class_specific.martial_arts.dice_value (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', rawDie, ')');
                }
                return {
                    martialArtsDie: validDie ? die : null,
                    unarmoredMovementIncrease: classSpecific?.unarmored_movement || 0,
                    maxFocusPoints: classSpecific?.ki_points || 0,
                    wisdomBonus: 0
                };
             },
             getRangerFeatures: (playerStats) => {
                 // 5e Rules: Ranger features
                 const favoredEnemies = 0;
                 const extraAttacks = playerStats.level > 4 ? 1 : 0;
                 return {
                     favoredEnemies,
                     extraAttacks
                 };
              },
               getRogueFeatures: (playerStats) => {
                   // 5e Rules: Get Rogue class features
                   const sneakAttack = classRules.getRogueSneakAttack(playerStats);
                   const expertise = playerStats.expertise || [];
                   return { sneakAttack, expertise };
               },
               getBardFeatures: (playerStats) => {
         // 5e Rules: Get Bard class features
          const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
          const classSpecific = classLevel?.class_specific || {};
         return {
             bardicDie: classSpecific.bardic_inspiration_die || 0,
             songOfRestDie: classSpecific.song_of_rest_die ?? null,
             magicalSecrets: classSpecific.magical_secrets_max_5 ?? null,
             subclassMagicalSecrets: getLoreMagicalSecrets(playerStats)
         };
     }
     }

export default classRules