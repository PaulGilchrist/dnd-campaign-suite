import { getRuntimeValue, setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';
import { logFeatureRefusal } from '../../common/refusalLog.js';
import { rollExpression } from '../../../dice/diceRoller.js';
import { evaluateAutoExpression } from '../../../combat/automation/automationService.js';
import { getCombatContext, getTargetFromAttacker } from '../../../rules/combat/damageUtils.js';
import { loadCombatSummary, getCurrentCombatRound } from '../../../encounters/combatData.js';
import { applyDamageToTarget } from '../../../rules/combat/applyDamage.js';
import { buildSaveDc, createSaveListener } from '../../common/savePrompt.js';
import storage from '../../../../services/ui/storage.js';
import { addCondition } from '../../../../services/combat/conditions/conditionSaveService.js';
import { findLastAttack } from '../../common/damageRollback.js';
import { isWithinRange } from '../../../rules/combat/rangeCheck.js';
import { isConditionImmune2024 } from '../../../rules/features/charmImmunity.js';

const STRIKE_RANGE_FT = 30;

function infoPopup(name, description, auto) {
    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name,
            description,
            automation: auto,
        },
    };
}

// No-fallback law (B5-13 family / charter Class A — A3b die-guard wave, the
// protectiveFieldHandler resolveValidatedPsionicDie template): validate-first
// gate on the resolver's die face. The resolver refuses a corrupt/missing
// energy_die_type with a non-numeric face (the token survives verbatim —
// getPsionicEnergyDieSize returns null, no pair emitted); rolling the face
// as-is rolls NaN into the strike damage, and a silent `|| 6` would
// fabricate a d6. A valid die is used as-is; a corrupt/missing/non-positive
// die is refused LOUDLY (the helper names holder + raw face) and returns
// null — rollPsionicDamage returns null and handle() refuses before the
// damage roll, the spend, and every log row. (Helper extraction is
// behavior-preserving — complexity ratchet: the inline guard pushed the lane
// over the ceiling and the baseline is never raised, the
// protectiveFieldHandler precedent.)
function resolveValidatedPsionicDie(resolvedDie, playerName) {
    const dieSize = Number(resolvedDie);
    // fixpass#1006 (Theme-1 die family): integer-and-positive — isInteger
    // subsumes isFinite; fractional die (1.5→'1d1.5' junk) refused (#953 f3).
    if (!Number.isInteger(dieSize) || dieSize <= 0) {
        console.error('[psionicStrikeHandler] psionic energy die is missing or corrupt — refusing to fabricate a die:', playerName, resolvedDie);
        return null;
    }
    return dieSize;
}

