import { getRuntimeValue, setRuntimeValue, setRuntimeBatch } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addEntry } from '../../../ui/logService.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import {
    findManeuver,
    checkSuperiorityDice,
    expendSuperiorityDie,
    getSuperiorityDice,
    rollManeuverDie,
    buildManeuverNotFoundPopup,
    buildNoDiceRemainingPopup,
    filterMeleeAttacks,
    resolveManeuverModifierAbility,
} from './combatSuperiorityUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { getEffectDefinition } from '../../../combat/conditions/targetEffectDefinitions.js';
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

// ── Confirm-leg die spend (W10(a) spend-on-confirm) ─────────────────────

// Owner ruling 2026-12-19 BATCH 5 (fixpass#821 fleet-audit remainder item 7):
// the rallyChoice/commanderStrikeChoice open legs ROLL the die (the modal
// displays the face by design) but spend NOTHING — the rolled face (dieValue)
// and the spend intent (expendedDie) transport through the picker payload, and
// THIS gate is the ONE spend leg at confirm, called by the picker hosts'
// confirm legs (useCharActionsModalHandlers handleRallyChoiceConfirm /
// handleCommanderStrikeChoiceConfirm). Cancel (the picker's onSkip) is a pure
// unmount: the rolled die is discarded with ZERO spend.
//
// The bucket is re-read FRESH at confirm (the picker dwell may have drained it
// — the confirmVitalityOfTheTree re-gate precedent): exhaustion refuses with
// the W13=A row + popup and ZERO spend (the granted effect does not apply
// either). expendedDie=false is the CLA-286 Relentless free-roll face — the
// roll owed no die (its latch stamped at open, rollManeuverDie), so the
// confirm applies the transported face with ZERO pool reads/writes. The
// transported expendedDie — not a confirm-time re-derivation — is the honest
// record of what the DISPLAYED roll owes: the round may have wrapped while the
// picker was open, and a re-read of the Relentless latch there could reopen
// the free face for a die that was already paid.
export async function spendSuperiorityDieOnConfirm(playerStats, campaignName, expendedDie, maneuverName) {
    if (expendedDie === false) return { ok: true };

    const storedDice = getRuntimeValue(playerStats.name, 'superiorityDice', campaignName);
    const superiorityDice = getSuperiorityDice(playerStats, campaignName);
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, #842 two-operand
    // presence form): a corrupt stored bucket coerces to NaN through Number()
    // and `NaN > 0` is FALSE — the exhaustion leg below would MISATTRIBUTE the
    // defect as an empty pool (and log a W13=A exhausted row for it). The
    // default leg (absent bucket → computed max) is provably finite, so
    // non-finite can ONLY be a corrupt stored bucket. FAILS CLOSED: loud
    // console.error + defect-naming popup, ZERO writes, no refusal row (a
    // corrupt store is NOT a dice-exhausted row). Finiteness, not typeof.
    if (storedDice != null && !Number.isFinite(superiorityDice)) {
        console.error('[executeActionManeuvers] Refusing confirm spend — stored superiorityDice is not a finite number:', playerStats.name, storedDice);
        return {
            ok: false,
            popup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: maneuverName,
                    description: `${maneuverName} could not be granted — its stored superiority-die counter is invalid. Nothing spent.`,
                },
            },
        };
    }
    if (!(superiorityDice > 0)) {
        // W13=A refusal row (picker-dwell drain): the picker opened while dice
        // remained; the confirm re-read found the pool empty. BEFORE any write
        // — "Nothing spent." stays honest.
        logFeatureRefusal(campaignName, {
            featureName: maneuverName,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining (the pool drained after the picker opened). Recharges on a Short or Long Rest.',
        });
        return {
            ok: false,
            popup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: maneuverName,
                    description: `${maneuverName}: No Superiority Dice remaining. Recharges on a Short or Long Rest. Nothing spent.`,
                },
            },
        };
    }
    // ONE die, the fresh count — the open-time count never rides here.
    await setRuntimeValue(playerStats.name, 'superiorityDice', superiorityDice - 1, campaignName);
    return { ok: true };
}

// ── Bonus Action Maneuvers ──────────────────────────────────────────────

// Effects whose popup description omits the resolved target name.
const BONUS_TARGETLESS_EFFECTS = new Set(['ac_bonus_disengage', 'dash_and_damage']);

// MN-016: Rally resolves its ally picker in a modal — gate on ally availability
// BEFORE roll/expend so a no-allies click neither rolls nor spends a die.
async function gateRallyAllies(maneuver, playerStats, campaignName) {
    if (maneuver.effect !== 'temp_hp') return { rallyAllies: [] };
    const cs = await getCombatContext(campaignName);
    const creatures = cs && cs.creatures ? cs.creatures : [];
    const rallyAllies = creatures.filter(c => c.name !== playerStats.name);
    if (rallyAllies.length === 0) {
        return {
            popup: {
                type: 'popup',
                payload: {
                    type: 'automation_info',
                    name: maneuver.name,
                    description: `${maneuver.name}: No allies available to receive Rally.`,
                },
                logEntries: [{
                    type: 'ability_use',
                    characterName: playerStats.name,
                    abilityName: maneuver.name,
                    description: `${maneuver.name}: No allies available to receive Rally.`,
                }],
            },
        };
    }
    return { rallyAllies };
}

function computeRallyExtraHp(maneuver, playerStats) {
    const fighterLevel = playerStats.level || 1;
    const fallback = Math.floor(fighterLevel / 2);
    const extraHpRaw = maneuver.extraHpExpression
        ? evaluateAutoExpression(maneuver.extraHpExpression, playerStats)
        : fallback;
    return typeof extraHpRaw === 'number' ? Math.floor(extraHpRaw) : fallback;
}

function buildRallyModal({ maneuver, playerStats, campaignName, dieValue, expendedDie, rallyAllies, description }) {
    const extraHp = computeRallyExtraHp(maneuver, playerStats);
    const totalHp = dieValue + extraHp;
    const allyOptions = rallyAllies.map(a => ({ label: a.name, value: a.name }));
    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `${maneuver.name}: Choose an ally to gain temporary hit points.`,
    };
    return {
        type: 'modal',
        modalName: 'rallyChoice',
        payload: {
            playerStats,
            campaignName,
            // W10(a) die-value transport (owner ruling 2026-12-19 BATCH 5):
            // the rolled face + the spend intent ride the picker payload to
            // the confirm leg (spendSuperiorityDieOnConfirm) — no re-roll at
            // confirm; the displayed face IS the consumed face.
            dieValue,
            expendedDie,
            maneuverName: maneuver.name,
            allyOptions,
            totalHp,
            extraHp,
            description,
        },
        logEntries: [logEntry],
    };
}

