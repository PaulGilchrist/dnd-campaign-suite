import { buildBaseAttackContext } from './common/damageRoll.js';
import { getCombatContext } from '../rules/combat/damageUtils.js';
import { getCurrentCombatRound } from '../encounters/combatData.js';
import { isWithinRange } from '../rules/combat/rangeCheck.js';
import { getRuntimeValue, setRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { getAllyList, hasExplicitAllyList } from '../../hooks/useAllySelection.js';
import { getInnateSorceryBonus } from '../combat/buffs/buffService.js';
import { getWolfAdvantageAgainst } from '../combat/auras/wolfAuraUtils.js';
import { getDuplicityAdvantageAgainst } from '../combat/auras/duplicityAuraUtils.js';
import { getLionDisadvantageAgainst } from '../combat/auras/lionAuraUtils.js';
import { endSanctuary } from './handlers/spells/sanctuaryHandler.js';
import { isActive as isAvengingAngelActive, isAuraTarget } from '../automation/handlers/class-cleric-paladin/avengingAngelHandler.js';
import { isProtectionFromEvilAndGoodActive, isCreatureWarded } from '../automation/handlers/buffs/protectionFromEvilAndGoodHandler.js';
import { resolveCreatureType } from '../combat/creatureTypeResolver.js';
import { collectWeaponMastery } from '../combat/automation/automationService.js';
import { selectBrutalStrikeRiders } from '../combat/brutalStrikeSelection.js';
import { brutalStrikeTeForOption, buildBrutalStrikeGrantEntry } from '../combat/brutalStrikeGrants.js';
import { isResilientSphereActive } from '../combat/automation/automationPassives.js';
import { CONDITIONS_THAT_CANNOT_ACT } from '../combat/conditions/conditionEffects.js';
import { addEntry } from '../ui/logService.js';
import { addExpiration } from '../rules/effects/expirationQueue.js';
import { boonOfCombatProwessLocked } from '../rules/features/boonOfCombatProwess.js';
import { writeTargetEffectsBucket } from '../combat/conditions/targetEffectsBucket.js'

// W-COND-OA #30 fold idiom (owner ruling 2026-12-20 — the attacker-own-
// condition face): the sheet's net condition attack mode folds into forcedMode
// — 'normal'/absent → undefined (byte-identical to the pre-fix shape). Shared
// home for the fold: buildAttackContextSync's own lane below + the CharActions
// automation attack_roll lane (useCharActionsAutomation dispatchAttackRollResult
// — the #884 sibling). CharReactions.jsx keeps a frozen module-local copy of
// the same idiom (#884's landed fence); a future pass dedupes it onto this.
export function foldConditionAttackMode(mode) {
    return mode !== 'normal' ? mode : undefined;
}

// Canonical sneak-attack ally clause: the ally must not have the Incapacitated condition.
function allyIsIncapacitated(c) {
    const conds = [...(getRuntimeValue(c.name, 'activeConditions') || []), ...(c.conditions || [])];
    return conds.some(cond => {
        const key = typeof cond === 'object' ? String(cond.key || cond.name || '') : String(cond);
        return CONDITIONS_THAT_CANNOT_ACT.has(key.toLowerCase());
    });
}

// WM-008: consume a one-shot advantage te matched by predicate. Clears the te (and the
// campaign _Vex_appliedTarget auto-apply latch when requested). Returns 'advantage' when
// a match was consumed, otherwise undefined (caller leaves forcedMode unchanged).
function consumeOneShotAdvantageTe(playerName, targetName, campaignName, matchFn, clearVexLatch) {
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    if (!storedEffects.some(te => matchFn(te, playerName, targetName))) return undefined;
    const cleanedEffects = storedEffects.filter(te => !matchFn(te, playerName, targetName));
    writeTargetEffectsBucket(cleanedEffects, campaignName);
    if (clearVexLatch) {
        setRuntimeValue('campaign', '_Vex_appliedTarget', null, campaignName);
    }
    return 'advantage';
}

function campaignTargetEffects() {
    return getRuntimeValue('campaign', 'targetEffects') || [];
}

// Sanctuary: ends if the warded creature makes an attack roll
function endSanctuaryOnAttackRoll(playerName, campaignName) {
    const sanctuaryEffects = campaignTargetEffects().filter(
        te => te.effect === 'sanctuary' && te.source === playerName
    );
    for (const se of sanctuaryEffects) {
        endSanctuary(playerName, se.target, campaignName,
            `${playerName} made an attack roll, ending Sanctuary.`);
    }
}

// Hunter's Lore: reveal full IRV info for Hunter's Mark target
function buildHunterLoreNotice(playerStats, target) {
    const lorePassives = playerStats.automation?.passives || [];
    const hasHunterLore = lorePassives.some(p => p.type === 'passive_rule' && p.effect === 'hunter_lore');
    if (!hasHunterLore || !target) return null;
    const irvParts = [];
    if (target.vulnerabilities?.length > 0) {
        irvParts.push(`Vulnerabilities: ${target.vulnerabilities.join(', ')}`);
    }
    if (target.resistances?.length > 0) {
        irvParts.push(`Resistances: ${target.resistances.join(', ')}`);
    }
    if (target.immunities?.length > 0) {
        irvParts.push(`Immunities: ${target.immunities.join(', ')}`);
    }
    return irvParts.length > 0 ? irvParts.join('\n') : null;
}

// Check for Stunning Strike save advantage (consumed on use)
function consumeStunningStrikeAdvantage(playerName, targetName, campaignName) {
    if (!targetName) return false;
    const advKey = `_advantageOn_${targetName}`;
    const storedAdvantage = getRuntimeValue(playerName, advKey);
    if (!Array.isArray(storedAdvantage)) return false;
    const idx = storedAdvantage.indexOf(targetName);
    if (idx === -1) return false;
    storedAdvantage.splice(idx, 1);
    setRuntimeValue(playerName, advKey, storedAdvantage, campaignName);
    return true;
}

// Accumulate advantage/disadvantage counts so they cancel per rules
function accumulateStoredEffectCounts(playerName, targetName, hasSaveAdvantage, innateSorceryBonus) {
    let adv = 0;
    let dis = 0;
    const storedEffects = campaignTargetEffects();
    if (storedEffects.some(te => te.effect === 'disadvantage_next_attack' && te.target === playerName)) {
        dis++;
    }
    // MA-0275: Animal Lord Pesky Swarm — Disadvantage on attack rolls (and
    // ability checks via computeConditionEffects) until the end of the
    // holder's next turn; drains via the rounds:2 te expiry clock.
    if (storedEffects.some(te => te.effect === 'pesky_swarm' && te.target === playerName)) {
        dis++;
    }
    // THEME 3 (owner ruling 2026-12-21 — Symbol build): the Discord glyph's
    // bickering clause — Disadvantage on the holder's own attack rolls
    // (exact pesky_swarm twin; BOTH Disadvantage legs are engine-enforced,
    // each in its own home — the attack-roll face is THIS
    // accumulateStoredEffectCounts, the ability-check face is conditionEffects.js
    // EARLY_TARGET_EFFECT_HANDLERS.symbol_discord, F-991-1; the symbol_discord
    // registry entry carries the full RAW clause).
    if (storedEffects.some(te => te.effect === 'symbol_discord' && te.target === playerName)) {
        dis++;
    }
    if (storedEffects.some(te => te.effect === 'slasher_enhanced_critical' && te.target === playerName)) {
        dis++;
    }
    if (targetName && storedEffects.some(te => te.effect === 'reckless_attack' && te.target === targetName)) {
        adv++;
    }
    if (targetName && storedEffects.some(te => te.effect === 'crusher_enhanced_critical' && te.target === targetName)) {
        adv++;
    }
    if (hasSaveAdvantage) {
        adv++;
    }
    if (innateSorceryBonus.spellAdvantage) {
        adv++;
    }
    return { adv, dis };
}

// Add stance damage bonus (e.g. Rage) if an active combat buff provides one
function computeStanceDamageBonus(activeBuffs, playerStats) {
    let stanceDamageBonus = 0;
    for (const buff of activeBuffs) {
        if (!buff.damageBonusExpression) continue;
        if (buff.damageBonusExpression !== 'rage_damage') continue;
        // fixpass#1259 twin shape (adjudication 2026-12-27 #18 family): the
        // index-based class_levels[(level||1)-1] read MISSED the level-matching
        // row on sparse shapes (and `|| 1` FABRICATED level 1), and the `?? 2`
        // tail FABRICATED +2 on any row that authors none. The fleet .find idiom
        // (trackedResources.js:237 / autoRerollHandler.resolveMaxChannelDivinityCharges)
        // reads the row BY LEVEL. The authored face is DUAL-KEY per ruleset
        // (owner ruling 1.5 / #955 dual-key wave — the resolveBardicInspirationDie/
        // resolveMartialArtsDie precedent): 2024 authors `rage_damage` flat, 5e
        // authors `class_specific.rage_damage_bonus` — BOTH disks author the full
        // 2/3/4 ladder (20/20 rows), so the flat-only `?? 2` read silently
        // mis-bonused every 5e Barbarian at a flat +2 (wrong from level 9, where
        // the disk's own ladder says 3). Absent authorship is a corrupt row, not
        // a grant: loud console.error + NO bonus applied — never a fabricated +2.
        const classLevel = (playerStats.class?.class_levels || []).find(cl => cl.level === playerStats.level);
        const authoredRageDamage = classLevel?.rage_damage ?? classLevel?.class_specific?.rage_damage_bonus;
        if (authoredRageDamage == null) {
            console.error('[contextBuilder-sync] Refusing rage damage bonus — class row authors no rage damage:', playerStats.name, playerStats.level);
            continue;
        }
        stanceDamageBonus += authoredRageDamage;
    }
    return stanceDamageBonus;
}

// Grant attack advantage if Reckless Attack (or similar buff) is active
function scanBuffsForAdvantage(activeBuffs) {
    let adv = 0;
    let ramActive = false;
    for (const buff of activeBuffs) {
        if (buff.effect === 'advantage_attacks_advantage_against') {
            adv++;
        }
        if (buff.effect === 'advantage_attacks_and_saves') {
            adv++;
        }
        if (buff.optionName === 'Ram') {
            ramActive = true;
        }
    }
    return { adv, ramActive };
}

function activeConditionSet(targetName, campaignName) {
    const targetConditions = getRuntimeValue(targetName, 'activeConditions', campaignName) || [];
    if (!Array.isArray(targetConditions)) return undefined;
    return new Set(targetConditions.map(c => String(c).toLowerCase()));
}

function countIn(condSet, names) {
    return names.some(name => condSet.has(name)) ? 1 : 0;
}

// Target conditions that grant advantage (blinded, charmed, paralyzed, petrified, restrained, stunned, unconscious, dazed, slow)
function countTargetConditionAdvantage(targetName, campaignName) {
    const condSet = activeConditionSet(targetName, campaignName);
    if (!condSet) return 0;
    let adv = 0;
    adv += countIn(condSet, ['blinded']);
    adv += countIn(condSet, ['charmed']);
    adv += countIn(condSet, ['paralyzed', 'petrified', 'stunned', 'unconscious']);
    adv += countIn(condSet, ['restrained']);
    adv += countIn(condSet, ['dazed', 'slow']);
    return adv;
}

// Grappler feat: advantage on attacks against grappled targets
function countGrapplerAdvantage(playerStats, targetName, campaignName) {
    const hasGrapplerAdvantage = (playerStats.saveModifiers || []).some(
        mod => mod.target === 'attack_roll' || mod.target === 'attack_rolls'
    );
    if (!hasGrapplerAdvantage) return 0;
    const condSet = activeConditionSet(targetName, campaignName);
    if (!condSet) return 0;
    return countIn(condSet, ['grappled']);
}

// Dodge: attackers have disadvantage on attacks against the target
function countDodgeDisadvantage(targetName, campaignName) {
    const targetBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(targetBuffs)) return 0;
    return targetBuffs.some(b => b.effect === 'dodge') ? 1 : 0;
}

