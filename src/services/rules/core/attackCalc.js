import { getCurrentCombatRound } from '../../encounters/combatData.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { collectWeaponMastery } from '../../combat/automation/automationPassives.js';
import { buildStarryFormLuminousArrow } from './starryFormDamage.js';
import {
    parseMagicItemName,
    parseDamageDice,
    resolveWeapon,
    weaponHasLight,
    weaponHasMonk,
    pickHighestDamageWeapon,
    pushWeaponAttacks,
    buildFallbackUnarmedAttacks,
    canUseMartialArts,
    applyMartialArtsDie,
} from './attackWeaponUtils.js';

export { parseMagicItemName, parseDamageDice };

/**
 * Find equipped weapon names filtered by range (Melee or Ranged).
 * @param {Array} allEquipment
 * @param {Array} equipped
 * @param {string} weaponRange - 'Melee' or 'Ranged'
 * @returns {string[]}
 */
export function findEquippedWeapons(allEquipment, equipped, weaponRange) {
    if (equipped == null) { console.error('[attackCalc] Missing array:', equipped); throw new Error('Expected array, got ' + equipped); }
    return equipped.filter(itemName => {
        if (!itemName || typeof itemName !== 'string') return false;
        const { baseName } = parseMagicItemName(itemName);
        const item = allEquipment.find(item => item.name === baseName);
        return item && item.equipment_category === 'Weapon' && item.weapon_range === weaponRange;
    });
}

/**
 * Build a weapon attack object from the given parameters.
 * @param {Object} opts
 * @returns {Object} attack
 */
function computeTotalDamageModifier({ abilityBonus, magicBonus, includeAbilityBonusInDamage, extraDamage }) {
    let totalDamageModifier = 0;
    if (includeAbilityBonusInDamage) {
        totalDamageModifier += abilityBonus;
    }
    if (magicBonus) {
        totalDamageModifier += magicBonus;
    }
    if (extraDamage) {
        // extraDamage may be a ' + '-joined concatenation of independent flat
        // bonuses (e.g. '+2 + +2' = Dueling + Druidic Warrior, '+3 + +2' = TWF
        // off-hand + Druidic Warrior). Sum EVERY signed term so the total matches
        // the full extraDamageLabel buildDamageDisplay appends to the formula.
        // Single-term faces ('+2') are unchanged. No term overlaps the ability or
        // magic bonus counted above: the sole ability-bearing term (the TWF
        // off-hand '+bonus') is authored with includeAbilityBonusInDamage=false.
        const extraTerms = extraDamage.match(/[+-]?\d+/g);
        if (extraTerms) {
            for (const term of extraTerms) {
                totalDamageModifier += parseInt(term, 10);
            }
        }
    }
    return totalDamageModifier;
}

function appendAbilityToDamageFormula(damageFormula, abilityName, abilityBonus, magicBonus, includeAbilityBonusInDamage) {
    if (magicBonus) {
        if (includeAbilityBonusInDamage) {
            damageFormula += ` + ${abilityName} Bonus (${abilityBonus})`;
        }
        damageFormula += ` + Weapon Magic Bonus (${magicBonus})`;
    } else if (includeAbilityBonusInDamage) {
        damageFormula += ` + ${abilityName} Bonus (${abilityBonus})`;
    }
    return damageFormula;
}

function buildDamageDisplay({ damageDice, totalDamageModifier, abilityName, abilityBonus, magicBonus, includeAbilityBonusInDamage, extraDamage, extraDamageLabel }) {
    let damage = damageDice;
    let damageFormula = `Damage Formula = Weapon (${damageDice})`;

    if (magicBonus || includeAbilityBonusInDamage || extraDamage) {
        damage += totalDamageModifier >= 0 ? `+${totalDamageModifier}` : `${totalDamageModifier}`;
    }

    damageFormula = appendAbilityToDamageFormula(damageFormula, abilityName, abilityBonus, magicBonus, includeAbilityBonusInDamage);

    if (extraDamage) {
        damageFormula += ` + ${extraDamageLabel}`;
    }

    return { damage, damageFormula };
}