// Bonus-action maneuver effect side effects → appended description text.
const BONUS_EFFECT_APPLIERS = {
    ac_bonus_disengage: async ({ maneuver, playerStats, campaignName, dieValue }) => {
        await setRuntimeValue(playerStats.name, 'baitAndSwitchActive', true, campaignName);
        await setRuntimeValue(playerStats.name, 'baitAndSwitchBonus', dieValue, campaignName);
        await setRuntimeValue(playerStats.name, 'baitAndSwitchSource', maneuver.name, campaignName);
        await addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'bait_and_switch_clear' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
        // Owner-rider B4-7b (Charter Class-C AUTO-WAVE — B4-7 follow-on #1,
        // disengage-state family completion 2026-12-20): this leg IS the
        // Disengage action (RAW: "take the Disengage action" — maneuvers.json
        // ac_bonus_disengage), so the no_opportunity_attacks STATE rides
        // alongside the event on the #839 base-click rider shape (byte-mirror
        // of the verified bonusActionChoiceHandler.grantDisengage lane): the
        // canonical self-target te row through writeTargetEffectsBucket (the
        // 2026-12-01 owner ruling's canonical home for every targetEffects
        // write) + the single until-start-of-next-turn expiry clock (round-
        // seam channel, no game timers). UNCONDITIONAL within the leg — a
        // gated skip would be the Class-A silent-fail-open shape (this row
        // carries no declarative boolean to gate on; taking the Disengage
        // action ALWAYS grants the state). The te is what RAW OA enforcement
        // consumes (the opportunityTrigger engine / CharReactions
        // buildProtectedRefusal); the event stays the Guardian disjunct's
        // own read path.
        const storedEffects = getRuntimeValue('campaign', 'targetEffects', campaignName) || [];
        await writeTargetEffectsBucket([
            ...storedEffects,
            { target: playerStats.name, source: maneuver.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
        ], campaignName);
        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: maneuver.name, target: playerStats.name },
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
        // PP173/#402 Wave 19: Evasive Footwork's RAW is "take the Disengage
        // action" (maneuvers.json ac_bonus_disengage) — stamp the
        // Disengage-action EVENT alongside the state writes above (the
        // baitAndSwitch AC trio + the B4-7b no_opportunity_attacks te;
        // common/disengageEvent.js — the 2024 Sentinel Guardian disjunct's
        // read path). The bonus-action pending-prompt seam; the executeManeuver
        // RUNNER_STEPS seam stamps identically.
        stampDisengageActionEvent({ creatureName: playerStats.name, sourceName: maneuver.name, campaignName });
        return ` You take the Disengage action and gain +${dieValue} AC until the start of your next turn.`;
    },
    advantage_and_damage: async ({ maneuver, playerStats, campaignName, dieValue, targetName }) => {
        await setRuntimeValue(playerStats.name, 'feintingAttackDieValue', dieValue, campaignName);
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        // B5-11 canonical read (#889 family completion — the Feinting-Attack
        // twin of the weaponMasteryHandler Vex/Sap stamps; sibling copy of
        // executeManeuver.js applyAdvantageAndDamage): threaded campaignName.
        // The unthreaded read resolved the constant 1 (combatData.js:80/:113 —
        // getCombatSummary(undefined) is null) and persisted a wrong
        // appliedRound into the te row from round 2 onward.
        const currentRound = getCurrentCombatRound(campaignName);
        const newEffect = {
            target: playerStats.name,
            source: maneuver.name,
            effect: 'next_attack_advantage',
            vexTarget: targetName || null,
            value: null,
            duration: 'until_end_of_turn',
            appliedRound: currentRound,
        };
        await writeTargetEffectsBucket([...storedEffects, newEffect], campaignName);
        addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'remove_target_effect', effectKey: 'next_attack_advantage', source: maneuver.name, target: playerStats.name }
        ], campaignName, rounds: 2 });
        return ` You have Advantage on your next attack roll against the target. If it hits, add ${dieValue} to the damage roll.`;
    },
    dash_and_damage: async ({ playerStats, campaignName, dieValue }) => {
        await setRuntimeValue(playerStats.name, 'lungingAttackDieValue', dieValue, campaignName);
        return ` You take the Dash action. Add ${dieValue} to the damage roll of your next melee hit this turn.`;
    },
};

export async function executeBonusActionManeuver(action, playerStats, campaignName, maneuverName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S262 (refusal-row family closure — Class C family extension): the
        // bonus-action press-time exhaustion gate is a genuine Face-D denial —
        // economy exhausted AT PRESS, before any roll/spend (the roll + spend
        // both sit below). Token 'no_dice_remaining' REUSED — this file's
        // landed confirm-spend twin (:80) + the S258 reaction pool-0 gate are
        // the maneuver-specific canon; why rides the popup copy
        // first-letter-lowercased. Row before the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const target = targetInfo && targetInfo.target;
    const targetName = target ? target.name : null;

    const rallyGate = await gateRallyAllies(maneuver, playerStats, campaignName);
    if (rallyGate.popup) return rallyGate.popup;

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5, #821 remainder
    // item 7): Rally (temp_hp) opens the rallyChoice picker — the open leg
    // rolls (the modal displays the face) but spends NOTHING; the spend intent
    // transports via the payload's expendedDie and the picker's confirm leg
    // (spendSuperiorityDieOnConfirm) is the ONE spend leg, so a cancelled pick
    // wastes nothing. The immediate-apply effects below keep the handle-time
    // spend — no picker, no cancel face.
    if (maneuver.effect !== 'temp_hp') {
        await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);
    }

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `Used ${maneuver.name} as a bonus action. ${dieDescription} ${maneuver.description}`,
    };

    let description = `<b>${maneuver.name}</b> (Bonus Action)<br/>${dieDescription}`;

    if (targetName && !BONUS_TARGETLESS_EFFECTS.has(maneuver.effect)) {
        description += ` Target: ${targetName}.`;
    }

    if (maneuver.saveType) {
        description += ` Target must make a ${maneuver.saveType} save or suffer the effect.`;
    }

    if (maneuver.effect === 'temp_hp') {
        return buildRallyModal({
    maneuver,
    playerStats,
    campaignName,
    dieValue,
    expendedDie,
    rallyAllies: rallyGate.rallyAllies,
    description,
});
    }

    const applyEffect = BONUS_EFFECT_APPLIERS[maneuver.effect];
    if (applyEffect) {
        description += await applyEffect({ maneuver, playerStats, campaignName, dieValue, targetName });
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [logEntry],
    };
}

// ── Grant Attack Maneuvers ──────────────────────────────────────────────

// MN-003: once-per-Attack-action round latch on the grantor (CLA-071/MN-017
// latch shape) — re-armed at round wrap via PLAYER_ROUND_LATCH_KEYS
// (navigationHandlers.js) and Initiative.jsx clearPlayerRoundFlags. Refusals
// roll nothing, spend nothing, stamp nothing (zero-spend reason tokens).
const COMMANDERS_STRIKE_USED_ROUND_KEY = '_Commanders_Strike_usedRound';

function commanderStrikeRefusal(maneuver, playerName, description, reason) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [{
            type: 'automation',
            automationType: 'commanders_strike_refused',
            name: maneuver.name,
            characterName: playerName,
            reason,
            description,
            timestamp: Date.now(),
        }],
    };
}

