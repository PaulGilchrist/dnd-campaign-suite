import rulesFactory from '../../../services/rules/rulesFactory.js'
import { parseMagicItemName } from '../../../services/rules/core/attackCalc.js'
import { getProtectionFromEnergyDamageType } from '../../../services/automation/handlers/buffs/protectionFromEnergyHandler.js'
import { getResistanceDamageType } from '../../../services/automation/handlers/buffs/resistanceHandler.js'
import { getStoneSkinDamageTypes } from '../../../services/automation/handlers/buffs/stoneSkinHandler.js'
import { getActiveBuffs } from '../../../services/combat/buffs/buffService.js'
import { hasSeeInvisibleBuff, hasTrueSeeingBuff } from '../../../services/combat/buffs/sightBuffs.js'
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js'
import { resolveBarkskinAcFloor } from '../../../hooks/combat/targetAcComputation.js'
import { elfishLineageSpeedBonus } from '../../../services/automation/handlers/class-other/elfishLineageHandler.js'
import { isRageActive } from '../../../services/shared/isRageActive.js'

// CLA-099 family: these carry their OWN flySpeed number and must not be
// stomped by the generic walk-speed fly seam. wind_walk joins it (WW1): the
// gaseous form flies 300 ft, not at walk speed.
const NON_GENERIC_FLY_EFFECTS = ['fly_speed_20_hover', 'telekinetic_leap', 'avenging_angel_flight', 'dragon_wings', 'wind_walk']

const RAGE_RESISTANCE_BUFF_NAMES = ['Rage', 'Rage of the Wilds', 'Rage of the Gods', 'Superior Defense']

const LATER_RESISTANCE_BUFF_NAMES = [
    'Aura of Life', 'Aura of Purity', 'Feign Death', "Heroes' Feast",
    'Protection from Poison', 'Stone Skin'
]

const CONDITION_IMMUNITY_BUFF_NAMES = ['Calm Emotions', 'Feign Death', "Heroes' Feast", 'Heroism', 'Faerie Fire']

function isGenericFlyBuff(buff) {
    return !!buff.flySpeed && !NON_GENERIC_FLY_EFFECTS.includes(buff.effect)
}

function computeFlyBuffInfo(activeBuffs) {
    // CLA-099: dragon_wings is non-generic (own flySpeed) but must surface its
    // own named badge, same as the Draconic Flight precedent (CLA-096).
    const flyBuff = Array.isArray(activeBuffs)
        ? activeBuffs.find(b => b.effect === 'fly_speed_equals_walk_speed' || b.effect === 'dragon_wings' || b.effect === 'wind_walk' || isGenericFlyBuff(b))
        : null
    return { flyBuffActive: !!flyBuff, flyBuffName: flyBuff?.name || '' }
}

function isShapeShiftBuff(buff) {
    return buff.effect === 'shape_shift' || buff.effect === 'large_form'
}

// Circle Forms AC override: 13 + WIS modifier when shape_shift is active for Circle of the Moon
function computeCircleFormsACOverride(playerStats, activeBuffs) {
    const isMoonDruid = playerStats.class?.major?.name === 'Circle of the Moon' || playerStats.class?.subclass?.name === 'Circle of the Moon'
    if (!isMoonDruid || !(Array.isArray(activeBuffs) && activeBuffs.some(isShapeShiftBuff))) return null
    const wis = playerStats.abilities.find(a => a.name === 'Wisdom')
    return 13 + (wis?.bonus ?? 0)
}

// CLA-118: race JSON alone misses the 2024 Elfish Lineage ladder grant (the
// Wood Elf option carries speedBonus 5, not an absolute subrace speed), so
// the sheet lane adds the same grant rules.js applies to playerStats.speed.
export function getBaseSpeed(playerStats, campaignName) {
    const raceSpeed = playerStats.race?.subrace?.speed ?? playerStats.race?.speed
    if (raceSpeed == null) {
        console.error('[charSummaryCalc] no race speed on playerStats.race for', playerStats.name)
        return 0
    }
    return raceSpeed + elfishLineageSpeedBonus(playerStats, campaignName)
}

