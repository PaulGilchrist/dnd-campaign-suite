import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { getCurrentCombatRound } from '../../../../services/encounters/combatData.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { getMonsterData } from '../../../npcs/monsterUtils.js';
import { executeGrantAttackManeuver, executeReactionManeuver } from './executeActionManeuvers.js';
import {
    findManeuver,
    checkSuperiorityDice,
    expendSuperiorityDie,
    rollManeuverDie,
    buildManeuverNotFoundPopup,
    buildNoDiceRemainingPopup,
    processManeuverSaveResult,
    buildManeuverSaveDescription,
    filterMeleeAttacks,
} from './combatSuperiorityUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'
import { stampDisengageActionEvent } from '../../common/disengageEvent.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';

function resolveManeuverTargetName(targetInfo) {
    const target = (targetInfo || {}).target;
    return (target && target.name) || null;
}

// W10(a) spend-on-confirm effect set (owner ruling 2026-12-20 B4-4 — the
// BATCH 5 / #821 remainder item 7 shape extended to the residual picker
// siblings): the effects whose RUNNER step opens a picker (rallyChoice /
// baitAndSwitchChoice / sweepingAttackTarget) — their die spend defers to the
// picker's confirm leg (spendSuperiorityDieOnConfirm); the modal payload
// carries expendedDie beside dieValue. Every other effect applies immediately
// (no picker, no cancel face) and keeps the handle-time spend.
const PICKER_EFFECTS = new Set(['temp_hp', 'ac_bonus_and_swap', 'secondary_damage']);

// MN-015: size gate runs BEFORE the die roll so a refusal never expends a die.
async function checkManeuverSizeGate(maneuver, targetName, playerStats, campaignName, auto) {
    if (!targetName || !maneuver.sizeLimit) return null;
    const sizeCheck = await validateSizeLimit(maneuver, targetName, campaignName, playerStats);
    if (sizeCheck.valid) return null;
    return {
        type: 'popup',
        refused: true,
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description: sizeCheck.description,
            automation: auto,
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            description: sizeCheck.description,
        }],
    };
}

// #27 family extension (charter Class-C — the runner-lane Rally twin of
// fixpass#906's gateManeuveringAllies in executeAttackRider.js, which itself
// mirrors the bonus-action lane's canonical gateRallyAllies (MN-016) in
// executeActionManeuvers.js): the rallyChoice picker opens only when an ally
// exists, so this executor gates ally availability BEFORE roll/expend — a
// no-allies click NEVER rolls: no die spent, no "Rolled d8 for X" copy, no
// discard face (the pre-fix face rolled at the roll site and buildRallyModal's
// no-allies branch then discarded the ALREADY-ROLLED die with zero spend and
// zero log — the player saw "you rolled X" then nothing). The predicate is
// the picker's OWN offer set — rallyChoice offers ANY non-self creature (no
// type filter; the maneuvering picker's narrower player-type set belongs to
// that lane's gate, and a narrower set here would refuse a picker that would
// have offered a monster ally). Refusal shape mirrors both gates:
// automation_info popup + ability_use log row (flushed by the existing log
// lane) — no dieValue, no expendedDie, no stamp.
async function gateRallyAllies(maneuver, playerStats, campaignName) {
    if (maneuver.effect !== 'temp_hp') return null;
    const cs = await getCombatContext(campaignName);
    const creatures = cs && cs.creatures ? cs.creatures : [];
    const allies = creatures.filter(c => c.name !== playerStats.name);
    if (allies.length > 0) return null;
    const description = `${maneuver.name}: No allies available to receive Rally.`;
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            description,
        }],
    };
}