export async function executeGrantAttackManeuver(action, playerStats, campaignName, maneuverName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const currentRound = getCurrentCombatRound(campaignName);
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record
    // (or absent); the null leg keeps the provably finite 0 default.
    const storedLatch = getRuntimeValue(playerStats.name, COMMANDERS_STRIKE_USED_ROUND_KEY, campaignName);
    const usedRound = storedLatch == null ? 0 : storedLatch.round;
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch resolves to a
    // non-finite round (a non-record face has no .round),
    // `undefined === Number(currentRound)` is FALSE and the once-per-turn gate FAILS OPEN
    // (same-round re-use — a DECISION leak, not a NaN write — the stamp side writes
    // the finite getCurrentCombatRound). The null-leg 0 default is provably finite, so
    // non-finite can ONLY be a corrupt stored bucket. FAIL CLOSED: loud console.error
    // + defect-naming popup, ZERO writes, NO commanders_strike_refused row (a corrupt
    // store is NOT an already_used_this_turn row). Bounded: the round-wrap /
    // initiative-roll clear lanes null this key unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[executeActionManeuvers] Refusing Commander\'s Strike — stored round latch is not a finite number:', playerStats.name, COMMANDERS_STRIKE_USED_ROUND_KEY);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description: `${maneuver.name} could not be directed — its stored round latch is invalid. Nothing spent.`,
            },
        };
    }
    if (usedRound === Number(currentRound)) {
        return commanderStrikeRefusal(
            maneuver,
            playerStats.name,
            `${maneuver.name}: already directed a companion this turn — it can replace only one attack of the Attack action per turn. Nothing spent.`,
            'already_used_this_turn'
        );
    }

    // Open-time exhaustion gate (gate-at-handle): the honest refusal lands
    // BEFORE anything rolls. The count itself no longer rides here — the
    // confirm-leg spend re-reads the bucket fresh (W10(a)).
    const { hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S262 (refusal-row family closure — Class C family extension): the
        // Commander's Strike press-time exhaustion gate is a genuine Face-D
        // denial — economy exhausted AT PRESS, before the range gate, the roll
        // and the confirm-leg spend (all sit below). Token 'no_dice_remaining'
        // REUSED — this file's landed confirm-spend twin (:80) + the S258
        // reaction pool-0 gate are the maneuver-specific canon; why rides the
        // popup copy first-letter-lowercased. Row before the unchanged popup,
        // nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    // 30_ft range gate BEFORE roll/expend so a refusal never spends a die
    // (gridless positions resolve LENIENT — consulted-and-passes is enough).
    const rangeFt = rangeToFeet(maneuver.range || '30_ft');
    const cs = await getCombatContext(campaignName);
    const allies = (cs?.creatures || []).filter(c => c.name !== playerStats.name);
    const inRangeAllies = [];
    for (const ally of allies) {
        if (await isWithinRange(playerStats.name, ally.name, rangeFt)) {
            inRangeAllies.push(ally);
        }
    }
    const options = inRangeAllies.map(a => ({ label: a.name, value: a.name }));

    if (options.length === 0) {
        return commanderStrikeRefusal(
            maneuver,
            playerStats.name,
            `${maneuver.name}: No willing companion within ${rangeFt} feet to direct. Nothing spent.`,
            'no_ally_in_range'
        );
    }

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5, #821 remainder
    // item 7): this executor ALWAYS opens the commanderStrikeChoice picker —
    // the open leg rolls (the modal displays the face) but spends NOTHING; the
    // spend intent transports via the payload's expendedDie and the picker's
    // confirm leg (spendSuperiorityDieOnConfirm) is the ONE spend leg, so a
    // cancelled pick wastes nothing. The once-per-turn latch below is the
    // rate-limit economy (not a finite pool — the #821 borderline class) and
    // STAYS stamped at open.
    // Latch stamp awaited BEFORE consumers read (§5: races lose writes).
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerStats.name, COMMANDERS_STRIKE_USED_ROUND_KEY, { round: currentRound, activeCreature: playerStats.name }, campaignName);

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        // No spend claim at open: the row flushes while the picker is open and
        // the die is NOT yet spent — the confirm leg's grant row records the
        // outcome (the Rally open row's shape; the pre-fix "Expend 1 Superiority
        // Die." claim went false the moment the spend moved to confirm).
        description: `Used ${maneuver.name}. ${dieDescription} Choose a willing companion within ${rangeFt} feet to add ${dieValue} to their next attack's damage roll on a hit.`,
    };

    const description = `<b>${maneuver.name}</b><br/>${dieDescription} Choose a willing ally within ${rangeFt} feet to add ${dieValue} to their next attack's damage roll on a hit.`;

    return {
        type: 'modal',
        modalName: 'commanderStrikeChoice',
        payload: {
            playerStats,
            campaignName,
            // W10(a) die-value transport (owner ruling 2026-12-19 BATCH 5):
            // the rolled face + the spend intent ride the picker payload to
            // the confirm leg (spendSuperiorityDieOnConfirm) — no re-roll at
            // confirm; the displayed face IS the consumed face.
            dieValue,
            expendedDie,
            maneuverName: maneuver.name,
            options,
            description,
        },
        logEntries: [logEntry],
    };
}

// ── Movement Maneuvers ──────────────────────────────────────────────────

export async function executeMovementManeuver(action, playerStats, campaignName, maneuverName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S262 (refusal-row family closure — Class C family extension): the
        // movement press-time exhaustion gate is a genuine Face-D denial —
        // economy exhausted AT PRESS, before the roll/spend (both sit below).
        // Token 'no_dice_remaining' REUSED — this file's landed confirm-spend
        // twin (:80) + the S258 reaction pool-0 gate are the maneuver-specific
        // canon; why rides the popup copy first-letter-lowercased. Row before
        // the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4 — the BATCH 5 /
    // #821 remainder item 7 shape extended to the residual picker siblings):
    // Bait and Switch (ac_bonus_and_swap — the ONLY movement effect with a
    // picker; maneuvers.json carries exactly one movement row) opens the
    // baitAndSwitchChoice picker — the open leg rolls (the modal displays the
    // face) but spends NOTHING; the spend intent transports via the payload's
    // expendedDie and the picker's confirm leg (spendSuperiorityDieOnConfirm)
    // is the ONE spend leg, so a cancelled pick wastes nothing. Other movement
    // effects apply immediately (no picker, no cancel face) and keep the
    // handle-time spend.
    if (maneuver.effect !== 'ac_bonus_and_swap') {
        await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);
    }

    // S245 (#1281) — 2014 Evasive Footwork (ac_bonus_while_moving): the
    // movement-lane twin of the executeManeuver.js RUNNER_STEPS leg. The
    // synthesized combat_superiority_movement feature row (processManeuvers,
    // maneuvers.js — effect passthrough) lands here via
    // handleCombatSuperiorityMovement; the modal Use flow lands in
    // executeManeuver. BOOK: "When you move, you can expend one superiority
    // die, rolling the die and adding the number rolled to your AC until you
    // stop moving." — the AC bonus rides the app's canonical temporary-AC
    // surface (the baitAndSwitch trio; consumed by contextBuilder-sync/map +
    // hitResolution + the CharSummary AC badge, which renders the maneuver
    // name from baitAndSwitchSource) + the creature-anchored
    // bait_and_switch_clear clock (the holder's next turn start — the shortest
    // observable automatic seam; the app has NO turn-end consumer for holder
    // effects, and the book's "until you stop moving" boundary is a
    // GM-observed event with no app observer). The 2024 ac_bonus_disengage
    // twin is a DIFFERENT mechanic (bonus action + Disengage) and never
    // reaches this lane. The die is spent at handle time above (not a picker
    // effect — the W10(a) deferral is the ac_bonus_and_swap picker alone).
    if (maneuver.effect === 'ac_bonus_while_moving') {
        await setRuntimeValue(playerStats.name, 'baitAndSwitchActive', true, campaignName);
        await setRuntimeValue(playerStats.name, 'baitAndSwitchBonus', dieValue, campaignName);
        await setRuntimeValue(playerStats.name, 'baitAndSwitchSource', maneuver.name, campaignName);
        await addExpiration({ attackerName: playerStats.name, targetName: playerStats.name, effects: [
            { type: 'bait_and_switch_clear' }
        ], campaignName, rounds: undefined, expireOnCreatureName: playerStats.name });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description: `<b>${maneuver.name}</b><br/>${dieDescription} You add ${dieValue} to your AC until you stop moving.`,
            },
            logEntries: [{
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: maneuver.name,
                description: `Used ${maneuver.name}. ${dieDescription} ${playerStats.name} adds ${dieValue} to their AC until they stop moving.`,
            }],
        };
    }

    // Popup-fallback open row (no-picker movement effects — the die is spent AT
    // handle time above, so the declarative wording is not "before resolution"
    // here). The picker branch below builds its OWN honest row (#26).
    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `Used ${maneuver.name}. ${dieDescription} You or the ally gains +${dieValue} AC until the start of your next turn.`,
    };

    let description = `<b>${maneuver.name}</b><br/>${dieDescription}`;

    if (maneuver.effect === 'ac_bonus_and_swap') {
        description += ` You or an ally gains +${dieValue} AC until the start of your next turn.`;
        const cs = await getCombatContext(campaignName);
        const allies = cs?.creatures?.filter(c => c.name !== playerStats.name) || [];
        const options = [
            { label: `Myself (${playerStats.name})`, value: playerStats.name },
            ...allies.map(a => ({ label: a.name, value: a.name })),
        ];
        return {
            type: 'modal',
            modalName: 'baitAndSwitchChoice',
            payload: {
                playerStats,
                campaignName,
                // W10(a) die-value transport (owner ruling 2026-12-20 B4-4):
                // the rolled face + the spend intent ride the picker payload to
                // the confirm leg (spendSuperiorityDieOnConfirm) — no re-roll at
                // confirm; the displayed face IS the consumed face.
                dieValue,
                expendedDie,
                maneuverName: maneuver.name,
                options,
                description,
            },
            // #26 honesty (owner ruling 2026-12-20 W-LOGFAMILY, the #866
            // precedent): NO declarative effect claim on the OPEN row — the row
            // flushes while the picker is open, BEFORE the maneuver resolves (a
            // cancelled pick gains nothing and spends nothing). The
            // picker-instruction wording mirrors the Commander's Strike open row
            // above; the confirm leg's grant row (executeBaitAndSwitchChoice,
            // combatSuperiorityUtils.js) records what landed. The popup fallback
            // below spends at handle time (no picker, no cancel face) and keeps
            // the declarative wording — the claim is not "before resolution" there.
            logEntries: [{
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: maneuver.name,
                description: `Used ${maneuver.name}. ${dieDescription} Choose yourself or a willing ally to gain +${dieValue} AC until the start of your next turn.`,
            }],
        };
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description: `${description} You or the ally gains +${dieValue} AC until the start of your next turn.`,
        },
        logEntries: [logEntry],
    };
}

