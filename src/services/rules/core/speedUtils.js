import { elfishLineageSpeedBonus } from '../../automation/handlers/class-other/elfishLineageHandler.js';

/**
 * Apply Elfish Lineage Wood Elf speed bonus (CLA-118).
 * The bonus is read from the races.json ladder (speedBonus); the grant seeds
 * from playerStats.speed and falls back to the race JSON base so a Wood Elf
 * whose loaded summary carries no speed still receives the ladder bump.
 */
export function applyElfisLineageSpeed(playerStats, playerSummary) {
    const bonus = elfishLineageSpeedBonus(playerStats, playerSummary?.campaignName);
    if (!bonus) return playerStats.speed;
    const base = playerStats.speed ?? playerStats.race?.speed;
    if (base == null) {
        console.error('[speedUtils] Wood Elf lineage speed grant but no race speed to apply it to:', playerStats.name);
        return playerStats.speed;
    }
    return base + bonus;
}

/**
 * Strip an armor/qty suffix like "( +1 )" from an equipped item name.
 */
function parseItemName(name) {
    return name.includes('(') ? name.substring(0, name.indexOf('(')).trim() : name;
}

/**
 * FT-045: equipped truth lives in inventory.equipped (names) — catalog entries
 * never carry an `equipped` flag. Resolve an equipped name to its catalog row:
 * the magic/qty suffix is stripped first ("Plate Armor ( +1 )" → "Plate Armor"),
 * and the full stored name is also accepted (catalog rows may legitimately
 * contain parentheses, e.g. "Ruby Dust (1,500 gp)"). The ONE worn-item lookup
 * shared by the speed gates and the damage-reduction gate (Heavy Armor Master)
 * so every gate consults the same source with the same normalization.
 */
function findCatalogEntry(itemName, allEquipment) {
    return allEquipment.find(eq => eq.name === parseItemName(itemName) || eq.name === itemName);
}

function armorCategoryOf(itemName, allEquipment) {
    const item = findCatalogEntry(itemName, allEquipment);
    return item ? item.armor_category : null;
}

export function checkHeavyArmor(equippedItems, allEquipment) {
    return equippedItems.some(itemName => armorCategoryOf(itemName, allEquipment) === 'Heavy');
}

/**
 * CLA-225: any worn armor category (Light/Medium/Heavy) — Shields are their
 * own 2024 category and checked separately so gates like Martial Arts can
 * test both halves of "not wearing armor or wielding a Shield".
 */
export function checkAnyArmor(equippedItems, allEquipment) {
    return equippedItems.some(itemName => {
        const category = armorCategoryOf(itemName, allEquipment);
        return Boolean(category) && category !== 'Shield';
    });
}

/**
 * CLA-225: equipped truth for the Shield slot — mirrors the shield checks in
 * attackCalc.js and charSummaryCalc.js (name match after magic-suffix strip).
 */
export function checkShieldEquipped(equippedItems) {
    return equippedItems.some(name => parseItemName(name) === 'Shield');
}

function speedConditionAllows(passive, isWearingHeavyArmor, isWearingArmor, isWieldingShield) {
    if (passive.condition === 'no_heavy_armor') return !isWearingHeavyArmor;
    if (passive.condition === 'no_armor_no_shield') return !isWearingArmor && !isWieldingShield;
    return true;
}

function speedPassiveBonus(passive, isWearingHeavyArmor, isWearingArmor, isWieldingShield) {
    if (passive.type !== 'passive_buff' || !passive.bonusExpression) return 0;
    const parsed = parseInt(passive.bonusExpression, 10);
    if (isNaN(parsed)) return 0;
    if (passive.effect === 'speed_increase') return parsed;
    if (passive.effect === 'speed_bonus') {
        return speedConditionAllows(passive, isWearingHeavyArmor, isWearingArmor, isWieldingShield) ? parsed : 0;
    }
    return 0;
}

/**
 * Apply speed increase bonuses from passive_buff features (e.g., Boon of Speed, Speedy feat).
 */
export function applySpeedIncreasePassives(playerStats) {
    // Apex guard (#204-class): loud posture — the file logs+throws for missing passives
    // immediately below and console.errors every other data hole (:14/:104/:117).
    // Consumer rules.js:561 is pre-gated (playerStats is the object built in getPlayerStats).
    if (!playerStats) {
        console.error('rules: missing playerStats for speed passives');
        throw new Error('Missing playerStats: applySpeedIncreasePassives');
    }
    const passives = playerStats.automation?.passives;
    if (!Array.isArray(passives)) {
        console.error('rules: expected passives to be an array for', playerStats.name);
        throw new Error('Missing array: passives for ' + playerStats.name);
    }
    const equippedItems = playerStats.inventory?.equipped || [];
    const allEquipment = playerStats.equipment || [];
    const isWearingHeavyArmor = checkHeavyArmor(equippedItems, allEquipment);
    // #2883: resolve through the shared catalog lookup so a suffixed equipped
    // armor name ("Plate Armor ( +1 )") gates exactly like checkHeavyArmor.
    const isWearingArmor = equippedItems.some(itemName =>
        findCatalogEntry(itemName, allEquipment)?.equipment_category === 'Armor');
    const isWieldingShield = checkShieldEquipped(equippedItems);
    let bonus = 0;
    for (const passive of passives) {
        bonus += speedPassiveBonus(passive, isWearingHeavyArmor, isWearingArmor, isWieldingShield);
    }
    if (bonus > 0) {
        // CLA-201: automation-layer playerStats may carry no speed (the sheet's
        // canonical Speed is derived from the race JSON at the display layer —
        // charSummaryCalc.getBaseSpeed), so a 2014-saved character's Fast
        // Movement +10 folded to nothing and consumers fell back to 30.
        // Fold into the same race JSON base the sheet lane uses.
        const base = playerStats.speed ?? playerStats.race?.subrace?.speed ?? playerStats.race?.speed;
        if (base != null) return base + bonus;
        console.error('[speedUtils] speed passive bonus but no base speed to fold it into:', playerStats.name);
    }
    return playerStats.speed;
}

/**
 * CLA-201: canonical half-Speed for movement advisories (Instinctive Pounce).
 * Reads the rules-layer folded playerStats.speed first, then mirrors
 * charSummaryCalc.getBaseSpeed's race JSON derivation.
 */
export function resolveHalfSpeedFeet(playerStats) {
    const speed = playerStats.speed ?? playerStats.race?.subrace?.speed ?? playerStats.race?.speed;
    if (speed == null) {
        console.error('[speedUtils] no speed to halve for', playerStats.name);
        return 15;
    }
    return Math.floor(speed / 2);
}
