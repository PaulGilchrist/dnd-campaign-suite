import { getRuntimeValue, setRuntimeValue } from '../runtime/useRuntimeState.js';
import { loadCombatSummary } from '../../services/encounters/combatData.js';
import { hasBardicInspirationOffense, getBardicInspirationDieSize, getBardicInspirationDieSizeFromClass } from '../../services/combat/auras/bardicInspirationState.js';
import { hasEmpoweredSpell } from '../../services/rules/spells/empoweredSpellService.js';
import { getChaModifier } from '../../services/rules/spells/metamagicRules.js';
import { addEntry } from '../../services/ui/logService.js';
import {
    getShieldAcBonus,
    getShieldOfFaithAcBonus,
    getSlowAcPenalty,
    getWardingBondAcBonus,
    getParryAcBonus,
    getGuardianProtectionAcBonus,
    getBaitAndSwitchAcBonus,
} from './loggedDiceRollUtils.js';
import { isResilientSphereActive } from '../../services/combat/automation/automationPassives.js';
import { endSanctuary } from '../../services/automation/handlers/spells/sanctuaryHandler.js';
import { getManeuversForRules, getAttackRiderOptionsByContext } from '../../services/automation/handlers/class-fighter-rogue/combatSuperiorityHandler.js';

// Import extracted modules
import { checkAttackBlockers } from './attackBlockers.js';
import { handleSanctuarySave } from './handlers/sanctuarySave.js';
import { computeD20Roll } from './d20RollComputation.js';
import { resolveTarget } from './targetResolution.js';
import { resolveHit } from './hitResolution.js';
import { computeTargetAc } from './targetAcComputation.js';
import { processAttackAfterResult, processPotentCantrip } from './attackPostProcessing.js';
import { processSaveRoll } from './saveProcessing.js';
import { processInitiativeRoll } from './initiativeProcessing.js';
import { consumeArmedRestoreBalance } from '../../services/combat/restoreBalanceState.js';
import { refuseUnarmedAttackPress } from '../../services/combat/noTargetRefusal.js';
// S302 — the hidden-state reveal seam: an attack roll ENDS the attacker's
// hidden state (2024 PHB p.368: "you make an attack roll"; the Hide popup's
// promise). Inert when the attacker carries no hidden state.
import { revealHiddenOnAttackRoll } from '../../services/combat/conditions/hiddenRevealService.js';
// S315 — the spell-invisibility ender: Invisibility ends for a target that
// ATTACKS (2014 PHB p.254: "attacks or casts a spell"; 2024 PHB: "ends early
// immediately after the target makes an attack roll, deals damage, or casts a
// spell" — a miss still ends it). The cast seam and the damage seams already
// call this ender; this is the bare attack-roll door.
import { endInvisibilityOnHostileAction } from '../../services/rules/features/invisibilityService.js';

// MN-002: Bait and Switch AC fold for ANY attacker — max with the attacker-side
// context value; both read the same defender keys, so no double-count.
function foldBaitAndSwitchAc(ctx, defenderName, campaignName) {
    const attackerSide = Number(ctx.baitAndSwitchBonus) || 0;
    ctx.baitAndSwitchBonus = Math.max(attackerSide, getBaitAndSwitchAcBonus(defenderName, campaignName));
}

// MN-002 family (Class C extension): Defensive Duelist is the DEFENDER's
// reaction — the reaction lane stamps the defender's validated proficiency
// bonus as a defensive_duelist activeBuffs acBonus (reactionBonusHandler
// handleAcBonus), which adds to the DEFENDER's AC against the triggering
// attack. The PC sheet's context builder supplies it, but the monster lane's
// buildAttackRollOptions never does — so the roll-time fold reads the
// defender's stamp for ANY attacker, max with the attacker-side context value
// (both read the same stamp: no double-count), byte-symmetric with
// foldBaitAndSwitchAc above. Absent/corrupt stamp → 0: the rules-true "no DD
// active" face, never a fabricated bonus (the PC lane's reader guards the same
// way — contextBuilder-sync computeDefensiveBonuses).
function getDefensiveDuelistAcBonus(defenderName, campaignName) {
    if (!defenderName) return 0;
    const activeBuffs = getRuntimeValue(defenderName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(activeBuffs)) return 0;
    const ddBuff = activeBuffs.find(b => b && b.effect === 'defensive_duelist');
    return ddBuff && Number.isFinite(ddBuff.acBonus) ? ddBuff.acBonus : 0;
}

function foldDefensiveDuelistAc(ctx, defenderName, campaignName) {
    const attackerSide = Number(ctx.defensiveDuelistBonus) || 0;
    ctx.defensiveDuelistBonus = Math.max(attackerSide, getDefensiveDuelistAcBonus(defenderName, campaignName));
}

