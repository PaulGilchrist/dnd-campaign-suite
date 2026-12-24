import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../runtime/useRuntimeState.js';
import { rollExpression } from '../../services/dice/diceRoller.js';
import { loadCombatSummary, getCurrentCombatRound } from '../../services/encounters/combatData.js';
import { hasIgnoreResistance } from '../../services/combat/automation/automationService.js';
import { applyDamageToTarget } from '../../services/rules/combat/applyDamage.js';
import { hasPotentCantrip, applyMinDamageAdjustment } from './loggedDiceRollUtils.js';
import { getEmpoweredEvocationFeatures, getEmpoweredEvocationIntModifier } from '../../services/rules/spells/postCastRiderService.js';
import { addEntry } from '../../services/ui/logService.js';
import { getKnownManeuvers } from './battleMaster.js';
import { writeTargetEffectsBucket } from '../../services/combat/conditions/targetEffectsBucket.js'

export async function processAttackAfterResult({ hit, targetName, characterName, campaignName, context, combatSummary, characters, logEntry, setPopupHtml, state }) {
    if (context?.rollType !== 'attack') return;
    const { effectiveD20, r1, r2, bonus, effectiveD20Roll, isCrit, targetAc, effectiveAc, homingStrikesUsed, homingStrikesBonus, homingStrikesAttempted, hit: finalHit, isAutoMiss: finalAutoMiss } = state;

    storeLastAttackRoll({ characterName, campaignName, context, effectiveD20, bonus, targetName, targetAc, effectiveAc, finalHit, isCrit, homingStrikesUsed, homingStrikesBonus });

    if (combatSummary && targetName) {
        storeCampaignLastAttack({ characterName, campaignName, context, targetName, effectiveD20, effectiveD20Roll, r1, r2, finalHit, finalAutoMiss, isCrit, targetAc, effectiveAc, homingStrikesUsed, homingStrikesBonus, homingStrikesAttempted });
    }

    // MN-017: a Riposte attack that misses must not leave a stale Superiority
    // Die armed — the damage pipeline (pendingRiposteDieValue consumer) only
    // runs on hits, so clear the armed die here and log the spent reaction.
    clearRiposteDieOnMiss({ finalHit, characterName, targetName, campaignName });

    storeRollContextAndSuperiorityPrompt({ characterName, campaignName, context, targetName, effectiveD20, bonus, hit, finalHit, isCrit });

    // CLA-230: one-shot "next attack roll" advantage is consumed by the ONE
    // attack that rolls (Moonlight Step / Shadow Step / Steady Aim / Blink).
    // Strip the attacker's non-vex next_attack_advantage te once the roll
    // resolves — hit OR miss both consume it; an auto-miss rolls no d20, so
    // the advantage survives. Runs BEFORE the miss-effects block below so te
    // granted by this same miss (Vex-style triggers) is not self-consumed.
    consumeOneShotAdvantage({ characterName, campaignName, finalAutoMiss });

    // MA-0341: Bandit Captain Parry's +2 AC defends exactly ONE attack — the
    // activeBuffs stamp is consumed once the next attack against the parrying
    // defender resolves (hit or miss), mirroring the CLA-320 one-shot consume.
    consumeParryAcBonus({ targetName, characterName, campaignName });

    // MA-1170: Mind Flayer Arcanist Shield's +5 AC defends the triggering
    // attack — the ONE-SHOT monster reaction stamp is consumed once the next
    // attack against the defended monster resolves (hit or miss), parry
    // consume lineage (MA-0341). oneShot:true guards the PC Shield-spell
    // buff (shieldHandler), which must survive until its own turn-start expiry.
    consumeShieldAcBonus({ targetName, characterName, campaignName });

    // MA-1463: Shield Guardian Protection's +5 AC defends the wearer vs the
    // triggering attack — the ONE-SHOT monster reaction stamp is consumed once
    // the next attack against the protected wearer resolves (hit or miss),
    // MA-1170 shield consume lineage. If it survives every attack it still
    // expires on the guardian's next turn-start anchor clock
    // (remove_active_buff 'Guardian Protection', expirationQueue §38).
    consumeGuardianProtectionAcBonus({ targetName, characterName, campaignName });

    // S252 F1: the declared-maneuver die lapses on a non-hit (miss hygiene —
    // the declared die rides ONLY the attack that consumed the declaration).
    clearDeclaredManeuverDieOnMiss({ characterName, campaignName, finalHit, targetName });

    // Miss effects (vex, etc.)
    grantMissAdvantageEffects({ finalHit, finalAutoMiss, targetName, context, characterName, campaignName });

    // Graze damage
    if (context?.grazeDamage && targetName && !finalHit && !finalAutoMiss) {
        await processGrazeDamage({ context, targetName, characterName, campaignName, characters, logEntry, setPopupHtml });
    }

    // Vex/distracting strike/sap clearing on hit — each reads original effects and writes independently (matches original behavior)
    clearHitConsumedEffects({ targetName, characterName, finalHit, campaignName });

    // Sap / Hand of Harm clearing: disadvantage_next_attack is consumed by the
    // attacker's next attack roll regardless of hit or miss — re-read the freshest
    // value so it composes with the hit-only clears above
    clearSapDisadvantage({ targetName, characterName, campaignName });
}

