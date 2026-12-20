import { is2024 } from './rules-helpers.js';

// Wizard-authored custom items are full objects (custom flag or their own
// description); unknown plain strings are just catalog misses.
function isCustomEntry(itemNameOrObj) {
    return Boolean(itemNameOrObj) && typeof itemNameOrObj === 'object'
        && Boolean(itemNameOrObj.custom || itemNameOrObj.description);
}

/**
 * Get magic items for a character (handles both rulesets internally).
 */
export function getMagicItems(allMagicItems, playerSummary, playerStats) {
    const inventoryMagicItems = playerSummary.inventory?.magicItems;
    if (!Array.isArray(inventoryMagicItems)) {
        console.error('rules: expected inventory.magicItems to be an array for', playerSummary.name || 'unknown');
        throw new Error('Missing array: inventory.magicItems for ' + (playerSummary.name || 'unknown'));
    }

    if (!allMagicItems || inventoryMagicItems.length === 0) {
        // 2024 returns [], 5e returns null
        if (is2024(playerStats, playerSummary)) {
            return [];
         }
        return null;
    }

    const processedItems = inventoryMagicItems.map(itemNameOrObj => {
        let itemName = typeof itemNameOrObj === 'string' ? itemNameOrObj : itemNameOrObj.name;
        const magicItem = allMagicItems.find(m => m.name === itemName);

        if (!magicItem) {
            if (is2024(playerStats, playerSummary)) {
                // 2024 drops unknown catalog strings but keeps wizard custom
                // items — they carry their own type/rarity/description.
                return isCustomEntry(itemNameOrObj) ? { ...itemNameOrObj } : null;
             }
            return { ...itemNameOrObj }; // 5e keeps the item even if not found
         }

        if (magicItem.name === 'Ring of Spell Storing' || magicItem.name === 'Spell Ring' || magicItem.name === 'Spell Scroll') {
            return { ...magicItem, details: magicItem.description, description: itemNameOrObj.spell || itemNameOrObj.description };
         }

        const result = { ...magicItem };
        if (typeof itemNameOrObj === 'object' && itemNameOrObj.quantity) {
            result.quantity = itemNameOrObj.quantity;
         }
        if (typeof itemNameOrObj === 'object' && itemNameOrObj.rarity) {
            result.rarity = itemNameOrObj.rarity;
         }

        return result;
    });

    // 2024 filters out nulls, 5e does not
    if (is2024(playerStats, playerSummary)) {
        return processedItems.filter(item => item !== null);
    }

    return processedItems;
}

// B1-7 (test-maintain-adjudications.md): catalog rows declare
// bonuses.saving_throw_bonus (Cloak/Ring of Protection +1 each, six sibling
// rows), but the field had ZERO consumers — the saving-throw half of the
// grant was silently dropped for both rulesets. This is the save-side twin of
// the shared AC lane (applyProtectionItems, rules-armorClass.js — W2(a) owner
// ruling 2026-12-18 ungated it): ONE SHARED consumer, no ruleset gate, reading
// the same resolved playerStats.inventory.magicItems list the AC lane reads.
// ability.save is the canonical save base every roll/display lane consumes
// (abilityLookup.getAbilitySaveModifier, CharAbilities roll + display), so the
// fold lands in the sheet, the manual roll, and the save prompts at once.
// Called from the getPlayerStats trunk AFTER abilities are computed (rules.js).
export function applyMagicItemSaveBonuses(playerStats) {
    const magicItems = playerStats.inventory.magicItems;
    if (!magicItems) return; // 5e getMagicItems returns null for an empty inventory — the canonical no-items shape
    for (const item of magicItems) {
        const bonus = item.bonuses?.saving_throw_bonus;
        if (bonus === undefined) continue; // item declares no saving-throw bonus — the normal catalog shape
        if (typeof bonus !== 'number') {
            console.error('rules: magic item declares a non-numeric saving_throw_bonus —', item.name, bonus);
            continue;
        }
        for (const ability of playerStats.abilities) {
            ability.save += bonus;
        }
    }
}
