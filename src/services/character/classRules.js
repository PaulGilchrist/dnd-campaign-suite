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
    // gated #15 (5e twin census 2026-12-27): the 5e disk authors
    // additional_magical_secrets_max_lvl on EVERY Lore subclass class_levels
    // row (3/3 — explicit 0 at L3-5, 3 at L6+), so an absent face is a CORRUPT
    // row, not a grant: loud console.error + honest zero (the #11 continuation
    // shape — an explicit authored 0 stays silent via == null).
    const highestSubclassLevel = classRules.getHighestSubclassLevel(playerStats);
    const authoredSecrets = highestSubclassLevel?.subclass_specific?.additional_magical_secrets_max_lvl;
    if (authoredSecrets == null) {
        console.error('[classRules] getLoreMagicalSecrets: refusing to fabricate — the level-matching subclass class_levels entry authors no subclass_specific.additional_magical_secrets_max_lvl (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredSecrets, ')');
    }
    return authoredSecrets ?? 0;
}

// gated #15 (5e twin census 2026-12-27): the 5e disk authors every
// mystic_arcanum_level_6..9 on EVERY Warlock row (20/20 each — explicit 0
// before the grant level, 1 from L11/L13/L15/L17), so an absent face is a
// CORRUPT row, not a grant: loud console.error + honest zero PER FIELD (the
// #11 shape — an explicit authored 0 stays silent via == null). playerStats
// rides along only for the loud message's class/level context.
function getWarlockArcanumLevels(classSpecific, playerStats) {
    const levels = {};
    MYSTIC_ARCANUM_LEVELS.forEach((suffix, index) => {
        const key = `mystic_arcanum_${suffix}`;
        const authored = classSpecific?.[key];
        if (authored == null) {
            console.error(`[classRules] getWarlockArcanumLevels: refusing to fabricate — the level-matching class_levels entry authors no class_specific.${key} (class:`, playerStats?.class?.name, 'level:', playerStats?.level, 'raw:', authored, ')');
        }
        levels[`level${index + 6}`] = authored ?? 0;
    });
    return levels;
}

// gated #15 (5e twin census 2026-12-27): shared validate-first guard for the
// aggregate getters' class_specific field reads — the #11 loud-gate shape
// (loud console.error naming getter/class/level/raw, honest fall-through to
// the caller's zero) factored into a module helper so the multi-face getters
// stay under the eslint complexity cap. An explicit authored 0 stays silent
// via == null (not falsy).
function refuseFabricatedField(getterName, fieldPath, playerStats, authored) {
    if (authored == null) {
        console.error(`[classRules] ${getterName}: refusing to fabricate — the level-matching class_levels entry authors no ${fieldPath} (class:`, playerStats.class?.name, 'level:', playerStats.level, 'raw:', authored, ')');
    }
}

