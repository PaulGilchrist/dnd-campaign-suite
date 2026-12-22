import { findEquippedWeapons, buildWeaponAttack, buildMonkAttacks } from './attackCalc.js';
import {
    resolveWeapon,
    weaponHasLight,
    weaponHasMonk,
    pickHighestDamageWeapon,
    pushWeaponAttacks,
    buildFallbackUnarmedAttacks,
    canUseMartialArts,
    applyMartialArtsDie,
} from './attackWeaponUtils.js';
import classRules from '../../character/classRules2024.js';
import { getCombatSummary, getCurrentCombatRound } from '../../encounters/combatData.js';
import { getRuntimeValue } from '../../../hooks/runtime/useRuntimeState.js';
import { collectWeaponMastery } from '../../combat/automation/automationPassives.js';
import { buildStarryFormLuminousArrow } from './starryFormDamage.js';

/**
 * Single-contract ability-row resolution seam (#1236 / #1243, fix#39 strict
 * presence). An ABSENT playerStats.abilities key is a data hole: log loudly at
 * the apex and resolve to null instead of throwing TypeError at .find(). An
 * empty array is the existing empty-row path (edge-cases lane pins the
 * no-weapon fallback: 'empty abilities array → zero-mod row, no throw'), also
 * returning null. This helper NEVER fabricates bonuses — callers either keep
 * their existing `?.bonus || 0` display tolerance or refuse the row.
 * @param {Object} playerStats
 * @param {string} name canonical ability name
 * @returns {Object|null} the ability row, or null when absent
 */
function findAbility(playerStats, name) {
    if (!Array.isArray(playerStats.abilities)) {
        console.error(`attackCalc2024: playerStats.abilities absent on '${playerStats.name ?? 'unknown'}' — data hole; resolving '${name}' to null (#1236)`);
        return null;
    }
    return playerStats.abilities.find(a => a.name === name) ?? null;
}

/**
 * Build an Action attack for a ranged weapon (2024) with Archery / Thrown Weapon Fighting damage.
 * @param {Object} weapon
 * @param {string} weaponName
 * @param {Object} ctx - { dexterity, proficiency, fightingStyles2024, thrownDamageFor, thrownLabelFor }
 * @returns {Object} attack
 */
function buildRangedActionAttack(weapon, weaponName, ctx) {
    const archeryBonus = ctx.fightingStyles2024.includes('Archery') ? 2 : 0;
    const thrownDamage = ctx.thrownDamageFor(weapon);
    return buildWeaponAttack({
        weapon,
        weaponName,
        abilityBonus: ctx.dexterity.bonus,
        abilityName: 'Dexterity',
        proficiency: ctx.proficiency,
        actionType: 'Action',
        // fix#350(c) (twin of fix#348(d), attackCalc.js:220-232): stamp 'ranged' —
        // mirrors the light-ranged off-hand sibling call in buildRangedAttacks :123
        // (`weaponType: 'ranged',`) and the melee twins :152/:225/:348
        // (`weaponType: 'melee',`). Pre-fix this builder omitted the key and took the
        // '' default (attackCalc.js:102), so all three main-hand ranged legs (:87/:96/
        // :103) shipped bow/dart rows that six consumers misread: sneak eligibility
        // (contextBuilder-sync.js:547 `hasFinesse || attack.weaponType === 'ranged'` —
        // a non-finesse bow failed CLOSED, no sneak dice ever), superiority maneuver
        // context (combatSuperiorityQueries.js:20 isWeaponAttack — maneuvers never
        // offered on 2024 bow attacks), War Priest weapon pick
        // (bonusActionAttackHandler.js:24-26 — bow-only characters fell through to the
        // Unarmed Strike row), ranged-hit reduction trigger (damageReductionHandler.js:68
        // — trigger never fired on 2024 bow hits), and the Riposte / adjacent-reaction
        // ranged refusals (executeActionManeuvers.js:471, reactionDamageHandler.js:151 —
        // those two failed OPEN on '', accepting ranged into melee-only reactions).
        weaponType: 'ranged',
        extraHitBonus: archeryBonus,
        extraHitBonusLabel: archeryBonus ? 'Archery Fighting Style (2)' : '',
        extraDamage: thrownDamage,
        extraDamageLabel: ctx.thrownLabelFor(thrownDamage),
    });
}

/**
 * Build all ranged weapon attacks (2024 rules).
 * @param {Object} ctx
 * @returns {Object[]}
 */