// Protection from Evil and Good: warded creature types have disadvantage on attack rolls against the target
async function countProtectionFromEvilAndGoodDisadvantage(playerName, targetName, campaignName) {
    if (!isProtectionFromEvilAndGoodActive(targetName, campaignName)) return 0;
    const combatSummary = await getCombatContext(campaignName);
    const attackerCreature = combatSummary?.creatures?.find(c => c.name === playerName);
    if (!attackerCreature) return 0;
    return isCreatureWarded(resolveCreatureType(attackerCreature), targetName, campaignName) ? 1 : 0;
}

function resolveAdvantageMode(adv, dis) {
    if (adv > dis) return 'advantage';
    if (dis > adv) return 'disadvantage';
    return undefined;
}

function isAntimagicBlockedAttack(attack) {
    return attack.type !== 'weapon_attack' && !attack.weaponType && attack.isWeaponAttack === false;
}

function buildBlockedAttackContext(attack, playerName, targetName, playerStats, block) {
    const { rangeReason, notice } = block;
    return {
        isAutoMiss: true,
        rangeReason,
        notice,
        damageType: attack.damageType || attack.damage_type_primary || '',
        resistanceNotice: null,
        hunterLoreNotice: null,
        targetName,
        saveDc: attack.saveDc || 0,
        saveType: attack.saveType,
        dcSuccess: attack.saveSuccess,
        attackerName: playerName,
        forcedMode: undefined,
        advantageReason: null,
        autoDamageFormula: null,
        autoDamageName: attack.name,
        ramActive: false,
        isMelee: false,
        isWeaponAttack: false,
        criticalRange: '',
        hitBonus: 0,
        hitBonusFormula: null,
        sacredWeaponBonus: 0,
        defensiveDuelistBonus: 0,
        baitAndSwitchBonus: 0,
        strokeOfLuck: false,
        boonOfCombatProwess: false,
        boonOfFate: false,
        isPsychicBlade: attack.isPsychicBlade === true,
        playerStats,
        grazeDamage: false,
        grazeAbilityName: null,
        grazeAbilityMod: 0,
        weaponType: attack.weaponType,
        // FT-090: row identity rides the transport — unarmed rows keep
        // isUnarmedStrike honest through the popup/damage seams so
        // resolveWeaponTypeFlags preserves weaponType:'unarmed'.
        isUnarmedStrike: attack.weaponType === 'unarmed',
        weaponName: attack.name,
        sneakAttackDice: 0,
    };
}