export async function executeManeuver(action, playerStats, campaignName, maneuverName) {
    const auto = action.automation;
    const maneuver = await findManeuver(maneuverName, playerStats.rules);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(action.name, maneuverName);
    }

    // MN-003: funnel grant_attack through the single gated executor
    // (executeGrantAttackManeuver: once-per-turn latch + 30-ft range gate +
    // roll/spend + commanderStrikeChoice chooser). One source of truth —
    // the old RUNNER duplicate opened the same modal without any gates.
    if (maneuver.actionType === 'grant_attack') {
        return executeGrantAttackManeuver(action, playerStats, campaignName, maneuverName);
    }

    // S232 (#1270): funnel damage_reduction (Parry) through the single gated
    // reaction executor (executeReactionManeuver → executeParryReaction: the
    // melee-damage trigger gate + reaction-economy round latch + one-parry-
    // per-hit stamp + server-fresh HP read-modify-write). One source of truth
    // — the old RUNNER duplicate applied the reduction with NO trigger gate,
    // so the modal "Use" flow parried with no qualifying hit at all (the book:
    // Parry is a REACTION — "when another creature damages you with a melee
    // attack"). Same MN-003 shape as the grant_attack funnel above. The
    // effect's internals (modifierAbility resolution, corrupt-row refusal,
    // NaN guard, economy) live in the reaction lane — pinned in
    // executeActionManeuvers.parry.mn013; the funnel leg is pinned in
    // combatSuperiorityHandlerManeuver-modals.
    if (maneuver.effect === 'damage_reduction') {
        return executeReactionManeuver(action, playerStats, campaignName, maneuverName);
    }

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S262 (refusal-row family closure — Class C family extension): the
        // RUNNER press-time exhaustion gate is a genuine Face-D denial — economy
        // exhausted AT PRESS, before the roll/spend (both sit below; the
        // grant_attack/damage_reduction funnels above already returned). Token
        // 'no_dice_remaining' REUSED — the maneuver lane's landed confirm-spend
        // twin (executeActionManeuvers.js:80) + the S258 reaction pool-0 gate;
        // why rides the popup copy first-letter-lowercased. Row before the
        // unchanged popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = resolveManeuverTargetName(targetInfo);

    // Pre-spend gate chain (MN-015 die economy — every gate runs BEFORE the
    // die roll, so a refusal never expends a die): size → allies → riposte
    // attack. Each gate's own rationale lives on gatePreSpendRefusal.
    const preSpendRefusal = await gatePreSpendRefusal(maneuver, targetName, playerStats, campaignName, auto);
    if (preSpendRefusal) return preSpendRefusal;

    const { dieValue, dieDescription, expendedDie, superiorityDieSize } = rollManeuverDie(maneuver, playerStats, campaignName, auto.dieExpression);
    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-19 BATCH 5, #821 remainder
    // item 7; extended to the bait/sweeping picker faces by owner ruling
    // 2026-12-20 B4-4): every PICKER_EFFECTS row opens a picker — the open leg
    // rolls (the modal displays the face) but spends NOTHING; the spend intent
    // transports via the step ctx's expendedDie into the modal payload and the
    // picker's confirm leg (spendSuperiorityDieOnConfirm) is the ONE spend
    // leg, so a cancelled pick wastes nothing. Every other effect applies
    // immediately (no picker, no cancel face) and keeps the handle-time spend.
    if (!PICKER_EFFECTS.has(maneuver.effect)) {
        await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);
    }

    let description = `${maneuver.name}: ${dieDescription}`;

    if (targetName && !NO_TARGET_SUFFIX_EFFECTS.has(maneuver.effect)) {
        description += ` Target: ${targetName}.`;
    }

    if (maneuver.damageBonus) {
        description += ` Added ${dieValue} to the damage roll.`;
        description += await applyDamageBonusRider({ maneuver, targetName, dieValue, playerStats, campaignName });
    }

    if (maneuver.saveType && targetName) {
        description += await runManeuverSave(maneuver, auto, targetName, playerStats, campaignName);
    }
    else if (maneuver.saveType) {
        const saveDc = buildSaveDc(auto, playerStats);
        description += buildManeuverSaveDescription(maneuver, saveDc);
    }

    const stepOutcome = await runManeuverSteps(description, maneuver, { auto, targetName, dieValue, dieDescription, superiorityDieSize, expendedDie, playerStats, campaignName });
    description = stepOutcome.description;
    if (stepOutcome.result) return stepOutcome.result;

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description,
    };

    return {
        type: 'popup',
        effect: maneuver.effect,
        dieValue,
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
            automation: auto,
        },
        logEntries: [logEntry],
    };
}

