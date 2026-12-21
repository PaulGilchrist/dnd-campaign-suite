import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js'
import { computeConditionEffects, getNetAttackMode, CONDITIONS_THAT_CANNOT_ACT } from '../../services/combat/conditions/conditionEffects.js'
import { hasElusiveFeature } from '../../services/combat/conditions/elusiveFeature.js'
import { getCombatSummary } from '../../services/encounters/combatData.js'
import { getDistanceFeet } from '../../services/rules/combat/rangeValidation.js'
import { isDistanceInRange } from '../../services/rules/combat/rangeCheck.js'
import { evaluateAutoExpression } from '../../services/combat/automation/automationService.js'
import { isCreatureWarded } from '../../services/automation/handlers/buffs/protectionFromEvilAndGoodHandler.js'
import { hasSeeInvisibleBuff } from '../../services/combat/buffs/sightBuffs.js'
import { getHolyAuraTargets } from '../../services/automation/handlers/buffs/holyAuraHandler.js'

// Merge save modifiers from active combat stances (e.g. Rage STR save advantage)
function buildStanceSaveModifiers(activeBuffs) {
    if (!Array.isArray(activeBuffs)) return [];
    return activeBuffs.filter(b => b.advantages?.length).flatMap(b =>
        b.advantages
            .filter(a => a.toLowerCase().includes('saves'))
            .map(a => {
                const abilityMatch = a.match(/^(\w{3})\s+saves/);
                return abilityMatch
                    ? { source: b.name, target: 'saving_throw', condition: 'stance_active', effect: 'advantage', abilities: [abilityMatch[1].toUpperCase()] }
                    : null;
            })
            .filter(Boolean)
    );
}

// Protection from Evil and Good: if already charmed/frightened by a warded creature,
// the target has Advantage on any new saving throw against the relevant effect
function buildPfeagSaveAdvantage(activeConditions, pfeagActive, playerStats) {
    if (!pfeagActive || !playerStats) return [];
    const hasCharmed = activeConditions.includes('charmed');
    const hasFrightened = activeConditions.includes('frightened');
    if (!hasCharmed && !hasFrightened) return [];
    return [{
        source: 'Protection from Evil and Good',
        target: 'saving_throw',
        condition: 'pfeag_save_advantage',
        effect: 'advantage',
    }];
}

function applyRerollKillSwitches(conditionEffects, playerStats, campaignName) {
    // Kill-switches for the once-per-rest reroll features must never disable the
    // Halfling Lucky trait (autoRerollCondition 'roll_equals_1' — unlimited, passive).
    const isHalflingLuckyReroll = conditionEffects.autoRerollCondition === 'roll_equals_1';
    const fanaticalFocusUsed = getRuntimeValue(playerStats.name, 'fanaticalFocusUsed', campaignName);
    if (fanaticalFocusUsed && conditionEffects.autoRerollForSaves && !isHalflingLuckyReroll) {
        conditionEffects.autoRerollForSaves = false;
        conditionEffects.autoRerollBonus = null;
    }
    const indomitableUses = Number(getRuntimeValue(playerStats.name, 'indomitableUses', campaignName) ?? 0);
    const indomitableMax = playerStats.level >= 17 ? 3 : playerStats.level >= 13 ? 2 : 1;
    if (indomitableUses >= indomitableMax && conditionEffects.autoRerollForSaves && !isHalflingLuckyReroll) {
        conditionEffects.autoRerollForSaves = false;
        conditionEffects.autoRerollBonus = null;
    }
    const strokeOfLuckUsed = getRuntimeValue(playerStats.name, 'strokeOfLuckUsed', campaignName);
    if (strokeOfLuckUsed && conditionEffects.strokeOfLuck) {
        conditionEffects.strokeOfLuck = false;
    }
}

// Warding Bond: +1 AC and +1 to all saving throws (only if within 60 feet)
function buffsHave(activeBuffs, predicate) {
    return Array.isArray(activeBuffs) && activeBuffs.some(predicate);
}

function hasBuffEffect(activeBuffs, effect) {
    return buffsHave(activeBuffs, b => b.effect === effect);
}