function storeLastAttackRoll({ characterName, campaignName, context, effectiveD20, bonus, targetName, targetAc, effectiveAc, finalHit, isCrit, homingStrikesUsed, homingStrikesBonus }) {
    const { name, attackName, autoDamageName, attackerName, coverAcBonus } = context || {};
    setRuntimeValue(characterName, 'lastAttackRoll', {
        attackName: attackName || autoDamageName || name,
        attackerName: attackerName || characterName,
        d20: effectiveD20,
        bonus: homingStrikesUsed ? (bonus + homingStrikesBonus) : bonus,
        targetName,
        targetAc,
        hit: finalHit,
        isCrit,
        effectiveAc,
        coverAcBonus: coverAcBonus || 0,
        homingStrikesBonus: homingStrikesUsed ? homingStrikesBonus : undefined,
        timestamp: Date.now(),
    }, campaignName);
}

// [recordKey, contextKey, fallback] — fields stamped from context with defaults,
// in the exact original object key order.
const LAST_ATTACK_CONTEXT_DEFAULTS = [
    ['damageType', 'damageType', null],
    ['damageFormula', 'autoDamageFormula', null],
    ['damageName', 'autoDamageName', null],
    ['damageSchool', 'autoDamageSchool', null],
    ['saveDc', 'saveDc', null],
    ['saveType', 'saveType', null],
    ['dcSuccess', 'dcSuccess', null],
    ['metamagicTwinTarget', 'metamagicTwinTarget', null],
    ['metamagicHeighten', 'metamagicHeighten', null],
    ['isCantrip', 'isCantrip', null],
    ['overchannelActive', 'overchannelActive', null],
    ['overchannelUseCount', 'overchannelUseCount', null],
    ['overchannelSpellLevel', 'overchannelSpellLevel', null],
    ['secondaryFormula', 'autoDamageSecondaryFormula', null],
    ['secondaryDamageType', 'autoDamageSecondaryDamageType', null],
    ['rangeReason', 'rangeReason', null],
    ['coverLevel', 'coverLevel', null],
    ['coverAcBonus', 'coverAcBonus', 0],
    ['coverReason', 'coverReason', null],
    ['resistanceNotice', 'resistanceNotice', null],
    ['forcedMode', 'forcedMode', null],
    ['isAutoCrit', 'isAutoCrit', false],
    ['autoReroll', 'autoReroll', null],
    ['autoRerollBonus', 'autoRerollBonus', null],
    ['defensiveDuelistBonus', 'defensiveDuelistBonus', 0],
    ['baitAndSwitchBonus', 'baitAndSwitchBonus', 0],
    ['statusEffects', 'statusEffects', null],
];

function buildDefaultedContextFields(context) {
    const fields = {};
    for (const [recordKey, contextKey, fallback] of LAST_ATTACK_CONTEXT_DEFAULTS) {
        fields[recordKey] = context?.[contextKey] || fallback;
    }
    return fields;
}

function resolveWeaponType(isMelee, damageType) {
    if (isMelee != null) return isMelee ? 'melee' : 'ranged';
    return damageType === 'ranged' ? 'ranged' : 'melee';
}

