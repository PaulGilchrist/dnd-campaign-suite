import { cloneDeep, uniqBy } from 'lodash';
import utils from '../ui/utils.js';
import { getSpellMaxLevel } from '../shared/spell-utils.js';
import { getSubModules } from './rules-core.js';
import { is2024, mergeAutomationSpecialActions, applyFeyShadowTouchedSpells, applyRulesType } from './rules-helpers.js';
import { getActions } from './rules-actions.js';
import { getProficiencies } from './rules-proficiencies.js';
import { getArmorClass } from './rules-armorClass.js';
import { getLanguages } from './rules-languages.js';
import { getMagicItems, applyMagicItemSaveBonuses, applyMagicItemAbilityScoreBonuses } from './rules-magicItems.js';
import { applyFightingStyleReactions5e, applyFightingStyleReactions2024, applyFightingStyleSpecialActions5e, applyFightingStyleSpecialActionsUniversal, addFightingStyleFeatFeatures, addBackgroundFeatures, sortActionArrays } from './rules-fightingStyles.js';
import { addHunterPreyAttack } from './rules-hunterPrey.js';
import { computeInitiative } from './rules-initiative.js';
import { computeSenses } from './rules-senses.js';
import { applyPowerfulBuild, applyHalflingNimbleness } from './core/raceTraits.js';
import { processManeuvers } from './core/maneuvers.js';
import { applyElfisLineageSpeed, applySpeedIncreasePassives } from './core/speedUtils.js';
import { renameMagicInitiateFeatures } from './core/magicSpells.js';
import { getCategories } from '../character/featureCategories.js';
import { normalizeCastingTime } from '../shared/castingTimeUtils.js';
import {
    collectAutomationFromFeatures,
    collectSaveModifiers,
    collectTurnStartEffects,
    getConditionImmunities,
    getConditionalImmunities,
    getEvasionEffects,
    getAllSaveProficiencies,
} from '../combat/automation/automationService.js';
import { reresolveAutomationUsesMax } from '../combat/automation/automationExpressions.js';
import { loadFeatData, loadSkills, loadWildMagicSurgeTable } from '../ui/dataLoader.js';
import { computeAllFeatBuffs } from '../character/featBuffService.js';

const byName = (a, b) => a.name.localeCompare(b.name);

function resortActionArrays(playerStats) {
    playerStats.actions = uniqBy(playerStats.actions, 'name').sort(byName);
    playerStats.bonusActions = uniqBy(playerStats.bonusActions, 'name').sort(byName);
    playerStats.reactions = uniqBy(playerStats.reactions, 'name').sort(byName);
    playerStats.specialActions = uniqBy(playerStats.specialActions, 'name').sort(byName);
    playerStats.characterAdvancement = uniqBy(playerStats.characterAdvancement, 'name').sort(byName);
}

function applyAbilityScoreFeatIncreases(playerStats, featBuffs) {
    const computedFeatIncreases = {};
    featBuffs.abilityScoreIncreases.forEach(inc => {
        if (inc.name && inc.name !== 'any') {
            const key = inc.name.toLowerCase();
            computedFeatIncreases[key] = (computedFeatIncreases[key] || 0) + (typeof inc.amount === 'number' ? inc.amount : 1);
        }
    });
    playerStats.abilities.forEach(ability => {
        const computed = computedFeatIncreases[String(ability.name).toLowerCase()] || 0;
        ability.featIncrease = Math.max(ability.featIncrease || 0, computed);
    });
}

