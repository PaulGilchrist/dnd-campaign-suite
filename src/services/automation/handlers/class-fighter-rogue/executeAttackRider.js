import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { resolveTarget } from '../../common/targetResolver.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { addExpiration } from '../../../rules/effects/expirations.js';
import { addEntry } from '../../../ui/logService.js';
import { getManeuversForRules } from './combatSuperiorityQueries.js';
import {
    checkSuperiorityDice,
    expendSuperiorityDie,
    rollManeuverDie,
    buildManeuverNotFoundPopup,
    buildNoDiceRemainingPopup,
    processManeuverSaveResult,
    buildManeuverSaveDescription,
} from './combatSuperiorityUtils.js';
import { validateSizeLimit } from './executeManeuver.js';
import { resolveAppliedDamage } from '../../../../hooks/combat/handlers/damageHandlerUtils.js';
import { writeTargetEffectsBucket } from '../../../combat/conditions/targetEffectsBucket.js'

// fixpass#327 (PP96 deferral): the caller carries the maneuver's own name
// (result.payload.name = maneuver.name) — mirrors the bait/commander/rally/
// sweeping reader idiom (`maneuverName || '<stock name>'`); the fallback
// preserves the stock bytes of the fixed-name row.
export async function applyManeuveringAllyGrant(allyName, casterName, targetName, campaignName, maneuverName) {
    const resolvedManeuverName = maneuverName || 'Maneuvering Attack';
    const cs = await getCombatContext(campaignName);
    const ally = cs?.creatures?.find(c => c.name === allyName);
    const halfSpeed = Math.floor((ally?.speed || 30) / 2);

    await setRuntimeValue(allyName, 'maneuveringStepGranted', true, campaignName);
    await setRuntimeValue(allyName, 'maneuveringStepNoOA', true, campaignName);
    await setRuntimeValue(allyName, 'maneuveringStepNoOASource', targetName || null, campaignName);
    addExpiration({ attackerName: casterName, targetName: allyName, effects: [
        { type: 'maneuvering_step_granted' }
    ], campaignName, rounds: undefined, expireOnCreatureName: casterName });

    const description = `${resolvedManeuverName}: ${allyName} can move up to half their Speed (${halfSpeed} ft) using their Reaction without provoking Opportunity Attacks from ${targetName || 'the target'}.`;
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: casterName,
        abilityName: resolvedManeuverName,
        description,
        timestamp: Date.now(),
    }).catch((e) => { console.error('[maneuveringAttack:grant-log-error]', e); });

    return { halfSpeed, description };
}

// No-fallback law (charter Class A — the #1098/#1106 attack-lane family): the
// three `maneuver.damageType || 'force'` tails this lane used to carry are
// RETIRED — 'force' was a SILENT fabrication on a game-value path (the
// secondary_damage targetEffect write, the applyDamageToTarget type array, and
// the log claim). Disk census (2026-12-22): the maneuver rows that can reach
// this lane (maneuvers.json) author NO damageType, and the disk
// 'same_as_weapon' rows (classes.json/feats.json) feed the combat-pipeline
// Brutal Strike lane (brutalStrikeSelection → attackRollBonuses), not this
// executor. Read-shape (fixpass#1150, S74 [a] — owner ruling #5 KEEP, wired
// honest): the read is `maneuver.automation.damageType` — the disk
// class-feature automation shape, the ONLY attack_rider-options shape the app
// authors (2024/classes.json:399-418 census: the row's automation block
// carries damageType nested under it; zero maneuvers.json rows carry an
// automation field at all on current disk — the lane is production-dead and
// stays a faithful belt for a future authored row). The top-level read this
// function used to carry matched NO disk shape. The 'same_as_weapon' token
// resolves against the attack row (the frenzyDamageLabel precedent —
// attackRollBonuses.js) or refuses. Unresolvable → refuse LOUDLY, ZERO
// fabricated writes (no effect bucket, no damage, no claim).
function resolveBrutalStrikeDamageType(maneuver, attackInfo) {
    const authored = maneuver.automation?.damageType;
    if (typeof authored !== 'string' || authored.trim() === '') return null;
    if (authored === 'same_as_weapon') {
        const attackType = attackInfo?.damageType;
        return typeof attackType === 'string' && attackType.trim() !== '' ? attackType : null;
    }
    return authored;
}