// Check if character is wearing armor or wielding a shield (for Unarmored Movement)
function computeHasArmorOrShield(playerStats) {
    const equippedItems = playerStats.inventory?.equipped || []
    const allEquipment = playerStats.equipment || []
    for (const itemName of equippedItems) {
        const baseName = parseMagicItemName(itemName).baseName
        const item = allEquipment.find(eq => eq.name === baseName)
        if (item && item.equipment_category === 'Armor') return true
        if (baseName === 'Shield') return true
    }
    return false
}

function applyClassSpeedBonuses(playerStats, speed, hasArmorOrShield) {
    if (playerStats.class.name === 'Monk') {
        const { classRules: cr } = rulesFactory.getRules(playerStats)
        if (typeof cr.getUnarmoredMovementIncrease === 'function') {
            const unarmoredMovementIncrease = cr.getUnarmoredMovementIncrease(playerStats)
            if (!hasArmorOrShield) speed += unarmoredMovementIncrease
        }
    }
    if (playerStats.class.name === 'Barbarian') {
        // #18 family (adjudication 2026-12-27): the index read class_levels[level-1]
        // MISSED the level-matching row on sparse shapes — a healthy 5e Barbarian's
        // Unarmored Movement silently vanished from the Speed row. The fleet .find
        // idiom reads the row BY LEVEL. The 5e disk authors
        // class_specific.unarmored_movement on every Barbarian row (20/20, explicit
        // 0s at lv1-4 / 10 at lv5+), so an absent face on a 5e row is a CORRUPT
        // row, not a grant: loud console.error + honest 0. The 2024 disk authors
        // the field NOWHERE (the 2024 ruleset has no Unarmored Movement for the
        // class — 0 hits across public/data/2024/classes.json), so its absence is
        // rule-defined: honest 0, no sound.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level)
        let unarmoredMovement = 0
        if (playerStats.rules !== '2024') {
            const authored = classLevel?.class_specific?.unarmored_movement
            if (authored == null) {
                console.error('[charSummaryCalc] Refusing Barbarian unarmored movement — 5e class row authors no unarmored_movement:', playerStats.name, playerStats.level)
            } else {
                unarmoredMovement = authored
            }
        }
        if (!hasArmorOrShield) speed += unarmoredMovement
    }
    return speed
}

function isWearingHeavyArmor(playerStats) {
    if (playerStats.equipment) {
        return playerStats.equipment.find(eq => playerStats.inventory.equipped?.includes(eq.name) && eq.armor_category === 'Heavy')
    }
    return playerStats.armorClassFormula?.includes('Heavy') || false
}

function passiveSpeedContribution(playerStats, passive, hasArmorOrShield) {
    if (passive.type !== 'passive_buff') return 0
    if (passive.effect === 'speed_bonus') {
        const bonus = passive.bonusExpression ? parseInt(passive.bonusExpression, 10) : 10
        // Guard like speed_increase below: a malformed expression must never
        // leak NaN into the displayed speed (found via PassiveEffects tests).
        if (isNaN(bonus)) return 0
        if (passive.condition === 'no_heavy_armor') return isWearingHeavyArmor(playerStats) ? 0 : bonus
        if (passive.condition === 'no_armor_no_shield') return hasArmorOrShield ? 0 : bonus
        return 0
    }
    if (passive.effect === 'speed_increase' && passive.bonusExpression) {
        const bonus = parseInt(passive.bonusExpression, 10)
        return isNaN(bonus) ? 0 : bonus
    }
    return 0
}

// Apply passive_buff speed_bonus / speed_increase effects (e.g., Fast Movement: +10 speed without heavy armor)
function computePassiveSpeedBonus(playerStats, hasArmorOrShield) {
    let buffSpeedBonus = 0
    for (const passive of playerStats.automation?.passives || []) {
        buffSpeedBonus += passiveSpeedContribution(playerStats, passive, hasArmorOrShield)
    }
    return buffSpeedBonus
}

function applySpeedConditions(speed, conditionEffects, exhaustionLevel) {
    let result = Math.max(0, speed - (5 * exhaustionLevel))
    if (conditionEffects?.speedZero) return 0
    if (conditionEffects?.speedHalved) result = Math.floor(result / 2)
    if (conditionEffects?.speedReduction) result = Math.max(0, result - conditionEffects.speedReduction)
    return result
}