function storeCampaignLastAttack({ characterName, campaignName, context, targetName, effectiveD20, effectiveD20Roll, r1, r2, finalHit, finalAutoMiss, isCrit, targetAc, effectiveAc, homingStrikesUsed, homingStrikesBonus, homingStrikesAttempted }) {
    const { name, rollType, effectiveBonus, isMelee, damageType, isUnarmedStrike, affectedTargets, isPsychicBlade } = context || {};
    setRuntimeValue('campaign', 'lastAttack', {
        attackerName: characterName,
        targetName,
        d20: effectiveD20,
        d20Rolls: [r1, r2],
        bonus: effectiveBonus,
        total: effectiveD20 + effectiveBonus,
        targetAc,
        effectiveAc,
        hit: finalHit,
        isCrit,
        weaponType: resolveWeaponType(isMelee, damageType),
        isUnarmedStrike: isUnarmedStrike || false,
        isAutoMiss: finalAutoMiss,
        isNatural20: effectiveD20Roll === 20,
        isNatural1: effectiveD20Roll === 1,
        attackName: name,
        rollType,
        ...buildDefaultedContextFields(context),
        affectedTargets: affectedTargets || [targetName],
        // CLA-320: machine-readable Homing Strikes evidence + Psychic
        // Blade trigger stamp so the manual Reactions row can enforce
        // its trigger and refuse an already-resolved miss.
        isPsychicBlade: isPsychicBlade === true,
        homingStrikesAttempted: !!homingStrikesAttempted,
        homingStrikesUsed: !!homingStrikesUsed,
        homingStrikesBonus: homingStrikesUsed ? homingStrikesBonus : null,
    }, campaignName);
}