// Ordered maneuver effect steps — first match appends/returns, multiple
// text-append steps may run for one maneuver (mirrors the original if chain).
const RUNNER_STEPS = [
    {
        test: m => m.effect === 'next_attack_advantage' || m.effect === 'distracting_strike_advantage',
        run: (m, d, ctx) => applyNextAttackAdvantage(m, ctx.targetName, ctx.playerStats, ctx.campaignName),
    },
    {
        test: m => m.effect === 'ally_movement',
        run: () => ` An ally can use its Reaction to move up to half its Speed without provoking Opportunity Attacks.`,
    },
    {
        test: m => m.effect === 'ac_bonus_and_swap',
        run: async (m, d, ctx) => buildBaitAndSwitchModal({
    maneuver: m,
    // Modal UI copy, NOT a flushed row — keeps the declarative effect text
    // (the sibling's landed #26 shape pins this same split; the picker UI
    // describes what choosing will grant).
    description: d + ` You or an ally gains +${ctx.dieValue} AC until the start of your next turn.`,
    // #26 honesty (owner ruling 2026-12-20 W-LOGFAMILY, the #866 precedent —
    // Class-C family extension of the executeActionManeuvers.js
    // bait-and-switch twin, fixpass#881): the OPEN row carries NO declarative
    // effect claim — the row flushes while the picker is open, BEFORE the
    // maneuver resolves (a cancelled pick gains nothing and spends nothing).
    // Picker-instruction wording; the confirm leg's grant row
    // (executeBaitAndSwitchChoice, combatSuperiorityUtils.js) records what
    // landed.
    logDescription: d + ` Choose yourself or a willing ally to gain +${ctx.dieValue} AC until the start of your next turn.`,
    dieValue: ctx.dieValue,
    expendedDie: ctx.expendedDie,
    playerStats: ctx.playerStats,
    campaignName: ctx.campaignName,
}),
    },
    {
        test: m => m.effect === 'ac_bonus_disengage',
        run: async (m, d, ctx) => {
            await setRuntimeValue(ctx.playerStats.name, 'baitAndSwitchActive', true, ctx.campaignName);
            await setRuntimeValue(ctx.playerStats.name, 'baitAndSwitchBonus', ctx.dieValue, ctx.campaignName);
            await setRuntimeValue(ctx.playerStats.name, 'baitAndSwitchSource', m.name, ctx.campaignName);
            await addExpiration({ attackerName: ctx.playerStats.name, targetName: ctx.playerStats.name, effects: [
                { type: 'bait_and_switch_clear' }
            ], campaignName: ctx.campaignName, rounds: undefined, expireOnCreatureName: ctx.playerStats.name });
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
            const storedEffects = getRuntimeValue('campaign', 'targetEffects', ctx.campaignName) || [];
            await writeTargetEffectsBucket([
                ...storedEffects,
                { target: ctx.playerStats.name, source: m.name, effect: 'no_opportunity_attacks', value: null, duration: 'until_start_of_next_turn' },
            ], ctx.campaignName);
            addExpiration({ attackerName: ctx.playerStats.name, targetName: ctx.playerStats.name, effects: [
                { type: 'remove_target_effect', effectKey: 'no_opportunity_attacks', source: m.name, target: ctx.playerStats.name },
            ], campaignName: ctx.campaignName, rounds: undefined, expireOnCreatureName: ctx.playerStats.name });
            // PP173/#402 Wave 19: Evasive Footwork's RAW is "take the Disengage
            // action" (maneuvers.json ac_bonus_disengage) — stamp the
            // Disengage-action EVENT alongside the state writes above (the
            // baitAndSwitch AC trio + the B4-7b no_opportunity_attacks te;
            // common/disengageEvent.js — the 2024 Sentinel Guardian disjunct's
            // read path). The pending-prompt seam; the bonus-action seam in
            // executeActionManeuvers.js stamps identically.
            stampDisengageActionEvent({ creatureName: ctx.playerStats.name, sourceName: m.name, campaignName: ctx.campaignName });
            return ` You take the Disengage action and gain +${ctx.dieValue} AC until the start of your next turn.`;
        },
    },
    {
        // S245 (#1281) — 2014 Evasive Footwork (the 5e maneuvers.json row):
        // BOOK: "When you move, you can expend one superiority die, rolling the
        // die and adding the number rolled to your AC until you stop moving."
        // A MOVEMENT-attached AC bonus — no action, no bonus action, NO
        // Disengage (the 2024 ac_bonus_disengage twin is a DIFFERENT mechanic:
        // bonus action + Disengage + AC-until-start-of-next-turn). The AC
        // bonus rides the app's canonical temporary-AC surface (the
        // baitAndSwitch trio — consumed by contextBuilder-sync/map +
        // hitResolution + the CharSummary AC badge, which renders the maneuver
        // name from baitAndSwitchSource). The clear clock is the
        // creature-anchored bait_and_switch_clear (fires at the holder's next
        // turn start) — the SHORTEST observable automatic seam the app has for
        // a self-stamped effect: the app has NO turn-end consumer for holder
        // effects (the CLA-198 turnStartEffects precedent), and the book's
        // "until you stop moving" boundary is a GM-observed event with no app
        // observer (no movement-stop seam exists — turnState.hasMoved is a
        // one-way per-turn latch). The description carries the BOOK's duration
        // wording verbatim; the enforcement envelope is documented here.
        test: m => m.effect === 'ac_bonus_while_moving',
        run: async (m, d, ctx) => {
            await setRuntimeValue(ctx.playerStats.name, 'baitAndSwitchActive', true, ctx.campaignName);
            await setRuntimeValue(ctx.playerStats.name, 'baitAndSwitchBonus', ctx.dieValue, ctx.campaignName);
            await setRuntimeValue(ctx.playerStats.name, 'baitAndSwitchSource', m.name, ctx.campaignName);
            await addExpiration({ attackerName: ctx.playerStats.name, targetName: ctx.playerStats.name, effects: [
                { type: 'bait_and_switch_clear' }
            ], campaignName: ctx.campaignName, rounds: undefined, expireOnCreatureName: ctx.playerStats.name });
            return ` You add ${ctx.dieValue} to your AC until you stop moving.`;
        },
    },
    {
        test: m => m.effect === 'advantage_and_damage',
        run: (m, d, ctx) => applyAdvantageAndDamage(m, ctx.targetName, ctx.dieValue, ctx.playerStats, ctx.campaignName),
    },
    {
        test: m => m.effect === 'dash_and_damage',
        run: async (m, d, ctx) => {
            await setRuntimeValue(ctx.playerStats.name, 'lungingAttackDieValue', ctx.dieValue, ctx.campaignName);
            return ` You take the Dash action. Add ${ctx.dieValue} to the damage roll of your next melee hit this turn.`;
        },
    },
    {
        test: m => m.effect === 'temp_hp',
        run: (m, d, ctx) => buildRallyModal({
    maneuver: m,
    playerStats: d,
    campaignName: ctx.dieValue,
    dieValue: ctx.playerStats,
    expendedDie: ctx.expendedDie,
    rallyAllies: ctx.campaignName,
}),
    },
    {
        test: m => m.effect === 'melee_attack_reaction',
        run: (m, d, ctx) => runRiposte({ maneuver: m, auto: ctx.auto, description: d, targetName: ctx.targetName, dieValue: ctx.dieValue, superiorityDieSize: ctx.superiorityDieSize, playerStats: ctx.playerStats, campaignName: ctx.campaignName }),
    },
    {
        test: m => m.effect === 'secondary_damage',
        run: (m, d, ctx) => runSweepingAttack({ maneuver: m, auto: ctx.auto, dieDescription: ctx.dieDescription, dieValue: ctx.dieValue, expendedDie: ctx.expendedDie, targetName: ctx.targetName, playerStats: ctx.playerStats, campaignName: ctx.campaignName }),
    },
    {
        test: m => m.effect === 'attack_roll_bonus',
        run: (m, d, ctx) => ` Add ${ctx.dieValue} to the attack roll.`,
    },
    {
        test: m => m.actionType === 'skill_check',
        run: (m, d, ctx) => ` Add ${ctx.dieValue} to the ability check.`,
    },
];