// ── Skill Check Maneuvers ───────────────────────────────────────────────

export async function executeSkillCheckManeuver(action, playerStats, campaignName, maneuverName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S262 (refusal-row family closure — Class C family extension): the
        // skill-check press-time exhaustion gate is a genuine Face-D denial —
        // economy exhausted AT PRESS, before the roll/spend (both sit below).
        // Token 'no_dice_remaining' REUSED — this file's landed confirm-spend
        // twin (:80) + the S258 reaction pool-0 gate are the maneuver-specific
        // canon; why rides the popup copy first-letter-lowercased. Row before
        // the unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);

    await setRuntimeValue(playerStats.name, 'pendingSkillCheckBonus', dieValue, campaignName);

    const skills = maneuver.skills || [];
    let skillList = '';
    if (maneuver.initiativeBonus) {
        skillList = 'Initiative or Stealth';
    } else if (skills.length > 0) {
        skillList = skills.join(' / ');
    }

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `Used ${maneuver.name}. ${dieDescription} Added ${dieValue} to the next ${skillList || 'skill'} check.`,
    };

    let description = `<b>${maneuver.name}</b><br/>${dieDescription}`;

    if (maneuver.initiativeBonus) {
        description += ` Add ${dieValue} to your next Initiative roll or Dexterity (Stealth) check.`;
    } else {
        const ability = maneuver.ability || 'the ability';
        description += ` Add ${dieValue} to your next ${ability} (${skillList || 'skill check'}).`;
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [logEntry],
    };
}

// ── Reaction Maneuvers ──────────────────────────────────────────────────

// MN-017: Riposte ("when a creature misses you with a melee attack roll") —
// gated arm-then-row per the CLA-297 Retaliation / CLA-310 Shadowy Dodge house
// standard. Attack-instance latch (_Riposte_appliedAttack) closes "same lastAttack
// reusable forever"; round latch (_Riposte_usedRound) is the Reaction economy
// (cleared at round wrap in initiative.jsx / navigationHandlers.js). Refusals are
// automation_info popups: no roll, no spend, no stamp. S253 (Class D refusal-row
// family, #1289 follow-on): the four trigger-validity gates below are genuine
// Face-D denials of the reaction press (prerequisite unsatisfied, nothing
// spent), so each keeps the fleet logFeatureRefusal row + popup BY DESIGN (W13=A
// family law; why rides the popup copy first-letter-lowercased — the
// damageReductionHandler refuse() idiom). S256 (#1292 follow-on — census
// remainder): the five gates after these four (ranged / out-of-range / own-turn
// / instance latch / round latch) are the same class — genuine Face-D denials of
// the same press — and now carry the same row idiom. The corrupt round-latch
// face stays console-only (a corrupt store is NOT a rule refusal — carved out
// of the family law).
const RIPOSTE_APPLIED_ATTACK_KEY = '_Riposte_appliedAttack';
const RIPOSTE_USED_ROUND_KEY = '_Riposte_usedRound';

function buildRiposteRefusalPopup(maneuverName, description) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuverName,
            description,
        },
    };
}

// Identity of the triggering attack instance: campaign lastAttack is the single
// source of truth; misses may lack a timestamp, so fall back to roll signature +
// attacker (CLA-310 attackIdentity shape).
function riposteAttackIdentity(attackEvent, attackerName) {
    if (attackEvent?.timestamp != null) return String(attackEvent.timestamp);
    return `d20:${attackEvent?.d20 ?? '?'}+${attackEvent?.bonus ?? 0}:${attackerName ?? ''}`;
}

// Turn-walk authority: __initiative__.lastAppliedTurnStartCreature ("<round>:<name>")
// is written at every turn-start (navigationHandlers/sseHandlers); the combatSummary
// mirror lags ~10s and must only be a fallback.
function isOwnTurn(playerName, campaignName, combatContext) {
    const gate = getRuntimeValue('__initiative__', 'lastAppliedTurnStartCreature', campaignName);
    const owner = String(gate || '').includes(':') ? String(gate).split(':').slice(1).join(':') : (gate || combatContext?.activeCreatureName || '');
    return !!owner && owner === playerName;
}

// #803 record predicate (owner ruling 2026-12-19 :1119 BATCH 2): a valid attack
// trigger record — fail-closed on a missing rollType (#689 canonical shape).
// Extracted to hold gateRiposteReaction under the complexity ratchet (#295 law);
// shared with parryTriggerRefusal (no-duplication law).
function isTriggerAttackEvent(attackEvent) {
    return !!attackEvent && attackEvent.rollType === 'attack';
}