async function applyProficiencyFeatBuffs(playerStats, featBuffs) {
    // Apply all_skills proficiency feat buffs to skillProficiencies
    const allSkillProfs = featBuffs.proficiencies.filter(p => p.name === 'all_skills' && p.type === 'skill');
    if (allSkillProfs.length > 0) {
        const skills = await loadSkills();
        const allSkillNames = skills.map(s => s.name);
        playerStats.skillProficiencies = [...new Set([...playerStats.skillProficiencies, ...allSkillNames])];
    }

    // Proficiency choice feat buffs (tool choices handled by toolLimits, skill/armor choices handled by wizard)
    // No placeholder strings are added to proficiencies — the user makes explicit choices elsewhere.

    // Apply expertise feat buffs (e.g., Keen Mind Lore Knowledge, Observant's Keen Observer)
    // The user's expertise choices are stored in formData.expertSkills and merged here.
    // The wizard enforces proficiency-first and feat-restricted skill lists.
    // Also support expertSkills field (wizard form field name) for both 5e and 2024
    if (playerStats.expertSkills && Array.isArray(playerStats.expertSkills)) {
        playerStats.expertSkills.forEach(s => {
            if (typeof s === 'string' && s.length > 0 && playerStats.expertise) {
                playerStats.expertise.push(s);
            }
        });
    }

    // Apply non-choice, non-skill proficiency feat buffs (e.g., Heavily Armored → Heavy Armor)
    const featNonChoiceProfs = featBuffs.proficiencies.filter(p => p.type === 'proficiency' && !p.isChoice);
    if (featNonChoiceProfs.length > 0) {
        let profs = playerStats.proficiencies;
        if (!Array.isArray(profs)) {
            console.error('rules: expected proficiencies to be an array for', playerStats.name);
            throw new Error('Missing array: proficiencies for ' + playerStats.name);
        }
        const existingProfs = new Set(profs);
        featNonChoiceProfs.forEach(fp => {
            if (fp.name && !existingProfs.has(fp.name)) {
                profs = [...profs, fp.name];
                existingProfs.add(fp.name);
            }
        });
        playerStats.proficiencies = profs;
    }
}

function initActionArrays(playerStats) {
    playerStats.actions = playerStats.actions || [];
    playerStats.bonusActions = playerStats.bonusActions || [];
    playerStats.reactions = playerStats.reactions || [];
    playerStats.specialActions = playerStats.specialActions || [];
    playerStats.characterAdvancement = playerStats.characterAdvancement || [];
    playerStats.expertise = playerStats.expertise || [];
    if (playerStats.class?.expertise) {
        playerStats.expertise = [...playerStats.expertise, ...playerStats.class.expertise];
    }
}

function applyFightingStyleEffects(playerStats) {
    applyFightingStyleReactions5e(playerStats);
    applyFightingStyleReactions2024(playerStats);
    applyFightingStyleSpecialActions5e(playerStats);
    applyFightingStyleSpecialActionsUniversal(playerStats);
    sortActionArrays(playerStats);
}

function findProcessedAttackRider(playerStats, name) {
    return (playerStats.automation?.passives || []).find(
        p => p.name === name && p.type === 'attack_rider'
    ) || (playerStats.automation?.actions || []).find(
        p => p.name === name && p.type === 'attack_rider'
    ) || (playerStats.automation?.bonusActions || []).find(
        p => p.name === name && p.type === 'attack_rider'
    ) || (playerStats.automation?.reactions || []).find(
        p => p.name === name && p.type === 'attack_rider'
    );
}

function nameIn(list, name) {
    return list.some(f => f.name === name);
}

function categorizeByCastingTime(playerStats, featFeature, featEntry, featureCategories, ct) {
    const name = featFeature.name;
    if (ct === '1 action' && !nameIn(playerStats.actions, name)) {
        playerStats.actions = [...playerStats.actions, featEntry];
    } else if (ct === '1 bonus action' && !nameIn(playerStats.bonusActions, name)) {
        playerStats.bonusActions = [...playerStats.bonusActions, featEntry];
    } else if (ct === '1 reaction' && !nameIn(playerStats.reactions, name)) {
        playerStats.reactions = [...playerStats.reactions, featEntry];
    } else if (ct === 'passive' && featureCategories.characterAdvancement.includes(name) && !nameIn(playerStats.characterAdvancement, name)) {
        playerStats.characterAdvancement = [...playerStats.characterAdvancement, featEntry];
    } else {
        playerStats.specialActions = [...playerStats.specialActions, featEntry];
    }
}

function replaceSpecialActionDescription(playerStats, featFeature, featEntry) {
    const existingIndex = playerStats.specialActions.findIndex(f => f.name === featFeature.name);
    if (existingIndex !== -1 && !playerStats.specialActions[existingIndex].description && featEntry.description) {
        playerStats.specialActions = [...playerStats.specialActions.slice(0, existingIndex), featEntry, ...playerStats.specialActions.slice(existingIndex + 1)];
    }
}

