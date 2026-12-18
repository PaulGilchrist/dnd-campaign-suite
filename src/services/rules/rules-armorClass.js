import { parseMagicItemName } from './core/attackCalc.js';
import { is2024 } from './rules-helpers.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';

function replaceContributions(contributions, items) {
    contributions.length = 0;
    contributions.push(...items);
}

function computeAddedBonus(allEquipment, playerStats, playerSummary, armorName, contributions) {
    let addedBonus = 0;

    if (playerStats.class.name === 'Monk') {
        const wisdom = playerStats.abilities.find((ability) => ability.name === 'Wisdom');
        addedBonus += wisdom.bonus;
        contributions.push(`Monk Wisdom Bonus (${wisdom.bonus})`);
    }

    // 5e-specific: Defense fighting style
    if (!is2024(playerStats, playerSummary)) {
        if (playerStats.class.fightingStyles && playerStats.class.fightingStyles.includes('Defense') && armorName) {
            addedBonus += 1;
            contributions.push(`Fighting Style Defense (1)`);
        }
    }

    // Unarmed Fighting fighting style - +2 AC when unarmed and not holding anything in both hands
    const hasUnarmedFighting = playerStats.class?.fightingStyles && playerStats.class.fightingStyles.includes('Unarmed Fighting');
    if (hasUnarmedFighting) {
        const equippedItems = playerStats.inventory?.equipped || [];
        const hasAnyWeapon = equippedItems.some(equipName => {
            const { baseName } = parseMagicItemName(equipName);
            const item = allEquipment.find(e => e.name === baseName);
            return item && item.equipment_category === 'Weapon';
        });
        const hasShield = equippedItems.some(equipName => {
            const { baseName } = parseMagicItemName(equipName);
            return baseName === 'Shield';
        });
        const isUnarmed = !hasAnyWeapon && !hasShield;
        if (isUnarmed) {
            addedBonus += 2;
            contributions.push(`Fighting Style Unarmed (2)`);
        }
    }

    return addedBonus;
}

// SP-074 cosmetic: Mage Armor (runtime buff, effect 'mage_armor') sets base AC to
// 13 + Dex — thread it through the contribution lane so the AC popup agrees with the
// CharSummary cell. The cast gate prevents armored coexistence, so no stacking ambiguity.
function getMageArmorBuff(playerStats) {
    const buffs = getRuntimeValue(playerStats.name, 'activeBuffs');
    if (!Array.isArray(buffs)) return null;
    return buffs.find(b => b.effect === 'mage_armor') || null;
}

function computeBaseArmorClass({ allEquipment, playerStats, playerSummary, armorName, shield, addedBonus, dexterity, charisma, contributions }) {
    const mageArmor = getMageArmorBuff(playerStats);
    if (mageArmor) {
        const baseAc = mageArmor.baseAc || 13;
        replaceContributions(contributions, [`Mage Armor (${baseAc}) + Dexterity Bonus (${dexterity.bonus})`]);
        return baseAc + dexterity.bonus + addedBonus;
    }
    if (armorName) {
        let parsedArmor = parseMagicItemName(armorName);
        contributions.push(`Armor Magic Bonus (${parsedArmor.magicBonus})`);
        let armor = allEquipment.find((item) => item.name === parsedArmor.baseName);
        let armorClass = armor.armor_class.base + addedBonus + parsedArmor.magicBonus;
        contributions.push(`Armor (${armor.armor_class.base})`);
        if (armor.armor_class.dex_bonus) {
            let armorBonus = dexterity.bonus;
            if (armor.armor_class.max_bonus) {
                armorBonus = Math.min(armor.armor_class.max_bonus, armorBonus);
            }
            contributions.push(`Dexterity Bonus (${armorBonus})`);
            armorClass = armor.armor_class.base + armorBonus + addedBonus + parsedArmor.magicBonus;
        }
        return armorClass;
    }
    // 2024 disk law (public/data/2024/classes.json 'Dazzling Footwork'):
    // "While you aren't wearing armor or wielding a shield ... Unarmored Defense.
    // Your base Armor Class equals 10 plus your Dexterity and Charisma modifiers."
    // Mirror the applyUnarmoredDefense2024 gate (:158, `&& !armorName && !shield`):
    // with a shield equipped the Dance branch must not apply — fall through to the
    // plain unarmored lane below so applyShield (:241) stacks on 10 + Dex, not on
    // the Dance formula (#1249: was 10+Dex+Cha, then +Shield 2 = 18).
    if (is2024(playerStats, playerSummary) && playerStats.class.subclass && playerStats.class.subclass.name === 'College of Dance' && !shield) {
        replaceContributions(contributions, [`Unarmored AC (10) + Dexterity Bonus (${dexterity.bonus}) + Charisma Bonus (${charisma.bonus})`]);
        return 10 + dexterity.bonus + charisma.bonus + addedBonus;
    }
    const armorClass = 10 + dexterity.bonus + addedBonus;
    contributions.push(`Unarmored AC (10) + Dexterity Bonus (${dexterity.bonus})`);
    return armorClass;
}