async function gateRiposteReaction(maneuver, playerStats, campaignName) {
    const playerName = playerStats.name;
    const name = maneuver.name;
    const lastAttackResult = await findLastAttack(campaignName);
    const attackEvent = lastAttackResult.attackEvent;
    const attackerName = lastAttackResult.attackerName;

    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): Riposte is an
    // ATTACK-ONLY lane — "when a creature misses you with a melee attack roll"
    // (2014 Combat Superiority; no 2024 maneuver row on disk). A non-attack stamp
    // (save, spell-save, check, …) or a missing rollType is refused — fail-closed,
    // #689 canonical shape, same refusal face as the missing record.
    // S253: token 'no_recent_attack' REUSED (psionicStrikeHandler.js:82 /
    // reactionDebuffHandler.js:577 / interceptionHandler.js:31 fleet twins — the
    // compound missing-record/non-attack-stamp gate).
    if (!isTriggerAttackEvent(attackEvent) || !attackerName) {
        const refusalText = `${name}: No recent attack found. ${name} triggers when a creature misses you with a melee attack roll.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'no_recent_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    // S253: token 'self_attack' REUSED (reactionDamageHandler.js:235 — the
    // attacker-direction twin: attackerName === playerName, byte-identical
    // popup semantics; the PP33 direction-split law is satisfied — this gate
    // IS the attacker direction, not the target-direction self_is_target face).
    if (attackerName === playerName) {
        const refusalText = `${name}: you cannot attack yourself — the triggering attack must come from another creature.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'self_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    // S253: token 'not_target_of_last_attack' REUSED (reactionDamageHandler.js:239/:1515
    // + damageReductionHandler.js:411 + spellThiefHandler.js:154 fleet twins — the
    // exact targetName !== holder check).
    if (lastAttackResult.targetName !== playerName) {
        const refusalText = `You were not the target of the last attack (${lastAttackResult.targetName} was). ${name} only triggers when a creature misses you.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'not_target_of_last_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    // S253: token 'not_a_miss' MINTED — no fleet token names the miss-required
    // blocker: 'attack_missed' (psionicStrikeHandler.js:94 / reactionDamageHandler.js:571
    // / illusorySelfHandler.js:73) is the HIT-required direction ("the last attack
    // missed" blocks hit-lanes); this gate is the mirror (a MISS is owed, the
    // attack did not miss) and the PP33 direction-split law forbids cross-direction
    // reuse. The not_a_X naming follows the fleet pattern (not_a_saving_throw /
    // not_a_weapon_attack / not_a_dexterity_save).
    if (attackEvent.hit !== false) {
        const refusalText = `The last attack against you was not a miss. ${name} triggers only when a creature misses you with a melee attack roll.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'not_a_miss', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    if (attackEvent.weaponType === 'ranged') {
        // S256: token 'attack_was_ranged' REUSED (reactionDamageHandler.js:247 —
        // the fleet ranged-attack blocker twin). Row before the unchanged popup,
        // why rides the popup copy first-letter-lowercased (the S253 idiom above).
        const refusalText = `The last attack was a Ranged attack. ${name} triggers only when a creature misses you with a melee attack roll.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'attack_was_ranged', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    const within5ft = await isWithinRange(playerName, attackerName, 5);
    if (!within5ft) {
        // S256: token 'out_of_range' REUSED (psionicStrikeHandler.js:107 /
        // reactionDamageHandler.js:252 fleet range twins — the adjacent-attacker
        // 5-ft check). why rides the popup copy first-letter-lowercased.
        const refusalText = `${attackerName} is not within 5 feet of you. ${name} requires the attacker to be adjacent.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'out_of_range', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    const combatContext = await getCombatContext(campaignName);
    // MN-017 Defect 2: turn-walk authority is __initiative__.lastAppliedTurnStartCreature
    // ("<round>:<name>", dualWielder/expeditiousRetreat precedent) — cs.activeCreatureName
    // is a ~10s-stale mirror and let Riposte fire on the holder's own turn (live
    // 2026-10-09: gate stamp "7:EvasiveFighter", mirror still "Bandit 1", press FIRED).
    if (isOwnTurn(playerName, campaignName, combatContext)) {
        // S256: token 'reaction_on_own_turn' MINTED — no fleet token names the
        // reaction-timing blocker: 'not_your_turn' (wrathOfTheSeaHandler.js:302)
        // is the BONUS-ACTION direction ("it is NOT your turn" blocks an action
        // that needs your turn); this gate is the mirror (a REACTION may not be
        // used ON your own turn) — the PP33 direction-split law forbids
        // cross-direction reuse. why rides the popup copy first-letter-lowercased.
        const refusalText = `${name} is a Reaction — you cannot use it on your own turn.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'reaction_on_own_turn', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    const identity = riposteAttackIdentity(attackEvent, attackerName);
    if (getRuntimeValue(playerName, RIPOSTE_APPLIED_ATTACK_KEY, campaignName) === identity) {
        // S256: token 'already_riposted_this_attack' MINTED — the per-attack
        // latch blocker has no fleet token: parry's 'already_parry_this_attack'
        // (:938) is the nearest landed sibling (the same per-attack reaction
        // latch, feature-specific naming); the general 'already_used_this_round'
        // / 'already_used_this_turn' name different periods. why rides the
        // popup copy first-letter-lowercased.
        const refusalText = `Reaction already used — you have already riposted this attack roll. Your Reaction is spent until your next turn.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'already_riposted_this_attack', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    const currentRound = combatContext?.round || 1;
    const usedRound = Number(getRuntimeValue(playerName, RIPOSTE_USED_ROUND_KEY, campaignName) ?? 0);
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch coerces to NaN,
    // `NaN === currentRound` is FALSE and the round latch FAILS OPEN (same-round
    // re-use — a DECISION leak, not a NaN write). The ?? 0 default leg is provably
    // finite, so non-finite can ONLY be a corrupt stored bucket. FAIL CLOSED: loud
    // console.error + defect-naming popup (this corrupt face stays console-only —
    // a corrupt store is NOT a rule refusal, so NO W13=A row per the family-law
    // carve-out; no roll, no spend, no stamp), ZERO writes. Bounded: the round-wrap /
    // initiative-roll clear lanes null this key unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[executeActionManeuvers] Refusing Riposte — stored round latch is not a finite number:', playerName, RIPOSTE_USED_ROUND_KEY);
        return { refusal: buildRiposteRefusalPopup(name, `${name} could not be used — its stored round latch is invalid. Nothing was spent.`) };
    }
    if (usedRound === currentRound) {
        // S256: token 'already_used_this_round' REUSED (the fleet round-latch
        // canon — reactionDamageHandler.js:280 / interceptionHandler.js:247 /
        // damageReductionHandler.js:293; the parry twin in this file). why rides
        // the popup copy first-letter-lowercased.
        const refusalText = `You have already used ${name} this round — your Reaction is spent until your next turn.`;
        logFeatureRefusal(campaignName, { featureName: name, characterName: playerName, reason: 'already_used_this_round', why: refusalText.charAt(0).toLowerCase() + refusalText.slice(1) });
        return { refusal: buildRiposteRefusalPopup(name, refusalText) };
    }
    return { attackerName, identity, currentRound };
}

// MN-017: Riposte — trigger-gated reaction. Attack the creature that just
// missed the holder with a melee attack, never resolveTarget.
async function executeRiposteReaction(maneuver, playerStats, campaignName, superiorityDice) {
    const gate = await gateRiposteReaction(maneuver, playerStats, campaignName);
    if (gate.refusal) return gate.refusal;

    const meleeAttacks = filterMeleeAttacks(playerStats.attacks);
    const attack = meleeAttacks.length > 0 ? meleeAttacks[0] : (playerStats.attacks || [])[0];

    if (!attack) {
        // S258 (Class C final sweep, #1298 remainder): Face-D — the press
        // reached the counterattack leg with the trigger satisfied but the
        // holder carries no attack to swing; nothing rolls, spends or stamps
        // (the die spend + both latches sit after this gate). Token
        // 'no_melee_attack_available' REUSED — reactionDamageHandler.js:1151
        // (the fleet no-melee-attack twin; soulOfVengeanceHandler.js:105 same
        // token). Row shape copied byte-exact from the twin; row before the
        // unchanged popup.
        logFeatureRefusal(campaignName, { featureName: maneuver.name, characterName: playerStats.name, reason: 'no_melee_attack_available', why: 'no melee attack available.' });
        return buildRiposteRefusalPopup(maneuver.name, `${maneuver.name}: No melee attack available.`);
    }

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);

    // MN-017 Defect 1 (CLA-266 merged-write pattern): ONE atomic full-store
    // batch arms the die and both latches. Three sequential setRuntimeValue
    // POSTs each race their own snapshot; a stale full-store flush from the
    // reaction attack's miss lane (attackPostProcessing.js) could land between
    // them and drop _Riposte_usedRound while applied survived (live 2026-10-09:
    // same-round re-fire, die spent twice).
    setRuntimeBatch(playerStats.name, {
        pendingRiposteDieValue: dieValue,
        [RIPOSTE_APPLIED_ATTACK_KEY]: gate.identity,
        [RIPOSTE_USED_ROUND_KEY]: gate.currentRound,
    }, campaignName);

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `${playerStats.name} used ${maneuver.name} (Reaction) — melee attack against ${gate.attackerName} after their melee attack missed. ${dieDescription} Superiority Die expended.`,
        targetName: gate.attackerName,
        timestamp: Date.now(),
    };

    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName: gate.attackerName,
        },
        logEntries: [logEntry],
    };
}

// ── Parry Reaction (MN-013) ─────────────────────────────────────────────

// MN-013 Defect 1: reaction-economy round latch on the holder
// (CLA-383 Warding Flare / MN-004 _Commanding_Presence_usedRound latch
// shape, riposte twin at RIPOSTE_USED_ROUND_KEY above) — stamped when the
// die is spent (parry pay), re-armed at round wrap via
// PLAYER_ROUND_LATCH_KEYS (navigationHandlers.js) + Initiative.jsx
// clearPlayerRoundFlags. The triggering hit is marked parried on the
// campaign lastAttack (MA-0341 parryResolved identity shape) so a second
// press can never re-dip the same hit. Refusals are automation_info
// popups + `parry_refused` automation logs (§5 refusal convention):
// no roll, no spend, no stamp, no HP write.
const PARRY_USED_ROUND_KEY = '_Parry_usedRound';

function buildParryRefusal(maneuver, description, reason) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [{
            type: 'automation',
            automationType: 'parry_refused',
            name: maneuver.name,
            reason,
            description,
            timestamp: Date.now(),
        }],
    };
}