// No automation.casting_time — go to specialActions unless name matches a category
function categorizeByCategory(playerStats, featFeature, featEntry, featureCategories) {
    const name = featFeature.name;
    if (featureCategories.characterAdvancement.includes(name) && !nameIn(playerStats.characterAdvancement, name)) {
        playerStats.characterAdvancement = [...playerStats.characterAdvancement, featEntry];
    } else if (featureCategories.actions.includes(name) && !nameIn(playerStats.actions, name)) {
        playerStats.actions = [...playerStats.actions, featEntry];
    } else if (featureCategories.bonusActions.includes(name) && !nameIn(playerStats.bonusActions, name)) {
        playerStats.bonusActions = [...playerStats.bonusActions, featEntry];
    } else if (featureCategories.reactions.includes(name) && !nameIn(playerStats.reactions, name)) {
        playerStats.reactions = [...playerStats.reactions, featEntry];
    } else if (featFeature.isBonusAction && !nameIn(playerStats.bonusActions, name)) {
        // FT-047: bonus_action feat benefits without automation.casting_time
        // (e.g. Keen Mind "Quiet Study") were silently dropped by this
        // replace-only fallback. featBuffService tags them isBonusAction —
        // append them to Bonus Actions as informational no-roll rows.
        playerStats.bonusActions = [...playerStats.bonusActions, featEntry];
    } else {
        replaceSpecialActionDescription(playerStats, featFeature, featEntry);
    }
}

function categorizeFeatEntry(playerStats, featFeature, featEntry, featureCategories) {
    // Categorize by automation.casting_time
    const castingTime = featFeature.automation?.casting_time;
    if (castingTime) {
        categorizeByCastingTime(playerStats, featFeature, featEntry, featureCategories, normalizeCastingTime(castingTime));
    } else {
        categorizeByCategory(playerStats, featFeature, featEntry, featureCategories);
    }
}

// Add feat features to their proper action arrays based on casting_time for display
// Feat names are stored in the character's JSON and are sufficient to compute
// automation when playerStats are computed - feat features are NOT stored in
// formData.specialActions during character creation
function addFeatFeatures(playerStats, playerSummary, featFeatures, allFeatures) {
    if (featFeatures.length === 0) return;

    // Add feat features to allFeatures for automation processing
    featFeatures.forEach(featFeature => {
        if (!featFeature.name) return;
        allFeatures.push({
            name: featFeature.name,
            description: featFeature.description || '',
            type: featFeature.type || 'passive',
            source: 'feat',
            automation: featFeature.automation,
            featName: featFeature.featName,
        });
    });
    // Re-process automation with feat features included
    playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
    renameMagicInitiateFeatures(playerStats, playerSummary);
    mergeAutomationSpecialActions(playerStats);

    const featureCategories = getCategories(playerStats.rules || '5e');

    // Now create feat entries with processed automation (options instead of effects)
    for (const featFeature of featFeatures) {
        if (!featFeature.name) continue;

        // Look up the processed automation info from playerStats.automation
        // This ensures feat actions have 'options' (processed) instead of 'effects' (raw)
        const processedAutomation = findProcessedAttackRider(playerStats, featFeature.name);

        const featEntry = {
            name: featFeature.name,
            description: featFeature.description || '',
            type: featFeature.type || 'passive',
            source: 'feat',
            automation: processedAutomation || featFeature.automation,
            // FT-046: keep the originating feat name on the row so handlers can
            // resolve featAbilityChoices keys ("<Feat>-<idx>") — the benefit name
            // ("Bolstering Performance") never prefix-matches "Inspiring Leader-0".
            featName: featFeature.featName,
        };

        categorizeFeatEntry(playerStats, featFeature, featEntry, featureCategories);
    }
}

// Load feat data, apply ability-score/proficiency feat buffs, and merge feat
// features into allFeatures (mutated in place). See FT-047 idempotency note
// in applyAbilityScoreFeatIncreases.
async function applyFeatBuffs(playerStats, playerSummary, allFeatures) {
    const featData = await loadFeatData(is2024(playerStats, playerSummary) ? '2024' : '5e');
    const featBuffs = computeAllFeatBuffs(playerStats, featData);

    applyAbilityScoreFeatIncreases(playerStats, featBuffs);
    await applyProficiencyFeatBuffs(playerStats, featBuffs);

    const featFeatures = featBuffs.features;
    addFeatFeatures(playerStats, playerSummary, featFeatures, allFeatures);
}

function freeSpellAlreadyAdded(playerStats, predicate) {
    return (playerStats.automation?.specialActions || []).some(predicate);
}