// Brutal Strike te grant construction + log payloads live in the shared pure
// module ../combat/brutalStrikeGrants.js (pipeline twin: steps/attackRollBonuses.js).

// Brutal Strike: add extra damage dice when active
function applyBrutalStrikeEffectChoices(brutalStrikeRider, playerName, targetName, campaignName) {
    const effectChoices = getRuntimeValue(playerName, '_brutalStrikeEffects', campaignName) || [];
    if (effectChoices.length === 0) return;

    let storedEffects = campaignTargetEffects();
    const riderOptions = brutalStrikeRider.options || [];
    const clockEffects = [];
    for (const choiceName of effectChoices) {
        const option = riderOptions.find(o => o.name === choiceName);
        if (!option) continue;
        const grant = brutalStrikeTeForOption(option, playerName, targetName);
        if (!grant) continue;
        if (grant.replace) {
            storedEffects = storedEffects.filter(te => !(te.target === targetName && te.effect === grant.te.effect && te.source === playerName && te.option === option.name));
        }
        storedEffects = [...storedEffects, grant.te];
        if (grant.clock) {
            clockEffects.push({ type: 'remove_target_effect', effectKey: grant.te.effect, source: playerName, option: option.name, target: targetName });
        }
        addEntry(campaignName, buildBrutalStrikeGrantEntry(option, grant.te, playerName, targetName))
            .catch((e) => { console.error('[brutalStrike:log-error]', e); });
    }
    writeTargetEffectsBucket(storedEffects, campaignName);
    if (clockEffects.length > 0) {
        // ONE anchored clock (MA-0995/MA-1147/FT-082 pattern): fires at the
        // attacker's next turn-start, scoped by effect+source+option+target.
        addExpiration({ attackerName: playerName, targetName, effects: clockEffects, campaignName, rounds: undefined, expireOnCreatureName: playerName });
    }
}

function applyBrutalStrikeEffects(playerName, targetName, playerStats, campaignName) {
    if (!getRuntimeValue(playerName, '_brutalStrikeActive', campaignName)) return null;
    const allAutomation = [...(playerStats.automation?.actions || []), ...(playerStats.automation?.passives || [])];
    const brutalStrikeRider = selectBrutalStrikeRiders(allAutomation)[0];
    if (!brutalStrikeRider) return null;

    let brutalStrikeFormulaPart = null;
    if (brutalStrikeRider.damageExpression.match(/^(\d+)d(\d+)/)) {
        brutalStrikeFormulaPart = `${brutalStrikeRider.damageExpression} [Brutal Strike]`;
    }

    // Read pre-existing next_attack_bonus effects before adding new ones
    const preExistingEffects = campaignTargetEffects();
    const preExistingBonusKeys = preExistingEffects.filter(
        te => te.effect === 'next_attack_bonus' && te.target === targetName
    ).map(te => JSON.stringify(te));

    // Apply chosen effects to targetEffects
    applyBrutalStrikeEffectChoices(brutalStrikeRider, playerName, targetName, campaignName);

    // Consume pre-existing next_attack_bonus effects (Sundering Blow consumed on this attack)
    if (preExistingBonusKeys.length > 0) {
        const currentEffects = campaignTargetEffects();
        const cleanedEffects = currentEffects.filter(
            te => !(te.effect === 'next_attack_bonus' && te.target === targetName && preExistingBonusKeys.includes(JSON.stringify(te)))
        );
        if (cleanedEffects.length !== currentEffects.length) {
            writeTargetEffectsBucket(cleanedEffects, campaignName);
        }
    }
    setRuntimeValue(playerName, '_brutalStrikeActive', null, campaignName);
    setRuntimeValue(playerName, '_brutalStrikeEffects', null, campaignName);
    return brutalStrikeFormulaPart;
}