// CLA-273 trigger gate: Psionic Strike may only fire immediately after the
// attacker themselves hit a target with a weapon attack and dealt damage
// (mirrors the verified lastAttack latch in reactionDebuffHandler).
//
// W13=A (unlogged-refusal residue part iv-b): all seven gates below were
// popup-only while this file's zero-energy (:146-157, PP17) and once-per-turn
// latch (:161-179, PP18) faces both log — the lane canon logs refusals.
// ADJUDICATION (HEAVY): the "no Psionic Energy spent" tells are RESOURCE-
// reassurance copy, NOT an advisory/no-op shape. Press-lane trace: psionic_strike
// has NO auto-trigger lane (the only production entry is the reaction-row press —
// CharReactions.handleReactionClick → handleAutomationReaction → executeHandler →
// this gate; the denial popup renders via setPopupHtml), so the player PRESSES the
// feature and each gate DENIES the press with nothing spent = Face-D. The spend
// (setRuntimeValue psionicEnergy) is downstream of every gate, so "no Psionic
// Energy spent" is the standard W13=A "Nothing spent." honest framing (PP17's
// healingHandler full-HP leg carries the same in-popup tell and logs at_full_hp;
// PP18: W13=A outranks copy framing; PP29: advisory copy ≠ Face-C). The fleet
// no_psionic_energy token is deliberately NOT reused here — its semantics are
// POOL EXHAUSTED (the :146 gate), not a missing trigger prerequisite. Token
// provenance: no_recent_attack / out_of_range REUSED byte-exact
// (reactionDamageHandler:155/:176); no_damage_dealt / attack_missed REUSED via the
// giantAncestry attackerHitRefusal cross-shape (PP29 precedent); not_your_attack /
// not_a_weapon_attack / wrong_target MINTED — no fleet twin names the
// attacker-mismatch / non-weapon-attack / wrong-target blockers.
async function checkTriggerGate(action, playerName, campaignName, targetName) {
    const attackResult = await findLastAttack(campaignName);
    const attackEvent = attackResult.attackEvent;
    if (!attackEvent) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_recent_attack', why: 'no recent attack found.' });
        return infoPopup(action.name, `${action.name} requires a weapon hit. No recent attack found — no Psionic Energy spent.`, action.automation);
    }
    if (attackEvent.attackerName !== playerName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_your_attack', why: 'the last attack was not made by you.' });
        return infoPopup(action.name, `${action.name} requires a weapon hit made by you. Last attack was made by ${attackEvent.attackerName || 'another creature'} — no Psionic Energy spent.`, action.automation);
    }
    if (attackEvent.rollType !== 'attack' || attackEvent.isCantrip || attackEvent.isUnarmedStrike) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'not_a_weapon_attack', why: 'the last action was not a weapon attack.' });
        return infoPopup(action.name, `${action.name} requires a weapon attack — no Psionic Energy spent.`, action.automation);
    }
    if (attackEvent.hit !== true) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'attack_missed', why: 'the last attack missed.' });
        return infoPopup(action.name, `${action.name} requires a weapon hit. Your last attack missed — no Psionic Energy spent.`, action.automation);
    }
    if (attackResult.totalDamage <= 0) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_damage_dealt', why: 'the last attack dealt no damage.' });
        return infoPopup(action.name, `${action.name} requires your attack to deal damage — no Psionic Energy spent.`, action.automation);
    }
    if (attackEvent.targetName !== targetName) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'wrong_target', why: 'the selected target is not the creature you just hit.' });
        return infoPopup(action.name, `${action.name} must target the creature you just hit (${attackEvent.targetName}) — no Psionic Energy spent.`, action.automation);
    }
    const inRange = await isWithinRange(playerName, targetName, STRIKE_RANGE_FT);
    if (!inRange) {
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'out_of_range', why: `${targetName} is out of ${STRIKE_RANGE_FT} feet.` });
        return infoPopup(action.name, `${targetName} is out of ${STRIKE_RANGE_FT} feet — no Psionic Energy spent.`, action.automation);
    }
    return null;
}

// CLA-355 uses gate for the Psionic Strike Thrust chain (fixpass#842
// NaN-GATE TIER-2 FENCE S lane 3 — extracted as a file-local helper: the
// complexity ceiling forced the extraction; the guard is the SINGLE-operand
// form per the SESSION 29 wave-77 absent-stored ruling, digest #25 residual).
// Returns the finite thrust-uses count when the chain may fire, or null when
// it must not:
//  - corrupt pool: loud console.error naming the defect, ZERO writes, NO
//    telekinetic_thrust_refused row (developer guard — a corrupt pool is NOT
//    an exhaustion face). A corrupt stored bucket coerces to NaN through
//    Number(), AND — the divergent face the TIER-2 two-operand presence form
//    missed (stored absent → first operand FALSE) — an ABSENT stored bucket
//    flows the corrupt _trackedResources thrustMax into thrustUses the same
//    way. `NaN <= 0` is FALSE: without this guard the zero gate would PASS
//    and the spend would write NaN−1 (counter back to "full" = infinite
//    uses). The guard validates the resolved counter's finitude REGARDLESS
//    of stored presence (the healingHandler:626 / reactionDamageHandler:181
//    fail-closed idiom).
//  - zero uses: the telekinetic_thrust_refused row (byte-identical copy),
//    then null. Finiteness, not typeof.
async function gateThrustChainUses(playerStats, campaignName) {
    const thrustMax = playerStats._trackedResources?.telekineticThrustUses?.max ?? 1;
    const storedThrustUses = getRuntimeValue(playerStats.name, 'telekineticThrustUses', campaignName);
    const thrustUses = Number(storedThrustUses ?? thrustMax);
    if (!Number.isFinite(thrustUses)) {
        console.error('[psionicStrikeHandler] Refusing Telekinetic Thrust chain spend — telekineticThrustUses is not a finite number (corrupt stored bucket or corrupt tracked max):', playerStats.name, { storedThrustUses, thrustMax });
        return null;
    }
    if (thrustUses <= 0) {
        await addEntry(campaignName, {
            type: 'automation',
            characterName: playerStats.name,
            automationType: 'telekinetic_thrust_refused',
            name: 'Telekinetic Thrust',
            description: 'Telekinetic Thrust has no uses remaining. Recharges when you finish a Short or Long Rest.',
            timestamp: Date.now(),
        }).catch((e) => { console.error("[psionicStrikeHandler:log-error]", e); });
        return null;
    }
    return thrustUses;
}

