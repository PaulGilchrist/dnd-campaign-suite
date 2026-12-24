import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { automationInfoPopup } from '../../../shared/popupResponse.js';
import { isPolearmWeapon } from '../../common/polearmUtils.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { MELEE_REACH_FEET } from '../../../combat/baseCombatActions.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationExpressions.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js';
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';

function slug(name) {
    return String(name || 'war_priest').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'war_priest';
}

function rechargeLabel(recharge) {
    return String(recharge || 'long_rest').split(/[_\s]+/).filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || 'Long Rest';
}

// Shared string-face validator — the fleet idiom (the #1027 sibling
// concentrationBonusAttackHandler.js resolveMeleeWeapon block): the declared
// string faces (damage formula, damage type) must be present and non-blank on
// a valid row; a corrupt/absent face refuses, never fabricates a default.
function isNonEmptyString(value) {
    return typeof value === 'string' && value.trim() !== '';
}

// CLA-382: War Priest RAW is "one attack with a weapon or an Unarmed Strike".
// Own equipped melee, else a loaded ranged weapon (Loading crossbows can't be
// shot again on a Bonus Action), else the Unarmed Strike row.
function pickBonusAttackWeapon(playerStats) {
    const attacks = Array.isArray(playerStats?.attacks) ? playerStats.attacks : [];
    const isLoadedRanged = a => a.weaponType === 'ranged'
        && !(a.properties || []).some(p => /loading/i.test(String(p)));
    return attacks.find(a => a.weaponType === 'melee')
        || attacks.find(isLoadedRanged)
        || attacks.find(a => a.weaponType === 'unarmed')
        || null;
}

// FT-102: "Immediately after you take the Attack action and attack with a
// Quarterstaff, Spear, or a Heavy and Reach weapon" (2024 feats.json). The old
// gate only matched the weapon name on the campaign-global lastAttack — no
// attacker identity, no turn freshness — so a stale polearm lastAttack from a
// previous turn (or another creature's polearm lastAttack) fired the bonus
// attack. Gate now requires: (1) lastAttack is a polearm (existing refusal
// popup byte-identical), (2) lastAttack.attackerName is the player, and (3)
// the CLA-143 round latch `_attackActionTakenRound` (armed by the
// Attack-action row lane, useCharActionsAttackHandlers.js) is stamped at the
// current round read fresh from getCombatContext (playbook §5). Once-per-Attack
// action stays enforced by lastAttack identity: once Pole Strike resolves,
// lastAttack.attackName is 'Pole Strike' (not a polearm) until the next
// Attack-action polearm attack re-arms.
async function checkPolearmRequirement(action, playerStats, campaignName, logRefusal) {
    const lastAttackResult = await findLastAttack(campaignName);
    const lastAttack = lastAttackResult.attackEvent;
    const weaponName = lastAttack?.damageName || lastAttack?.attackName;
    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): the Pole Strike
    // trigger is ATTACK-ONLY — 2024 Polearm Master "immediately after you take the
    // Attack action and attack with a Quarterstaff, a Spear, or a weapon that has
    // the Heavy and Reach properties". An EXISTING non-attack stamp (save,
    // spell-save, check, …) or a missing rollType can never BE the triggering
    // polearm attack — fail-closed, #689 canonical shape, routed to the existing
    // polearm refusal face below. A NULL record (no lastAttack) is NOT a wrong-type
    // stamp: it falls through to the attacker-identity leg (the FT-102 turn gate),
    // preserving that leg's pinned refusal — the gate targets wrong-type records,
    // not the missing-record case.
    const passesRollTypeGate = !lastAttack || lastAttack.rollType === 'attack';
    const isPolearm = passesRollTypeGate && (await isPolearmWeapon(weaponName));
    if (!isPolearm) {
        const reason = `${action.name} requires you to be holding a Quarterstaff, Spear, or a weapon with the Heavy and Reach properties.`;
        await logRefusal(reason);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: reason,
                automation: action.automation,
            },
        };
    }

    const cs = await getCombatContext(campaignName);
    const currentRound = Number(cs?.round ?? 0);
    // B5-1 single-shape read (2026-12-20): the CLA-143 arm marker is the
    // canonical { round, activeCreature } record (the useCharActionsAttackHandlers
    // writer stamps it); the null leg = 0 (never armed, finite by contract). A
    // corrupt face resolves NON-FINITE — the OLD `Number(... ?? 0)` read already
    // failed CLOSED here (`NaN > 0` is false → the gate refuses), but SILENTLY.
    // FAIL CLOSED + loud: console.error naming the defect; the comparison is
    // unchanged (a corrupt stamp can never satisfy `> 0 && === currentRound`).
    const armedLatch = getRuntimeValue(playerStats.name, '_attackActionTakenRound', campaignName);
    const armedRound = Number(armedLatch == null ? 0 : armedLatch.round);
    if (!Number.isFinite(armedRound)) {
        console.error('[bonusActionAttackHandler] Pole Strike gate — stored _attackActionTakenRound is not a finite number:', playerStats.name);
    }
    if (armedRound > 0 && armedRound === currentRound && lastAttack?.attackerName === playerStats.name) {
        return null;
    }

    const reason = `${action.name} must be taken immediately after you attack with a Quarterstaff, Spear, or a Heavy and Reach weapon as part of the Attack action on your current turn.`;
    await logRefusal(reason);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: reason,
            automation: action.automation,
        },
    };
}