// Sacred Weapon: Add Charisma modifier to attack rolls (minimum +1) for melee attacks
function computeSacredWeaponBonus(activeBuffs, playerStats, isMelee) {
    if (!isMelee || !activeBuffs.some(b => b.effect === 'sacred_weapon')) return 0;
    const cha = playerStats.abilities?.find(a => a.name === 'Charisma');
    return Math.max(1, cha?.bonus || 0);
}

// Blessed Warrior: +2 bonus to attack rolls with melee weapons
function computeBlessedWarriorBonus(activeBuffs, isMelee) {
    if (!isMelee || !activeBuffs.some(b => b.effect === 'blessed_warrior')) return 0;
    return 2;
}

// Vow of Enmity: Advantage on attack rolls against the vowed creature
function hasVowOfEnmity(targetName, campaignName) {
    const targetBuffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    return Array.isArray(targetBuffs) && targetBuffs.some(b => b.effect === 'vow_of_enmity');
}

// Clairvoyant Combatant: Advantage on attack rolls against the bonded creature (on failed save)
function resolveClairvoyantCombatant(playerName, targetName, activeBuffs, campaignName) {
    if (!activeBuffs.some(b => b.effect === 'clairvoyant_combatant')) return undefined;
    const clairvoyantTarget = getRuntimeValue(playerName, 'clairvoyantCombatantTarget', campaignName);
    if (clairvoyantTarget && targetName === clairvoyantTarget) return { mode: 'advantage' };
    return undefined;
}

// Precise Hunter (2024 Ranger level 17): Advantage on attack rolls against Hunter's Mark target
async function resolvePreciseHunter(playerName, targetName, playerStats, campaignName) {
    const hasPreciseHunter = (playerStats.automation?.passives || []).some(
        p => p.type === 'passive_rule' && p.effect === 'precise_hunter'
    );
    if (!hasPreciseHunter || !targetName) return undefined;
    const combatSummary = await getCombatContext(campaignName);
    const attackerCreature = combatSummary?.creatures?.find(c => c.name === playerName);
    if (attackerCreature?.concentration?.spell === "Hunter's Mark" && attackerCreature?.concentration?.target === targetName) {
        return { mode: 'advantage', reason: 'Precise Hunter (Hunter\'s Mark)' };
    }
    return undefined;
}

// Aura leniency gate for the sync lane (bug-wolf-aura-unmeasured-on-pc-roller-lane).
// Gridless leniency (skipRangeCheck) is sanctioned ONLY when no active map exists
// (house law §44). A lenient stamp here pre-empts the measured aura pass in
// contextBuilder-map.js — its accumulateAuraCounts guard skips auras once
// forcedMode is set — so with an active positioned map every aura axis went
// unmeasured on the PC roller lane. Read the '__map__' pointer exactly like
// rangeCheck.isWithinRange does: when a map is active the utils measure via
// isWithinRange, which is itself lenient for token-less grids and treats
// unplaced creatures as IN RANGE under the 2026-12-29 fail-open law (the only
// false is a genuinely-placed pair beyond range). Bearers the combat-summary census
// misses are still resolved by the map lane (forcedMode stays undefined →
// accumulateAuraCounts runs with mapData).
function auraSkipRangeCheck() {
    return !getRuntimeValue('__map__', 'activeMapName');
}

// Wolf aura — measured when a map is active, lenient only when gridless (see
// auraSkipRangeCheck). "advantage against any enemy of the bearer within 5 ft".
// Threads an advantageReason like the monster-card lane's buildLionAuraReason
// (bug-adv-chip-borrows-range-reason) so the popup's Adv chip prints the aura
// itself instead of the generic conditions copy. Honesty (3db9da635/2cd75b9de
// precedent, mirrors resolveLionAura): the gridless lenient face (skipRangeCheck
// true = no active map) must NOT assert "within 5 ft" — proximity was never
// compared, so it admits GM-enforcement like the monster lane's lenient tail.
async function resolveWolfAura(playerName, targetName, campaignName) {
    const skipRangeCheck = auraSkipRangeCheck();
    const wolf = await getWolfAdvantageAgainst({
        attackerName: playerName,
        targetName,
        campaignName,
        skipRangeCheck,
    });
    if (!wolf.advantage) return undefined;
    return {
        mode: 'advantage',
        reason: skipRangeCheck
            ? `Wolf rage aura — enemy of raging ${wolf.source} — proximity unmeasured (gridless) — GM-enforced`
            : `Wolf rage aura — enemy of raging ${wolf.source} within 5 ft`,
    };
}

async function resolveDuplicityAura(playerName, campaignName) {
    const duplicity = await getDuplicityAdvantageAgainst({
        attackerName: playerName,
        campaignName,
        skipRangeCheck: auraSkipRangeCheck(),
    });
    return duplicity.advantage ? { mode: 'advantage', reason: 'Improved Duplicity' } : undefined;
}