async function resolveThrustChain(action, playerStats, campaignName, targetName, characters) {
    const thrustAutomation = (playerStats.automation?.reactions || []).find(r => r.type === 'telekinetic_thrust');
    if (!thrustAutomation) return null;

    // CLA-273: lv7 Telekinetic Adept's Thrust only chains after a Psionic
    // Strike that actually dealt damage, and respects its own oncePerTurn latch.
    const currentRound = getCurrentCombatRound(campaignName);
    // W11(a) single-shape read (#822 record-shape convergence — the
    // damageReductionHandler:165-182 falling-latch twin): the stamp is the
    // canonical { round, activeCreature } record (or absent — the null leg
    // keeps the provably finite 0 default; getCurrentCombatRound never returns
    // 0, so the unset baseline stays byte-identical).
    const storedThrustLatch = getRuntimeValue(playerStats.name, 'telekineticThrustUsedRound', campaignName);
    const thrustLatchRound = Number(storedThrustLatch == null ? 0 : storedThrustLatch.round);
    // Validate-first guard (fixpass#842 FENCE-S ADDENDUM, owner ruling
    // 2026-12-19 — the #361 fail-open LATCH decision-leak family, the
    // twinklingConstellationHandler lane-15 mirror): a corrupt stored latch
    // resolves to a non-finite round (a non-record face has no .round; a
    // record's .round can be NaN/'abc'), and the old `thrustUsedRound.round ===
    // currentRound` check FAILED OPEN — the chain re-fired in the same round.
    // FAIL CLOSED: loud console.error naming the defect, ZERO writes (no uses
    // spend, no latch stamp, no save listener), NO refusal row (developer
    // guard — a corrupt store is NOT an already-used row). The chain's refusal
    // channel is the null return (the same channel as the stamped-round leg
    // below — the chain has no popup face); the defect surfaces loudly in the
    // console. Finiteness, not typeof.
    if (thrustAutomation.oncePerTurn) {
        if (!Number.isFinite(thrustLatchRound)) {
            console.error('[psionicStrikeHandler] Refusing Telekinetic Thrust chain — stored telekineticThrustUsedRound round latch is not a finite number:', playerStats.name, 'telekineticThrustUsedRound');
            return null;
        }
        if (thrustLatchRound === currentRound) {
            return null;
        }
    }

    // CLA-355: once per Short or Long Rest uses gate (null = re-armed by rest).
    // The helper owns the read + the FENCE S corrupt-bucket guard + the
    // zero-uses refusal row; null = the chain must not fire (zero writes).
    const thrustUses = await gateThrustChainUses(playerStats, campaignName);
    if (thrustUses === null) return null;
    // #1026-class latch honesty (fix#337S): the once-per-turn stamp lands only on a
    // strike that passes the uses gate — a refused (zero-uses) strike must NOT burn
    // the round latch (old bytes stamped at :71 BEFORE this refusal).
    if (thrustAutomation.oncePerTurn) {
        // W11(a): canonical { round, activeCreature } record shape.
        setRuntimeValue(playerStats.name, 'telekineticThrustUsedRound', { round: currentRound, activeCreature: playerStats.name }, campaignName);
    }
    await setRuntimeValue(playerStats.name, 'telekineticThrustUses', thrustUses - 1, campaignName);

    const saveType = thrustAutomation.saveType || 'STR';
    const saveDc = buildSaveDc(thrustAutomation, playerStats);

    // Ruling #34(i) (owner DECIDED, SESSION 34 ledger #34) — the 2024 GENERAL
    // condition-immunity rule (2024 PHB p.28): a 2024 creature immune to a
    // condition AUTOMATICALLY SUCCEEDS on effects imposing it, regardless of the
    // source lane. The lv7 Telekinetic Adept Thrust chain imposes the Prone
    // condition, so a 2024 target immune to Prone automatically succeeds —
    // all-or-nothing per #34(iv) (the whole chain effect is suppressed: no save
    // prompt, zero condition writes). CHAIN TWIN of the #1040-gated manual row
    // (telekineticThrustHandler.applyTelekineticThrust carries the same gate):
    // same oracle, same auto-success face — the chain's face is its message
    // string (the strike popup carries it), not a popup of its own. The roster
    // rides the THREADED `characters` (the press path threads it: CharReactions
    // → executeHandler → handle → commitPsionicStrike), NOT the writer-less
    // runtime 'characters' bucket; the oracle reads the target by name only.
    if (await isConditionImmune2024({ name: targetName }, characters, 'prone')) {
        await addEntry(campaignName, {
            type: 'save_result',
            name: 'Telekinetic Adept',
            characterName: playerStats.name,
            targetName,
            saveDc,
            saveType,
            success: true,
            description: `${targetName} automatically succeeds on the save against Telekinetic Adept (immune to the Prone condition).`,
            timestamp: Date.now(),
        }).catch((e) => { console.error("[psionicStrikeHandler:log-error]", e); });
        return `${targetName} automatically succeeds on the save against Telekinetic Adept (immune to the Prone condition).`;
    }

    const { promise } = createSaveListener(campaignName, {
        targetName,
        saveType,
        saveDc,
    });

    await addEntry(campaignName, {
        type: 'roll',
        name: 'Telekinetic Adept',
        characterName: playerStats.name,
        rollType: 'save-damage',
        targetName,
        saveDc,
        saveType,
        description: `Telekinetic Adept — ${targetName} must make a ${saveType} saving throw (DC ${saveDc}).`,
    }).catch((e) => { console.error("[psionicStrikeHandler:log-error]", e); });

    const saveResult = await promise;
    const success = saveResult.success;

    if (success) {
        return `${targetName} saved vs Telekinetic Adept (DC ${saveDc}).`;
    }

    const cs = await getCombatContext(campaignName);
    await knockThrustTargetProne({ cs, campaignName, targetName, saveDc, saveType, playerStats });
    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerStats.name,
        abilityName: 'Telekinetic Thrust',
        description: `${playerStats.name} pushed ${targetName} 10 feet away.`,
        targetName: targetName,
    }).catch((e) => { console.error("[psionicStrikeHandler:log-error]", e); });

    return `${targetName} failed the ${saveType} save (DC ${saveDc}) — Prone + pushed 10ft.`;
}