// S303: 2014 War Priest trigger gate — "When you use the Attack action, you
// can make one weapon attack as a bonus action" (2014 PHB p.63, Cleric — War
// Domain). The prerequisite is DATA-declared: only the 2014 row carries
// trigger 'after_attack_action' (the 2024 text — "As a Bonus Action, you can
// make one attack with a weapon or an Unarmed Strike" — has no Attack-action
// prerequisite and declares no trigger), so the edition gate rides the data
// row itself, never a rules-field branch. The latch is the SAME CLA-143
// round-keyed record checkPolearmRequirement reads above (armed by the
// Attack-action row lane, useCharActionsAttackHandlers.js): attacker identity
// rides the HOLDER key (the latch is stored under playerStats.name), turn
// freshness is the current-round comparison — no state fork, no timer,
// round-seam reads only. NON-consuming: one Attack action arms every use for
// the round (the uses economy is the per-feature limit). FAIL CLOSED on a
// corrupt stamp (B5-1 single-shape read, the FT-102 matrix): a non-finite
// round can never satisfy `> 0 && === currentRound`.
async function checkAttackActionTrigger(action, playerStats, campaignName, logRefusal) {
    const cs = await getCombatContext(campaignName);
    const currentRound = Number(cs?.round ?? 0);
    const armedLatch = getRuntimeValue(playerStats.name, '_attackActionTakenRound', campaignName);
    const armedRound = Number(armedLatch == null ? 0 : armedLatch.round);
    if (!Number.isFinite(armedRound)) {
        console.error('[bonusActionAttackHandler] Attack-action trigger gate — stored _attackActionTakenRound is not a finite number:', playerStats.name);
    }
    if (armedRound > 0 && armedRound === currentRound) {
        return null;
    }

    const reason = `${action.name} can be used only after you take the Attack action on your current turn.`;
    await logRefusal(reason);
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: reason,
            automation: action.automation,
        },
    };
}