export function buildWeaponAttack(opts) {
    const {
        weapon,
        weaponName,
        abilityBonus,
        abilityName,
        proficiency,
        actionType,
        // Extra damage components (e.g., Dueling +2, Two-Weapon Fighting +bonus)
        extraDamage = '',
        extraDamageLabel = '',
        // Extra hit bonus components (e.g., Archery +2)
        extraHitBonus = 0,
        extraHitBonusLabel = '',
        // When false, skip adding ability bonus to damage string (used for off-hand)
        includeAbilityBonusInDamage = true,
        // Weapon category for automation matching ('melee', 'ranged', 'unarmed', or '')
        weaponType = '',
    } = opts;

    const { magicBonus } = parseMagicItemName(weaponName);

    // Calculate the total numeric modifier for display (combines ability, magic, and extra damage)
    const totalDamageModifier = computeTotalDamageModifier({ abilityBonus, magicBonus, includeAbilityBonusInDamage, extraDamage });
    const { damage, damageFormula } = buildDamageDisplay({ damageDice: weapon.damage.damage_dice, totalDamageModifier, abilityName, abilityBonus, magicBonus, includeAbilityBonusInDamage, extraDamage, extraDamageLabel });

    let toHitBonus = abilityBonus + proficiency;
    let hitBonusFormula = `To Hit Bonus Formula = ${abilityName} Bonus (${abilityBonus}) + Proficiency (${proficiency})`;

    if (magicBonus) {
        toHitBonus += magicBonus;
        hitBonusFormula += ` + Weapon Magic Bonus (${magicBonus})`;
    }

    if (extraHitBonus) {
        toHitBonus += extraHitBonus;
        hitBonusFormula += ` + ${extraHitBonusLabel}`;
    }

    return {
        name: weaponName,
        damage,
        damageType: weapon.damage.damage_type,
        damageFormula,
        hitBonus: toHitBonus,
        hitBonusFormula,
        range: weapon.range.normal,
        type: actionType,
        weaponType,
        mastery: weapon.mastery || null,
        properties: weapon.properties || [],
    };
}

/**
 * Build monk unarmed strike attacks.
 * @param {Object} opts
 * @returns {Object[]} two attack objects (Action and Bonus Action)
 */
export function buildMonkAttacks(opts) {
    const { diceStr, dexterityBonus, proficiency } = opts;

    return [
        {
            name: 'Unarmed Strike',
            damage: `${diceStr}${dexterityBonus >= 0 ? '+' : ''}${dexterityBonus}`,
            damageType: 'Bludgeoning',
            damageFormula: `Damage Formula = Monk Open Hand (${diceStr}) + Dexterity Bonus (${dexterityBonus})`,
            hitBonus: dexterityBonus + proficiency,
            hitBonusFormula: `To Hit Bonus Formula = Dexterity Bonus (${dexterityBonus}) + Proficiency (${proficiency})`,
            range: 5,
            type: 'Action',
            weaponType: 'unarmed',
        },
        {
            name: 'Unarmed Strike',
            damage: `${diceStr}${dexterityBonus >= 0 ? '+' : ''}${dexterityBonus}`,
            damageType: 'Bludgeoning',
            damageFormula: `Damage Formula = Monk Open Hand (${diceStr}) + Dexterity Bonus (${dexterityBonus})`,
            hitBonus: dexterityBonus + proficiency,
            hitBonusFormula: `To Hit Bonus Formula = Dexterity Bonus (${dexterityBonus}) + Proficiency (${proficiency})`,
            range: 5,
            type: 'Bonus Action',
            weaponType: 'unarmed',
        },
    ];
}

/**
 * pushMartialArtsBenefits — the W-MONK #42/#43 MA block body: the monk-weapon
 * die swap + the DEX unarmed rows, gated by the canonical Martial Arts gate
 * (canUseMartialArts — the caller checks it). fixpass#953 (F17) extracted the
 * block verbatim from getAttacks (cyclomatic budget) and landed the two guard
 * faces; every refusal path contributes ZERO rows (the #1243 idiom — no
 * fabricated rows, no fabricated +0 DEX).
 * @param {Object[]} attacks the rows built so far (mutated: die swap + pushes)
 * @param {Object} playerStats
 * @param {Object|undefined} dexterity the Dexterity ability row (may be absent)
 * @param {number} proficiency
 */