function normalizeExhaustion(storedExhaustion) {
    return typeof storedExhaustion === 'number' ? Math.min(6, Math.max(0, storedExhaustion)) : 0;
}

function buildAllSaveModifiers(playerStats, stanceSaveModifiers, pfeagSaveAdvantage, mageHandControlled) {
    return [...(playerStats?.saveModifiers || []), ...stanceSaveModifiers, ...pfeagSaveAdvantage]
        .filter(m => m.condition !== 'mage_hand_legerdemain' || mageHandControlled);
}

// Boolean activity flags (buff-effect lookups + runtime reads) feeding computeConditionEffects.
function computeConditionFlags(activeBuffs, playerStats, campaignName) {
    return {
        isRaging: buffsHave(activeBuffs, b => b.damageBonusExpression),
        shapeShiftActive: hasBuffEffect(activeBuffs, 'shape_shift'),
        isPeerlessAthlete: getRuntimeValue(playerStats?.name, 'peerlessAthleteActive', campaignName),
        isLargeFormActive: getRuntimeValue(playerStats?.name, 'largeFormActive', campaignName),
        // LANE GZ: truesight (True Seeing) subsumes See Invisibility —
        // shared predicate lives in combat/buffs/sightBuffs.
        seeInvisibilityActive: hasSeeInvisibleBuff(activeBuffs),
        isLivingLegendActive: getRuntimeValue(playerStats?.name, 'livingLegendActive', campaignName) === true,
        isElderChampionActive: getRuntimeValue(playerStats?.name, 'elderChampionActive', campaignName) === true,
        isHolyAuraActive: getHolyAuraTargets(playerStats?.name, campaignName),
        isProtectionFromPoisonActive: buffsHave(activeBuffs, b => b.name === 'Protection from Poison' && b.effect === 'protection_from_poison'),
        isTranceOfOrderActive: getRuntimeValue(playerStats?.name, 'tranceOfOrderActive', campaignName) === true,
    };
}

// Protection from Evil and Good: warded attacker has Disadvantage on attack rolls against the target.
function applyPfeagTargetDisadvantage(conditionEffects, playerStats, combatContext, campaignName) {
    const attackerName = combatContext.attackerName;
    if (!attackerName) return;
    const attackerCreature = combatContext.creatures?.find(c => c.name === attackerName);
    if (attackerCreature && isCreatureWarded(attackerCreature.type, playerStats.name, campaignName)) {
        conditionEffects.targetDisadvantageCount = (conditionEffects.targetDisadvantageCount || 0) + 1;
    }
}

// Elusive: no attack roll can have Advantage against you unless Incapacitated.
function applyElusive(conditionEffects, playerStats, activeConditions) {
    const isIncapacitated = activeConditions.some(c => CONDITIONS_THAT_CANNOT_ACT.has(c));
    if (hasElusiveFeature(playerStats) && !isIncapacitated) {
        conditionEffects.noAdvantageAgainst = true;
    }
}

// Advantage/disadvantage counting buffs: Reckless Attack, Blessing of the
// Trickster, buff-ally effects (e.g., Zealous Presence), Cloak of Shadows.
function applyAttackAdvantageBuffs(conditionEffects, activeBuffs) {
    // Reckless Attack: enemies have Advantage on attack rolls against you
    if (hasBuffEffect(activeBuffs, 'advantage_attacks_advantage_against')) {
        conditionEffects.targetAdvantageCount = (conditionEffects.targetAdvantageCount || 0) + 1;
    }
    // Blessing of the Trickster: Advantage on Dexterity (Stealth) checks
    const hasTricksterBlessing = hasBuffEffect(activeBuffs, 'advantage_on_stealth');
    if (hasTricksterBlessing) {
        conditionEffects.abilityCheckAdvantage = true;
        conditionEffects.abilityCheckAdvantageSkill = 'Stealth';
    }
    // Buff-ally effects (e.g., Zealous Presence): Advantage on attack rolls and saving throws
    const buffAllyActive = hasBuffEffect(activeBuffs, 'advantage_attacks_and_saves');
    if (buffAllyActive) {
        conditionEffects.attackAdvantageCount = (conditionEffects.attackAdvantageCount || 0) + 1;
        conditionEffects.saveAdvantageCount = (conditionEffects.saveAdvantageCount || 0) + 1;
    }
    // Cloak of Shadows: Invisibility grants attack advantage and target disadvantage
    const cloakOfShadowsActive = hasBuffEffect(activeBuffs, 'cloak_of_shadows');
    if (cloakOfShadowsActive) {
        conditionEffects.attackAdvantageCount = (conditionEffects.attackAdvantageCount || 0) + 1;
        conditionEffects.targetDisadvantageCount = (conditionEffects.targetDisadvantageCount || 0) + 1;
    }
    return { hasTricksterBlessing, buffAllyActive, cloakOfShadowsActive };
}

