import { checkAnyArmor, checkShieldEquipped } from './speedUtils.js';

/**
 * Shared pure helpers for the dual-ruleset attack builders
 * (attackCalc.js / attackCalc2024.js).
 */

/**
 * Strip magic item prefix (+1, +2, +3 ... any digit run) from an item name.
 * Grammar: '+N Name' — sign + enhancement digits + name. When the name starts
 * with '+' but carries no enhancement digit ('+ Longsword'), read it honestly
 * as a plain name: drop the dangling '+' marker, eat nothing from the name.
 * @param {string} itemName
 * @returns {{ baseName: string, magicBonus: number }}
 */
export function parseMagicItemName(itemName) {
    if (itemName && typeof itemName === 'string' && itemName.charAt(0) === '+') {
        const match = itemName.match(/^\+(\d+)\s*(.*)$/);
        if (match) {
            return {
                baseName: match[2].trim(),
                magicBonus: parseInt(match[1], 10),
            };
        }
        // Digit-less '+' prefix: no enhancement, remaining text is the name.
        return { baseName: itemName.slice(1).trim(), magicBonus: 0 };
    }
    return { baseName: itemName, magicBonus: 0 };
}

/**
 * Parse damage dice string to average value (e.g., "1d8" → 4.5, "2d6" → 7).
 * @param {string} diceStr
 * @returns {number}
 */
export function parseDamageDice(diceStr) {
    const match = String(diceStr).match(/(\d+)d(\d+)/);
    if (!match) return 0;
    const [, count, sides] = match;
    return parseInt(count, 10) * (parseInt(sides, 10) + 1) / 2;
}

/**
 * Resolve an equipped item name to its catalog weapon.
 * @param {Array} allEquipment
 * @param {string} itemName
 * @returns {{ baseName: string, magicBonus: number, weapon: Object|undefined }}
 */
export function resolveWeapon(allEquipment, itemName) {
    const { baseName, magicBonus } = parseMagicItemName(itemName);
    return { baseName, magicBonus, weapon: allEquipment.find(item => item.name === baseName) };
}

/**
 * True if the given weapon has the Light property.
 * @param {Object} weapon
 * @returns {boolean}
 */
export function weaponHasLight(weapon) {
    return Boolean(weapon && weapon.properties && weapon.properties.some(p => p.toLowerCase() === 'light'));
}

/**
 * True if the given weapon has the Monk property (B2-5 Martial Arts ability
 * substitution gate). The disk 'Monk' property list (public/data/
 * equipment.json, shared by both rulesets) = the 2014 derived monk-weapon
 * set (shortsword + the simple melee weapons without two-handed/heavy)
 * PLUS the Scimitar — a 2024 addition (public/data/2024/classes.json Monk
 * L1 Martial Arts: "Simple Melee weapons, Martial Melee weapons with Light
 * property"). The 2014 Scimitar is Martial Melee — outside the 2014 derived
 * set — so the property rides the version-agnostic row into both lanes.
 *
 * The spread is INTENTIONAL — adjudicated, do NOT "fix" (ledger #12,
 * test-maintain-gated.md, SESSION 34 wave 2, fixpass#1029, DECIDED (a)):
 * ACCEPT this 5e leniency. The Scimitar 'Monk' is the ADJUDICATED
 * 2024-eligibility face (owner ruling 5.2 / fixpass#962 — reverting it would
 * contradict that ruling), and ONE version-agnostic row cannot express
 * per-edition properties without schema work (edition split = feature-scale,
 * EXCLUDED). The Greatclub is the spread's other half: its 'Two-Handed'
 * keeps it OUT of the derived set in BOTH lanes even though the app's own
 * 2024 class text (public/data/2024/classes.json Monk L1, bare "Simple Melee
 * weapons") would admit it — the per-edition derivation tension ruling 5.2
 * filed out-of-scope, resolved by the same no-split ruling. Pins: the 5e-lane
 * disk+behavior lock at attackCalc-5e-martial-arts.test.js "ledger #12";
 * the 2024 twin at attackCalc2024.cla225-martial-arts-gate.test.js F23.
 * @param {Object} weapon
 * @returns {boolean}
 */
export function weaponHasMonk(weapon) {
    return Boolean(weapon && weapon.properties && weapon.properties.some(p => p.toLowerCase() === 'monk'));
}

/**
 * CLA-225 / B2-5: the canonical Martial Arts gate, shared by BOTH rulesets'
 * attack lanes (moved here from attackCalc2024.js so the 5e lane can reuse the
 * one gate instead of duplicating it). Book text, both editions:
 * - 2014 PHB: "You gain the following benefits while you are unarmed or
 *   wielding only monk weapons and you aren't wearing armor or wielding a
 *   shield."
 * - 2024 PHB: "You gain the following benefits while you are unarmed or
 *   wielding only Monk weapons and not wearing armor or wielding a Shield."
 * The gate closes on armor/shield OR any equipped weapon lacking the Monk
 * property; non-weapon equipped items (Bedroll etc.) never close it.
 * @param {Object} playerStats
 * @param {Array} allEquipment
 * @returns {boolean}
 */