// fixpass#1150 (S74 [b]): the options-lane damageType refusal — ONE shape,
// both of its pre-spend sites (the pre-roll gate in executeAttackRiderManeuver
// and the rider's own validate-first guard). refusalLog.js:44 hardcodes
// "Nothing spent." in every refusal row — a claim that is TRUE only BEFORE
// any spend (the #1119/S66 doctrine), so both sites must run before the
// roll/spend seam: the refusal never costs the player a die.
function refuseBrutalStrikeDamageType(maneuver, playerStats, campaignName, attackInfo) {
    console.error(`[BrutalStrike] Refusing rider "${maneuver.name}" — no resolvable damageType (never fabricate):`, { authored: maneuver.automation?.damageType, attackDamageType: attackInfo?.damageType });
    logFeatureRefusal(campaignName, { featureName: maneuver.name, characterName: playerStats.name, reason: 'damage_type_missing', why: "the rider's damage type could not be resolved" });
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description: `${maneuver.name}: the rider's damage type could not be resolved — no secondary damage.`,
        },
    };
}

// fixpass#1150 (S74 [b] — the spend gap, honest): the options lane's
// damageType gate — a synchronous pre-commit validation that runs BEFORE the
// die roll (the MN-015 size-gate / #27 ally-gate doctrine: a refusal never
// expends a die), so the W13=A refusal stays PRE-SPEND-TRUE (refusalLog.js:44
// hardcodes "Nothing spent." — a false claim after any spend; the #1119/S66
// doctrine). The gate passing is what licenses the immediate lane's
// handle-time spend at the W10(a) seam below. Sibling-gate shape: null =
// lane not applicable or gate passed; otherwise the pre-spend refusal popup.
function gateBrutalStrikeDamageType(maneuver, playerStats, campaignName, attackInfo) {
    if (!isBrutalStrikeRider(maneuver)) return null;
    if (resolveBrutalStrikeDamageType(maneuver, attackInfo)) return null;
    return refuseBrutalStrikeDamageType(maneuver, playerStats, campaignName, attackInfo);
}

async function applyBrutalStrikeRider({ maneuver, targetName, playerStats, campaignName, dieValue, dieDescription, description, attackInfo }) {
    const damageType = resolveBrutalStrikeDamageType(maneuver, attackInfo);
    if (!damageType) {
        // fixpass#1150: the pre-roll gate in executeAttackRiderManeuver
        // normally catches this face first; the guard stays as the rider's
        // own validate-first contract (#1112's landed shape — kept per the
        // S74 ruling [c]), single-sourced through the shared refusal builder.
        return refuseBrutalStrikeDamageType(maneuver, playerStats, campaignName, attackInfo);
    }
    const storedEffects = getRuntimeValue('campaign', 'targetEffects') || [];
    const newEffect = {
        target: targetName,
        source: maneuver.name,
        effect: 'secondary_damage',
        value: dieValue,
        damageType,
        duration: 'instant',
        saveType: null,
        saveDc: null,
        saveAbility: null,
    };
    const updatedEffects = [...storedEffects, newEffect];
    writeTargetEffectsBucket(updatedEffects, campaignName);

    const cs = await getCombatContext(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    let finalDamage = 0;
    if (cs && targetName) {
        // fixpass#630 (census :1163): the engine is ASYNC (applyDamage.js:1286) —
        // un-awaited, `result.finalDamage` read a Promise (always undefined), so
        // the resistance-adjusted description leg below was dead in production.
        // `?.` keeps the null-refusal contract (engine returns null when the
        // target/damage is refused — no throw on the null leg).
        const result = await applyDamageToTarget(cs, targetName, dieValue, [damageType], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerStats.name });
        // fixpass#667 (INTERCEPT-BLIND face class — the #628/#646 family law):
        // the old `result?.finalDamage > 0` read the DECOY `finalDamage: 0`
        // the synchronous interceptors' spread stamps onto an INTERCEPTED row
        // (applyDamage.js:852 — the applied amount rides damageDealt on EVERY
        // intercept row), so the rider's 'takes N damage' sentence vanished for
        // damage the engine HAD applied (the feature intercepted the drop-to-0,
        // not the application). Honest read: resolveAppliedDamage — damageDealt
        // on intercept, null on refusal (loud engine contract; the #630 `?.`
        // no-throw null leg stays intact via result?.intercepted), the applied
        // number otherwise.
        finalDamage = resolveAppliedDamage(result, result?.intercepted);
    }
    // fixpass#669 (OVER-CLAIM face — the #628 family law): the base LOG entry
    // used to claim `${targetName} takes ${dieValue} … damage` UNCONDITIONALLY
    // — an over-claim on engine refusal (null), immunity/resistance 0, and any
    // applied amount below the die. One honest claim sentence, derived once
    // from the applied value, feeds BOTH lanes: nothing applied ⇒ no claim.
    const damageClaim = finalDamage > 0
        ? ` ${targetName} takes ${finalDamage} ${damageType} damage.`
        : '';
    description += damageClaim;

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        description: `${maneuver.name}: ${dieDescription}${damageClaim}`,
    };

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