// Sanctuary / blocker pre-phase for attack rolls. Returns true when the roll
// must be aborted (unarmed-press refusal, blocked attacker or unresolved
// sanctuary save).
async function runAttackPrePhase({ attackerName, name, targetName, combatSummary, campaignName, setPopupHtml, logEntry }) {
    // 2026-11-18 sheet-attack no-target refusal (monster-chip TA-1116 parity):
    // an in-combat attack press with NO armed target on the attacker's
    // initiative row refuses LOUD through the shared `.mc-no-target-refusal`
    // lane — zero roll, zero dice popup, and nothing spent (this runs before
    // the Sanctuary/hostile-action ends and every roll-time consume). Presses
    // carrying an explicit targetName (chips, OA marked-movers, automation)
    // and rolls with no board are byte-unchanged.
    if (refuseUnarmedAttackPress({ combatSummary, attackerName, explicitTargetName: targetName, actionName: name, setPopupHtml, log: logEntry })) return true;

    // Sanctuary: ends when the warded creature makes an attack
    const attackerSanctuary = (getRuntimeValue('campaign', 'targetEffects') || []).find(
        te => te.effect === 'sanctuary' && te.target === attackerName
    );
    if (attackerSanctuary) {
        endSanctuary(attackerSanctuary.source, attackerName, campaignName,
            `${attackerName} made an attack, ending Sanctuary.`);
    }

    // S302: the hidden-state reveal seam — the attacker's own attack roll ends
    // their hidden state (2024 book terminator; the Hide popup promises it).
    // Mirrors the sanctuary seam above. Inert (zero writes, zero logs) when the
    // attacker carries no hidden te / Hide-granted Invisible marker.
    revealHiddenOnAttackRoll(attackerName, campaignName);

    // S315: the spell-invisibility ender — the attacker's own attack roll ends
    // the Invisibility spell (2014 PHB p.254 "attacks"; 2024 PHB "makes an
    // attack roll" — a miss still ends it). Mirrors the reveal seam above: the
    // damage/cast seams already call this ender, and this is the bare
    // attack-roll door (monster chips, reactions/OA, automation presses; the
    // sheet press carries its own ender at useCharActionsAttackHandlers.js:150
    // — the latch read makes the double call idempotent). Latch-gated: inert
    // (zero writes, zero logs) without the _activeInvisibility_ key; Greater
    // Invisibility keeps its own latch (#1382) and is never touched.
    endInvisibilityOnHostileAction(attackerName, campaignName);

    if (attackerName && targetName && checkAttackBlockers(attackerName, targetName, campaignName, setPopupHtml, addEntry)) {
        return true;
    }

    // Sanctuary: if target is warded, attacker must succeed on WIS save before attack roll
    if (attackerName && targetName) {
        const proceed = await handleSanctuarySave(attackerName, targetName, campaignName, setPopupHtml, logEntry);
        if (!proceed) return true;
    }
    return false;
}