function pushMartialArtsBenefits(attacks, playerStats, dexterity, proficiency) {
    // fixpass#953 (F17 Face 1, Class C — exact mirror of the #1243
    // dexterity guard in attackCalc2024.js:699-700): the bare
    // dexterity.bonus deref into buildMonkAttacks below threw a TypeError
    // on an absent Dexterity row instead of refusing. The #1243 idiom:
    // loud console.error + skip BOTH the die swap and the MA unarmed rows.
    // (The melee lane's own ability derefs are a DIFFERENT face,
    // deliberately unguarded — see resolveMeleeAbilityPair's doc +
    // abilities-guard.test.js's throw-parity pin.)
    if (!dexterity) {
        console.error('attackCalc: Dexterity row missing — refusing Martial Arts unarmed rows (#1243)');
        return;
    }
    // #17/#18 family (adjudication 2026-12-27, short-list item 11 — index-read
    // core-calc find-hardening): the index read class_levels[level-1] MISSED the
    // level-matching row on sparse/shifted ladders (the #18 fleet defect — the
    // CharClassFeatures.getClassLevel / charSummaryCalc.js twins; the 2024 twin
    // attackCalc2024.js:488 already reads BY LEVEL). On a sparse ladder the miss
    // silently cost a HEALTHY Monk his Martial Arts benefits (the dice gate below
    // refused on the absent face), and a shifted ladder silently swapped the
    // WRONG level's die. The fleet .find idiom reads the row BY LEVEL. The
    // fixpass#950/#953/#1006 dice-validation gate below stays the honest refusal
    // (keep-with-evidence — an ALREADY-LANDED loud gate): an absent row (find
    // miss) routes into it — loud console.error + zero fabricated rows (the
    // #1243 idiom). ONE log per refusal — no second gate here (the lane's
    // exactly-once log contract, attackCalc-5e-martial-arts-gate.test.js).
    const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
    const martialArts = classLevel?.class_specific?.martial_arts;
    // fixpass#950 (F15, Class C family extension of #947): validate the die
    // BEFORE building the expression — the former object-truthy guard let a
    // row whose martial_arts object is present but whose dice_value is
    // absent/corrupt build `1dundefined`/`1dnull` junk into every swapped
    // row. Number-normalized, finite-and-positive — the contract of both
    // classRules getters (classRules.getMonkFeatures / classRules2024.
    // getMartialArtsDie). On missing/corrupt: loud console.error + skip
    // BOTH the die swap and the MA unarmed rows (the #1243 idiom) — zero
    // fabricated rows. The 5e disk authors dice_value on every Monk row
    // (20/20 census, #947), so this is reachable only via a corrupt
    // character file — the guard is the family law, not a reachability bet.
    // fixpass#953 (F17 Face 2, Class A): dice_count joins the SAME
    // validation pass — the unvalidated count face would still fabricate
    // `undefinedd6`/`nulld6` junk from an absent/corrupt dice_count. Same
    // contract (Number-normalized, finite-and-positive); the 2024 twin
    // hardcodes `1d` (no count field — its getter returns the die only), so
    // the 5e shape validates the disk value (20/20 census: dice_count is 1
    // on every Monk row).
    const rawDie = martialArts?.dice_value;
    const rawCount = martialArts?.dice_count;
    const die = Number(rawDie);
    const diceCount = Number(rawCount);
    // fixpass#1006 (ledger #10, Theme-1 die family): integer-and-positive —
    // isInteger subsumes isFinite; a fractional face/count (1.5 → '1d1.5' junk
    // vocabulary, #953 finding 3) is refused here. Integer path byte-identical.
    if (!Number.isInteger(die) || die <= 0 || !Number.isInteger(diceCount) || diceCount <= 0) {
        console.error('attackCalc: Martial Arts dice count or value missing or corrupt — refusing the MA die swap + unarmed rows (F15/F17)');
        return;
    }
    const diceStr = `${diceCount}d${die}`;
    applyMartialArtsDie(attacks, diceStr);
    attacks.push(...buildMonkAttacks({ diceStr, dexterityBonus: dexterity.bonus, proficiency }));
}

/**
 * Build an Action attack for a ranged weapon with Archery / Thrown Weapon Fighting bonuses.
 * @param {Object} weapon
 * @param {string} weaponName
 * @param {Object} ctx - { dexterity, proficiency, fightingStyles, hasThrownWeaponFighting }
 * @returns {Object} attack
 */