function resistancesFromBuffs(activeBuffs, matches) {
    if (!Array.isArray(activeBuffs)) return []
    return activeBuffs.filter(b => matches(b) && b.resistanceTypes?.length).flatMap(b => b.resistanceTypes)
}

function conditionImmunitiesFromBuff(activeBuffs, name) {
    if (!Array.isArray(activeBuffs)) return []
    return (activeBuffs.find(b => b.name === name)?.conditionImmunity || []).map(c => String(c).toLowerCase())
}

function singleToArray(value) {
    return value ? [value] : []
}

function collectElementalAdeptTypes(playerStats, campaignName) {
    return (playerStats.automation?.passives || [])
        .filter(p => p.type === 'damage_type_choice' && p.effect === 'elemental_adept')
        .map(p => {
            const key = '_' + (p.name || '').replace(/\s+/g, '_') + '_chosenType'
            return getRuntimeValue(playerStats.name, key, campaignName)
        })
        .filter(Boolean)
}

function collectRageConditionalImmunities(playerStats, activeBuffs) {
    if (!Array.isArray(activeBuffs) || !isRageActive(activeBuffs)) return []
    return (playerStats.automationConditionalImmunities || [])
        .filter(ci => ci.requiresActive === 'Rage')
        .flatMap(ci => ci.immunities || [])
}

function computeResistances(playerStats, activeBuffs, campaignName, auraComboEffects) {
    const auraFx = auraComboEffects || {}
    const stormbornResistances = (playerStats.automation?.passives || [])
        .filter(p => p.type === 'resistance' && p.name === 'Stormborn')
        .flatMap(p => p.damageTypes || [])

    const wrathOfTheSeaActive = getRuntimeValue(playerStats.name, 'wrathOfTheSeaActive', campaignName)
    const stormbornResistancesActive = wrathOfTheSeaActive && stormbornResistances.length > 0
        ? stormbornResistances
        : []

    const epitomeResistanceType = getRuntimeValue(playerStats.name, 'epitomeResistanceType', campaignName)
    const fiendishResilienceType = getRuntimeValue(playerStats.name, '_Fiendish_Resilience_chosenType', campaignName)
    const boonEnergyResistanceTypes = getRuntimeValue(playerStats.name, '_Energy_Resistances_chosenTypes', campaignName) || []

    const elementalAdeptTypes = collectElementalAdeptTypes(playerStats, campaignName)

    const rageConditionalImmunities = collectRageConditionalImmunities(playerStats, activeBuffs)

    const resistanceDamageType = getResistanceDamageType(playerStats.name, campaignName)
    const protectionFromEnergyDamageType = getProtectionFromEnergyDamageType(playerStats.name, campaignName)
    const stoneSkinDamageTypes = getStoneSkinDamageTypes(playerStats.name, campaignName) || []

    const allImmunities = [...new Set([
        ...(playerStats.immunities || []),
        ...(auraFx.immunities || []),
        ...(playerStats.automationConditionImmunities || []),
        ...rageConditionalImmunities,
        ...CONDITION_IMMUNITY_BUFF_NAMES.map(name => conditionImmunitiesFromBuff(activeBuffs, name)).flat()
    ])]

    const rageResistances = RAGE_RESISTANCE_BUFF_NAMES.map(name => resistancesFromBuffs(activeBuffs, b => b.name === name)).flat()
    const laterResistances = LATER_RESISTANCE_BUFF_NAMES.map(name => resistancesFromBuffs(activeBuffs, b => b.name === name)).flat()

    const allResistances = [...new Set([
        ...(playerStats.resistances || []),
        ...(auraFx.resistances || []),
        ...stormbornResistancesActive,
        ...rageResistances,
        ...singleToArray(epitomeResistanceType),
        ...singleToArray(fiendishResilienceType),
        ...singleToArray(resistanceDamageType),
        ...singleToArray(protectionFromEnergyDamageType),
        ...boonEnergyResistanceTypes,
        ...elementalAdeptTypes,
        ...laterResistances,
        ...stoneSkinDamageTypes,
        ...resistancesFromBuffs(activeBuffs, b => b.effect === 'warding_bond'),
        // LANE WW2 W1: Wind Walk's disk resistanceTypes byte rides the buff
        // stamp (applyDamage addBuffResistances consumes it mechanically); the
        // sheet DISPLAY folds it like the Starry Form/warding_bond effect-keyed
        // siblings — no new token, the established damage-type grammar.
        ...resistancesFromBuffs(activeBuffs, b => b.effect === 'wind_walk'),
        ...resistancesFromBuffs(activeBuffs, b => b.name === 'Starry Form')
    ])]

    return {
        allImmunities, allResistances,
        auraResistances: auraFx.resistances || [],
        auraResistanceSource: auraFx.resistanceSource || null,
        heroesFeastResistances: resistancesFromBuffs(activeBuffs, b => b.name === "Heroes' Feast"),
        heroesFeastConditionImmunities: conditionImmunitiesFromBuff(activeBuffs, "Heroes' Feast"),
        wrathOfTheSeaActive
    }
}