// Add Magic Initiate level 1 spell free_spell features
function addMagicInitiateFreeCasts(playerStats) {
    const miInstances = playerStats.magicInitiateInstances || [];
    miInstances.forEach((inst, idx) => {
        if (!inst.level1Spell) return;
        const featureName = `Level 1 Spell [Instance ${idx + 1}]`;
        // Check if this specific spell is already in automation.specialActions
        const alreadyAdded = freeSpellAlreadyAdded(playerStats, a =>
            a.type === 'free_spell' &&
            (a.spell === inst.level1Spell || (Array.isArray(a.spell) && a.spell.includes(inst.level1Spell)))
        );
        if (alreadyAdded) return;
        const newFeature = {
            name: featureName,
            description: `Magic Initiate (${inst.class}): Cast ${inst.level1Spell} once for free. Recharges on long rest.`,
            type: 'free_spell',
            automation: {
                type: 'free_spell',
                spell: inst.level1Spell,
                name: featureName,
                uses: 1,
                recharge: 'long_rest',
            },
        };
        playerStats.specialActions.push(newFeature);
        playerStats.automation.specialActions.push({
            type: 'free_spell',
            spell: inst.level1Spell,
            name: featureName,
            uses: 1,
            recharge: 'long_rest',
        });
    });
}

// Add Fey Touched level 1 spell free_spell feature
function addFeyTouchedFreeCast(playerStats) {
    const ftSpell = playerStats.feyTouchedSpell;
    if (!ftSpell) return;
    const ftAlreadyAdded = freeSpellAlreadyAdded(playerStats, a =>
        a.type === 'free_spell' &&
        (a.spell === ftSpell || (Array.isArray(a.spell) && a.spell.includes(ftSpell)))
    );
    if (ftAlreadyAdded) return;
    const ftFeatureName = 'Fey Magic';
    const newFtFeature = {
        name: ftFeatureName,
        description: `Fey Touched: Cast ${ftSpell} once for free. Recharges on long rest.`,
        type: 'free_spell',
        automation: {
            type: 'free_spell',
            spell: ftSpell,
            name: ftFeatureName,
            uses: 1,
            recharge: 'long_rest',
        },
    };
    playerStats.specialActions.push(newFtFeature);
    playerStats.automation.specialActions.push({
        type: 'free_spell',
        spell: ftSpell,
        name: ftFeatureName,
        uses: 1,
        recharge: 'long_rest',
    });
}

// FT-070: Shadow Touched free casts — BOTH the chosen spell and Invisibility,
// one free cast PER SPELL per Long Rest (RAW: "cast each of these spells… can't
// cast that spell in this way again until you finish a Long Rest"). The entry is
// built with perSpellTracking so spellPreparationService consumes a per-spell
// counter (`_Shadow_Magic_<Spell>_freeCastCount`, CLA-308 naming) — the previous
// chosen-spell-only entry left Invisibility inert (slot always consumed) and a
// shared feature counter let either spell steal the other's free cast.
function addShadowTouchedFreeCasts(playerStats) {
    const stSpell = playerStats.shadowTouchedSpell;
    if (!stSpell) return;
    const stSpells = [...new Set([stSpell, 'Invisibility'])];
    const stAlreadyAdded = freeSpellAlreadyAdded(playerStats, a =>
        a.type === 'free_spell' && a.name === 'Shadow Magic'
    );
    if (stAlreadyAdded) return;
    const stFeatureName = 'Shadow Magic';
    const stAutomationEntry = {
        type: 'free_spell',
        spell: stSpells,
        name: stFeatureName,
        uses: 1,
        recharge: 'long_rest',
        perSpellTracking: true,
    };
    const newStFeature = {
        name: stFeatureName,
        description: `Shadow Touched: Cast ${stSpells.join(' or ')} once each for free. Recharges on long rest.`,
        type: 'free_spell',
        automation: stAutomationEntry,
    };
    playerStats.specialActions.push(newStFeature);
    playerStats.automation.specialActions.push(stAutomationEntry);
}