function buildRangedActionAttack(weapon, weaponName, ctx) {
    const archeryBonus = ctx.fightingStyles.includes('Archery') ? 2 : 0;
    const thrownProfBonus = ctx.hasThrownWeaponFighting && weapon.properties && weapon.properties.some(p => p.toLowerCase() === 'thrown') ? ctx.proficiency : 0;
    return buildWeaponAttack({
        weapon,
        weaponName,
        abilityBonus: ctx.dexterity.bonus,
        abilityName: 'Dexterity',
        proficiency: ctx.proficiency,
        actionType: 'Action',
        // fix#348(d): stamp 'ranged' — mirrors the light-ranged off-hand sibling call in
        // buildRangedAttacks :298 (`weaponType: 'ranged',`) and the melee main-hand twins
        // :355/:412 (`weaponType: 'melee',`). Pre-fix this builder omitted the key and
        // took the '' default (:102), so six consumers that filter weaponType==='ranged'
        // misread main-hand bow rows: sneak-attack eligibility (contextBuilder-sync.js:547
        // `hasFinesse || attack.weaponType === 'ranged'` — a non-finesse bow failed CLOSED,
        // no sneak dice ever), superiority maneuver context (combatSuperiorityQueries.js:20
        // isWeaponAttack — maneuvers never offered on bow attacks), War Priest weapon pick
        // (bonusActionAttackHandler.js:24), ranged-hit reduction trigger
        // (damageReductionHandler.js:68), and the Riposte / adjacent-reaction ranged
        // refusals (executeActionManeuvers.js:471, reactionDamageHandler.js:151 — those two
        // failed OPEN on '' , accepting ranged attacks into melee-only reactions).
        weaponType: 'ranged',
        extraHitBonus: archeryBonus + thrownProfBonus,
        extraHitBonusLabel: [
            archeryBonus ? 'Archery Fighting Style (2)' : '',
            thrownProfBonus ? 'Thrown Weapon Fighting (Proficiency)' : ''
        ].filter(Boolean).join(' + ') || '',
    });
}

/**
 * Build all ranged weapon attacks (5e).
 * @param {Object} ctx
 * @returns {Object[]}
 */
function buildRangedAttacks(ctx) {
    const { allEquipment, playerStats, fightingStyles, dexterity, proficiency } = ctx;
    const attacks = [];
    const rangedWeapons = findEquippedWeapons(allEquipment, playerStats.inventory.equipped, 'Ranged');
    ctx.rangedCount = rangedWeapons.length;
    ctx.hasThrownWeaponFighting = fightingStyles.includes('Thrown Weapon Fighting');
    if (rangedWeapons.length === 0) return attacks;

    // Separate non-light and light ranged weapons
    const nonLightRanged = rangedWeapons.filter(name => {
        const { weapon } = resolveWeapon(allEquipment, name);
        return weapon && !weaponHasLight(weapon);
    });
    const lightRanged = rangedWeapons.filter(name => weaponHasLight(resolveWeapon(allEquipment, name).weapon));

    // All non-light ranged weapons → Action
    pushWeaponAttacks(attacks, allEquipment, nonLightRanged,
        (weapon, name) => buildRangedActionAttack(weapon, name, ctx));

    if (lightRanged.length === 0) return attacks;

    const hasCrossbowExpert = (playerStats.feats || []).some(f => f && f.toLowerCase && f.toLowerCase().includes('crossbow expert'));

    // < 2 light ranged → all Action
    if (lightRanged.length < 2) {
        pushWeaponAttacks(attacks, allEquipment, lightRanged,
            (weapon, name) => buildRangedActionAttack(weapon, name, ctx));
        return attacks;
    }

    // >= 2 light ranged → highest damage Action, rest Bonus Action
    const bestWeapon = pickHighestDamageWeapon(allEquipment, lightRanged);
    if (bestWeapon) {
        attacks.push(buildRangedActionAttack(bestWeapon.weapon, bestWeapon.name, ctx));
    }
    let bestSkipped = false;
    for (const rangedWeaponName of lightRanged) {
        if (rangedWeaponName === bestWeapon.name && !bestSkipped) {
            bestSkipped = true;
            continue;
        }
        const { baseName, weapon: rangedWeapon } = resolveWeapon(allEquipment, rangedWeaponName);
        if (rangedWeapon) {
            const isHandCrossbow = baseName === 'Hand Crossbow';
            const includeAbilityBonus = hasCrossbowExpert && isHandCrossbow;
            attacks.push(buildWeaponAttack({
                weapon: rangedWeapon,
                weaponName: rangedWeaponName,
                abilityBonus: dexterity.bonus,
                abilityName: 'Dexterity',
                proficiency,
                actionType: 'Bonus Action',
                weaponType: 'ranged',
                includeAbilityBonusInDamage: includeAbilityBonus,
            }));
        }
    }
    return attacks;
}