// S308: 2014 Polearm Master "attack with ONLY a glaive, halberd, quarterstaff,
// or spear" restriction (2014 PHB, Feats — Polearm Master: "When you take the
// Attack action and attack with only a glaive, halberd, quarterstaff, or
// spear…"). DIFFERENT BOOK TEXT from the 2024 gate's shape — edition-gated,
// NEVER unified: the 2014 clause is an explicit weapon set (Pike is named ONLY
// in the 2014 feat's reaction clause, never in the bonus-action clause), while
// the 2024 text is "a Quarterstaff, a Spear, or a weapon that has the Heavy and
// Reach properties" (isPolearmWeapon — which on the shared equipment.json
// ACCEPTS Pike: Heavy+Reach there, a 2024-only widening). The row's declared
// weaponRequirement face selects this gate (the 2024 row declares
// 'quarterstaff_spear_heavy_reach' and keeps checkPolearmRequirement
// byte-identical) — the edition gate rides the data row itself, never a
// rules-field branch. The Attack-action freshness clause is the S303
// after_attack_action trigger gate's job (the same row declares both faces and
// the trigger gate runs first — book order: the Attack-action clause is the
// outer precondition); this gate owns the weapon clause + the FT-102
// attacker-identity leg (the stamp must be THIS player's — another creature's
// polearm attack is never "you attack[ing] with"). RESIDUAL (reported, never
// fabricated): the single campaign lastAttack record + the round-only latch
// prove the LAST attack of the action, not EVERY attack — "only a" across an
// Extra Attack chain with a mid-action weapon swap is unprovable at this seam,
// so the gate enforces the provable subset (own qualifying final stamp,
// rollType attack) and the refusal text claims exactly that. NON-consuming: no
// writes, no state fork, no timers.
const POLEARM_MASTER_2014_WEAPONS = ['Glaive', 'Halberd', 'Quarterstaff', 'Spear'];

async function checkPolearmMasterOnlyRequirement(action, playerStats, campaignName, logRefusal) {
    const lastAttackResult = await findLastAttack(campaignName);
    const lastAttack = lastAttackResult.attackEvent;
    const weaponName = lastAttack?.damageName || lastAttack?.attackName;
    // #803 rollType gate (the checkPolearmRequirement idiom): the triggering
    // stamp must BE an attack — a save/check/spell-save record can never be
    // "attack[ing] with only a" polearm. A NULL record is NOT a wrong-type
    // stamp (it falls through to the list check, which no weapon name can
    // satisfy); a missing rollType on a present stamp fails closed.
    const passesRollTypeGate = !lastAttack || lastAttack.rollType === 'attack';
    const isQualifyingWeapon = passesRollTypeGate && POLEARM_MASTER_2014_WEAPONS.includes(weaponName);
    if (!isQualifyingWeapon) {
        const reason = `${action.name} requires you to attack with only a glaive, halberd, quarterstaff, or spear.`;
        await logRefusal(reason);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: reason,
                automation: action.automation,
            },
        };
    }

    // FT-102 attacker-identity leg (the checkPolearmRequirement conjunction's
    // identity face): the qualifying stamp must be THIS player's — without it
    // another creature's polearm lastAttack would satisfy the weapon clause.
    // The freshness leg (CLA-143 latch === current round) is the S303 trigger
    // gate's single read — this gate adds no second latch read (one clause,
    // one reader; a latch leg here would be unreachable behind the trigger
    // gate on the only row that declares this face).
    if (lastAttack?.attackerName !== playerStats.name) {
        const reason = `${action.name} must be taken immediately after you attack with only a glaive, halberd, quarterstaff, or spear as part of the Attack action on your current turn.`;
        await logRefusal(reason);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: action.name,
                description: reason,
                automation: action.automation,
            },
        };
    }

    return null;
}