// THEME 2.5 (owner ruling 2026-12-21 — .opencode/plans/owner-rulings-2026-12-21.md
// item 2.5): the proficiency-lane unification fold. bonuses.proficiency_bonus
// (Ioun Stone of Mastery, +1) folds into playerStats.proficiency — called from
// the getPlayerStats trunk right after the magic-item catalog resolves, before
// EVERY proficiency consumer (getAbilities, getSpellAbilities, getAttacks, the
// cast lane) reads the one trunk field. Until this fold the stone was a
// zero-consumer RAW claim; the inline recomputers in abilityCalc/attackCalc/
// CharAbilities/useCharActionsBaseActions/SpellDetailPopup now read this field,
// so the +1 applies UNIFORMLY (saves, skills, weapon attacks, spell DCs, roll
// buttons). Validate-first fleet idiom: a non-numeric declaration is refused
// loudly with zero fold (no-fallback law). 5e getMagicItems returns null for an
// empty inventory — the canonical no-items shape, no fold.
function applyMagicItemProficiencyBonus(playerStats) {
    const magicItems = playerStats.inventory.magicItems;
    if (!magicItems) return;
    for (const item of magicItems) {
        const bonus = item.bonuses?.proficiency_bonus;
        if (bonus === undefined) continue; // no declaration — the normal catalog shape
        if (typeof bonus !== 'number') {
            console.error('rules: magic item declares a non-numeric proficiency_bonus —', item.name, bonus);
            continue;
        }
        playerStats.proficiency += bonus;
    }
}