/**
 * Thrown Weapon Fighting: treat equipped short swords as thrown ranged weapons.
 * @param {Object} ctx
 * @returns {Object[]}
 */
function buildThrownShortSwordAttacks(ctx) {
    const { allEquipment, playerStats, dexterity, proficiency, hasThrownWeaponFighting } = ctx;
    const attacks = [];
    if (!hasThrownWeaponFighting) return attacks;

    for (const equippedName of playerStats.inventory.equipped) {
        if (!equippedName || typeof equippedName !== 'string') continue;
        const { weapon } = resolveWeapon(allEquipment, equippedName);
        if (weapon && weapon.name === 'Shortsword' && weapon.weapon_range === 'Melee') {
            attacks.push(buildWeaponAttack({
                weapon,
                weaponName: equippedName,
                abilityBonus: dexterity.bonus,
                abilityName: 'Dexterity',
                proficiency,
                actionType: 'Action',
                extraHitBonus: proficiency,
                extraHitBonusLabel: 'Thrown Weapon Fighting (Proficiency)',
            }));
            break;
        }
    }
    return attacks;
}

/**
 * Build a main-hand (Action) melee attack with Dueling / Blessed Warrior / Druidic Warrior bonuses.
 * @param {Object} weapon
 * @param {string} weaponName
 * @param {Object} ctx
 * @param {boolean} isDueling
 * @returns {Object} attack
 */
function buildMeleeMainHandAttack(weapon, weaponName, ctx, isDueling) {
    const blessedWarriorHitBonus = ctx.hasBlessedWarrior ? 2 : 0;
    const druidicWarriorDamage = ctx.hasDruidicWarrior ? '+2' : '';
    const druidicWarriorLabel = ctx.hasDruidicWarrior ? 'Druidic Warrior (2)' : '';
    return buildWeaponAttack({
        weapon,
        weaponName,
        abilityBonus: ctx.bonus,
        abilityName: ctx.abilityName,
        proficiency: ctx.proficiency,
        actionType: 'Action',
        weaponType: 'melee',
        extraDamage: [isDueling ? '+2' : '', druidicWarriorDamage].filter(Boolean).join(' + '),
        extraDamageLabel: [isDueling ? 'Dueling Fighting Style (2)' : '', druidicWarriorLabel].filter(Boolean).join(' + ') || '',
        extraHitBonus: blessedWarriorHitBonus,
        extraHitBonusLabel: blessedWarriorHitBonus ? 'Blessed Warrior (2)' : '',
    });
}

/**
 * Resolve off-hand action type, honoring Nick mastery used this round.
 * Reads the runtime store when a campaign is active.
 * @param {string} offBaseName
 * @param {Object} playerStats
 * @returns {string} 'Action' or 'Bonus Action'
 */
function resolveOffHandActionType(offBaseName, playerStats) {
    if (!playerStats.campaignName) return 'Bonus Action';
    const nickAvailable = collectWeaponMastery(offBaseName, playerStats);
    const hasNick = nickAvailable.baseMastery === 'Nick' || (nickAvailable.extraMasteries || []).includes('Nick');
    if (!hasNick) return 'Bonus Action';
    const currentRound = getCurrentCombatRound(playerStats.campaignName);
    const nickUsedRound = getRuntimeValue(playerStats.name, '_Nick_UsedRound', playerStats.campaignName);
    return nickUsedRound?.round === currentRound ? 'Action' : 'Bonus Action';
}

/**
 * Detect an equipped Shield among the player's equipped items.
 * @param {Object} playerStats
 * @returns {boolean}
 */
function hasEquippedShield(playerStats) {
    const equippedItems = playerStats.inventory?.equipped || [];
    return equippedItems.some(name => {
        const parsedName = name.includes('(') ? name.substring(0, name.indexOf('(')).trim() : name;
        return parsedName === 'Shield';
    });
}