async function resolvePoleStrikeLeg({ action, playerStats, campaignName, usesKey, usesMax, refusal }) {
    const auto = action.automation;
    // No-fallback law (charter Class A — fixpass#1045 family sweep, the #1042
    // arcaneVigor + #1027 concentrationBonusAttack resolveMeleeWeapon idiom):
    // the `|| '1d4'` / `|| 'Bludgeoning'` faces are DELETED. The production
    // rows that reach this leg DECLARE their damage faces — the 2024 Pole
    // Strike row (2024/feats.json) damage '1d4' + damageType 'Bludgeoning'
    // (BOOK: "The weapon deals Bludgeoning damage, and the weapon's damage
    // die for this attack is a d4"), and the 2014 Polearm Master row
    // (feats.json, S312 Face 1) extraDamageExpression '1d4' + damageType
    // 'Bludgeoning' (BOOK 2014 PHB p.168: "The weapon's damage die for this
    // attack is a d4, and it deals bludgeoning damage.") — a row missing
    // either declared face is corrupt: validate-first LOUD refusal, ZERO
    // writes (the uses decrement below never runs), no refusal-log row. The
    // extraDamageExpression declared-field read stays (a declared face, not
    // a fabrication).
    const damageExpression = auto.damage || auto.extraDamageExpression;
    if (!isNonEmptyString(damageExpression) || !isNonEmptyString(auto.damageType)) {
        console.error('[bonusActionAttackHandler] Refusing Pole Strike leg — automation row declares no usable damage formula/damageType (a fabricated dice or damage type is forbidden):', playerStats.name, action.name, auto);
        return refusal(`${action.name} could not be used — its automation declares no usable damage. Nothing was spent.`);
    }
    const damageType = auto.damageType;

    const lastAttackResult = await findLastAttack(campaignName);
    const targetName = lastAttackResult.targetName || null;
    // No-fallback law (charter Class A — fixpass#1052, the #1045 follow-on #2
    // sibling face): the `?? (playerStats.proficiency || 0)` tail is DELETED —
    // the gate above proves lastAttack is THIS player's polearm ATTACK stamp,
    // and every attack stamp (storeCampaignLastAttack) carries the triggering
    // attack's `bonus`; a stamp missing it is corrupt, and raw proficiency (no
    // ability modifier) or 0 is a fabricated to-hit. Finiteness, not typeof —
    // a legal 0 bonus rides through untouched (#1027 PP48 legal-0).
    // Validate-first LOUD refusal, ZERO writes (the uses decrement below never
    // runs), no refusal-log row.
    const hitBonus = lastAttackResult.attackEvent?.bonus;
    if (!Number.isFinite(hitBonus)) {
        console.error('[bonusActionAttackHandler] Refusing Pole Strike leg — last attack stamp carries no finite bonus (a fabricated to-hit is forbidden):', playerStats.name, lastAttackResult.attackEvent);
        return refusal(`${action.name} could not be used — its triggering attack carries no usable bonus. Nothing was spent.`);
    }

    // CLA-382: decrement moved here from the pre-gate so the single awaited
    // spend happens on the leg that actually resolves an attack.
    if (usesMax > 0) {
        const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? usesMax);
        await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);
    }

    const poleStrikeAttack = {
        name: action.name || 'Pole Strike',
        type: 'Bonus Action',
        range: MELEE_REACH_FEET,
        hitBonus,
        damage: damageExpression,
        damageType,
        autoDamageFormula: damageExpression,
        autoDamageName: action.name || 'Pole Strike',
    };

    return {
        type: 'attack_roll',
        payload: {
            attack: poleStrikeAttack,
            targetName,
            sourceName: action.name,
        },
    };
}

async function resolveDisengageLeg(action, playerStats, campaignName) {
    const auto = action.automation;
    const storedConditions = getRuntimeValue(playerStats.name, 'activeConditions') || [];
    const conditions = Array.isArray(storedConditions) ? storedConditions : [];
    const filtered = conditions.filter(c => String(c).toLowerCase() !== 'grappled');
    if (filtered.length !== conditions.length) {
        await setRuntimeValue(playerStats.name, 'activeConditions', filtered, campaignName);
    }
    // Owner-rider B4-7 (adjudicated 2026-12-20, fixpass#839 follow-on): the
    // no_opportunity_attacks STATE rides alongside the event — realizing the
    // feat's DECLARED noOpportunityAttacks:true (2024 feats.json, Boon Of
    // Speed → Escape Artist row, the only disengage_end_grappled row in the
    // data; pre-fix the leg never read the declared field). This leg IS the
    // Disengage action, and RAW Disengage ALWAYS grants no-OA until the start
    // of your next turn, so the state write is the #839 base-click rider
    // shape (byte-mirror of the verified bonusActionChoiceHandler.grantDisengage
    // lane) and is NOT gated on the declarative boolean — a gated skip would
    // silently downgrade RAW enforcement on any future row that omitted the
    // field. The te is what RAW OA enforcement consumes (the opportunityTrigger
    // engine / CharReactions buildProtectedRefusal); the event stays
    // the Guardian disjunct's own read path.
    const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
    await writeTargetEffectsBucket([
        ...storedEffects,
        { target: playerStats.name, source: action.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
    ], campaignName);
    addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
        { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: action.name, target: playerStats.name },
    ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
    // Census extension (owner ruling 2026-12-19): the Escape Artist feat's
    // bonus action TAKES THE DISENGAGE ACTION ("As a Bonus Action, you can
    // take the Disengage action, which also ends the Grappled condition on
    // you") — stamp the campaign-level lastDisengageAction event ALONGSIDE
    // the condition write above (the 2024 Sentinel Guardian disjunct's own
    // read path, common/disengageEvent.js).
    stampDisengageActionEvent({ creatureName: playerStats.name, sourceName: action.name, campaignName });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            description: `You take the Disengage action and the Grappled condition ends on you.`,
            automation: auto,
        },
    };
}