// Shield / Shield of Faith AC buff modifiers applied to conditionEffects.
function applyDefensiveShieldBuffs(conditionEffects, activeBuffs) {
    // Shield: +5 AC until start of next turn, immune to Magic Missile
    const shieldActive = hasBuffEffect(activeBuffs, 'shield');
    if (shieldActive) {
        conditionEffects.shieldAcBonus = 5;
        conditionEffects.magicMissileImmune = true;
    }
    // Shield of Faith: +2 AC for duration (Concentration, up to 10 minutes)
    const shieldOfFaithActive = hasBuffEffect(activeBuffs, 'shield_of_faith');
    if (shieldOfFaithActive) {
        conditionEffects.shieldOfFaithAcBonus = 2;
    }
    return { shieldActive, shieldOfFaithActive };
}

// Post-compute buff/feature modifiers applied to the base conditionEffects, in original order.
function applyPostComputeModifiers({ conditionEffects, activeBuffs, playerSummary, playerStats, combatContext, campaignName, pfeagActive, activeConditions }) {
    if (playerStats) {
        const speedHalvedTime = getRuntimeValue(playerStats.name, 'stunned_speedHalved', campaignName);
        if (speedHalvedTime) conditionEffects.speedHalved = true;
        if (conditionEffects.autoRerollBonus) {
            conditionEffects.autoRerollBonus = evaluateAutoExpression(conditionEffects.autoRerollBonus, playerStats);
        }
        applyRerollKillSwitches(conditionEffects, playerStats, campaignName);
    }
    const advantageBuffFlags = applyAttackAdvantageBuffs(conditionEffects, activeBuffs);
    const { hasTricksterBlessing, buffAllyActive, cloakOfShadowsActive } = advantageBuffFlags;
    const { shieldActive, shieldOfFaithActive } = applyDefensiveShieldBuffs(conditionEffects, activeBuffs);
    const { wardingBondAcBonus, wardingBondSaveBonus } = computeWardingBondBonuses(activeBuffs, playerSummary, playerStats, combatContext);
    // #477 family idiom, AC face (the save face below is the shape precedent):
    // the roll side folds ANY truthy warding_bond acBonus — getWardingBondAcBonus
    // takes the HIGHEST single bond's acBonus (owner ruling 2026-12-18, gated
    // addendum 11: MAX, not sum/first — concurrent bonds do not stack) and
    // hitResolution / DiceRollResult fold `|| 0` into the effective AC — so a
    // dialled/GM-stamped bond can be negative and is ALREADY in the roll's AC;
    // the sheet must stamp the SAME MAX value or the sheet AC and the roll
    // effective AC disagree. Truthy gate mirrors the roll readers' truthy
    // fold (zero stays hidden); the CharSummary badge + DiceRollResult label
    // consumers flip their >0 gates in the same change.
    if (wardingBondAcBonus) {
        conditionEffects.wardingBondAcBonus = wardingBondAcBonus;
    }
    // #450 family idiom (SavePromptModal buildBonusDetail canon): the roll readers
    // fold ANY truthy warding_bond saveBonus — a dialled/GM-stamped bond can be
    // negative — so this expression lane must render the negative fold too; the
    // old >0 gate hid a value the roll side includes (roll/display disagreement).
    // The truthy gate mirrors the roll readers' truthy fold (zero stays hidden).
    // TAGGED-TOKEN GRAMMAR (owner ruling 2026-12-18 SESSION 25 Wave 6): the
    // append carries the TRUE source on the token ({ source: 'Warding Bond',
    // expression: '<n>' }) so CharAbilities chips name the bond instead of
    // labelling every saveBonusExpression token [Warding Bond]. Token format
    // untouched — the VALUE selection is the MAX ruling of the same day
    // (gated addendum 11: "The highest AC is used from any single warding
    // bond"); concurrent bonds do not stack.
    // PER-TOKEN SCOPE (owner ruling #48/#909 — B3-12 documented shape): this
    // append deliberately carries NO abilities field — unscoped = ALL saves
    // by definition. The save_bonus producer's scoped tokens carry one; the
    // sheet's per-token-skip value lane applies field-absent tokens to every
    // ability. Do NOT add an abilities list here.
    if (wardingBondSaveBonus) {
        conditionEffects.saveBonusExpression = [
            ...(conditionEffects.saveBonusExpression || []),
            { source: 'Warding Bond', expression: String(wardingBondSaveBonus) },
        ];
    }
    // Alert: Other creatures don't gain advantage on attack rolls against you from being unseen
    if (playerStats?.unseenAttackerAdvantageNegate) {
        conditionEffects.noAdvantageAgainst = true;
    }
    // Protection from Evil and Good: warded creatures have Disadvantage on attack rolls against you
    if (pfeagActive && playerStats && combatContext) {
        applyPfeagTargetDisadvantage(conditionEffects, playerStats, combatContext, campaignName);
    }
    // Haste: Advantage on Dexterity saving throws
    const hasteActive = hasBuffEffect(activeBuffs, 'haste');
    if (hasteActive) {
        conditionEffects.saveAdvantageAbilities = [...(conditionEffects.saveAdvantageAbilities || []), 'DEX'];
    }
    if (playerStats) {
        applyElusive(conditionEffects, playerStats, activeConditions);
    }
    return { hasTricksterBlessing, buffAllyActive, cloakOfShadowsActive, shieldActive, shieldOfFaithActive, hasteActive, wardingBondAcBonus, wardingBondSaveBonus };
}