const buffEffectHandlers = new Map([
    ['fly_speed_equals_walk_speed', (buff, acc) => { acc.hasFlySpeedBuff = true }],
    ['fly_speed_20_hover', (buff, acc) => { acc.flySpeed = 20; acc.starryFormHover = true }],
    ['telekinetic_leap', (buff, acc) => { acc.flySpeed = buff.flySpeed }],
    ['avenging_angel_flight', (buff, acc) => { acc.flySpeed = buff.flySpeed || 60 }],
    ['speed_boost', (buff, acc) => { if (buff.speedBonus) acc.buffSpeedBonus += buff.speedBonus }],
    ['large_form', (buff, acc) => { acc.buffSpeedBonus += 10 }],
    ['mage_armor', (buff, acc) => { acc.mageArmorActive = true; acc.mageArmorAc = buff.baseAc || 13 }],
    ['shield', (buff, acc) => { acc.shieldAcBonus = 5 }],
    ['barkskin', (buff, acc) => { acc.barkskinActive = true }],
    ['defensive_duelist', (buff, acc) => { if (buff.acBonus) acc.defensiveDuelistBonus += buff.acBonus }],
    ['ice_walk', (buff, acc) => { acc.iceWalkActive = true }],
    ['glistening_flight', (buff, acc) => { acc.hasFlySpeedBuff = true; acc.glisteningFlightHover = true }],
    ['dragon_wings', (buff, acc) => { acc.flySpeed = buff.flySpeed || 60; acc.dragonWingsHover = true }],
    // LANE WW1 (W-WALK sanction 2026-11-30): gaseous cloud form — Fly Speed
    // rides the buff stamp (disk 300); hover is authored on the 2024 row ONLY
    // (5e prose has no hover clause — prose law, windWalkHandler header).
    ['wind_walk', (buff, acc) => { acc.flySpeed = buff.flySpeed || 300; acc.windWalkHover = buff.hover === true }],
    ['aquatic_adaptation', (buff, acc) => { acc.swimSpeed = acc.speed * 2 }],
    ['tremorsense_60ft', (buff, acc) => { acc.tremorsenseActive = true }]
])

function applyBuffEffect(buff, acc) {
    const handler = buffEffectHandlers.get(buff.effect)
    if (handler) handler(buff, acc)
    if (isGenericFlyBuff(buff)) acc.hasFlySpeedBuff = true
}

function findAutomationPassive(playerStats, effect) {
    return (playerStats.automation?.passives || []).find(p => p.effect === effect)
}

function applyMovementPassives(playerStats, acc, hasArmorOrShield, wrathOfTheSeaActive, campaignName) {
    let acrobaticMovementActive = false
    if (findAutomationPassive(playerStats, 'acrobatic_movement') && !hasArmorOrShield) acrobaticMovementActive = true

    // S77 (fixpass#1144 — WOtE lineage book-honest pass): the lv11 Stride of the
    // Elements passive ("While your Elemental Attunement is active, you also have
    // a Fly Speed and a Swim Speed equal to your Speed" — 2024 PHB) now reads the
    // PRODUCTION passive lane (automation.passives — the collector/router land the
    // row's passive_buff envelope there; the top-level playerStats.passives lane
    // this face previously read has NEVER had a production producer, so the book
    // grant was dead on every sheet) and enforces the book's Elemental-Attunement-
    // active condition via the runtime flag (the same gate shape as the EA reach
    // face in contextBuilder-map's applyElementalAttunementReach).
    const elementalMovementPassive = findAutomationPassive(playerStats, 'elemental_attunement_movement')
    const elementalAttunementActive = getRuntimeValue(playerStats.name, 'elementalAttunementActive', campaignName)
    if (elementalMovementPassive && elementalAttunementActive) {
        acc.hasFlySpeedBuff = true
        acc.swimSpeed = acc.speed
    }

    if (findAutomationPassive(playerStats, 'aquatic_affinity') && acc.swimSpeed === null) acc.swimSpeed = acc.speed

    if (findAutomationPassive(playerStats, 'fly_speed_equals_walk_speed') && acc.flySpeed === null && wrathOfTheSeaActive) acc.hasFlySpeedBuff = true

    return acrobaticMovementActive
}