function clearRiposteDieOnMiss({ finalHit, characterName, targetName, campaignName }) {
    if (finalHit !== false) return;
    const pendingRiposteDie = getRuntimeValue(characterName, 'pendingRiposteDieValue', campaignName);
    if (!(pendingRiposteDie != null && Number(pendingRiposteDie) > 0)) return;
    // MN-017 Defect 1 heal: an armed pending die proves a Riposte press this
    // round, so the reaction-economy latch is re-stamped in this SAME merged
    // full-store write — a stale-snapshot flush from this miss lane can no
    // longer persist a server entry that lost _Riposte_usedRound (live
    // 2026-10-09: same-round re-fire with the die spent twice).
    const usedRound = getRuntimeValue(characterName, '_Riposte_usedRound', campaignName) ?? getCurrentCombatRound(campaignName);
    const heal = { pendingRiposteDieValue: null, _Riposte_usedRound: usedRound };
    const appliedAttack = getRuntimeValue(characterName, '_Riposte_appliedAttack', campaignName);
    if (appliedAttack != null) heal._Riposte_appliedAttack = appliedAttack;
    setRuntimeBatch(characterName, heal, campaignName);
    addEntry(campaignName, {
        type: 'ability_use',
        characterName,
        abilityName: 'Riposte',
        description: `${characterName}'s Riposte attack against ${targetName || 'unknown target'} missed — Superiority Die expended, no damage dealt.`,
        targetName: targetName || null,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[MN-017 Riposte] Error logging miss:', e); });
}

// S252 F1 — declared-maneuver die hygiene (2014 Lunging Attack declaration
// lane, maneuverDeclaration.js): "If you hit, you add the superiority die to
// the attack's damage roll" — the declared die folds ONLY on the attack that
// consumed the declaration. An attack that resolves WITHOUT a hit (miss /
// auto-miss) clears the armed declared die: the expended Superiority Die
// bought reach only, and its face never phantom-folds into a later attack.
// Mirrors clearRiposteDieOnMiss (MN-017) — the same miss-hygiene family, own
// key (the 2024 dash sticky's persist envelope is untouched — MN-010).
function clearDeclaredManeuverDieOnMiss({ characterName, campaignName, finalHit, targetName }) {
    if (finalHit) return;
    const declaredDie = getRuntimeValue(characterName, 'declaredManeuverDieValue', campaignName);
    if (!(declaredDie != null && Number(declaredDie) > 0)) return;
    setRuntimeValue(characterName, 'declaredManeuverDieValue', null, campaignName);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'declared_maneuver_die_lapsed',
        characterName,
        description: `${characterName}'s declared Lunging Attack against ${targetName || 'the target'} resolved without a hit — the expended Superiority Die bought reach only; no damage added.`,
        targetName: targetName || null,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[S252 declared-maneuver] Error logging lapse:', e); });
}

function storeRollContextAndSuperiorityPrompt({ characterName, campaignName, context, targetName, effectiveD20, bonus, hit, finalHit, isCrit }) {
    const { name, autoDamageFormula, damageType, saveDc, saveType, isUnarmedStrike } = context || {};
    setRuntimeValue(characterName, '_lastRollContext', {
        type: 'attack',
        attackName: name,
        damageFormula: autoDamageFormula || null,
        damageType: damageType || null,
        targetName,
        oldTotal: effectiveD20 + bonus,
        oldHit: hit,
        timestamp: Date.now(),
    }, campaignName);

    // HL 2026-11-17: Combat Superiority is a fighter class feature, so the
    // prompt stamps only its HOLDERS. The gate REUSES the established holder
    // check — getKnownManeuvers (battleMaster.js) reads the
    // BattleMasterManeuvers_selection runtime key, the same predicate
    // targetResolution.js consults at this roll seam, and the one the pending-
    // prompt CONSUMERS (combatSuperiorityQueries.js handleAttackRiderPrompt/
    // handleSkillCheckPrompt) enforce before adjudicating: with zero known
    // maneuvers they null the stamp, so the once-unconditional write was dead
    // residue in every non-holder bucket (observed live in the GM's `Goblin`
    // bucket after a staged-HIT Done commit). Both rulesets share this one
    // write site (sole caller processAttackAfterResult), so this is the ONE
    // canonical gate. _lastRollContext above stays ungated by design — it is
    // the generic roll record every attacker lane writes.
    if (getKnownManeuvers(characterName, campaignName).length === 0) return;

    setRuntimeValue(characterName, 'pendingCombatSuperiorityPrompt', {
        rollType: 'attack',
        attackContext: {
            hit: finalHit,
            isCrit: isCrit,
            weaponType: damageType === 'ranged' ? 'ranged' : 'melee',
            isUnarmedStrike: isUnarmedStrike || false,
            targetName: targetName,
            // ?? not ||: an authored numeric saveDc: 0 must ride through the
            // attackContext WRITE — the #629 consumer leg (combatSuperiorityQueries.js
            // handleAttackRiderPrompt, ?? character spec) is behavior-inert against a
            // writer that collapses 0 at write time (#495 idiom; the attack.js site-8
            // sibling). null stays the honest 'no save authored' value the consumer
            // resolves from the character's own spec.
            saveDc: saveDc ?? null,
            saveType: saveType || null,
            timestamp: Date.now(),
        },
        timestamp: Date.now(),
    }, campaignName);
}

function consumeParryAcBonus({ targetName, characterName, campaignName }) {
    if (!targetName) return;
    const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(buffs) || !buffs.some(b => b && b.effect === 'parry')) return;
    setRuntimeValue(targetName, 'activeBuffs', buffs.filter(b => !(b && b.effect === 'parry')), campaignName);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'parry_consumed',
        characterName: targetName,
        description: `${targetName}'s Parry +2 AC was consumed by ${characterName}'s resolved attack — AC returns to base for further attacks.`,
        targetName: targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[MA-0341 Parry] Error logging consume:', e); });
}

// MA-1170: consume the monster reaction Shield stamp (oneShot:true) after the
// next resolved attack against the defended target — mirrors consumeParryAcBonus
// (MA-0341). PC Shield-spell buffs (no oneShot flag, shieldHandler.js) are
// NEVER stripped here; they expire on their own turn-start clock.
function consumeShieldAcBonus({ targetName, characterName, campaignName }) {
    if (!targetName) return;
    const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(buffs) || !buffs.some(b => b && b.effect === 'shield' && b.oneShot === true)) return;
    const armed = buffs.filter(b => b && b.effect === 'shield' && b.oneShot === true);
    const bonus = Number(armed[0].acBonus) || 5;
    setRuntimeValue(targetName, 'activeBuffs', buffs.filter(b => !(b && b.effect === 'shield' && b.oneShot === true)), campaignName);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'shield_consumed',
        characterName: targetName,
        description: `${targetName}'s Shield +${bonus} AC was consumed by ${characterName}'s resolved attack — AC returns to base for further attacks.`,
        targetName: targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[MA-1170 Shield] Error logging consume:', e); });
}