async function knockThrustTargetProne({ cs, campaignName, targetName, saveDc, saveType, playerStats }) {
    if (!cs?.creatures) return;
    const targetCreature = cs.creatures.find(c => c.name === targetName);
    if (!targetCreature) return;
    const proneAlready = targetCreature.conditions?.some(c => c.key === 'prone');
    if (proneAlready) return;
    const conditionDef = { key: 'prone', label: 'Prone' };
    addCondition({ combatSummary: cs, creatureName: targetName, conditionDef, dc: saveDc, ability: saveType, getRuntimeValue, setRuntimeValue, campaignName, playerStats });
    storage.set('combatSummary', cs, campaignName);
}

// Resource + once-per-turn gates. Returns a refusal popup, or null when clear.
// The FENCE S lane-4 corrupt-bucket guard lives HERE (between the read —
// handle() passes storedUses/currentUses in — and the zero gate below), so
// the guard sits above both the energy gate and the latch leg.
function gatePsionicStrikeUse({ auto, action, playerName, campaignName, currentRound, usesKey, storedUses, currentUses }) {
    // Validate-first guard (fixpass#842 NaN-GATE TIER-2 FENCE S lane 4, the
    // autoRerollHandler:448-467 twin — SINGLE-operand form per the SESSION 29
    // wave-77 absent-stored ruling, digest #25 residual): a corrupt stored
    // bucket coerces to NaN, AND — the divergent face the TIER-2 two-operand
    // presence form missed (stored absent → first operand FALSE) — an ABSENT
    // stored bucket flows the corrupt defaultMax leg into currentUses the same
    // way. `NaN <= 0` is FALSE: the zero gate below would PASS and the spend
    // at the strike commit would write NaN−1 (counter back to "full" =
    // infinite uses). The guard validates the resolved counter's finitude
    // REGARDLESS of stored presence (the healingHandler:626 /
    // reactionDamageHandler:181 fail-closed idiom). Refuse loudly naming the
    // defect, ZERO writes, no no_psionic_energy refusal row (developer guard —
    // a corrupt pool is NOT an exhaustion face). Finiteness, not typeof.
    if (!Number.isFinite(currentUses)) {
        console.error(`[psionicStrikeHandler] Refusing Psionic Strike spend — ${usesKey} is not a finite number (corrupt stored bucket or corrupt max):`, playerName, { storedUses, currentUses });
        return infoPopup(action.name, `${action.name} could not be used — its stored ${usesKey} counter is invalid. Nothing was spent.`, auto);
    }
    if (currentUses <= 0) {
        // W13=A refusal row (popup kept): 'no_psionic_energy' — the shared
        // Psionic Energy pool token (guardedMindHandler / confirmPsychicWhispers
        // precedent), not the per-feature no_uses_remaining. Before any spend.
        logFeatureRefusal(campaignName, {
            featureName: action.name,
            characterName: playerName,
            reason: 'no_psionic_energy',
            why: 'no Psionic Energy remaining (recharges on a Short or Long Rest).',
        });
        return infoPopup(action.name, `${action.name}: No Psionic Energy remaining. Recharges on a Short or Long Rest.`, auto);
    }

    // CLA-273: round-keyed once-per-turn latch (CLA-109 pattern) — replaces the
    // never-written 'currentTurn'/'unknown' sentinel so later turns re-arm properly.
    if (auto.oncePerTurn) {
        // W11(a) single-shape read (#822 record-shape convergence — the
        // damageReductionHandler:165-182 falling-latch twin): the stamp is the
        // canonical { round, activeCreature } record (or absent — the null leg
        // keeps the provably finite 0 default; getCurrentCombatRound never
        // returns 0, so the unset baseline stays byte-identical).
        const storedStrikeLatch = getRuntimeValue(playerName, 'psionicStrikeUsedThisTurn', campaignName);
        const strikeLatchRound = Number(storedStrikeLatch == null ? 0 : storedStrikeLatch.round);
        // Validate-first guard (fixpass#842 FENCE-S ADDENDUM, owner ruling
        // 2026-12-19 — the #361 fail-open LATCH decision-leak family, the
        // twinklingConstellationHandler lane-15 mirror): a corrupt stored latch
        // resolves to a non-finite round (a non-record face has no .round; a
        // record's .round can be NaN/'abc'), and the old `usedRound.round ===
        // currentRound` check FAILED OPEN — the strike re-fired in the same
        // round. FAIL CLOSED: loud console.error + defect-naming popup, ZERO
        // writes, NO already_used_this_turn refusal row (developer guard — a
        // corrupt store is NOT an already-used row). Finiteness, not typeof.
        if (!Number.isFinite(strikeLatchRound)) {
            console.error('[psionicStrikeHandler] Refusing Psionic Strike — stored psionicStrikeUsedThisTurn round latch is not a finite number:', playerName, 'psionicStrikeUsedThisTurn');
            return infoPopup(action.name, `${action.name} could not be used — its stored round latch is invalid. Nothing was spent.`, auto);
        }
        if (strikeLatchRound === currentRound) {
            // W13=A refusal row (popup kept): 'already_used_this_turn' — the
            // fleet TURN-latch token (executeActionManeuvers.js commander-Strike
            // lane, pinned at combatSuperiorityGrantAttack.mn003.test.js); the
            // round-latch twin is 'already_used_this_round' (parry), the rest-
            // latch is 'long_rest_latched' (largeFormHandler). The sibling
            // zero-energy face above already logs (fixpass⚠#17) — the gates are
            // sequential (energy-first), so no double-log. Before any spend.
            logFeatureRefusal(campaignName, {
                featureName: action.name,
                characterName: playerName,
                reason: 'already_used_this_turn',
                why: 'already used this turn (once per turn).',
            });
            return infoPopup(action.name, `${action.name}: Already used this turn. Once per turn.`, auto);
        }
    }

    return null;
}