// Trigger is RAW "when another creature damages you" — the campaign
// lastAttack must be a resolved HIT that applied damage to the holder
// (target/hit/damageApplied — adjudicated field set), and still un-parried.
function parryTriggerRefusal(lastAttack, playerName) {
    // #803 rollType gate (owner ruling 2026-12-19 :1119 BATCH 2): Parry is an
    // ATTACK-ONLY lane — "when another creature damages you with a melee attack"
    // (2014 Combat Superiority; the 2024 row carries the same attack-only
    // trigger — melee_damage_taken). A non-attack stamp
    // (save, spell-save, check, …) or a missing rollType is refused — fail-closed,
    // #689 canonical shape, same refusal face as the non-qualifying hit.
    if (!isTriggerAttackEvent(lastAttack) || lastAttack.targetName !== playerName || lastAttack.hit !== true || lastAttack.damageApplied !== true) {
        return { reason: 'no_qualifying_hit', message: 'No pending hit is damaging you — this reaction triggers when another creature damages you with a melee attack roll. Nothing spent.' };
    }
    if (lastAttack.parryResolved === true) {
        return { reason: 'already_parry_this_attack', message: 'You have already parried that attack — one parry per triggering hit. Nothing spent.' };
    }
    return null;
}

async function gateParryReaction(maneuver, playerStats, campaignName) {
    const playerName = playerStats.name;
    const combatContext = await getCombatContext(campaignName);
    const currentRound = combatContext?.round || 1;
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record
    // (or absent); the null leg keeps the provably finite 0 default.
    const storedLatch = getRuntimeValue(playerName, PARRY_USED_ROUND_KEY, campaignName);
    const usedRound = storedLatch == null ? 0 : storedLatch.round;
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16): a corrupt stored latch resolves to a
    // non-finite round (a non-record face has no .round),
    // `undefined === currentRound` is FALSE and the round latch FAILS OPEN (same-round
    // re-use — a DECISION leak, not a NaN write). The null-leg 0 default is provably
    // finite, so non-finite can ONLY be a corrupt stored bucket. FAIL CLOSED: loud
    // console.error + defect-naming popup in the lane's popup shape but WITHOUT
    // logEntries — a corrupt store is NOT an already_used_this_round row — ZERO
    // writes (the gate precedes the die roll, spend and stamp). Bounded: the
    // round-wrap / initiative-roll clear lanes null this key unconditionally.
    // Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[executeActionManeuvers] Refusing Parry — stored round latch is not a finite number:', playerName, PARRY_USED_ROUND_KEY);
        return { refusal: { type: 'popup', payload: { type: 'automation_info', name: maneuver.name, description: `${maneuver.name} could not be used — its stored round latch is invalid. Nothing spent.` } } };
    }
    if (usedRound === currentRound) {
        return { refusal: buildParryRefusal(maneuver, `You have already used ${maneuver.name} this round — your Reaction is spent until your next turn. Nothing spent.`, 'already_used_this_round') };
    }
    const lastAttackResult = await findLastAttack(campaignName);
    const refusal = parryTriggerRefusal(lastAttackResult.attackEvent, playerName);
    if (refusal) {
        return { refusal: buildParryRefusal(maneuver, `${maneuver.name}: ${refusal.message}`, refusal.reason) };
    }
    return { currentRound, lastAttack: lastAttackResult.attackEvent };
}

// MN-013 Defect 2: the heal raced attacker-side lastAttack/HP flushes on
// the full-store replace route (playbook §39) — the popup printed the
// restored total while a stale flush reverted the server key. The
// pendingParryHeal seam (attackPostProcessing consume-AFTER-lastAttack-
// flush, consumeParryAcBonus lineage) cannot host this lane:
// processAttackAfterResult runs on PC dice-roll lanes only, and the
// manual press arrives POST-commit (the gate requires damageApplied:true),
// so there is no later flush to ride. Read-modify-write instead: GET
// server-fresh change-data HP, write fresh+reduction in one awaited write
// so the parry lane is the last writer of the freshest value.
async function fetchServerCharacterEntry(playerName, campaignName) {
    try {
        const response = await fetch(`/api/campaigns/${encodeURIComponent(campaignName)}/change-data`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return data?.[playerName] || null;
    } catch (err) {
        console.error('[MN-013 Parry] server-fresh HP read failed:', err);
        return null;
    }
}

async function applyManeuverDamageReduction(playerStats, campaignName, dieValue, modifier) {
    // S227 (#1261): `modifier` is the row-driven resolution from
    // resolveManeuverModifierAbility (validated pre-spend in
    // executeParryReaction) — the retired hardcoded max(STR,DEX) ignored the
    // row's authored ability source. The HP read-modify-write below is
    // unchanged.
    const reduction = dieValue + modifier.mod;
    let description = ` Damage reduced by ${reduction} (${dieValue} + ${modifier.mod} from ${modifier.label} modifier).`;
    const fresh = (await fetchServerCharacterEntry(playerStats.name, campaignName)) || {};
    const storedMaxHp = fresh.hitPoints != null ? fresh.hitPoints : getRuntimeValue(playerStats.name, 'hitPoints', campaignName);
    const storedCurrentHp = fresh.currentHitPoints != null ? fresh.currentHitPoints : getRuntimeValue(playerStats.name, 'currentHitPoints', campaignName);
    const maxHp = storedMaxHp != null ? Number(storedMaxHp) : (storedCurrentHp || 10);
    const currentHp = storedCurrentHp != null ? Number(storedCurrentHp) : 10;
    // Validate-first guard (fixpass#18 NaN-GATE family idiom, healingPoolHandler
    // run2#360 precedent): corrupt HP buckets coerce to NaN through Number()
    // (and the maxHp default leg rides the RAW storedCurrentHp — a corrupt
    // string there is non-finite uncoerced), and the write gate
    // `newHp !== currentHp` is TRUE for NaN (NaN !== NaN) — Math.min with a
    // NaN argument RETURNS NaN into currentHitPoints. The literal default legs
    // (|| 10) are provably finite, so non-finite can ONLY be a corrupt stored
    // bucket. Skip the heal loudly naming the defect — this function has no
    // refusal popup of its own (it returns a description fragment mid-
    // maneuver); the maneuver's other clauses are unaffected. ZERO writes.
    // Finiteness, not typeof.
    if (!Number.isFinite(maxHp) || !Number.isFinite(currentHp)) {
        console.error('[executeActionManeuvers] Skipping damage-reduction heal — stored hitPoints/currentHitPoints are not finite numbers:', playerStats.name)
        return description;
    }
    const newHp = Math.min(maxHp, currentHp + reduction);
    if (newHp !== currentHp) {
        await setRuntimeValue(playerStats.name, 'currentHitPoints', newHp, campaignName);
    }
    description += ` HP restored: ${currentHp} → ${newHp}.`;
    return description;
}

async function executeParryReaction(maneuver, playerStats, campaignName, superiorityDice) {
    // S227 (#1261): the ability source is the ROW's modifierAbility — 2014
    // Parry is DEX-only, 2024 Parry is STR-or-DEX (your choice); the retired
    // hardcoded max(STR,DEX) ignored the row and shipped the wrong source
    // (a DEX-only row would still compute max). Validate BEFORE any
    // store read, roll, spend, or stamp: a row without a valid
    // modifierAbility is corrupt-only → loud refusal, ZERO writes, and NO
    // logEntries (the corrupt-data convention — the corrupt-latch guard
    // below: a corrupt row is NOT a usage-refusal row).
    const modifier = resolveManeuverModifierAbility(maneuver, playerStats);
    if (!modifier) {
        console.error('[executeActionManeuvers] Refusing Parry — the maneuver row authors no valid modifierAbility (never fabricate the ability source):', maneuver.name, maneuver.modifierAbility);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description: `${maneuver.name} could not be used — its row authors no valid modifier ability. Nothing spent.`,
            },
        };
    }

    const gate = await gateParryReaction(maneuver, playerStats, campaignName);
    if (gate.refusal) return gate.refusal;

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName);
    await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);

    // Reaction consumed at pay time — latch stamp awaited BEFORE consumers
    // read (§5: races lose writes; MN-003 stamp-then-await shape).
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerStats.name, PARRY_USED_ROUND_KEY, { round: gate.currentRound, activeCreature: playerStats.name }, campaignName);

    let description = `<b>${maneuver.name}</b> (Reaction)<br/>${dieDescription}`;
    description += await applyManeuverDamageReduction(playerStats, campaignName, dieValue, modifier);

    // Mark the triggering hit parried (MA-0341 parryResolved identity
    // shape) — campaign lastAttack rides its own endpoint, no char-store race.
    await setRuntimeValue('campaign', 'lastAttack', {
        ...gate.lastAttack,
        parryResolved: true,
        parriedBy: playerStats.name,
    }, campaignName);

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `Used ${maneuver.name} as a reaction. ${dieDescription} ${maneuver.description}`,
    };

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [logEntry],
        resolved: true, // ledger #21 Design I — die spent + latch stamped + damage reduced (committed use); charges the reaction
    };
}