function logLuckyReroll(characterName, campaignName, name, rollType, ctx) {
    if (!ctx.luckyRerolled) return;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: 'Lucky (Halfling)',
        description: `${characterName} used Lucky (Halfling trait): rerolled natural 1 on ${name} ${rollType} → ${ctx.luckyRerollValue}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[Lucky] Log error:', e); });
}

function logIndomitableMight({ characterName, campaignName, name, rollType, bonus, context, ctx }) {
    const strReplaceApplied = (context?.strSaveReplace && rollType === 'save') || (context?.strCheckReplace && (rollType === 'check' || rollType === 'skill'));
    const originalTotal = ctx.effectiveD20Roll + bonus + ctx.cosmicOmenAppliedBonus + ctx.sunderingBlowBonus;
    if (!(strReplaceApplied && originalTotal < (context?.strScore || 10))) return;
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: 'Indomitable Might',
        description: `${characterName} used Indomitable Might on ${name} ${rollType}: d20 ${ctx.effectiveD20Roll} + ${bonus} = ${originalTotal} → replaced by Strength ${context?.strScore}`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[Indomitable Might] Log error:', e); });
}

function resolveRollTargetName(rollType, target, context) {
    if (rollType !== 'attack' && rollType !== 'save') return undefined;
    return target?.name || context?.targetName;
}

function buildContextRollFields(context) {
    return {
        damageType: context?.damageType,
        rangeReason: context?.rangeReason,
        resistanceNotice: context?.resistanceNotice,
        hunterLoreNotice: context?.hunterLoreNotice,
        coverLevel: context?.coverLevel,
        coverAcBonus: context?.coverAcBonus,
        coverReason: context?.coverReason,
        advantageReason: context?.advantageReason,
    };
}

// §82 ledger law: `mode` is the ONLY adv/dis truth — a `normal`-mode roll row
// must carry exactly one d20; `rolls:[a,b]` means a real 2d20 adv/dis pool.
// computeD20Roll still pre-rolls the second die (the roll-time Lucky/Feats-of-
// Chaos folds and the popup's GM adv/dis toggle consume it), but it may no
// longer leak into the ledger as a phantom die on a normal roll. Halfling
// Lucky mirrors the popup payload: the rerolled die is the recorded die.
function buildRollLedgerDice(ctx) {
    if (ctx.luckyRerolled) return [ctx.luckyRerollValue];
    const isD20Pool = ctx.forcedMode === 'advantage' || ctx.forcedMode === 'disadvantage';
    return isD20Pool ? [ctx.r1, ctx.r2] : [ctx.r1];
}

function buildRollLogEntry({ characterName, rollType, name, ctx, context, target, targetAc }) {
    return {
        type: 'roll',
        characterName,
        rollType,
        name,
        rolls: buildRollLedgerDice(ctx),
        mode: ctx.forcedMode || 'normal',
        total: ctx.effectiveD20Roll,
        bonus: ctx.effectiveBonus,
        bonusDetail: ctx.finalBonusDetail,
        baneRoll: ctx.baneAttackRoll,
        baneDisplayLabel: ctx.baneDisplayLabel,
        subtractDieRoll: ctx.subtractDieRoll,
        subtractDieDisplayLabel: ctx.subtractDieDisplayLabel,
        subtractDie: ctx.subtractDie,
        blessRoll: ctx.blessAttackRoll,
        isNatural20: ctx.effectiveD20Roll === 20,
        isNatural1: ctx.effectiveD20Roll === 1,
        targetName: resolveRollTargetName(rollType, target, context),
        targetAc,
        effectiveAc: ctx.effectiveAc,
        shieldAcBonus: ctx._shieldAcBonus || 0,
        shieldOfFaithAcBonus: ctx._shieldOfFaithAcBonus || 0,
        wardingBondAcBonus: ctx._wardingBondAcBonus || 0,
        slowAcPenalty: ctx._slowAcPenalty || 0,
        parryAcBonus: ctx._parryAcBonus || 0,
        guardianProtectionAcBonus: ctx._guardianProtectionAcBonus || 0,
        hit: ctx.hit,
        isAutoMiss: ctx.isAutoMiss,
        isCrit: ctx.isCrit,
        ...buildContextRollFields(context),
    };
}

// MA-0298: combo attack+save arms (trap te + fail conditions + repeat-save
// clause) ride the auto-damage to the save seam. Byte-inert nulls elsewhere.
function comboTrapArmsFromContext(context) {
    return {
        saveConditions: context?.saveConditions || null,
        soulTomeTrap: context?.soulTomeTrap || null,
        repeatSave: context?.repeatSave || null,
        // MA-0367: Infernal Wound arm rides the combo auto-damage to the
        // save-result seam. Byte-inert null elsewhere.
        infernalWound: context?.infernalWound || null,
        // MA-0501: Cockatrice staged petrify ladder arm rides the combo
        // auto-damage to the NPC-inline save-fail seam (handleNpcSaveDamage
        // → cockatricePetrifyService). Byte-inert null elsewhere.
        stagedPetrify: context?.stagedPetrify || null,
    };
}

// MA-0436: melee-or-ranged dual-mode rows (monsters.json damage_dice_ranged)
// carry the offer + a melee-default marker so the Done resolution logs the
// melee default when no popup choice is made (MA-0325 transport mirror).
// Non-variant rows get an inert empty spread.
function rangedVariantTransportFields(context) {
    if (!context || !context.rangedVariantOffer) return {};
    return { rangedVariantOffer: context.rangedVariantOffer, rangedChoice: 'melee-default' };
}

// MA-0855: condition-choice rows carry the offer + an undecided marker on the
// auto-damage so an unpicked Done logs the honest advisory (the modal flips
// hitChoice to 'selected' on an explicit pick and grants only that condition).
// Non-choice rows get an inert empty spread (buildAutoDamage stays under cap).
function hitChoiceTransportFields(context) {
    if (!context || !context.hitChoiceOffer) return {};
    return { hitChoiceOffer: context.hitChoiceOffer, hitChoice: 'undecided-default' };
}

// MA-0889: advantage-rider discriminator (Goblin Boss Scimitar/Shortbow) —
// rides the popup auto-damage so the Done→rollDamage seam can gate the rider
// on the resolved attack mode. Legacy always-roll secondaries forward null
// (byte-inert). Hoisted spread helper keeps buildAutoDamage under the cap.
function secondaryConditionTransportField(context) {
    return { secondaryCondition: context?.secondaryCondition ?? null };
}

// 2026-11-03 multi-source disadvantage attribution: the per-press reasons list
// (range band + Lion rage aura) rides the popup data so DiceRollResult can
// stack one forced-mode chip per source. Hoisted spread helper (buildPopupData
// sits at the complexity cap).
function disadvantageReasonsField(context) {
    return { disadvantageReasons: context?.disadvantageReasons ?? null };
}

// FT-103: reaction-lane marker rides the popup auto-damage transport so the
// standalone damage pipeline skips own-turn-only riders (Charger, Shield Bash).
function opportunityAttackTransportField(context) {
    return { isOpportunityAttack: context?.isOpportunityAttack || false };
}

// ZB 2026-11-23 affordance: the Extra Attack chain swing ordinal (armed by
// useExtraAttackChain, threaded on the roll context) rides the popup data so
// DiceRollResult can label which swing a Done commits. Absent (undefined) on
// every unchained roll — single-swing faces stay byte-identical. Hoisted
// spread helper (buildPopupData sits at the complexity cap).
function extraAttackSwingField(context) {
    return { extraAttackSwing: context?.extraAttackSwing };
}

// PP103 (owner ruling 2026-12-17 — REVIVE): the miss-popup maneuver offer. The
// step's own miss idiom (attackRollRiders.js:34 — hit===false && isCrit!==true)
// gates the offer, plus the isAutoMiss exclusion: an auto-miss face has NO
// adjudicated attack roll (out of range / full cover — "auto-miss (no d20
// rolled)"), so an AC comparison there would fabricate a verdict. The offer
// lists only the miss-channel maneuvers the inline adjudication lane covers
// (effect 'attack_roll_bonus' — the Precision Attack family,
// 2024/maneuvers.json; the same routing key handleAttackRiderManeuverUse
// applies). The query layer owns the known-maneuver + dice-remaining gates
// (getAvailableAttackRiderManeuversByTrigger) — no pool, no offer. null on
// every other face (hit popups, checks, saves, non-Battle-Masters) so the
// popup stays byte-identical (the conditional-spread law below).
async function computeAvailableMissManeuvers({ rollType, ctx, context, characterName, campaignName, characters }) {
    if (rollType !== 'attack' || ctx.hit !== false || ctx.isCrit === true || ctx.isAutoMiss === true) return null;
    const playerStats = characters?.find(c => c.name === characterName)?.computedStats || null;
    if (!playerStats) return null;
    // The attack lane never pre-warms the maneuver cache (only skill/initiative
    // rolls do — targetResolution.js) — warm it here, the handleAttackRiderPrompt
    // preload idiom.
    await getManeuversForRules(playerStats.rules || '2024');
    const attackInfo = { weaponType: context?.weaponType, isUnarmedStrike: context?.isUnarmedStrike, targetName: context?.targetName || null, hit: false };
    const options = await getAttackRiderOptionsByContext(playerStats, campaignName, attackInfo, 'miss');
    const maneuverOptions = options.filter(m => m.effect === 'attack_roll_bonus')
        .map(m => ({ name: m.name, dieExpression: m.dieExpression || 'superiority_die' }));
    return maneuverOptions.length > 0 ? maneuverOptions : null;
}

// PP103: the miss-maneuver offer rides the popup data ONLY when present — the
// hoisted-spread law (buildPopupData sits at the complexity cap); every other
// face stays byte-identical (the key is absent, not null).
function missManeuverField(availableMissManeuvers) {
    return availableMissManeuvers ? { availableMissManeuvers } : {};
}

function buildAutoDamage({ context, name, characterName, ctx, autoDamageSourceRef, targetName }) {
    if (!context?.autoDamageFormula) return undefined;
    return {
        name: context.autoDamageName || name,
        formula: context.autoDamageFormula,
        autoDamageSchool: context.autoDamageSchool,
        // fixpass#300 (#22): the dynamic-heal token rides the popup auto-damage
        // transport to the Done→pipeline seam (undefined = byte-inert on every
        // non-heal row — same transport law as bestialFuryRider above).
        dynamicHealToken: context.dynamicHealToken,
        damageType: context.damageType,
        damageTypeChoices: context.damageTypeChoices,
        targetName: targetName,
        attackerName: context.attackerName || characterName,
        saveDc: context.saveDc,
        saveType: context.saveType,
        dcSuccess: context.dcSuccess,
        metamagicTwinTarget: context.metamagicTwinTarget,
        metamagicHeighten: context.metamagicHeighten,
        isCantrip: context.isCantrip,
        overchannelActive: context.overchannelActive,
        overchannelUseCount: context.overchannelUseCount,
        overchannelSpellLevel: context.overchannelSpellLevel,
        secondaryFormula: context.autoDamageSecondaryFormula,
        secondaryDamageType: context.autoDamageSecondaryDamageType,
        // CLA-036: Bestial Fury rider marker + bonus dict ride the auto-damage
        // transport to the hit-confirmed seam (undefined = byte-inert).
        bestialFuryRider: context.bestialFuryRider,
        bestialFuryBonus: context.bestialFuryBonus,
        // CLA-066: Create Thrall Hex rider marker + bonus dict — CLA-036
        // byte-shape twin, resolved by resolveCreateThrallRiderHit.
        thrallHexRider: context.thrallHexRider,
        thrallHexBonus: context.thrallHexBonus,
        ...secondaryConditionTransportField(context),
        ripostePopup: context.ripostePopup,
        source: autoDamageSourceRef?.current || characterName,
        isAutoCrit: ctx.isCrit,
        ...opportunityAttackTransportField(context),
        sneakAttackDice: context?.sneakAttackDice || 0,
        d20Roll: ctx.effectiveD20Roll,
        hitClause: context?.hitClause || null,
        // MA-0325: two-handed variant rows carry the offer + a default
        // marker on the auto-damage so the Done resolution can record the
        // one-handed default when the GM makes no popup choice (the modal
        // flips twoHandedChoice on an explicit pick). Byte-inert undefined.
        twoHandedVariantOffer: context?.twoHandedVariantOffer || undefined,
        twoHandedChoice: context?.twoHandedVariantOffer ? 'one-handed-default' : undefined,
        // MA-0325: two-handed variant rows carry the offer + a default marker.
        // MA-0855 mirrors this for condition-choice riders via the hoisted
        // hitChoiceTransportFields helper (keeps buildAutoDamage under cap).
        ...hitChoiceTransportFields(context),
        ...rangedVariantTransportFields(context),
        ...comboTrapArmsFromContext(context),
    };
}

const REROLL_COPY_FLAG_KEYS = [
    'autoReroll', 'autoRerollBonus', 'autoRerollCondition',
    'strSaveReplace', 'strScore', 'strCheckReplace',
    'reliableTalent', 'wisCheckReplace', 'wisCheckMinBonus',
    'd20Floor10',
];

function buildRerollAndReplacementFlags(context) {
    const flags = {};
    for (const key of REROLL_COPY_FLAG_KEYS) {
        flags[key] = context?.[key];
    }
    flags.autoRerollForAttack = context?.autoRerollForAttack || context?.boonOfCombatProwess;
    flags.defensiveDuelistBonus = context?.defensiveDuelistBonus || 0;
    flags.baitAndSwitchBonus = context?.baitAndSwitchBonus || 0;
    return flags;
}

const LUCK_INSPIRATION_PASSTHROUGH_KEYS = [
    'tacticalMind', 'tacticalMindBonus', 'darkOnesLuck', 'strokeOfLuck',
    'psiBolsteredKnack', 'psiBolsteredKnackDieSize', 'bardicInspiration', 'bardicInspirationDie',
];

function buildInspirationOffenseFlags(context, stats, characterName, campaignName) {
    return {
        bardicInspirationOffense: context?.bardicInspirationOffense || (stats ? hasBardicInspirationOffense(stats, campaignName) : false),
        bardicInspirationOffenseDieSize: context?.bardicInspirationOffenseDieSize || getBardicInspirationDieSize(characterName, campaignName) || (stats ? getBardicInspirationDieSizeFromClass(stats) : null),
    };
}

function buildEmpoweredSpellFlags(context, stats) {
    return {
        empoweredSpell: context?.empoweredSpell || (stats ? hasEmpoweredSpell(stats) : false),
        empoweredSpellChaMod: context?.empoweredSpellChaMod || getChaModifier(stats),
    };
}

function buildLuckInspirationEmpoweredFlags(context, ctx, characterName, campaignName) {
    const stats = context?.playerStats;
    const flags = {};
    for (const key of LUCK_INSPIRATION_PASSTHROUGH_KEYS) {
        flags[key] = context?.[key];
    }
    flags.bardicInspirationDefense = ctx.bardicInspirationDefense;
    flags.bardicInspirationDefenseDieSize = ctx.bardicInspirationDefenseDieSize;
    flags.bardicInspirationDefenseTargetName = ctx.bardicInspirationDefenseTargetName;
    // S284: the gate-resolved uses face rides to the popup so its spend
    // fallback can decrement an unseeded runtime bucket from the book pool
    // (the popup has no target-stats channel of its own).
    flags.bardicInspirationDefenseUses = ctx.bardicInspirationDefenseUses;
    return { ...flags, ...buildInspirationOffenseFlags(context, stats, characterName, campaignName), ...buildEmpoweredSpellFlags(context, stats) };
}

function buildAttackFeatureFlags({ ctx, context, characterName, campaignName }) {
    return {
        ...buildRerollAndReplacementFlags(context),
        starryDragonFloor: ctx.starryDragonFloor,
        ...buildLuckInspirationEmpoweredFlags(context, ctx, characterName, campaignName),
        // MA-0007: GM-adjudication offer for conditional charge-damage clauses
        // (monsters.json conditional_damage) — surfaced on HIT popups only.
        chargeBonusOffer: context?.chargeBonusOffer || null,
        // MA-0325: GM-adjudicated two-handed damage-dice choice
        // (monsters.json damage_dice_two_handed) — HIT popup only.
        twoHandedVariantOffer: context?.twoHandedVariantOffer || null,
        // MA-0436: GM-adjudicated melee-vs-ranged damage-dice choice
        // (monsters.json damage_dice_ranged) — HIT popup only.
        rangedVariantOffer: context?.rangedVariantOffer || null,
        // MA-0855: GM-adjudicated condition-choice rider (monsters.json
        // hit_choice, e.g. Githzerai Psion Psychic Warp — Charmed-or-Prone).
        // HIT popup only; the picked condition is the only one granted.
        hitChoiceOffer: context?.hitChoiceOffer || null,
        // MA-0341: defender Parry +2 AC riding the popup AC flags (target-side).
        parryAcBonus: ctx._parryAcBonus || 0,
        // MA-1463: defender-side Shield Guardian Protection +5 AC (target-side).
        guardianProtectionAcBonus: ctx._guardianProtectionAcBonus || 0,
    };
}

function buildPopupData({ ctx, context, name, rollType, targetAc, targetName, characterName, campaignName, autoDamage, availableSuperiorityManeuvers, availableMissManeuvers }) {
    return {
        type: 'd20',
        rollType,
        name,
        rolls: ctx.luckyRerolled ? [ctx.luckyRerollValue] : [ctx.r1, ctx.r2],
        bonus: ctx.effectiveBonus,
        bonusDetail: ctx.finalBonusDetail,
        baneRoll: ctx.baneAttackRoll,
        baneDisplayLabel: ctx.baneDisplayLabel,
        subtractDieRoll: ctx.subtractDieRoll,
        subtractDieDisplayLabel: ctx.subtractDieDisplayLabel,
        subtractDie: ctx.subtractDie,
        blessRoll: ctx.blessAttackRoll,
        targetName,
        targetAc,
        effectiveAc: ctx.effectiveAc,
        shieldAcBonus: ctx._shieldAcBonus || 0,
        shieldOfFaithAcBonus: ctx._shieldOfFaithAcBonus || 0,
        wardingBondAcBonus: ctx._wardingBondAcBonus || 0,
        slowAcPenalty: ctx._slowAcPenalty || 0,
        hit: ctx.hit,
        isAutoMiss: ctx.isAutoMiss,
        rangeReason: context?.rangeReason,
        resistanceNotice: context?.resistanceNotice,
        hunterLoreNotice: context?.hunterLoreNotice,
        coverLevel: context?.coverLevel,
        coverAcBonus: context?.coverAcBonus,
        coverReason: context?.coverReason,
        forcedMode: ctx.forcedMode,
        advantageReason: context?.advantageReason,
        ...disadvantageReasonsField(context),
        isAutoCrit: context?.isAutoCrit,
        isCrit: ctx.isCrit,
        isNatural20: ctx.effectiveD20Roll === 20,
        isNatural1: ctx.effectiveD20Roll === 1,
        autoDamage,
        ...buildAttackFeatureFlags({ ctx, context, characterName, campaignName }),
        cosmicOmenAppliedBonus: ctx.cosmicOmenAppliedBonus,
        cosmicOmenDetail: ctx.cosmicOmenDetail,
        pendingSkillCheckAppliedBonus: ctx.pendingSkillCheckAppliedBonus,
        pendingSkillCheckDetail: ctx.pendingSkillCheckDetail,
        luckyRerolled: ctx.luckyRerolled,
        luckyRerollValue: ctx.luckyRerollValue,
        unerringStrikeApplied: ctx.unerringStrikeApplied,
        homingStrikesUsed: ctx.homingStrikesUsed === true,
        homingStrikesBonus: ctx.homingStrikesBonus || 0,
        characterName,
        campaignName,
        availableSuperiorityManeuvers,
        ...missManeuverField(availableMissManeuvers),
        ...extraAttackSwingField(context),
    };
}

function storeCheckResults({ characterName, campaignName, ctx, context, name, rollType, bonus, targetName, combatSummary }) {
    const effectiveD20 = (context?.d20Floor10 && ctx.r1 <= 9) ? 10 : ctx.r1;
    const reliableD20 = context?.reliableTalent && effectiveD20 <= 9 ? 10 : effectiveD20;
    setRuntimeValue(characterName, 'lastAbilityCheck', {
        d20: reliableD20,
        bonus,
        checkName: name,
        targetName,
        timestamp: Date.now(),
    }, campaignName);

    if (combatSummary) {
        setRuntimeValue('campaign', 'lastAttack', {
            attackerName: characterName,
            targetName,
            d20: reliableD20,
            d20Rolls: [ctx.r1, ctx.r2],
            bonus,
            total: reliableD20 + bonus,
            checkName: name,
            rollType,
            timestamp: Date.now(),
        }, campaignName);
    }

    setRuntimeValue(characterName, '_lastRollContext', {
        type: 'check',
        checkName: name,
        oldTotal: reliableD20 + bonus,
        timestamp: Date.now(),
    }, campaignName);
}

// Restore Balance (CLA-295): an armed holder within 60 ft who can see the
// roller cancels this roll's Advantage/Disadvantage to a normal d20.
async function maybeCancelForcedMode({ ctx, rollType, characterName, campaignName, combatSummary, name }) {
    if (!(ctx.forcedMode === 'advantage' || ctx.forcedMode === 'disadvantage')) return;
    const rollerName = rollType === 'attack' ? (ctx.attackerName || characterName) : characterName;
    const cancelledBy = await consumeArmedRestoreBalance(campaignName, combatSummary, rollerName, name, rollType);
    if (cancelledBy) {
        ctx.forcedMode = 'normal';
        // CLA-134: a cancelled roll must not be re-advantaged by the roll-time
        // Feats of Chaos fold (computeD20Roll honors this marker, latch stays armed).
        ctx._restoreBalanceCancelled = true;
    }
}

// Bi die size for bardic inspiration defense (attack-only)
function resolveBiDieSize(rollType, target, campaignName, characters) {
    if (!(rollType === 'attack' && target)) return null;
    return getBardicInspirationDieSize(target.name, campaignName) || getBardicInspirationDieSizeFromClass(characters.find(c => c.name === target.name)?.computedStats);
}

// Propagate context mutations back to original context object
function propagateContextMutations(ctx, context) {
    // The §8.3 stamp fold (computeTargetAc → foldStampCover) lands on the
    // roll-time ctx; the cover trio rides back so the log row and popup
    // annotate the enforcement-folded shot in the furniture lane's
    // vocabulary (raw targetAc + stated coverAcBonus).
    const contextKeys = ['notice', 'bardicInspirationDefense', 'bardicInspirationDefenseDieSize', 'bardicInspirationDefenseTargetName', 'bardicInspirationDefenseAttackRoll', 'bardicInspirationDefenseBonus', 'bardicInspirationDefenseEffectiveAc', 'bardicInspirationDefenseUses', 'forcedMode', 'coverAcBonus', 'coverLevel', 'coverReason'];
    for (const key of contextKeys) {
        if (ctx[key] !== undefined) {
            context[key] = ctx[key];
        }
    }
    if (ctx._duelPopup) {
        context._duelPopup = ctx._duelPopup;
    }
}

function resolvePopupTargetName(rollType, target, context) {
    return (rollType === 'attack' || rollType === 'save') ? (target?.name || context?.targetName) : undefined;
}

function warnIfSaveMissingAttacker({ rollType, context, characterName, targetName, name }) {
    if (rollType === 'save' && !context?.attackerName && context?.saveDc) {
        console.error('[useLoggedDiceRollAttack] Save roll missing context.attackerName:', { characterName, targetName, name, context });
    }
}

// Player saves are resolved via the save-prompt seam — popup is set by the
// save-result handler instead.
function shouldSkipSavePopup(rollType, target, context) {
    return rollType === 'save' && target?.type === 'player' && context?.saveDc != null;
}

// Roll-type tail processing (check/skill storage, save resolution, initiative).
async function processRollTypeTail({ rollType, target, targetName, combatSummary, characterName, campaignName, ctx, bonus, logEntry, setPopupHtml, availableSuperiorityManeuvers }) {
    if (rollType === 'check' || rollType === 'skill') {
        storeCheckResults({ characterName, campaignName, ctx, context: ctx, name: ctx.name, rollType, bonus, targetName, combatSummary });
    }

    if (rollType === 'save') {
        await processSaveRoll({ rollType, target, characterName, campaignName, context: ctx, bonus, r1: ctx.r1, r2: ctx.r2, logEntry, setPopupHtml });
    }

    if (rollType === 'initiative') {
        await processInitiativeRoll({ characterName, campaignName, context: ctx, bonus, effectiveD20Roll: ctx.effectiveD20Roll, r1: ctx.r1, r2: ctx.r2, setPopupHtml, availableSuperiorityManeuvers, cosmicOmenAppliedBonus: ctx.cosmicOmenAppliedBonus, cosmicOmenDetail: ctx.cosmicOmenDetail, characters: ctx._characters });
    }
}

export function createLogAndShow(deps) {
    const { characterName, campaignName, characters, setPopupHtml, logEntry, autoDamageSourceRef } = deps;

    return async function logAndShow(name, bonus, rollType, context) {
        context = context || {};
        const ctx = { ...context, name, rollType };

        // Load combat summary early (needed for the no-target attack refusal
        // gate, maneuver loading, target resolution)
        const combatSummary = await loadCombatSummary(campaignName);

        if (rollType === 'attack') {
            const attackerName = ctx.attackerName || characterName;
            const blocked = await runAttackPrePhase({ attackerName, name, targetName: ctx.targetName, combatSummary, campaignName, setPopupHtml, logEntry });
            if (blocked) return;
        }

        // Resolve target (needed for compelled duel forcedMode before d20 resolution)
        const { target, availableSuperiorityManeuvers } = await resolveTarget({ characterName, campaignName, context: ctx, combatSummary, characters });
        ctx._target = target;

        // Show compelled duel popup if target resolution set one
        if (ctx._duelPopup) {
            setPopupHtml(ctx._duelPopup);
        }

        await maybeCancelForcedMode({ ctx, rollType, characterName, campaignName, combatSummary, name });

        // Compute d20 roll with all modifiers
        const d20Result = computeD20Roll({ characterName, campaignName, name, rollType, context: ctx, bonus, isResilientSphereActive });
        Object.assign(ctx, d20Result);
        ctx.effectiveD20 = d20Result.effectiveD20;

        // Pre-load maneuver cache for skill check / initiative superiority buttons
        if (rollType === 'check' || rollType === 'skill' || rollType === 'initiative') {
            await getManeuversForRules('2024');
        }

        // AC computation (attack-only)
        const targetAc = computeTargetAc(ctx, target, characters, campaignName);

        const acTargetName = target?.name;
        ctx._shieldAcBonus = getShieldAcBonus(acTargetName, campaignName);
        ctx._shieldOfFaithAcBonus = getShieldOfFaithAcBonus(acTargetName, campaignName);
        ctx._wardingBondAcBonus = getWardingBondAcBonus(acTargetName, campaignName);
        ctx._slowAcPenalty = getSlowAcPenalty(acTargetName, campaignName);
        ctx._parryAcBonus = getParryAcBonus(acTargetName, campaignName);
        // MA-1463: Shield Guardian Protection +5 AC riding the defender's
        // ONE-SHOT activeBuffs stamp (MA-1170 shield fold channel).
        ctx._guardianProtectionAcBonus = getGuardianProtectionAcBonus(acTargetName, campaignName);
        // MN-002: fold the defender's Bait and Switch AC buff for ANY attacker.
        foldBaitAndSwitchAc(ctx, acTargetName, campaignName);
        // MN-002 family: fold the defender's Defensive Duelist reaction AC for
        // ANY attacker — the monster lane never supplies defensiveDuelistBonus.
        foldDefensiveDuelistAc(ctx, acTargetName, campaignName);

        // Bi die size for bardic inspiration defense (attack-only)
        ctx._biDieSize = resolveBiDieSize(rollType, target, campaignName, characters);

        // _characters for save processing
        ctx._characters = characters;

        // Save saveDc/saveType for save processing
        ctx._saveDc = context?.saveDc;
        ctx._saveType = context?.saveType;

        // Resolve hit (unbreakable majesty, bardic inspiration, veer, soul blades, crit, death strike) — attack-only
        let resolveResult = { hit: undefined, isAutoMiss: false, isCrit: false, unerringStrikeApplied: false, homingStrikesUsed: false, homingStrikesBonus: 0, targetAc, effectiveAc: undefined, effectiveD20Roll: ctx.effectiveD20Roll };
        if (rollType === 'attack') {
            ctx.bonus = bonus;
            resolveResult = await resolveHit({ characterName, campaignName, context: ctx, bonus, effectiveD20Roll: ctx.effectiveD20Roll, target, combatSummary, characters, logEntry });
            Object.assign(ctx, resolveResult);
        }

        // Propagate context mutations back to original context object
        propagateContextMutations(ctx, context);

        // Log Lucky reroll to campaign log
        logLuckyReroll(characterName, campaignName, name, rollType, ctx);

        // Log Indomitable Might to campaign log
        logIndomitableMight({ characterName, campaignName, name, rollType, bonus, context, ctx });

        logEntry(buildRollLogEntry({ characterName, rollType, name, ctx, context, target, targetAc }));

        const targetName = resolvePopupTargetName(rollType, target, context);

        warnIfSaveMissingAttacker({ rollType, context, characterName, targetName, name });

        // PP103: the miss-popup maneuver offer — computed after hit resolution
        // (the offer gates on the resolved miss face). Null on every non-miss
        // face: the popup stays byte-identical.
        const availableMissManeuvers = await computeAvailableMissManeuvers({ rollType, ctx, context, characterName, campaignName, characters });

        const autoDamage = buildAutoDamage({ context, name, characterName, ctx, autoDamageSourceRef, targetName });

        const shouldSkipPopup = shouldSkipSavePopup(rollType, target, context);
        if (!shouldSkipPopup) {
            setPopupHtml(buildPopupData({ ctx, context, name, rollType, targetAc, targetName, characterName, campaignName, autoDamage, availableSuperiorityManeuvers, availableMissManeuvers }));

            const luckyActive = getRuntimeValue(characterName, 'luckyAdvantageActive');
            if (luckyActive) {
                await setRuntimeValue(characterName, 'luckyAdvantageActive', null, campaignName);
            }
        }

        // Process attack post-results (lastAttack storage, graze, potent cantrip, vex clearing)
        await processAttackAfterResult({ hit: ctx.hit, targetName, characterName, campaignName, context: ctx, combatSummary, characters, logEntry, setPopupHtml, state: ctx });

        // Potent cantrip half-damage on miss
        await processPotentCantrip({ hit: ctx.hit, isAutoMiss: ctx.isAutoMiss, targetName, characterName, campaignName, context: ctx, characters, logEntry, setPopupHtml });

        await processRollTypeTail({ rollType, target, targetName, combatSummary, characterName, campaignName, ctx, bonus, logEntry, setPopupHtml, availableSuperiorityManeuvers });

        // CLA-134: Feats of Chaos consume moved to the computeD20Roll roll seam
        // (single owner: globalFeats.consumeFeatsOfChaos, folded as advantage).
    };
}