export function canUseMartialArts(playerStats, allEquipment) {
    if (playerStats.class?.name !== 'Monk') return false;
    const equippedItems = playerStats.inventory?.equipped || [];
    if (checkAnyArmor(equippedItems, allEquipment) || checkShieldEquipped(equippedItems)) return false;
    return equippedItems.every(itemName => {
        const { weapon } = resolveWeapon(allEquipment, itemName);
        const isWeapon = weapon && weapon.equipment_category === 'Weapon';
        return !isWeapon || weaponHasMonk(weapon);
    });
}

/**
 * CLA-225 / W-MONK #43: the canonical Martial Arts die swap — ONE face shared
 * by BOTH rulesets' attack lanes (fixpass#961, hygiene batch 6: the
 * byte-identical twins in attackCalc.js / attackCalc2024.js converge here,
 * next to the gate they serve). While the gate (canUseMartialArts) is open,
 * the MA die replaces the normal damage die of every monk-weapon attack row:
 * - 2014 PHB: "You can roll a d4 in place of the normal damage of your
 *   unarmed strike or monk weapon. This die changes as you gain monk levels,
 *   as shown in the Martial Arts column of the Monk table." (the 2014 ladder
 *   d4@1-4, d6@5-10, d8@11-16, d10@17-20 — CAPS at d10; Perfect Self does
 *   not raise it — lives in the disk class_specific.martial_arts rows,
 *   public/data/classes.json, pinned by classRules.test.js getMonkFeatures.)
 * - 2024 PHB: the Dexterous Attacks equivalent.
 * Unarmed rows are skipped (buildMonkAttacks already carries the MA die),
 * rows without the Monk property are untouched, and the formula's leading
 * dice run is swapped in place. The callers own their own validate-first
 * guard contracts BEFORE calling this (5e pushMartialArtsBenefits:
 * dice_count + dice_value, F15/F17; 2024 getAttacks: the getMartialArtsDie
 * null check, #947/F14; both refuse loudly with zero fabricated rows — the
 * #1243 idiom), so the swap itself stays a pure row transform.
 * @param {Object[]} attacks
 * @param {string} diceStr e.g. '1d6'
 */
export function applyMartialArtsDie(attacks, diceStr) {
    for (const attack of attacks) {
        if (attack.weaponType === 'unarmed') continue;
        if (!(attack.properties || []).some(p => String(p).toLowerCase() === 'monk')) continue;
        const diceMatch = String(attack.damage || '').match(/^\d+d\d+/);
        if (!diceMatch) continue;
        attack.damage = diceStr + attack.damage.slice(diceMatch[0].length);
        attack.damageFormula = String(attack.damageFormula || '').replace(diceMatch[0], diceStr);
    }
}

/**
 * Pick the highest average-damage weapon from a list of equipped names.
 * @param {Array} allEquipment
 * @param {string[]} names
 * @returns {{ name: string, weapon: Object, baseName: string }|null}
 */
export function pickHighestDamageWeapon(allEquipment, names) {
    let best = null;
    let bestAvgDamage = -1;
    for (const name of names) {
        const { baseName, weapon } = resolveWeapon(allEquipment, name);
        if (weapon) {
            const avg = parseDamageDice(weapon.damage.damage_dice);
            if (avg > bestAvgDamage) {
                bestAvgDamage = avg;
                best = { name, weapon, baseName };
            }
        }
    }
    return best;
}

/**
 * Push Action attacks for each found weapon name in the list.
 * @param {Object[]} attacks
 * @param {Array} allEquipment
 * @param {string[]} names
 * @param {Function} builder - (weapon, name) => attack
 */
export function pushWeaponAttacks(attacks, allEquipment, names, builder) {
    for (const name of names) {
        const { weapon } = resolveWeapon(allEquipment, name);
        if (weapon) {
            attacks.push(builder(weapon, name));
        }
    }
}

/**
 * Build fallback unarmed strike attacks when no weapons produce attacks.
 * Identical for both rulesets.
 * @param {number} strMod
 * @param {number} proficiency
 * @param {boolean} twoWeaponFighting - add a Bonus Action unarmed strike
 * @param {boolean} blessedWarrior
 * @returns {Object[]}
 */
export function buildFallbackUnarmedAttacks(strMod, proficiency, twoWeaponFighting, blessedWarrior) {
    const blessedWarriorHit = blessedWarrior ? 2 : 0;
    const base = {
        name: 'Unarmed Strike',
        damage: `1d4${strMod >= 0 ? '+' : ''}${strMod}`,
        damageType: 'Bludgeoning',
        damageFormula: `Damage Formula = Unarmed Strike (1d4) + Strength Bonus (${strMod})`,
        hitBonus: strMod + proficiency + blessedWarriorHit,
        hitBonusFormula: `To Hit Bonus Formula = Strength Bonus (${strMod}) + Proficiency (${proficiency})${blessedWarriorHit ? ' + Blessed Warrior (2)' : ''}`,
        range: 5,
        weaponType: 'unarmed',
    };
    const attacks = [{ ...base, type: 'Action' }];
    if (twoWeaponFighting) {
        attacks.push({ ...base, type: 'Bonus Action' });
    }
    return attacks;
}