function deriveAspectSpeeds(aspectOption, totalSpeed, acc, playerStats) {
    let climbSpeed = null
    if (aspectOption === 'Panther') climbSpeed = totalSpeed + acc.buffSpeedBonus
    if (!climbSpeed && playerStats.climbSpeed) climbSpeed = playerStats.climbSpeed
    if (aspectOption === 'Salmon' && acc.swimSpeed === null) acc.swimSpeed = totalSpeed + acc.buffSpeedBonus
    if (!acc.swimSpeed && playerStats.swimSpeed) acc.swimSpeed = playerStats.swimSpeed
    return climbSpeed
}

// Phase 6 flight (owner ruling 2026-12-31): seed the movement accumulator
// from an AUTHORED character fly speed (the character JSON's `flySpeed`,
// authored through the edit wizard) — the same precedence shape climb/swim
// use (authored base + feature overlay): buffs run AFTER and still
// overlay/override, hover flags untouched. Junk authored values (absent/0/
// negative/non-number) never fabricate a fly line. Extracted so the movement
// section keeps its complexity budget.
function seedAuthoredFlySpeed(acc, playerStats) {
    const feet = playerStats?.flySpeed;
    if (typeof feet === 'number' && Number.isFinite(feet) && feet > 0) {
        acc.flySpeed = feet;
    }
}

function computeMovementSection({ playerStats, activeBuffs, hasArmorOrShield, speed, totalSpeed, buffSpeedBonus, auraSpeedBonus, wrathOfTheSeaActive, campaignName }) {
    const largeFormActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.effect === 'large_form')
    const huntersMarkActive = Array.isArray(activeBuffs) && activeBuffs.some(b => b.name === "Hunter's Mark")
    const aspectOption = Array.isArray(activeBuffs) ? (activeBuffs.find(b => b.name === 'Aspect of the Wilds')?.optionName || null) : null

    const acc = {
        flySpeed: null, hasFlySpeedBuff: false, swimSpeed: null,
        buffSpeedBonus, speed,
        hasteAcBonus: 0, shieldAcBonus: 0, defensiveDuelistBonus: 0,
        barkskinActive: false, mageArmorActive: false, mageArmorAc: 0,
        iceWalkActive: false, glisteningFlightHover: false, dragonWingsHover: false,
        starryFormHover: false, tremorsenseActive: false, windWalkHover: false
    }
    // Phase 6 flight (owner ruling 2026-12-31: fly speed is LISTED on the
    // movement): an AUTHORED character fly speed (the character JSON's
    // `flySpeed`, authored through the edit wizard) seeds the accumulator —
    // the same precedence shape climb/swim use (authored base + feature
    // overlay). Active buffs run AFTER this line and still overlay/override
    // (applyBuffEffect sets acc.flySpeed absolutely), and the hover flags
    // are untouched; the existing ", fly N ft." suffix then lists the authored
    // value with ZERO display changes.
    seedAuthoredFlySpeed(acc, playerStats);
    activeBuffs.forEach(buff => applyBuffEffect(buff, acc))

    const climbSpeed = deriveAspectSpeeds(aspectOption, totalSpeed, acc, playerStats)

    if (activeBuffs.some(b => b.effect === 'haste')) {
        acc.speed = acc.speed * 2
        acc.hasteAcBonus = 2
    }
    const totalSpeedWithHaste = acc.speed + auraSpeedBonus

    const shieldOfFaithActive = activeBuffs.some(b => b.effect === 'shield_of_faith')
    const shieldOfFaithBonus = shieldOfFaithActive ? 2 : 0

    const acrobaticMovementActive = applyMovementPassives(playerStats, acc, hasArmorOrShield, wrathOfTheSeaActive, campaignName)

    const totalSpeedWithBuff = totalSpeedWithHaste + acc.buffSpeedBonus
    if (acc.hasFlySpeedBuff) acc.flySpeed = totalSpeedWithBuff

    return {
        flySpeed: acc.flySpeed, hasFlySpeedBuff: acc.hasFlySpeedBuff,
        swimSpeed: acc.swimSpeed, climbSpeed,
        buffSpeedBonus: acc.buffSpeedBonus,
        hasteAcBonus: acc.hasteAcBonus, shieldAcBonus: acc.shieldAcBonus,
        defensiveDuelistBonus: acc.defensiveDuelistBonus,
        barkskinActive: acc.barkskinActive, mageArmorActive: acc.mageArmorActive, mageArmorAc: acc.mageArmorAc,
        iceWalkActive: acc.iceWalkActive, glisteningFlightHover: acc.glisteningFlightHover,
        dragonWingsHover: acc.dragonWingsHover, starryFormHover: acc.starryFormHover,
        windWalkHover: acc.windWalkHover,
        tremorsenseActive: acc.tremorsenseActive,
        acrobaticMovementActive, largeFormActive, huntersMarkActive,
        shieldOfFaithActive, shieldOfFaithBonus,
        dexBonus: playerStats.abilities?.find(a => a.name === 'Dexterity')?.bonus ?? 0,
        // LANE GZ: seeInvisibilityActive now accepts truesight (True Seeing
        // subsumes See Invisibility — sightBuffs.buffGrantsSeeInvisible).
        seeInvisibilityActive: hasSeeInvisibleBuff(activeBuffs),
        trueSeeingActive: hasTrueSeeingBuff(activeBuffs),
        totalSpeedWithBuff
    }
}