function rollPsionicDamage(playerStats) {
    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave):
    // validate-first on the resolver's die face BEFORE the roll — a corrupt
    // face rolls NaN into the strike damage (the helper logged the defect
    // loudly); null = refuse, the caller's rejection spends nothing.
    const resolvedDie = evaluateAutoExpression('psionic_energy_die', playerStats);
    const psionicDieSize = resolveValidatedPsionicDie(resolvedDie, playerStats.name);
    if (psionicDieSize == null) return null;
    const dieRoll = rollExpression(`1d${psionicDieSize}`);
    // No-fallback law (B5-13 family / charter Class A — A8 roll-tail wave):
    // validate-first on the roll RESULT. The die face passed the finite+
    // positive gate above, but a corrupt face that makes `1d<face>`
    // unparseable (a non-integer die — rollExpression's parse contract
    // refuses it) returns null, and the old `|| psionicDieSize` tail
    // FABRICATED the die size as the roll value into the strike damage. A
    // null/invalid roll is refused loudly here (the error names the die +
    // the roll face) and signals { invalidRoll: true } — a distinct channel
    // from the corrupt-die null above, so the caller names the actual
    // defect. The caller's refusal spends nothing.
    const dieValue = dieRoll?.total;
    if (!Number.isFinite(dieValue)) {
        console.error('[psionicStrikeHandler] psionic die roll returned no valid result — refusing to fabricate a roll value:', psionicDieSize, dieRoll);
        return { invalidRoll: true };
    }
    const abilities = playerStats.abilities || [];
    const intAbility = abilities.find(a => a.name === 'Intelligence');
    const intMod = (intAbility && intAbility.bonus) || 0;
    return { psionicDieSize, dieValue, intMod };
}