export async function executeReactionManeuver(action, playerStats, campaignName, maneuverName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S258 (Class C final sweep, #1298 remainder): Face-D — the press is
        // denied by an exhausted Superiority Dice pool BEFORE the trigger
        // gates or any roll/spend (nothing spent). Token 'no_dice_remaining'
        // REUSED — this file's confirm-spend twin (:80, the same resource and
        // popup-copy family; pinned in confirmSpend.test.js) is the maneuver-
        // specific landed canon; the fleet plain-exhaustion canon
        // 'resource_cost_unavailable' is the resolver-message cost shape and
        // does not apply here. why rides the popup copy, first letter
        // lowercased.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    if (maneuver.effect === 'melee_attack_reaction') {
        return executeRiposteReaction(maneuver, playerStats, campaignName, superiorityDice);
    }

    if (maneuver.effect === 'damage_reduction') {
        return executeParryReaction(maneuver, playerStats, campaignName, superiorityDice);
    }

    // No other reaction executor exists (maneuvers.json reactions are
    // Parry + Riposte only) — spend nothing rather than pay blindly.
    return buildParryRefusal(maneuver, `${maneuver.name}: no reaction executor for effect "${maneuver.effect}" — nothing spent.`, 'no_executor');
}

// ── Commanding Presence Reaction ────────────────────────────────────────

// MN-004: reaction-economy round latch (CLA-383 Warding Flare shape) — stamped
// when the forced save is offered (reaction spent), re-armed at round wrap via
// PLAYER_ROUND_LATCH_KEYS + Initiative.jsx clearPlayerRoundFlags.
const COMMANDING_PRESENCE_LATCH_KEY = '_Commanding_Presence_usedRound';

function commandingPresenceRefuse(playerStats, featureName, campaignName, description, reason) {
    // MN-003 §5: refusals log directly (modal-returning lanes bypass the
    // logEntries flusher), spend nothing, stamp nothing.
    addEntry(campaignName, {
        type: 'automation',
        characterName: playerStats.name,
        automationType: 'commanding_presence_refused',
        name: featureName,
        description,
        reason,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[executeActionManeuvers:log-error]", e); });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: featureName,
            description,
        },
    };
}

// fixpass#542 HP-KEY ALIAS trace — ALIVE, keep (the bucket-hydration ladder).
// `currentHitPoints` is lazily stamped (FIRST HP EVENT ONLY — the CharSheet
// mount seed writes `{hitPoints:max}` alone until then), so a freshly-entered
// bucket can legitimately carry the max key with no current mirror = AT MAX,
// never an invisible 0 (resolvePlayerHpTruth canon, displayCreatureUtils.js;
// the same bucketMax rung resolvePlayerRowHpTruth's owner-ratified rebake law
// uses). `?? 0` is the no-truth-anywhere (hpPending) collapse. Monsters read
// the row instead — the combatSummary row is their HP truth.
function getCommandingPresenceTargetHp(creature) {
    if (creature.type === 'player') {
        return {
            currentHp: getRuntimeValue(creature.name, 'currentHitPoints') ?? getRuntimeValue(creature.name, 'hitPoints') ?? 0,
            maxHp: getRuntimeValue(creature.name, 'hitPoints') ?? 0,
        };
    }
    return { currentHp: creature.currentHp ?? creature.maxHp, maxHp: creature.maxHp };
}

async function collectCommandingPresenceTargets(cs, playerStats, campaignName, rangeFt) {
    const validTargets = [];
    for (const creature of cs.creatures) {
        if (creature.name === playerStats.name) continue;
        if (await isWithinRange(playerStats.name, creature.name, rangeFt)) {
            validTargets.push({ ...creature, ...getCommandingPresenceTargetHp(creature) });
        }
    }
    return validTargets;
}

async function buildCommandingPresenceTargetModal({ action, auto, maneuver, playerStats, campaignName, maneuverName }) {
    const cs = await getCombatContext(campaignName);
    if (!cs || !cs.creatures || cs.creatures.length === 0) {
        // S262 (refusal-row family closure): target-picker denial on the
        // Commanding Presence press lane — combat context absent OR the roster
        // empty means NO creature can be armed. Token 'no_armed_target' REUSED
        // per the bastion precedent (bardicInspirationHandler.js:122 — "no
        // target can be armed, whether combat context is absent or the roster
        // is empty"); the adjacent no-creatures-in-range face is the RANGE-based
        // denial (no_target_in_range) — this face is NOT range-based (the range
        // filter never runs). Lane idiom: commandingPresenceRefuse (the same
        // helper the adjacent face uses). Row before the unchanged popup, nothing spent.
        return commandingPresenceRefuse(playerStats, maneuver.name, campaignName,
            `${maneuver.name}: No creatures available to target.`, 'no_armed_target');
    }

    // BATCH 4 STAY (owner ruling 2026-12-19): rules-defined constant — 2024 PHB
    // Commanding Presence targets "one creature that you can see within 30 feet";
    // the disk row authors reactionRange:'30_ft'.
    const rangeFt = rangeToFeet(auto.reactionRange || '30_ft');
    const validTargets = await collectCommandingPresenceTargets(cs, playerStats, campaignName, rangeFt);

    if (validTargets.length === 0) {
        return commandingPresenceRefuse(playerStats, maneuver.name, campaignName,
            `${maneuver.name}: No creatures within ${rangeFt} feet to target.`, 'no_target_in_range');
    }

    // MN-020: resolve the 'ability' token at prompt time, never bake at collect.
    const saveDc = buildSaveDc(auto, playerStats);
    // BATCH 4 (owner ruling 2026-12-19): 'WIS' STAYS — rules-defined constant,
    // 2024 PHB Commanding Presence "make a Wisdom saving throw". The retired
    // `|| auto.saveType` alias leg was a provably dead dual-reader: this lane's
    // automation is the builder info row, which never carries saveType.
    const saveType = auto.reactionSaveType || 'WIS';

    return {
        type: 'modal',
        modalName: 'commandingPresenceReaction',
        payload: {
            title: `${maneuver.name} — Choose Target`,
            targets: validTargets,
            confirmLabel: 'Force Save',
            confirmIcon: 'fa-wand-sparkles',
            featureDescription: `Target must make a ${saveType} save (DC ${saveDc}) or have Disadvantage on their next attack roll.`,
            description: `You use your Reaction to intimidate a creature within 30 feet.`,
            action: action,
            playerStats: playerStats,
            campaignName: campaignName,
            maneuverName: maneuverName,
            onTargetSelected: async (selectedTargetName) => {
                const result = await executeCommandingPresenceReaction({ ...action, automation: { ...auto, targetName: selectedTargetName } }, playerStats, campaignName, maneuverName);
                return result;
            },
            onSkip: async () => {
                // Skipping declines the reaction — nothing was spent (no latch, no die).
                commandingPresenceRefuse(playerStats, maneuver.name, campaignName,
                    `${playerStats.name} declined ${maneuver.name} — no target chosen, Reaction not used.`, 'declined');
            },
        },
    };
}