function applyMediumArmorMaster({ armorClass, armorName, dexterity, mediumArmorMasterPassive, allEquipment, contributions }) {
    if (!mediumArmorMasterPassive || !armorName) return armorClass;
    const armor = allEquipment.find(item => item.name === parseMagicItemName(armorName).baseName);
    if (armor && armor.armor_category === 'Medium' && dexterity.totalScore >= 16) {
        const dexMod = dexterity.bonus;
        const currentMaxBonus = armor.armor_class.max_bonus != null ? armor.armor_class.max_bonus : 99;
        const bonusToAdd = parseInt(mediumArmorMasterPassive.bonusExpression || mediumArmorMasterPassive.bonus || '1', 10);
        const newMaxBonus = currentMaxBonus + bonusToAdd;
        const actualBonus = Math.min(dexMod, newMaxBonus);
        const originalBonus = Math.min(dexMod, currentMaxBonus);
        if (actualBonus > originalBonus) {
            armorClass += (actualBonus - originalBonus);
            contributions.push(`Medium Armor Master (+${actualBonus - originalBonus})`);
        }
    }
    return armorClass;
}

function applyShield(armorClass, shield, contributions) {
    if (shield) {
        const parsedShield = parseMagicItemName(shield);
        armorClass += 2 + parsedShield.magicBonus;
        contributions.push(`Shield (2) + Shield Magic Bonus (${parsedShield.magicBonus})`);
    }
    return armorClass;
}

// Shared magic-items catalog (both rulesets): Cloak and Ring of Protection
function applyProtectionItems(armorClass, playerStats, contributions) {
    if (playerStats.inventory.magicItems && playerStats.inventory.magicItems.some(item => item.name === 'Cloak of Protection')) {
        armorClass += 1;
        contributions.push(`Cloak of Protection (1)`);
    }
    if (playerStats.inventory.magicItems && playerStats.inventory.magicItems.some(item => item.name === 'Ring of Protection')) {
        armorClass += 1;
        contributions.push(`Ring of Protection (1)`);
    }
    return armorClass;
}

// 5e-specific: Barbarian and Draconic Sorcerer unarmored defense
function applyUnarmoredDefense5e(armorClass, playerStats, dexterity, constitution, contributions) {
    if (playerStats.class.name === 'Barbarian') {
        const barbarianAc = 10 + dexterity.bonus + constitution.bonus;
        if (barbarianAc > armorClass) {
            contributions.length = 0;
            contributions.push(`Unarmored AC (10) + Dexterity Bonus (${dexterity.bonus}) + Constitution Bonus (${constitution.bonus})`);
            return barbarianAc;
        }
    } else if (playerStats.class.subclass && playerStats.class.subclass.name === 'Draconic') {
        const sorcererAc = 13 + dexterity.bonus;
        if (sorcererAc > armorClass) {
            contributions.length = 0;
            contributions.push(`Unarmored AC (13) + Dexterity Bonus (${dexterity.bonus})`);
            return sorcererAc;
        }
    }
    return armorClass;
}

// 2024: College of Dance (AC = 10 + DEX + CHA, no armor or shield),
// Draconic Sorcery (AC = 10 + DEX + CHA, no armor),
// and Barbarian (AC = 10 + DEX + CON, no armor) unarmored defenses
function applyUnarmoredDefense2024({ armorClass, playerStats, armorName, shield, dexterity, charisma, constitution, contributions }) {
    if (playerStats.class.subclass && playerStats.class.subclass.name === 'College of Dance' && !armorName && !shield) {
        const danceAc = 10 + dexterity.bonus + charisma.bonus;
        if (danceAc > armorClass) {
            contributions.length = 0;
            contributions.push(`Unarmored AC (10) + Dexterity Bonus (${dexterity.bonus}) + Charisma Bonus (${charisma.bonus})`);
            return danceAc;
        }
    }
    if (playerStats.class.major && playerStats.class.major.name === 'Draconic Sorcery' && !armorName) {
        const draconicAc = 10 + dexterity.bonus + charisma.bonus;
        if (draconicAc > armorClass) {
            contributions.length = 0;
            contributions.push(`Unarmored AC (10) + Dexterity Bonus (${dexterity.bonus}) + Charisma Bonus (${charisma.bonus})`);
            return draconicAc;
        }
    }
    // fix#340 (#ledger:1253): disk public/data/2024/classes.json Barbarian lv1
    // 'Unarmored Defense': "While you aren't wearing any armor, your base Armor
    // Class equals 10 plus your Dexterity and Constitution modifiers." — NO shield
    // clause (unlike the College of Dance twin :165, whose !shield gate is driven
    // by its own disk text "aren't wearing armor or wielding a shield"). A shield
    // is not armor at this lane (:227 armorName excludes armor_category 'Shield'),
    // so the UD overwrite must PRESERVE applyShield's :251 bonus instead of
    // dropping it — the shielded Barbarian no longer loses the +2.
    if (playerStats.class.name === 'Barbarian' && !armorName) {
        const shieldBonus = shield ? 2 + parseMagicItemName(shield).magicBonus : 0;
        const barbarianAc = 10 + dexterity.bonus + constitution.bonus + shieldBonus;
        if (barbarianAc > armorClass) {
            contributions.length = 0;
            contributions.push(`Unarmored AC (10) + Dexterity Bonus (${dexterity.bonus}) + Constitution Bonus (${constitution.bonus})`);
            if (shield) contributions.push(`Shield (2) + Shield Magic Bonus (${parseMagicItemName(shield).magicBonus})`);
            return barbarianAc;
        }
    }
    return armorClass;
}

