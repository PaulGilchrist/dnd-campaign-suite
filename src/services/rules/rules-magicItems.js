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

// File-local resolvers (fleet idiom): each returns null on a loud refusal —
// the validate-first leg of the no-fallback law (console.error + skip, zero
// writes for the refused row). Covered through the exported lane's pins.
function findBonusAbility(playerStats, item, bonus) {
    if (typeof bonus?.ability !== 'string' || bonus.ability === '') {
        console.error('rules: magic item declares an ability-score bonus without a valid ability —', item.name, bonus);
        return null;
    }
    const ability = playerStats.abilities.find((a) => a.name === bonus.ability);
    if (!ability) {
        console.error('rules: magic item declares an ability-score bonus for unknown ability', bonus.ability, '—', item.name);
        return null;
    }
    return ability;
}

function resolveSetTotal(item, bonus, ability) {
    if (typeof bonus.score !== 'number') {
        console.error('rules: magic item declares a non-numeric ability_score_set.score —', item.name, bonus.score);
        return null;
    }
    return Math.max(ability.totalScore, bonus.score);
}

function resolveIncreaseTotal(item, bonus, ability, editionKey) {
    if (typeof bonus.amount !== 'number') {
        console.error('rules: magic item declares a non-numeric ability_score_increase.amount —', item.name, bonus.amount);
        return null;
    }
    const maximum = bonus.maximum?.[editionKey];
    if (typeof maximum !== 'number') {
        console.error('rules: magic item declares an ability_score_increase without a numeric per-edition maximum —', item.name, bonus.maximum);
        return null;
    }
    // "Increases by X, to a maximum of M": the increase clamps at M; a score
    // already at/above M receives NO increase — an item that "increases" never
    // lowers the score it boosts (the Primal-Champion 25 edge stays 25).
    return Math.max(ability.totalScore, Math.min(ability.totalScore + bonus.amount, maximum));
}

// Re-derive every field the trunk computed from totalScore: bonus, save (from
// scratch — the save-bonus fold stacks on this base), and each skill's bonus
// (delta-preserving: the proficiency/expertise/order additions baked at
// getAbilities time survive).
function applyAbilityScoreChange(ability, newTotal, proficiency) {
    const previousBonus = ability.bonus;
    ability.totalScore = newTotal;
    ability.bonus = Math.floor((newTotal - 10) / 2);
    ability.save = ability.proficient ? ability.bonus + proficiency : ability.bonus;
    if (Array.isArray(ability.skills)) {
        const delta = ability.bonus - previousBonus;
        for (const skill of ability.skills) {
            skill.bonus += delta;
        }
    }
}

// Picks the item's declared ability-score bonus shape. Returns undefined for
// "nothing to do" — the item declares no bonus (the normal catalog shape), OR
// the row declares BOTH shapes (refused loudly; zero writes either way).
function pickDeclaredBonus(item) {
    const setBonus = item.bonuses?.ability_score_set;
    const increaseBonus = item.bonuses?.ability_score_increase;
    if (setBonus === undefined && increaseBonus === undefined) return undefined;
    if (setBonus !== undefined && increaseBonus !== undefined) {
        console.error('rules: magic item declares BOTH ability_score_set and ability_score_increase —', item.name);
        return undefined;
    }
    return setBonus !== undefined
        ? { isSet: true, bonus: setBonus }
        : { isSet: false, bonus: increaseBonus };
}

// THEME 2 (owner rulings 2026-12-21 — .opencode/plans/owner-rulings-2026-12-21.md
// items 2.1–2.4): the ability-score half of the magic-item bonuses lane, the
// SET/INCREASE twin of applyMagicItemSaveBonuses above. TWO catalog shapes, ONE
// shared consumer, both rulesets (the fold itself is ruleset-agnostic; only the
// per-edition `maximum` lookup branches via is2024):
//   bonuses.ability_score_set        {ability, score}           → totalScore = max(total, score)
//   bonuses.ability_score_increase   {ability, amount, maximum} → totalScore = max(total, min(total + amount, maximum))
// SET rows (Amulet of Health · Gauntlets of Ogre Power · Headband of Intellect ·
// Hand of Vecna · Thunderous Greatclub · the five Belt of Giant Strength
// variants) SET the score; the belts' SET ignores the lane's hard-20 cap by
// book design ("no effect ... if your Strength ... is equal to or greater").
// INCREASE rows add; the row's per-edition `maximum` ({"5e": N, "2024": M} —
// Manuals/Tomes: 2014 "as does your maximum for that score" → 22, 2024 "to a
// maximum of 30", web-verified SRD 5.1 / SRD 5.2.1) overrides the lane's
// hard-20 cap ONLY where declared. An increase NEVER lowers a score already
// at/above the cap (the Primal-Champion 25 edge stays 25).
//
// ORDER (rules.js trunk — between getAbilities and applyMagicItemSaveBonuses):
// the fold re-derives bonus/save/skills from the new totalScore — save from
// scratch — so the save-bonus fold stacks on the RE-DERIVED base (never the
// stale one), and hit points flow through automatically (getHitPoints reads
// the CON bonus after this fold).
//
// DOCUMENTED GAPS (owner rulings 2.2/2.4 — ruled OUT of item consumers; the
// rows' fabricated bonuses claims were removed from the catalog in the same
// migration, so these are honest absences, not refusals):
//   • Potion of Giant Strength — no item-duration lane exists; a "set to 21"
//     that can never expire is a permanent false grant, worse than doing
//     nothing.
//   • Book of Vile Darkness / Deck of Many Things — choice/random-draw/paired
//     effects; expressing them needs a choice-prompt lane (a separate feature).
export function applyMagicItemAbilityScoreBonuses(playerStats) {
    const magicItems = playerStats.inventory.magicItems;
    if (!magicItems) return; // 5e getMagicItems returns null for an empty inventory — the canonical no-items shape
    if (typeof playerStats.proficiency !== 'number') {
        // The fold re-derives save (bonus + proficiency) — a missing proficiency
        // is a trunk defect; name it loudly and write nothing (NaN saves).
        console.error('rules: playerStats.proficiency is not a number — ability-score magic-item fold refused for', playerStats.name || 'unknown');
        return;
    }
    const editionKey = is2024(playerStats) ? '2024' : '5e';
    for (const item of magicItems) {
        const declared = pickDeclaredBonus(item);
        if (declared === undefined) continue; // no declaration, or refused loudly above — zero writes for this row
        const ability = findBonusAbility(playerStats, item, declared.bonus);
        if (!ability) continue; // refused loudly above — zero writes for this row
        const newTotal = declared.isSet
            ? resolveSetTotal(item, declared.bonus, ability)
            : resolveIncreaseTotal(item, declared.bonus, ability, editionKey);
        if (newTotal === null) continue; // refused loudly above — zero writes for this row
        if (newTotal === ability.totalScore) continue; // the item has no effect — the book's own no-effect clause, zero writes
        applyAbilityScoreChange(ability, newTotal, playerStats.proficiency);
    }
}
