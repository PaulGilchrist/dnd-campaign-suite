import { evaluateAutoExpression, resolveNumericExpression } from './automationExpressions.js'
import { parseMagicItemName } from '../../rules/core/attackCalc.js'
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { getChosenRuntimeValue } from '../../automation/common/choiceStorage.js'
import { applyGreatWeaponFighting } from '../../rules/core/greatWeaponFighting.js'
import { markOncePerTurn } from '../../automation/common/oncePerTurn.js'
import { getCombatSummary } from '../../encounters/combatData.js'

/**
 * Check if playerStats has a passive automation matching type and effect.
 *
 * @param {Object} playerStats - PlayerStats object
 * @param {string} type - Automation type (e.g. 'passive_rule', 'passive_buff', 'passive_immunity')
 * @param {string} effect - Effect identifier
 * @returns {boolean}
 */
export function hasPassiveEffect(playerStats, type, effect) {
    if (!playerStats) return false;
    const passives = playerStats.automation?.passives || [];
    return passives.some(p => p.type === type && p.effect === effect);
}

// S65[c] (fixpass#1181, Class E — 2026-12-22): getPassiveBuffs was DELETED at
// this site — zero production callers at the 100%-sure bar. Census (repo-wide):
// the ONLY references were this definition + the automationService facade
// re-export (retired in the same change) + the coverage-list existence pin
// (automationService.core.test.js EXPECTED_SURFACE — migrated WITH an evidence
// record, not blessed, not silently dropped) + prose cites
// (class-feature-handlers.js:63/:71); NO file imports it, direct or via the
// facade. Git history: `git log --all -S 'getPassiveBuffs' --name-only` — every
// revision that ever contained it held it ONLY in automationPassives.js (the
// definition, both pre/post-split paths), the facade re-export, the prose cite
// (class-feature-handlers.js), and TEST files (automationPassives.test.js /
// automationService.*.test.js historical lanes, since retired) — NO production consumer module (rules/,
// hooks/, components/, handlers/) EVER referenced it in any revision; it lived
// solely as a facade-only export since birth (4e5e8777d). Its buildAttackInfo
// import (:7) died WITH it (sole consumer — the no-dead-code law: deletion is
// complete, no orphaned imports). The live passive rows ride the collector's
// SPECIAL_AUTOMATIONS + turnStartEffects surfaces — untouched.

/**
 * Collect available weapon mastery properties for a given weapon.
 * Combines the weapon's base mastery with any extra mastery from features
 * (e.g., Battering Roots grants Push/Topple in addition to the weapon's own mastery).
 * If a feature has replaceMastery (e.g., Tactical Master), the weapon's base mastery
 * is replaced with the replacement list instead of being used directly.
 * @param {string} weaponName - Name of the weapon (may include magic prefix)
 * @param {Object} playerStats - PlayerStats object with equipment + automation.passives
 * @returns {{ baseMastery: string|null, extraMasteries: string[] }}
 */
const CHOICE_MASTERY_NAMES = ['Push', 'Topple'];

function accumulateExtraMasteries(passive, acc) {
    if (!Array.isArray(passive.extraMastery)) return;
    for (const m of passive.extraMastery) {
        const bucket = CHOICE_MASTERY_NAMES.includes(m) ? acc.choiceMasteries : acc.extraMasteries;
        if (bucket === acc.choiceMasteries && passive.name) {
            acc.choiceFeatureName = passive.name;
        }
        if (!bucket.includes(m)) {
            bucket.push(m);
        }
    }
}

function accumulateMasteryChoice(passive, playerStats, acc) {
    if (passive.type !== 'weapon_mastery_choice' || !passive.masteryProperties) return;
    const chosenMastery = getChosenRuntimeValue(playerStats, passive.name, 'chosenMastery');
    if (chosenMastery && passive.masteryProperties.includes(chosenMastery)) {
        acc.extraMasteries.push(chosenMastery);
    }
}

function accumulateKindMastery(passive, playerStats, baseName, weapon, acc) {
    if (passive.type !== 'weapon_kind_mastery') return;
    const chosenWeapons = getRuntimeValue(playerStats.name, '_Weapon_Kind_Mastery_chosenWeapons');
    if (!Array.isArray(chosenWeapons) || !chosenWeapons.includes(baseName)) return;
    if (!passive.meleeOnly || weapon?.weapon_range === 'Melee') {
        acc.hasKindMasteryMatch = true;
    }
}