function computeBaitAndSwitch(playerStats, campaignName) {
    const baitAndSwitchActive = getRuntimeValue(playerStats.name, 'baitAndSwitchActive', campaignName)
    const baitAndSwitchBonusValue = getRuntimeValue(playerStats.name, 'baitAndSwitchBonus', campaignName)
    const baitAndSwitchSource = getRuntimeValue(playerStats.name, 'baitAndSwitchSource', campaignName)
    let baitAndSwitchBonus = 0
    if (baitAndSwitchActive && baitAndSwitchBonusValue) {
        baitAndSwitchBonus = Number(baitAndSwitchBonusValue)
    }
    return { baitAndSwitchActive, baitAndSwitchBonusValue, baitAndSwitchSource, baitAndSwitchBonus }
}

function checkSmiteOfProtectionCover(characters, campaignName) {
    if (!characters) return false
    // Cover source badges — buff-based cover that applies against all attackers
    for (const other of characters) {
        if (!getRuntimeValue(other.name, 'smiteOfProtectionActive', campaignName)) continue
        if (!other.computedStats?.automation?.passives?.some(p => p.name === 'Aura of Protection')) continue
        return true
    }
    return false
}

function checkBulwarkOfForce(other, playerName) {
    if (!getRuntimeValue(other.name, 'bulwarkOfForceActive')) return false
    const bulwarkTargets = getRuntimeValue(other.name, 'bulwarkOfForceTargets') || []
    return bulwarkTargets.includes(playerName)
}

function checkNaturesSanctuary(other, playerName, campaignName) {
    const sanctuaryCreatures = getRuntimeValue(other.name, 'naturesSanctuaryCreatures', campaignName) || []
    return sanctuaryCreatures.includes(playerName)
}

function computeCoverBadges(playerStats, characters, campaignName) {
    const cover = { bulwarkOfForceCoverActive: false, naturesSanctuaryCoverActive: false }
    if (!characters) return cover
    for (const other of characters) {
        if (other.name === playerStats.name) continue
        if (!cover.bulwarkOfForceCoverActive && checkBulwarkOfForce(other, playerStats.name)) {
            cover.bulwarkOfForceCoverActive = true
        }
        if (!cover.naturesSanctuaryCoverActive && checkNaturesSanctuary(other, playerStats.name, campaignName)) {
            cover.naturesSanctuaryCoverActive = true
        }
        if (cover.bulwarkOfForceCoverActive && cover.naturesSanctuaryCoverActive) break
    }
    return cover
}