function buildRangedAttacks(ctx) {
    const { allEquipment, playerStats, dexterity, proficiency } = ctx;
    const attacks = [];
    const rangedWeapons = findEquippedWeapons(allEquipment, playerStats.inventory.equipped, 'Ranged');
    ctx.rangedCount = rangedWeapons.length;
    if (rangedWeapons.length === 0) return attacks;
    // #1243: equipped ranged weapons but no Dexterity row is a data hole —
    // refuse the rows loudly rather than fabricate a +0 bonus at the bare
    // ctx.dexterity.bonus / dexterity.bonus derefs below.
    if (!dexterity) {
        console.error('attackCalc2024: Dexterity row missing — refusing equipped ranged weapon rows (#1243)');
        return attacks;
    }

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
            const thrownDamage = ctx.thrownDamageFor(rangedWeapon);
            attacks.push(buildWeaponAttack({
                weapon: rangedWeapon,
                weaponName: rangedWeaponName,
                abilityBonus: dexterity.bonus,
                abilityName: 'Dexterity',
                proficiency,
                actionType: 'Bonus Action',
                weaponType: 'ranged',
                includeAbilityBonusInDamage: includeAbilityBonus,
                extraDamage: thrownDamage,
                extraDamageLabel: ctx.thrownLabelFor(thrownDamage),
            }));
        }
    }
    return attacks;
}

/**
 * Build a main-hand (Action) melee attack (2024) with Dueling / Blessed Warrior / Druidic Warrior bonuses.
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
 * FT-104: pick the Dual Wielder off-hand weapon: an equipped melee weapon
 * lacking Two-Handed, different from the main hand (highest-damage eligible),
 * with at least one Light weapon among the pair (feats.json trigger
 * attack_action_with_light_weapon).
 * @param {Array} allEquipment
 * @param {string[]} meleeWeaponNames
 * @returns {{ name: string, weapon: Object, magicBonus: number }|null}
 */
function resolveDualWielderOffHand(allEquipment, meleeWeaponNames) {
    const eligible = meleeWeaponNames.filter(name => {
        const { weapon } = resolveWeapon(allEquipment, name);
        return weapon && !(weapon.properties || []).some(p => String(p).toLowerCase() === 'two-handed');
    });
    if (eligible.length < 2) return null;
    if (!eligible.some(name => weaponHasLight(resolveWeapon(allEquipment, name).weapon))) return null;
    const mainHand = pickHighestDamageWeapon(allEquipment, eligible);
    if (!mainHand) return null;
    const mainIdx = eligible.indexOf(mainHand.name);
    const offHandName = eligible.find((name, i) => i !== mainIdx);
    if (!offHandName) return null;
    const { weapon: offHandWeapon, magicBonus } = resolveWeapon(allEquipment, offHandName);
    return { name: offHandName, weapon: offHandWeapon, magicBonus };
}

/**
 * Build a Dual Wielder feat extra bonus action attack.
 * FT-104: canonical buildWeaponAttack shape (type/hitBonus/weaponType/
 * range/properties/mastery) so sheet consumers render the row; damage is
 * dice-only (+magic) per feats.json — no ability modifier unless negative.
 * @param {Object} opts { offHandWeapon, offHandName, magicBonus, abilityBonus, abilityName, proficiency }
 * @returns {Object} attack
 */
function buildDualWielderAttack({ offHandWeapon, offHandName, magicBonus, abilityBonus, abilityName, proficiency }) {
    const dice = offHandWeapon.damage.damage_dice;
    // feats.json: no ability modifier on the extra attack's damage unless negative.
    const negativeMod = abilityBonus < 0 ? abilityBonus : 0;
    const totalMod = magicBonus + negativeMod;
    const dmg = totalMod === 0 ? dice : (totalMod > 0 ? `${dice}+${totalMod}` : `${dice}-${Math.abs(totalMod)}`);
    const formulaParts = [dice];
    if (magicBonus) formulaParts.push(`Weapon Magic Bonus (${magicBonus})`);
    if (negativeMod) formulaParts.push(`${abilityName} Modifier (${negativeMod})`);
    const magicSuffix = magicBonus ? ` + Weapon Magic Bonus (${magicBonus})` : '';
    return {
        name: 'Dual Wielder Extra Attack',
        weaponName: offHandName || offHandWeapon.name,
        attackType: 'melee',
        isRanged: false,
        weaponType: 'melee',
        range: 5,
        toHit: abilityBonus + proficiency + magicBonus,
        hitBonus: abilityBonus + proficiency + magicBonus,
        hitBonusFormula: `To Hit Bonus = ${abilityName} Modifier (${abilityBonus}) + Proficiency (${proficiency})${magicSuffix}`,
        damageFormula: `Damage Formula = ${formulaParts.join(' + ')}`,
        damage: dmg,
        damageType: offHandWeapon.damage.damage_type,
        abilityName,
        type: 'Bonus Action',
        actionType: 'Bonus Action',
        mastery: offHandWeapon.mastery || null,
        properties: offHandWeapon.properties || ['Melee'],
    };
}