async function runManeuverSteps(description, maneuver, ctx) {
    for (const step of RUNNER_STEPS) {
        if (!step.test(maneuver)) continue;
        const outcome = await step.run(maneuver, description, ctx);
        if (typeof outcome === 'string') {
            description += outcome;
        } else if (outcome) {
            return { description, result: outcome };
        }
    }
    return { description };
}

async function applyNextAttackAdvantage(maneuver, targetName, playerStats, campaignName) {
    let description = ` The next attack against ${targetName || 'the target'} by an ally has Advantage.`;
    if (targetName) {
        const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
        const newEffect = {
            target: targetName,
            source: playerStats.name,
            effect: 'distracting_strike_advantage',
            value: null,
            duration: 'until_end_of_turn',
        };
        await writeTargetEffectsBucket([...storedEffects, newEffect], campaignName);
    }
    return description;
}

async function applyAdvantageAndDamage(maneuver, targetName, dieValue, playerStats, campaignName) {
    await setRuntimeValue(playerStats.name, 'feintingAttackDieValue', dieValue, campaignName);
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    // B5-11 canonical read (#889 family completion — the Feinting-Attack twin
    // of the weaponMasteryHandler Vex/Sap stamps): threaded campaignName. The
    // unthreaded read resolved the constant 1 (combatData.js:80/:113 —
    // getCombatSummary(undefined) is null) and persisted a wrong appliedRound
    // into the te row from round 2 onward.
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
}

// Effects that carry no explicit target suffix in the maneuver description.
const NO_TARGET_SUFFIX_EFFECTS = new Set([
    'ac_bonus_disengage',
    'ac_bonus_and_swap',
    'ac_bonus_while_moving',
    'dash_and_damage',
]);