// CLA-382: War Priest (2024 Cleric, War Domain lv3) was popup-only — the row
// declared no trigger, so nothing ever produced an attack_roll. Any uses-bearing
// bonus_action_attack row that reaches here (War Priest is the only one in app
// data) now resolves a real weapon attack mirroring the verified Pole Strike shape.
async function resolveWarPriestLeg({ action, playerStats, campaignName, usesKey, usesMax, refusal, logRefusal }) {
    const cs = await getCombatContext(campaignName);
    const target = getTargetFromAttacker(cs, playerStats.name);
    const targetName = target?.name || null;
    if (!targetName) {
        const reason = `${action.name}: No target selected — no attack made, no use spent.`;
        await logRefusal(reason);
        return refusal(reason);
    }

    const weapon = pickBonusAttackWeapon(playerStats);
    if (!weapon) {
        const reason = `${action.name}: No usable weapon or Unarmed Strike — no use spent.`;
        await logRefusal(reason);
        return refusal(reason);
    }
    // No-fallback law (charter Class A — fixpass#1045 family sweep): the
    // `|| 'Bludgeoning'` face on weapon.damageType is DELETED — every attack
    // row the builders author carries damageType (unarmed rows stamp
    // 'Bludgeoning' explicitly in both rulesets; weapon rows derive it from
    // the equipment damage_type), and the genuinely weapon-less face is the
    // refusal above. A row missing the face is corrupt: validate-first LOUD
    // refusal, ZERO writes (the uses decrement below never runs), no
    // refusal-log row (a corrupt store is not a uses-exhausted row).
    if (!isNonEmptyString(weapon.damageType)) {
        console.error('[bonusActionAttackHandler] Refusing — weapon row carries no damageType (a fabricated damage type is forbidden):', playerStats.name, weapon);
        return refusal(`${action.name} could not be used — its weapon row carries no damage type. Nothing was spent.`);
    }
    // No-fallback law (charter Class A — fixpass#1052, the #1045 follow-on #2
    // sibling faces): the `weapon.hitBonus ?? (playerStats.proficiency || 0)`
    // and `weapon.range ?? MELEE_REACH_FEET` tails are DELETED — every attack
    // row the builders author carries BOTH faces (buildWeaponAttack stamps
    // hitBonus + range.normal; the unarmed/TB/DW rows stamp range 5), so a row
    // missing either is corrupt: the proficiency-only to-hit (no ability
    // modifier) and the 5-ft melee default (type-wrong for a loaded ranged
    // row) are fabrications. Finiteness for the bonus, presence for the range
    // (house rows carry numeric or string ranges — both ride). Validate-first
    // LOUD refusal, ZERO writes (the uses decrement below never runs), no
    // refusal-log row.
    if (!Number.isFinite(weapon.hitBonus) || weapon.range == null) {
        console.error('[bonusActionAttackHandler] Refusing — weapon row carries no usable hitBonus/range (a fabricated to-hit or range is forbidden):', playerStats.name, weapon);
        return refusal(`${action.name} could not be used — its weapon row carries no usable hit bonus or range. Nothing was spent.`);
    }

    const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? usesMax);
    // Awaited single write BEFORE the attack resolves (CLA-334 §6-#18 write-race rule).
    await setRuntimeValue(playerStats.name, usesKey, currentUses - 1, campaignName);

    const attack = {
        name: `${action.name || 'War Priest'} (${weapon.name})`,
        type: 'Bonus Action',
        range: weapon.range,
        hitBonus: weapon.hitBonus,
        damage: weapon.damage,
        damageType: weapon.damageType,
        autoDamageFormula: weapon.damage,
        autoDamageName: `${action.name || 'War Priest'} (${weapon.name})`,
    };

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} — bonus-action ${weapon.name} attack on ${targetName} (${currentUses - 1} of ${usesMax} uses remaining).`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[bonusActionAttackHandler:log-error]', e); });

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName,
            sourceName: action.name,
        },
    };
}

// CLA-399: Battle Magic (2024 Valor lv14) declares weaponAttack:true with no
// uses economy — it reached the terminal automationInfoPopup and never produced an
// attack. Mirrors the verified resolveWarPriestLeg shape, minus uses-spending
// (no uses in data = no fabricated uses economy).
async function resolveWeaponAttackLeg({ action, playerStats, campaignName, refusal, logRefusal }) {
    const cs = await getCombatContext(campaignName);
    const target = getTargetFromAttacker(cs, playerStats.name);
    const targetName = target?.name || null;
    if (!targetName) {
        const reason = `${action.name}: No target selected — no attack made.`;
        await logRefusal(reason);
        return refusal(reason);
    }

    const weapon = pickBonusAttackWeapon(playerStats);
    if (!weapon) {
        const reason = `${action.name}: No usable weapon or Unarmed Strike.`;
        await logRefusal(reason);
        return refusal(reason);
    }
    // No-fallback law (charter Class A — fixpass#1045 family sweep): the same
    // retired `|| 'Bludgeoning'` face as the War Priest leg — a corrupt weapon
    // row refuses loudly BEFORE the ability_use log (zero writes, no
    // refusal-log row: a corrupt store is not a usable-weapon row).
    if (!isNonEmptyString(weapon.damageType)) {
        console.error('[bonusActionAttackHandler] Refusing — weapon row carries no damageType (a fabricated damage type is forbidden):', playerStats.name, weapon);
        return refusal(`${action.name} could not be used — its weapon row carries no damage type. No attack made.`);
    }
    // No-fallback law (charter Class A — fixpass#1052, the #1045 follow-on #2
    // sibling faces): the same retired `hitBonus ?? (proficiency || 0)` /
    // `range ?? MELEE_REACH_FEET` tails as the War Priest leg — a corrupt
    // weapon row refuses loudly BEFORE the ability_use log (zero writes, no
    // refusal-log row: a corrupt store is not a usable-weapon row).
    if (!Number.isFinite(weapon.hitBonus) || weapon.range == null) {
        console.error('[bonusActionAttackHandler] Refusing — weapon row carries no usable hitBonus/range (a fabricated to-hit or range is forbidden):', playerStats.name, weapon);
        return refusal(`${action.name} could not be used — its weapon row carries no usable hit bonus or range. No attack made.`);
    }

    const attack = {
        name: `${action.name || 'Battle Magic'} (${weapon.name})`,
        type: 'Bonus Action',
        range: weapon.range,
        hitBonus: weapon.hitBonus,
        damage: weapon.damage,
        damageType: weapon.damageType,
        autoDamageFormula: weapon.damage,
        autoDamageName: `${action.name || 'Battle Magic'} (${weapon.name})`,
    };

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: action.name,
        description: `${action.name} — bonus-action ${weapon.name} attack on ${targetName}.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[bonusActionAttackHandler:log-error]', e); });

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName,
            sourceName: action.name,
        },
    };
}