function isWardingBondInRange(buff, playerStats, combatContext) {
    const casterCreature = combatContext?.creatures?.find(c => c.name === buff.sourceCharacter);
    const targetCreature = combatContext?.creatures?.find(c => c.name === playerStats?.name);
    const distance = casterCreature && targetCreature ? getDistanceFeet(casterCreature.position, targetCreature.position) : null;
    return distance === null || isDistanceInRange(distance, 60);
}

// Owner ruling 2026-12-18 (gated addendum 11, verbatim): "They do not sum or
// take first. The highest AC is used from any single warding bond." Concurrent
// bonds do not stack — each face takes the MAX single-bond bonus (was: SUM).
// Truthy gates stay (zero stays hidden — the roll readers fold only truthy
// values); negatives compare honestly (the highest of {-1, -2} is -1).
function computeWardingBondBonuses(activeBuffs, playerSummary, playerStats, combatContext) {
    let wardingBondAcBonus = 0;
    let wardingBondSaveBonus = 0;
    for (const buff of activeBuffs) {
        if (buff.effect !== 'warding_bond' || !buff.sourceCharacter) continue;
        if (buff.sourceCharacter === playerSummary?.name) continue;
        if (!isWardingBondInRange(buff, playerStats, combatContext)) continue;
        if (buff.acBonus && (!wardingBondAcBonus || buff.acBonus > wardingBondAcBonus)) {
            wardingBondAcBonus = buff.acBonus;
        }
        if (buff.saveBonus && (!wardingBondSaveBonus || buff.saveBonus > wardingBondSaveBonus)) {
            wardingBondSaveBonus = buff.saveBonus;
        }
    }
    return { wardingBondAcBonus, wardingBondSaveBonus };
}