function accumulateMasteryPassive(passive, playerStats, baseName, weapon, acc) {
    accumulateExtraMasteries(passive, acc);
    if (Array.isArray(passive.replaceMastery) && passive.replaceMastery.length > 0) {
        acc.replaceMastery = passive.replaceMastery;
        acc.replaceFeatureName = passive.name || acc.replaceFeatureName;
    }
    accumulateMasteryChoice(passive, playerStats, acc);
    accumulateKindMastery(passive, playerStats, baseName, weapon, acc);
}

// Decide which mastery list the chooser modal should offer, which feature
// granted it, and whether baseMastery survives the kind-gate fallthrough.
function resolveMasteryOptions(acc, baseMastery) {
    if (acc.replaceMastery) {
        if (baseMastery) {
            // Tactical Master: only offer replacement when weapon has a usable mastery
            return { replaceMasteryOptions: acc.replaceMastery, featureName: acc.replaceFeatureName, baseMastery };
        }
        return { replaceMasteryOptions: null, featureName: null, baseMastery };
    }
    if (acc.choiceMasteries.length > 0) {
        return { replaceMasteryOptions: acc.choiceMasteries, featureName: acc.choiceFeatureName, baseMastery };
    }
    if (!acc.hasKindMasteryMatch) {
        return { replaceMasteryOptions: null, featureName: null, baseMastery: null };
    }
    return { replaceMasteryOptions: null, featureName: null, baseMastery };
}

export function collectWeaponMastery(weaponName, playerStats) {
    const { baseName } = parseMagicItemName(weaponName);
    const weapon = playerStats.equipment?.find(item => item.name === baseName);
    let baseMastery = weapon?.mastery || null;

    const acc = { extraMasteries: [], replaceMastery: null, choiceMasteries: [], hasKindMasteryMatch: false, replaceFeatureName: null, choiceFeatureName: null };
    const passives = playerStats.automation?.passives || [];
    for (const passive of passives) {
        accumulateMasteryPassive(passive, playerStats, baseName, weapon, acc);
    }

    // WM-008: kind-bucket gate. When the player has a weapon_kind_mastery passive,
    // the base mastery is only usable on weapons in the chosen kinds bucket — this
    // must be applied BEFORE the replaceMastery branch, otherwise Tactical Master
    // (replaceMastery) bypassed the gate and a non-chosen weapon (e.g. Shortbow with
    // chosenWeapons=['Shortsword']) kept its raw Vex mastery and auto-applied it.
    const hasKindGate = passives.some(p => p.type === 'weapon_kind_mastery');
    if (hasKindGate && !acc.hasKindMasteryMatch) {
        baseMastery = null;
    }

    const { replaceMasteryOptions, featureName, baseMastery: finalBaseMastery } = resolveMasteryOptions(acc, baseMastery);

    return {
        baseMastery: finalBaseMastery,
        extraMasteries: [...new Set(acc.extraMasteries)],
        replaceMasteryOptions: replaceMasteryOptions || null,
        choiceMasteries: acc.choiceMasteries.length > 0 ? acc.choiceMasteries : null,
        featureName: featureName || null,
    };
}

function describeHealingBonus(passive, bonus, requirePositive) {
    if (typeof bonus !== 'number' || isNaN(bonus)) return null;
    if (requirePositive && !(bonus > 0)) return null;
    return { name: passive.name, amount: bonus };
}

// FT-012: round-scoped once-per-turn latch read, mirroring checkOncePerTurn's
// stored-format semantics. markOncePerTurn stamps { round, activeCreature } on
// the holder's own store; re-arm happens when round > storedRound (the existing
// turn-start clears in Initiative.jsx / navigationHandlers also null the key).
function fortifiedHealthLatchBlocks(statsName, campaignName) {
    const stored = getRuntimeValue(statsName, '_fortifiedHealth_usedRound');
    if (!stored) return false;
    const currentRound = getCombatSummary(campaignName)?.round || 1;
    return !(currentRound > stored?.round);
}