/**
 * Build one off-hand light melee attack (Nick mastery + Two-Weapon Fighting).
 * @param {Array} allEquipment
 * @param {string} weaponName
 * @param {Object} offCtx
 * @returns {Object|null} attack or null when the weapon cannot be resolved
 */
function buildLightMeleeOffHandAttack(allEquipment, weaponName, offCtx) {
    const { baseName: offBaseName, weapon: offHandWeapon } = resolveWeapon(allEquipment, weaponName);
    if (!offHandWeapon) return null;
    const appliesTwoWeapon = offCtx.isTwoWeapon && offCtx.mainHandIsLight && !offCtx.hasShield;
    const extraHitBonus = offCtx.hasBlessedWarrior ? 2 : 0;
    // W12(a): the off-hand row reads its own weapon's gated ability pair
    // (+ B2-5 MA substitution — same gate state as the main hand).
    const { bonus, abilityName } = resolveMeleeAbilityPair(offCtx.strength, offCtx.dexterity, offHandWeapon, offCtx.martialArtsOpen);
    return buildWeaponAttack({
        weapon: offHandWeapon,
        weaponName,
        abilityBonus: bonus,
        abilityName,
        proficiency: offCtx.proficiency,
        actionType: resolveOffHandActionType(offBaseName, offCtx.playerStats),
        weaponType: 'melee',
        includeAbilityBonusInDamage: false,
        extraDamage: [appliesTwoWeapon ? `+${bonus}` : '', offCtx.hasDruidicWarrior ? '+2' : ''].filter(Boolean).join(' + '),
        extraDamageLabel: [appliesTwoWeapon ? `Two-Weapon Fighting Style (${bonus})` : '', offCtx.hasDruidicWarrior ? 'Druidic Warrior (2)' : ''].filter(Boolean).join(' + ') || '',
        extraHitBonus,
        extraHitBonusLabel: extraHitBonus ? 'Blessed Warrior (2)' : '',
    });
}

/**
 * Build the off-hand attacks for the light melee weapons beyond the main hand.
 * @param {Array} allEquipment
 * @param {string[]} lightMelee
 * @param {Object|null} bestWeapon the weapon already used as main hand
 * @param {Object} offCtx
 * @returns {Object[]}
 */
function buildLightOffHandAttacks(allEquipment, lightMelee, bestWeapon, offCtx) {
    const attacks = [];
    let bestSkipped = false;
    for (const meleeWeaponName of lightMelee) {
        if (meleeWeaponName === bestWeapon.name && !bestSkipped) {
            bestSkipped = true;
            continue;
        }
        const attack = buildLightMeleeOffHandAttack(allEquipment, meleeWeaponName, offCtx);
        if (attack) attacks.push(attack);
    }
    return attacks;
}

/**
 * W12(a) FINESSE GATE (owner ruling, run2#2731/#2732/#2733) + B2-5 MARTIAL
 * ARTS SUBSTITUTION. Only FINESSE weapons take the STR-or-DEX choice (max,
 * tie → Dexterity); non-finesse melee reads Strength only — UNLESS the B2-5
 * Martial Arts gate is open and the weapon is a monk weapon, which then reads
 * DEX for attack AND damage (2014 PHB: "You can use Dexterity instead of
 * Strength for the attack and damage rolls of your unarmed strikes and monk
 * weapons"). Branch order: finesse first (a finesse MONK weapon keeps its
 * choice — both grants point the same way), then the MA substitution (a
 * substitution, not a choice — DEX applies even when STR is higher; #736
 * no-max law: no max() laundering back into the lane), then Strength.
 * Twin of attackCalc2024.js's resolver WITHOUT the #1243 strict-presence
 * refuse lane — the 5e twin is unguarded by design (abilities-guard.test.js
 * pins the throw parity); a missing ability row throws TypeError exactly as
 * the pre-gate ctx.strength/ctx.dexterity derefs did.
 * @param {Object} strength
 * @param {Object} dexterity
 * @param {Object} weapon the weapon whose properties decide the gate
 * @param {boolean} [martialArtsOpen] the canonical Martial Arts gate state
 *   (canUseMartialArts — computed once in getAttacks)
 * @returns {{ bonus: number, abilityName: string }}
 */