// MN-004: registered te channel (targetEffectDefinitions.js `disadvantage_next_attack`,
// folded by contextBuilder-sync and consumed by attackPostProcessing) replaces the old
// `activeConditions 'disadvantage'` write — that phantom string had no consumer folding
// it into attack resolution, so the penalty never applied. One expiration clock removes
// the te at the end of the source's next turn (rounds: 2, MA-0711 codification).
// W16(a) data-threading (owner ruling 2026-12-18): `inflicted` is the DATA ROW's
// reactionEffect token — public/data/2024/maneuvers.json:34 rides the automation row
// as auto.reactionEffect, threaded from executeCommandingPresenceReaction (which
// refuses a token-less row BEFORE any pay — the no-fallback law leaves no code-owned
// default here), so a future data edit is honored instead of silently ignored.
// fixpass#418 log truth (the #416 reactionDamageHandler.applyFailInfliction /
// #417 bonusAttacksHandler.applyHandOfHarmDamage template): the single `inflicted`
// value feeds BOTH the te commit and the condition log row — the registry label is
// the single source of truth for a registered token; for an unregistered token the
// raw value IS the data truth (getEffectDefinition returns undefined for unknown
// keys). With the field threaded that UNREGISTERED leg is pinnable: a row
// authoring a different token drives the te commit, the expiration effectKey and
// the log row end-to-end.
async function applyCommandingPresenceReactionEffect(inflicted, reactionDuration, playerStats, targetName, campaignName) {
    const definition = getEffectDefinition(inflicted);
    const storedEffects = [...(getRuntimeValue('campaign', 'targetEffects', campaignName) || [])];
    const te = {
        effect: inflicted,
        target: targetName,
        source: playerStats.name,
        // BATCH 4 STAY (owner ruling 2026-12-19): rules-defined constant — 2024
        // PHB Commanding Presence "before the end of your next turn"; the disk
        // row authors reactionDuration.
        duration: reactionDuration || 'until_end_of_next_turn',
        appliedRound: getCurrentCombatRound(campaignName),
        timestamp: Date.now(),
    };
    const teIndex = storedEffects.findIndex(
        other => other.effect === inflicted && other.target === targetName && other.source === playerStats.name
    );
    if (teIndex === -1) {
        storedEffects.push(te);
    } else {
        storedEffects[teIndex] = te;
    }
    await writeTargetEffectsBucket(storedEffects, campaignName);

    await addExpiration({ attackerName: playerStats.name, targetName, effects: [
        { type: 'remove_target_effect', effectKey: inflicted, source: playerStats.name },
    ], campaignName, rounds: 2 });

    addEntry(campaignName, {
        type: 'condition',
        characterName: targetName,
        action: 'applied',
        condition: definition ? definition.label : inflicted,
        reason: `${playerStats.name}'s Commanding Presence (failed Wisdom save)`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[executeActionManeuvers:log-error]", e); });

    return ` ${targetName} has Disadvantage on their next attack roll (until the end of ${playerStats.name}'s next turn).`;
}

// MN-004: the die was already spent on the triggering skill check — this reaction
// is free reaction economy (RAW 2024 Battle Master). No rollManeuverDie /
// expendSuperiorityDie / checkSuperiorityDice here; a second expend drained the
// pool by 2 for one maneuver and gated the reaction behind stale dice state.
export async function executeCommandingPresenceReaction(action, playerStats, campaignName, maneuverName) {
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    const featureName = action.name || `${maneuver.name} (Reaction)`;
    const currentRound = getCurrentCombatRound(campaignName);
    // W11(a) single-shape read: the stamp is the { round, activeCreature } record
    // (or absent); the null leg keeps the provably finite 0 default.
    const storedLatch = getRuntimeValue(playerStats.name, COMMANDING_PRESENCE_LATCH_KEY, campaignName);
    const usedRound = storedLatch == null ? 0 : storedLatch.round;
    // Validate-first guard (fixpass⚠#361 NaN-GATE family precedent — corrupt-store
    // FAIL-OPEN LATCH dispatch 2026-12-16; the 9TH site, filed by fixpass⚠#369):
    // this lane originally read the latch with NO coercion at all, so a corrupt
    // stored bucket failed the `=== currentRound` comparison and the round latch
    // FAILED OPEN (same-round re-use — a DECISION leak, not a NaN write). The
    // null-leg 0 default is provably finite, so non-finite can ONLY be a corrupt
    // stored bucket. FAIL CLOSED: loud console.error + defect-naming popup in
    // this lane's popup shape but WITHOUT commandingPresenceRefuse — a corrupt
    // store is NOT an already_used_this_round row (no refusal log line). ZERO
    // writes (the guard precedes the stamp, the save prompt and the log).
    // Bounded: the round-wrap (PLAYER_ROUND_LATCH_KEYS → clearPlayerRoundLatches)
    // and initiative-roll (clearPlayerRoundFlags) clear lanes null this key
    // unconditionally. Finiteness, not typeof.
    if (!Number.isFinite(usedRound)) {
        console.error('[executeActionManeuvers] Refusing Commanding Presence — stored round latch is not a finite number:', playerStats.name, COMMANDING_PRESENCE_LATCH_KEY);
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: featureName,
                description: `${featureName} could not be used — its stored round latch is invalid. Nothing spent.`,
            },
        };
    }
    if (usedRound === currentRound) {
        return commandingPresenceRefuse(playerStats, featureName, campaignName,
            `${featureName} has already been used this round — a Reaction can only be taken once per round. It re-arms when the next round begins.`,
            'already_used_this_round');
    }

    const auto = action.automation || {};
    const targetName = auto.targetName;

    // W16(a) data-threading guard (no-fallback law): the reaction effect token
    // is the DATA ROW's reactionEffect (public/data/2024/maneuvers.json:34,
    // riding the automation row) — no code-owned default survives here. A row
    // without the token FAILS CLOSED before any pay: loud console.error +
    // refusal row + popup, zero writes, no target modal, no save prompt.
    if (!auto.reactionEffect) {
        console.error('[executeActionManeuvers] Refusing Commanding Presence — automation row carries no reactionEffect token:', playerStats.name, featureName);
        return commandingPresenceRefuse(playerStats, featureName, campaignName,
            `${featureName}: the maneuver row defines no reaction effect — nothing spent.`,
            'no_reaction_effect');
    }

    // If no target is pre-set, show a modal to select one
    if (!targetName) {
        return buildCommandingPresenceTargetModal({ action, auto, maneuver, playerStats, campaignName, maneuverName });
    }

    // BATCH 4 STAY (owner ruling 2026-12-19): rules-defined constant — 2024 PHB
    // Commanding Presence "within 30 feet"; the disk row authors reactionRange.
    const rangeFt = rangeToFeet(auto.reactionRange || '30_ft');
    const inRange = await isWithinRange(playerStats.name, targetName, rangeFt);
    if (!inRange) {
        return commandingPresenceRefuse(playerStats, featureName, campaignName,
            `${targetName} is out of range — ${maneuver.name} requires a creature within ${rangeFt} feet.`,
            'no_target_in_range');
    }

    // Stamp BEFORE the forced save is offered: the reaction is spent at this moment,
    // and consumers must observe the latch (MN-003 stamp-then-await shape).
    // W11(a): canonical { round, activeCreature } record shape.
    await setRuntimeValue(playerStats.name, COMMANDING_PRESENCE_LATCH_KEY, { round: currentRound, activeCreature: playerStats.name }, campaignName);

    const saveDc = buildSaveDc(auto, playerStats);
    // BATCH 4 (owner ruling 2026-12-19): 'WIS' STAYS — rules-defined constant
    // ("make a Wisdom saving throw"); the dead `|| auto.saveType` alias leg is
    // retired (the builder info row never carries saveType — one canonical shape).
    const saveType = auto.reactionSaveType || 'WIS';

    const { promise } = createSaveListener(campaignName, { targetName, attackerName: playerStats.name, saveType, saveDc });

    addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: featureName,
        description: `${playerStats.name} used ${maneuver.name} as a Reaction — ${targetName} must make a ${saveType} save (DC ${saveDc}) or have Disadvantage on their next attack roll.`,
        timestamp: Date.now(),
    }).catch((e) => { console.error("[executeActionManeuvers:log-error]", e); });

    const saveResult = await promise;

    let description = `<b>${maneuver.name}</b> (Reaction)<br/>Target: ${targetName}.`;
    if (saveResult.success) {
        description += ` ${targetName} succeeded their ${saveType} save (DC ${saveDc}) — no effect.`;
    } else {
        description += await applyCommandingPresenceReactionEffect(auto.reactionEffect, auto.reactionDuration, playerStats, targetName, campaignName);
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
    };
}