// B5-7 follow-on #2: the summary badge's concentration/duration copy follows
// the SAME caster signal as the AC floor (buff.sourceCharacter → the roster →
// its rules) — the two barkskin disk rows diverge on BOTH fields: 5e
// spells.json {concentration:true, duration 'Up to 1 hour'} vs 2024
// {concentration:false, duration '1 hour'}, so the edition-blind
// 'Concentration, up to 1 hour' claim is FALSE for 2024 casters. Rules-absent
// resolves to the 5e arm exactly like barkskinAcFloor's else
// (targetAcComputation.js:19, rulesFactory.js:27 `rules || '5e'`). The copy
// rides the same predicate + array as barkskinActive/barkskinAcFloor, so the
// three badge faces can never disagree.
function resolveBarkskinBadgeCopy(barkskinBuff, characters) {
    if (!barkskinBuff) return null
    const casterRules = (characters || []).find(c => c.name === barkskinBuff.sourceCharacter)?.rules
    return casterRules === '2024' ? 'Lasts 1 hour.' : 'Concentration, up to 1 hour.'
}

export function computeCharSummaryContext({ playerStats, campaignName, characters, conditionEffects, auraComboEffects, exhaustionLevel }) {
    const storedBuffs = getActiveBuffs(playerStats.name, campaignName);
    const runtimeBuffs = getRuntimeValue(playerStats.name, 'activeBuffs', campaignName);
    const activeBuffs = Array.isArray(runtimeBuffs) ? runtimeBuffs : storedBuffs;

    const flyInfo = computeFlyBuffInfo(activeBuffs)
    const circleFormsACOverride = computeCircleFormsACOverride(playerStats, activeBuffs)

    const hasArmorOrShield = computeHasArmorOrShield(playerStats)
    let speed = applyClassSpeedBonuses(playerStats, getBaseSpeed(playerStats, campaignName), hasArmorOrShield)
    let buffSpeedBonus = computePassiveSpeedBonus(playerStats, hasArmorOrShield)

    speed = applySpeedConditions(speed, conditionEffects, exhaustionLevel)
    const auraSpeedBonus = auraComboEffects?.speedBonus || 0
    const auraSpeedSource = auraComboEffects?.speedSource || null
    const totalSpeed = speed + auraSpeedBonus

    const resistances = computeResistances(playerStats, activeBuffs, campaignName, auraComboEffects)
    const movement = computeMovementSection({ playerStats, activeBuffs, hasArmorOrShield, speed, totalSpeed, buffSpeedBonus, auraSpeedBonus, wrathOfTheSeaActive: resistances.wrathOfTheSeaActive, campaignName })
    buffSpeedBonus = movement.buffSpeedBonus

    const baitAndSwitch = computeBaitAndSwitch(playerStats, campaignName)
    const smiteOfProtectionCoverActive = checkSmiteOfProtectionCover(characters, campaignName)
    const cover = computeCoverBadges(playerStats, characters, campaignName)

    // B5-7: the barkskin AC floor follows the CASTER's rules field (the buff's
    // sourceCharacter → the roster) — 5e 16 / 2024 17, never a hardcoded 17.
    // Same predicate + same array as movement's barkskinActive flag, so the
    // AC value and the badge can never disagree.
    const barkskinBuff = Array.isArray(activeBuffs) ? activeBuffs.find(b => b && b.effect === 'barkskin') : null

    const effectiveInitiative = playerStats.initiative - (2 * exhaustionLevel)

    return {
        ...flyInfo,
        circleFormsACOverride,
        barkskinAcFloor: barkskinBuff ? resolveBarkskinAcFloor(barkskinBuff, characters) : null,
        barkskinBadgeCopy: resolveBarkskinBadgeCopy(barkskinBuff, characters),
        buffSpeedBonus, auraSpeedBonus, auraSpeedSource,
        ...resistances,
        ...movement,
        ...baitAndSwitch,
        ...cover,
        smiteOfProtectionCoverActive,
        effectiveInitiative
    };
}