function pushDualWielderRow(attacks, dwOffHand, ctx, proficiency) {
    if (!dwOffHand) return;
    // W12(a): the DW extra-attack row reads the off-hand weapon's gated pair
    // (+ B2-5 MA substitution — same gate state as the main hand).
    const pair = resolveMeleeAbilityPair(ctx.strength, ctx.dexterity, dwOffHand.weapon, ctx.martialArtsOpen);
    attacks.push(buildDualWielderAttack({
        offHandWeapon: dwOffHand.weapon,
        offHandName: dwOffHand.name,
        magicBonus: dwOffHand.magicBonus,
        abilityBonus: pair.bonus,
        abilityName: pair.abilityName,
        proficiency,
    }));
}

/**
 * Build all melee weapon attacks (2024 rules).
 * @param {Object} ctx
 * @returns {Object[]}
 */
function isDuelingStyle(fightingStyles2024, meleeCount, rangedCount) {
    return fightingStyles2024.includes('Dueling') && meleeCount === 1 && rangedCount === 0;
}

/**
 * #1243 strict-presence melee ability select (fix#39) + W12(a) FINESSE GATE
 * (owner ruling, run2#2731/#2732/#2733) + B2-5 MARTIAL ARTS SUBSTITUTION.
 * Both ability rows must exist — never fabricate a bonus for a missing row.
 * Branch order:
 * 1. FINESSE weapons take the STR-or-DEX choice (max, tie → Dexterity) —
 *    unchanged; a finesse MONK weapon keeps this choice (MA and finesse point
 *    the same way, and the adjudication pins "finesse weapons keep their
 *    choice").
 * 2. B2-5: while the Martial Arts gate is open, a NON-finesse monk weapon
 *    reads DEX for attack AND damage (2024 PHB "Dexterous Attacks": "You can
 *    use your Dexterity modifier instead of your Strength modifier for attack
 *    and damage rolls of Unarmed Strikes and Monk weapons"). A substitution,
 *    not a choice — DEX applies even when STR is higher (#736 no-max law: no
 *    max() laundering back into the lane).
 * 3. Everything else: non-finesse melee reads Strength only.
 * Called without a weapon it is the lane's strict-presence probe only (the
 * #1243 refuse face).
 * @param {Object|null} strength
 * @param {Object|null} dexterity
 * @param {Object} [weapon] the weapon whose properties decide the gate
 * @param {boolean} [martialArtsOpen] the CLA-225/B2-5 Martial Arts gate state
 * @returns {{ bonus: number, abilityName: string }|null} null = caller refuses the lane
 */