// MN-012: attack riders used from the pending-prompt path
// ("Combat Superiority — Use Maneuver") have no pipeline consumer for
// the rolled die — apply it to the target directly (CLA-192 pattern:
// await applyDamageToTarget and let it log hp_change).
async function applyDamageBonusRider({ maneuver, targetName, dieValue, playerStats, campaignName }) {
    if (!(maneuver.actionType === 'attack_rider' && targetName)) return '';
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    if (!lastAttack?.hit) return '';
    const cs = await getCombatContext(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    // No-fallback law (charter Class A — the #1098/#1106/#1112 attack-lane
    // family, MN-012): the retired `|| 'force'` tail was a SILENT fabrication
    // on a game-value path — the applyDamageToTarget type array AND the
    // 'takes N force damage' claim (popup + log row alike) were invented from
    // nothing. RAW: the maneuver's die rides the ATTACK's damage roll ("Add
    // the Superiority Die to the attack's damage roll" — 2024/maneuvers.json
    // Menacing Attack), so lastAttack.damageType is the authored source
    // (census 2026-12-22: the attack pipeline stamps damageType beside the
    // roll); the maneuver-row leg reads the DISK shape `maneuver.automation
    // ?.damageType` (fixpass#1165, S101 — the #1150[a]/#1164 read shape; the
    // retired top-level read matched NO disk shape). Census (2026-12-22,
    // re-verified at current bytes): 2024/maneuvers.json = 20 rows, ZERO
    // carry a top-level damageType, ZERO carry `automation`, ZERO carry
    // `automation.damageType` (Menacing Attack authors none) — on current
    // disk the leg is a faithful belt for a future authored row and the
    // chain resolves from the pipeline-stamped lastAttack (never a
    // fabrication). Validate-first, first non-empty string wins (the #1106
    // runSweepingAttack chain shape).
    // A typeless HIT row is corrupt-only → refuse LOUDLY BEFORE the damage
    // application: no fabricated type, zero writes, zero claims — the
    // maneuver's other clauses (save, condition) are unaffected. Console-only,
    // NO W13=A refusal row: this lane spends the die at handle time
    // ('frightened' ∉ PICKER_EFFECTS), so the refusal row's hardcoded
    // "Nothing spent." would be a FALSE claim, and refusalLog.js routes
    // fabricate-ban guards console-only — the family's NaN-guard precedent
    // (the reaction lane's applyManeuverDamageReduction: mid-maneuver
    // description fragment: loud error + skip + zero writes).
    const dmgType = [lastAttack.damageType, maneuver.automation?.damageType].find((t) => typeof t === 'string' && t.trim() !== '');
    if (!dmgType) {
        console.error(`[MN-012] Refusing damage-bonus rider "${maneuver.name}" — neither lastAttack nor the maneuver row carries a damageType (never fabricate):`, targetName);
        return '';
    }
    const applyResult = await applyDamageToTarget(cs, targetName, dieValue, [dmgType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
    // fixpass#669 (INTERCEPT-BLIND face class — the #667 template): the old
    // `applyResult && applyResult.finalDamage > 0` read the DECOY `finalDamage: 0`
    // the interceptors stamp onto an INTERCEPTED row (applyDamage.js:852 — the
    // applied amount rides damageDealt on EVERY intercept row), so the
    // pending-prompt rider's 'takes N damage' sentence vanished for damage the
    // engine HAD applied (the feature intercepted the drop-to-0, not the
    // application). Honest read: resolveAppliedDamage — damageDealt on intercept,
    // null on refusal (loud engine contract), the applied number otherwise.
    const finalDamage = resolveAppliedDamage(applyResult, applyResult?.intercepted);
    if (finalDamage > 0) {
        return ` ${targetName} takes ${finalDamage} ${dmgType} damage.`;
    }
    return '';
}

async function runManeuverSave(maneuver, auto, targetName, playerStats, campaignName) {
    const saveDc = buildSaveDc(auto, playerStats);
    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerStats.name,
        saveType: maneuver.saveType,
        saveDc,
    });

    const saveResult = await promise;
    const success = saveResult.success;

    let description = ` Target made ${maneuver.saveType} save DC ${saveDc}: ${success ? 'Success' : 'Failure'}.`;
    description += await processManeuverSaveResult({ maneuver, targetName, saveDc, success, playerStats, campaignName });
    return description;
}

async function buildBaitAndSwitchModal({ maneuver, description, logDescription, dieValue, expendedDie, playerStats, campaignName }) {
    const cs = await getCombatContext(campaignName);
    const allies = cs?.creatures?.filter(c =>
        c.name !== playerStats.name
    ) || [];
    const options = [
        { label: `Myself (${playerStats.name})`, value: playerStats.name },
        ...allies.map(a => ({ label: a.name, value: a.name })),
    ];
    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        // #26 honesty: the OPEN row carries picker-instruction wording, never
        // a declarative effect claim (the sibling executeActionManeuvers.js
        // bait-and-switch twin carries the same ruling); the confirm leg's
        // grant row (executeBaitAndSwitchChoice) records what landed.
        description: logDescription,
    };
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
        logEntries: [logEntry],
    };
}