// Lion aura — 2026-11-03 attribution parity (QA backlog): threads a reason like
// resolveWolfAura (it rides the deferred resolver's advantageReason channel,
// which DiceRollResult.buildForcedModeChips prints under the Disadv prefix), so
// a single-source aura press no longer prints the generic `Disadv (conditions)`.
// Honesty (3db9da635 precedent): the gridless lenient face (skipRangeCheck true
// = no active map) must NOT assert "within 5 ft" — proximity was never compared,
// so it admits GM-enforcement like the monster lane's lenient log tail.
async function resolveLionAura(playerName, targetName, campaignName) {
    const skipRangeCheck = auraSkipRangeCheck();
    const lion = await getLionDisadvantageAgainst({
        attackerName: playerName,
        targetName,
        campaignName,
        skipRangeCheck,
    });
    if (!lion.disadvantage) return undefined;
    return {
        mode: 'disadvantage',
        reason: skipRangeCheck
            ? `Lion rage aura — enemy of raging ${lion.source} — proximity unmeasured (gridless) — GM-enforced`
            : `Lion rage aura — enemy of raging ${lion.source} within 5 ft`,
    };
}

// Blur and Foresight: attackers without Blindsight or Truesight have disadvantage on attacks against the target
function hasBlurOrForesightWithoutCounter(playerStats, targetName) {
    const hasBlindsightOrTruesight = (playerStats.senses || []).some(s => {
        const name = (s.name || s.type || '').toLowerCase();
        return name === 'blindsight' || name === 'truesight';
    });
    if (hasBlindsightOrTruesight) return false;
    const storedEffects = campaignTargetEffects();
    return storedEffects.some(te => te.effect === 'blur' && te.target === targetName)
        || storedEffects.some(te => te.effect === 'foresight' && te.target === targetName);
}

// Compute critical range from passives (e.g., Improved Critical, Superior Critical)
function computeCriticalRange(playerStats) {
    const passives = playerStats.automation?.passives || [];
    let criticalRange = '';
    for (const passive of passives) {
        if (passive.type === 'passive_rule' && passive.effect === 'critical_range' && passive.criticalRange) {
            criticalRange = passive.criticalRange;
        }
    }
    return criticalRange;
}

function computeGraze(attack, playerStats) {
    const available = collectWeaponMastery(attack.name, playerStats);
    const hasGraze = available.baseMastery === 'Graze' || available.extraMasteries?.includes('Graze');
    if (!hasGraze) return { grazeDamage: false, grazeAbilityName: null, grazeAbilityMod: 0 };
    const grazeAbilityName = attack.abilityName || 'Strength';
    const grazeAbility = playerStats.abilities?.find(a => a.name === grazeAbilityName);
    return { grazeDamage: true, grazeAbilityName, grazeAbilityMod: grazeAbility?.bonus || 0 };
}

function buildHitBonusFormula(attack, sacredWeaponBonus, blessedWarriorBonus) {
    const hitBonusFormulaParts = [attack.hitBonusFormula];
    if (sacredWeaponBonus > 0) hitBonusFormulaParts.push(`Sacred Weapon (${sacredWeaponBonus})`);
    if (blessedWarriorBonus > 0) hitBonusFormulaParts.push(`Blessed Warrior (${blessedWarriorBonus})`);
    return hitBonusFormulaParts.join(' + ');
}

// 2024 rules: sneak_attack_num_d6 directly on class level
// 5e rules: class_specific.sneak_attack.dice_count
function sneakAttackDiceCount(playerStats) {
    const classLevel = playerStats.class?.class_levels?.find(cl => cl.level === playerStats.level);
    return classLevel?.sneak_attack_num_d6 || classLevel?.class_specific?.sneak_attack?.dice_count || 0;
}

function isSneakAttackWeapon(attack) {
    const weaponProperties = attack.properties || [];
    const hasFinesse = weaponProperties.some(p => p.toLowerCase() === 'finesse');
    return hasFinesse || attack.weaponType === 'ranged';
}

// Determine sneak attack eligibility
async function computeSneakAttackDice(playerStats, attack, targetName, forcedMode, campaignName) {
    if (playerStats.class?.name !== 'Rogue') return 0;
    const sneakAttackNumD6 = sneakAttackDiceCount(playerStats);
    if (sneakAttackNumD6 <= 0) return 0;
    if (!isSneakAttackWeapon(attack) || forcedMode === 'disadvantage') return 0;
    // B5-1 single-shape read (2026-12-20): the stamp is the canonical
    // { round, activeCreature } record (the attackRollDamageCalc sneak step
    // stamps it); the null leg (never used) resolves to a provably finite 0.
    // A corrupt face resolves NON-FINITE and the OLD `=== getCurrentCombatRound`
    // read FAILED OPEN — a corrupt stamp read "not used" and the sneak dice
    // re-fired. FAIL CLOSED: loud console.error + 0 dice (the skip face) — zero
    // writes.
    const sneakLatch = getRuntimeValue(playerStats.name, '_SneakAttack_usedRound', campaignName);
    const sneakUsedRound = Number(sneakLatch == null ? 0 : sneakLatch.round);
    if (!Number.isFinite(sneakUsedRound)) {
        console.error('[contextBuilder-sync] Refusing sneak attack dice — stored _SneakAttack_usedRound is not a finite number:', playerStats.name);
        return 0;
    }
    if (sneakUsedRound === getCurrentCombatRound(campaignName)) return 0;
    if (forcedMode === 'advantage') return sneakAttackNumD6;
    const combatSummary = await getCombatContext(campaignName);
    if (!combatSummary) return 0;
    const targetCreature = combatSummary.creatures?.find(c => c.name === targetName);
    if (!targetCreature) return 0;
    if (await hasFlankingAlly(combatSummary, playerStats, targetName)) return sneakAttackNumD6;
    return 0;
}

async function hasFlankingAlly(combatSummary, playerStats, targetName) {
    // Phase 3.2 betrayal gate: once the attacker has an EDITED ally list, only
    // creatures on it count as flankers (a defector's former party no longer
    // covers them, and excluded companions stop covering the attacker).
    // Unedited attackers keep the legacy party-by-type default.
    const listEdited = hasExplicitAllyList(playerStats.name);
    const allies = listEdited ? getAllyList(playerStats.name) : null;
    for (const c of combatSummary.creatures) {
        if (c.name === playerStats.name || c.name === targetName) continue;
        const friendly = allies
            ? allies.includes(c.name)
            : (c.type === 'player' || (c.type === 'npc' && c.attitude !== 'hostile'));
        if (!friendly) continue;
        if (allyIsIncapacitated(c)) continue;
        if (await isWithinRange(targetName, c.name, 5)) return true;
    }
    return false;
}