// Effects 'bonus_healing' and 'fortified_health' are mutually exclusive on
// a single passive, so the branches never both fire for one entry.
// (The legacy 'max_hp_increase'+alsoSelfHealing byte retired in the
// no-legacy sweep 2026-11-16: Boon Of Fortitude authors 'fortified_health',
// and 'max_hp_increase' is the Tough feat's own live effect — never paired
// with alsoSelfHealing.)
function healingPassiveContribution({ passive, stats, slotLevel, campaignName, requirePositive }) {
    if (passive.type !== 'passive_rule') return null;
    if (passive.effect === 'bonus_healing' && passive.bonusExpression) {
        return describeHealingBonus(passive, evaluateAutoExpression(passive.bonusExpression, stats, undefined, undefined, slotLevel), requirePositive);
    }
    if (passive.effect === 'fortified_health' && passive.alsoSelfHealing?.extraHealingExpression) {
        if (passive.alsoSelfHealing.oncePerTurn && campaignName && fortifiedHealthLatchBlocks(stats.name, campaignName)) {
            return null;
        }
        return describeHealingBonus(passive, evaluateAutoExpression(passive.alsoSelfHealing.extraHealingExpression, stats), requirePositive);
    }
    return null;
}

export function resolveHealingBonuses(playerStats, _prof, _level, slotLevel, campaignName) {
    const passives = playerStats.automation?.passives || [];
    let totalBonus = 0;
    for (const passive of passives) {
        const contribution = healingPassiveContribution({ passive, stats: playerStats, slotLevel, campaignName, requirePositive: false });
        if (contribution) totalBonus += contribution.amount;
    }
    return totalBonus;
}

export function resolveHealingBonusesWithDetails(playerStats, { slotLevel, campaignName, targetStats }) {
    const passives = playerStats.automation?.passives || [];
    let totalBonus = 0;
    const details = [];
    const applyContribution = (stats, passive) => {
        const contribution = healingPassiveContribution({ passive, stats, slotLevel, campaignName, requirePositive: true });
        if (!contribution) return;
        totalBonus += contribution.amount;
        details.push(contribution);
    };
    for (const passive of passives) {
        applyContribution(playerStats, passive);
    }
    if (targetStats && targetStats !== playerStats) {
        const targetPassives = targetStats.automation?.passives || [];
        for (const passive of targetPassives) {
            applyContribution(targetStats, passive);
        }
    }
    return { totalBonus, details };
}

export async function markFortifiedHealthUsed(playerStats, campaignName) {
    return markOncePerTurn('Fortified Health', '_fortifiedHealth_usedRound', playerStats, campaignName);
}

// FT-012: spell-cast heal lanes (resolveGenericHeal) fold the passive OWNER's
// Fortified Health bonus (targetStats may differ from the caster). Mark the
// latch on every owner store whose passive actually fired this resolution —
// symmetric with healingPassiveContribution's read (stats.name per owner).
// The #966 legacy 'max_hp_increase' dual-literal retired with the no-legacy
// sweep (2026-11-16): the read lane accepts 'fortified_health' only, so the
// ownership match carries the same single literal.
export async function markFortifiedHealthUsedIfGranted(bonusDetails, casterStats, targetStats, campaignName) {
    if (!bonusDetails?.some(d => d.name === 'Fortified Health')) return;
    const seen = new Set();
    for (const stats of [casterStats, targetStats]) {
        if (!stats?.name || seen.has(stats.name)) continue;
        seen.add(stats.name);
        const owns = (stats.automation?.passives || []).some(p =>
            p.type === 'passive_rule' && p.effect === 'fortified_health' && p.alsoSelfHealing?.extraHealingExpression);
        if (!owns) continue;
        if (fortifiedHealthLatchBlocks(stats.name, campaignName)) continue;
        await markFortifiedHealthUsed(stats, campaignName);
    }
}

export function hasHealingMaximization(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'maximize_healing_dice');
}

export function hasHealingMaximizationForTarget(caster, targetName, campaignName) {
    if (hasHealingMaximization(caster)) return true;
    if (!targetName) return false;
    const effects = getRuntimeValue('campaign', 'targetEffects', campaignName);
    if (!Array.isArray(effects)) return false;
    return effects.some(te => te.effect === 'beacon_of_hope' && te.target === targetName);
}

export function hasRerollHealingOnes(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'reroll_healing_ones');
}

export function hasTacticalShift(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'tactical_shift_no_oa');
}

export function hasSpeedyOpportunityDisadvantage(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'opportunity_attacks_disadvantage');
}

export function hasSpeedyDifficultTerrainIgnore(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'ignore_difficult_terrain_on_dash');
}

export function isResistantToDamageType(playerStats, damageType) {
    const passives = playerStats.automation?.passives || [];
    return passives.some(p =>
        p.type === 'passive_immunity' &&
        Array.isArray(p.damageResistance) &&
        p.damageResistance.some(d => d.toLowerCase() === String(damageType).toLowerCase())
    );
}