async function buildRallyModal({
    maneuver,
    playerStats: description,
    campaignName: dieValue,
    dieValue: playerStats,
    expendedDie,
    rallyAllies: campaignName,
}) {
    const fighterLevel = playerStats.level || 1;
    const extraHpRaw = maneuver.extraHpExpression
        ? evaluateAutoExpression(maneuver.extraHpExpression, playerStats)
        : Math.floor(fighterLevel / 2);
    const extraHp = typeof extraHpRaw === 'number' ? Math.floor(extraHpRaw) : Math.floor(fighterLevel / 2);
    const totalHp = dieValue + extraHp;
    const cs = await getCombatContext(campaignName);
    const allies = cs?.creatures?.filter(c => c.name !== playerStats.name) || [];
    if (allies.length === 0) {
        // Defensive safety-net only: the pre-roll gateRallyAllies at the roll
        // site already refuses a no-allies board BEFORE the roll (#27
        // family extension of fixpass#906). This face can fire only if a
        // concurrent creature removal lands between the gate's combat-context
        // read and this re-read. Same refusal shape as the gate (Class-D row
        // honesty — same row class, same stamps): honest popup + ability_use
        // log row, no dieValue/expendedDie claims.
        const description = `${maneuver.name}: No allies available to receive Rally.`;
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description,
            },
            logEntries: [{
                type: 'ability_use',
                characterName: playerStats.name,
                abilityName: maneuver.name,
                description,
            }],
        };
    }
    const allyOptions = allies.map(a => ({ label: a.name, value: a.name }));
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

// fixpass#910 census item 1 (charter Class-C — mirror the executeActionManeuvers.js
// Riposte twin's pre-roll no-attack gate: executeRiposteReaction refuses
// "No melee attack available." BEFORE rollManeuverDie/expendSuperiorityDie).
// melee_attack_reaction ∉ PICKER_EFFECTS, so this lane rolls AND spends at
// handle time (the dispatcher's roll/spend legs run BEFORE runRiposte) — the
// old in-step no-attack popup discarded an ALREADY-SPENT die (worse than
// discard: the player paid a resource for nothing). The attack-presence gate
// fires BEFORE the roll/spend (gateRallyAllies #27 / checkManeuverSizeGate
// MN-015 gate-at-handle shape): refusal face = automation_info popup +
// ability_use log row (flushed by the existing log lane) — no dieValue, no
// expendedDie, no stamp. The attack selection is the twin's OWN predicate
// (melee first, any-attack fallback), shared with runRiposte below so gate
// and step can never disagree.
function findRiposteAttack(playerStats) {
    const meleeAttacks = filterMeleeAttacks(playerStats.attacks);
    return meleeAttacks.length > 0 ? meleeAttacks[0] : (playerStats.attacks || [])[0];
}

function gateRiposteAttack(maneuver, playerStats) {
    if (maneuver.effect !== 'melee_attack_reaction') return null;
    if (findRiposteAttack(playerStats)) return null;
    const description = `${maneuver.name}: No melee attack available.`;
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            description,
        }],
    };
}

// S227 (#1261): the pre-spend gate chain consolidated into ONE seam (the
// complexity ceiling — each inline gate added a branch to executeManeuver;
// the chain's contract is identical: MN-015 die economy, every gate runs
// BEFORE the die roll so a refusal never expends a die). Gate logic and
// order unchanged — size → allies → riposte attack. (S232 #1270: the
// damage-reduction modifier-ability gate left this chain when damage_reduction
// funneled to the gated reaction executor — executeParryReaction validates
// the row's modifierAbility itself, pre-spend.)
async function gatePreSpendRefusal(maneuver, targetName, playerStats, campaignName, auto) {
    // MN-015: size gate runs BEFORE the die roll so a refusal never expends a die.
    const sizeRefusal = await checkManeuverSizeGate(maneuver, targetName, playerStats, campaignName, auto);
    if (sizeRefusal) return sizeRefusal;

    // #27 (charter Class-C family extension — the runner-lane Rally twin of
    // fixpass#906's gateManeuveringAllies): ally gate BEFORE the die roll
    // (Rally MN-016 gateRallyAllies shape) — the rallyChoice picker offers a
    // non-self ally; with none on the board the lane refuses without rolling,
    // spending, or stamping.
    const allyRefusal = await gateRallyAllies(maneuver, playerStats, campaignName);
    if (allyRefusal) return allyRefusal;

    // fixpass#910 census item 1 (charter Class-C — the runner-lane Riposte twin
    // of executeActionManeuvers.js executeRiposteReaction's pre-roll no-attack
    // gate): melee_attack_reaction ∉ PICKER_EFFECTS, so the die is rolled AND
    // spent at handle time below — the no-attack refusal must fire BEFORE the
    // roll/spend, or the player wastes an already-spent die on "No melee
    // attack available." (the pre-fix face rolled + spent at the roll site and
    // runRiposte's no-attack popup then discarded the SPENT die).
    return gateRiposteAttack(maneuver, playerStats);
}