// Ordered forced-mode resolvers — first match wins, mirroring original guard order.
async function resolveAttackModeResolvers({ playerName, playerStats, targetName, activeBuffs, consumeAttackTe, avengingAngelActive, campaignName }) {
    const modeResolvers = [
        // Vow of Enmity: Advantage on attack rolls against the vowed creature
        () => (targetName && hasVowOfEnmity(targetName, campaignName) ? { mode: 'advantage' } : undefined),
        () => (targetName && resolveClairvoyantCombatant(playerName, targetName, activeBuffs, campaignName)),
        // Avenging Angel: Advantage on attack rolls against Frightened creatures in the aura
        () => (targetName && avengingAngelActive && isAuraTarget(playerName, targetName, campaignName) ? { mode: 'advantage' } : undefined),
        // Invoke Duplicity: Distract grants Advantage on attack rolls while the illusion is active
        () => (activeBuffs.some(b => b.effect === 'create_illusion') ? { mode: 'advantage' } : undefined),
        () => resolvePreciseHunter(playerName, targetName, playerStats, campaignName),
        () => resolveWolfAura(playerName, targetName, campaignName),
        () => resolveDuplicityAura(playerName, campaignName),
        () => resolveLionAura(playerName, targetName, campaignName),
        // WM-008 one-shot te consumption (attack roll only)
        () => {
            if (!targetName || !consumeAttackTe) return undefined;
            const mode = consumeOneShotAdvantageTe(
                playerName,
                targetName,
                campaignName,
                (te, pn, tn) => te.effect === 'distracting_strike_advantage' && te.target === tn && te.source !== pn
            );
            return mode ? { mode } : undefined;
        },
        () => {
            if (!targetName || !consumeAttackTe) return undefined;
            const mode = consumeOneShotAdvantageTe(
                playerName,
                targetName,
                campaignName,
                (te, pn, tn) => te.effect === 'next_attack_advantage' && te.target === pn && te.vexTarget === tn,
                true
            );
            return mode ? { mode } : undefined;
        },
        () => (targetName && campaignTargetEffects().some(te => te.effect === 'protection' && te.target === targetName) ? { mode: 'disadvantage' } : undefined),
    ];

    for (const resolveMode of modeResolvers) {
        const outcome = await resolveMode();
        if (outcome) return outcome;
    }
    return undefined;
}

// Accumulate target-condition-driven adv/dis (ordered) onto the running counts.
async function accumulateTargetAdvDis({ adv, dis, playerName, playerStats, targetName, buffScanAdv, campaignName }) {
    adv += buffScanAdv;
    if (targetName) {
        adv += countTargetConditionAdvantage(targetName, campaignName);
        adv += countGrapplerAdvantage(playerStats, targetName, campaignName);
        dis += countDodgeDisadvantage(targetName, campaignName);
        dis += await countProtectionFromEvilAndGoodDisadvantage(playerName, targetName, campaignName);
        // Owner ruling #20(d) (2026-12-20): the Death Ward attacker-Disadvantage
        // stamp is REMOVED — Death Ward grants NO attack-roll penalty to its
        // attackers in either edition (its true lane is the 0-HP intercept);
        // the conflation had no book basis.
    }
    return { adv, dis };
}

// CLA-147: Frenzy ('reckless_attack_hit_while_raging') is rolled ONCE by the
// attack damage pipeline (attackRollBonuses.applyFrenzyBonuses — roll, application
// and the _frenzyUsedRound latch all live there). Baking the rider dice into the
// autoDamageFormula here double-rolled it on the triggering hit.
function buildAutoDamageFormula(attack, stanceDamageBonus, brutalStrikeFormulaPart) {
    const primaryDamage = attack.damage || attack.damage_dice_primary || '';
    return [primaryDamage, stanceDamageBonus > 0 ? stanceDamageBonus : null, brutalStrikeFormulaPart].filter(v => v !== null).join(' plus ');
}

async function resolveBuffScanMode({ adv, dis, forcedMode, playerName, playerStats, targetName, activeBuffs, campaignName }) {
    const buffScan = scanBuffsForAdvantage(activeBuffs);
    if (forcedMode === undefined) {
        ({ adv, dis } = await accumulateTargetAdvDis({ adv, dis, playerName, playerStats, targetName, buffScanAdv: buffScan.adv, campaignName }));
        // Resolve accumulated adv/dis to forcedMode (they cancel per rules)
        forcedMode = resolveAdvantageMode(adv, dis);
    }
    return { forcedMode, adv, dis, ramActive: buffScan.ramActive };
}

async function resolveDeferredAttackMode({ forcedMode, playerName, playerStats, targetName, attack, activeBuffs, consumeAttackTe, avengingAngelActive, campaignName }) {
    let advantageReason = undefined;
    let dis = 0;
    if (forcedMode === undefined) {
        const outcome = await resolveAttackModeResolvers({ playerName, playerStats, targetName, attack, activeBuffs, consumeAttackTe, avengingAngelActive, campaignName });
        if (outcome) {
            forcedMode = outcome.mode;
            advantageReason = outcome.reason;
        }
    }
    if (forcedMode === undefined && targetName && hasBlurOrForesightWithoutCounter(playerStats, targetName)) {
        dis++;
    }
    return { forcedMode, advantageReason, dis };
}