const rules = {
     // === SHARED METHODS (identical in both rulesets) ===

    getAbilityLongName: utils.getAbilityLongName,
    getSpellMaxLevel,

    getSubModules,

    // === RULESET-SPECIFIC: getAbilities ===
    getAbilities: async (playerStats, playerSummary) => {
        const { abilityCalc } = getSubModules(playerStats, playerSummary);
        // #1256 COLLAPSED: identical-branch ternary no-op. The real split lives in
        // getSubModules (rules-core.js:23-25 selects abilityCalc vs abilityCalc2024;
        // genuine diffs: racial-bonus fold, saving_throw_proficiencies, CLA-265 orders).
        return abilityCalc.getAbilities(playerStats);
     },

      // === RULESET-SPECIFIC: getHitPoints ===
     getHitPoints: (playerStats, playerSummary) => {
         const { abilityCalc } = getSubModules(playerStats, playerSummary);
         // #1256 COLLAPSED: identical-branch ternary no-op; routing happens in
         // getSubModules (rules-core.js:24 — abilityCalc2024.getHitPoints parses
         // hit_point_die and reads class.major HP bonus vs 5e class.hit_die/subclass).
         return abilityCalc.getHitPoints(playerStats);
      },

     // === SHARED: getCarryingCapacity ===
     getCarryingCapacity: (playerStats) => {
         const { abilityCalc } = getSubModules(playerStats, null);
         // #1251 FIXED: was delegating to abilityCalc.getHitPoints, so rules.js:553
         // persisted carryingCapacity === HP for every character. Law: STR totalScore
         // x 15 x sizeMultiplier (public/data/ability-scores.json; core/carryingCapacity.js
         // shared re-export). #1256 COLLAPSED: the surviving is2024() ternary had
         // identical branches — both editions share the same capacity law via the
         // bundle (:24-25), matching the honest SHARED header. Direct call now.
         return abilityCalc.getCarryingCapacity(playerStats);
      },

     // === RULESET-SPECIFIC: getSpellAbilities ===
     getSpellAbilities: (allSpells, playerStats, playerSummary) => {
         const { spellCalc } = getSubModules(playerStats, playerSummary);
         return is2024(playerStats, playerSummary)
             ? spellCalc.getSpellAbilities(allSpells, playerStats, playerSummary)
             : spellCalc.getSpellAbilities(allSpells, playerStats);
      },

     // === RULESET-SPECIFIC: getAttacks ===
    getAttacks: (allEquipment, allSpells, playerStats, playerSummary) => {
        const { attackCalc } = getSubModules(playerStats, playerSummary);
        // #1256 COLLAPSED: identical-branch ternary no-op; getSubModules already
        // selects attackCalc vs attackCalc2024 (rules-core.js:27).
        return attackCalc(allEquipment, allSpells, playerStats);
     },

    // === SHARED: getProficiencesChoiceCount (ruleset-specific) ===
    getProficiencyChoiceCount: (playerStats, skills, playerSummary) => {
        const { proficiencyUtils: pu } = getSubModules(playerStats, playerSummary);
        return pu.getProficiencyChoiceCount(playerStats, skills);
     },

    // === Delegate to extracted modules ===
    getActions,
    getProficiencies,
    getArmorClass,
    getLanguages,
    getMagicItems,

    // === SHARED: getPlayerStats ===
    getPlayerStats: async ({ allClasses, allEquipment, allMagicItems, allRaces, allSpells, playerSummary }) => {
        const playerStats = cloneDeep(playerSummary);

        // Read Fey Touched and Shadow Touched spells from runtime store
        applyFeyShadowTouchedSpells(playerStats);

        // Preserve rules type for downstream dispatch
        applyRulesType(playerStats, playerSummary);

        playerStats.proficiency = Math.floor((playerSummary.level - 1) / 4 + 2);

        const { classRules: cr, raceRules: rr } = getSubModules(playerStats, playerSummary);

          playerStats.class = cr.getClass(allClasses, playerSummary);
          playerStats.wildMagicSurgeTable = await loadWildMagicSurgeTable();
          playerStats.race = rr.getRace(allRaces, playerSummary);
          applyPowerfulBuild(playerStats);
          applyHalflingNimbleness(playerStats);
          playerStats.inventory.magicItems = getMagicItems(allMagicItems, playerSummary, playerStats);

        // THEME 2.5 (owner ruling 2026-12-21, item 2.5): fold the magic-item
        // bonuses.proficiency_bonus (Ioun Stone of Mastery) into the trunk
        // proficiency HERE — right after the catalog resolves, before every
        // consumer reads it. The fold body lives in applyMagicItemProficiencyBonus
        // (module-level above); the single call here keeps getPlayerStats under the
        // max-statements cap.
        applyMagicItemProficiencyBonus(playerStats);

        // Shared (owner ruling 2026-12-18, test-maintain-gated.md Wave 6 — the
        // 5e catalog gap): store the equipment catalog for BOTH rulesets.
        // playerStats.equipment is the catalog the Fast Movement armor gates
        // (no_armor_no_shield / no_heavy_armor) and the other equipment
        // consumers resolve against; the former 2024-only assignment left every
        // 5e gate vacuously false (allEquipment = [] for 5e).
        playerStats.equipment = allEquipment;

        initActionArrays(playerStats);

            [playerStats.actions, playerStats.bonusActions, playerStats.reactions, playerStats.specialActions, playerStats.characterAdvancement] = getActions(playerStats, playerSummary);

        // Apply fighting style reactions and special actions, then sort all action arrays
        applyFightingStyleEffects(playerStats);

        const allFeatures = [
            ...playerStats.actions,
            ...playerStats.bonusActions,
            ...playerStats.reactions,
            ...playerStats.specialActions,
            ...playerStats.characterAdvancement,
          ];

        // 2024: add background features to automation (e.g., Hermit's Wit)
        if (is2024(playerStats, playerSummary)) {
            await addBackgroundFeatures(playerStats, allFeatures);

            // 2024: Add fighting style feat features to allFeatures so their passive_buff automation is collected
            await addFightingStyleFeatFeatures(playerStats, allFeatures);
        }

          playerStats.automation = collectAutomationFromFeatures(allFeatures, playerStats);
          mergeAutomationSpecialActions(playerStats);
        playerStats.saveModifiers = collectSaveModifiers(allFeatures);
        playerStats.evasionEffects = getEvasionEffects(allFeatures);
      playerStats.automationConditionImmunities = getConditionImmunities(allFeatures);
       playerStats.automationConditionalImmunities = getConditionalImmunities(allFeatures);
       playerStats.turnStartEffects = collectTurnStartEffects(allFeatures);
         [playerStats.languagesAllowed, playerStats.languages] = getLanguages(playerStats, playerSummary);
         [playerStats.proficienciesAllowed, playerStats.proficiencies] = getProficiencies(playerStats, false, playerSummary);
         [playerStats.skillProficienciesAllowed, playerStats.skillProficiencies] = getProficiencies(playerStats, true, playerSummary);

      // Clean up any leftover placeholder proficiency entries from previous saves
      // (e.g., "1 from: Arcana, History" for skill expertise, "3 from: Musical Instruments" for Musician feat)
      if (Array.isArray(playerStats.proficiencies)) {
          playerStats.proficiencies = playerStats.proficiencies.filter(p => {
              if (typeof p !== 'string') return true;
              return !/^(\d+) from: (.+)$/.test(p);
          });
      }

      // Apply feat buffs to ability featIncrease before computing abilities.
      // FT-047: the Edit wizard ALREADY persists feat ASIs into the stored
      // featIncrease (useWizardFeatBuffs.js) — accumulating the recomputed
      // increases on top double-applied them (Keen Mind INT 17→19). Reconcile
      // idempotently: each ability's featIncrease becomes the MAX of the
      // stored value and the total computed from feats[], so re-loading a
      // saved character applies an ASI exactly once while characters whose
      // JSON predates feat persistence still receive their computed increases.
      await applyFeatBuffs(playerStats, playerSummary, allFeatures);

      // CLA-396: Recompute save proficiencies unconditionally — allFeatures is
      // complete (class/subclass/racial/background pushed earlier, feat features
      // pushed above). Gating on featFeatures.length silently dropped every
      // feature-based save grant (e.g. Iron Mind) for zero-feat characters.
      playerStats.saveProficiencies = getAllSaveProficiencies(allFeatures, playerStats);

      addMagicInitiateFreeCasts(playerStats);
      addFeyTouchedFreeCast(playerStats);
      addShadowTouchedFreeCasts(playerStats);

      // Re-sort all action arrays after feat features are merged
      resortActionArrays(playerStats);

      await processManeuvers(playerStats, playerSummary, allFeatures, collectAutomationFromFeatures, mergeAutomationSpecialActions);

      resortActionArrays(playerStats);
      playerStats.saveModifiers = collectSaveModifiers(allFeatures);
      // CLA-209: Add Powerful Build grapple escape advantage after the FINAL saveModifiers
      // collection — any earlier push is clobbered by the re-collection above.
      if (playerStats.hasPowerfulBuild && Array.isArray(playerStats.saveModifiers)) {
          playerStats.saveModifiers.push({
              source: 'Powerful Build',
              target: 'ability_check',
              condition: 'powerful_build_grapple_escape',
              effect: 'advantage',
              abilities: ['STR'],
          });
      }

  playerStats.allFeatures = allFeatures;

  playerStats.abilities = await rules.getAbilities(playerStats, playerSummary);
  // THEME 2.1 (owner rulings 2026-12-21): magic items declaring
  // bonuses.ability_score_set / bonuses.ability_score_increase fold into
  // totalScore HERE — between getAbilities and the save-bonus fold. ORDER
  // MATTERS: the score fold re-derives save from scratch, then
  // applyMagicItemSaveBonuses stacks on the re-derived base (the reverse
  // order would clobber the stacking bonus; a later placement would miss the
  // HP flow-through — getHitPoints reads the CON bonus below).
  applyMagicItemAbilityScoreBonuses(playerStats);
  // B1-7 (test-maintain-adjudications.md): magic items declaring
  // bonuses.saving_throw_bonus fold into every ability's save — the save-side
  // twin of the shared AC lane (applyProtectionItems, W2(a) ruling 2026-12-18;
  // both rulesets, one shared consumer, ungated).
  applyMagicItemSaveBonuses(playerStats);
  // CLA-229: automation was collected at :171/:266 with abilities not yet
  // computed, so uses_expression pools (Misty Wanderer, Steps of the Fey,
  // every `uses_expression` free-cast family) baked usesMax at the min-1
  // floor. Re-resolve those expressions now that ability bonuses exist.
  // Runs after the CLA-209 saveModifiers push — order-independent.
  reresolveAutomationUsesMax(playerStats);
  playerStats.hitPoints = rules.getHitPoints(playerStats, playerSummary);
  playerStats.carryingCapacity = rules.getCarryingCapacity(playerStats);
  playerStats.speed = applyElfisLineageSpeed(playerStats, playerSummary);
  playerStats.speed = applySpeedIncreasePassives(playerStats);
  computeInitiative(playerStats);
  [playerStats.armorClass, playerStats.armorClassFormula] = getArmorClass(allEquipment, playerStats, playerSummary);
  playerStats.spellAbilities = rules.getSpellAbilities(allSpells, playerStats, playerSummary);
   playerStats.attacks = rules.getAttacks(allEquipment, allSpells, playerStats, playerSummary);

   // Add Hunter's Prey bonus action attack if the player has the Hunter class
   addHunterPreyAttack(playerStats);


   // 2024-specific: senses set later (override), 5e-specific: immunities/resistances
   computeSenses(playerStats, playerSummary);

  return playerStats;
 }
};

export default rules;