// MN-018: reuse the ORIGINAL attack roll vs the SECOND creature's AC; offer a
// real chooser gated to creatures within 5 feet of the original target; carry
// the REAL original damageType (was hardcoded 'slashing'); stash RAW combatants
// into pendingSweepingAttack (CLA-326 shape) so the confirm applies real damage.
// MN-018: carry the REAL original attack roll/damage onto the sweep —
// prefer the live attackInfo, then the stashed lastAttack, then the maneuver.
// Read-shape (fixpass#1164, S85 — the #1150[a] disk shape): the maneuver leg
// reads `maneuver.automation?.damageType`, NOT top-level — the census
// (2026-12-22, re-verified at current bytes): zero maneuvers.json rows carry
// a top-level damageType or an automation field (2024/maneuvers.json = 20
// rows; the Sweeping Attack row authors none), and BOTH production attackInfo
// producers stamp NO damageType (buildRiderAttackInfo, useAttackDamageResolution.js
// :1093; the pendingCombatSuperiorityPrompt attackContext writer,
// attackPostProcessing.js:221). So on current disk this leg is a faithful belt
// for a future authored row, and the chain resolves from the pipeline-stamped
// lastAttack (leg 2) — the #1106 census's authored source. The top-level read
// matched NO disk shape (the retired shape of the #1150[a] executor face —
// the same fix, the same census, applied to the third chain leg).
// No-fallback law (charter Class A — the #1106 executeManeuver twin + the
// #1098 attack-lane family): the retired tail `(console.error(...), 'Slashing')`
// was LOUD-BUT-FABRICATING — it logged the defect and then still fabricated a
// type into the stash + chooser payload + confirm-leg damage. Validate-first:
// the authored legs only, first non-empty string wins; null = the caller's
// loud refusal (never fabricate).
function resolveOriginalAttackRoll(attackInfo, lastAttack, maneuver) {
    const damageType = [attackInfo?.damageType, lastAttack?.damageType, maneuver.automation?.damageType]
        .find((t) => typeof t === 'string' && t.trim() !== '');
    const attackBonus = lastAttack?.bonus || 0;
    const originalTotal = lastAttack?.total ?? attackBonus;
    const originalD20Roll = lastAttack?.d20Roll ?? (originalTotal - attackBonus);
    return { damageType, attackBonus, originalTotal, originalD20Roll };
}