export function hasIgnoreResistance(playerStats, damageType) {
    const passives = playerStats.automation?.passives || [];
    for (const passive of passives) {
        if (passive.type === 'passive_rule' && passive.effect === 'ignore_resistance') {
            const damageTypes = passive.damageTypes || [];
            if (damageTypes.length === 0) return true;
            if (damageTypes.some(dt => dt.toLowerCase() === String(damageType).toLowerCase())) {
                return true;
            }
        }
        if (passive.type === 'damage_type_choice' && passive.effect === 'elemental_adept') {
            const chosenType = getChosenRuntimeValue(playerStats, passive.name, 'chosenType');
            if (chosenType && chosenType.toLowerCase() === String(damageType).toLowerCase()) {
                return true;
            }
        }
    }
    return false;
}

export function hasMinDamage(playerStats, damageType) {
    const passives = playerStats.automation?.passives || [];
    for (const passive of passives) {
        if (passive.type === 'damage_type_choice' && passive.effect === 'elemental_adept' && passive.minDamage) {
            const chosenType = getChosenRuntimeValue(playerStats, passive.name, 'chosenType');
            if (chosenType && chosenType.toLowerCase() === String(damageType).toLowerCase()) {
                return true;
            }
        }
    }
    return false;
}

function gatedResistanceTypes(passive, playerStats) {
    if (passive.name === 'Stormborn') {
        const wrathActive = getRuntimeValue(playerStats.name, 'wrathOfTheSeaActive');
        if (!wrathActive) return [];
    }
    if (passive.name === 'Full of Stars') {
        const activeBuffs = getRuntimeValue(playerStats.name, 'activeBuffs') || [];
        const starryFormActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.name === 'Starry Form');
        if (!starryFormActive) return [];
    }
    return passive.damageTypes;
}

function landMappedResistance(passive, playerStats) {
    const runtimeLandType = getRuntimeValue(playerStats.name, '_circleOfTheLandType') || '';
    const landType = (runtimeLandType || playerStats.class?.major?.type || playerStats.class?.subclass?.type || '').toLowerCase().trim();
    if (landType && passive.landMappings[landType]) {
        return [passive.landMappings[landType]];
    }
    return [];
}

// CLA-336: active-gated type:'resistance' passives (Stormborn Cold/Lightning/
// Thunder while Wrath of the Sea is active) must resolve LIVE at hit-resolution.
// Gates mirror rulesFactory.getPlayerStats (the compute-time path never sees the
// wrathOfTheSeaActive toggle flip). 5e shares this function — 5e data's only
// type:'resistance' passive (Avatar of Battle) is always-on and emits ungated.
function passiveResistanceContribution(passive, playerStats) {
    if (passive.type === 'passive_immunity' && Array.isArray(passive.damageResistance)) {
        return passive.damageResistance;
    }
    if (passive.type === 'passive_buff' && Array.isArray(passive.resistances)) {
        return passive.resistances;
    }
    if (passive.type === 'damage_type_choice' && passive.effect === 'fiendish_resilience') {
        const chosenType = getChosenRuntimeValue(playerStats, passive.name, 'chosenType');
        return chosenType ? [chosenType] : [];
    }
    if (passive.type === 'resistance' && Array.isArray(passive.damageTypes)) {
        return gatedResistanceTypes(passive, playerStats);
    }
    if (passive.type === 'land_resistance' && passive.landMappings && typeof passive.landMappings === 'object') {
        return landMappedResistance(passive, playerStats);
    }
    return [];
}

export function getDamageResistances(playerStats) {
    const passives = playerStats.automation?.passives || [];
    const resistances = [];
    for (const passive of passives) {
        resistances.push(...passiveResistanceContribution(passive, playerStats));
    }
    return [...new Set(resistances)];
}

export function isResilientSphereActive(targetName, campaignName) {
    // Check activeBuffs (works for both 5e and 2024)
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    if (activeBuffs.some(b => b.effect === 'resilient_sphere')) return true;

    // Check targetEffects (2024 version)
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    if (targetEffects.some(te => te.effect === 'resilient_sphere' && te.target === targetName)) return true;

    return false;
}

export function getResilientSphereSource(targetName, campaignName) {
    const activeBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    const buff = activeBuffs.find(b => b.effect === 'resilient_sphere');
    if (buff?.sourceCharacter) return buff.sourceCharacter;

    // Check targetEffects for 2024 version
    const targetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    const te = targetEffects.find(te => te.effect === 'resilient_sphere' && te.target === targetName);
    return te?.source || null;
}