async function runRiposte({ maneuver, auto, description, targetName, dieValue, superiorityDieSize, playerStats, campaignName }) {
    await setRuntimeValue(playerStats.name, 'pendingRiposteDieValue', dieValue, campaignName);

    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const riposteTarget = lastAttack?.attackerName || targetName;

    if (riposteTarget && riposteTarget !== targetName) {
        description = description.replace(`Target: ${targetName}.`, `Target: ${riposteTarget}.`);
    }

    // gateRiposteAttack (dispatcher, BEFORE the roll/spend) guarantees an
    // attack exists on this lane — the no-attack refusal face lives there,
    // not here (the old in-step popup discarded the ALREADY-SPENT die:
    // fixpass#910 census item 1). Same predicate as the gate, so the two can
    // never disagree.
    const attack = findRiposteAttack(playerStats);

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description,
    };
    const popupPayload = {
        type: 'automation_info',
        name: maneuver.name,
        description,
        automation: auto,
    };
    return {
        type: 'attack_roll',
        payload: {
            attack,
            targetName: riposteTarget,
        },
        context: {
            superiorityDieValue: dieValue,
            superiorityDieSize: superiorityDieSize,
            baseDamageFormula: attack.damage,
            baseDamageType: attack.damageType,
        },
        logEntries: [logEntry],
        popup: popupPayload,
    };
}

// MN-018: Sweeping Attack must offer a real chooser for a creature within
// 5 feet of the ORIGINAL target and re-use the ORIGINAL attack roll vs that
// creature's AC. The die is rolled above but NOT spent (W10(a) spend-on-
// confirm — owner ruling 2026-12-20 B4-4: the spend intent rides the payload
// to the picker's confirm leg, spendSuperiorityDieOnConfirm). Stash the pending
// payload (RAW combatants — CLA-326 crash lesson) so executeSweepingAttack
// can run the AC test + apply damage on confirm — it re-reads the stash
// FRESH at confirm (the ruling's confirm-re-read leg; the stash dieValue is
// the displayed, consumed face). No phantom damage claim.
async function runSweepingAttack({ maneuver, auto, dieDescription, dieValue, expendedDie, targetName, playerStats, campaignName }) {
    const cs = await getCombatContext(campaignName);
    const lastAttack = (await getRuntimeValue('campaign', 'lastAttack', campaignName)) || {};
    // No-fallback law (charter Class A — the #1045/#1098 attack-lane family,
    // MN-018): RAW (2024/maneuvers.json Sweeping Attack) sources the type from
    // the ORIGINAL attack ("The damage type is the same as the original
    // attack") — lastAttack.damageType is the authored source (census
    // 2026-12-22: the attack pipeline stamps damageType beside the roll;
    // every equipment.json weapon declares damage_type). The second leg reads
    // the DISK shape `maneuver.automation?.damageType` (fixpass#1165, S101 —
    // the #1150[a]/#1164 read shape; the retired top-level read matched NO
    // disk shape). Census (2026-12-22, re-verified at current bytes):
    // 2024/maneuvers.json = 20 rows, ZERO carry a top-level damageType, ZERO
    // carry `automation`, ZERO carry `automation.damageType` (the Sweeping
    // Attack row authors none) — on current disk the leg is a faithful belt
    // for a future authored row and the chain resolves from the
    // pipeline-stamped lastAttack (never a fabrication). The retired tail
    // `(console.error(...), 'Slashing')` was LOUD-BUT-FABRICATING: it logged
    // the defect and then still fabricated a type into the stash + chooser
    // payload + confirm-leg damage. Validate-first: an unresolvable pair is
    // corrupt-only — refuse LOUDLY with the press-facing idiom (console.error
    // + refusal row + popup), ZERO fabricated writes (no stash, no chooser,
    // no damage; the die is unspent — 'secondary_damage' ∈ PICKER_EFFECTS).
    const damageType = [lastAttack.damageType, maneuver.automation?.damageType].find((t) => typeof t === 'string' && t.trim() !== '');
    if (!damageType) {
        console.error('[MN-018] Refusing Sweeping Attack — neither lastAttack nor the maneuver row carries a damageType (never fabricate):', targetName);
        logFeatureRefusal(campaignName, { featureName: maneuver.name, characterName: playerStats.name, reason: 'damage_type_missing', why: "the original attack's damage type could not be resolved" });
        return {
            type: 'popup',
            payload: {
                type: 'automation_info',
                name: maneuver.name,
                description: `${maneuver.name}: the original attack's damage type could not be resolved — no secondary damage. Nothing spent.`,
            },
        };
    }
    const attackBonus = lastAttack.bonus || 0;
    const originalTotal = lastAttack.total ?? attackBonus;
    const originalD20Roll = lastAttack.d20Roll ?? (originalTotal - attackBonus);

    const candidates = (cs?.creatures || []).filter(c =>
        c.name !== targetName && c.name !== playerStats.name
    );
    const rawSecondary = [];
    for (const c of candidates) {
        // 5 ft of the original target gate (gridless resolves LENIENT per §7).
        const ok = await isWithinRange(targetName, c.name, 5);
        if (ok) rawSecondary.push(c);
    }

    if (rawSecondary.length === 0) {
        const desc = `${maneuver.name}: ${dieDescription} No other creature is within 5 feet of ${targetName || 'the original target'}.`;
        return {
            type: 'popup',
            payload: { type: 'automation_info', name: maneuver.name, description: desc, automation: auto },
            logEntries: [{ type: 'ability_use', characterName: playerStats.name, abilityName: maneuver.name, description: desc }],
        };
    }

    await setRuntimeValue(playerStats.name, 'pendingSweepingAttack', {
        dieValue,
        damageType,
        primaryTarget: targetName,
        targetName,
        originalTotal,
        originalD20Roll,
        attackBonus,
        secondaryTargets: rawSecondary,
    }, campaignName);

    const chooserDescription = `${maneuver.name}: ${dieDescription} Choose a creature within 5 feet of ${targetName || 'the original target'} — the original attack roll (${originalTotal}) is reused against its AC; if it would hit, it takes ${dieValue} ${damageType} damage.`;

    return {
        type: 'modal',
        modalName: 'sweepingAttackTarget',
        payload: {
            playerStats,
            campaignName,
            // W10(a) die-value transport (owner ruling 2026-12-20 B4-4):
            // the rolled face + the spend intent ride the picker payload to
            // the confirm leg (spendSuperiorityDieOnConfirm) — no re-roll at
            // confirm; the displayed face IS the consumed face. The
            // pendingSweepingAttack stash carries the roll data for
            // executeSweepingAttack's fresh confirm-time re-read.
            dieValue,
            expendedDie,
            maneuverName: maneuver.name,
            damageType,
            primaryTarget: targetName,
            targetName,
            secondaryTargets: rawSecondary,
            description: chooserDescription,
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            // No spend claim at open (owner ruling 2026-12-20 B4-4 — the #866
            // Commander's Strike precedent): the row flushes while the picker
            // is open and the die is NOT yet spent; the confirm leg's outcome
            // rows (executeSweepingAttack) record what actually landed.
            description: `${maneuver.name}: ${dieDescription}`,
        }],
    };
}