function resolveUsesMax(auto, playerStats) {
    const rawUsesMax = auto.usesMax ?? (auto.uses_expression
        ? evaluateAutoExpression(auto.uses_expression, playerStats)
        : 0);
    return Number(rawUsesMax) || 0;
}

// S308 complexity-ratchet extraction (behavior-preserving move — the gate
// chain grew past the budget, handle() 18 > 15, as the declared S303/S308
// gates landed; this is the oldest self-contained segment and moves out
// whole: same checks, same order, same messages, same zero-write/zero-log
// faces — the uses suite pins every face).
// Validate-first guard (fixpass⚠#361 NaN-GATE family PART 2(3) idiom,
// healingPoolHandler run2#360 precedent): a non-numeric uses bucket
// coerces to NaN through Number(), and `NaN <= 0` is FALSE — the gate
// below would PASS and the dispatched leg (resolvePoleStrikeLeg /
// resolveWarPriestLeg, the ONLY spend sites, reached solely via the
// handle()→dispatchLeg chain) would write NaN−1. The default leg is
// provably finite (resolveUsesMax: Number(rawUsesMax) || 0), so non-finite
// can ONLY be a corrupt stored bucket. Refuse loudly naming the defect
// with the gate's own popup, ZERO writes, NO refusal-log row (a corrupt
// store is NOT a uses-exhausted row). Finiteness, not typeof.
async function checkUsesGate({ action, auto, playerStats, campaignName, usesKey, usesMax, refusal, logRefusal }) {
    if (usesMax <= 0) return null;
    const currentUses = Number(getRuntimeValue(playerStats.name, usesKey, campaignName) ?? usesMax);
    if (!Number.isFinite(currentUses)) {
        console.error('[bonusActionAttackHandler] Refusing uses spend — stored uses bucket is not a finite number:', playerStats.name, usesKey);
        return refusal(`${action.name} has no uses remaining. Recharges on a ${rechargeLabel(auto.recharge)}.`);
    }
    if (currentUses <= 0) {
        const reason = `${action.name} has no uses remaining. Recharges on a ${rechargeLabel(auto.recharge)}.`;
        await logRefusal(reason);
        return refusal(reason);
    }
    return null;
}