export async function buildAttackContextSync(attack, playerStats, campaignName, conditionAttackMode, opts = {}) {
    // WM-008: one-shot attack te (vex/distracting) is consumed by the NEXT attack ROLL
    // only. Damage-phase ctx rebuilds (proceedWithDamage / buildContext / cunningStrike)
    // run after the roll and must not consume the te the same attack's tacticalMaster
    // step has just stamped — that self-erase meant Vex advantage was never produced.
    const consumeAttackTe = opts.consumeAttackTe !== false;
    const playerName = playerStats.name;

    return buildBaseAttackContext(playerName, campaignName, attack.damageType).then(async ({ target, targetName, resistanceNotice }) => {

        endSanctuaryOnAttackRoll(playerName, campaignName);

        const hunterLoreNotice = buildHunterLoreNotice(playerStats, target);

        // !!! ADDING A NEW TARGET EFFECT? !!!
        // First check if it exists in src/services/combat/conditions/targetEffectDefinitions.js
        // Every new te.effect value MUST be added there with label/description/group/icon.
        // The GM UI depends on this registry to display manual-add options.
        const hasSaveAdvantage = consumeStunningStrikeAdvantage(playerName, targetName, campaignName);

        const innateSorceryBonus = getInnateSorceryBonus(playerName, campaignName);

        let forcedMode = foldConditionAttackMode(conditionAttackMode);
        let adv = 0;
        let dis = 0;
        if (forcedMode === undefined) {
            const stored = accumulateStoredEffectCounts(playerName, targetName, hasSaveAdvantage, innateSorceryBonus);
            adv += stored.adv;
            dis += stored.dis;
        }

        const activeBuffs = getRuntimeValue(playerName, 'activeBuffs', campaignName) || [];
        const stanceDamageBonus = computeStanceDamageBonus(activeBuffs, playerStats);

        const scanned = await resolveBuffScanMode({ adv, dis, forcedMode, playerName, playerStats, targetName, activeBuffs, campaignName });
        forcedMode = scanned.forcedMode;
        dis = scanned.dis;
        const ramActive = scanned.ramActive;

        const blockedContext = resolveBlockedAttackContext(attack, playerName, targetName, playerStats, campaignName);
        if (blockedContext) return blockedContext;

        // Brutal Strike: override to normal when chosen
        if (getRuntimeValue(playerStats.name, '_brutalStrikeNoAdvantage', campaignName)) {
            forcedMode = 'normal';
        }

        const isMelee = attack.weaponType === 'melee' || attack.weaponType === 'unarmed';
        const sacredWeaponBonus = computeSacredWeaponBonus(activeBuffs, playerStats, isMelee);
        const blessedWarriorBonus = computeBlessedWarriorBonus(activeBuffs, isMelee);

        const brutalStrikeFormulaPart = applyBrutalStrikeEffects(playerName, targetName, playerStats, campaignName);

        const avengingAngelActive = isAvengingAngelActive(playerName, campaignName);

        const deferred = await resolveDeferredAttackMode({ forcedMode, playerName, playerStats, targetName, attack, activeBuffs, consumeAttackTe, avengingAngelActive, campaignName });
        forcedMode = deferred.forcedMode;
        dis += deferred.dis;
        // SP-052: the deferred blur/foresight attacker-dis lane (hasBlurOrForesightWithoutCounter
        // dis++) was accumulated here but NEVER converted — the PC popup lane rolled
        // mode:'normal' against foresighted/blur targets. Combine the final counts once
        // (same resolveAdvantageMode fold as resolveBuffScanMode; no forks): any
        // attacker-side disadvantage forces mode:'disadvantage' unless a forced mode was
        // already decided upstream. Foresight's own-holder advantage rides adv upstream,
        // so the foresighted creature attacking keeps advantage ("other creatures" RAW).
        if (forcedMode === undefined && dis > 0) {
            forcedMode = 'disadvantage';
        }
        const advantageReason = deferred.advantageReason;

        const autoDamageFormula = buildAutoDamageFormula(attack, stanceDamageBonus, brutalStrikeFormulaPart);

        const effectiveHitBonus = (attack.hitBonus ?? 0) + sacredWeaponBonus + blessedWarriorBonus;
        const hitBonusFormula = buildHitBonusFormula(attack, sacredWeaponBonus, blessedWarriorBonus);

        const criticalRange = computeCriticalRange(playerStats);

        // Compute Defensive Duelist and Bait and Switch AC bonuses (2024 rules)
        const { defensiveDuelistBonus, baitAndSwitchBonus } = computeDefensiveBonuses(targetName, campaignName);

        // Stroke of Luck / Boon of Combat Prowess / Boon of Fate availability flags
        const { strokeOfLuckAvailable, boonOfCombatProwessAvailable, boonOfFateAvailable } = computeRerollAvailabilities(playerStats, playerName, campaignName);

        const { grazeDamage, grazeAbilityName, grazeAbilityMod } = computeGraze(attack, playerStats);

        const sneakAttackDice = await computeSneakAttackDice(playerStats, attack, targetName, forcedMode, campaignName);
        return {
            damageType: attack.damageType || attack.damage_type_primary || '',
            resistanceNotice,
            hunterLoreNotice,
            targetName,
            saveDc: attack.saveDc + innateSorceryBonus.saveDcBonus,
            saveType: attack.saveType,
            dcSuccess: attack.saveSuccess,
            attackerName: playerName,
            forcedMode,
            advantageReason,
            autoDamageFormula,
            autoDamageName: attack.name,
            ramActive,
            isMelee,
            isWeaponAttack: attack.isWeaponAttack !== false,
            criticalRange,
            hitBonus: effectiveHitBonus,
            hitBonusFormula,
            sacredWeaponBonus,
            defensiveDuelistBonus,
            baitAndSwitchBonus,
            strokeOfLuck: strokeOfLuckAvailable,
            boonOfCombatProwess: boonOfCombatProwessAvailable,
            boonOfFate: boonOfFateAvailable,
            isPsychicBlade: attack.isPsychicBlade === true,
            playerStats,
            grazeDamage,
            grazeAbilityName,
            grazeAbilityMod,
            weaponType: attack.weaponType,
            // FT-090: stamp row identity so resolveWeaponTypeFlags preserves
            // weaponType:'unarmed' and lastAttack carries isUnarmedStrike.
            isUnarmedStrike: attack.weaponType === 'unarmed',
            weaponName: attack.name,
            sneakAttackDice,
        };
    });
}