// Behavior-preserving extraction (complexity-ratchet law — the A3b die guard
// pushed handle over the ceiling and the baseline is never raised; the
// commitPsychicWhispersActivation / gateThrustChainUses precedents): the
// strike commit tail (roll → damage → spend → latch → Thrust chain → log
// rows → popup) moved out verbatim. The die guard heads the tail — a corrupt
// face refuses FROM HERE, before any roll, spend, latch, chain, or log row.
// `roster` = the THREADED characters roster (executeHandler 5th arg) — the
// #34(i) immunity oracle's source, deliberately distinct from the writer-less
// runtime 'characters' bucket read inside for damage resistance.
async function commitPsionicStrike({ action, playerName, campaignName, targetName, playerStats, usesKey, currentUses, defaultMax, currentRound, roster }) {
    const auto = action.automation;

    // No-fallback law (B5-13 family / charter Class A — A3b die-guard wave):
    // the resolver refuses a corrupt/missing energy_die_type with a
    // non-numeric face (the token survives verbatim — getPsionicEnergyDieSize
    // returns null, no pair emitted); rollPsionicDamage's validate-first gate
    // rolls nothing and returns null on a corrupt face (the helper logged the
    // defect loudly). The refusal here rolls nothing, spends nothing, stamps
    // no latch, runs no Thrust chain, and logs no row (developer guard:
    // corrupt data is not a feature face, so no W13=A row), zero writes.
    const rolledDamage = rollPsionicDamage(playerStats);
    if (rolledDamage == null) {
        return infoPopup(action.name, `${action.name} could not be used — its Psionic Energy die is invalid. Nothing was spent.`, auto);
    }
    // No-fallback law (B5-13 family / charter Class A — A8 roll-tail wave):
    // rollPsionicDamage's roll-result guard logged the defect loudly; this
    // refusal names it — before the damage application, the spend, the latch
    // stamp, the Thrust chain, and every log row (developer guard: a corrupt
    // roll is not a feature face, so no W13=A row), zero writes.
    if (rolledDamage.invalidRoll) {
        return infoPopup(action.name, `${action.name} could not be used — its Psionic Energy die roll could not be resolved. Nothing was spent.`, auto);
    }
    const { psionicDieSize, dieValue, intMod } = rolledDamage;
    const totalDamage = dieValue + intMod;

    const combatSummary = await loadCombatSummary(campaignName);
    const characters = getRuntimeValue('characters', 'characters', campaignName) || [];
    await applyDamageToTarget(combatSummary, targetName, totalDamage, ['Force'], { campaignName, characters: characters, ignoreResistance: false, attackerName: playerName });

    await setRuntimeValue(playerName, usesKey, currentUses - 1, campaignName);

    if (auto.oncePerTurn) {
        // W11(a): canonical { round, activeCreature } record shape.
        await setRuntimeValue(playerName, 'psionicStrikeUsedThisTurn', { round: currentRound, activeCreature: playerName }, campaignName);
    }

    const thrustResult = await resolveThrustChain(action, playerStats, campaignName, targetName, roster);

    await addEntry(campaignName, {
        type: 'ability_use',
        characterName: playerName,
        abilityName: action.name,
        description: `${playerName} used ${action.name} to deal ${totalDamage} Force damage to ${targetName} (Rolled d${psionicDieSize}: ${dieValue} + INT ${intMod}).`,
    }).catch((e) => { console.error("[psionicStrikeHandler:log-error]", e); });

    await addEntry(campaignName, {
        type: 'roll',
        characterName: playerName,
        rollType: 'damage',
        name: 'Psionic Strike Damage',
        targetName,
        damageType: 'Force',
        total: totalDamage,
        formula: `1d${psionicDieSize} + ${intMod}`,
        rolls: [dieValue, intMod],
    }).catch((e) => { console.error("[psionicStrikeHandler:log-error]", e); });

    let description = `${action.name}: Dealt <strong>${totalDamage}</strong> Force damage to ${targetName}. (Rolled d${psionicDieSize}: ${dieValue} + INT ${intMod}). Psionic Energy: ${currentUses - 1}/${defaultMax}.`;
    if (thrustResult) {
        description += `<br/><br/>${thrustResult}`;
    }

    return {
        type: 'popup',
        payload: {
            type: 'automation_info',
            name: action.name,
            automationType: auto.type,
            targetName,
            description,
            automation: auto,
        },
        resolved: true, // ledger #21 Design I — Force damage dealt + Psionic Energy spent (committed use); charges the reaction
    };
}