function resolveMeleeAbilityPair(strength, dexterity, weapon, martialArtsOpen) {
    const isFinesse = (weapon.properties || []).some(p => String(p).toLowerCase() === 'finesse');
    if (isFinesse) {
        const bonus = Math.max(strength.bonus, dexterity.bonus);
        const abilityName = strength.bonus > dexterity.bonus ? 'Strength' : 'Dexterity';
        return { bonus, abilityName };
    }
    if (martialArtsOpen && weaponHasMonk(weapon)) {
        return { bonus: dexterity.bonus, abilityName: 'Dexterity' };
    }
    return { bonus: strength.bonus, abilityName: 'Strength' };
}

/**
 * Build all melee weapon attacks (5e).
 * @param {Object} ctx
 * @returns {Object[]}
 */
function buildMeleeAttacks(ctx) {
    const { allEquipment, playerStats, fightingStyles, rangedCount } = ctx;
    const attacks = [];
    const meleeWeaponNames = findEquippedWeapons(allEquipment, playerStats.inventory.equipped, 'Melee');
    if (meleeWeaponNames.length === 0) return attacks;

    const isDueling = fightingStyles.includes('Dueling') && meleeWeaponNames.length === 1 && rangedCount === 0;
    // W12(a) Finesse gate + B2-5 MA substitution: every melee row resolves its
    // OWN gated ability pair — Finesse weapons take max(STR, DEX) (tie →
    // Dexterity), non-finesse monk weapons read DEX while the Martial Arts
    // gate is open, everything else reads Strength only.
    const meleeCtx = weapon => ({ ...ctx, ...resolveMeleeAbilityPair(ctx.strength, ctx.dexterity, weapon, ctx.martialArtsOpen) });
    const mainHandBuilder = (weapon, name) => buildMeleeMainHandAttack(weapon, name, meleeCtx(weapon), isDueling);

    // Separate non-light and light melee weapons
    const nonLightMelee = meleeWeaponNames.filter(name => {
        const { weapon } = resolveWeapon(allEquipment, name);
        return weapon && !weaponHasLight(weapon);
    });
    const lightMelee = meleeWeaponNames.filter(name => weaponHasLight(resolveWeapon(allEquipment, name).weapon));

    // All non-light melee weapons → Action
    pushWeaponAttacks(attacks, allEquipment, nonLightMelee, mainHandBuilder);

    if (lightMelee.length === 0) return attacks;

    // < 2 light melee → all Action
    if (lightMelee.length < 2) {
        pushWeaponAttacks(attacks, allEquipment, lightMelee, mainHandBuilder);
        return attacks;
    }

    // >= 2 light melee → highest damage Action, rest Bonus Action with Nick + Two-Weapon Fighting
    const bestWeapon = pickHighestDamageWeapon(allEquipment, lightMelee);
    if (bestWeapon) {
        attacks.push(mainHandBuilder(bestWeapon.weapon, bestWeapon.name));
    }

    // Use the highest damage light weapon as "main hand" for TWF check
    const offCtx = {
        strength: ctx.strength,
        dexterity: ctx.dexterity,
        playerStats,
        proficiency: ctx.proficiency,
        hasBlessedWarrior: ctx.hasBlessedWarrior,
        hasDruidicWarrior: ctx.hasDruidicWarrior,
        isTwoWeapon: fightingStyles.includes('Two-Weapon Fighting'),
        mainHandIsLight: weaponHasLight(bestWeapon?.weapon),
        hasShield: hasEquippedShield(playerStats),
        martialArtsOpen: ctx.martialArtsOpen,
    };
    attacks.push(...buildLightOffHandAttacks(allEquipment, lightMelee, bestWeapon, offCtx));
    return attacks;
}

/**
 * Build all attack entries for a character (5e rules).
 * @param {Array} allEquipment
 * @param {Array} allSpells
 * @param {Object} playerStats
 * @returns {Object[]}
 */