async function resolveSweepingAttack({ maneuver, auto, targetName, playerStats, campaignName, attackInfo, dieValue, expendedDie, dieDescription }) {
    const cs = await getCombatContext(campaignName);
    const lastAttack = await getRuntimeValue('campaign', 'lastAttack', campaignName);
    const { damageType, attackBonus, originalTotal, originalD20Roll } = resolveOriginalAttackRoll(attackInfo, lastAttack, maneuver);
    // #1106 twin guard (Class C — the executeManeuver.js runSweepingAttack
    // shape, pinned in executeManeuver.mn018.test.js): an unresolvable triple
    // is corrupt-only (the attack pipeline stamps damageType beside the roll;
    // the maneuvers.json census authors zero damageType) — refuse LOUDLY with
    // the press-facing idiom, ZERO fabricated writes (no stash, no chooser, no
    // damage; the die is unspent — 'secondary_damage' spend defers to the
    // picker confirm).
    if (!damageType) {
        console.error('[MN-018] Refusing Sweeping Attack — neither the attack context, lastAttack, nor the maneuver row carries a damageType (never fabricate):', targetName);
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

    const candidates = (cs?.creatures || []).filter(c =>
        c.name !== targetName && c.name !== playerStats.name
    );
    const rawSecondary = [];
    for (const c of candidates) {
        const ok = await isWithinRange(targetName, c.name, 5);
        if (ok) rawSecondary.push(c);
    }

    if (rawSecondary.length === 0) {
        const logDescription = `${maneuver.name}: ${dieDescription} No other creature is within 5 feet of ${targetName || 'the original target'}.`;
        return {
            type: 'popup',
            payload: { type: 'automation_info', name: maneuver.name, description: `${dieDescription} No other creature is within 5 feet of ${targetName || 'the original target'}.`, automation: auto },
            logEntries: [{ type: 'ability_use', characterName: playerStats.name, abilityName: maneuver.name, description: logDescription }],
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

    const logEntry = {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: maneuver.name,
        // No spend claim at open (owner ruling 2026-12-20 B4-4 — the #866
        // Commander's Strike precedent): the row flushes while the picker is
        // open and the die is NOT yet spent; the confirm leg's outcome rows
        // (executeSweepingAttack) record what actually landed.
        description: `${maneuver.name}: ${dieDescription}`,
    };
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
        logEntries: [logEntry],
    };
}

// MN-015: size gate runs BEFORE the die roll so a refusal never expends a die
// and never rides the maneuver die onto damage. Returns a refusal popup or null.
async function checkManeuverSizeGate(maneuver, targetName, playerStats, campaignName) {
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
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            description: sizeCheck.description,
        }],
    };
}