const SIZE_ORDER = ['Fine', 'Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
const SIZE_LIMIT_LABELS = {
    large_or_smaller: 'Large or smaller',
    medium_or_smaller: 'Medium or smaller',
    one_size_larger: 'up to one size larger than you',
};

function resolveMaxSizeIndex(sizeLimit, playerStats) {
    if (sizeLimit === 'large_or_smaller') {
        return SIZE_ORDER.indexOf('Large');
    }
    if (sizeLimit === 'medium_or_smaller') {
        return SIZE_ORDER.indexOf('Medium');
    }
    if (sizeLimit === 'one_size_larger') {
        return SIZE_ORDER.indexOf(playerStats?.size || 'Medium') + 1;
    }
    return null;
}

export async function validateSizeLimit(maneuver, targetName, campaignName, playerStats) {
    if (!maneuver.sizeLimit || !targetName) return { valid: true };
    const maxAllowed = resolveMaxSizeIndex(maneuver.sizeLimit, playerStats);
    if (maxAllowed == null) return { valid: true };
    const cs = await getCombatContext(campaignName);
    if (!cs) return { valid: true };
    const target = cs.creatures?.find(c => c.name === targetName);
    if (!target) return { valid: true };
    // MN-015: monsters.json is the size ground truth (suffix-strip 'Hill Giant 1' -> 'Hill Giant',
    // getMonsterData pattern from knowEnemyHandler/spellGates resolveHumanoids); fall back to
    // target.size (combatSummary, populated by encounterToInitiative for EB joins).
    const monsterData = await getMonsterData(targetName, null);
    const targetSize = monsterData?.size || target.size || 'Medium';
    const targetSizeIndex = SIZE_ORDER.indexOf(targetSize);
    if (targetSizeIndex > maxAllowed) {
        const sizeLabel = SIZE_LIMIT_LABELS[maneuver.sizeLimit];
        return {
            valid: false,
            description: `${maneuver.name}: Target is ${targetSize} (too large — only ${sizeLabel} affected).`,
        };
    }
    return { valid: true };
}