function resolveMeleeAbilityPair(strength, dexterity, weapon, martialArtsOpen) {
    if (!strength || !dexterity) return null;
    const isFinesse = (weapon?.properties || []).some(p => String(p).toLowerCase() === 'finesse');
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

function buildMeleeAttacks(ctx) {
    const { allEquipment, playerStats, fightingStyles2024, rangedCount } = ctx;
    const attacks = [];
    const meleeWeaponNames = findEquippedWeapons(allEquipment, playerStats.inventory.equipped, 'Melee');
    if (meleeWeaponNames.length === 0) return attacks;

    // #1243: equipped melee weapons but a missing Strength/Dexterity row is a
    // data hole — refuse the rows loudly rather than throw at the bare
    // ctx.strength.bonus / ctx.dexterity.bonus derefs (no fabricated +0).
    // W12(a): the pair itself is resolved per weapon below; this no-weapon
    // call is the strict-presence probe only.
    if (!resolveMeleeAbilityPair(ctx.strength, ctx.dexterity)) {
        console.error('attackCalc2024: Strength/Dexterity row missing — refusing equipped melee weapon rows (#1243)');
        return attacks;
    }
    // W12(a) Finesse gate + B2-5 MA substitution: every melee row resolves its
    // OWN gated ability pair — Finesse weapons take max(STR, DEX) (tie →
    // Dexterity), non-finesse monk weapons read DEX while the Martial Arts
    // gate is open, everything else reads Strength only.
    const meleeCtx = weapon => ({ ...ctx, ...resolveMeleeAbilityPair(ctx.strength, ctx.dexterity, weapon, ctx.martialArtsOpen) });
    const isDueling = isDuelingStyle(fightingStyles2024, meleeWeaponNames.length, rangedCount);

    // Separate non-light and light melee weapons
    const nonLightMelee = meleeWeaponNames.filter(name => {
        const { weapon } = resolveWeapon(allEquipment, name);
        return weapon && !weaponHasLight(weapon);
    });
    const lightMelee = meleeWeaponNames.filter(name => weaponHasLight(resolveWeapon(allEquipment, name).weapon));

    // All non-light melee weapons → Action
    pushWeaponAttacks(attacks, allEquipment, nonLightMelee,
        (weapon, name) => buildMeleeMainHandAttack(weapon, name, meleeCtx(weapon), isDueling));

    if (lightMelee.length === 0) return attacks;

    const passives = playerStats.automation?.passives ?? [];
    const addAbilityToDamage = passives.some(p => p.effect === 'two_weapon_fighting');

    // FT-104: Dual Wielder feat row is granted BEFORE the Light-only gate so
    // holders wielding Light + one-handed non-Light (Longsword+Shortsword) get
    // the canonical off-hand bonus row. Non-holders never enter this lane.
    const hasDualWielder = (playerStats.automation?.bonusActions ?? []).some(
        a => a && (a.type === 'dual_wielder_attack' || a.trigger === 'attack_action_with_light_weapon')
    );
    const dwOffHand = hasDualWielder ? resolveDualWielderOffHand(allEquipment, meleeWeaponNames) : null;

    // < 2 light melee → all Action
    if (lightMelee.length < 2) {
        pushWeaponAttacks(attacks, allEquipment, lightMelee,
            (weapon, name) => buildMeleeMainHandAttack(weapon, name, meleeCtx(weapon), isDueling));
        pushDualWielderRow(attacks, dwOffHand, ctx, ctx.proficiency);
        return attacks;
    }

    // >= 2 light melee → highest damage Action, rest Bonus Action with Nick mastery
    const bestWeapon = pickHighestDamageWeapon(allEquipment, lightMelee);
    if (bestWeapon) {
        attacks.push(buildMeleeMainHandAttack(bestWeapon.weapon, bestWeapon.name, meleeCtx(bestWeapon.weapon), isDueling));
    }

    let bestSkipped = false;
    for (const meleeWeaponName of lightMelee) {
        if (meleeWeaponName === bestWeapon.name && !bestSkipped) {
            bestSkipped = true;
            continue;
        }
        const { baseName: offBaseName, weapon: offHandWeapon } = resolveWeapon(allEquipment, meleeWeaponName);
        if (offHandWeapon) {
            const actionType = resolveOffHandActionType(offBaseName, playerStats);
            // W12(a): the off-hand row reads its own weapon's gated pair
            // (+ B2-5 MA substitution — same gate state as the main hand).
            const offPair = resolveMeleeAbilityPair(ctx.strength, ctx.dexterity, offHandWeapon, ctx.martialArtsOpen);
            attacks.push(buildWeaponAttack({
                weapon: offHandWeapon,
                weaponName: meleeWeaponName,
                abilityBonus: offPair.bonus,
                abilityName: offPair.abilityName,
                proficiency: ctx.proficiency,
                actionType,
                weaponType: 'melee',
                includeAbilityBonusInDamage: addAbilityToDamage,
            }));
        }
    }

    pushDualWielderRow(attacks, dwOffHand, ctx, ctx.proficiency);
    return attacks;
}

/**
 * Tavern Brawler unarmed strikes for non-monk characters.
 * @param {Object} playerStats
 * @param {number} proficiency
 * @param {boolean} hasBlessedWarrior
 * @returns {Object[]}
 */
function buildTavernBrawlerAttacks(playerStats, proficiency, hasBlessedWarrior) {
    const passives = playerStats.automation?.passives ?? [];
    const hasTavernBrawler = passives.some(
        p => p.effect === 'tavern_brawler_push' || p.effect === 'tavern_brawler_reroll_ones'
    );
    if (!hasTavernBrawler || playerStats.class?.name === 'Monk') return [];

    const str = findAbility(playerStats, 'Strength');
    const strMod = str?.bonus || 0;
    const tbDice = '1d4';
    const blessedWarriorHit = hasBlessedWarrior ? 2 : 0;
    return [{
        name: 'Unarmed Strike',
        // fixpass#69 follow-on: sign-fold the modifier — diceRoller's modifier
        // regex ((?:[+-]\d+)+)? rejects the "+-" collision (node-verified:
        // "1d4-1" parses, "1d4+-1" → null), so negative Str would ship an
        // unrollable roller-fed damage field. Idiom mirrors the :231 sign-fold
        // (starryFormDamage.js #69 landed); positive/zero faces stay
        // byte-identical ("1d4+3" / "1d4+0").
        damage: `${tbDice}${strMod < 0 ? '-' : '+'}${Math.abs(strMod)}`,
        damageType: 'Bludgeoning',
        damageFormula: `Damage Formula = Tavern Brawler Unarmed Strike (${tbDice}) + Strength Modifier (${strMod})`,
        hitBonus: strMod + proficiency + blessedWarriorHit,
        hitBonusFormula: `To Hit Bonus Formula = Strength Bonus (${strMod}) + Proficiency (${proficiency})${blessedWarriorHit ? ' + Blessed Warrior (2)' : ''}`,
        range: 5,
        type: 'Action',
        weaponType: 'unarmed',
    }];
}

// Owner ruling 1.5 (2026-12-21, Theme-1 die family): the `|| 6` is DELETED.
// DUAL-KEY read per ruleset — 2024 authors `bardic_die` flat on every Bard
// row, 5e authors `class_specific.bardic_inspiration_die`; the disk holds the
// per-level ladder, so the code never duplicates it and never fabricates a
// flat d6. VALIDATE-FIRST (B5-13 / charter Class A, the #935 getMartialArtsDie
// shape) in the #1243 gate's own idiom: the authored face (first key present —
// undefined means absent; an authored null/0 IS corrupt) is Number-normalized
// + finite-and-positive, else loud console.error + null (the builder emits NO
// footwork rows — honest absence, never a fabricated 1d6 strike). Finiteness,
// not typeof. File-local resolver per the fleet idiom; extracted to stay at
// the complexity ratchet.
function resolveBardicInspirationDie(classLevel) {
    const rawFlat = classLevel?.bardic_die;
    const rawSpecific = classLevel?.class_specific?.bardic_inspiration_die;
    const rawDie = rawFlat !== undefined ? rawFlat : rawSpecific;
    const die = Number(rawDie);
    // fixpass#1006 (ledger #10, Theme-1 die family): integer-and-positive —
    // isInteger subsumes isFinite; a fractional face (1.5 → '1d1.5' junk
    // vocabulary, #953 finding 3) is refused here. Integer path byte-identical.
    if (!Number.isInteger(die) || die <= 0) {
        console.error('attackCalc2024: Bardic Inspiration die missing or corrupt — refusing College of Dance footwork rows (owner ruling 1.5):', rawDie);
        return null;
    }
    return die;
}

/**
 * College of Dance: Dazzling Footwork unarmed strikes (DEX-based, BI die damage).
 * @param {Object} playerStats
 * @param {Object} dexterity
 * @param {number} proficiency
 * @returns {Object[]}
 */
function buildDanceFootworkAttacks(playerStats, dexterity, proficiency) {
    if (playerStats.class?.name !== 'Bard' || playerStats.class?.subclass?.name !== 'College of Dance' || playerStats.level < 3) return [];
    // #1243: bare dexterity.bonus derefs below — refuse the rows loudly
    // rather than throw or fabricate a +0 DEX bonus.
    if (!dexterity) {
        console.error('attackCalc2024: Dexterity row missing — refusing College of Dance footwork rows (#1243)');
        return [];
    }
    const classLevel = (playerStats.class?.class_levels ?? []).find(cl => cl.level === playerStats.level);
    const bardicDie = resolveBardicInspirationDie(classLevel);
    if (bardicDie === null) {
        return [];
    }
    const diceStr = `1d${bardicDie}`;
    return buildMonkAttacks({ diceStr, dexterityBonus: dexterity.bonus, proficiency }).map(a => ({
        ...a,
        name: 'Unarmed Strike (Dance)',
        damageFormula: `Damage Formula = Bardic Inspiration Die (${diceStr}) + Dexterity Bonus (${dexterity.bonus})`,
        hitBonusFormula: `To Hit Bonus Formula = Dexterity Bonus (${dexterity.bonus}) + Proficiency (${proficiency})`,
    }));
}

/**
 * Soulknife (2024): Psychic Blade action weapon + bonus action off-hand.
 * @param {Object} playerStats
 * @param {Object} dexterity
 * @param {number} proficiency
 * @returns {Object[]}
 */
function buildPsychicBladeAttacks(playerStats, dexterity, proficiency) {
    if (playerStats.class?.name !== 'Rogue' || playerStats.class?.major?.name !== 'Soulknife' || playerStats.level < 3) return [];

    const dexMod = dexterity?.bonus || 0;
    const intAbility = findAbility(playerStats, 'Intelligence');
    const intMod = intAbility?.bonus || 0;
    const abilityBonus = Math.max(dexMod, intMod);
    const abilityName = dexMod >= intMod ? 'Dexterity' : 'Intelligence';
    const hitBonusFormula = `To Hit Bonus = ${abilityName} Modifier (${abilityBonus}) + Proficiency (${proficiency})`;
    const bladeProps = {
        attackType: 'melee',
        isRanged: false,
        abilityName,
        properties: ['Finesse', 'Thrown (60/120)'],
        damageType: 'Psychic',
        mastery: 'Vex',
        isPsychicBlade: true,
    };

    return [
        // Psychic Blade (1d6 Psychic, Finesse, Thrown 60/120, Vex) — Action
        {
            name: 'Psychic Blade',
            type: 'Action',
            actionType: 'Action',
            range: '5 ft',
            toHit: abilityBonus + proficiency,
            hitBonus: abilityBonus + proficiency,
            hitBonusFormula,
            damageFormula: `Damage Formula = 1d6 + ${abilityName} Modifier (${abilityBonus})`,
            damage: `1d6+${abilityBonus}`,
            ...bladeProps,
        },
        // Psychic Blade (1d4 Psychic, Finesse, Thrown 60/120, Vex) — Bonus Action (off-hand)
        {
            name: 'Psychic Blade',
            type: 'Bonus Action',
            actionType: 'Bonus Action',
            range: '60 ft',
            toHit: abilityBonus + proficiency,
            hitBonus: abilityBonus + proficiency,
            hitBonusFormula,
            damageFormula: 'Damage Formula = 1d4',
            damage: '1d4',
            ...bladeProps,
        },
    ];
}

/**
 * Find the first equipped bow/bolt weapon for Swift Quiver.
 * @param {Array} allEquipment
 * @param {string[]} equippedWeapons
 * @returns {{ weapon: Object, baseName: string, equippedName: string }|null}
 */
function findSwiftQuiverBow(allEquipment, equippedWeapons) {
    for (const equippedName of equippedWeapons) {
        const { baseName, weapon } = resolveWeapon(allEquipment, equippedName);
        if (!weapon) continue;
        const props = weapon?.properties ?? [];
        // fix#340 (#ledger:1257, #595 category-never-match class): disk
        // equipment.json weapon_category carries ONLY Simple/Martial —
        // 'Ranged' never matched. Disk truth is weapon_range 'Ranged' +
        // 'Ammunition' (canonical findEquippedWeapons shape, attackCalc.js:30),
        // scoped by the disk spell row public/data/2024/spells.json
        // 'Swift Quiver': "two attacks with a weapon that fires Arrows or
        // Bolts, such as a Longbow or a Light Crossbow" — bows + crossbows by
        // their EXACT disk names (adds Shortbow, revives the dead comma-form
        // 'Crossbow, Heavy' entry as disk 'Heavy Crossbow'); Blowgun (darts),
        // Sling (bullets), Dart and Net never qualify.
        const isRangedAmmunition = weapon.weapon_range === 'Ranged' && props.includes('Ammunition');
        const firesArrowsOrBolts = ['Longbow', 'Shortbow', 'Light Crossbow', 'Hand Crossbow', 'Heavy Crossbow'].includes(weapon.name);
        if (isRangedAmmunition && firesArrowsOrBolts) {
            return { weapon, baseName, equippedName };
        }
    }
    return null;
}

// Class A #1055: a Swift Quiver range face is usable when the bow declares a
// positive finite number (the disk shape — equipment.json range.{normal,long}
// numeric feet) or a non-empty string (the '_ft' string shape the range render
// in resolveSwiftQuiverStats still folds). Out-of-line to protect
// resolveSwiftQuiverStats's eslint complexity budget (the fixpass#69 hoist
// precedent).
function isUsableSwiftQuiverRange(rawRange) {
    if (typeof rawRange === 'number') return Number.isFinite(rawRange) && rawRange > 0;
    return typeof rawRange === 'string' && rawRange.trim() !== '';
}

function resolveSwiftQuiverStats(bowWeapon, dexMod, proficiency) {
    const weapon = bowWeapon?.weapon;
    // No-fallback law (charter Class A — fixpass#1052, the #1045 follow-on #5
    // sibling face): the `weapon?.damage?.damage_type || 'Piercing'` face is
    // DELETED. A Swift Quiver row must carry the resolved bow's OWN declared
    // damage type — the finder's five disk bows ALL declare damage_type
    // (equipment.json census), so the face only ever fired on (a) NO eligible
    // bow equipped (findSwiftQuiverBow → null — the lane fabricated 1d8/
    // 'Piercing'/'80_ft' attack rows for a Blowgun/Sling/Dart holder; RAW:
    // "two attacks with a weapon that fires Arrows or Bolts" — no such weapon
    // equipped, no attacks) or (b) a corrupt bow row. Both refuse with ZERO
    // fabricated rows (the #1027 !weapon fabricated-weapon-branch shape): the
    // finder-miss leg is the house's honest-absence refusal (quiet — a
    // legitimate state, not a data defect); the corrupt-row leg is loud.
    if (!weapon) return null;
    const damageType = weapon.damage?.damage_type;
    if (typeof damageType !== 'string' || damageType.trim() === '') {
        console.error('[attackCalc2024] Refusing Swift Quiver rows — equipped bow row carries no damage_type (a fabricated damage type is forbidden):', weapon);
        return null;
    }
    // fixpass#69 follow-on: hoisted the double `weapon?.range` read (same
    // semantics on plain data, one optional-chain complexity point lower) so
    // the sign-fold ternary below stays inside the eslint complexity budget.
    // Class A #1052: the guard above proves `weapon` non-null (and, via the
    // damage_type face, `weapon.damage` non-null) — the reads below are bare,
    // no optional-chain laundering of a corrupt row.
    // No-fallback law (charter Class A — fixpass#1055, the #1052 follow-on #2
    // sibling faces): the `|| '80_ft'` and `|| '1d8'` fabrication tails are
    // DELETED. The bow-missing path already refused above, and all five finder
    // disk bows declare range.{normal,long} + damage.damage_dice (equipment.
    // json census 2026-12-22) — so these tails were reachable ONLY via a
    // PARTIAL-corrupt bow row (damage_type declared, dice/range missing),
    // laundering a fabricated '80_ft' range / '1d8' die into the rolled attack
    // rows. Validate-first: a corrupt face refuses loudly with ZERO fabricated
    // rows (the #1052 damage_type guard shape). The long→normal walk stays —
    // two declared disk fields, falsy = missing, not a fabrication.
    const weaponRange = weapon.range;
    const rawRange = weaponRange?.long || weaponRange?.normal;
    if (!isUsableSwiftQuiverRange(rawRange)) {
        console.error('[attackCalc2024] Refusing Swift Quiver rows — equipped bow row carries no usable range (a fabricated range is forbidden):', weapon);
        return null;
    }
    const damageDie = weapon.damage.damage_dice;
    if (typeof damageDie !== 'string' || damageDie.trim() === '') {
        console.error('[attackCalc2024] Refusing Swift Quiver rows — equipped bow row carries no damage_dice (a fabricated damage die is forbidden):', weapon);
        return null;
    }
    return {
        range: typeof rawRange === 'number' ? rawRange : rawRange.replace(/_ft$/, '').replace(/_ft/g, ' ft'),
        damageType,
        // fixpass#69 follow-on: sign-fold the modifier — same root cause as
        // buildTavernBrawlerAttacks ("1d8+-1" is unrollable through
        // diceRoller's ((?:[+-]\d+)+)? tail; "1d8-1" parses). Idiom mirrors
        // the :231 sign-fold (starryFormDamage.js #69 landed); positive/zero
        // faces stay byte-identical ("1d8+5" / "1d8+0").
        damage: `${damageDie}${dexMod < 0 ? '-' : '+'}${Math.abs(dexMod)}`,
        hitBonusFormula: `To Hit Bonus = Dexterity Modifier (${dexMod}) + Proficiency (${proficiency})`,
        damageFormula: `Damage Formula = ${damageDie} + Dexterity Modifier (${dexMod})`,
    };
}

function buildSwiftQuiverAttack(name, toHit, stats) {
    return {
        name,
        attackType: 'ranged',
        isRanged: true,
        range: stats.range,
        toHit,
        hitBonus: toHit,
        hitBonusFormula: stats.hitBonusFormula,
        damageFormula: stats.damageFormula,
        damage: stats.damage,
        damageType: stats.damageType,
        abilityName: 'Dexterity',
        type: 'Bonus Action',
        actionType: 'Bonus Action',
        properties: ['Ammunition'],
        isSwiftQuiver: true,
    };
}

/**
 * Swift Quiver: two bonus action ranged attacks while concentration is active.
 * @param {Array} allEquipment
 * @param {Object} playerStats
 * @param {number} proficiency
 * @returns {Object[]}
 */
function buildSwiftQuiverAttacks(allEquipment, playerStats, proficiency) {
    const combatSummary = getCombatSummary(playerStats.campaignName);
    const swiftQuiverCreature = combatSummary?.creatures?.find(c => c.name === playerStats.name);
    const hasSwiftQuiverConcentration = swiftQuiverCreature?.concentration?.spell === 'Swift Quiver';
    if (!hasSwiftQuiverConcentration) return [];

    const dex = findAbility(playerStats, 'Dexterity');
    const dexMod = dex?.bonus || 0;
    const toHit = dexMod + proficiency;
    const bowWeapon = findSwiftQuiverBow(allEquipment ?? [], playerStats.inventory?.equipped ?? []);
    const stats = resolveSwiftQuiverStats(bowWeapon, dexMod, proficiency);
    // Class A #1052: a refused stat resolution (no eligible bow / corrupt bow
    // row) yields ZERO Swift Quiver rows — never fabricated ones.
    if (!stats) return [];

    return [
        buildSwiftQuiverAttack('Swift Quiver (1st Attack)', toHit, stats),
        buildSwiftQuiverAttack('Swift Quiver (2nd Attack)', toHit, stats),
    ];
}

/**
 * Build all attack entries for a character (2024 rules).
 * @param {Array} allEquipment
 * @param {Array} allSpells
 * @param {Object} playerStats
 * @returns {Object[]}
 */
export function getAttacks(allEquipment, allSpells, playerStats) {
    const strength = findAbility(playerStats, 'Strength');
    const dexterity = findAbility(playerStats, 'Dexterity');
    // THEME 2.5 unification (owner ruling 2026-12-21): read the TRUNK
    // proficiency — rules.js folds magic-item bonuses.proficiency_bonus (Ioun
    // Stone of Mastery +1) into playerStats.proficiency; weapon attack to-hits
    // read this one field.
    const proficiency = playerStats.proficiency;

    const fightingStyles2024 = playerStats.class?.fightingStyles != null ? playerStats.class.fightingStyles : [];
    const hasBlessedWarrior = fightingStyles2024.includes('Blessed Warrior');
    const hasDruidicWarrior = fightingStyles2024.includes('Druidic Warrior');
    // 2024 feats.json canonical: "When you hit with a ranged attack roll using a
    // weapon that has the Thrown property, you gain a +2 bonus to the damage roll."
    const hasThrownWeaponFighting = fightingStyles2024.includes('Thrown Weapon Fighting');
    const thrownDamageFor = (weapon) => (hasThrownWeaponFighting && weapon.properties && weapon.properties.some(p => p.toLowerCase() === 'thrown') ? '+2' : '');
    const thrownLabelFor = (thrownDamage) => (thrownDamage ? 'Thrown Weapon Fighting (2)' : '');

    // CLA-225/B2-5: the canonical Martial Arts gate is computed ONCE here and
    // shared by both consumers — the melee row builder (B2-5 ability
    // substitution: non-finesse monk weapons read DEX while the gate is open)
    // and the CLA-225 block below (die swap + MA unarmed rows).
    const martialArtsOpen = canUseMartialArts(playerStats, allEquipment);

    const ctx = {
        allEquipment,
        playerStats,
        strength,
        dexterity,
        proficiency,
        fightingStyles2024,
        hasBlessedWarrior,
        hasDruidicWarrior,
        thrownDamageFor,
        thrownLabelFor,
        martialArtsOpen,
        rangedCount: 0,
    };

    const attacks = [
        ...buildRangedAttacks(ctx),
        ...buildMeleeAttacks(ctx),
    ];

    // CLA-225: Martial Arts rows and the Monk weapon die swap are offered
    // only while the canonical gate passes (no armor, no Shield, unarmed or
    // only Monk weapons); armored monks get plain weapon rows with no MA
    // unarmed strikes.
    if (martialArtsOpen) {
        // #1243: the bare dexterity.bonus deref into buildMonkAttacks — refuse
        // the Martial Arts rows loudly rather than throw or fabricate a +0 DEX.
        if (!dexterity) {
            console.error('attackCalc2024: Dexterity row missing — refusing Martial Arts unarmed rows (#1243)');
        } else {
            // fixpass#947 (F14, Class C family extension of #935 THEME 1.3):
            // the flipped getter returns null on an absent/corrupt die —
            // validate BEFORE building the expression (a `1d${null}` string is
            // junk-in, not an honest refusal). On null: loud console.error at
            // this consumer's surface + skip BOTH the die swap and the MA
            // unarmed rows (the #1243 idiom) — zero fabricated rows. The 2024
            // disk authors the die on every Monk row (#935 FLAG-C), so this is
            // reachable only via a corrupt character file.
            const martialArtsDie = classRules.getMartialArtsDie(playerStats);
            if (martialArtsDie == null) {
                console.error('attackCalc2024: Martial Arts die missing or corrupt — refusing the MA die swap + unarmed rows (F14)');
            } else {
                const diceStr = `1d${martialArtsDie}`;
                applyMartialArtsDie(attacks, diceStr);
                attacks.push(...buildMonkAttacks({ diceStr, dexterityBonus: dexterity.bonus, proficiency }));
            }
        }
    }

    // Tavern Brawler: Add unarmed strike attacks for non-monk characters
    attacks.push(...buildTavernBrawlerAttacks(playerStats, proficiency, hasBlessedWarrior));

    // College of Dance: Dazzling Footwork unarmed strikes (DEX-based, BI die damage)
    attacks.push(...buildDanceFootworkAttacks(playerStats, dexterity, proficiency));

    // Soulknife (2024): Psychic Blade action weapon + bonus action off-hand
    attacks.push(...buildPsychicBladeAttacks(playerStats, dexterity, proficiency));

    // Swift Quiver: two bonus action ranged attacks with bow/crossbow while concentration active
    attacks.push(...buildSwiftQuiverAttacks(allEquipment, playerStats, proficiency));

    // Starry Form: Archer constellation - ranged spell attack
    const starryArrow = buildStarryFormLuminousArrow(playerStats);
    if (starryArrow) attacks.push(starryArrow);

    // Fallback unarmed strike when no weapons are equipped
    if (attacks.length === 0) {
        const str = findAbility(playerStats, 'Strength');
        const strMod = str?.bonus || 0;
        attacks.push(...buildFallbackUnarmedAttacks(strMod, proficiency, fightingStyles2024.includes('Two-Weapon Fighting'), hasBlessedWarrior));
    }

    return attacks;
}