export function hasTruesight(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_buff', 'truesight');
}

export function hasFastWrestler(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_buff', 'fast_wrestler');
}

export function hasGreatWeaponFighting(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'great_weapon_fighting');
}

export function hasTwoWeaponFighting(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'two_weapon_fighting');
}

export function hasSomaticComponentWaiver(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_buff', 'somatic_component_waiver');
}

export function hasNaturallyStealthy(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'naturally_stealthy');
}

export function hasInterception(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'interception');
}

export function hasProtection(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'protection');
}

export function hasThrownWeaponFighting(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'thrown_weapon_fighting');
}

export function hasBlessedWarrior(playerStats) {
    return hasPassiveEffect(playerStats, 'passive_rule', 'blessed_warrior');
}

export function applyGreatWeaponFightingToDamage(rolls, playerStats) {
    if (!hasGreatWeaponFighting(playerStats)) {
        return rolls;
    }
    return applyGreatWeaponFighting(rolls);
}

function chosenResistanceGateAllows(auto, playerStats, damageType) {
    const playerName = playerStats.name;
    const campaignName = playerStats.campaignName;
    const chosenDamageType = getRuntimeValue(playerName, 'resistanceChosenDamageType', campaignName);
    if (!chosenDamageType || chosenDamageType.toLowerCase() !== String(damageType).toLowerCase()) {
        return false;
    }
    return !getRuntimeValue(playerName, 'resistanceUsedThisTurn', campaignName);
}

function resolveEntryReduction(auto, playerStats) {
    if (typeof auto.reduction === 'number') return auto.reduction;
    if (typeof auto.reductionExpression === 'number') return auto.reductionExpression;
    if (typeof auto.reductionExpression === 'string' && auto.reductionExpression) {
        return resolveNumericExpression(auto.reductionExpression, playerStats);
    }
    return 0;
}

function reductionApplies(auto, playerStats, damageType, isWearingHeavyArmor) {
    if (auto.type !== 'damage_reduction') return false;
    if (auto.reaction) return false;
    const damageTypes = auto.damageTypes || [];
    if (damageTypes.length > 0 && !damageTypes.some(dt => dt.toLowerCase() === String(damageType).toLowerCase())) {
        return false;
    }
    const condition = auto.condition || '';
    if (condition === 'wearing_heavy_armor' && !isWearingHeavyArmor) {
        return false;
    }
    if (auto.trigger === 'damage_taken_of_chosen_resistance_type') {
        return chosenResistanceGateAllows(auto, playerStats, damageType);
    }
    return true;
}

// Human label for a reduction entry — disk HAM rows carry the generic benefit
// name "Damage Reduction" under the Heavy Armor Master FEAT, so worn-armor
// provenance wins over auto.name (mirrors applyDamage's own FT-045 applied-log
// detection); named rows (automationPassives.test.js FT-045 fixture shape)
// keep their explicit name.
function reductionSourceLabel(auto) {
    if ((auto.condition || '') === 'wearing_heavy_armor') return 'Heavy Armor Master';
    if (auto.name) return auto.name;
    if (auto.trigger === 'damage_taken_of_chosen_resistance_type') return 'Resistance';
    return 'Damage Reduction';
}

// Same gate/resolution as getDamageReduction, plus the names of the entries
// that contributed (for damageBreakdown 'reduced' rows). total keeps the
// legacy null shape: null when nothing applies.
export function getDamageReductionDetails(playerStats, damageType, isWearingHeavyArmor) {
    if (!playerStats) return { total: null, sources: [] };
    const automation = playerStats.automation || {};
    const allAutomations = [...(automation.passives || []), ...(automation.reactions || []), ...(automation.specialActions || [])];
    let totalReduction = 0;
    const sources = [];
    for (const auto of allAutomations) {
        if (!reductionApplies(auto, playerStats, damageType, isWearingHeavyArmor)) continue;
        const reduction = resolveEntryReduction(auto, playerStats);
        if (typeof reduction === 'number' && reduction > 0) {
            totalReduction += reduction;
            sources.push(reductionSourceLabel(auto));
        }
    }
    return { total: totalReduction > 0 ? totalReduction : null, sources };
}

export function getDamageReduction(playerStats, damageType, isWearingHeavyArmor) {
    return getDamageReductionDetails(playerStats, damageType, isWearingHeavyArmor).total;
}