// Antimagic Field / Resilient Sphere blocking — evaluated in original order
function resolveBlockedAttackContext(attack, playerName, targetName, playerStats, campaignName) {
    // Antimagic Field — allow only weapon attacks when either attacker or target is affected
    if (targetName && campaignTargetEffects().some(te => (te.effect === 'antimagic_field') && (te.target === playerName || te.target === targetName)) && isAntimagicBlockedAttack(attack)) {
        return buildBlockedAttackContext(attack, playerName, targetName, playerStats, {
            rangeReason: 'Antimagic Field blocks non-weapon attacks',
            notice: 'Attack blocked by Antimagic Field — only weapon attacks are allowed.',
        });
    }

    // Resilient Sphere — block all attacks when attacker or target is enclosed
    if (targetName && isResilientSphereActive(playerName, campaignName)) {
        return buildBlockedAttackContext(attack, playerName, targetName, playerStats, {
            rangeReason: 'Resilient Sphere blocks attacks — nothing passes through the barrier',
            notice: 'Attack blocked by Resilient Sphere — nothing can pass through the barrier.',
        });
    }
    if (targetName && isResilientSphereActive(targetName, campaignName)) {
        return buildBlockedAttackContext(attack, playerName, targetName, playerStats, {
            rangeReason: 'Resilient Sphere blocks attacks — nothing passes through the barrier',
            notice: 'Attack blocked by Resilient Sphere — nothing can pass through the barrier.',
        });
    }
    // THEME 3 (owner ruling 2026-12-21 — Symbol build): the Hopelessness /
    // Insanity glyphs deny the HOLDER's attacks outright ("can't attack or
    // target any creature with harmful abilities, spells, or other magical
    // effects" / "can't take actions") — the blocked-context face is this
    // file's existing denial shape (the Antimagic Field / Resilient Sphere
    // twins above). The full can't-act clause beyond attacks is GM-enforced
    // (the registry entries carry the RAW copy).
    const symbolDenial = campaignTargetEffects().find(
        te => (te.effect === 'symbol_hopelessness' || te.effect === 'symbol_insanity') && te.target === playerName
    );
    if (symbolDenial) {
        const glyphLabel = symbolDenial.effect === 'symbol_insanity' ? 'Insanity' : 'Hopelessness';
        return buildBlockedAttackContext(attack, playerName, targetName, playerStats, {
            rangeReason: `Symbol (${glyphLabel}) prevents the target from attacking`,
            notice: `Attack refused — the Symbol (${glyphLabel}) glyph denies ${playerName} attacks.`,
        });
    }
    return undefined;
}

// Compute Defensive Duelist and Bait and Switch AC bonuses (2024 rules)
function computeDefensiveBonuses(targetName, campaignName) {
    // Defensive Duelist is the DEFENDER's reaction (owner ruling 2026-12-29,
    // test-maintain-bugs.md item 1): read the TARGET's DD buff — the old code
    // read the ATTACKER's (a routing bug) — and CONSUME the reaction lane's
    // guarded acBonus (the defender's validated PB stamped by handleAcBonus,
    // handlers/reactions/reactionBonusHandler.js:528-555) instead of
    // recomputing from playerStats.proficiency: this builder carries only the
    // ATTACKER's stats, so a recompute folds the wrong character's PB. An
    // absent/corrupt buff yields 0 — the rules-true "no DD active" face,
    // never a fabricated bonus.
    const ddBuff = (getRuntimeValue(targetName, 'activeBuffs', campaignName) || []).find(b => b.effect === 'defensive_duelist');
    const defensiveDuelistBonus = Number.isFinite(ddBuff?.acBonus) ? ddBuff.acBonus : 0;

    const baitAndSwitchActive = getRuntimeValue(targetName, 'baitAndSwitchActive', campaignName);
    const baitAndSwitchBonus = baitAndSwitchActive ? Number(getRuntimeValue(targetName, 'baitAndSwitchBonus', campaignName) || 0) : 0;

    return { defensiveDuelistBonus, baitAndSwitchBonus };
}

// Stroke of Luck / Boon of Combat Prowess / Boon of Fate availability flags
function computeRerollAvailabilities(playerStats, playerName, campaignName) {
    const hasStrokeOfLuck = (playerStats.automation?.passives || []).some(
        p => p.type === 'stroke_of_luck'
    );
    const strokeOfLuckAvailable = hasStrokeOfLuck && !getRuntimeValue(playerName, 'strokeOfLuckUsed', campaignName);

    // Boon of Combat Prowess: auto_reroll for attacks lives in actions/reactions, not passives
    const allAutomation = [
        ...(playerStats.automation?.actions || []),
        ...(playerStats.automation?.reactions || []),
        ...(playerStats.automation?.passives || []),
    ];
    const hasBoonOfCombatProwess = allAutomation.some(
        p => p.type === 'auto_reroll' && (p.effect === 'convert_miss_to_hit' || p.automation?.effect === 'convert_miss_to_hit')
    );
    // FT-007: round-latch consult — locked only for the rest of the round it
    // was spent, re-arming at the holder's next turn (campaignName threaded).
    const boonOfCombatProwessAvailable = hasBoonOfCombatProwess && !boonOfCombatProwessLocked(playerName, campaignName);

    const hasBoonOfFate = (playerStats.automation?.passives || []).some(
        p => p.type === 'modify_d20_roll'
    );
    const boonOfFateAvailable = hasBoonOfFate && !getRuntimeValue(playerName, 'boonOfFateUsed', campaignName);

    return { strokeOfLuckAvailable, boonOfCombatProwessAvailable, boonOfFateAvailable };
}