// Owner ruling 2026-12-20 W-MISC #27 (mirrors the Rally MN-016 pre-roll
// gate gateRallyAllies in executeActionManeuvers.js): the host-opened ally
// picker (openManeuveringAllyModal, useAttackDamageResolution.js) offers ONLY
// player-type companions, so this executor gates ally availability BEFORE
// roll/expend — a no-allies click NEVER rolls: no die spent, no "Rolled d8
// for X" copy, no discard face (the pre-fix face rolled first and the host's
// no-allies branch then discarded the ALREADY-ROLLED die with zero spend —
// the player saw "you rolled X" then nothing). The predicate is the picker's
// OWN offer set (non-self + type 'player'): Rally's broader any-other-creature
// set would still roll-then-discard on a monster-only board, and a narrower
// set would refuse a picker that would have offered someone. Refusal shape
// mirrors the Rally gate: automation_info popup + ability_use log row
// (flushed by the host's log lane) — no dieValue, no spend, no stamp.
async function gateManeuveringAllies(maneuver, playerStats, campaignName) {
    if (maneuver.effect !== 'ally_movement') return null;
    const cs = await getCombatContext(campaignName);
    const creatures = cs && cs.creatures ? cs.creatures : [];
    const allies = creatures.filter(c => c.name !== playerStats.name && c.type === 'player');
    if (allies.length > 0) return null;
    const description = `${maneuver.name}: No allies available to receive the movement grant.`;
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

// Handle attack_rider maneuvers with options (Brutal Strike)
function isBrutalStrikeRider(maneuver) {
    const riderOptions = maneuver.automation?.options || [];
    return riderOptions.length > 0 && maneuver.automation?.type === 'attack_rider';
}

// fixpass#1150 (S74 [b]): the spend deferral keys on the TWO PICKER LANES —
// Sweeping Attack (secondary_damage) and Maneuvering Attack (ally_movement),
// whose confirm legs spend via spendSuperiorityDieOnConfirm — NEVER on the
// effect key alone. An attack_rider options row carrying effect
// 'secondary_damage' dispatches to the IMMEDIATE rider branch (no picker, no
// cancel face) and keeps the handle-time spend like every other immediate
// effect; the old effect-keyed skip let it roll-then-never-spend (the silent
// roll-then-no-spend the ruling closed). The spend rule mirrors the dispatch
// rule — one key (the options predicate), both seams.
function defersSpendToPickerConfirm(maneuver, brutalStrikeRider) {
    return !brutalStrikeRider
        && (maneuver.effect === 'secondary_damage' || maneuver.effect === 'ally_movement');
}

function resolveRiderTargetName(targetInfo, attackInfo) {
    return targetInfo?.target?.name || attackInfo?.targetName || null;
}

export async function executeAttackRiderManeuver(action, playerStats, campaignName, maneuverName, attackInfo) {
    const auto = action.automation || {};
    const allManeuvers = await getManeuversForRules(playerStats.rules);
    const maneuver = allManeuvers.find(m => m.name === maneuverName);

    if (!maneuver) {
        return buildManeuverNotFoundPopup(maneuverName, maneuverName);
    }

    // fixpass#1150 (S74): the options-lane flag — the spend deferral and the
    // dispatch below both key on this ONE derivation, so a row can never be
    // spent as an immediate lane yet dispatched as a picker lane (or vice
    // versa).
    const brutalStrikeRider = isBrutalStrikeRider(maneuver);

    const { superiorityDice, hasDiceRemaining } = checkSuperiorityDice(playerStats, campaignName);

    if (!hasDiceRemaining) {
        // S262 (refusal-row family closure — Class C family extension): the
        // attack-rider press-time exhaustion gate is a genuine Face-D denial —
        // economy exhausted AT PRESS, before the size/ally/damageType gates and
        // the roll/spend (all sit below). Token 'no_dice_remaining' REUSED —
        // the maneuver lane's landed confirm-spend twin
        // (executeActionManeuvers.js:80) + the S258 reaction pool-0 gate; why
        // rides the popup copy first-letter-lowercased. Row before the unchanged
        // popup, nothing spent.
        logFeatureRefusal(campaignName, {
            featureName: maneuver.name,
            characterName: playerStats.name,
            reason: 'no_dice_remaining',
            why: 'no Superiority Dice remaining. Recharges on a Short or Long Rest.',
        });
        return buildNoDiceRemainingPopup(maneuver.name);
    }

    const targetInfo = await resolveTarget(campaignName, playerStats.name);
    const targetName = resolveRiderTargetName(targetInfo, attackInfo);

    // MN-015: size gate runs BEFORE the die roll so a refusal never expends a die
    // and never rides the maneuver die onto damage.
    const sizeRefusal = await checkManeuverSizeGate(maneuver, targetName, playerStats, campaignName);
    if (sizeRefusal) return sizeRefusal;

    // #27: ally gate BEFORE the die roll (Rally MN-016 gateRallyAllies shape) —
    // the ally_movement picker offers a player-type companion; with none on the
    // board the lane refuses without rolling, spending, or stamping.
    const allyRefusal = await gateManeuveringAllies(maneuver, playerStats, campaignName);
    if (allyRefusal) return allyRefusal;

    // fixpass#1150 (S74 [b] — the spend gap, honest): the options lane's
    // damageType gate runs BEFORE the die roll — a refusal never expends a
    // die, and the W13=A "Nothing spent." refusal claim stays true pre-spend
    // (the #1119/S66 doctrine; the gate helper's own doc carries the full
    // rationale). Gate passed → the immediate lane's handle-time spend below
    // is licensed.
    const damageTypeRefusal = gateBrutalStrikeDamageType(maneuver, playerStats, campaignName, attackInfo);
    if (damageTypeRefusal) return damageTypeRefusal;

    const { dieValue, dieDescription, expendedDie } = rollManeuverDie(maneuver, playerStats, campaignName, auto.dieExpression);
    // W10(a) SPEND ON CONFIRM (owner ruling 2026-12-20 B4-4 — the BATCH 5 /
    // #821 remainder item 7 shape extended to the residual picker siblings,
    // then to the host-opened ally picker by B4-4b): Sweeping Attack
    // (secondary_damage) opens the sweepingAttackTarget picker, and Maneuvering
    // Attack (ally_movement) opens the host's ally picker
    // (openManeuveringAllyModal) — BOTH open legs roll (the face is displayed)
    // but spend NOTHING; the spend intent transports via expendedDie (the modal
    // payload for Sweeping; the result for the host-opened ally picker) and the
    // picker's confirm leg (spendSuperiorityDieOnConfirm — shared with the
    // executeManeuver.js runSweepingAttack producer and the
    // useAttackDamageResolution ally-picker confirm) is the ONE spend leg, so a
    // cancelled pick wastes nothing. Every other effect in this executor
    // applies immediately (no picker, no cancel face) and keeps the handle-time
    // spend. fixpass#1150 (S74 [b]): the deferral is keyed to the TWO PICKER
    // LANES, never to the effect key alone (defersSpendToPickerConfirm's doc
    // carries the full rationale) — the spend rule mirrors the dispatch rule,
    // so an immediate options row can never roll-then-never-spend.
    if (!defersSpendToPickerConfirm(maneuver, brutalStrikeRider)) {
        await expendSuperiorityDie(playerStats, campaignName, expendedDie, superiorityDice);
    }

    let description = dieDescription;

    if (targetName) {
        description += ` Target: ${targetName}.`;
    }

    // Handle attack_rider maneuvers with options (Brutal Strike)
    if (brutalStrikeRider) {
        return applyBrutalStrikeRider({ maneuver, targetName, playerStats, campaignName, dieValue, dieDescription, description, attackInfo });
    }

    description = await applyManeuverSaveOutcome({ description, maneuver, auto, targetName, playerStats, campaignName });
    description = await applyAdvantageRiderEffect(description, maneuver, targetName, playerStats, campaignName);

    if (maneuver.effect === 'ally_movement') {
        description += ` Choose a willing ally: that ally can use its Reaction to move up to half its Speed without provoking Opportunity Attacks from ${targetName || 'the target'}.`;
    }

    if (maneuver.effect === 'secondary_damage') {
        return resolveSweepingAttack({ maneuver, auto, targetName, playerStats, campaignName, attackInfo, dieValue, expendedDie, dieDescription });
    }

    if (maneuver.damageBonus) {
        description += ` Added ${dieValue} to the damage roll.`;
    }

    // MN-020: the accumulated description already carries the save outcome and
    // any condition text ("fell Prone") — the log must carry the same full text.
    return {
        type: 'popup',
        dieValue,
        // W10(a) spend-on-confirm transport (owner ruling 2026-12-20 B4-4b —
        // the B4-4 shape extended to the host-opened ally picker): ONLY the
        // ally_movement lane defers its spend to the picker's confirm leg —
        // the spend intent rides the result into openManeuveringAllyModal
        // (result.expendedDie → spendSuperiorityDieOnConfirm). Every other
        // popup lane here spends at handle-time; a stamped expendedDie on
        // those lanes would misreport an already-spent roll as confirm-owed.
        ...(maneuver.effect === 'ally_movement' ? { expendedDie } : {}),
        payload: {
            type: 'automation_info',
            name: maneuver.name,
            description,
        },
        logEntries: [{
            type: 'ability_use',
            characterName: playerStats.name,
            abilityName: maneuver.name,
            description: `${maneuver.name}: ${description}`,
        }],
    };
}

async function applyManeuverSaveOutcome({ description, maneuver, auto, targetName, playerStats, campaignName }) {
    if (!maneuver.saveType) return description;
    const saveDc = buildSaveDc(auto, playerStats);
    if (!targetName) {
        return description + buildManeuverSaveDescription(maneuver, saveDc);
    }

    const { promise } = createSaveListener(campaignName, {
        targetName,
        attackerName: playerStats.name,
        saveType: maneuver.saveType,
        saveDc,
    });

    const saveResult = await promise;
    const success = saveResult.success;

    description += ` Target made ${maneuver.saveType} save DC ${saveDc}: ${success ? 'Success' : 'Failure'}.`;

    const saveEffectDesc = await processManeuverSaveResult({ maneuver, targetName, saveDc, success, playerStats, campaignName });
    return description + saveEffectDesc;
}

async function applyAdvantageRiderEffect(description, maneuver, targetName, playerStats, campaignName) {
    if (maneuver.effect !== 'next_attack_advantage' && maneuver.effect !== 'distracting_strike_advantage') {
        return description;
    }
    description += ` The next attack against ${targetName || 'the target'} by an ally has Advantage.`;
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