// gated #15 (5e twin census 2026-12-27): the Monk movement/focus faces as one
// module helper (the 2024 twin's getUnarmoredMovementIncrease/getFocusPoints
// decomposition, kept private) — each face loud-gated via refuseFabricatedField,
// honest zero fall-through.
function readMonkResourceFaces(playerStats, classSpecific) {
    const authoredMovement = classSpecific?.unarmored_movement;
    refuseFabricatedField('getMonkFeatures', 'class_specific.unarmored_movement', playerStats, authoredMovement);
    const authoredKiPoints = classSpecific?.ki_points;
    refuseFabricatedField('getMonkFeatures', 'class_specific.ki_points', playerStats, authoredKiPoints);
    return {
        unarmoredMovementIncrease: authoredMovement ?? 0,
        maxFocusPoints: authoredKiPoints ?? 0,
    };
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
            // gated #15 (5e twin census 2026-12-27): the 5e disk authors
            // wild_shape_max_cr on EVERY Druid row (20/20 — explicit 0 at L1), so
            // an absent face is a CORRUPT row, not a grant: loud console.error +
            // honest zero that FALLS THROUGH (the #11 continuation twin shape) so
            // the rule-derived Moon override below still fires for a corrupt Moon
            // row. An explicit authored 0 (the disk's L1 face) stays silent.
            const authoredCR = classLevel?.class_specific?.wild_shape_max_cr;
            if (authoredCR == null) {
                console.error('[classRules] getDruidMaxWildShapeChallengeRating: refusing to fabricate — the level-matching class_levels entry authors no class_specific.wild_shape_max_cr (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCR, ')');
            }
            let maxWildShapeChallengeRating = authoredCR ?? 0;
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
        // gated #15 (5e twin census 2026-12-27): the 5e disk authors sneak_attack
        // on EVERY Rogue row (20/20 — {dice_count, dice_value}, 1d6 at L1 → 10d6
        // at L20), so an absent face is a CORRUPT row, not a grant: loud
        // console.error + honest zero, never fabricated dice (the #1259 2024 twin
        // shape). An authored row passes through verbatim.
          const authoredSneakAttack = classLevel?.class_specific?.sneak_attack;
          if (authoredSneakAttack == null) {
              console.error('[classRules] getRogueSneakAttack: refusing to fabricate sneak attack — the level-matching class_levels entry authors no class_specific.sneak_attack (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredSneakAttack, ')');
              return { dice_count: 0, dice_value: 6 };
          }
          return authoredSneakAttack;
           },
      getClericFeatures: (playerStats) => {
           // 5e Rules: Get Cleric class features
           const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
           // gated #15 (5e twin census 2026-12-27): the 5e disk authors
           // channel_divinity_charges on EVERY Cleric row (20/20 — explicit 0 at L1,
           // 1/2/3 ladder from L2) and destroy_undead_cr on EVERY row (20/20 —
           // explicit 0 at L1-4 "no Destroy Undead yet", 0.5→4 ladder from L5), so
           // an absent face is a CORRUPT row: loud console.error + honest
           // fall-through (the #11 continuation shape — the aggregate's other fields
           // are independent of this read). The || null coercion on
           // destroy_undead_cr STAYS: it is the app's no-feature sentinel
           // (CharClassFeatures.jsx:199 gates the row on !== null — an authored 0
           // must render as no-row, never "CR: 0"); only true absence goes loud.
           const authoredCharges = classLevel?.class_specific?.channel_divinity_charges;
           if (authoredCharges == null) {
               console.error('[classRules] getClericFeatures: refusing to fabricate Channel Divinity max — the level-matching class_levels entry authors no class_specific.channel_divinity_charges (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCharges, ')');
           }
           const maxChannelDivinity = authoredCharges ?? 0;
           const authoredDestroyUndeadCR = classLevel?.class_specific?.destroy_undead_cr;
           if (authoredDestroyUndeadCR == null) {
               console.error('[classRules] getClericFeatures: refusing to fabricate Destroy Undead CR — the level-matching class_levels entry authors no class_specific.destroy_undead_cr (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredDestroyUndeadCR, ')');
           }
           const destroyUndeadCR = authoredDestroyUndeadCR || null;
          return {
              maxChannelDivinity,
              destroyUndeadCR
          };
       },
      getDruidFeatures: (playerStats) => {
            // gated #15 (5e twin census 2026-12-27) KEEP-WITH-EVIDENCE faces:
            // maxWildShapeUses (2, or Infinity at Archdruid via hasUnlimitedWildShape)
            // and beastKnownForms (0) are RULE-DERIVED constants — the 5e disk
            // authors NO wild_shape_uses / beast_forms field at all (Druid
            // class_specific keys: wild_shape_max_cr / wild_shape_swim /
            // wild_shape_fly only), so there is no data read to gate. The swim/fly
            // if/else chain stays: the else 'walk only' branch is rule-reachable
            // on VALID data (the disk authors explicit swim:false/fly:false at
            // L1-3) and the flags are consumed as booleans — not a ||/?? tail
            // shape. The CR read delegates to getDruidMaxWildShapeChallengeRating
            // (loud-gated above).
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
             // gated #15 (5e twin census 2026-12-27): the 5e disk authors
             // channel_divinity_charges on EVERY Paladin row (20/20 — explicit 0 at
             // L1-2, 1 from L3, per the 2026-12-15 data ruling) and aura_range on
             // EVERY row (20/20 — explicit 0 at L1-5, 10/30 ladder from L6), so an
             // absent face is a CORRUPT row: loud console.error + honest fall-through
             // (the #11 continuation shape). The || null coercion on aura_range STAYS:
             // it is the app's no-aura sentinel (CharClassFeatures.jsx:618 gates the
             // row on !== null — an authored 0 must render as no-row, never
             // "Aura Range: 0"); only true absence goes loud.
             const authoredCharges = classSpecific?.channel_divinity_charges;
             if (authoredCharges == null) {
                 console.error('[classRules] getPaladinFeatures: refusing to fabricate Channel Divinity max — the level-matching class_levels entry authors no class_specific.channel_divinity_charges (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredCharges, ')');
             }
             const maxChannelDivinity = authoredCharges ?? 0;
             const authoredAuraRange = classSpecific?.aura_range;
             if (authoredAuraRange == null) {
                 console.error('[classRules] getPaladinFeatures: refusing to fabricate aura range — the level-matching class_levels entry authors no class_specific.aura_range (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredAuraRange, ')');
             }
             const auraRange = authoredAuraRange || null;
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
               // gated #15 (5e twin census 2026-12-27): the 5e disk authors sorcery_points,
                // metamagic_known and creating_spell_slots on EVERY Sorcerer row (20/20
                // each — explicit 0 / [] at L1), so an absent face is a CORRUPT row:
                // loud console.error + honest fall-through (the #11 continuation shape).
                // maxInnateSorcery: 0 is rule-derived (Innate Sorcery is a 2024 concept —
                // the 5e book grants none), not a data read.
                const authoredSorceryPoints = classSpecific?.sorcery_points;
                refuseFabricatedField('getSorcererFeatures', 'class_specific.sorcery_points', playerStats, authoredSorceryPoints);
                const maxSorceryPoints = authoredSorceryPoints ?? 0;
                const authoredMetamagicKnown = classSpecific?.metamagic_known;
                refuseFabricatedField('getSorcererFeatures', 'class_specific.metamagic_known', playerStats, authoredMetamagicKnown);
                const metamagicKnown = authoredMetamagicKnown ?? 0;
                const authoredSlotCosts = classSpecific?.creating_spell_slots;
                refuseFabricatedField('getSorcererFeatures', 'class_specific.creating_spell_slots', playerStats, authoredSlotCosts);
                const creatingSpellSlotCosts = (authoredSlotCosts ?? []).map(slot => slot.sorcery_point_cost);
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
               // gated #15 (5e twin census 2026-12-27): the 5e disk authors invocations_known on
                // EVERY Warlock row (20/20 — explicit 0 at L1), so an absent face is a
                // CORRUPT row: loud console.error + honest fall-through (the #11 shape).
                const authoredInvocationsKnown = classSpecific?.invocations_known;
                if (authoredInvocationsKnown == null) {
                    console.error('[classRules] getWarlockFeatures: refusing to fabricate — the level-matching class_levels entry authors no class_specific.invocations_known (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredInvocationsKnown, ')');
                }
                const invocationsKnown = authoredInvocationsKnown ?? 0;
               const hasArcanum = playerStats.level > 10;
               const arcanumLevels = hasArcanum ? getWarlockArcanumLevels(classSpecific, playerStats) : { level6: 0, level7: 0, level8: 0, level9: 0 };
               // gated #15 keep-with-evidence: the arcanums/pactBoon/invocations runtime
                // pass-throughs stay (2024 twin parity — classRules2024.js:424-425), and
                // the level ≤ 10 all-zero arcanum object above is rule-derived (Mystic
                // Arcanum starts at L11 — the book grants none before).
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
                 // gated #15 (5e twin census 2026-12-27): the 5e disk authors arcane_recovery_levels
                  // on EVERY Wizard row (20/20 — explicit 1 at L1), so an absent face is
                  // a CORRUPT row: loud console.error + honest fall-through (the #11 wizard
                  // twin — same shape, same census verdict).
                  const authoredArcaneRecovery = classLevel?.class_specific?.arcane_recovery_levels;
                  if (authoredArcaneRecovery == null) {
                      console.error('[classRules] getWizardFeatures: refusing to fabricate — the level-matching class_levels entry authors no class_specific.arcane_recovery_levels (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredArcaneRecovery, ')');
                  }
                  const arcaneRecoveryLevels = authoredArcaneRecovery ?? 0;
                  const hasArcaneWard = (playerStats.automation?.passives ?? []).some(p => p.type === 'arcane_ward' || (p.type === 'passive_rule' && p.effect === 'arcane_ward'));
                 let wardMax = 0;
                 if (hasArcaneWard) {
                     // gated #15 keep-with-evidence: the `?.bonus || 0` INT read STAYS silent — it
                      // reads runtime character data (not 5e disk rule data) and is the
                      // fleet's established display-tolerance class: byte-identical read
                      // in the same feature's enforcement lane (arcaneWardHandler.js:286).
                      // Converting it here alone would diverge from 100+ fleet siblings.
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
                // (healingHandler, CharClassFeatures). The movement/focus faces are NOW ruled
                 // (gated #15 census 2026-12-27): the 5e disk authors
                 // unarmored_movement and ki_points on every Monk row (20/20 — explicit
                 // 0 at L1), so each corrupt call logs 3× (die + movement + focus) —
                 // parity with the 2024 twin's getMonkFeatures (3 sub-getter guards).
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
                // gated #15 (5e twin census 2026-12-27): unarmored_movement and ki_points are
                 // authored on EVERY Monk row (20/20 — explicit 0 at L1), so an absent
                 // face is a CORRUPT row: loud console.error + honest zero per face (the
                 // #11 shape — an explicit authored 0 stays silent via == null).
                 const { unarmoredMovementIncrease, maxFocusPoints } = readMonkResourceFaces(playerStats, classSpecific);
                 return {
                     martialArtsDie: validDie ? die : null,
                     unarmoredMovementIncrease,
                     maxFocusPoints,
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
          // gated #15 (5e twin census 2026-12-27): the 5e disk authors bardic_inspiration_die,
          // song_of_rest_die and magical_secrets_max_5 on EVERY Bard row (20/20 each —
          // explicit 0 at L1 for song/ms5), so an absent face is a CORRUPT row: loud
          // console.error + honest fall-through (the #11 bard twin shape). An explicit
          // authored 0 stays silent via == null; `?? null` keeps an authored 0 as 0 (the
          // disk's L1 face) and maps true absence to the honest null.
          const classSpecific = classLevel?.class_specific || {};
          const authoredBardicDie = classSpecific.bardic_inspiration_die;
          if (authoredBardicDie == null) {
              console.error('[classRules] getBardFeatures: refusing to fabricate — the level-matching class_levels entry authors no class_specific.bardic_inspiration_die (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredBardicDie, ')');
          }
          const authoredSongOfRestDie = classSpecific.song_of_rest_die;
          if (authoredSongOfRestDie == null) {
              console.error('[classRules] getBardFeatures: refusing to fabricate — the level-matching class_levels entry authors no class_specific.song_of_rest_die (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredSongOfRestDie, ')');
          }
          const authoredMagicalSecrets = classSpecific.magical_secrets_max_5;
          if (authoredMagicalSecrets == null) {
              console.error('[classRules] getBardFeatures: refusing to fabricate — the level-matching class_levels entry authors no class_specific.magical_secrets_max_5 (class:', playerStats.class?.name, 'level:', playerStats.level, 'raw:', authoredMagicalSecrets, ')');
          }
          return {
              bardicDie: authoredBardicDie ?? 0,
              songOfRestDie: authoredSongOfRestDie ?? null,
              magicalSecrets: authoredMagicalSecrets ?? null,
             subclassMagicalSecrets: getLoreMagicalSecrets(playerStats)
         };
     }
     }

export default classRules