// Battle Magic's exact row shape (weaponAttack + after_casting_action_spell,
// no extraDamage rider). Psychic Blades (different trigger + extraDamageExpression)
// and all other rows keep their existing paths byte-identical.
function isBattleMagicRow(auto) {
    return auto?.weaponAttack === true && auto?.trigger === 'after_casting_action_spell' && !auto?.extraDamageExpression;
}

function dispatchLeg({ auto, isPolearm, usesMax, action, playerStats, campaignName, usesKey, refusal, logRefusal }) {
    if (auto?.effect === 'disengage_end_grappled') {
        return resolveDisengageLeg(action, playerStats, campaignName);
    }
    // S312 Face 1: the 2014 Polearm Master row's granted-attack dispatch
    // selector — the row's OWN declared weaponRequirement face (the same
    // face the S308 gate in handle() selects on; the edition gate rides the
    // data row, never a rules-field branch — the S308 idiom). Computed HERE
    // (the dispatch site — handle() stays under the complexity ceiling; the
    // selector has no other consumer). The 2024 twin routes on its trigger
    // face (isPolearm); the two row shapes SHARE the proven
    // resolvePoleStrikeLeg leg (the 2024 precedent shape the 2014 book text
    // mirrors: same-ability-modifier hitBonus from the triggering stamp,
    // d4/Bludgeoning declared faces) but NEVER the 2024 gate —
    // checkPolearmRequirement stays 2024-only (its book text is the
    // Heavy+Reach clause; the 2014 clause is the explicit weapon set). The
    // 2014 row declares its faces as extraDamageExpression '1d4' +
    // damageType 'Bludgeoning' (the leg's declared-field read consumes both
    // shapes); usesMax 0 → the row's resourceKey is never read (no uses
    // economy — the bonus action itself is the economy).
    const isPolearmMaster2014 = auto?.weaponRequirement === 'glaive_halberd_quarterstaff_spear';
    if (isPolearm || isPolearmMaster2014) {
        return resolvePoleStrikeLeg({ action, playerStats, campaignName, usesKey, usesMax, refusal });
    }
    if (usesMax > 0) {
        return resolveWarPriestLeg({ action, playerStats, campaignName, usesKey, usesMax, refusal, logRefusal });
    }
    if (isBattleMagicRow(auto)) {
        return resolveWeaponAttackLeg({ action, playerStats, campaignName, refusal, logRefusal });
    }
    return automationInfoPopup(action);
}