export function computeCharConditionEffects(playerSummary, playerStats, campaignName, activeBuffs) {
    const storedConditions = getRuntimeValue(playerSummary?.name, 'activeConditions', campaignName);
    const storedExhaustion = getRuntimeValue(playerSummary?.name, 'exhaustionLevel', campaignName);
    const exhaustionLevel = normalizeExhaustion(storedExhaustion);
    const activeConditions = Array.isArray(storedConditions) ? storedConditions : [];

    const stanceSaveModifiers = buildStanceSaveModifiers(activeBuffs);

    // Protection from Evil and Good: check if spell is active
    const pfeagActive = hasBuffEffect(activeBuffs, 'protection_from_evil_and_good');
    const pfeagSaveAdvantage = buildPfeagSaveAdvantage(activeConditions, pfeagActive, playerStats);
    // CLA-218: Mage Hand Legerdemain — the conditional_advantage saveModifier
    // (target ability_check, abilities DEX, condition mage_hand_legerdemain)
    // only applies while the spectral hand is being controlled (bonus action;
    // flag set by mageHandControlHandler, cleared at next-turn start by the
    // mage_hand_legerdemain turn-start consumer). Without the control flag the
    // modifier must be dropped — its condition matches no active condition, so
    // saveModifierApplies would otherwise fall through to an unconditional pass.
    const mageHandControlled = getRuntimeValue(playerStats?.name, 'mageHandControlled', campaignName) === true;
    const allSaveModifiers = buildAllSaveModifiers(playerStats, stanceSaveModifiers, pfeagSaveAdvantage, mageHandControlled);
    const allTargetEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) ?? [];
    const myTargetEffects = allTargetEffects.filter(te => te.target === (playerSummary?.name));
    const flags = computeConditionFlags(activeBuffs, playerStats, campaignName);
    const combatContext = getCombatSummary(campaignName);
    const conditionEffects = computeConditionEffects({
        conditions: activeConditions,
        saveModifiers: allSaveModifiers,
        targetEffects: myTargetEffects,
        isRaging: flags.isRaging,
        shapeShiftActive: flags.shapeShiftActive,
        isPeerlessAthlete: flags.isPeerlessAthlete,
        isLargeFormActive: flags.isLargeFormActive,
        combatContext,
        seeInvisibilityActive: flags.seeInvisibilityActive,
        attackerName: playerStats?.name,
        isLivingLegendActive: flags.isLivingLegendActive,
        isElderChampionActive: flags.isElderChampionActive,
        isElderChampionAttackerActive: false,
        holyAuraTargets: flags.isHolyAuraActive,
        isProtectionFromPoisonActive: flags.isProtectionFromPoisonActive,
        isTranceOfOrderActive: flags.isTranceOfOrderActive,
        hasPowerfulBuild: playerStats?.hasPowerfulBuild === true,
    });

    const { hasTricksterBlessing, buffAllyActive, cloakOfShadowsActive, shieldActive, shieldOfFaithActive, hasteActive, wardingBondAcBonus, wardingBondSaveBonus } =
        applyPostComputeModifiers({ conditionEffects, activeBuffs, playerSummary, playerStats, combatContext, campaignName, pfeagActive, activeConditions });

    const cannotAct = activeConditions.some(c => CONDITIONS_THAT_CANNOT_ACT.has(c));
    // SP-111: the Poisoned-by-Stinking-Cloud rider blocks Actions + Bonus
    // Actions but NOT Reactions — cannotActActions feeds CharActions /
    // CharBonusActions / CharSpells / CharSpecialActions; CharReactions keeps
    // the condition-only cannotAct.
    const cloudBlockTe = myTargetEffects.find(te => te && te.effect === 'no_action_and_bonus_action');
    const cannotActActions = cannotAct || conditionEffects.cannotAct === true || !!cloudBlockTe;
    const conditionAttackMode = getNetAttackMode(conditionEffects.attackAdvantageCount, conditionEffects.attackDisadvantageCount);
    const exhausted = 2 * exhaustionLevel;

    return {
        conditionEffects,
        cannotAct,
        cannotActActions,
        cannotActReason: cloudBlockTe ? (cloudBlockTe.reason || 'Can\'t take an Action or Bonus Action') : null,
        conditionAttackMode,
        isRaging: flags.isRaging,
        shapeShiftActive: flags.shapeShiftActive,
        shieldActive,
        shieldOfFaithActive,
        hasteActive,
        pfeagActive,
        cloakOfShadowsActive,
        buffAllyActive,
        hasTricksterBlessing,
        wardingBondAcBonus,
        wardingBondSaveBonus,
        exhaustionLevel,
        exhaustionPenalty: exhausted,
    };
}