export function getAttacks(allEquipment, allSpells, playerStats) {
    const strength = playerStats.abilities.find(a => a.name === 'Strength');
    const dexterity = playerStats.abilities.find(a => a.name === 'Dexterity');
    // THEME 2.5 unification (owner ruling 2026-12-21): read the TRUNK
    // proficiency — rules.js folds magic-item bonuses.proficiency_bonus (Ioun
    // Stone of Mastery +1) into playerStats.proficiency; weapon attack to-hits
    // read this one field.
    const proficiency = playerStats.proficiency;
    const fightingStyles = playerStats.class?.fightingStyles != null ? playerStats.class.fightingStyles : [];

    // B2-5: the canonical Martial Arts gate (shared with the 2024 lane —
    // attackWeaponUtils.canUseMartialArts) drives the monk-weapon ability
    // substitution in the melee rows AND the W-MONK #42/#43 MA block below
    // (die swap + DEX unarmed rows — the 2014 PHB gates every Martial Arts
    // benefit on the same "unarmed or wielding only monk weapons and you
    // aren't wearing armor or wielding a shield" conditions).
    const martialArtsOpen = canUseMartialArts(playerStats, allEquipment);

    const ctx = {
        allEquipment,
        playerStats,
        strength,
        dexterity,
        proficiency,
        fightingStyles,
        hasBlessedWarrior: fightingStyles.includes('Blessed Warrior'),
        hasDruidicWarrior: fightingStyles.includes('Druidic Warrior'),
        hasThrownWeaponFighting: false,
        martialArtsOpen,
        rangedCount: 0,
    };

    const attacks = [
        ...buildRangedAttacks(ctx),
        ...buildThrownShortSwordAttacks(ctx),
        ...buildMeleeAttacks(ctx),
    ];

    // W-MONK #42/#43: the canonical gate opens BOTH 2014 Martial Arts
    // benefits — the monk-weapon die swap ("You can roll a d4 in place of
    // the normal damage of your unarmed strike or monk weapon") and the DEX
    // unarmed rows. An armored/shielded/non-monk-weapon Monk gets neither
    // (the fallback STR row below still covers the no-weapon case). The 2014
    // ladder (d4@1 → d10@17, capped at d10) rides the disk
    // class_specific.martial_arts rows. 2024 twin shape: the CLA-225 block
    // in attackCalc2024.js. fixpass#953 (F17): the block body — including
    // the F15/F17 validation pass and the #1243 dexterity mirror — lives in
    // pushMartialArtsBenefits (same statements, own function: cyclomatic
    // budget + the guard family gets one named home).
    if (martialArtsOpen) {
        pushMartialArtsBenefits(attacks, playerStats, dexterity, proficiency);
    }

    // Fallback unarmed strike when no weapons are equipped
    if (attacks.length === 0) {
        // fixpass#965 (F20, Class A — no-fallback law B5-13): the former bare
        // `strength?.bonus || 0` fabricated a plausible +0 row on an
        // absent/corrupt Strength row (absent row, undefined/NaN bonus, or a
        // junk string all flowed into buildFallbackUnarmedAttacks as 0 or
        // passed junk through). Validate-first: the honest contract is an
        // ability row carrying a FINITE NUMERIC bonus — the producer's own
        // contract (abilityCalc.js:18 Math.floor((totalScore - 10) / 2),
        // always number). Number.isFinite does NOT coerce, so every
        // non-numeric corrupt shape is refused instead of laundered —
        // Number()/`|| 0` would coerce null/''/[]/false to 0, the exact
        // silent-fallback hole this face exists to close (the dice faces'
        // Number-normalization rides their `> 0` floor, which happens to
        // refuse those shapes; the bonus lane has no floor, so the raw
        // isFinite check is the strictest form here). On absent/corrupt:
        // loud console.error + this lane's honest refusal — ZERO fallback
        // rows (the #1243/#950 family idiom: never fabricate a +0 row).
        // Latent face: the producer always emits the row (disk-unreachable
        // today) — the guard is the family law, not a reachability bet.
        if (!strength || !Number.isFinite(strength.bonus)) {
            console.error('attackCalc: Strength row missing or bonus corrupt — refusing the fallback unarmed rows (F20)');
        } else {
            attacks.push(...buildFallbackUnarmedAttacks(strength.bonus, proficiency, fightingStyles.includes('Two-Weapon Fighting'), ctx.hasBlessedWarrior));
        }
    }

    // Starry Form: Archer constellation - ranged spell attack
    const starryArrow = buildStarryFormLuminousArrow(playerStats);
    if (starryArrow) attacks.push(starryArrow);

    return attacks;
}