export async function handle(action, playerStats, campaignName, _mapName, _allEquipment) {
    const auto = action.automation;
    const isPolearm = auto?.trigger === 'after_attack_action_with_polearm';

    // FT-102: hoisted above the polearm gate so trigger refusals also log
    // `automation` + `<feature>_refused` (playbook §5, zero spend).
    const logRefusal = async (reason) => {
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerStats.name,
            automationType: `${slug(action.name)}_refused`,
            name: action.name,
            description: `${action.name} refused — ${reason}`,
            timestamp: Date.now(),
        }).catch((e) => { console.error('[bonusActionAttackHandler:log-error]', e); });
    };

    const refusal = (reason) => ({
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto?.type,
            description: reason,
            automation: auto,
        },
    });

    // CLA-382: bonus-action-attack rows dispatch the RAW classes.json automation,
    // which carries only `uses_expression` ("WIS modifier_min_1"), never a baked
    // usesMax — the old gate saw usesMax=0 and skipped, so War Priest was an
    // unlimited popup-only row. Resolve the expression here (mirrors the verified
    // bardicInspiration/stepsOfTheFey pattern).
    const usesMax = resolveUsesMax(auto, playerStats);
    // #17 W-RESKEY (owner ruling 2026-12-20): the `|| 'warPriestUses'`
    // fallback is RETIRED (no-fallback law) — the uses-bearing
    // bonus_action_attack disk row (2024/classes.json War Priest) DECLARES
    // its resourceKey. A row WITH a uses economy but WITHOUT a declared key
    // is a data defect: validate-first LOUD refusal, ZERO writes, no
    // refusal-log row (a developer guard is NOT a uses-exhausted row). Rows
    // without a uses economy (Pole Strike / Battle Magic / disengage —
    // usesMax 0) never read the key and are NOT refused (no over-refusal).
    const usesKey = auto.resourceKey;
    if (!usesKey && usesMax > 0) {
        console.error('[bonusActionAttackHandler] Refusing uses spend — automation declares no resourceKey but the row carries a uses economy:', playerStats.name, action.name);
        return refusal(`${action.name} could not be used — its automation declares no resource key. Nothing was spent.`);
    }

    if (isPolearm || auto?.weaponRequirement === 'quarterstaff_spear_heavy_reach') {
        const invalid = await checkPolearmRequirement(action, playerStats, campaignName, logRefusal);
        if (invalid) return invalid;
    }

    // S303: the 2014 War Priest "When you use the Attack action" prerequisite
    // (2014 PHB p.63). Data-declared trigger gate — only the 2014 row carries
    // it, so the 2024 row (no trigger) is untouched. Runs BEFORE the uses
    // gate: a trigger refusal is not a uses-exhausted row, and zero uses are
    // spent on a refused press.
    if (auto?.trigger === 'after_attack_action') {
        const invalid = await checkAttackActionTrigger(action, playerStats, campaignName, logRefusal);
        if (invalid) return invalid;
    }

    // S308: the 2014 Polearm Master "attack with ONLY a glaive, halberd,
    // quarterstaff, or spear" restriction (2014 PHB, Feats). Data-declared
    // weaponRequirement face — the 2014 row declares
    // 'glaive_halberd_quarterstaff_spear' (its explicit book list), the 2024
    // row declares 'quarterstaff_spear_heavy_reach' (its Heavy+Reach text) and
    // keeps checkPolearmRequirement byte-identical: the edition gate rides the
    // data row, never a rules-field branch. Runs AFTER the S303 trigger gate
    // (book order: "When you take the Attack action AND attack with only a…"
    // — the Attack-action clause is the outer precondition, so its refusal
    // wins first) and BEFORE the uses gate (a gate refusal is not a
    // uses-exhausted row; zero spend — the S303 precedent).
    if (auto?.weaponRequirement === 'glaive_halberd_quarterstaff_spear') {
        const invalid = await checkPolearmMasterOnlyRequirement(action, playerStats, campaignName, logRefusal);
        if (invalid) return invalid;
    }

    const usesInvalid = await checkUsesGate({ action, auto, playerStats, campaignName, usesKey, usesMax, refusal, logRefusal });
    if (usesInvalid) return usesInvalid;

    return dispatchLeg({ auto, isPolearm, usesMax, action, playerStats, campaignName, usesKey, refusal, logRefusal });
}