// 2024: Check whether an ac_bonus passive's condition is satisfied
function acBonusConditionMet(passive, armorName, allEquipment) {
    const condition = passive.condition || '';
    if (!condition) return true;
    if (condition !== 'wearing_light_medium_or_heavy_armor') return false;
    if (!armorName) return false;
    const armor = allEquipment.find(item => item.name === parseMagicItemName(armorName).baseName);
    return Boolean(armor && ['Light', 'Medium', 'Heavy'].includes(armor.armor_category));
}

// 2024: Apply ac_bonus from passive_buff automation (e.g., Defense feat)
function applyAcBonusPassives(armorClass, passives, armorName, allEquipment, contributions) {
    for (const passive of passives) {
        if (passive.type !== 'passive_buff' || passive.effect !== 'ac_bonus' || !passive.bonus) continue;
        const bonus = typeof passive.bonus === 'number' ? passive.bonus : parseInt(passive.bonus, 10);
        if (isNaN(bonus) || bonus <= 0) continue;
        if (!acBonusConditionMet(passive, armorName, allEquipment)) continue;
        armorClass += bonus;
        const label = passive.name || (passive.condition ? 'Defense' : 'Passive Buff');
        contributions.push(`${label} (+${bonus})`);
    }
    return armorClass;
}

/**
 * Get armor class for a character (handles both rulesets internally).
 */
export function getArmorClass(allEquipment, playerStats, playerSummary) {
    const constitution = playerStats.abilities.find((ability) => ability.name === 'Constitution');
    const dexterity = playerStats.abilities.find((ability) => ability.name === 'Dexterity');
    const charisma = playerStats.abilities.find((ability) => ability.name === 'Charisma');

    let armorName = playerStats.inventory.equipped.find(itemName => {
        let item = allEquipment.find((item) => item.name === parseMagicItemName(itemName).baseName);
        if (item) {
            return item.equipment_category === 'Armor' && item.armor_category !== 'Shield';
        }
        return false;
    });

    let contributions = [];

    const addedBonus = computeAddedBonus(allEquipment, playerStats, playerSummary, armorName, contributions);

    // Shield lookup hoisted above computeBaseArmorClass so the College of Dance
    // branch can gate on it (#1249) — same `shield` const feeds applyShield below.
    const shield = playerStats.inventory.equipped.find(item => parseMagicItemName(item).baseName === 'Shield');

    let armorClass = computeBaseArmorClass({ allEquipment, playerStats, playerSummary, armorName, shield, addedBonus, dexterity, charisma, contributions });

    // 5e: Medium Armor Master – increase medium armor dex bonus cap from 2 to 3 when Dex >= 16
    if (!is2024(playerStats, playerSummary)) {
        const passives = playerStats.automation?.passives;
        if (Array.isArray(passives)) {
            const mediumArmorMasterPassive = passives.find(p => p.type === 'passive_buff' && p.effect === 'medium_armor_dex_bonus_increase');
            armorClass = applyMediumArmorMaster({ armorClass, armorName, dexterity, mediumArmorMasterPassive, allEquipment, contributions });
        }
    }

    armorClass = applyShield(armorClass, shield, contributions);

    // Shared magic-items catalog: Cloak/Ring of Protection (+1 AC each) applies to
    // BOTH rulesets — public/data/magic-items.json carries zero 2024 gating (owner
    // ruling 2026-12-18; the former !is2024 gate made 2024 characters lose it).
    armorClass = applyProtectionItems(armorClass, playerStats, contributions);

    if (!is2024(playerStats, playerSummary)) {
        armorClass = applyUnarmoredDefense5e(armorClass, playerStats, dexterity, constitution, contributions);
    }

    if (is2024(playerStats, playerSummary)) {
        armorClass = applyUnarmoredDefense2024({ armorClass, playerStats, armorName, shield, dexterity, charisma, constitution, contributions });

        const passives = playerStats.automation?.passives;
        if (!Array.isArray(passives)) {
            console.error('rules: expected passives to be an array for', playerStats.name);
            throw new Error('Missing array: passives for ' + playerStats.name);
        }
        armorClass = applyAcBonusPassives(armorClass, passives, armorName, allEquipment, contributions);

        // 2024: Medium Armor Master – increase medium armor dex bonus cap from 2 to 3 when Dex >= 16
        const mediumArmorMasterPassive = passives.find(p => p.type === 'passive_buff' && p.effect === 'medium_armor_dex_bonus_increase');
        armorClass = applyMediumArmorMaster({ armorClass, armorName, dexterity, mediumArmorMasterPassive, allEquipment, contributions });
    }

    return [armorClass, contributions.join(' + ')];
}