export async function handle(action, playerStats, campaignName, _mapName, characters) {
    const auto = action.automation;
    const playerName = playerStats.name;
    const usesKey = auto.resource || 'psionicEnergy';
    // Canonical resolver shape (A3 protectiveFieldHandler fixpass#583 /
    // guardedMindHandler CLA-027 canon): max via ?? so an explicit max:0 is
    // honored — `||` resurrected the 6 default over a genuine 0 pool.
    const defaultMax = playerStats._trackedResources?.[usesKey]?.max ?? 6;
    const storedUses = getRuntimeValue(playerName, usesKey, campaignName);
    const currentUses = Number(storedUses ?? defaultMax);

    const currentRound = getCurrentCombatRound(campaignName);
    // The FENCE S lane-4 corrupt-bucket guard lives inside gatePsionicStrikeUse
    // (complexity-ceiling extraction — the guard idiom is unchanged): it runs
    // between this read and the zero gate, above both gate legs.
    const useRefusal = gatePsionicStrikeUse({ auto, action, playerName, campaignName, currentRound, usesKey, storedUses, currentUses });
    if (useRefusal) return useRefusal;

    const cs = await getCombatContext(campaignName);
    const target = cs ? getTargetFromAttacker(cs, playerName) : null;
    const targetName = target?.name || null;

    if (!targetName) {
        // W13=A (unlogged-refusal residue part iv-c): this no-target face was the
        // lane's last popup-only gate — the resource/turn gates (:174-207) and the
        // seven trigger gates below (:53-86) all log on this same press lane.
        // Press lane (PP30 trace, re-verified): psionic_strike has NO auto-trigger
        // lane; the sole production entry is the reaction-row press (CharReactions.
        // handleReactionClick → handleAutomationReaction → executeHandler →
        // setPopupHtml), and the spend is downstream (:251) — the popup DENIES the
        // press with nothing spent = Face-D. Token 'no_armed_target' REUSED
        // byte-exact: the registry twins (warMagicSpellHandler:473 /
        // reactionDamageHandler:255) carry identical getTargetFromAttacker-null
        // semantics; why mirrors the popup copy minus the feature-name prefix.
        logFeatureRefusal(campaignName, { featureName: action.name, characterName: playerName, reason: 'no_armed_target', why: 'no target available. Select a creature in combat and try again.' });
        return infoPopup(action.name, `${action.name}: No target available. Select a creature in combat and try again.`, auto);
    }

    const gateRefusal = await checkTriggerGate(action, playerName, campaignName, targetName);
    if (gateRefusal) return gateRefusal;

    return commitPsionicStrike({ action, playerName, campaignName, targetName, playerStats, usesKey, currentUses, defaultMax, currentRound, roster: characters });
}