// MA-1463: consume the Shield Guardian Protection stamp (oneShot:true,
// effect 'guardian_protection') on the protected WEARER after the next
// resolved attack against them — consumeShieldAcBonus lineage. Only the
// guardian reaction resolver stamps this effect key, so nothing else can be
// stripped here; the grantedBy name keeps the log honest.
function consumeGuardianProtectionAcBonus({ targetName, characterName, campaignName }) {
    if (!targetName) return;
    const buffs = getRuntimeValue(targetName, 'activeBuffs', campaignName) || [];
    if (!Array.isArray(buffs) || !buffs.some(b => b && b.effect === 'guardian_protection' && b.oneShot === true)) return;
    const armed = buffs.filter(b => b && b.effect === 'guardian_protection' && b.oneShot === true);
    const bonus = Number(armed[0].acBonus) || 5;
    const grantedBy = armed[0].grantedBy || 'Shield Guardian';
    setRuntimeValue(targetName, 'activeBuffs', buffs.filter(b => !(b && b.effect === 'guardian_protection' && b.oneShot === true)), campaignName);
    addEntry(campaignName, {
        type: 'automation',
        automationType: 'guardian_protection_consumed',
        characterName: targetName,
        sourceName: grantedBy,
        description: `${targetName}'s ${grantedBy} Protection +${bonus} AC was consumed by ${characterName}'s resolved attack — AC returns to base until the guardian Protects again.`,
        targetName: targetName,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[MA-1463 Guardian Protection] Error logging consume:', e); });
}

function consumeOneShotAdvantage({ characterName, campaignName, finalAutoMiss }) {
    if (finalAutoMiss) return;
    const attackerEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const oneShotAdvantage = attackerEffects.filter(
        te => te.effect === 'next_attack_advantage' && te.target === characterName && !te.vexTarget
    );
    if (oneShotAdvantage.length === 0) return;
    const clearedEffects = attackerEffects.filter(
        te => !(te.effect === 'next_attack_advantage' && te.target === characterName && !te.vexTarget)
    );
    writeTargetEffectsBucket(clearedEffects, campaignName);
}

function grantMissAdvantageEffects({ finalHit, finalAutoMiss, targetName, context, characterName, campaignName }) {
    if (finalHit || finalAutoMiss || !targetName) return;
    const passives = context?.playerStats?.automation?.passives;
    if (!passives) return;
    const missEffects = passives.filter(
        p => p.type === 'auto_effect' && p.trigger === 'miss' && p.effect === 'next_attack_advantage'
    );
    if (missEffects.length === 0) return;
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    for (const effect of missEffects) {
        const newEffect = {
            target: characterName,
            source: effect.name,
            effect: 'next_attack_advantage',
            vexTarget: targetName,
            duration: effect.duration || 'until_start_of_next_turn',
        };
        storedEffects.push(newEffect);
    }
    writeTargetEffectsBucket(storedEffects, campaignName);
    for (const effect of missEffects) {
        addEntry(campaignName, {
            type: 'ability_use',
            characterName: characterName,
            abilityName: effect.name,
            description: `${characterName}'s ${effect.name} grants advantage on the next attack roll against ${targetName}`,
            targetName: targetName,
        }).catch((e) => { console.error("[attackPostProcessing:log-error]", e); });
    }
}

// Vex + distracting strike clearing — both read the same original snapshot and
// write independently (matches original behavior).
function clearHitConsumedEffects({ targetName, characterName, finalHit, campaignName }) {
    if (!targetName || !finalHit) return;
    const allEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    // Vex clearing
    const vexEffects = allEffects.filter(te => te.effect === 'next_attack_advantage' && te.target === characterName && te.vexTarget === targetName);
    if (vexEffects.length > 0) {
        const clearedEffects = allEffects.filter(te => !(te.effect === 'next_attack_advantage' && te.target === characterName && te.vexTarget === targetName));
        writeTargetEffectsBucket(clearedEffects, campaignName);
    }
    // Distracting strike clearing
    const distractingEffects = allEffects.filter(te => te.effect === 'distracting_strike_advantage' && te.target === targetName && te.source !== characterName);
    if (distractingEffects.length > 0) {
        const clearedEffects = allEffects.filter(te => !(te.effect === 'distracting_strike_advantage' && te.target === targetName && te.source !== characterName));
        writeTargetEffectsBucket(clearedEffects, campaignName);
    }
}

function clearSapDisadvantage({ targetName, characterName, campaignName }) {
    if (!targetName) return;
    const freshestEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const sapEffects = freshestEffects.filter(te => te.effect === 'disadvantage_next_attack' && te.target === characterName);
    if (sapEffects.length === 0) return;
    const clearedEffects = freshestEffects.filter(te => !(te.effect === 'disadvantage_next_attack' && te.target === characterName));
    writeTargetEffectsBucket(clearedEffects, campaignName);
}

function resolveGrazeTargetMaxHp(context, targetName) {
    return context._target?.type === 'player'
        ? (getRuntimeValue(targetName, 'hitPoints') ?? 0)
        : context._target?.maxHp ?? 0;
}

function buildGrazePopupData({ context, targetName, grazeFormula, grazeDamageAmount, grazeDamageType, applyResult, grazeTargetMaxHp }) {
    return {
        type: 'graze-damage',
        name: `${context.name} (Graze)`,
        formula: grazeFormula,
        rolls: [grazeDamageAmount],
        bonus: 0,
        modifier: 0,
        damageType: grazeDamageType,
        targetName: targetName,
        total: grazeDamageAmount,
        targetCurrentHp: applyResult?.newHp,
        targetOldHp: applyResult?.oldHp,
        targetMaxHp: grazeTargetMaxHp,
        damageApplied: true,
        finalDamage: applyResult?.finalDamage,
        damageReduced: applyResult?.damageReduced,
    };
}

async function processGrazeDamage({ context, targetName, characterName, campaignName, characters, logEntry, setPopupHtml }) {
    const grazeAbilityMod = context?.grazeAbilityMod || 0;
    const grazeDamageAmount = Math.max(0, grazeAbilityMod);
    if (grazeDamageAmount <= 0) return;

    const grazeDamageType = context?.damageType || 'Slashing';
    const grazeFormula = `${grazeDamageAmount} [Graze]`;
    const combatSummary2 = await loadCombatSummary(campaignName);
    const playerStats = context?.playerStats;
    const ignoreResistance = playerStats ? hasIgnoreResistance(playerStats, grazeDamageType) : false;
    const applyResult = await applyDamageToTarget(combatSummary2, targetName, grazeDamageAmount, [grazeDamageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: characterName });
    const grazeTargetMaxHp = resolveGrazeTargetMaxHp(context, targetName);
    logEntry({
        type: 'roll',
        characterName,
        rollType: 'graze-damage',
        name: context.name,
        formula: grazeFormula,
        rolls: [grazeDamageAmount],
        total: grazeDamageAmount,
        modifier: 0,
        damageType: grazeDamageType,
        targetName: targetName,
        finalDamage: applyResult?.finalDamage,
        note: 'Graze: ability modifier damage on miss',
    });
    addEntry(campaignName, {
        type: 'ability_use',
        characterName: characterName,
        abilityName: 'Graze',
        description: `${characterName} used Graze on ${context.name} against ${targetName}`,
        targetName: targetName,
    }).catch((e) => { console.error("[attackPostProcessing:log-error]", e); });
    setPopupHtml(buildGrazePopupData({ context, targetName, grazeFormula, grazeDamageAmount, grazeDamageType, applyResult, grazeTargetMaxHp }));
}

export async function processPotentCantrip({ hit, isAutoMiss, targetName, characterName, campaignName, context, characters, logEntry, setPopupHtml }) {
    const potentPlayerStats = context?.playerStats;
    const hasPotentCantripFlag = hasPotentCantrip(potentPlayerStats);
    if (!hasPotentCantripFlag) return;
    // fixpass#1114 (S9 F1) — BOOK EDITION gate: the attack-roll-miss half is a
    // 2024 ADDITION. 2014 PHB Evoker lv6 grants the SAVE-success half ONLY
    // ("When a creature succeeds on a saving throw against your cantrip, the
    // creature takes half the cantrip's damage (if any) but suffers no
    // additional effect from the cantrip" — classes.json Evoker lv6 row); 2024
    // PHB Evoker lv3 ADDS the miss trigger ("When you cast a cantrip at a
    // creature and you miss with the attack roll or the target succeeds on a
    // saving throw against the cantrip..." — PHB 2024 p.174 / SRD 5.2.1,
    // web-verified 2026-12-22; matches the 2024 classes.json row). The sibling
    // SAVE lane (handleNpcSaveDamage.js applyPotentCantripHalfDamage) stays
    // EDITION-BLIND because BOTH editions grant the save half; the sibling miss
    // seam (handleAutoMiss.js) gates identically. Strict '2024' equality — no
    // fabricated default (classFeatures.js:18 precedent): playerStats.rules is
    // always stamped in production (rules.js applyRulesType), and a
    // missing/corrupt field DECLINES the non-book benefit instead of inventing
    // an edition (no-fallback law — the 2014 direction is the book-true one).
    if (potentPlayerStats.rules !== '2024') return;
    // fixpass#1033 (ledger #8) — BOOK scope gate: Potent Cantrip is CANTRIPS-ONLY
    // in both editions (2024 PHB Evoker lv3: "When you cast a cantrip at a creature
    // and you miss with the attack roll or the target succeeds on a saving throw
    // against the cantrip, the target takes half the cantrip's damage (if any) but
    // suffers no additional effect from the cantrip"; 2014 PHB Evoker lv6: "When a
    // creature succeeds on a saving throw against your cantrip..."). The sibling
    // lanes already gate the same way — handleAutoMiss.js:104 (hasPotentFlag &&
    // isCantripFlag) and handleNpcSaveDamage.js applyPotentCantripHalfDamage:553 —
    // this miss lane was the lone ungated seam, so a holder's leveled-spell or
    // weapon miss took the half. The cast lane stamps the flag (noSavePath.js:69 /
    // savePath.js:236: spell.baseLevel === 0 || spell.level === 0); weapons carry
    // no stamp → gate closed (honest refusal — no fabricated half).
    if (!context?.isCantrip) return;
    if (!context?.autoDamageFormula) return;
    if (hit) return;

    const potentFormula = context.autoDamageFormula;
    const storedDamageResult = context?.autoDamageRollResult;

    if (!isAutoMiss) {
        await processPotentCantripMissDamage({ potentFormula, storedDamageResult, targetName, characterName, campaignName, context, characters, logEntry, setPopupHtml, missType: 'miss' });
    } else if (context?.saveDc) {
        await processPotentCantripMissDamage({ potentFormula, storedDamageResult, targetName, characterName, campaignName, context, characters, logEntry, setPopupHtml, missType: 'autoMiss' });
    }
}

// CLA-120: potentFormula rides the pre-baked autoDamageFormula, which cast-resolution
// may already have folded with the INT term; append only when absent (CLA-279 shape).
// fix#1468(a) signed-fold law (#67/#68 census follow-on, 2026-12-14): the gate is
// `!== 0`, NEVER `> 0` (canonical sibling useAttackDamageResolution.js:147) — a
// negative-INT Evoker's miss-half folds ' - N'; the old clamp silently buffed
// weak-caster damage. The ' - N' rendering is load-bearing: diceRoller.js:87 parses
// [+-]\d+ modifier segments only ('+-N' never rolls — #67 SaveAttackAoeModal lesson).
// NO passives guard here (deliberate — #68 census adjudication): the sole path into
// this helper runs behind processPotentCantrip's hasPotentCantrip gate (:433), which
// requires automation.passives to be a non-null array containing the potent_cantrip
// row — the selector's throw branch (postCastRiderService.js:243-246) is unreachable
// from this lane, so a guard would be dead code.
function buildPotentMissFormula(potentFormula, potentPlayerStats, context) {
    const hasEmpoweredEvoc = getEmpoweredEvocationFeatures(potentPlayerStats).length > 0;
    const empEvocIntMod = hasEmpoweredEvoc ? getEmpoweredEvocationIntModifier(potentPlayerStats) : 0;
    const spellSchool = (context?.autoDamageSchool || '').toLowerCase();
    const isEvocation = spellSchool === 'evocation';
    const shouldApplyEmpoweredEvoc = hasEmpoweredEvoc && isEvocation && empEvocIntMod !== 0 && !potentFormula.includes('[Empowered Evocation]');
    return shouldApplyEmpoweredEvoc ? `${potentFormula} ${empEvocIntMod > 0 ? '+' : '-'} ${Math.abs(empEvocIntMod)} [Empowered Evocation]` : potentFormula;
}

// Returns { aborted } when a fresh roll fails — preserves the original
// early-return before any logging/damage application.
function resolvePotentMissTotal(storedDamageResult, missType, finalFormula, context) {
    if (storedDamageResult && missType === 'miss') {
        return { damageResult: undefined, adjustedTotal: applyMinDamageAdjustment(storedDamageResult.total, storedDamageResult.rolls, context?.playerStats, context?.damageType) };
    }
    const damageResult = rollExpression(finalFormula);
    if (!damageResult) return { aborted: true };
    return { damageResult, adjustedTotal: applyMinDamageAdjustment(damageResult.total, damageResult.rolls, context?.playerStats, context?.damageType) };
}

function resolvePotentRolls(damageResult, storedDamageResult) {
    return damageResult?.rolls || storedDamageResult?.rolls || [];
}

function resolvePotentModifier(damageResult, storedDamageResult) {
    return damageResult?.modifier ?? storedDamageResult?.modifier ?? 0;
}

function buildPotentMissLogData({ characterName, context, targetName, finalFormula, damageResult, storedDamageResult, halfDamage }) {
    return {
        type: 'roll',
        characterName,
        rollType: 'cantrip-miss-half-damage',
        name: context.name,
        formula: finalFormula,
        rolls: resolvePotentRolls(damageResult, storedDamageResult),
        total: halfDamage,
        modifier: resolvePotentModifier(damageResult, storedDamageResult),
        damageType: context?.damageType,
        targetName: targetName,
        isPotentCantrip: true,
    };
}

function buildPotentMissPopupData({ context, targetName, finalFormula, damageResult, storedDamageResult, applyResult, missTargetMaxHp }) {
    const potentModifier = resolvePotentModifier(damageResult, storedDamageResult);
    return {
        type: 'save-damage',
        name: context.name,
        formula: finalFormula,
        rolls: resolvePotentRolls(damageResult, storedDamageResult),
        total: applyResult?.finalDamage,
        bonus: potentModifier,
        modifier: potentModifier,
        damageType: context?.damageType,
        targetName: targetName,
        targetCurrentHp: applyResult?.newHp,
        targetOldHp: applyResult?.oldHp,
        targetMaxHp: missTargetMaxHp,
        saveDc: context?.saveDc,
        saveType: context?.saveType,
        dcSuccess: 'half',
        finalDamage: applyResult?.finalDamage,
        damageApplied: true,
        damageReduced: applyResult?.damageReduced,
        isPotentCantrip: true,
    };
}

async function processPotentCantripMissDamage({ potentFormula, storedDamageResult, targetName, characterName, campaignName, context, characters, logEntry, setPopupHtml, missType }) {
    const potentPlayerStats = context?.playerStats;
    const finalFormula = buildPotentMissFormula(potentFormula, potentPlayerStats, context);

    const { damageResult, adjustedTotal, aborted } = resolvePotentMissTotal(storedDamageResult, missType, finalFormula, context);
    if (aborted) return;

    const halfDamage = Math.floor(adjustedTotal / 2);
    const combatSummary2 = await loadCombatSummary(campaignName);
    const ignoreResistance = (context?.playerStats && hasIgnoreResistance(context.playerStats, context?.damageType)) || false;
    const applyResult = await applyDamageToTarget(combatSummary2, targetName, halfDamage, [context?.damageType], { campaignName, characters: characters, ignoreResistance: ignoreResistance, attackerName: context.attackerName || characterName });
    const missTargetMaxHp = context._target?.type === 'player'
        ? (getRuntimeValue(targetName, 'hitPoints') ?? 0)
        : context._target?.maxHp ?? 0;

    logEntry(buildPotentMissLogData({ characterName, context, targetName, finalFormula, damageResult, storedDamageResult, halfDamage }));

    setPopupHtml(buildPotentMissPopupData({ context, targetName, finalFormula, damageResult, storedDamageResult, applyResult, missTargetMaxHp }));
}
